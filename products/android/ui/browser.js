'use strict';
const $ = (selector) => document.querySelector(selector);
const escapeText = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const send = (action, data = {}) =>
  window.BrowserHost.post(JSON.stringify({ action, ...data }));
const wallpapers = {
  aurora: 'Сияние',
  dusk: 'Сумерки',
  coast: 'Побережье',
  midnight: 'Полночь',
  bay: 'Бухта',
  blossom: 'Цветение',
  stag: 'Лес',
  solid: 'Без фото',
};
const titles = {
  home: 'Главная',
  tabs: 'Вкладки',
  marks: 'Избранное',
  history: 'История',
  downloads: 'Загрузки',
  menu: 'Меню',
  settings: 'Настройки',
  theme: 'Оформление',
  reader: 'Режим чтения',
  edit: 'Редактор',
  error: 'Страница недоступна',
};
const defaults = [
  ['YouTube', 'https://www.youtube.com/'],
  ['Яндекс', 'https://ya.ru/'],
  ['VK', 'https://vk.com/'],
  ['Telegram', 'https://web.telegram.org/'],
  ['GitHub', 'https://github.com/'],
].map(([title, url]) => ({ title, url }));
const glyphs = { marks: 'bookmark', theme: 'palette', downloads: 'download' };
const label = (name, subtitle = '') =>
  '<span class="label"><b>' +
  escapeText(name) +
  '</b>' +
  (subtitle ? '<small>' + escapeText(subtitle) + '</small>' : '') +
  '</span>';
