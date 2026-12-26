'use strict';
// Shared browser and store controls, using the desktop Luma glyphs.
const paths = {
  cloud: 'M6 18a4 4 0 1 1 .4-8 6 6 0 0 1 11.5 1 3.5 3.5 0 1 1 .1 7Z',
  game: 'M9 6H15C19 5 20 7 21 12L22 17C22 20 19 20 17 18L15 16H9L7 18C5 20 2 20 2 17L3 12C4 7 5 5 9 6ZM6 11H10M8 9V13M15 12H15.2M18 10H18.2',
  check: 'M4 13L9 18 20 6',
  home: 'M3 10 12 3 21 10V20Q21 21 20 21H15V14H9V21H4Q3 21 3 20Z',
  bookmark: 'M5 5Q5 3 7 3H17Q19 3 19 5V21L12 16 5 21Z',
  history: 'M3 4V10H9M3.3 10A9 9 0 1 1 4 16 M12 7V12L15 14',
  download: 'M12 3V15M7 10L12 15 17 10M4 15V19Q4 21 6 21H18Q20 21 20 19V15',
  palette:
    'M14 21A9.2 9.2 0 1 1 21 12Q20.5 15 17 15H15C11 15 18 21 14 21ZM7 11h.5M10 7h.5M15 7.5h.5M17 11h.5',
  settings:
    'M10 2H14L15 4.5 17 5.6 19.5 5.3 21.6 8.8 20 11V13L21.6 15.2 19.5 18.7 17 18.4 15 19.5 14 22H10L9 19.5 7 18.4 4.5 18.7 2.4 15.2 4 13V11L2.4 8.8 4.5 5.3 7 5.6 9 4.5Z M15.5 12A3.5 3.5 0 1 1 8.5 12 3.5 3.5 0 1 1 15.5 12',
  plus: 'M12 5V19M5 12H19',
  min: 'M4 12H20',
  max: 'M4 4H20V20H4Z',
  x: 'M5 5 19 19M5 19 19 5',
  back: 'M20 12H4M11 5 4 12 11 19',
  forward: 'M4 12H20M13 5 20 12 13 19',
  refresh: 'M20 4V10H14M20 10A8.3 8.3 0 1 0 20 15',
  star: 'M12 2L15.1 8.5 22 9.4 17 14.4 18.2 21.4 12 18 5.8 21.4 7 14.4 2 9.4 8.9 8.5Z',
  sidebar: 'M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM9 4V20',
  menu: 'M3 6H21M3 12H21M3 18H21',
  search: 'M17.5 10.5A7 7 0 1 1 3.5 10.5 7 7 0 1 1 17.5 10.5M16 16L21 21',
  tune: 'M3 7H7M12 7H21M3 17H12M17 17H21M12 7A2.5 2.5 0 1 1 7 7 2.5 2.5 0 1 1 12 7M17 17A2.5 2.5 0 1 1 12 17 2.5 2.5 0 1 1 17 17',
  globe:
    'M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12M3 12H21M12 3Q4 12 12 21Q20 12 12 3',
  lock: 'M5 10H19V21H5ZM8 10V7A4 4 0 1 1 16 7V10',
  down: 'M6 9 12 15 18 9',
  sleep: 'M5 10H12L5 19H12M14 4H20L14 12H20',
  audio: 'M3 9H7L12 4V20L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
  mute: 'M3 9H7L12 4V20L7 15H3ZM16 9L22 15M22 9L16 15',
  full: 'M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15',
  edit: 'M4 16 16 4 20 8 8 20 3 21Z',
  key: 'M7.5 14.5A4.5 4.5 0 1 1 11.7 10H21V14H18V17H15V14H11.7A4.5 4.5 0 0 1 7.5 14.5Z',
  eye: 'M2 12S5.5 6 12 6s10 6 10 6-3.5 6-10 6S2 12 2 12ZM15 12A3 3 0 1 1 9 12 3 3 0 1 1 15 12',
  copy: 'M9 9H20V20H9ZM5 15H4Q3 15 3 14V4Q3 3 4 3H14Q15 3 15 4V5',
  upload: 'M12 15V3M8 7 12 3 16 7M4 17V19Q4 21 6 21H18Q20 21 20 19V17',
};
const icon = (k) =>
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
Object.assign(paths, {
  document: 'M6 2H14L19 7V22H6ZM14 2V8H19M9 12H16M9 16H16',
  photo: 'M3 4H21V20H3ZM3 17L8 12L12 16L16 11L21 16M15 8H15.1',
  film: 'M3 4H21V20H3ZM7 4V20M17 4V20M3 9H7M17 9H21M3 15H7M17 15H21',
  radio:
    'M12 12V21M8 8Q4 12 8 16M16 8Q20 12 16 16M5 5Q-2 12 5 19M19 5Q26 12 19 19M12 11V12',
  phone: 'M6 2H18V22H6ZM11 18H13',
  calendar: 'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M8 15H11',
  calc: 'M5 2H19V22H5ZM8 6H16V9H8ZM9 13H9.1M15 13H15.1M9 17H9.1M15 17H15.1',
  bolt: 'M14 2L4 14H11L10 22L20 10H13Z',
  code: 'M7 7L2 12L7 17M17 7L22 12L17 17M14 4L10 20',
  box: 'M12 2L21 7V17L12 22L3 17V7ZM3 7L12 12L21 7M12 12V22M8 5L16 9',
  store: 'M5 9Q5 7 7 7H17Q19 7 19 9L20.5 19Q20.8 21 18.8 21H5.2Q3.2 21 3.5 19ZM8.5 7V6a3.5 3.5 0 0 1 7 0v1M12 10.6Q12.5 13.7 15.4 14.2Q12.5 14.7 12 17.8Q11.5 14.7 8.6 14.2Q11.5 13.7 12 10.6Z',
  trash: 'M4 7H20M9 7V4H15V7M6 7L7 20Q7 21 8.5 21H15.5Q17 21 17 20L18 7M10 11V17M14 11V17',
  eyeOff: 'M3 3L21 21M10.6 10.6A2.5 2.5 0 0 0 13.4 13.4M9.4 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.3M6.2 6.2C3.6 8 2 12 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.6-1.1',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2c0-6 16-6 16 0v2',
  share: 'M4 12h15m-5-5 5 5-5 5M7 5H3v14h4',
  library: 'M4 4v16M9 4v16M13 5l6 15',
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v4M9 21h6',
  shield: 'M12 2l9 4v5q0 7-9 11-9-4-9-11V6ZM8 12l3 3 5-6',
  tabs: 'M8 3h11a2 2 0 0 1 2 2v11M3 9q0-2 2-2h10q2 0 2 2v10q0 2-2 2H5q-2 0-2-2Z',
  reader: 'M12 6q-4-3-10-1v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  private:
    'M2 12h20M6 12l2-9 4 2 4-2 2 9M10 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0h4a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  desktop: 'M3 4h18v13H3zM12 17v4m-4 0h8',
  folder: 'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  sparkle: 'M12 2Q13 10 22 12Q13 13 12 22Q10 13 2 12Q10 10 12 2Z',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM6 6h1v1H6zM17 6h1v1h-1zM6 17h1v1H6zM14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z',
  camera: 'M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  tv: 'M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 21h8M12 18v3',
});
// Android TV moves by screen position, including across rows of unequal width.
function moveFocus(event, scope = document) {
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key))
    return;
  const active = document.activeElement;
  const vertical = ['ArrowDown', 'ArrowUp'].includes(event.key);
  if (
    (!vertical && active.matches('input,textarea')) ||
    active.matches('select')
  )
    return;
  const dir = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1;
  const items = Array.from(
    scope.querySelectorAll(
      'button:enabled,input:enabled,summary,select,[tabindex="0"]',
    ),
  ).filter((n) => n.getClientRects().length);
  const rect = active.getBoundingClientRect();
  let best = Infinity,
    next;
  if (!items.includes(active)) next = items[0];
  else
    for (const el of items) {
      if (el === active) continue;
      const r = el.getBoundingClientRect();
      const dx = r.left + r.width / 2 - rect.left - rect.width / 2,
        dy = r.top + r.height / 2 - rect.top - rect.height / 2;
      const along = dir * (vertical ? dy : dx),
        across = Math.abs(vertical ? dx : dy);
      if (along < 3) continue;
      const overlap = vertical
        ? Math.min(r.right, rect.right) - Math.max(r.left, rect.left)
        : Math.min(r.bottom, rect.bottom) - Math.max(r.top, rect.top);
      const cost =
        along + across * (overlap > 0 ? 0.3 : 2.5) + (overlap > 0 ? 0 : 100);
      if (cost < best) {
        best = cost;
        next = el;
      }
    }
  if (next) {
    event.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
