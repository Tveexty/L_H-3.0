'use strict';
// Shared by the Luma ID app, the desktop Store, Android, TV and the web account.
const LumaCloud = (() => {
  let dbPromise,
    folderId = '',
    selectedUser = '',
    generation = 0,
    uploading = false;
  const digest = async (data) =>
    Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
      (x) => x.toString(16).padStart(2, '0'),
    ).join('');
  function db() {
    return (dbPromise ||= new Promise((resolve, reject) => {
      const req = indexedDB.open('luma-offline-v1', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('objects');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  }
  async function storage(action, key, value) {
    const handle = await db();
    return new Promise((resolve, reject) => {
      const tx = handle.transaction(
        'objects',
        action === 'get' ? 'readonly' : 'readwrite',
      );
      const store = tx.objectStore('objects');
      const r = action === 'put' ? store.put(value, key) : store[action](key);
      tx.oncomplete = () => resolve(r.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  function scope() {
    if (!cachedProfile()?.id) throw Error('Войдите в Luma ID');
    return server() + '/' + cachedProfile().id;
  }
  const cloud = (action, args = {}) => api('cloud', { action, ...args });
  const labelSize = (n) =>
    n < 1024
      ? n + ' Б'
      : n < 1048576
        ? Math.ceil(n / 1024) + ' КБ'
        : (n / 1048576).toFixed(1) + ' МБ';
  const date = (t) => new Date(t * 1000).toLocaleString('ru');
  const btn = (cmd, title, primary = false) =>
    button('cloud:' + cmd, title, primary);
  const tip = (text) => '<p class="cloudNote">' + esc(text) + '</p>';
  const pinsKey = () => scope() + '/pinned';
  const pins = () => JSON.parse(local.getItem(pinsKey()) || '{}');
  function progress(text) {
    const e = $('#cloudProgress');
    if (e) e.textContent = text;
  }
  async function upload(folder, file, prior, onProgress = () => {}) {
    const owner = scope();
    const hash = await digest(await file.arrayBuffer());
    if (scope() !== owner) throw Error('Сеанс изменён');
    if (prior?.hash === hash && !prior.deleted) return prior;
    const { rev, block } = await cloud('begin', {
      name: file.name,
      size: file.size,
      folder,
      hash,
      base: prior?.head || '',
    });
    try {
      for (let pos = 0; pos < file.size; pos += block) {
        const part = new Uint8Array(
          await file.slice(pos, pos + block).arrayBuffer(),
        );
        if (scope() !== owner) throw Error('Сеанс изменён');
        const result = await cloud('chunk', { rev, pos, data: toBase64(part) });
        onProgress(Math.round((result.received / file.size) * 100));
      }
      if (scope() !== owner) throw Error('Сеанс изменён');
      return await cloud('commit', { rev });
    } catch (e) {
      await cloud('abort', { rev }).catch(() => {});
      throw e;
    }
  }
  async function read(folder, f, version = null) {
    const owner = scope(),
      v = version || { ...f, id: f.head };
    const data = new Uint8Array(v.size);
    for (let pos = 0; pos < v.size; ) {
      if (owner !== scope()) throw Error('Сеанс изменён');
      const part = bytes(
        (await cloud('read', { folder, file: f.id, rev: v.id, pos })).data,
      );
      if (!part.length) throw Error('Загрузка прервана');
      data.set(part, pos);
      pos += part.length;
      progress(f.name + ' · ' + Math.round((pos / v.size) * 100) + '%');
    }
    if ((await digest(data)) !== v.hash || owner !== scope())
      throw Error('Не удалось проверить файл');
    progress('');
    return new Blob([data]);
  }
  async function saveLocal(name, blob) {
    if (window.Luma?.beginFile) {
      window.Luma.beginFile(name);
      for (let offset = 0; offset < blob.size; offset += 49152)
        window.Luma.filePart(
          toBase64(
            new Uint8Array(
              await blob.slice(offset, offset + 49152).arrayBuffer(),
            ),
          ),
        );
      window.Luma.finishFile();
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function pin(folder, f) {
    const key = scope() + '/' + f.id,
      list = pins();
    if (list[f.id]?.head === f.head && (await storage('get', key))) return;
    const blob = await read(folder, f);
    await storage('put', key, blob);
    if (key !== scope() + '/' + f.id) return;
    local.setItem(
      pinsKey(),
      JSON.stringify({ ...pins(), [f.id]: { ...f, folder } }),
    );
  }
  async function offline() {
    const entries = Object.values(pins());
    view.innerHTML = card(
      'На этом устройстве',
      row(btn('home', 'В облако'), btn('sync', 'Синхронизировать')),
      tip(
        'Выбранные копии хранятся в профиле устройства. Снимите отметку, чтобы удалить локальную копию.',
      ),
      ...entries.map((f) =>
        row(
          esc(f.name),
          photoType(f.name) ? btn('previewLocal/' + f.id, 'Посмотреть') : '',
          btn('local/' + f.id, 'Сохранить'),
          btn('unpin/' + f.id, 'Убрать'),
        ),
      ),
    );
  }
  const followsKey = () => scope() + '/folders';
  const follows = () => JSON.parse(local.getItem(followsKey()) || '[]');
  let syncing;
  async function syncFiles() {
    const account = scope(),
      followed = follows(),
      selected = pins();
    const groups = new Set([
      ...followed,
      ...Object.values(selected).map((f) => f.folder),
    ]);
    if (!groups.size) return;
    const allowed = new Set((await cloud('list')).folders.map((f) => f.id));
    for (const group of groups) {
      if (!allowed.has(group)) continue;
      const { files } = await cloud('files', { folder: group });
      for (const f of files) {
        if (account !== scope()) throw Error('Сеанс изменён');
        if (!f.deleted && (followed.includes(group) || selected[f.id])) {
          await pin(group, f);
        }
      }
    }
  }
  function synchronize() {
    if (!syncing)
      syncing = syncFiles().finally(() => {
        syncing = null;
      });
    return syncing;
  }
  const photoType = (name) =>
    /\.(png|jpe?g|webp|gif|avif)$/i.test(name)
      ? name.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg')
      : '';
  async function preview(f, offline) {
    const user = scope(),
      g = generation;
    const blob = await storage('get', user + '/' + f.id);
    const payload =
      blob && (offline || pins()[f.id]?.head === f.head)
        ? blob
        : await read(folderId, f);
    if (user !== scope() || g !== generation || current !== 'cloud') return;
    if (!payload) throw Error('Копия недоступна');
    const modal = document.createElement('dialog');
    modal.className = 'cloudPhoto';
    const url = URL.createObjectURL(
      payload.slice(0, payload.size, 'image/' + photoType(f.name)),
    );
    modal.innerHTML =
      '<img alt=""><div class="row"><strong>' +
      esc(f.name) +
      '</strong><button type="button">Закрыть</button></div>';
    modal.querySelector('img').src = url;
    modal.querySelector('button').onclick = () => modal.close();
    modal.onclose = () => {
      URL.revokeObjectURL(url);
      modal.remove();
    };
    document.body.append(modal);
    modal.showModal();
  }
  async function checkSync() {
    if (!me || document.hidden || !navigator.onLine || uploading) return;
    if (embedded && local.getItem(scope() + '/autoDesktop'))
      await desktop('auto');
    if (follows().length || Object.keys(pins()).length) await synchronize();
  }
  function background() {
    checkSync().catch((e) => {
      if (current === 'cloud') progress(e.message);
    });
  }
  setInterval(background, 60000);
  window.addEventListener('online', background);
  document.addEventListener('visibilitychange', background);
  let listing = [],
    folder,
    info,
    versions = [],
    trash = false;
  async function home() {
    const g = ++generation,
      user = scope();
    if (user !== selectedUser) {
      folderId = '';
      trash = false;
      selectedUser = user;
    }
    view.innerHTML = card(
      'Luma Cloud',
      tip('Проверяем объём хранилища…'),
      btn('offline', 'На устройстве'),
    );
    const state = await cloud('list');
    if (g !== generation || current !== 'cloud' || user !== scope()) return;
    const folders = state.folders;
    folder = folders.find((f) => f.id === folderId) || folders[0];
    folderId = folder?.id || '';
    const selected = folder
      ? await cloud('files', { folder: folderId })
      : { files: [], members: [] };
    if (g !== generation || current !== 'cloud' || user !== scope()) return;
    listing = selected.files;
    info = state;
    const own = folder?.mine;
    const following = follows().includes(folderId);
    const marked = pins();
    const files = listing.filter((f) => !!f.deleted === !!trash);
    view.innerHTML =
      '<div class="cloudPanel">' +
      card(
        'Luma Cloud',
        row(
          '<b>' +
            labelSize(state.used) +
            ' из ' +
            labelSize(state.quota) +
            '</b>',
          btn('offline', 'На устройстве'),
          btn('sync', 'Синхронизировать'),
        ),
        '<progress max="' +
          state.quota +
          '" value="' +
          state.used +
          '"></progress>',
        tip(
          'Место занимают файлы, история и корзина. Отмеченные файлы и папки обновляются раз в минуту, пока приложение открыто. При удалении в облаке копия на устройстве сохраняется.',
        ),
        row(
          input('cloudName', 'Новая папка'),
          btn('mkdir', 'Создать'),
          btn('photos', 'Загрузить фото', true),
        ),
        '<input type="file" multiple hidden id="cloudPhotos" accept="image/*">',
      ) +
      (embedded ? desktopPanel() : '') +
      card(
        'Папки',
        row(
          ...folders.map((f) =>
            btn(
              'folder/' + f.id,
              f.name + (f.mine ? '' : ' · ' + f.owner),
              f.id === folderId,
            ),
          ),
        ),
        !folder
          ? tip('Создайте папку или выберите фотографии для первой загрузки.')
          : row(
              '<b>' + esc(folder.name) + '</b>',
              own ? btn('upload', 'Загрузить файлы', true) : 'Только чтение',
              own ? btn('trash', trash ? 'К файлам' : 'Корзина') : '',
              btn(
                'follow',
                following
                  ? 'Отключить синхронизацию папки'
                  : 'Синхронизировать всю папку',
              ),
              btn('home', 'Обновить'),
            ),
        '<input type="file" multiple hidden id="cloudFiles"><p role="status" id="cloudProgress"></p>',
        ...files.map(
          (f) =>
            '<div class="cloudFile">' +
            row(
              '<strong>' + esc(f.name) + '</strong>',
              '<span>' + labelSize(f.size) + ' · ' + date(f.created) + '</span>',
            ) +
            row(
              photoType(f.name) ? btn('preview/' + f.id, 'Посмотреть') : '',
              btn('download/' + f.id, 'Сохранить'),
              ...(trash
                ? [
                    btn('restore/' + f.id, 'Восстановить', true),
                    btn('purge/' + f.id, 'Удалить навсегда'),
                  ]
                : [
                    following
                      ? 'Синхронизация папки'
                      : marked[f.id]
                        ? btn('unpin/' + f.id, 'Снять отметку')
                        : btn('pin/' + f.id, 'Доступ без сети'),
                    ...(own
                      ? [
                          btn('history/' + f.id, 'История'),
                          btn('links/' + f.id, 'Поделиться'),
                          btn('delete/' + f.id, 'В корзину'),
                        ]
                      : []),
                  ]),
            ) +
            '</div>',
        ),
        folder && !files.length
          ? tip(trash ? 'В корзине нет файлов' : 'Здесь пока нет файлов')
          : '',
        '<div id="cloudExtra"></div>',
      ) +
      (own
        ? card(
            'Доступ к папке',
            tip(
              'Пользователи Luma ID смогут читать и загружать текущие версии.',
            ),
            row(
              input('cloudEmail', 'Электронная почта', 'email'),
              btn('share', 'Дать доступ'),
            ),
            ...selected.members.map((m) =>
              row(
                esc(m.email),
                btn('unshare/' + encodeURIComponent(m.email), 'Отозвать'),
              ),
            ),
            !listing.length ? btn('rmdir', 'Удалить пустую папку') : '',
          )
        : '') +
      '</div>';
    for (const photos of [false, true]) {
      const picker = $(photos ? '#cloudPhotos' : '#cloudFiles');
      picker.onchange = () =>
        addFiles([...picker.files], photos).catch((e) => toast(e.message));
    }
  }
  async function addFiles(files, photos) {
    if (!files.length || uploading) return;
    uploading = true;
    const owner = scope();
    try {
      const dest = photos
        ? (await cloud('mkdir', { name: 'Фотографии' })).id
        : folderId;
      const known = (await cloud('files', { folder: dest })).files;
      for (const [i, f] of files.entries()) {
        if (scope() !== owner) throw Error('Сеанс изменён');
        if (f.size > info.quota) throw Error('Файл превышает квоту');
        if (photos && !f.type.startsWith('image/'))
          throw Error('Выберите фотографии');
        const prior = known.find((v) => v.name === f.name);
        if (prior?.deleted) throw Error('Сначала восстановите файл из корзины');
        let file = f,
          base = prior;
        if (
          prior &&
          (await digest(await f.arrayBuffer())) !== prior.hash &&
          !confirm(
            'Создать новую версию «' + f.name + '»? Отмена сохранит оба файла.',
          )
        ) {
          file = new File([f], Date.now() + '-' + f.name);
          base = null;
        }
        const report = (n) =>
          progress(
            i + 1 + ' / ' + files.length + ' · ' + file.name + ' · ' + n + '%',
          );
        report(0);
        const result = await upload(dest, file, base, report);
        if (!base)
          known.push({ id: result.file, name: file.name, head: result.head });
      }
      folderId = dest;
      trash = false;
      if (current === 'cloud') await home();
      toast('Загрузка завершена');
    } finally {
      uploading = false;
      progress('');
    }
  }
  const layoutKey = 'luma_desktop_permanent_v1';
  const keys = [
    layoutKey,
    'luma_wallpaper_clock_v1',
    'luma_top_statusbar_mode_v1',
    'luma_text_size_20',
    'luma_text_weight_20',
    'luma_start_align_v175',
    'luma_show_smart_dock_v1',
    'luma_smart_dock_side_v1',
    'luma_spring_animations_v1',
    'luma_tb_el_order_v173',
    'luma_tb_el_hidden_v173',
    'luma_pinned_taskbar_v212',
    'luma_win_controls_v15',
    'luma_color_profile_20',
    'luma_lock_theme',
    'luma_depth_widgets_daycycle_v19',
  ];
  function desktopPanel() {
    return card(
      'Рабочий стол',
      tip(
        'Сохраните расположение виджетов и ярлыков, параметры панели задач, текста и оформления. Войдите в свой Luma ID на новом ПК и восстановите профиль.',
      ),
      row(
        btn('backup', 'Сохранить профиль', true),
        btn('recover', 'Восстановить профиль'),
        btn('undo', 'Вернуть локальную копию'),
        btn(
          'autoDesktop',
          local.getItem(scope() + '/autoDesktop')
            ? 'Выключить автосохранение'
            : 'Включить автосохранение',
        ),
      ),
      tip(
        'Автосохранение работает при открытом Store. Восстановление на другом ПК требует подтверждения. Файлы Windows и программы переносятся отдельно.',
      ),
      row('<span id="desktopStatus"></span>'),
    );
  }
  function snapshot() {
    return Object.fromEntries(
      keys
        .filter((k) => local.getItem(k) != null)
        .map((k) => [k, local.getItem(k)]),
    );
  }
  function profileValues() {
    const values = snapshot();
    if (values[layoutKey]) {
      const d = JSON.parse(values[layoutKey]);
      // Windows mirrors are rebuilt locally and must not migrate as live shortcuts.
      values[layoutKey] = JSON.stringify({
        widgets: d.widgets,
        shortcuts: d.shortcuts.filter((s) => !s.winDesktopPath),
      });
    }
    return values;
  }
  async function desktop(cmd) {
    if (!embedded) return;
    const user = scope(),
      cache = user + '/desktop',
      undo = user + '/undo';
    const cur =
      cmd === 'undo'
        ? { value: JSON.parse(local.getItem(undo) || 'null') }
        : await api('sync', { kind: 'desktop' });
    if (scope() !== user) throw Error('Сеанс изменён');
    if (cmd === 'backup' || cmd === 'auto') {
      const value = {
        version: 1,
        updated: Date.now(),
        values: profileValues(),
      };
      if (!Object.keys(value.values).length)
        throw Error('Нет настроек для сохранения');
      if (cmd === 'auto') {
        if (!local.getItem(user + '/autoDesktop')) return;
        if (cur.revision !== local.getItem(cache)) {
          if ($('#desktopStatus'))
            $('#desktopStatus').textContent =
              'На другом ПК есть изменения. Выберите «Восстановить профиль» или сохраните свою копию.';
          return;
        }
        if (JSON.stringify(cur.value?.values) === JSON.stringify(value.values))
          return;
      }
      if (cur.value && cur.revision !== local.getItem(cache)) {
        if (
          !confirm(
            'На другом ПК есть копия от ' +
              date(cur.value.updated / 1000) +
              '. Заменить её? Отмена сохранит текущий профиль отдельным файлом в облаке.',
          )
        ) {
          const dest = await cloud('mkdir', { name: 'Профили' });
          await upload(
            dest.id,
            new File([JSON.stringify(value)], 'Luma-' + Date.now() + '.json'),
          );
          return toast('Обе копии сохранены');
        }
      }
      const res = await api('sync', {
        kind: 'desktop',
        base: cur.revision,
        value,
      });
      if (user !== scope()) throw Error('Сеанс изменён');
      local.setItem(cache, res.revision);
      if (cmd !== 'auto') toast('Резервная копия сохранена');
      return true;
    }
    const v = cur.value;
    if (!v?.values || v.version !== 1) throw Error('Нет сохранённого профиля');
    const entries = Object.entries(v.values);
    if (
      !entries.length ||
      entries.some(([k, val]) => !keys.includes(k) || typeof val !== 'string')
    )
      throw Error('Повреждённый профиль');
    const layout = v.values[layoutKey] && JSON.parse(v.values[layoutKey]);
    if (
      layout &&
      (!Array.isArray(layout.widgets) || !Array.isArray(layout.shortcuts))
    )
      throw Error('Некорректная раскладка');
    if (
      !confirm(
        'Применить профиль от ' +
          date(v.updated / 1000) +
          '? Сохраните документы. Оболочка перезагрузится.',
      )
    )
      return;
    const before = snapshot();
    local.setItem(
      undo,
      JSON.stringify({ version: 1, updated: Date.now(), values: before }),
    );
    try {
      if (cmd === 'undo')
        for (const k of keys) if (!(k in v.values)) local.removeItem(k);
      for (const [k, val] of entries) local.setItem(k, val);
      if (layout) {
        layout.updated_at = Date.now();
        local.setItem(layoutKey, JSON.stringify(layout));
        const r = await fetch('/api/kernel/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patch: { desktop_layout: layout } }),
        });
        if (!r.ok) throw Error('Не удалось записать рабочий стол');
      }
    } catch (e) {
      for (const k of keys)
        before[k] == null ? local.removeItem(k) : local.setItem(k, before[k]);
      throw e;
    }
    if (cur.revision) local.setItem(cache, cur.revision);
    local.removeItem(user + '/autoDesktop');
    window.parent.location.reload();
  }
  async function command(id) {
    const [cmd, key, index] = id.split('/');
    if (cmd === 'offline') return offline();
    if (cmd === 'previewLocal') return preview(pins()[key], true);
    if (cmd === 'preview')
      return preview(
        listing.find((f) => f.id === key),
        false,
      );
    if (cmd === 'follow') {
      const selected = follows(),
        remove = selected.includes(folderId);
      if (
        !remove &&
        !confirm(
          'Хранить файлы этой папки на устройстве и загружать новые, пока приложение открыто?',
        )
      )
        return;
      local.setItem(
        followsKey(),
        JSON.stringify(
          remove
            ? selected.filter((k) => k !== folderId)
            : [...selected, folderId],
        ),
      );
      if (!remove) await synchronize();
      else
        toast(
          'Копии остались на устройстве. Их можно убрать в разделе «На устройстве».',
        );
      return home();
    }
    if (cmd === 'autoDesktop') {
      const k = scope() + '/autoDesktop';
      if (local.getItem(k)) local.removeItem(k);
      else {
        if (
          !confirm(
            'Сохранять изменения рабочего стола этого ПК, пока открыт Store? Копия с другого устройства потребует подтверждения.',
          )
        )
          return;
        if (!(await desktop('backup'))) return;
        local.setItem(k, '1');
      }
      return home();
    }
    if (cmd === 'home') return home();
    if (cmd === 'sync') {
      await synchronize();
      if ($('#cloudFiles')) await home();
      else await offline();
      return toast('Выбранные файлы синхронизированы');
    }
    if (['backup', 'recover', 'undo'].includes(cmd)) return desktop(cmd);
    if (cmd === 'folder') {
      folderId = key;
      trash = false;
      return home();
    }
    if (cmd === 'mkdir') {
      folderId = (await cloud('mkdir', { name: val('cloudName').trim() })).id;
      trash = false;
      return home();
    }
    if (cmd === 'photos' || cmd === 'upload')
      return $(cmd === 'photos' ? '#cloudPhotos' : '#cloudFiles').click();
    if (cmd === 'trash') {
      trash = !trash;
      return home();
    }
    if (cmd === 'local')
      return saveLocal(
        pins()[key].name,
        await storage('get', scope() + '/' + key),
      );
    if (cmd === 'unpin') {
      const list = pins();
      delete list[key];
      local.setItem(pinsKey(), JSON.stringify(list));
      await storage('delete', scope() + '/' + key);
      return $('#cloudFiles') ? home() : offline();
    }
    const f = listing.find((x) => x.id === key);
    const args = { folder: folderId, file: key, base: f?.head };
    if (cmd === 'download') return saveLocal(f.name, await read(folderId, f));
    if (cmd === 'pin') {
      await pin(folderId, f);
      return home();
    }
    if (cmd === 'links') {
      $('#cloudExtra').innerHTML = card(
        esc(f.name),
        tip('Ссылкой сможет воспользоваться любой получатель до её истечения.'),
        row(
          ...[
            [900, '15 минут'],
            [3600, '1 час'],
            [86400, 'Сутки'],
          ].map(([ttl, title]) => btn('link/' + key + '/' + ttl, title)),
          btn('unlink/' + key, 'Отозвать все ссылки'),
        ),
        '<div id="cloudLink"></div>',
      );
      return;
    }
    if (cmd === 'link') {
      const r = await cloud('link', { ...args, ttl: Number(index) });
      $('#cloudLink').innerHTML = input(
        'shareLink',
        'Действует до ' + date(r.expires),
        'text',
        server() + r.path,
        'readonly',
      );
      $('#shareLink').select();
      return;
    }
    if (cmd === 'history') {
      versions = (await cloud('history', args)).versions;
      $('#cloudExtra').innerHTML = card(
        esc(f.name),
        ...versions.map((v, i) =>
          row(
            date(v.created),
            labelSize(v.size),
            btn('version/' + key + '/' + i, 'Сохранить'),
            v.id === f.head
              ? 'Текущая'
              : btn('revert/' + key + '/' + i, 'Вернуть'),
          ),
        ),
        versions.length > 1 ? btn('prune/' + key, 'Удалить старые версии') : '',
      );
      return;
    }
    if (cmd === 'version')
      return saveLocal(f.name, await read(folderId, f, versions[index]));
    if (
      ['purge', 'prune', 'rmdir'].includes(cmd) &&
      !confirm('Удалить без возможности восстановления?')
    )
      return;
    if (cmd === 'revert') args.rev = versions[index].id;
    if (cmd === 'share' || cmd === 'unshare')
      args.email =
        cmd === 'share' ? val('cloudEmail') : decodeURIComponent(key);
    await cloud(cmd, args);
    return home();
  }
  function browserPanel(offlineOnly = false) {
    const b = (id, title) => button('browseSync:' + id, title);
    return (
      card(
        'Чтение без сети',
        tip('Текстовые копии сохраняются только на этом устройстве.'),
        row(b('save', 'Сохранить страницу'), b('pages', 'Мои страницы офлайн')),
        '<div id="reader"></div>',
      ) +
      (offlineOnly
        ? ''
        : card(
            'История и группы вкладок',
            tip(
              'По запросу объединяем историю и сохраняем открытые вкладки этого устройства. Приватные окна исключены.',
            ),
            row(
              b('sync', 'Синхронизировать'),
              b('sessions', 'Продолжить на устройстве'),
            ),
            '<div id="sessions"></div>',
          ) +
          card(
            'Зашифрованные пароли',
            tip(
              'Для синхронизации нужна отдельная секретная фраза. Сохраните её вне Luma. Восстановление через почту невозможно.',
            ),
            host.platform === 'windows'
              ? row(
                  b('vaultPut', 'Сохранить пароли ПК'),
                  b('vaultGet', 'Получить пароли'),
                )
              : row(
                  input(
                    'vaultPhrase',
                    'Секретная фраза',
                    'password',
                    '',
                    'autocomplete="off"',
                  ),
                  b('unlock', 'Открыть хранилище'),
                ),
            '<div id="vaultPanel"></div>',
          ))
    );
  }
  const pageKey = () =>
    'reading/' + server() + '/' + (cachedProfile()?.id || 'guest');
  let remoteSessions = [],
    remoteVault;
  const safeUrl = (u) =>
    validUrl(u) && !new URL(u).username && !new URL(u).password;
  function clean(items) {
    return (items || [])
      .filter(
        (t) =>
          t &&
          typeof t.url === 'string' &&
          t.url.length < 2048 &&
          safeUrl(t.url),
      )
      .map((t) => ({
        url: t.url,
        title: String(t.title || t.url).slice(0, 200),
        time: Number(t.time) || 0,
        group: String(t.group || '').slice(0, 50),
      }));
  }
  async function browser(id) {
    const [op, key] = id.split('/');
    const b = (id, title) => button('browseSync:' + id, title);
    if (['save', 'pages', 'read', 'remove'].includes(op)) {
      const bucket = pageKey(),
        pages = (await storage('get', bucket)) || [];
      if (op === 'save') {
        if (!host.article?.text || !safeUrl(host.url))
          throw Error('Откройте страницу с текстом');
        const next = [
          {
            url: host.url,
            title: host.article.title || host.url,
            text: host.article.text,
          },
          ...pages.filter((p) => p.url !== host.url),
        ];
        await storage('put', bucket, next);
        toast('Копия сохранена на устройстве');
        return browser('pages');
      }
      if (op === 'remove') {
        pages.splice(+key, 1);
        await storage('put', bucket, pages);
      }
      if (op === 'read') {
        $('#reader').innerHTML =
          row(b('pages', 'К списку')) +
          '<h3>' +
          esc(pages[key].title) +
          '</h3><p class="readerText">' +
          esc(pages[key].text) +
          '</p>';
        return;
      }
      $('#reader').innerHTML =
        pages
          .map((p, i) =>
            row(b('read/' + i, p.title), b('remove/' + i, 'Убрать')),
          )
          .join('') || tip('Список пуст');
      return;
    }
    if (op === 'resume') {
      const tabs = remoteSessions[+key].tabs;
      if (!confirm('Открыть вкладки этой группы (' + tabs.length + ')?'))
        return;
      send({ restoreTabs: tabs });
      return;
    }
    if (op === 'sync' || op === 'sessions') {
      const res = await api('sync', { kind: 'browser' });
      const state = res.value || { history: [], sessions: [] };
      if (op === 'sync') {
        const h = clean([...(host.history || []), ...state.history]).sort(
          (a, b) => b.time - a.time,
        );
        const history = [...new Map(h.map((i) => [i.url, i])).keys()]
          .map((url) => h.find((t) => t.url === url))
          .slice(0, 250);
        const sessions = [
          {
            id: me.device,
            name: host.platform,
            time: Date.now(),
            tabs: clean(host.tabs).slice(0, 50),
          },
          ...state.sessions.filter((s) => s.id !== me.device),
        ].slice(0, 6);
        await api('sync', {
          kind: 'browser',
          base: res.revision,
          value: { history, sessions },
        });
        host.history = history;
        send({ history });
        toast('Синхронизировано · ' + history.length + ' страниц');
        return;
      }
      remoteSessions = [];
      for (const s of state.sessions) {
        const tabs = clean(s.tabs).slice(0, 50);
        for (const group of new Set(tabs.map((t) => t.group))) {
          remoteSessions.push({
            ...s,
            group,
            tabs: tabs.filter((t) => t.group === group),
          });
        }
      }
      $('#sessions').innerHTML =
        remoteSessions
          .map((s, i) =>
            row(
              esc(s.name) + ' · ' + date(s.time / 1000),
              b('resume/' + i, (s.group || 'Вкладки') + ' · ' + s.tabs.length),
            ),
          )
          .join('') || tip('Сначала сохраните вкладки с другого устройства.');
      return;
    }
    if (op === 'vaultGet' || op === 'vaultPut') {
      const { value, revision } = await api('sync', { kind: 'vault' });
      if (op === 'vaultGet' && !value) throw Error('Нет копии хранилища');
      if (
        op === 'vaultPut' &&
        value &&
        !confirm(
          'Заменить облачную копию паролями этого ПК? Перед заменой получите пароли с другого устройства.',
        )
      )
        return;
      remoteVault = { revision, user: scope() };
      send({ vaultSync: op, envelope: op === 'vaultGet' ? value : null });
      return;
    }
    if (op === 'unlock') {
      const pass = val('vaultPhrase'),
        owner = scope(),
        panel = $('#vaultPanel');
      $('#vaultPhrase').value = '';
      $('#vaultPanel').replaceChildren();
      const { value } = await api('sync', { kind: 'vault' });
      if (!value) throw Error('Сохраните пароли в браузере на ПК.');
      const material = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(pass),
        'PBKDF2',
        false,
        ['deriveKey'],
      );
      const key = await crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: bytes(value.salt),
          iterations: 600000,
          hash: 'SHA-256',
        },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt'],
      );
      const data = await crypto.subtle
        .decrypt(
          { name: 'AES-GCM', iv: bytes(value.iv) },
          key,
          bytes(value.cipher),
        )
        .catch(() => {
          throw Error('Не удалось открыть хранилище');
        });
      const entries = JSON.parse(new TextDecoder().decode(data)).filter(
        (t) => t.password,
      );
      if (owner !== scope() || !panel.isConnected) return;
      panel.innerHTML =
        row(b('lock', 'Заблокировать')) +
        entries
          .map((v, i) =>
            row(
              esc(v.name || v.url),
              esc(v.username),
              b('reveal/' + i, 'Показать'),
            ),
          )
          .join('');
      panel.querySelectorAll('[data-cmd^="browseSync:reveal"]').forEach(
        (el, i) =>
          (el.onclick = (e) => {
            e.stopPropagation();
            el.textContent = entries[i].password;
            setTimeout(() => (el.textContent = 'Показать'), 10000);
          }),
      );
      const lock = () => panel.replaceChildren();
      setTimeout(lock, 60000);
      document.addEventListener('visibilitychange', lock, { once: true });
      return;
    }
    if (op === 'lock') $('#vaultPanel').replaceChildren();
  }
  window.vaultReady = async (payload) => {
    try {
      if (!remoteVault || remoteVault.user !== scope())
        throw Error('Сеанс изменён');
      await api('sync', {
        kind: 'vault',
        base: remoteVault.revision,
        value: payload,
      });
      toast('Зашифрованная копия сохранена');
    } catch (e) {
      toast(e.message);
    } finally {
      remoteVault = null;
    }
  };
  return {
    browserPanel,
    browser,
    home,
    command,
    storage,
    digest,
    upload,
    read,
    synchronize,
    background,
  };
})();