function button(cmd, glyph, text = '', title = '', active = false) {
  return (
    '<button type="button" data-do="' +
    escapeText(cmd) +
    '" ' +
    (title ? 'aria-label="' + escapeText(title) + '"' : '') +
    (active ? ' aria-pressed="true"' : '') +
    '>' +
    (glyph ? icon(glyph) : '') +
    (text ? '<span>' + escapeText(text) + '</span>' : '') +
    '</button>'
  );
}
function shortcut(item, i) {
  let name;
  try {
    name = new URL(item.url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
  if (!name) return '';
  const original = defaults.find((d) => d.url === item.url);
  return (
    '<button class="link" data-do="pin:' +
    i +
    '"><span class="site">' +
    (original ? brand(original.title) : escapeText(name[0].toUpperCase())) +
    '</span><span>' +
    escapeText(item.title || name) +
    '</span></button>'
  );
}
function input(id, name, value = '', max = 80) {
  return (
    '<label>' +
    name +
    '<input id="' +
    id +
    '" value="' +
    escapeText(value) +
    '" maxlength="' +
    max +
    '"></label>'
  );
}
let state,
  panel,
  pins,
  selected,
  editing,
  readerText = '',
  lastPanel,
  filter = '';
function clock() {
  if (!$('time')) return;
  const now = new Date();
  $('time').textContent = now.toLocaleTimeString('ru', {
    hour: '2-digit',
    minute: '2-digit',
  });
  $('#date').textContent = now.toLocaleDateString('ru', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
setInterval(clock, 10000);
function home() {
  return (
    '<section class="home"><div>' +
    (state.private
      ? icon('private') +
        '<h1>Инкогнито</h1><p>Без сохранения истории. Сайты и сеть всё ещё видят вашу активность.</p>'
      : '<time></time><div id="date"></div>') +
    '<form id="search">' +
    button(
      'engines',
      '',
      state.engine[0],
      'Поисковая система · ' + state.engine,
    ) +
    '<input id="term" type="text" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Поиск или адрес" placeholder="Поиск или адрес">' +
    button('voice', 'mic', '', 'Голосовой поиск') +
    button('go', 'forward', '', 'Открыть') +
    '</form>' +
    '<div id="suggest"></div><div class="links">' +
    pins.map(shortcut).join('') +
    (state.private
      ? ''
      : '<button class="link" data-do="edit:pins:-1"><span class="site">' +
        icon('plus') +
        '</span><span>Добавить</span></button>') +
    '</div></div></section>'
  );
}
const matches = (item) =>
  [item.title, item.url, item.group, item.folder]
    .join(' ')
    .toLowerCase()
    .includes(filter.trim().toLowerCase());
function listItem(cmd, glyph, title, subline, buttons = '', active = false) {
  return (
    '<div class="item' +
    (active ? ' selected' : '') +
    '"><button data-do="' +
    cmd +
    '">' +
    icon(glyph) +
    label(title, subline) +
    '</button>' +
    buttons +
    '</div>'
  );
}
function rows() {
  let items =
    panel === 'tabs'
      ? state.tabs
      : panel === 'marks'
        ? state.marks
        : state.history;
  let groups = new Map();
  items.forEach((t, i) => {
    if (!matches(t)) return;
    const group =
      panel === 'tabs'
        ? t.group
        : panel === 'marks'
          ? t.folder || 'Без папки'
          : new Date(t.time).toLocaleDateString('ru', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });
    const isTab = panel === 'tabs',
      isActive = isTab && i === state.active;
    const cmd = isTab ? 'select:' + i : 'open:' + panel + ':' + i;
    const actions =
      (panel !== 'history'
        ? button(
            'edit:' + panel + ':' + i,
            isTab ? 'folder' : 'edit',
            '',
            isTab ? 'Изменить группу' : 'Изменить закладку',
          )
        : '') +
      button(
        'remove:' + panel + ':' + i,
        'x',
        '',
        isTab ? 'Закрыть вкладку' : 'Удалить',
      );
    groups.set(
      group,
      (groups.get(group) || '') +
        listItem(
          cmd,
          isActive ? 'check' : t.sleeping ? 'sleep' : 'globe',
          t.title || t.url || 'Новая вкладка',
          t.url,
          actions,
          isActive,
        ),
    );
  });
  return (
    [...groups]
      .map(([name, html]) => '<h3>' + escapeText(name) + '</h3>' + html)
      .join('') ||
    '<p>' + (filter ? 'Нет совпадений' : 'Здесь пока пусто') + '</p>'
  );
}
function library() {
  let controls = '';
  if (panel === 'tabs')
    controls =
      button('new', 'plus', 'Новая') +
      (state.closed ? button('restore', 'history', 'Вернуть закрытую') : '');
  if (panel === 'marks')
    controls = button(
      'edit:marks:-1',
      'plus',
      state.url ? 'Добавить страницу' : 'Создать закладку',
    );
  if (panel === 'history') controls = button('erase:history', 'x', 'Очистить');
  return (
    '<div class="tools">' +
    controls +
    '</div><input type="search" placeholder="Найти" aria-label="Найти" id="filter" value="' +
    escapeText(filter) +
    '"><section id="list">' +
    rows() +
    '</section>'
  );
}
function preferences() {
  const toggle = (key, title) =>
    button(
      'toggle:' + key,
      state[key] ? 'check' : 'max',
      title,
      '',
      state[key],
    );
  return (
    '<h3>Поиск</h3><div id="engines" class="tools">' +
    ['Google', 'Яндекс', 'DuckDuckGo', 'Bing']
      .map((e) => button('engine:' + e, '', e, '', state.engine === e))
      .join('') +
    '</div>' +
    '<h3>Веб-страницы</h3><div class="tools">' +
    button('zoom:-10', 'min', '', 'Уменьшить текст') +
    'Текст ' +
    state.zoom +
    '%' +
    button('zoom:10', 'plus', '', 'Увеличить текст') +
    '</div>' +
    '<div class="grid">' +
    toggle('ads', 'Luma Shield') +
    toggle('cookies', 'Сторонние cookie') +
    (!state.private ? toggle('restore', 'Сохранять вкладки') : '') +
    (!state.tv ? toggle('top', 'Адресная строка сверху') : '') +
    button('theme', 'palette', 'Оформление') +
    '</div>' +
    '<h3>Конфиденциальность</h3><div class="tools">' +
    button('erase:cache', 'x', 'Очистить кеш') +
    button('erase:sites', 'x', 'Удалить данные сайтов') +
    '</div>' +
    '<p>Luma Browser 3.1 · Android WebView<br>Luma Shield использует домены EasyList и RU AdList.</p>'
  );
}
function menu() {
  let tools =
    button('new', 'plus', 'Новая вкладка') +
    button(
      'incognito',
      'private',
      state.private ? 'Выйти из инкогнито' : 'Инкогнито',
    ) +
    button('voice', 'mic', 'Голосовой поиск');
  if (!state.private)
    tools +=
      button('account', 'account', 'Luma ID · Устройства') +
      button('history', 'history', titles.history) +
      button('downloads', 'download', titles.downloads);
  if (state.remote) tools += button('disconnect', 'x', 'Отключить пульт');
  let page = '';
  if (state.url)
    page =
      '<h3>Страница</h3><div class="grid">' +
      button('reload', 'refresh', 'Обновить') +
      button('find', 'search', 'Найти на странице') +
      button('desktop', 'desktop', 'Версия для ПК', '', state.desktop) +
      button('reader', 'reader', 'Режим чтения') +
      button('translate', 'globe', 'Перевести на русский') +
      (state.tv ? button('pointer', 'eye', 'Экранный курсор') : '') +
      (!state.private
        ? button('copy', 'copy', 'Копировать ссылку') +
          button('share', 'share', 'Поделиться') +
          (!state.tv ? button('print', 'reader', 'Печать и PDF') : '') +
          button('edit:pins:-1', 'plus', 'На главную') +
          button('edit:marks:-1', 'bookmark', 'В избранное')
        : '') +
      button(
        'shield',
        'shield',
        state.protect
          ? 'Защита включена · ' + state.blocked
          : 'Защита отключена',
        'Защита на этом сайте',
        state.protect,
      ) +
      '</div>';
  return (
    (state.url
      ? listItem(
          'resume',
          state.url.startsWith('https://') ? 'lock' : 'globe',
          state.title || state.url,
          state.url,
        )
      : '') +
    page +
    '<h3>Браузер</h3><div class="grid">' +
    tools +
    button('theme', 'palette', 'Оформление') +
    button('settings', 'settings', 'Настройки') +
    '</div>'
  );
}
function editor() {
  const item =
    selected < 0
      ? state
      : editing === 'pins'
        ? pins[selected]
        : state[editing][selected];
  return (
    '<form id="edit">' +
    (editing === 'tabs'
      ? input('folder', 'Группа вкладки', item.group, 60)
      : input('name', 'Название', item.title) +
        input('url', 'Адрес', item.url, 4096) +
        (editing === 'marks'
          ? input('folder', 'Папка', item.folder, 60)
          : '')) +
    '<div class="tools">' +
    button('save', 'check', 'Сохранить') +
    button('cancel', 'x', 'Отмена') +
    '</div><p id="validation" role="alert"></p></form>'
  );
}
function contents() {
  switch (panel) {
    case 'menu':
      return menu();
    case 'settings':
      return preferences();
    case 'edit':
      return editor();
    case 'reader':
      return '<article>' + escapeText(readerText) + '</article>';
    case 'error':
      return (
        '<p>' +
        escapeText(state.error) +
        '</p>' +
        button('reload', 'refresh', 'Повторить')
      );
    case 'theme':
      return (
        '<div class="swatches">' +
        Object.entries(wallpapers)
          .map(
            ([key, title]) =>
              '<button class="' +
              key +
              '" data-do="wall:' +
              key +
              '" aria-pressed="' +
              (key === state.wall) +
              '"><span>' +
              title +
              '</span></button>',
          )
          .join('') +
        '</div>' +
        (state.private
          ? ''
          : '<h3>Быстрый доступ</h3>' +
            pins
              .map((p, i) =>
                listItem(
                  'edit:pins:' + i,
                  'edit',
                  p.title,
                  p.url,
                  button('remove:pins:' + i, 'x', '', 'Удалить'),
                ),
              )
              .join('') +
            button('edit:pins:-1', 'plus', 'Добавить сайт'))
      );
    case 'downloads':
      return (
        '<div class="tools">' +
        button('files', 'download', 'Все загрузки Android') +
        button('downloads', 'refresh', 'Обновить') +
        '</div>' +
        (state.files
          .map((p, i) =>
            listItem(
              'file:' + i,
              'download',
              p.title,
              p.status,
              p.pending
                ? button('cancelDownload:' + i, 'x', '', 'Отменить загрузку')
                : '',
            ),
          )
          .join('') || '<p>Нет загрузок</p>')
      );
    default:
      return library();
  }
}
function render(next, focus) {
  panel = next;
  const front = panel === 'home';
  document.body.className = [
    state.tv ? 'tv' : '',
    front ? state.wall : 'panel',
    state.private ? 'private' : '',
  ].join(' ');
  $('header').innerHTML = front
    ? '<strong>' +
      icon('sparkle') +
      'Luma Browser</strong><div>' +
      button('theme', 'palette', '', 'Оформление') +
      (state.private
        ? button('incognito', 'x', '', 'Выйти из инкогнито')
        : button('account', 'account', '', 'Luma ID')) +
      '</div>'
    : '<div>' +
      button('back', 'back', '', 'Назад') +
      '<h2>' +
      titles[panel] +
      '</h2></div>' +
      button('resume', 'x', '', 'Закрыть');
  const pages = state.private
    ? ['home', 'tabs', 'settings', 'menu']
    : ['home', 'marks', 'tabs', 'history', 'menu'];
  $('nav').innerHTML =
    pages
      .map((page) =>
        button(
          page,
          glyphs[page] || page,
          titles[page] + (page === 'tabs' ? ' · ' + state.tabs.length : ''),
          '',
          panel === page,
        ),
      )
      .join('') +
    (state.tv && !state.private
      ? button('downloads', 'download', 'Загрузки', '', panel === 'downloads')
      : '');
  $('main').innerHTML = front
    ? home()
    : '<section class="panelBody">' + contents() + '</section>';
  clock();
  if ($('#filter'))
    $('#filter').oninput = (e) => {
      filter = e.target.value;
      $('#list').innerHTML = rows();
    };
  if ($('#term'))
    $('#term').oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      $('#suggest').innerHTML = q
        ? state.history
            .map((t, i) => ({ ...t, i }))
            .filter((t) => (t.title + ' ' + t.url).toLowerCase().includes(q))
            .slice(0, 3)
            .map((t) =>
              listItem('open:history:' + t.i, 'history', t.title, t.url),
            )
            .join('')
        : '';
    };
  if (state.tv) {
    const target = focus
      ? [...document.querySelectorAll('button')].find(
          (b) => b.dataset.do === focus,
        )
      : null;
    (
      target ||
      $(front ? '#term' : 'main button, main input') ||
      $('header button')
    ).focus();
  }
  window.scrollTo(0, 0);
}
window.showPanel = (data, page, text) => {
  state = data;
  pins = data.pins || defaults;
  readerText = text || '';
  filter = '';
  render(page);
};
window.backPanel = () => {
  if (panel === 'edit') {
    render(lastPanel);
    return true;
  }
  if (panel === 'home' && !state.url) return false;
  send('resume');
  return true;
};
function save() {
  const folder = $('#folder')?.value.trim() || '';
  if (editing === 'tabs') return send('group', { index: selected, folder });
  let url = $('#url').value.trim();
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  try {
    const u = new URL(url);
    if (
      u.username ||
      u.password ||
      !['http:', 'https:'].includes(u.protocol) ||
      !u.hostname
    )
      throw Error();
    const entry = {
      title: $('#name').value.trim() || u.hostname,
      url: u.href,
      folder,
    };
    const list = editing === 'pins' ? [...pins] : [...state.marks];
    const old =
      selected < 0 ? list.findIndex((p) => p.url === entry.url) : selected;
    if (old < 0) list.push(entry);
    else list[old] = entry;
    send('save', {
      key: editing,
      items: list,
      page:
        editing === 'marks'
          ? 'marks'
          : lastPanel === 'theme'
            ? 'theme'
            : 'home',
    });
  } catch {
    $('#validation').textContent = 'Укажите адрес сайта без логина и пароля';
  }
}
function act(cmd) {
  const [key, a, b] = cmd.split(':');
  switch (key) {
    case 'go':
      if ($('#term').value.trim()) send('open', { url: $('#term').value });
      return;
    case 'engines':
      render('settings', 'engine:' + state.engine);
      return;
    case 'open':
      return send('open', { url: state[a][+b].url });
    case 'pin':
      return send('open', { url: pins[+a].url });
    case 'edit':
      lastPanel = panel;
      editing = a;
      selected = +b;
      return render('edit');
    case 'save':
      return save();
    case 'back':
    case 'cancel':
      return window.backPanel();
    case 'remove':
      if (a === 'tabs') return send('close', { index: +b });
      const list = a === 'pins' ? [...pins] : [...state[a]];
      list.splice(+b, 1);
      return send('save', { key: a, items: list, page: panel });
    case 'toggle':
    case 'engine':
    case 'zoom':
    case 'wall':
      return send('preference', {
        key: key === 'toggle' ? a : key,
        value: a,
        page: panel,
      });
    case 'marks':
    case 'history':
    case 'tabs':
    case 'theme':
    case 'menu':
    case 'settings':
      filter = '';
      return render(key);
    default:
      send(key, { index: Number(a) || 0, value: a });
  }
}
document.onclick = (e) => {
  const target = e.target.closest('button');
  if (target) {
    e.preventDefault();
    act(target.dataset.do);
  }
};
document.onsubmit = (e) => {
  e.preventDefault();
  act(e.target.id === 'edit' ? 'save' : 'go');
};
document.onkeydown = (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    window.backPanel();
  }
  if (
    e.key === 'Enter' &&
    e.target.tagName === 'INPUT' &&
    e.target.id !== 'filter'
  ) {
    e.preventDefault();
    act(panel === 'edit' ? 'save' : 'go');
  }
  if (state?.tv) {
    if (
      e.target.id === 'term' &&
      !e.target.value &&
      ['ArrowLeft', 'ArrowRight'].includes(e.key)
    ) {
      e.preventDefault();
      $(
        e.key === 'ArrowLeft' ? '[data-do=engines]' : '[data-do=voice]',
      ).focus();
    } else moveFocus(e);
  }
};
