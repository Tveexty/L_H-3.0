'use strict';
const $ = (s) => document.querySelector(s),
  view = $('#view'),
  local = localStorage;
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const button = (id, text, primary = false) =>
  '<button data-cmd="' +
  esc(id) +
  '" class="' +
  (primary ? 'primary' : '') +
  '">' +
  esc(text) +
  '</button>';
const input = (id, label, type = 'text', value = '') =>
  '<label>' +
  label +
  '<input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '"></label>';
const row = (...list) => '<div class="row">' + list.join('') + '</div>';
const card = (title, ...list) =>
  '<article><h2>' + esc(title) + '</h2>' + list.join('') + '</article>';
const val = (id) => $('#' + id)?.value || '';
let host,
  me,
  current,
  notice,
  polling = 0,
  inbox = [];
const defaultServer = 'https://account.luma-os.download';
const server = () =>
  host.kind === 'web' ? location.origin : local.server || defaultServer;
const validUrl = (u) => {
  try {
    return ['https:', 'http:'].includes(new URL(u).protocol);
  } catch {
    return false;
  }
};
function toast(msg) {
  clearTimeout(notice);
  $('output').textContent = msg;
  notice = setTimeout(() => ($('output').textContent = ''), 5500);
}
function send(data) {
  if (window.Luma) window.Luma.post(JSON.stringify(data));
  else window.chrome?.webview?.postMessage(data);
}
async function api(op, data = {}) {
  const base = server(),
    token = local.token;
  if (!base) throw Error('Укажите HTTPS-адрес сервера Luma Account');
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 20000);
  const r = await fetch(base + '/v1/' + op, {
    signal: abort.signal,
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({
      ...data,
      device: host.platform + ' · ' + host.kind,
    }),
  })
    .catch(() => {
      throw Error('Не удалось связаться с сервером Luma ID');
    })
    .finally(() => clearTimeout(timeout));
  const result = await r.json();
  if (base !== server() || token !== local.token) throw Error('Сеанс изменён');
  if (!r.ok) throw Error(result.error || 'Ошибка сервера');
  return result;
}
function menu() {
  const links =
    host.kind === 'store'
      ? [
          ['store', 'Обзор'],
          ['library', 'Библиотека'],
        ]
      : [];
  links.push(['account', 'Luma ID']);
  if (host.kind !== 'web')
    links.push(['share', host.kind === 'browser' ? 'Мои страницы' : 'Запросы']);
  $('nav').innerHTML = links
    .map(
      ([id, n]) =>
        '<button data-cmd="' +
        id +
        '" ' +
        (id === current ? 'aria-current="page"' : '') +
        '>' +
        icon(id === 'store' ? 'home' : id) +
        '<span>' +
        esc(n) +
        '</span></button>',
    )
    .join('');
}
function login() {
  const address =
    host.kind === 'web'
      ? ''
      : '<details class="server"><summary>' +
        icon('settings') +
        ' Сервер Luma ID</summary>' +
        input('origin', 'HTTPS-адрес', 'url', server()) +
        row(
          button('server', 'Сохранить'),
          button('defaultServer', 'По умолчанию'),
        ) +
        '</details>';
  view.innerHTML =
    '<div class="grid">' +
    card(
      'Войти в Luma ID',
      '<p>' + esc(new URL(server()).hostname) + '</p>',
      input('email', 'Почта', 'email'),
      input('password', 'Пароль от 10 символов', 'password'),
      input('otp', 'Код приложения 2FA, если включено'),
      row(button('login', 'Войти', true), button('pair', 'Войти по QR')),
      '<hr>',
      row(
        button('register', 'Регистрация'),
        button('recover', 'Восстановление'),
      ),
      '<div id="code"></div>',
    ) +
    '<div>' +
    address +
    '<div id="pair"></div></div></div>';
}
const active = (d) => d.expires * 1000 > Date.now();
function account() {
  if (!me) return login();
  const code = location.hash.match(/^#pair=([0-9a-f]{10})$/)?.[1] || '';
  view.innerHTML =
    '<div class="grid"><div>' +
    card(
      me.avatar + ' ' + me.name,
      '<p>Luma ID · ' + esc(me.id) + '<br>' + esc(me.email) + '</p>',
      input('name', 'Имя', 'text', me.name),
      input('avatar', 'Аватар · эмодзи', 'text', me.avatar),
      row(button('profile', 'Сохранить', true), button('logout', 'Выйти')),
      '<hr>',
      me.otp ? 'Второй фактор включён' : button('setup', 'Включить 2FA'),
      '<div id="otpbox"></div>',
    ) +
    card(
      'Привязать устройство',
      '<p>Подтверждайте только код со своего экрана. Устройство получит доступ к аккаунту.</p>',
      input('approval', 'Код с телевизора', 'text', code),
      button('approve', 'Подтвердить вход'),
    ) +
    '</div><div>' +
    card(
      'Сеансы и история входов',
      ...me.devices.map(
        (d) =>
          '<p>' +
          esc(d.name) +
          ' · ' +
          new Date(d.created * 1000).toLocaleString() +
          (d.id === me.device
            ? ' · здесь'
            : active(d)
              ? button('revoke:' + d.id, 'Завершить')
              : ' · завершён') +
          '</p>',
      ),
    ) +
    (host.kind === 'store'
      ? card(
          'Синхронизация по запросу',
          '<p>Сохраните выбранные данные и загрузите их на другом устройстве.</p>',
          ...['library', 'settings'].map((k, i) =>
            row(
              i ? 'Канал обновлений' : 'Библиотека',
              button('put:' + k, 'Сохранить'),
              button('get:' + k, 'Получить'),
            ),
          ),
        )
      : '') +
    '</div></div>';
}
async function refresh() {
  if (local.token) {
    try {
      me = await api('me');
    } catch (e) {
      me = null;
      toast(e.message);
    }
  }
}
async function authorize(session) {
  local.token = session.token;
  await refresh();
  account();
}
async function share() {
  if (!me) {
    current = 'account';
    menu();
    return login();
  }
  inbox = (await api('inbox')).items;
  if (host.kind === 'store') {
    const others = me.devices.filter(
      (d) => active(d) && d.id !== me.device && d.name.endsWith(' · store'),
    );
    view.innerHTML =
      card(
        'Запросы на установку',
        button('share', 'Проверить'),
        ...inbox.map((m, i) =>
          row(
            esc(m.url),
            m.url.startsWith('install:')
              ? button('accept:' + i, 'Получить пакет', true)
              : '',
            button('dismiss:' + i, 'Убрать'),
          ),
        ),
      ) +
      card(
        'Отправить на своё устройство',
        '<p>Получателю нужно открыть «Запросы» и подтвердить загрузку.</p>',
        ...others.map((d) =>
          row(
            esc(d.name),
            button('requestBrowser:' + d.id, 'Browser'),
            button('requestStore:' + d.id, 'Store'),
          ),
        ),
      );
    return;
  }
  const televisions = me.devices.filter(
    (d) => active(d) && d.name === 'tv · browser' && d.id !== me.device,
  );
  const remote =
    host.platform === 'tv'
      ? button('allowRemote', 'Разрешить пульт на 15 минут', true)
      : televisions
          .map((d) =>
            row(
              ...['up', 'down', 'back', 'forward', 'reload'].map((cmd, i) =>
                button(
                  'tv-' + cmd + ':' + d.id,
                  ['↑', '↓', 'Назад', 'Вперёд', 'Обновить'][i],
                ),
              ),
            ),
          )
          .join('');
  view.innerHTML =
    (remote
      ? card(
          'Пульт Android TV',
          '<p>На телевизоре откройте «Мои страницы» и разрешите управление.</p>',
          remote,
        )
      : '') +
    card(
      'Открытая страница',
      validUrl(host.url)
        ? '<p>' +
            esc(host.url) +
            '</p>' +
            row(
              ...me.devices
                .filter(
                  (d) =>
                    active(d) &&
                    d.id !== me.device &&
                    d.name.endsWith(' · browser'),
                )
                .map((d) => button('send:' + d.id, 'Отправить · ' + d.name)),
            )
        : 'Сначала откройте сайт',
    ) +
    card(
      'Полученные страницы',
      button('share', 'Проверить'),
      ...inbox.map(
        (m, i) =>
          '<p>' +
          esc(m.url) +
          '</p>' +
          row(
            button('open:' + i, 'Открыть'),
            button('dismiss:' + i, 'Удалить'),
          ),
      ),
    ) +
    card(
      'Закладки',
      '<p>Синхронизация объединит адреса с закладками Luma ID. Приватные окна исключены.</p>',
      button('merge', 'Объединить закладки', true),
    );
}
async function pair() {
  const id = ++polling,
    p = await api('pair');
  if (id !== polling) return;
  $('#pair').innerHTML = card(
    'Код действует 3 минуты',
    p.qr ? '<img src="' + esc(p.qr) + '" alt="QR для привязки">' : '',
    '<h1>' +
      esc(p.code) +
      '</h1>Откройте Luma ID на телефоне и подтвердите код.',
  );
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    if (id !== polling) return;
    const session = await api('poll', { secret: p.secret });
    if (session.token && id === polling) return authorize(session);
  }
  toast('Код истёк');
}
async function action(cmd) {
  const [op, id] = cmd.split(':');
  const credentials = {
    email: val('email'),
    password: val('password'),
    otp: val('otp'),
    code: val('pin'),
    name: val('name'),
  };
  if (op.startsWith('tv-')) return api('remote', { command: op.slice(3), id });
  switch (op) {
    case 'allowRemote':
      send({ remote: true, token: local.token, server: server() });
      return;
    case 'requestBrowser':
    case 'requestStore':
      await api('install', {
        id,
        product: op === 'requestStore' ? 'store' : 'browser',
      });
      toast('Запрос передан');
      return;
    case 'accept': {
      const product = inbox[id].url.split(':')[1];
      const index = packages.findIndex(
        (p) =>
          p.id === product &&
          p.platform === host.platform &&
          p.channel === channel(),
      );
      if (index < 0) throw Error('Нет совместимого пакета в выбранном канале');
      await storeAction('download', index);
      return;
    }
    case 'account':
    case 'store':
    case 'library':
    case 'share':
      polling++;
      current = op;
      search = '';
      category = 'all';
      detailsHash = '';
      window.scrollTo(0, 0);
      menu();
      if (op === 'account' || op === 'share') {
        await refresh();
        return op === 'account' ? account() : share();
      }
      return catalog();
    case 'defaultServer':
      $('#origin').value = defaultServer;
      return action('server');
    case 'server': {
      const u = new URL(val('origin'));
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        u.hash ||
        u.search ||
        u.pathname !== '/'
      )
        throw Error('Нужен HTTPS-адрес без пути');
      polling++;
      if (u.origin !== server()) {
        local.removeItem('token');
        me = null;
      }
      local.server = u.origin;
      toast('Адрес сохранён');
      return login();
    }
    case 'register':
    case 'recover': {
      const r = await api(op, { email: credentials.email });
      $('#code').innerHTML =
        '<p>' +
        esc(r.message) +
        '</p>' +
        input('pin', 'Код из письма') +
        (op === 'register'
          ? input('name', 'Имя') + button('verify', 'Создать Luma ID', true)
          : button('reset', 'Установить пароль из поля выше', true));
      return;
    }
    case 'login':
    case 'reset':
    case 'verify': {
      const generation = ++polling;
      const session = await api(op, credentials);
      if (generation === polling) return authorize(session);
      return;
    }
    case 'logout':
    case 'revoke':
      await api('revoke', { id: id || me.device });
      if (!id) {
        local.removeItem('token');
        me = null;
      }
      return action('account');
    case 'profile':
      await api('profile', { name: val('name'), avatar: val('avatar') });
      return action('account');
    case 'setup': {
      const t = await api(op);
      $('#otpbox').innerHTML =
        '<img alt="Настройка 2FA" src="' +
        esc(t.qr) +
        '"><p>' +
        esc(t.key) +
        '</p>' +
        input('otp', 'Код приложения') +
        button('enable', 'Подтвердить');
      return;
    }
    case 'enable':
      await api(op, { otp: val('otp') });
      return action('account');
    case 'approve':
      await api(op, { code: val('approval').trim() });
      location.hash = '';
      toast('Вход подтверждён');
      return;
    case 'pair':
      return pair();
    case 'open':
      if (validUrl(inbox[id].url)) send({ open: inbox[id].url });
      return;
    case 'dismiss':
      await api(op, { id: inbox[id].id });
      return share();
    case 'send':
      await api(op, { id, url: host.url });
      toast('Страница передана в папку получателя');
      return;
    case 'merge': {
      const cloud = (await api('sync', { kind: 'bookmarks' })).value || [];
      const list = [
        ...new Map(
          [...cloud, ...host.bookmarks]
            .filter((b) => validUrl(b?.url))
            .map((b) => [
              b.url,
              {
                url: b.url,
                title: String(b.title || b.url),
                folder: String(b.folder || '').slice(0, 60),
              },
            ]),
        ).values(),
      ];
      await api('sync', { kind: 'bookmarks', value: list });
      host.bookmarks = list;
      send({ bookmarks: list });
      toast('Закладок в аккаунте · ' + list.length);
      return;
    }
    case 'put':
      await api('sync', {
        kind: id,
        value: id === 'settings' ? channel() : library(),
      });
      toast('Сохранено в аккаунте');
      return;
    case 'get': {
      const { value } = await api('sync', { kind: id });
      if (id === 'library' && Array.isArray(value))
        local.library = JSON.stringify([...new Set([...value, ...library()])]);
      else if (id === 'settings' && ['stable', 'test'].includes(value))
        local.channel = value;
      else throw Error('В аккаунте пока нет данных');
      toast('Данные получены');
      return;
    }
    default:
      return storeAction(op, id);
  }
}
document.onclick = (e) => {
  const cmd = e.target.closest('button')?.dataset.cmd;
  if (cmd)
    action(cmd)
      .then(() => {
        if (
          host.platform === 'tv' &&
          document.activeElement === document.body
        ) {
          focusCmd(cmd);
          if (document.activeElement === document.body)
            $('#view button, #view input')?.focus();
        }
      })
      .catch((e) => toast(e.message));
};
document.onkeydown = (e) => {
  if (e.key === 'Escape' && window.goBack()) e.preventDefault();
  if (host?.platform === 'tv') moveFocus(e);
};
const root = 'https://raw.githubusercontent.com/Tveexty/L_H-3.0/release/2.2/';
const channel = () => local.channel || 'stable';
const library = () => JSON.parse(local.library || '[]');
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let packages = [],
  jobs = [],
  busy = false;
async function checked(envelope) {
  const key = await crypto.subtle.importKey(
    'spki',
    bytes(
      'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE9wXvyosS9k/OYzGLFQhE1zuwSDi2d0P4821NVDKz8+J/hmQAkft818mnNaXmy1YYeRGmt7RaMor4aeLtlUhVzA==',
    ),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  const payload = bytes(envelope.payload);
  if (
    !(await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      bytes(envelope.signature),
      payload,
    ))
  )
    throw Error('Неверная подпись каталога');
  return JSON.parse(new TextDecoder().decode(payload)).packages;
}
async function update() {
  try {
    const r = await fetch(root + 'products/catalog.json', {
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!r.ok) throw Error('Каталог недоступен');
    const env = await r.json();
    const fresh = await checked(env);
    if (local.catalog && local.catalog !== JSON.stringify(env)) {
      const older = await checked(JSON.parse(local.catalog)).catch(() => []);
      if (
        older.some(
          (p) =>
            p.platform === 'windows' &&
            fresh.some(
              (n) =>
                n.id === p.id &&
                n.platform === p.platform &&
                n.version !== p.version,
            ),
        )
      )
        local.previous = local.catalog;
    }
    packages = fresh;
    if (local.previous) {
      const previous = await checked(JSON.parse(local.previous)).catch(
        () => [],
      );
      packages.push(
        ...previous
          .filter(
            (p) =>
              p.platform === 'windows' &&
              fresh.some(
                (n) =>
                  n.id === p.id &&
                  n.platform === p.platform &&
                  n.version !== p.version,
              ),
          )
          .map((p) => ({ ...p, rollback: true })),
      );
    }
    local.catalog = JSON.stringify(env);
    catalogStatus = 'Подпись каталога проверена';
  } catch (e) {
    catalogStatus = local.catalog
      ? 'Сохранённый каталог · подпись проверена'
      : 'Каталог недоступен';
    toast(e.message);
    if (local.catalog) packages = await checked(JSON.parse(local.catalog));
  }
  if (['store', 'library'].includes(current)) {
    const typing = document.activeElement?.id === 'query';
    catalog();
    if (typing) $('#query')?.focus();
  }
}
let search = '',
  category = 'all',
  detailsHash = '',
  featured = 0,
  catalogStatus = 'Проверка каталога…';
const device = () =>
  ({ windows: 'Windows', android: 'Android', tv: 'Android TV' })[host.platform];
const genre = (p) =>
  ({ browser: 'Интернет', store: 'Инструменты' })[p.id] || 'Система';
const size = (p) =>
  (p.size / 1048576).toLocaleString('ru', { maximumFractionDigits: 2 }) + ' МБ';
const logo = (p) =>
  '<span aria-hidden="true" class="appIcon ' +
  esc(p.id) +
  '">' +
  icon(
    { browser: 'globe', store: 'store', ospro: 'sparkle' }[p.id] || 'desktop',
  ) +
  '</span>';
function tool(cmd, glyph, title, active = false) {
  return (
    '<button class="tool" type="button" data-cmd="' +
    esc(cmd) +
    '" aria-label="' +
    esc(title) +
    '" title="' +
    esc(title) +
    '"' +
    (active ? ' aria-pressed="true"' : '') +
    '>' +
    icon(glyph) +
    '</button>'
  );
}
function packageActions(p) {
  const index = packages.indexOf(p),
    saved = library().includes(p.id);
  const installed = host.installed?.[p.id];
  const same =
    installed &&
    installed.localeCompare(p.version, 'en', { numeric: true }) >= 0;
  const download = p.rollback
    ? 'Скачать предыдущую'
    : host.platform === 'windows'
      ? 'Скачать'
      : same
        ? p.id === 'browser'
          ? 'Открыть'
          : 'Установлено'
        : installed
          ? 'Обновить'
          : 'Установить';
  const act = same
    ? p.id === 'store'
      ? '<span class="installed">' + icon('check') + download + '</span>'
      : button('launch', download, true)
    : button('download:' + index, download, true);
  return (
    '<div class="actions">' +
    act +
    tool(
      'favorite:' + index,
      saved ? 'check' : 'bookmark',
      saved ? 'Убрать из библиотеки' : 'В библиотеку',
      saved,
    ) +
    '</div>'
  );
}
function listing(p) {
  return (
    '<article class="listing"><button class="identity" data-cmd="details:' +
    packages.indexOf(p) +
    '">' +
    logo(p) +
    '<span><b>' +
    esc(p.name) +
    '</b><small>' +
    genre(p) +
    ' · ' +
    size(p) +
    '</small></span></button>' +
    packageActions(p) +
    '</article>'
  );
}
function packagePage(p) {
  const previous = packages.find(
    (a) => a.rollback && a.id === p.id && a.platform === p.platform,
  );
  return (
    '<button class="goBack" data-cmd="return">' +
    icon('back') +
    (current === 'library' ? 'Библиотека' : 'Каталог') +
    '</button>' +
    '<div class="product"><div class="productHead">' +
    logo(p) +
    '<div><h1>' +
    esc(p.name) +
    '</h1><small>Luma OS　·　' +
    genre(p) +
    '</small></div>' +
    packageActions(p) +
    '</div>' +
    '<div class="stats"><div><b>' +
    esc(p.version) +
    '</b>Версия</div><div><b>' +
    size(p) +
    '</b>Размер</div><div><b>' +
    esc(p.requirements) +
    '</b>Требования</div></div>' +
    '<div class="productBody"><div><h2>О приложении</h2><p>' +
    esc(p.description) +
    '</p>' +
    '<details><summary>' +
    icon('shield') +
    ' Подпись каталога проверена</summary><p>' +
    esc(p.file) +
    '</p><small>SHA-256 · ' +
    esc(p.hash) +
    '</small></details>' +
    (previous
      ? '<h2>Предыдущая версия</h2>' +
        button(
          'download:' + packages.indexOf(previous),
          'Скачать ' + previous.version,
        )
      : '') +
    '</div>' +
    (p.image
      ? '<img class="art" alt="Интерфейс ' +
        esc(p.name) +
        '" src="' +
        esc(root + p.image) +
        '">'
      : '') +
    '</div></div>'
  );
}
function focusCmd(cmd) {
  for (const b of document.querySelectorAll('button[data-cmd]'))
    if (b.dataset.cmd === cmd) {
      b.focus({ preventScroll: true });
      return;
    }
}
function catalog() {
  const selected = packages.find((p) => p.hash === detailsHash && !p.rollback);
  if (selected) {
    view.innerHTML = packagePage(selected);
    return;
  }
  detailsHash = '';
  const candidates = packages.filter(
    (p) =>
      p.platform === host.platform &&
      p.channel === channel() &&
      !p.rollback &&
      (current === 'store' || library().includes(p.id)),
  );
  const groups = [...new Set(candidates.map(genre))];
  if (!groups.includes(category)) category = 'all';
  const filters = ['all', ...groups]
    .map(
      (key) =>
        '<button data-cmd="filter:' +
        key +
        '" aria-pressed="' +
        (key === category) +
        '">' +
        (key === 'all' ? 'Все' : key) +
        '</button>',
    )
    .join('');
  view.innerHTML =
    '<div class="catalogHead"><label class="query">' +
    icon('search') +
    '<input type="search" id="query" placeholder="Найти приложение" aria-label="Найти приложение" value="' +
    esc(search) +
    '"></label>' +
    tool('refresh', 'refresh', 'Проверить обновления') +
    '<button class="channel ' +
    channel() +
    '" aria-label="Канал обновлений" data-cmd="channel">' +
    icon('tune') +
    (channel() === 'stable' ? 'Стабильный' : 'Тестовый') +
    '</button></div>' +
    '<div class="chips">' +
    filters +
    '</div><div id="results"></div>';
  function show() {
    const found = candidates.filter(
      (p) =>
        (category === 'all' || category === genre(p)) &&
        [p.name, genre(p), p.description]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
    const browsing =
      current === 'store' && category === 'all' && !search.trim();
    const hero = found[featured % found.length];
    let content = '';
    if (browsing && hero) {
      const titles = {
        browser: 'Интернет на ваших устройствах',
        store: 'Все приложения Luma',
        osbase: 'Ваш рабочий стол',
        ospro: 'Рабочий стол для профи',
      };
      content =
        '<div class="spotlight ' +
        esc(hero.id) +
        '"><div><strong>' +
        icon('sparkle') +
        ' Выбор Luma</strong><h1>' +
        titles[hero.id] +
        '</h1>' +
        '<button data-cmd="details:' +
        packages.indexOf(hero) +
        '">' +
        esc(hero.name) +
        ' ' +
        icon('forward') +
        '</button></div>' +
        (found.length > 1
          ? '<div class="pager">' +
            found
              .map(
                (p, i) =>
                  '<button data-cmd="feature:' +
                  i +
                  '" aria-label="' +
                  esc(p.name) +
                  '" aria-pressed="' +
                  (p === hero) +
                  '"></button>',
              )
              .join('') +
            '</div>'
          : '') +
        '</div>';
    }
    content +=
      '<div class="sectionTitle"><h2>' +
      (search
        ? 'Результаты поиска'
        : current === 'library'
          ? 'Библиотека'
          : 'Для ' + device()) +
      '</h2><small>' +
      found.length +
      ' из ' +
      candidates.length +
      '</small></div>';
    if (found.length)
      content +=
        '<div class="listings">' + found.map(listing).join('') + '</div>';
    else
      content +=
        '<div class="empty">' +
        icon(search ? 'search' : 'library') +
        '<h2>' +
        (search
          ? 'Ничего не найдено'
          : current === 'library'
            ? 'Сохраните приложения из каталога'
            : channel() === 'test'
              ? 'В тестовом канале пока пусто'
              : catalogStatus) +
        '</h2>' +
        button('reset', 'Все приложения') +
        '</div>';
    $('#results').innerHTML =
      content +
      '<div class="catalogStatus">' +
      icon('shield') +
      esc(catalogStatus) +
      '</div>';
  }
  $('#query').oninput = (e) => {
    search = e.target.value;
    show();
  };
  show();
}
window.goBack = () => {
  if (detailsHash) {
    void storeAction('return');
    return true;
  }
  if (
    host.kind === 'store' &&
    (current !== 'store' || search || category !== 'all')
  ) {
    void action('store');
    return true;
  }
  if (host.kind === 'browser' && current === 'share') {
    void action('account');
    return true;
  }
  return false;
};
function renderQueue() {
  $('#queue').innerHTML = jobs
    .map((j, i) =>
      card(
        j.p.name,
        '<progress max="' + j.p.size + '" value="' + j.count + '"></progress>',
        row(
          esc(j.state),
          j.done
            ? button('save:' + i, 'Сохранить ещё раз')
            : j.paused
              ? button('resume:' + i, 'Продолжить')
              : button('pause:' + i, 'Пауза'),
          button('remove:' + i, 'Убрать'),
        ),
      ),
    )
    .join('');
}
async function storeAction(op, id) {
  const j = jobs[id],
    p = packages[id];
  switch (op) {
    case 'details':
      detailsHash = p.hash;
      catalog();
      window.scrollTo(0, 0);
      return;
    case 'return': {
      const i = packages.findIndex((p) => p.hash === detailsHash);
      detailsHash = '';
      catalog();
      focusCmd('details:' + i);
      document.activeElement.scrollIntoView({ block: 'nearest' });
      return;
    }
    case 'launch':
      return window.Luma?.launchBrowser();
    case 'filter':
      category = id;
      return catalog();
    case 'feature':
      featured = +id;
      return catalog();
    case 'reset':
      local.channel = 'stable';
      return action('store');
    case 'channel':
      local.channel = channel() === 'stable' ? 'test' : 'stable';
      return catalog();
    case 'refresh':
      await update();
      toast(catalogStatus);
      return;
    case 'favorite':
      local.library = JSON.stringify(
        library().includes(p.id)
          ? library().filter((v) => v !== p.id)
          : [...library(), p.id],
      );
      return catalog();
    case 'download':
      if (jobs.some((x) => x.p.hash === p.hash)) {
        toast('Файл уже в очереди');
        return;
      }
      jobs.push({ p, count: 0, parts: [], state: 'Ожидает' });
      requestAnimationFrame(() =>
        $('#queue').scrollIntoView({ block: 'nearest' }),
      );
      break;
    case 'pause':
      j.paused = true;
      j.state = 'Пауза';
      j.controller?.abort();
      break;
    case 'resume':
      j.paused = false;
      j.state = 'Ожидает';
      break;
    case 'remove':
      j.paused = true;
      j.controller?.abort();
      jobs.splice(+id, 1);
      break;
    case 'save':
      return save(j);
  }
  renderQueue();
  await pump();
}
async function save(j) {
  if (window.Luma) {
    window.Luma.begin(j.p.file, j.p.hash);
    for (let i = 0; i < j.data.length; i += 24576)
      window.Luma.write(
        btoa(String.fromCharCode(...j.data.subarray(i, i + 24576))),
      );
    window.Luma.install();
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([j.data]));
    a.download = j.p.file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
}
async function pump() {
  if (busy) return;
  const j = jobs.find((j) => !j.paused && !j.done);
  if (!j) return;
  busy = true;
  try {
    j.controller = new AbortController();
    j.state = 'Загрузка';
    renderQueue();
    const r = await fetch(root + j.p.path, {
      headers: j.count ? { Range: 'bytes=' + j.count + '-' } : {},
      signal: j.controller.signal,
      credentials: 'omit',
    });
    if (r.status === 416) {
      j.parts = [];
      j.count = 0;
      throw Error('Повторите загрузку');
    }
    if (!r.ok) throw Error('HTTP ' + r.status);
    if (
      r.status === 206 &&
      !r.headers.get('Content-Range')?.startsWith('bytes ' + j.count + '-')
    ) {
      j.count = 0;
      j.parts = [];
      throw Error(
        'Сервер не подтвердил продолжение загрузки. Повторите с начала.',
      );
    }
    if (r.status !== 206) {
      j.count = 0;
      j.parts = [];
    }
    const reader = r.body.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (j.paused) {
        await reader.cancel();
        return;
      }
      if (j.count + value.length > j.p.size) {
        await reader.cancel();
        throw Error('Неверный размер');
      }
      j.parts.push(value);
      j.count += value.length;
      const progress = document.querySelectorAll('progress')[jobs.indexOf(j)];
      if (progress) progress.value = j.count;
    }
    if (j.count !== j.p.size) throw Error('Загрузка прервана');
    const data = await new Blob(j.parts).arrayBuffer();
    const hash = [
      ...new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
    ]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    if (hash !== j.p.hash) {
      j.count = 0;
      j.parts = [];
      throw Error('Неверная контрольная сумма');
    }
    if (!j.paused) {
      j.done = true;
      j.state = 'Проверено · подтвердите сохранение или установку';
      j.data = new Uint8Array(data);
      j.parts = [];
      await save(j);
    }
  } catch (e) {
    if (!j.paused) {
      if (j.done) {
        j.state = 'Файл проверен. Повторите сохранение или установку';
        return;
      }
      j.state = e.message;
      j.paused = true;
    }
  } finally {
    busy = false;
    renderQueue();
    void pump();
  }
}
window.installedChanged = (values) => {
  host.installed = values;
  if (['store', 'library'].includes(current)) catalog();
};
window.boot = async (config) => {
  host = config;
  if (host.platform.includes('tv')) document.body.classList.add('tv');
  if (host.kind === 'store') {
    document.body.classList.add('shop');
    document.title = 'Luma Store';
    $('#brand').innerHTML = icon('store') + 'Luma Store';
    current = 'store';
    menu();
    catalog();
    await update();
  } else {
    $('#brand').innerHTML = icon('sparkle') + 'Luma ID';
    await action('account');
  }
  if (host.platform === 'tv') document.querySelector('button')?.focus();
};
if (location.hostname !== 'client.luma.invalid')
  window.boot({ kind: 'web', platform: 'web' });
