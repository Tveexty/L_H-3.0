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
const button = (id, text, primary = false, extraCls = '') =>
  '<button type="button" data-cmd="' +
  esc(id) +
  '" class="' +
  (primary ? 'primary ' : '') +
  extraCls +
  '">' +
  esc(text) +
  '</button>';
const input = (id, label, type = 'text', value = '', extra = '') =>
  '<label>' +
  label +
  '<input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  extra +
  '></label>';
const row = (...list) => '<div class="row">' + list.join('') + '</div>';
const card = (title, ...list) =>
  '<article><h2>' + esc(title) + '</h2>' + list.join('') + '</article>';
const val = (id) => $('#' + id)?.value || '';
let host,
  me,
  current,
  notice,
  polling = 0,
  inbox = [],
  totpTimer = 0,
  qrStream = null,
  qrScanTimer = 0,
  qrScanMode = 'pair',
  qrBusy = false,
  pendingAvatarImage = undefined,
  pendingPairingCode = '',
  showAddTotp = false;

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
const safeImageUrl = (u) => {
  if (!u || typeof u !== 'string') return '';
  if (/^data:image\/(jpeg|png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(u))
    return u;
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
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
function renderAvatar(profile, cls = '') {
  const src = profile?.avatar_image || '';
  if (src && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src)) {
    return (
      '<img class="avatarImg ' +
      esc(cls) +
      '" src="' +
      esc(src) +
      '" alt="Аватар">'
    );
  }
  return (
    '<span class="avatarEmoji ' +
    esc(cls) +
    '">' +
    esc(profile?.avatar || '❄') +
    '</span>'
  );
}
function cachedProfile() {
  if (me) return me;
  try {
    const p = JSON.parse(local.ssoProfile || 'null');
    return p && p.name ? p : null;
  } catch {
    return null;
  }
}
function pushSsoSession(signedOut = false) {
  if (!host) return;
  const now = Date.now();
  const profile =
    !signedOut && me
      ? {
          id: me.id,
          name: me.name,
          email: me.email,
          avatar: me.avatar || '❄',
          avatar_image: me.avatar_image || '',
        }
      : null;
  const payload = {
    server: server(),
    token: signedOut ? '' : local.token || '',
    signedOut: Boolean(signedOut),
    updatedAt: now,
    profile,
  };
  local.ssoUpdatedAt = String(now);
  if (profile) local.ssoProfile = JSON.stringify(profile);
  else local.removeItem('ssoProfile');
  if(host.kind==='web')return;
  try {
    if (window.Luma?.saveSso) {
      window.Luma.saveSso(JSON.stringify(payload));
    } else if (window.chrome?.webview) {
      window.chrome.webview.postMessage({
        op: signedOut ? 'ssoClear' : 'ssoSave',
        sso: payload,
      });
    } else if (embedded) {
      if (signedOut) local.removeItem('embeddedSignedIn');
      else local.embeddedSignedIn = '1';
      // The kernel has already persisted /me. Never replace its session with an empty JS token.
      if (!signedOut) {
        window.parent.postMessage({type:'luma-sso-updated'},location.origin);
        return;
      }
      fetch('/api/kernel/luma-id/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .catch(() => {})
        .finally(() => {
          try {
            window.parent.postMessage({ type: 'luma-sso-updated' }, location.origin);
          } catch {}
        });
    }
  } catch {}
}
function applyIncomingSso(sso) {
  if (!sso || typeof sso !== 'object') return false;
  const incomingTs = Number(sso.updatedAt || 0);
  const localTs = Number(local.ssoUpdatedAt || 0);
  if (!incomingTs || incomingTs < localTs) return false;
  if (sso.signedOut) {
    const changed = Boolean(local.token || me || local.embeddedSignedIn);
    local.removeItem('token');
    local.removeItem('ssoProfile');
    local.removeItem('embeddedSignedIn');
    local.ssoUpdatedAt = String(incomingTs);
    me = null;
    return changed;
  }
  if (sso.token && typeof sso.token === 'string') {
    if (sso.token!==local.token) {me=null;pendingAvatarImage=undefined;}
    const changed =
      local.token !== sso.token ||
      (sso.server && local.server !== sso.server) ||
      JSON.stringify(sso.profile || null) !== (local.ssoProfile || 'null');
    local.token = sso.token;
    if (sso.server && validUrl(sso.server)) local.server = sso.server;
    if (sso.profile && typeof sso.profile === 'object') {
      local.ssoProfile = JSON.stringify(sso.profile);
      if (me && me.id === sso.profile.id) {
        me.name = sso.profile.name || me.name;
        me.avatar = sso.profile.avatar || me.avatar;
        me.avatar_image = sso.profile.avatar_image || '';
      }
    }
    local.ssoUpdatedAt = String(incomingTs);
    return changed;
  }
  return false;
}
window.ssoChanged = async (rawSso) => {
  const sso = typeof rawSso === 'string' ? JSON.parse(rawSso || 'null') : rawSso;
  const changed = applyIncomingSso(sso);
  if (!changed) return;
  if(current==='cloud'){view.replaceChildren();current='account';}
  if (local.token) await refresh(true);
  menu();
  if (current === 'account') account();
  else if (current === 'totp') totpView();
  else if (current === 'devices') devicesView();
  else if (current === 'share') void share();
};
async function api(op, data = {}) {
  const base = server(),
    token = local.token;
  if (!base) throw Error('Укажите HTTPS-адрес сервера Luma Account');
  if (embedded) {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 20000);
    const r = await fetch('/api/kernel/luma-id/api', {
      signal: abort.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        op,
        server: base,
        payload: { ...data, device: 'windows · store' },
      }),
    })
      .catch(() => {
        throw Error('Не удалось связаться с сервером Luma ID');
      })
      .finally(() => clearTimeout(timeout));
    const result = await r.json().catch(() => ({}));
    if (op === 'me' && r.status === 401) {
      me = null;
      local.removeItem('token');
      if (embedded) {
        local.removeItem('ssoProfile');
        local.removeItem('embeddedSignedIn');
      } else pushSsoSession(true);
      menu();
      if (['cloud', 'account', 'share', 'devices', 'totp'].includes(current))
        login();
    }
    if (!r.ok) throw Error(result.error || 'Ошибка сервера');
    if (['login', 'verify', 'reset', 'poll'].includes(op) && result.token) {
      local.embeddedSignedIn = '1';
      try {
        window.parent.postMessage(
          { type: 'luma-sso-updated' },
          location.origin,
        );
      } catch {}
    } else if (['profile', 'revoke', 'logout'].includes(op)) {
      if (op === 'logout') local.removeItem('embeddedSignedIn');
      try {
        window.parent.postMessage(
          { type: 'luma-sso-updated' },
          location.origin,
        );
      } catch {}
    }
    return result;
  }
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
  if (op === 'me' && r.status === 401) {
    me = null;
    local.removeItem('token');
    if (embedded) {
      local.removeItem('ssoProfile');
      local.removeItem('embeddedSignedIn');
    } else pushSsoSession(true);
    menu();
    if (['cloud', 'account', 'share', 'devices', 'totp'].includes(current))
      login();
  }
  if (!r.ok) throw Error(result.error || 'Ошибка сервера');
  return result;
}
function stopTotpTimer() {
  if (totpTimer) {
    clearInterval(totpTimer);
    totpTimer = 0;
  }
}
function menu() {
  const prof = cachedProfile();
  const updCount = host.kind === 'store' ? availableUpdates().length : 0;
  const links =
    host.kind === 'store'
      ? [
          ['store', 'Обзор'],
          ['library', 'Библиотека'],
        ]
      : host.kind === 'id'
        ? [
            ['account', 'Профиль'],
            ['totp', '2FA Ключ'],
            ['devices', 'Устройства'],
          ]
        : [];
  if (host.kind !== 'web' && host.kind !== 'id')
    links.push(['share', host.kind === 'browser' ? 'Мои страницы' : 'Запросы']);
  if (prof) links.push(['cloud', 'Облако']);
  if (host.kind !== 'id') links.push(['account', 'Luma ID']);
  $('nav').innerHTML = links
    .map(([id, n]) => {
      const isProfile = id === 'account' && host.kind !== 'id';
      const glyph =
        id === 'account' && prof
          ? '<span class="navAvatarWrap">' +
            renderAvatar(prof, 'navAvatar') +
            '<i class="navOnlineDot" aria-hidden="true"></i></span>'
          : icon(
              id === 'store'
                ? 'home'
                : id === 'totp'
                  ? 'key'
                  : id === 'devices'
                    ? 'desktop'
                    : id,
            );
      const badge =
        id === 'library' && updCount > 0
          ? '<i class="navBadge" aria-label="Доступно обновлений: ' +
            updCount +
            '">' +
            updCount +
            '</i>'
          : '';
      const label =
        isProfile && prof?.name
          ? '<span class="navProfileText"><span>' +
            esc(n) +
            '</span><small class="navSub">' +
            esc(prof.name) +
            '</small></span>'
          : '<span>' + esc(n) + '</span>';
      const cls = isProfile
        ? ' class="navProfile' + (prof ? ' is-signed' : '') + '"'
        : '';
      return (
        '<button type="button"' +
        cls +
        ' data-cmd="' +
        id +
        '" ' +
        (id === current ? 'aria-current="page"' : '') +
        '>' +
        glyph +
        label +
        badge +
        '</button>'
      );
    })
    .join('');
}

// ---- RFC 6238 TOTP (HMAC-SHA-1, 30s period, 6 digits) ----
function base32Decode(str) {
  const clean = String(str || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0,
    value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
async function totpCode(secret, unixSec = Math.floor(Date.now() / 1000)) {
  const keyBytes = base32Decode(secret);
  if (!keyBytes.length) return '------';
  const counter = Math.floor(unixSec / 30);
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, Math.floor(counter / 0x100000000), false);
  dv.setUint32(4, counter >>> 0, false);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return String(code).padStart(6, '0');
}
window.totpCode = totpCode;
const getTotpVault = () => {
  try {
    const list = JSON.parse(local.totpVault || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
const saveTotpVault = (list) => {
  local.totpVault = JSON.stringify(list);
};
function upsertTotpEntry(entry) {
  const list = getTotpVault();
  const cleanSecret = String(entry.secret || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  if (cleanSecret.length < 8) throw Error('Ключ 2FA слишком короткий');
  const existing = list.findIndex(
    (x) =>
      x.secret === cleanSecret ||
      (entry.isLuma && x.isLuma && x.account === entry.account),
  );
  const item = {
    id:
      entry.id ||
      (existing >= 0 ? list[existing].id : String(Date.now()) + Math.random().toString(16).slice(2, 6)),
    issuer: String(entry.issuer || 'Luma').slice(0, 40),
    account: String(entry.account || me?.email || '').slice(0, 80),
    secret: cleanSecret,
    isLuma: Boolean(entry.isLuma),
  };
  if (existing >= 0) list[existing] = item;
  else list.unshift(item);
  saveTotpVault(list);
  return item;
}

// ---- QR Parsing & Scanner Modal ----
function parseQrPayload(text) {
  const raw = String(text || '').trim();
  const hashMatch = raw.match(/#pair=([0-9a-f]{10})/i);
  if (hashMatch) return { type: 'pair', code: hashMatch[1].toLowerCase() };
  try {
    const u = new URL(raw);
    if (u.protocol === 'luma:' && u.hostname === 'pair') {
      const code = u.searchParams.get('code') || '';
      if (/^[0-9a-f]{10}$/i.test(code))
        return { type: 'pair', code: code.toLowerCase() };
    }
    if (u.protocol === 'otpauth:' && u.hostname === 'totp') {
      const secret = u.searchParams.get('secret') || '';
      const label = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
      const parts = label.split(':');
      const issuer =
        u.searchParams.get('issuer') || (parts.length > 1 ? parts[0] : 'Сервис');
      const account = parts.length > 1 ? parts.slice(1).join(':') : label;
      if (secret) return { type: 'totp', issuer, account, secret };
    }
  } catch {}
  if (/^[0-9a-f]{10}$/i.test(raw))
    return { type: 'pair', code: raw.toLowerCase() };
  return { type: 'unknown', raw };
}
function closeQrScanner() {
  if (qrScanTimer) {
    clearInterval(qrScanTimer);
    qrScanTimer = 0;
  }
  if (qrStream) {
    qrStream.getTracks().forEach((t) => t.stop());
    qrStream = null;
  }
  qrBusy = false;
  $('#qrModal')?.remove();
}
function handleDecodedQr(rawText) {
  const parsed = parseQrPayload(rawText);
  closeQrScanner();
  if (parsed.type === 'pair') {
    if (!me) {
      toast('Сначала войдите в Luma ID, чтобы подтвердить вход по QR');
      return;
    }
    pendingPairingCode = parsed.code;
    const inp = $('#approval');
    if (inp) inp.value = parsed.code;
    showPairConfirm(parsed.code);
    return;
  }
  if (parsed.type === 'totp') {
    try {
      upsertTotpEntry({
        issuer: parsed.issuer,
        account: parsed.account,
        secret: parsed.secret,
        isLuma: parsed.issuer.toLowerCase().includes('luma'),
      });
      toast('2FA ключ «' + parsed.issuer + '» добавлен');
      current = 'totp';
      menu();
      totpView();
    } catch (e) {
      toast(e.message);
    }
    return;
  }
  toast('QR прочитан, но формат не распознан: ' + String(rawText).slice(0, 60));
}
function showPairConfirm(code) {
  $('#pairConfirmModal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'pairConfirmModal';
  modal.className = 'qrModal';
  modal.innerHTML =
    '<div class="qrDialog">' +
    '<h2>' +
    icon('qr') +
    ' Подтвердить вход?</h2>' +
    '<p>На другом устройстве (ПК, ТВ или телефон) показан код:</p>' +
    '<div class="pairCodeBig">' +
    esc(code) +
    '</div>' +
    '<p class="mutedSmall">Подтверждайте вход только если вы сами открыли этот QR-код.</p>' +
    row(
      button('confirmPair:' + code, 'Войти на устройстве', true),
      button('cancelPair', 'Отмена'),
    ) +
    '</div>';
  document.body.appendChild(modal);
}
async function openQrScanner(mode = 'pair') {
  closeQrScanner();
  qrScanMode = mode;
  const modal = document.createElement('div');
  modal.id = 'qrModal';
  modal.className = 'qrModal';
  modal.innerHTML =
    '<div class="qrDialog">' +
    '<div class="qrHead"><h2>' +
    icon('camera') +
    ' Сканер QR-кода</h2>' +
    '<button type="button" class="tool" data-cmd="closeScanner" aria-label="Закрыть">' +
    icon('x') +
    '</button></div>' +
    '<p class="mutedSmall">' +
    (mode === 'totp'
      ? 'Наведите камеру на QR-код 2FA или выберите скриншот.'
      : 'Наведите камеру на QR-код на экране ПК или телевизора.') +
    '</p>' +
    '<div class="qrViewport"><video id="qrVideo" autoplay playsinline muted></video><div class="qrReticle"></div><div id="qrCamMsg" class="qrCamMsg">Запуск камеры…</div></div>' +
    '<canvas id="qrCanvas" hidden></canvas>' +
    '<input type="file" id="qrPhotoFile" accept="image/*" hidden>' +
    row(
      '<button type="button" class="primary" data-cmd="pickQrPhoto">' +
        icon('camera') +
        ' Фото / скриншот с QR</button>',
      button('closeScanner', 'Закрыть'),
    ) +
    '</div>';
  document.body.appendChild(modal);

  const fileInp = $('#qrPhotoFile');
  if (fileInp) {
    fileInp.onchange = async () => {
      const f = fileInp.files?.[0];
      if (!f) return;
      try {
        const url = URL.createObjectURL(f);
        const img = new Image();
        await new Promise((res, rej) => {
          img.onload = res;
          img.onerror = rej;
          img.src = url;
        });
        const decoded = await window.scanQrFromSource(img, $('#qrCanvas'));
        URL.revokeObjectURL(url);
        if (decoded) handleDecodedQr(decoded);
        else toast('QR-код на изображении не найден. Попробуйте чёткий снимок.');
      } catch {
        toast('Не удалось прочитать изображение');
      }
    };
  }

  const video = $('#qrVideo');
  const msg = $('#qrCamMsg');
  if (!navigator.mediaDevices?.getUserMedia) {
    if (msg) msg.textContent = 'Камера недоступна — выберите фото с QR-кодом ниже';
    return;
  }
  try {
    qrStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    video.srcObject = qrStream;
    await video.play();
    if (msg) msg.style.display = 'none';
    qrScanTimer = setInterval(async () => {
      if (qrBusy || !qrStream || video.readyState < 2) return;
      qrBusy = true;
      try {
        const decoded = await window.scanQrFromSource(video, $('#qrCanvas'));
        if (decoded) handleDecodedQr(decoded);
      } catch {}
      qrBusy = false;
    }, 240);
  } catch {
    if (msg)
      msg.textContent =
        'Нет доступа к камере. Разрешите камеру или выберите фото с QR-кодом.';
  }
}

// ---- Login, Profile, TOTP, Devices & Share Views ----
let authTab = 'login';
let authShowPw = false;
function pwStrength(pw) {
  let score = 0;
  if (pw.length >= 10) score += 40;
  else score += pw.length * 3;
  if (/[A-ZА-Я]/.test(pw)) score += 15;
  if (/[0-9]/.test(pw)) score += 20;
  if (/[^a-zA-Zа-яА-Я0-9]/.test(pw)) score += 25;
  return Math.min(100, score);
}
function wireAuthForm() {
  const pw = $('#password');
  const meter = $('#pwMeter');
  const fill = $('#pwMeterFill');
  const hint = $('#pwMeterHint');
  if (pw && meter && fill && hint) {
    const sync = () => {
      const v = pw.value || '';
      const pct = pwStrength(v);
      fill.style.width = Math.max(4, pct) + '%';
      if (v.length < 10) {
        fill.style.background = '#f87171';
        hint.textContent = 'Минимум 10 символов (' + v.length + '/10)';
      } else if (pct < 70) {
        fill.style.background = '#fbbf24';
        hint.textContent = 'Хороший пароль — добавьте цифры или символы для максимума';
      } else {
        fill.style.background = 'linear-gradient(90deg,#34f5c5,#38bdf8)';
        hint.textContent = 'Надёжный пароль';
      }
    };
    pw.oninput = sync;
    sync();
  }
  const tog = $('#pwToggleBtn');
  if (tog && pw) {
    tog.onclick = () => {
      authShowPw = !authShowPw;
      pw.type = authShowPw ? 'text' : 'password';
      tog.innerHTML = icon(authShowPw ? 'eyeOff' : 'eye');
    };
  }
}
function login(tabOverride) {
  stopTotpTimer();
  if (tabOverride && ['login', 'register', 'recover'].includes(tabOverride))
    authTab = tabOverride;
  const isTv = host.platform === 'tv';
  const curHost = (() => {
    try {
      return new URL(server()).hostname;
    } catch {
      return 'account.luma-os.download';
    }
  })();
  const address =
    host.kind === 'web'
      ? ''
      : '<details class="server authServerBox"><summary>' +
        icon('settings') +
        ' Сервер Luma ID</summary>' +
        input('origin', 'HTTPS-адрес', 'url', server()) +
        row(
          button('server', 'Сохранить'),
          button('defaultServer', 'По умолчанию'),
        ) +
        '</details>';
  const pwInput =
    '<label>Пароль от 10 символов<div class="pwField"><input id="password" type="' +
    (authShowPw ? 'text' : 'password') +
    '" autocomplete="' +
    (authTab === 'login' ? 'current-password' : 'new-password') +
    '" placeholder="••••••••••"><button type="button" class="pwToggle" id="pwToggleBtn" aria-label="Показать пароль">' +
    icon(authShowPw ? 'eyeOff' : 'eye') +
    '</button></div></label>';
  const meter =
    authTab === 'login'
      ? ''
      : '<div class="pwMeter" id="pwMeter"><div class="pwMeterTrack"><i class="pwMeterFill" id="pwMeterFill"></i></div><small id="pwMeterHint">Минимум 10 символов</small></div>';
  const steps =
    authTab === 'login'
      ? ''
      : '<div class="authSteps"><span class="authStep on" id="authStep1">Шаг 1/2 · Почта</span><span class="authStep" id="authStep2">Шаг 2/2 · Код и профиль</span></div>';
  const titleText =
    authTab === 'register'
      ? 'Создать Luma ID'
      : authTab === 'recover'
        ? 'Восстановление доступа'
        : 'Войти в Luma ID';
  const submitBtn =
    authTab === 'register'
      ? '<button type="button" class="authSubmit" data-cmd="register">Получить код на почту</button>'
      : authTab === 'recover'
        ? '<button type="button" class="authSubmit" data-cmd="recover">Отправить код сброса</button>'
        : '<button type="button" class="authSubmit" data-cmd="login">Войти в аккаунт</button>';
  const qrDefault =
    '<div class="authQrCard"><h2>' +
    icon('qr') +
    ' Вход по QR-коду</h2><p class="mutedSmall">Быстрый вход без ввода пароля — через <b>Luma ID</b>, Luma Store или Luma Browser на телефоне.</p>' +
    '<div id="pair">' +
    (isTv
      ? '<p class="mutedSmall">Нажмите кнопку ниже, чтобы показать QR-код на экране телевизора.</p>'
      : '<ul class="authQrSteps"><li><b>1</b><span>Нажмите «Показать QR-код»</span></li><li><b>2</b><span>Отсканируйте камерой в приложении Luma ID</span></li><li><b>3</b><span>Подтвердите вход — профиль и фото-аватар синхронизируются сами</span></li></ul>') +
    '<div style="margin-top:16px">' +
    button('pair', 'Показать QR-код', true) +
    '</div></div></div>';
  view.innerHTML =
    '<div class="authWrap">' +
    '<div class="authCard">' +
    '<div class="authHero"><div class="authEmblem">' +
    icon('shield') +
    '</div><div><h2>' +
    titleText +
    '</h2><p>' +
    esc(curHost) +
    ' · единый вход SSO для всех приложений на устройстве</p></div></div>' +
    '<div class="authTabs" role="tablist">' +
    '<button type="button" role="tab" data-cmd="authTab:login" aria-selected="' +
    (authTab === 'login') +
    '">Вход</button>' +
    '<button type="button" role="tab" data-cmd="authTab:register" aria-selected="' +
    (authTab === 'register') +
    '">Регистрация</button>' +
    '<button type="button" role="tab" data-cmd="authTab:recover" aria-selected="' +
    (authTab === 'recover') +
    '">Сброс</button></div>' +
    '<div class="authForm">' +
    steps +
    input('email', 'Электронная почта', 'email') +
    (authTab === 'recover' ? '' : pwInput + meter) +
    (authTab === 'login' ? input('otp', 'Код приложения 2FA, если включено') : '') +
    (authTab === 'recover' ? pwInput + meter : '') +
    '<div id="code"></div>' +
    '<div style="margin-top:8px">' +
    submitBtn +
    '</div>' +
    '</div></div>' +
    '<div>' +
    qrDefault +
    address +
    '</div></div>';
  if(host.kind==='browser')view.insertAdjacentHTML('beforeend',LumaCloud.browserPanel(true));
  wireAuthForm();
}
const active = (d) => d.expires * 1000 > Date.now();
function deviceGlyph(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('tv')) return icon('tv');
  if (n.includes('android')) return icon('phone');
  if (n.includes('windows')) return icon('desktop');
  return icon('globe');
}
function pairApproveCard(initialCode = '') {
  return card(
    'Вход по QR-коду',
    '<p>Отсканируйте QR-код с экрана ПК, телевизора или другого устройства — или введите код вручную.</p>',
    row(
      '<button type="button" class="primary" data-cmd="scanQr:pair">' +
        icon('camera') +
        ' Сканировать QR-код</button>',
    ),
    input('approval', 'Код подтверждения (10 символов)', 'text', initialCode),
    button('approve', 'Подтвердить вход'),
  );
}
function wireAvatarPicker() {
  const inp = $('#avatarFile');
  if (!inp) return;
  inp.onchange = () => {
    const f = inp.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 192;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        let dataUrl = c.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 90000) dataUrl = c.toDataURL('image/jpeg', 0.65);
        if (dataUrl.length > 130000) dataUrl = c.toDataURL('image/jpeg', 0.5);
        pendingAvatarImage = dataUrl;
        const prev = $('#avatarPreview');
        if (prev)
          prev.innerHTML = renderAvatar(
            { avatar: val('avatar') || me?.avatar || '❄', avatar_image: dataUrl },
            'avatarHero',
          );
        toast('Фото выбрано — нажмите «Сохранить», чтобы синхронизировать');
      };
      img.onerror = () => toast('Не удалось открыть изображение');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(f);
  };
}
function account() {
  stopTotpTimer();
  if (!me) return login();
  const code =
    pendingPairingCode ||
    location.hash.match(/^#pair=([0-9a-f]{10})$/i)?.[1] ||
    '';
  const curAvatarImg =
    pendingAvatarImage !== undefined ? pendingAvatarImage : me.avatar_image || '';
  const activeDevices = me.devices.filter(active).length;
  const folderTile =
    host.kind === 'store' && host.nativeStore && host.storeFolder
      ? '<div class="syncRow folderTile"><div class="syncIcon">' +
        icon('folder') +
        '</div><div class="syncMeta"><b>Папка загрузок Luma Store</b><small class="folderPath">' +
        esc(host.storeFolder) +
        '</small></div><div class="syncActions">' +
        button('openFolder', 'Открыть папку', true) +
        '</div></div>'
      : '';
  const profileCard =
    '<section class="acctCard">' +
    '<div class="acctCardHead"><div><h3>Профиль</h3><small>Имя, резервный эмодзи и безопасность входа</small></div></div>' +
    '<div class="acctFields">' +
    input('name', 'Имя', 'text', me.name) +
    input('avatar', 'Эмодзи-аватар (резервный)', 'text', me.avatar) +
    '</div>' +
    '<div class="acctFormFoot">' +
    button('profile', 'Сохранить изменения', true) +
    '</div>' +
    '<div class="secPanel">' +
    '<div class="secIcon">' +
    icon('shield') +
    '</div><div class="secMeta"><b>Двухфакторная защита (2FA)</b><small>' +
    (me.otp
      ? 'Дополнительный код подтверждения активен на этом аккаунте'
      : 'Включите TOTP-код для защиты входа и синхронизации') +
    '</small></div>' +
    (host.kind === 'id'
      ? button('totp', 'Открыть 2FA Ключ', !me.otp)
      : me.otp
        ? '<span class="secBadge is-on">' + icon('check') + ' Активна</span>'
        : button('setup', 'Включить 2FA')) +
    '</div><div id="otpbox"></div></section>';

  const qrCard =
    '<section class="acctCard acctQr">' +
    '<div class="acctCardHead"><div class="acctCardIcon violet">' +
    icon('qr') +
    '</div><div><h3>Вход по QR-коду</h3><small>Подтвердите вход на ПК, телевизоре или другом устройстве</small></div></div>' +
    '<div class="acctQrBody">' +
    '<button type="button" class="primary acctQrBtn" data-cmd="scanQr:pair">' +
    icon('camera') +
    ' Сканировать QR-код</button>' +
    '<div class="acctCodeRow">' +
    '<label class="acctCodeField"><span>Код подтверждения (10 символов)</span><input type="text" id="approval" maxlength="16" placeholder="например, a1b2c3d4e5" value="' +
    esc(code) +
    '"></label>' +
    button('approve', 'Подтвердить вход') +
    '</div></div></section>';

  const devicesCard =
    host.kind !== 'id'
      ? '<section class="acctCard acctDevices">' +
        '<div class="acctCardHead"><div><h3>Подключённые устройства</h3><small>Управляйте активными сеансами вашего Luma ID</small></div>' +
        '<span class="acctCount">' +
        activeDevices +
        '</span></div>' +
        '<div class="deviceList">' +
        me.devices
          .slice(0, 12)
          .map(
            (d) =>
              '<div class="deviceRow' +
              (d.id === me.device ? ' is-current' : '') +
              '">' +
              '<span class="devIcon">' +
              deviceGlyph(d.name) +
              '</span>' +
              '<div class="deviceInfo"><b>' +
              esc(d.name) +
              '</b><small>' +
              new Date(d.created * 1000).toLocaleString() +
              '</small></div>' +
              (d.id === me.device
                ? '<span class="deviceBadge current">Текущее</span>'
                : active(d)
                  ? '<button type="button" class="revokeBtn" data-cmd="revoke:' +
                    esc(d.id) +
                    '">Завершить</button>'
                  : '<span class="deviceBadge">завершён</span>') +
              '</div>',
          )
          .join('') +
        '</div></section>'
      : '<section class="acctCard">' +
        '<div class="acctCardHead"><div><h3>Быстрый доступ</h3><small>Все приложения Luma на этом устройстве автоматически используют ваш Luma ID и аватар.</small></div></div>' +
        row(
          button('totp', '2FA Аутентификатор', true),
          button('devices', 'Все устройства (' + activeDevices + ')'),
        ) +
        '</section>';

  const syncCard =
    host.kind === 'store'
      ? '<section class="acctCard acctSync">' +
        '<div class="acctCardHead"><div class="acctCardIcon teal">' +
        icon('refresh') +
        '</div><div><h3>Синхронизация и хранилище</h3><small>Сохраните выбранные данные и загрузите их на другом устройстве</small></div></div>' +
        '<div class="syncList">' +
        '<div class="syncRow"><div class="syncIcon">' +
        icon('library') +
        '</div><div class="syncMeta"><b>Библиотека приложений</b><small>Список сохранённых и установленных программ</small></div><div class="syncActions">' +
        button('put:library', 'Сохранить') +
        button('get:library', 'Получить') +
        '</div></div>' +
        '<div class="syncRow"><div class="syncIcon">' +
        icon('settings') +
        '</div><div class="syncMeta"><b>Канал обновлений</b><small>Выбранный канал стабильных или тестовых сборок</small></div><div class="syncActions">' +
        button('put:settings', 'Сохранить') +
        button('get:settings', 'Получить') +
        '</div></div>' +
        folderTile +
        '</div></section>'
      : '';

  view.innerHTML =
    '<div class="acctShell">' +
    '<section class="acctHero">' +
    '<div class="acctHeroAura" aria-hidden="true"></div>' +
    '<div class="acctHeroLeft">' +
    '<div class="acctAvatarFrame"><div id="avatarPreview">' +
    renderAvatar(
      { avatar: me.avatar, avatar_image: curAvatarImg },
      'avatarHero',
    ) +
    '</div><i class="acctOnlineDot" aria-hidden="true"></i></div>' +
    '<div class="acctHeroInfo">' +
    '<div class="acctNameRow"><h2>' +
    esc(me.name) +
    '</h2><span class="acctPill ' +
    (me.otp ? 'is-ok' : 'is-warn') +
    '">' +
    icon('shield') +
    ' ' +
    (me.otp ? '2FA активна' : '2FA выключена') +
    '</span></div>' +
    '<p class="acctEmail">' +
    esc(me.email) +
    '</p>' +
    '<div class="acctMetaPills"><span class="acctIdPill">Luma ID · <code>' +
    esc(me.id) +
    '</code></span><span class="acctIdPill">' +
    icon('desktop') +
    ' Устройств: ' +
    activeDevices +
    '</span></div>' +
    '</div></div>' +
    '<input type="file" id="avatarFile" accept="image/*" hidden>' +
    '<div class="acctHeroActions">' +
    '<button type="button" class="acctActionBtn" data-cmd="pickAvatar">' +
    icon('camera') +
    ' Выбрать фото</button>' +
    (curAvatarImg
      ? '<button type="button" class="acctActionBtn" data-cmd="clearAvatar">Убрать фото</button>'
      : '') +
    '<button type="button" class="acctActionBtn is-danger" data-cmd="logout">Выйти</button>' +
    '</div></section>' +
    '<div class="acctGrid">' +
    '<div class="acctCol">' +
    profileCard +
    qrCard +
    '</div><div class="acctCol">' +
    devicesCard +
    (host.kind === 'browser' ? LumaCloud.browserPanel() : '') +
    syncCard +
    '</div></div></div>';
  wireAvatarPicker();
}
function devicesView() {
  stopTotpTimer();
  if (!me) return login();
  const activeCount = me.devices.filter(active).length;
  view.innerHTML =
    '<div class="acctShell"><div class="acctGrid"><div class="acctCol">' +
    pairApproveCard(pendingPairingCode) +
    '</div><div class="acctCol">' +
    '<section class="acctCard acctDevices">' +
    '<div class="acctCardHead"><div><h3>Подключённые устройства</h3><small>Завершите сеанс на любом потерянном или лишнем устройстве.</small></div><span class="acctCount">' +
    activeCount +
    '</span></div>' +
    '<div class="deviceList">' +
    me.devices
      .map(
        (d) =>
          '<div class="deviceRow' +
          (d.id === me.device ? ' is-current' : '') +
          '"><span class="devIcon">' +
          deviceGlyph(d.name) +
          '</span><div class="deviceInfo"><b>' +
          esc(d.name) +
          '</b><small>' +
          new Date(d.created * 1000).toLocaleString() +
          '</small></div>' +
          (d.id === me.device
            ? '<span class="deviceBadge current">Это устройство</span>'
            : active(d)
              ? '<button type="button" class="revokeBtn" data-cmd="revoke:' +
                esc(d.id) +
                '">Завершить</button>'
              : '<span class="deviceBadge">завершён</span>') +
          '</div>',
      )
      .join('') +
    '</div></section></div></div></div>';
}
async function updateTotpDigits() {
  const sec = Math.floor(Date.now() / 1000);
  const rem = 30 - (sec % 30);
  const pct = (rem / 30) * 100;
  for (const el of document.querySelectorAll('[data-totp-secret]')) {
    const code = await totpCode(el.dataset.totpSecret, sec);
    const digitsEl = el.querySelector('.totpDigits');
    if (digitsEl) digitsEl.textContent = code.slice(0, 3) + ' ' + code.slice(3);
    const timerEl = el.querySelector('.totpRem');
    if (timerEl) timerEl.textContent = rem + ' с';
    const barEl = el.querySelector('.totpBar i');
    if (barEl) barEl.style.width = pct + '%';
    const copyBtn = el.querySelector('[data-copy-totp]');
    if (copyBtn) copyBtn.dataset.copyTotp = code;
  }
}
function totpView() {
  stopTotpTimer();
  if (!me) return login();
  const vault = getTotpVault();
  const lumaEntry = vault.find((x) => x.isLuma);
  const itemsHtml = vault.length
    ? vault
        .map(
          (entry) =>
            '<div class="totpCard" data-totp-secret="' +
            esc(entry.secret) +
            '">' +
            '<div class="totpHead"><div><strong>' +
            esc(entry.issuer) +
            '</strong><small>' +
            esc(entry.account) +
            '</small></div>' +
            '<span class="totpRem">30 с</span></div>' +
            '<div class="totpDigits">--- ---</div>' +
            '<div class="totpBar"><i></i></div>' +
            row(
              '<button type="button" class="primary" data-cmd="copyTotp:' +
                esc(entry.id) +
                '" data-copy-totp="">' +
                icon('copy') +
                ' Копировать</button>',
              button('showTotpQr:' + entry.id, 'QR'),
              button('delTotp:' + entry.id, 'Удалить'),
            ) +
            '</div>',
        )
        .join('')
    : '<p class="mutedSmall">Добавьте ключ 2FA Luma ID или отсканируйте QR-код любого другого сервиса.</p>';

  view.innerHTML =
    '<div class="grid"><div>' +
    card('Мои коды 2FA (TOTP)', itemsHtml, '<div id="totpQrPreview"></div>') +
    '</div><div>' +
    card(
      'Двухфакторная защита Luma ID',
      me.otp
        ? '<p class="installed">' +
            icon('shield') +
            ' 2FA активна на вашем аккаунте</p>' +
            (lumaEntry
              ? '<p class="mutedSmall">Ваш живой 6-значный код отображается в списке — используйте его при входе на новых устройствах.</p>'
              : '<p class="mutedSmall">Если ключ был сохранён на другом телефоне, добавьте его вручную или через QR-код.</p>') +
            '<details class="server"><summary>Отключить 2FA</summary>' +
            input('disableOtpCode', 'Текущий 6-значный код 2FA') +
            button('disableOtp', 'Отключить защиту') +
            '</details>'
        : '<p>Защитите Luma ID одноразовым 6-значным кодом TOTP (RFC 6238). Ключ сразу сохранится в этом приложении.</p>' +
            button('setup', 'Включить 2FA в Luma ID', true) +
            '<div id="otpbox"></div>',
    ) +
    card(
      'Добавить ключ 2FA',
      row(
        '<button type="button" class="primary" data-cmd="scanQr:totp">' +
          icon('camera') +
          ' Сканировать QR 2FA</button>',
        button('toggleAddTotp', showAddTotp ? 'Скрыть форму' : 'Ввести вручную'),
      ),
      showAddTotp
        ? '<div class="totpForm">' +
            input('totpIssuer', 'Сервис', 'text', 'Luma') +
            input('totpAccount', 'Аккаунт / почта', 'text', me.email || '') +
            input('totpSecret', 'Секретный ключ Base32') +
            button('addTotp', 'Сохранить ключ', true) +
            '</div>'
        : '',
    ) +
    '</div></div>';
  void updateTotpDigits();
  totpTimer = setInterval(() => void updateTotpDigits(), 1000);
}

async function refresh(silent = false) {
  if (local.token || (embedded && local.embeddedSignedIn)) {
    try {
      const profile = await api('me');
      const changed =
        !me ||
        me.id !== profile.id ||
        me.avatar_image !== profile.avatar_image ||
        me.avatar !== profile.avatar ||
        me.name !== profile.name;
      me = profile;
      if (changed) {
        pushSsoSession(false);
        LumaCloud.background();
      }
    } catch (e) {
      if (!silent) toast(e.message);
    }
  }
}
async function authorize(session) {
  if (!embedded) local.token = session.token;
  me = null;
  pendingAvatarImage = undefined;
  await refresh();
  menu();
  if (current === 'totp') totpView();
  else if (current === 'devices') devicesView();
  else account();
}
async function share() {
  stopTotpTimer();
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
            button('openInbox:' + i, 'Открыть'),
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
  const qrSrc =
    p.qr ||
    (window.qrDataUrl ? window.qrDataUrl(server() + '/#pair=' + p.code) : '');
  const box = $('#pair');
  if (box)
    box.innerHTML =
      '<div class="mutedSmall" style="text-align:center">QR-код действует 3 минуты</div>' +
      (qrSrc
        ? '<div class="qrFrame"><img src="' +
          esc(qrSrc) +
          '" alt="QR для входа"></div>'
        : '') +
      '<div class="pairCodeBig">' +
      esc(p.code) +
      '</div><p class="mutedSmall" style="text-align:center">Откройте <b>Luma ID</b>, Store или Browser на телефоне → «Сканировать QR-код».</p>' +
      '<div style="margin-top:12px;text-align:center">' +
      button('pair', 'Обновить QR-код') +
      '</div>';
  for (let i = 0; i < 90; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (id !== polling) return;
    const session = await api('poll', { secret: p.secret });
    if (session.token && id === polling) return authorize(session);
  }
  toast('Код истёк');
}

async function action(cmd) {
  const sep = cmd.indexOf(':');
  const op = sep < 0 ? cmd : cmd.slice(0, sep);
  const id = sep < 0 ? '' : cmd.slice(sep + 1);
  const credentials = {
    email: val('email'),
    password: val('password'),
    otp: val('otp'),
    code: val('pin'),
    name: val('name'),
  };
  if(op==='cloud'){
    if(id)return LumaCloud.command(id);
    stopTotpTimer();
    if(cachedProfile()&&!navigator.onLine){current='cloud';return LumaCloud.command('offline');}
    if(!me)await refresh();
    if(!me)return action('account');
    current='cloud';menu();return LumaCloud.home();
  }
  if(op==='browseSync')return LumaCloud.browser(id);
  if(op==='batch')return storeBatch(id);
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
      const pkg=packages[index];
      if (host.installed[product] && cmpVersion(host.installed[product],pkg.version)>=0) {
        await api('dismiss',{id:inbox[id].id});
        toast('Эта версия уже установлена');
        return share();
      }
      pendingReceipts.set(product, {request:inbox[id].id,device:me.device});
      if(pkg.kind==='addon'||(embedded&&pkg.id==='browser'))await manage('install',pkg);
      else await storeAction('download', index);
      return;
    }
    case 'account':
    case 'store':
    case 'library':
    case 'share':
    case 'totp':
    case 'devices':
      polling++;
      stopTotpTimer();
      current = op;
      search = '';
      category = 'all';
      detailsHash = '';
      window.scrollTo(0, 0);
      menu();
      if (op === 'account' || op === 'share' || op === 'totp' || op === 'devices') {
        await refresh();
        menu();
        if (op === 'account') return account();
        if (op === 'totp') return totpView();
        if (op === 'devices') return devicesView();
        return share();
      }
      return catalog();
    case 'scanQr':
      return openQrScanner(id || 'pair');
    case 'closeScanner':
      closeQrScanner();
      return;
    case 'pickQrPhoto':
      $('#qrPhotoFile')?.click();
      return;
    case 'confirmPair':
      $('#pairConfirmModal')?.remove();
      await api('approve', { code: id });
      pendingPairingCode = '';
      location.hash = '';
      toast('Вход на устройстве подтверждён!');
      await refresh(true);
      menu();
      if (current === 'devices') devicesView();
      else if (current === 'account') account();
      return;
    case 'cancelPair':
      $('#pairConfirmModal')?.remove();
      return;
    case 'pickAvatar':
      $('#avatarFile')?.click();
      return;
    case 'clearAvatar':
      pendingAvatarImage = '';
      const prev = $('#avatarPreview');
      if (prev)
        prev.innerHTML = renderAvatar(
          { avatar: val('avatar') || me?.avatar || '❄', avatar_image: '' },
          'avatarHero',
        );
      toast('Фото будет удалено — нажмите «Сохранить»');
      return;
    case 'toggleAddTotp':
      showAddTotp = !showAddTotp;
      return totpView();
    case 'addTotp':
      upsertTotpEntry({
        issuer: val('totpIssuer') || 'Сервис',
        account: val('totpAccount') || me?.email || '',
        secret: val('totpSecret'),
        isLuma: (val('totpIssuer') || '').toLowerCase().includes('luma'),
      });
      showAddTotp = false;
      toast('Ключ 2FA добавлен');
      return totpView();
    case 'copyTotp': {
      const cardEl = document.querySelector(
        `[data-cmd="copyTotp:${id}"]`,
      );
      const codeText = cardEl?.dataset?.copyTotp || '';
      if (codeText && navigator.clipboard?.writeText)
        await navigator.clipboard.writeText(codeText).catch(() => {});
      toast('Код скопирован: ' + codeText);
      return;
    }
    case 'showTotpQr': {
      const entry = getTotpVault().find((x) => x.id === id);
      if (!entry) return;
      const uri =
        'otpauth://totp/' +
        encodeURIComponent(entry.issuer + ':' + entry.account) +
        '?secret=' +
        encodeURIComponent(entry.secret) +
        '&issuer=' +
        encodeURIComponent(entry.issuer);
      const box = $('#totpQrPreview');
      if (box && window.qrDataUrl)
        box.innerHTML =
          '<div class="qrFrame"><img src="' +
          esc(window.qrDataUrl(uri)) +
          '" alt="QR 2FA"></div><p class="mutedSmall">Ключ: <code>' +
          esc(entry.secret) +
          '</code></p>';
      return;
    }
    case 'delTotp':
      saveTotpVault(getTotpVault().filter((x) => x.id !== id));
      toast('Ключ удалён с этого устройства');
      return totpView();
    case 'disableOtp':
      await api('disable_otp', { otp: val('disableOtpCode').trim() });
      toast('2FA отключена');
      await refresh();
      return totpView();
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
    case 'authTab':
      return login(id || 'login');
    case 'register':
    case 'recover': {
      const r = await api(op, { email: credentials.email });
      const s2 = $('#authStep2');
      if (s2) s2.classList.add('on');
      const curAv = pendingAvatarImage || '';
      const avPicker =
        op === 'register'
          ? '<div class="authRegAvatar"><div id="avatarPreview">' +
            renderAvatar({ avatar: '❄', avatar_image: curAv }, 'avatarPickSm') +
            '</div><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:.9em">Фото профиля (необязательно)</div><small class="mutedSmall">Появится на всех устройствах</small></div>' +
            '<input id="avatarFile" type="file" accept="image/*" hidden>' +
            button('pickAvatar', 'Выбрать') +
            '</div>'
          : '';
      $('#code').innerHTML =
        '<div style="margin:10px 0 12px;padding:12px 14px;border-radius:16px;background:#122b2b;border:1px solid #3ae0be44">' +
        '<p style="margin:0 0 8px;color:#b4ffef">' +
        esc(r.message || 'Код отправлен на указанную почту') +
        '</p>' +
        input('pin', 'Код подтверждения из письма') +
        (op === 'register'
          ? input('name', 'Ваше имя') +
            avPicker +
            button('verify', 'Подтвердить и создать Luma ID', true)
          : button('reset', 'Сохранить новый пароль', true)) +
        '</div>';
      if (op === 'register') wireAvatarPicker();
      return;
    }
    case 'login':
    case 'reset':
    case 'verify': {
      const generation = ++polling;
      const session = await api(op, op === 'verify'
        ? { ...credentials, avatar_image: pendingAvatarImage || '' }
        : credentials);
      if (generation === polling) {
        if (op === 'verify' && pendingAvatarImage && !session.avatarSaved && session.token) {
          if(!embedded)local.token = session.token;
          try {
            await api('profile', {
              name: credentials.name || session.user?.name || 'Пользователь Luma',
              avatar: '❄',
              avatar_image: pendingAvatarImage,
            });
            pendingAvatarImage = undefined;
          } catch {toast('Аккаунт создан. Не удалось сохранить фото, повторите в профиле.');}
        }
        return authorize(session);
      }
      return;
    }
    case 'logout':
    case 'revoke':
      await api('revoke', { id: id || me.device });
      if (!id) {
        local.removeItem('token');
        me = null;
        pushSsoSession(true);
        menu();
        return login();
      }
      await refresh();
      return current === 'devices' ? devicesView() : account();
    case 'profile': {
      const payload = { name: val('name'), avatar: val('avatar') };
      if (pendingAvatarImage !== undefined)
        payload.avatar_image = pendingAvatarImage;
      await api('profile', payload);
      pendingAvatarImage = undefined;
      toast('Профиль и аватар синхронизированы');
      await refresh();
      menu();
      return account();
    }
    case 'setup': {
      const t = await api(op);
      const saved = upsertTotpEntry({
        issuer: 'Luma ID',
        account: me?.email || '',
        secret: t.key,
        isLuma: true,
      });
      const autoCode = await totpCode(saved.secret).catch(() => '');
      const qrSrc =
        t.qr ||
        (window.qrDataUrl
          ? window.qrDataUrl(
              'otpauth://totp/Luma:' +
                encodeURIComponent(me?.email || '') +
                '?secret=' +
                encodeURIComponent(t.key) +
                '&issuer=Luma',
            )
          : '');
      $('#otpbox').innerHTML =
        (qrSrc
          ? '<div class="qrFrame"><img alt="Настройка 2FA" src="' +
            esc(qrSrc) +
            '"></div>'
          : '') +
        '<p class="mutedSmall">Секрет: <code>' +
        esc(t.key) +
        '</code></p>' +
        input('otp', 'Код приложения', 'text', autoCode) +
        button('enable', 'Активировать 2FA', true);
      return;
    }
    case 'enable':
      await api(op, { otp: val('otp') });
      toast('2FA активирована! Ключ сохранён в «2FA Ключ»');
      await refresh();
      return current === 'totp' ? totpView() : account();
    case 'approve':
      await api(op, { code: val('approval').trim() });
      pendingPairingCode = '';
      location.hash = '';
      toast('Вход подтверждён');
      return;
    case 'pair':
      return pair();
    case 'openInbox':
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
  if (e.key === 'Escape') {
    if ($('#qrModal')) {
      closeQrScanner();
      e.preventDefault();
      return;
    }
    if ($('#pairConfirmModal')) {
      $('#pairConfirmModal').remove();
      e.preventDefault();
      return;
    }
    if (window.goBack()) e.preventDefault();
  }
  if (host?.platform === 'tv') moveFocus(e);
};

// ---- Dynamic Store Catalog (Zero-Update) + Legacy Signed Catalog Fallback ----
const root = 'https://raw.githubusercontent.com/Tveexty/L_H-3.0/release/2.2/';
const mainRoot = 'https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/';
const liveCatalogUrl = mainRoot + 'products/store_catalog.json';
const channel = () => local.channel || 'stable';
const library = () => JSON.parse(local.library || '[]');
const libraryRemoved = () => JSON.parse(local.libraryRemoved || '[]');
function addToLibrary(id) {
  if (!id) return;
  const list = library();
  if (!list.includes(id)) local.library = JSON.stringify([...list, id]);
  const removed = libraryRemoved();
  if (removed.includes(id))
    local.libraryRemoved = JSON.stringify(removed.filter((v) => v !== id));
}
function removeFromLibrary(id) {
  local.library = JSON.stringify(library().filter((v) => v !== id));
  const removed = libraryRemoved();
  if (!removed.includes(id))
    local.libraryRemoved = JSON.stringify([...removed, id]);
}
function syncInstalledToLibrary(values, prevValues) {
  if (!values || typeof values !== 'object') return;
  for (const id of Object.keys(values)) {
    if (id === 'store' || !values[id]) continue;
    const newlyInstalled = prevValues && !prevValues[id];
    if (!library().includes(id) && (newlyInstalled || !libraryRemoved().includes(id)))
      addToLibrary(id);
  }
}
function cmpVersion(a, b) {
  const pa = String(a || '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
function toBase64(u8) {
  let out = '';
  for (let i = 0; i < u8.length; i += 16384)
    out += String.fromCharCode.apply(null, u8.subarray(i, i + 16384));
  return btoa(out);
}
const storeWaiters = new Map();
let storeSeq = 0;
window.__storeReply = (reqId, res) => {
  const fn = storeWaiters.get(reqId);
  if (fn) {
    storeWaiters.delete(reqId);
    fn(res);
  }
};
function callNativeStore(msg) {
  const reqId = String(++storeSeq);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      storeWaiters.delete(reqId);
      reject(Error('Время ожидания ответа системы истекло'));
    }, 30000);
    storeWaiters.set(reqId, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    send({ ...msg, reqId });
  });
}
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let packages = [],
  jobs = [],
  busy = false,
  checkingUpdates = false,
  lastCheckBanner = '';

function isSafeDownloadHost(urlStr) {
  try {
    const u = new URL(urlStr);
    return (
      u.protocol === 'https:' &&
      ['github.com', 'raw.githubusercontent.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'].includes(
        u.hostname,
      )
    );
  } catch {
    return false;
  }
}
const downloadUrlOf = (p) =>
  p.downloadUrl || (p.baseUrl || root) + String(p.path || '').replace(/^\/+/, '');
const imageUrlOf = (p) => {
  if (!p.image) return '';
  if (/^https:\/\//.test(p.image)) return safeImageUrl(p.image);
  return (p.baseUrl || root) + String(p.image).replace(/^\/+/, '');
};
function syncDynamicAndroidVersions() {
  if (!window.Luma?.checkInstalled) return;
  try {
    const map = {};
    for (const p of packages) {
      if (p.platform === host.platform && !p.rollback && p.packageName)
        map[p.id] = p.packageName;
    }
    const raw = window.Luma.checkInstalled(JSON.stringify(map));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const prev = host.installed ? { ...host.installed } : {};
        host.installed = parsed;
        if (window.Luma.installedSigner) {
          for (const p of packages) {
            p.signerConflict = Boolean(p.signerSha256 && parsed[p.id] &&
              window.Luma.installedSigner(p.packageName) !== p.signerSha256);
          }
        }
        syncInstalledToLibrary(host.installed, prev);
      }
    }
  } catch {}
}

async function checked(envelope) {
  const key = await crypto.subtle.importKey(
    'spki',
    bytes(
      'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE0Syb+oNlv0HgaVBN9oYul57XnRT4Fenkw0uE3x8NTSrV9iRKG2+VrlW1fDByNgYHNVhQOdM8x/PABX+pZdaeTA==',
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
// Unified Store Engine (1.5.0): merges live store_catalog.json (zero-update additions),
// ECDSA P-256 signed windows.json (14 .luma addons), and catalog.json rollback history.
const embedded =
  location.pathname.startsWith('/luma-store/') && window.parent !== window;
const desktop = () => host.kind === 'store' && host.platform === 'windows';
const pending = new Map();
let ticket = 0,
  connected = false,
  standaloneFallback = false,
  damaged = [],
  custom = [],
  managedBrowser = false;
let requested = embedded ? location.hash.slice(1) : '';
const running = new Set();

function isAddonId(id) {
  return packages.some((p) => p.id === id && p.kind === 'addon');
}
function isLocalExeInstalled(id) {
  return Boolean(host.nativeStore && Array.isArray(host.launchable) && host.launchable.includes(id));
}
function isSafeLiveFile(file, kind) {
  if (!file || file.includes('/') || file.includes('\\')) return false;
  if (kind === 'addon') return file.endsWith('.luma');
  return file.endsWith('.exe') || file.endsWith('.apk') || file.endsWith('.luma');
}

// Re-validate live catalog entries allowing .exe, .apk, AND .luma addon packages
function validateLivePackage(raw, baseUrl) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '');
  const platform = String(raw.platform || '');
  const ch = String(raw.channel || 'stable');
  const file = String(raw.file || '');
  const hash = String(raw.hash || '').toLowerCase();
  const sz = Number(raw.size || 0);
  const kind = raw.kind === 'addon' || file.endsWith('.luma') ? 'addon' : '';
  if (
    !/^[a-z0-9_-]{1,32}$/.test(id) ||
    !['windows', 'android', 'tv'].includes(platform) ||
    !['stable', 'test'].includes(ch) ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    !(sz > 0) ||
    !isSafeLiveFile(file, kind)
  )
    return null;
  const dlUrl = raw.downloadUrl
    ? isSafeDownloadHost(raw.downloadUrl)
      ? raw.downloadUrl
      : ''
    : '';
  const path = String(raw.path || '');
  if (!dlUrl && (!path || path.includes('..') || path.startsWith('/')))
    return null;
  const image = String(raw.image || '');
  const safeImage =
    image && !image.includes('..') && !image.startsWith('/') ? image : '';
  const screenshots = Array.isArray(raw.screenshots)
    ? raw.screenshots
        .slice(0, 6)
        .map((s) => String(s || '').trim())
        .filter((s) =>
          s &&
          ((/^https:\/\//.test(s) && Boolean(safeImageUrl(s))) ||
            (!s.includes('..') && !s.startsWith('/') && !/^[a-z]+:/i.test(s))),
        )
    : [];
  const features = Array.isArray(raw.features)
    ? raw.features.slice(0, 8).map((f) => String(f || '').trim()).filter(Boolean)
    : [];
  const whatsNew = raw.whatsNew ? String(raw.whatsNew).trim() : '';
  const updatedAt = raw.updatedAt ? String(raw.updatedAt).trim() : '';
  const iconUrl =
    raw.iconUrl && /^https:\/\//.test(String(raw.iconUrl))
      ? String(raw.iconUrl)
      : '';
  return {
    id,
    name: String(raw.name || id),
    version: String(raw.version || '1.0.0'),
    category: String(raw.category || ''),
    platform,
    channel: ch,
    kind,
    packageName: String(raw.packageName || ''),
    signerSha256: /^[a-f0-9]{64}$/.test(raw.signerSha256) ? raw.signerSha256 : '',
    versionCode: Number.isSafeInteger(raw.versionCode) && raw.versionCode > 0 ? raw.versionCode : 0,
    icon: String(raw.icon || ''),
    iconUrl,
    accent: /^#[0-9a-fA-F]{3,8}$/.test(String(raw.accent || ''))
      ? String(raw.accent)
      : '',
    headline: String(raw.headline || ''),
    description: String(raw.description || ''),
    features,
    whatsNew,
    updatedAt,
    requirements: String(raw.requirements || ''),
    file,
    path,
    size: sz,
    hash,
    image: safeImage,
    screenshots: screenshots.length ? screenshots : safeImage ? [safeImage] : [],
    downloadUrl: dlUrl,
    blocks:Array.isArray(raw.blocks)&&raw.blocks.length===Math.ceil(sz/65536)&&raw.blocks.every(x=>/^[0-9a-f]{64}$/.test(x))?raw.blocks:null,
    baseUrl: baseUrl || mainRoot,
  };
};

if (location.hostname === 'client.luma.invalid')
  window.chrome?.webview?.addEventListener?.('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.ticket !== undefined && pending.has(d.ticket)) {
      const task = pending.get(d.ticket);
      pending.delete(d.ticket);
      clearTimeout(task.timer);
      if (d.error) task.reject(Error(d.error));
      else task.resolve(d.result);
    }
  });

async function shell(operation, id = '', data, program = false) {
  const browser = id === 'browser';
  let value;
  if (embedded) {
    const url = browser
      ? '/api/kernel/browser/standalone'
      : '/api/kernel/store/' + operation + '?id=' + encodeURIComponent(id) + (program ? '&format=exe' : '');
    const r = await fetch(
      url,
      operation === 'apps'
        ? { cache: 'no-store' }
        : {
            method: 'POST',
            headers: {
              'Content-Type': data
                ? 'application/octet-stream'
                : 'application/json',
            },
            body: data || JSON.stringify({ action: operation }),
          },
    );
    if (!r.ok) throw Error((await r.text()).slice(0, 160) || 'Ошибка Luma OS');
    value = await r.json();
  } else {
    if (!window.chrome?.webview)
      throw Error('Для управления приложениями откройте Luma Store на ПК.');
    let encoded = '';
    if (data)
      for (let i = 0; i < data.length; i += 24576)
        encoded += btoa(String.fromCharCode(...data.subarray(i, i + 24576)));
    const n = ++ticket;
    value = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(n);
        reject(Error('Нет ответа от системы'));
      }, 22000);
      pending.set(n, { resolve, reject, timer });
      send({ ticket: n, operation, id, data: encoded, program });
    });
  }
  if (value?.ok === false)
    throw Error(value.error || 'Не удалось выполнить действие');
  return value;
}

let desktopPrograms = null, portable = {};
let syncNumber = 0;
async function inventory() {
  if (!desktop()) return;
  const n = ++syncNumber;
  const [state, browser, localApps] = await Promise.all([
    shell('apps').catch(() => null),
    shell('apps', 'browser').catch(() => null),
    embedded
      ? fetch('/api/kernel/custom-apps', { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => null)
      : null,
  ]);
  if (n !== syncNumber) return;
  connected = state?.format === 1;
  if (connected) {
    desktopPrograms = Array.isArray(state.programs) ? new Set(state.programs) : null;
    portable = state.portable || {};
  }
  standaloneFallback = Boolean(state?.standaloneFallback);
  const mergedInstalled = { ...(host.installed || {}) };
  if (connected && state.installed) {
    for(const id of Object.keys(mergedInstalled))if(isAddonId(id))delete mergedInstalled[id];
    for (const [k, v] of Object.entries(state.installed)) mergedInstalled[k] = v;
  }
  if (connected && browser?.version) mergedInstalled.browser = browser.version;
  else if(browser && !browser.installed && !isLocalExeInstalled('browser'))delete mergedInstalled.browser;
  host.installed = mergedInstalled;
  damaged = state?.damaged || [];
  managedBrowser = !!browser?.managed;
  custom = Array.isArray(localApps?.apps) ? localApps.apps : [];
}
function redraw() {
  if (['store', 'library'].includes(current)) {
    const typing = document.activeElement?.id === 'query';
    if (host.kind === 'store') menu();
    catalog();
    if (typing) $('#query')?.focus();
  }
}
async function reloadInventory() {
  await inventory();
  redraw();
}
function showProduct() {
  if (!requested) return;
  const product = packages.find((p) => p.id === requested && !p.rollback);
  if (!product) return;
  requested = '';
  current = 'store';
  detailsHash = product.hash;
  menu();
  redraw();
}
if (embedded) {
  window.addEventListener('hashchange', () => {
    requested = location.hash.slice(1);
    if(requested==='cloud')return void action('cloud').catch(e=>toast(e.message));
    showProduct();
  });
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    if(e.data?.showCloud) {void action('cloud').catch(e=>toast(e.message));return;}
    if (e.data?.showProduct) {
      requested = e.data.showProduct;
      showProduct();
    } else if (e.data?.inventoryChanged && !running.size)
      void reloadInventory();
  });
}

async function manage(op, p) {
  if (running.has(p.id)) return;
  const browser = p.id === 'browser';
  if (
    op === 'uninstall' &&
    !confirm(
      'Удалить «' +
        p.name +
        '»? Ваши документы и настройки сохранятся.',
    )
  )
    return;
  running.add(p.id);
  redraw();
  try {
    if (op === 'open') {
      if(window.Luma)return storeAction('launch',p.id);
      if(desktopPrograms?.has(p.id))return await shell('launch',p.id);
      if (embedded) {
        window.parent.postMessage(
          { launch: browser ? 'luma_browser' : p.id },
          location.origin,
        );
      } else if (isLocalExeInstalled(p.id) && window.chrome?.webview) {
        const res = await callNativeStore({ op: 'launch', id: p.id });
        if (!res?.ok) throw Error(res?.error || 'Не удалось запустить приложение');
      } else {
        for(let attempt=0;;attempt++){
          try{await shell('launch',p.id);break;}
          catch(e){if(attempt>=4||!e.message.includes('Откройте рабочий стол'))throw e;await new Promise(resolve=>setTimeout(resolve,400));}
        }
      }
      return;
    }
    if (op === 'uninstall') {
      if (isLocalExeInstalled(p.id) && window.chrome?.webview && p.kind !== 'addon') {
        const res = await callNativeStore({ op: 'uninstallLocal', id: p.id });
        if (!res?.ok) throw Error(res?.error || 'Не удалось удалить приложение');
        delete host.installed[p.id];
        applyInstalled(res.installed, res.launchable);
      } else {
        await shell('uninstall', p.id);
        delete host.installed[p.id];
      }
      toast('Удалено · ' + p.name);
      return;
    }
    if (browser && embedded && p.kind !== 'addon') {
      let status = await shell('install', 'browser');
      while (status.downloading) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        status = await shell('apps', 'browser');
      }
      if (status.error) throw Error(status.error);
      if(!status.installed || !status.version || cmpVersion(status.version,p.version)<0)throw Error('Версия браузера не подтверждена. Проверьте обновления оболочки.');
      await confirmInstalled(p);
      toast('Luma Browser установлен');
      return;
    }
    await storeAction('download', String(packages.indexOf(p)));
  } finally {
    running.delete(p.id);
    if (op === 'uninstall' || (browser && embedded)) await reloadInventory();
    else redraw();
    if (embedded && op === 'uninstall')
      window.parent.postMessage({ changed: true }, location.origin);
  }
}

function userApps() {
  if (
    !custom.length ||
    current !== 'library' ||
    !embedded ||
    !['all', 'Установленные'].includes(category)
  )
    return '';
  const list = custom
    .map((a, i) => [a, i])
    .filter(([a]) =>
      a.name.toLowerCase().includes(search.trim().toLowerCase()),
    );
  return list.length
    ? '<h2>Из Code Studio</h2><div class="listings">' +
        list
          .map(
            ([a, i]) =>
              '<article class="listing"><b>' +
              esc(a.name) +
              '</b>' +
              row(
                button('customOpen:' + i, 'Открыть', true),
                button('customDelete:' + i, 'Удалить'),
              ) +
              '</article>',
          )
          .join('') +
        '</div>'
    : '';
}

// A separate signed channel keeps older shells on compatible .luma modules.
// A local signed feed and adjacent Apps folder also work without the network.
async function desktopFeed() {
  const byId = new Map();
  const sources = [
    fetch('desktop.json').then(r=>r.json()),
    Promise.resolve().then(()=>JSON.parse(local.programFeed||'null')),
    fetch(mainRoot+'products/desktop.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(4500)}).then(r=>r.json()),
  ];
  const results=await Promise.allSettled(sources);
  for (const [i,result] of results.entries()) {
    if(result.status!=='fulfilled'||!result.value)continue;
    try {
      const list=await checked(result.value);
      for(const p of list) {
        if(!p.standalone||p.kind!=='addon'||p.platform!=='windows'||!p.file.endsWith('.exe'))continue;
        const previous=byId.get(p.id);
        if(!previous||cmpVersion(p.version,previous.version)>0)
          byId.set(p.id,{...p,baseUrl:mainRoot});
      }
      if(i===2)local.programFeed=JSON.stringify(result.value);
    } catch { /* Reject an invalid feed while retaining verified local releases. */ }
  }
  return [...byId.values()];
}

// Preview has separate application IDs and SSO permissions. Only the signed
// mobile feed can supersede the APKs shipped inside this Store.
async function previewUpdates() {
  const doc = await (await fetch('preview.json')).json();
  const bundled = doc.packages.map(p => validateLivePackage(p, mainRoot));
  for (const p of bundled) p.downloadUrl = new URL(p.file, location.href).href;
  packages = bundled;
  catalogStatus = 'Preview · доступны приложения из комплекта';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const response = await fetch(mainRoot + 'products/android-updates.json', {
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    });
    if (!response.ok) return false;
    const signed = await checked(await response.json());
    const next = new Map(bundled.map(p => [p.id, p]));
    const storeName = 'os.luma.preview.store' + (host.platform === 'tv' ? '.tv' : '');
    const storeSigner = next.get('browser').signerSha256;
    const seen = new Set();
    for (const raw of signed) {
      if (raw.platform !== host.platform || raw.channel !== 'stable') continue;
      const p = validateLivePackage(raw, mainRoot);
      const original = p && next.get(p.id);
      if (!p || seen.has(p.id) || !p.versionCode || !p.signerSha256 || raw.downloadUrl ||
          !/^(builds|LumaConnect_Android)\/[\w./-]+\.apk$/.test(p.path) ||
          p.path.split('/').pop() !== p.file ||
          p.packageName !== (p.id === 'store' ? storeName : original?.packageName) ||
          p.signerSha256 !== (p.id === 'store' ? storeSigner : original?.signerSha256))
        throw Error('Несовместимый пакет в каталоге');
      seen.add(p.id);
      if (!original || (p.versionCode > original.versionCode && cmpVersion(p.version, original.version) > 0))
        next.set(p.id, p);
    }
    if (seen.size !== bundled.length + 1) throw Error('Неполный каталог');
    packages = [...next.values()];
    catalogStatus = 'Preview · подпись каталога проверена';
    return true;
  } catch {
    catalogStatus = 'Preview · не удалось проверить каталог, доступны приложения из комплекта';
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function update() {
  const windows = desktop(),
    key = windows ? 'desktopCatalog' : 'catalog';
  const feed = windows ? 'windows.json' : 'catalog.json';
  const synced = inventory();
  const programs = windows && (embedded || host.nativeStore) ? desktopFeed() : Promise.resolve([]);
  if (host.preview && window.Luma) {
    const online = await previewUpdates();
    await synced;
    syncDynamicAndroidVersions();
    redraw();
    return online;
  }
  let livePkgs = [],
    signedPkgs = [],
    liveOk = false,
    signedOk = false;

  // 1. Live dynamic catalog (instant additions without updating Luma Store!)
  try {
    const r = await fetch(liveCatalogUrl, {
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) {
      const doc = await r.json();
      if (Array.isArray(doc?.packages)) {
        const base =
          doc.baseUrl && isSafeDownloadHost(doc.baseUrl)
            ? doc.baseUrl
            : mainRoot;
        livePkgs = doc.packages
          .map((p) => validateLivePackage(p, base))
          .filter(Boolean);
        catalogSpotlight = Array.isArray(doc.spotlight)
          ? doc.spotlight.map((x) => String(x || '')).filter(Boolean)
          : [];
        local.liveCatalog = JSON.stringify({
          baseUrl: base,
          spotlight: catalogSpotlight,
          packages: livePkgs,
        });
        liveOk = true;
      }
    }
  } catch {}
  if (!liveOk && (local.liveCatalog || embedded || host.nativeStore)) {
    try {
      const doc = local.liveCatalog
        ? JSON.parse(local.liveCatalog)
        : await (await fetch('store_catalog.json')).json();
      if (Array.isArray(doc?.spotlight))
        catalogSpotlight = doc.spotlight.map((x) => String(x || '')).filter(Boolean);
      if (Array.isArray(doc?.packages))
        livePkgs = doc.packages
          .map((p) => validateLivePackage(p, doc.baseUrl || mainRoot))
          .filter(Boolean);
    } catch {}
  }

  // Use metadata bundled with this build only for byte-identical packages.
  if (window.Luma || embedded || host.nativeStore) {
    try {
      const bundled = await (await fetch('store_catalog.json')).json();
      const builtins = bundled.packages.map(x => validateLivePackage(x, bundled.baseUrl || mainRoot)).filter(Boolean);
      for (const item of livePkgs) {
        const known = builtins.find(x => x.id===item.id && x.platform===item.platform && x.hash===item.hash);
        if (!known) continue;
        item.blocks ||= known.blocks;
        if (known.packageName) {
          item.packageName=known.packageName;
          item.version=known.version;
        }
      }
      if (!livePkgs.length && !liveOk) livePkgs = builtins;
    } catch {}
  }

  // 2. ECDSA P-256 signed catalog (14 .luma addons + verified fallback)
  try {
    const r = await fetch(root + 'products/' + feed, {
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error('Каталог недоступен');
    const env = await r.json();
    const fresh = await checked(env);
    signedPkgs = fresh.map((p) => ({ ...p, baseUrl: root }));
    local[key] = JSON.stringify(env);
    signedOk = true;
  } catch {
    if (local[key]) {
      try {
        signedPkgs = (await checked(JSON.parse(local[key]))).map((p) => ({
          ...p,
          baseUrl: root,
        }));
      } catch {
        local.removeItem(key);
      }
    }
    if (!signedPkgs.length && windows) {
      try {
        signedPkgs = (await checked(await (await fetch('windows.json')).json())).map(
          (p) => ({ ...p, baseUrl: root }),
        );
      } catch {}
    }
  }

  // Merge: signed addons provide all 14 .luma packages; live catalog adds/overrides latest versions
  const merged = new Map();
  for (const p of signedPkgs)
    merged.set(`${p.id}|${p.platform}|${p.channel}`, p);
  for (const p of livePkgs)
    merged.set(`${p.id}|${p.platform}|${p.channel}`, p);
  await synced;
  if(desktopPrograms) for(const program of await programs)
    merged.set([program.id,program.platform,program.channel].join('|'),program);
  packages = [...merged.values()];
  for(const old of signedPkgs){
    const latest=merged.get([old.id,old.platform,old.channel].join('|'));
    if(latest&&old.platform==='windows'&&old.kind!=='addon'&&cmpVersion(latest.version,old.version)>0)
      packages.push({...old,rollback:true});
  }

  if (liveOk)
    catalogStatus =
      'Каталог синхронизирован · ' +
      packages.filter((p) => p.platform === host.platform && !p.rollback).length +
      ' прил. (обновляется автоматически)';
  else if (signedOk && !livePkgs.length) catalogStatus = 'Подпись каталога проверена';
  else if (packages.length) catalogStatus = 'Сохранённый каталог (офлайн)';
  else {
    catalogStatus = 'Каталог недоступен';
    toast(catalogStatus);
  }

  await synced;
  syncDynamicAndroidVersions();
  showProduct();
  redraw();
  return liveOk || signedOk;
}

let search = '',
  category = 'all',
  detailsHash = '',
  featured = 0,
  activeShotIdx = 0,
  catalogSpotlight = [],
  spotlightTimer = 0,
  spotlightPaused = false,
  spotlightCount = 0,
  catalogStatus = 'Проверка каталога…';
function stopSpotlightTimer() {
  if (spotlightTimer) {
    clearInterval(spotlightTimer);
    spotlightTimer = 0;
  }
}
function startSpotlightTimer() {
  stopSpotlightTimer();
  if (spotlightCount < 2) return;
  spotlightTimer = setInterval(() => {
    if (spotlightPaused || document.hidden) return;
    if (current !== 'store' || detailsHash || !$('#spotlight')) {
      stopSpotlightTimer();
      return;
    }
    setSpotlightSlide((featured + 1) % spotlightCount);
  }, 5500);
}
function setSpotlightSlide(nextIdx) {
  const el = $('#spotlight');
  if (!el || spotlightCount < 1) return;
  const total = spotlightCount;
  const target = ((nextIdx % total) + total) % total;
  const prev = featured;
  featured = target;
  el.querySelectorAll('.spotSlide').forEach((slide, i) => {
    slide.classList.toggle('is-active', i === target);
    slide.classList.toggle('is-prev', i !== target && i === prev && target !== prev);
    slide.setAttribute('aria-hidden', String(i !== target));
  });
  el.querySelectorAll('.pager button').forEach((btn, i) => {
    const active = i === target;
    if (active) {
      btn.setAttribute('aria-pressed', 'false');
      void btn.offsetWidth;
    }
    btn.setAttribute('aria-pressed', String(active));
  });
  if (spotlightTimer) startSpotlightTimer();
}
function bindSpotlightEvents(el) {
  if (!el) return;
  el.querySelectorAll('img.spotShot').forEach((img) => {
    img.addEventListener('error', () => {
      img.closest('.spotArt')?.classList.remove('hasShot');
      img.remove();
    }, { once: true });
  });
  const setPaused = (flag) => {
    spotlightPaused = flag;
    el.classList.toggle('paused', flag);
  };
  setPaused(false);
  el.addEventListener('mouseenter', () => setPaused(true));
  el.addEventListener('mouseleave', () => setPaused(false));
  el.addEventListener('focusin', () => setPaused(true));
  el.addEventListener('focusout', () => setPaused(false));
  let startX = null;
  el.addEventListener(
    'touchstart',
    (e) => {
      startX = e.touches?.[0]?.clientX ?? null;
      setPaused(true);
    },
    { passive: true },
  );
  el.addEventListener(
    'touchend',
    (e) => {
      const endX = e.changedTouches?.[0]?.clientX ?? null;
      if (startX !== null && endX !== null) {
        const dx = endX - startX;
        if (Math.abs(dx) > 48) {
          setSpotlightSlide(featured + (dx < 0 ? 1 : -1));
        }
      }
      startX = null;
      setPaused(false);
    },
    { passive: true },
  );
  el.addEventListener('touchcancel', () => {
    startX = null;
    setPaused(false);
  });
}
const device = () =>
  ({ windows: 'Windows', android: 'Android', tv: 'Android TV' })[host.platform];
const genre = (p) =>
  p.category ||
  {
    browser: 'Интернет',
    store: 'Инструменты',
    luma_id: 'Безопасность',
    connect: 'Связь',
  }[p.id] ||
  'Система';
const size = (p) =>
  p.size < 1048576
    ? Math.ceil(p.size / 1024) + ' КБ'
    : (p.size / 1048576).toLocaleString('ru', { maximumFractionDigits: 2 }) +
      ' МБ';

function activeJobFor(p) {
  return jobs.find((j) => j.p.id === p.id && j.p.platform === p.platform && !j.done && !j.paused);
}
function jobPercent(j) {
  if (!j || !j.p?.size) return 0;
  if (j.installing) return 96;
  return Math.max(0, Math.min(99, Math.round((j.count / j.p.size) * 100)));
}
const RING_R = 26;
const RING_C = 2 * Math.PI * RING_R;
const RING_R_LG = 39;
const RING_C_LG = 2 * Math.PI * RING_R_LG;

const logo = (p, lg = false) => {
  const j = activeJobFor(p);
  const isBusy = Boolean(j || running.has(p.id));
  const pct = j ? jobPercent(j) : running.has(p.id) ? 32 : 0;
  const indet = running.has(p.id) && !j;
  const r = lg ? RING_R_LG : RING_R;
  const c = lg ? RING_C_LG : RING_C;
  const box = lg ? 84 : 56;
  const offset = indet ? c * 0.68 : c * (1 - Math.max(0.06, pct / 100));
  const inner = p.iconUrl
    ? '<span aria-hidden="true" class="appIcon ' +
      esc(p.id) +
      '"><img class="appIconImg" src="' +
      esc(p.iconUrl) +
      '" alt=""></span>'
    : '<span aria-hidden="true" class="appIcon ' +
      esc(p.id) +
      '"' +
      (p.accent
        ? ' style="background:linear-gradient(135deg,' +
          esc(p.accent) +
          ',#182038)"'
        : '') +
      '>' +
      icon(
        p.icon && paths[p.icon]
          ? p.icon
          : {
              browser: 'globe',
              store: 'store',
              ospro: 'sparkle',
              luma_id: 'shield',
              connect: 'phone',
            }[p.id] || 'desktop',
      ) +
      '</span>';
  const ring = isBusy
    ? '<svg class="iconRing' +
      (indet ? ' indeterminate' : '') +
      '" viewBox="0 0 ' +
      box +
      ' ' +
      box +
      '" aria-hidden="true"><circle class="ringTrack" cx="' +
      box / 2 +
      '" cy="' +
      box / 2 +
      '" r="' +
      r +
      '"/><circle class="ringFill" cx="' +
      box / 2 +
      '" cy="' +
      box / 2 +
      '" r="' +
      r +
      '" stroke-dasharray="' +
      c.toFixed(1) +
      '" stroke-dashoffset="' +
      offset.toFixed(1) +
      '"/></svg>' +
      (indet
        ? ''
        : '<span class="iconPct" data-pct-for="' +
          esc(p.id) +
          '">' +
          pct +
          '%</span>')
    : '';
  return (
    '<span class="appIconWrap' +
    (lg ? ' lg' : '') +
    (isBusy ? ' busy' : '') +
    '" data-icon-for="' +
    esc(p.id) +
    '" data-ring-c="' +
    c.toFixed(1) +
    '">' +
    inner +
    ring +
    '</span>'
  );
};

function tool(cmd, glyph, title, active = false) {
  return (
    '<button type="button" class="tool" data-cmd="' +
    cmd +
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
function canOpen(p) {
  if (!host.installed?.[p.id]) return false;
  if (p.id === 'store')
    return Boolean(Array.isArray(host.launchable) && host.launchable.includes('store'));
  if (desktop() && (p.kind === 'addon' || p.id === 'browser')) return true;
  if (p.id === 'osbase' || p.id === 'ospro') return false;
  return true;
}
function canUninstall(p) {
  if (!host.installed?.[p.id] || p.id === 'store') return false;
  if (desktop()) {
    if (p.kind === 'addon' || managedBrowser && p.id === 'browser') return true;
    return isLocalExeInstalled(p.id);
  }
  return false;
}
const pendingReceipts = new Map();
async function confirmInstalled(p) {
  const pending = pendingReceipts.get(p.id);
  if (!pending || pending.device !== me?.device) return;
  try {
    await api('dismiss', { id: pending.request });
    pendingReceipts.delete(p.id);
    if (current === 'share') await share();
  } catch {
    toast('Установлено. Запрос можно убрать вручную.');
  }
}
const holdKey = (p) => ['hold', p.platform, p.channel, p.id].join('/');
const held = (p) =>
  !!host.installed[p.id] && local.getItem(holdKey(p)) === host.installed[p.id];
function availableUpdates() {
  return packages.filter(
    (p) =>
      p.platform === host.platform &&
      p.channel === channel() &&
      !p.rollback &&
      !p.signerConflict &&
      !held(p) &&
      host.installed?.[p.id] &&
      cmpVersion(host.installed[p.id], p.version) < 0,
  );
}
function applyInstalled(values, launchable) {
  const prev = host.installed ? { ...host.installed } : {};
  const retained = desktop()
    ? Object.fromEntries(
        Object.entries(prev).filter(
          ([id]) => isAddonId(id) || (id === 'browser' && managedBrowser),
        ),
      )
    : {};
  host.installed =
    values && typeof values === 'object'
      ? { ...retained, ...values }
      : retained;
  if (Array.isArray(launchable)) host.launchable = launchable;
  syncInstalledToLibrary(host.installed, prev);
  redraw();
  renderQueue();
}
function packageActions(p, detail = false) {
  const index = packages.indexOf(p),
    saved = library().includes(p.id);
  const installed = host.installed?.[p.id];
  const upToDate = Boolean(installed && cmpVersion(installed, p.version) >= 0);
  const outdated = Boolean(installed && !upToDate);
  const job = activeJobFor(p);
  let act;
  if (p.rollback) {
    act = button('download:' + index, 'Установить ' + p.version);
  } else if (job || running.has(p.id)) {
    const pct = job ? jobPercent(job) : 0;
    act =
      '<span class="busyPill" data-busy-for="' +
      esc(p.id) +
      '">' +
      (job ? pct + '%' : 'Установка…') +
      '</span>';
  } else if (upToDate) {
    act = canOpen(p)
      ? button('open:' + index, 'Открыть', true)
      : '<span class="installed">' + icon('check') + 'Установлено</span>';
  } else if (outdated && p.signerConflict) {
    act = '<span class="installed">Другой ключ подписи. Обновите из исходного источника.</span>' +
      (canOpen(p) ? button('open:' + index, 'Открыть') : '');
  } else if (outdated) {
    act =
      button(
        p.kind === 'addon' || (desktop() && p.id === 'browser' && embedded)
          ? 'install:' + index
          : 'download:' + index,
        'Обновить',
        true,
      ) + (canOpen(p) ? button('open:' + index, 'Открыть') : '');
  } else if (damaged.includes(p.id)) {
    act = button('install:' + index, 'Восстановить', true);
  } else {
    act = button(
      desktop() && (p.kind === 'addon' || (p.id === 'browser' && embedded))
        ? 'install:' + index
        : 'download:' + index,
      'Установить',
      true,
    );
  }
  const delBtn =
    canUninstall(p) && !job && !running.has(p.id)
      ? '<button type="button" class="dangerIconBtn" data-cmd="uninstall:' +
        index +
        '" aria-label="Удалить ' +
        esc(p.name) +
        '" title="Удалить">' +
        icon('trash') +
        '</button>'
      : '';
  return (
    '<div class="actions">' +
    act +
    '<span class="actionsRight">' +
    (detail ? '' : delBtn) +
    tool(
      'favorite:' + index,
      saved ? 'check' : 'bookmark',
      saved ? 'Убрать из библиотеки' : 'В библиотеку',
      saved,
    ) +
    '</span></div>'
  );
}
function listing(p) {
  const installed = host.installed?.[p.id];
  const upToDate = Boolean(installed && cmpVersion(installed, p.version) >= 0);
  const outdated = Boolean(installed && !upToDate);
  const meta = outdated
    ? '<span class="updateTag">v' +
      esc(installed) +
      ' → v' +
      esc(p.version) +
      '</span> · ' +
      size(p)
    : upToDate
      ? 'Установлено · v' + esc(installed) + ' · ' + size(p)
      : 'v' + esc(p.version) + ' · ' + esc(genre(p)) + ' · ' + size(p);
  return (
    '<article class="listing"><button type="button" class="identity" data-cmd="details:' +
    packages.indexOf(p) +
    '">' +
    logo(p) +
    '<span><b>' +
    esc(p.name) +
    '</b><small>' +
    meta +
    '</small></span></button>' +
    packageActions(p) +
    '</article>'
  );
}
function packageScreenshots(p) {
  const rawList = Array.isArray(p.screenshots) && p.screenshots.length
    ? p.screenshots
    : p.image
      ? [p.image]
      : [];
  const base = p.baseUrl || root;
  const resolved = rawList
    .map((s) => {
      const str = String(s || '').trim();
      if (!str) return '';
      if (/^https:\/\//.test(str)) return safeImageUrl(str);
      return base + str.replace(/^\/+/, '');
    })
    .filter(Boolean);
  return resolved;
}
function packagePage(p) {
  const previous = packages.find(
    (a) => a.rollback && a.id === p.id && a.platform === p.platform,
  );
  const shots = packageScreenshots(p);
  const curIdx = shots.length ? Math.min(Math.max(0, activeShotIdx), shots.length - 1) : 0;
  activeShotIdx = curIdx;
  const artSrc = shots[curIdx] || imageUrlOf(p);
  const featuresHtml =
    Array.isArray(p.features) && p.features.length
      ? '<div class="detailSection"><h2>Основные возможности</h2><ul class="featureList">' +
        p.features
          .map((f) => '<li>' + icon('check') + '<span>' + esc(f) + '</span></li>')
          .join('') +
        '</ul></div>'
      : '';
  const whatsNewHtml = p.whatsNew
    ? '<div class="whatsNewBox"><strong>' +
      icon('sparkle') +
      ' Что нового в v' +
      esc(p.version) +
      (p.updatedAt ? '<small class="wnDate">' + esc(p.updatedAt) + '</small>' : '') +
      '</strong><p>' +
      esc(p.whatsNew) +
      '</p></div>'
    : '';
  const galleryHtml = artSrc
    ? '<div class="shotGallery"><div class="shotGalleryHead"><h2>Скриншоты интерфейса</h2>' +
      (shots.length > 1 ? '<small>' + (curIdx + 1) + ' / ' + shots.length + '</small>' : '') +
      '</div><button type="button" class="shotStage" data-cmd="zoomShot" aria-label="Открыть скриншот крупно"><img class="art" id="detailShotImg" alt="Интерфейс ' +
      esc(p.name) +
      '" src="' +
      esc(artSrc) +
      '"><span class="shotZoomHint">' +
      icon('search') +
      ' Увеличить</span></button>' +
      (shots.length > 1
        ? '<div class="shotThumbs">' +
          shots
            .map(
              (src, i) =>
                '<button type="button" class="shotThumb' +
                (i === curIdx ? ' is-active' : '') +
                '" data-cmd="shot:' +
                i +
                '" aria-label="Скриншот ' +
                (i + 1) +
                '" aria-pressed="' +
                (i === curIdx) +
                '"><img src="' +
                esc(src) +
                '" alt="Миниатюра ' +
                (i + 1) +
                '"></button>',
            )
            .join('') +
          '</div>'
        : '') +
      '<p class="shotNote">Реальный интерфейс ' +
      esc(p.name) +
      ' · нажмите на снимок, чтобы рассмотреть крупнее.</p></div>'
    : '';
  return (
    '<button type="button" class="goBack" data-cmd="return">' +
    icon('back') +
    (current === 'library' ? 'Библиотека' : 'Каталог') +
    '</button>' +
    '<div class="product"><div class="productHead">' +
    logo(p, true) +
    '<div class="productTitle"><h1>' +
    esc(p.name) +
    '</h1><small>Luma OS　·　' +
    esc(genre(p)) +
    (p.updatedAt ? '　·　' + esc(p.updatedAt) : '') +
    '</small></div>' +
    packageActions(p, true) +
    '</div>' +
    '<div class="stats"><div><b>' +
    esc(p.version) +
    '</b>Версия</div><div><b>' +
    size(p) +
    '</b>Размер</div><div><b>' +
    esc(p.requirements) +
    '</b>Требования</div></div>' +
    (me
      ? row(
          button('batch:device/' + packages.indexOf(p), 'На другие устройства'),
        ) + '<div id="targets"></div>'
      : '') +
    (host.installed?.[p.id]
      ? '<div class="management"><span>Установлена версия ' +
        esc(host.installed[p.id]) +
        '</span>' +
        button(
          'hold:' + packages.indexOf(p),
          held(p) ? 'Разрешить массовое обновление' : 'Оставить эту версию',
        ) +
        (canUninstall(p) && !activeJobFor(p) && !running.has(p.id)
          ? button('uninstall:' + packages.indexOf(p), 'Удалить')
          : '') +
        '</div>'
      : '') +
    '<div class="productBody"><div class="detailInfo"><div class="detailSection"><h2>О приложении</h2><p>' +
    esc(p.description) +
    '</p></div>' +
    whatsNewHtml +
    featuresHtml +
    '<details><summary>' +
    icon('shield') +
    ' Ожидаемая контрольная сумма</summary><p>' +
    esc(p.file) +
    '</p><small>SHA-256 · ' +
    esc(p.hash) +
    '</small></details>' +
    (previous
      ? '<h2>Предыдущая версия</h2>' +
        button(
          'download:' + packages.indexOf(previous),
          (embedded ? 'Скачать ' : 'Установить ') + previous.version,
        )
      : '') +
    '</div>' +
    galleryHtml +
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
      (current === 'store' ||
        library().includes(p.id) ||
        Boolean(host.installed?.[p.id])),
  );
  const groups = [...new Set(candidates.map(genre))];
  if (desktop() && current === 'library')
    groups.unshift('Установленные', 'Обновления');
  if (!groups.includes(category)) category = 'all';
  const filters = ['all', ...groups]
    .map(
      (key) =>
        '<button type="button" data-cmd="filter:' +
        esc(key) +
        '" aria-pressed="' +
        (key === category) +
        '">' +
        (key === 'all' ? 'Все' : esc(key)) +
        '</button>',
    )
    .join('');
  const updates = availableUpdates();
  const updateBanner = checkingUpdates
    ? '<div class="updateBanner checking">' +
      icon('refresh') +
      '<span>Проверка обновлений и локально установленных приложений…</span></div>'
    : updates.length > 0
      ? '<div class="updateBanner hasUpdates"><div><strong>Доступно обновлений: ' +
        updates.length +
        '</strong><small>' +
        updates
          .map(
            (u) =>
              esc(u.name) +
              ' (v' +
              esc(host.installed[u.id]) +
              ' → v' +
              esc(u.version) +
              ')',
          )
          .join(' · ') +
        '</small></div>' +
        button('updateAll', 'Обновить все', true) +
        '</div>'
      : lastCheckBanner
        ? '<div class="updateBanner ok">' +
          icon('check') +
          '<span>Все приложения актуальны · ' +
          esc(lastCheckBanner) +
          '</span></div>'
        : '';
  view.innerHTML =
    '<div class="catalogHead"><label class="query">' +
    icon('search') +
    '<input type="search" id="query" placeholder="Найти приложение" aria-label="Найти приложение" value="' +
    esc(search) +
    '"></label>' +
    '<button type="button" class="checkBtn' +
    (checkingUpdates ? ' spinning' : '') +
    '" data-cmd="refresh">' +
    icon('refresh') +
    '<span>' +
    (checkingUpdates ? 'Проверка…' : 'Проверить обновления') +
    '</span></button>' +
    '<button type="button" class="channel ' +
    channel() +
    '" aria-label="Канал обновлений" data-cmd="channel">' +
    icon('tune') +
    (channel() === 'stable' ? 'Стабильный' : 'Тестовый') +
    '</button></div>' +
    updateBanner +
    '<div class="chips">' +
    filters +
    '</div><div id="results"></div>';
  function show() {
    const found = candidates.filter(
      (p) =>
        (category === 'all' ||
          category === genre(p) ||
          (category === 'Установленные' && host.installed?.[p.id]) ||
          (category === 'Обновления' &&
            host.installed?.[p.id] &&
            cmpVersion(host.installed[p.id], p.version) < 0)) &&
        [p.name, genre(p), p.description]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
    const browsing =
      current === 'store' && category === 'all' && !search.trim();
    const availUpd = availableUpdates();
    const updMap = new Map(availUpd.map((u) => [u.id, u]));
    const flagship = [
      'cut_studio',
      'office_suite',
      'store',
      'browser',
      'ospro',
      'osbase',
      'luma_id',
    ];
    const preferredOrder = [
      ...availUpd.map((u) => u.id),
      ...catalogSpotlight,
      ...found
        .filter((x) => x.updatedAt)
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
        .map((x) => x.id),
      ...flagship,
    ];
    const picked = [];
    for (const pid of preferredOrder) {
      const match = found.find((x) => x.id === pid);
      if (match && !picked.includes(match)) picked.push(match);
      if (picked.length === 4) break;
    }
    for (const item of found) {
      if (picked.length === 4) break;
      if (!picked.includes(item)) picked.push(item);
    }
    const highlights = picked.length ? picked : found.slice(0, 4);
    spotlightCount = highlights.length;
    const activeIdx = featured % Math.max(1, highlights.length);
    featured = activeIdx;
    let content = '';
    if (browsing && highlights.length) {
      const titles = {
        browser:
          host.platform === 'tv'
            ? 'Интернет на вашем телевизоре'
            : 'Интернет на ваших устройствах',
        store: 'Все приложения Luma',
        luma_id: 'Ваш единый вход и 2FA',
        osbase: 'Ваш рабочий стол',
        ospro: 'Рабочий стол для профи',
        office_suite: 'Документы, таблицы и слайды',
        photo_editor: 'Дайте снимкам новый цвет',
        cut_studio: 'От первого кадра до монтажа',
      };
      const slidesHtml = highlights
        .map((slide, i) => {
          const isAct = i === activeIdx;
          const isUpd = updMap.has(slide.id);
          const oldVer = isUpd ? host.installed?.[slide.id] : '';
          const desc = slide.whatsNew || slide.description || '';
          const badgeHtml = isUpd
            ? '<span class="spotBadge is-update">' +
              icon('sparkle') +
              ' Доступно обновление · v' +
              esc(oldVer) +
              ' → v' +
              esc(slide.version) +
              '</span>'
            : slide.whatsNew
              ? '<span class="spotBadge">' +
                icon('sparkle') +
                ' Новое в v' +
                esc(slide.version) +
                '</span>'
              : '<span class="spotBadge">' +
                icon('sparkle') +
                ' Выбор Luma · v' +
                esc(slide.version) +
                '</span>';
          const pkgIdx = packages.indexOf(slide);
          const ctaHtml = isUpd
            ? '<div class="spotCtas"><button type="button" class="spotCta is-update" data-cmd="' +
              (slide.kind === 'addon' || (desktop() && slide.id === 'browser' && embedded)
                ? 'install:' + pkgIdx
                : 'download:' + pkgIdx) +
              '">Обновить до v' +
              esc(slide.version) +
              ' ' +
              icon('forward') +
              '</button><button type="button" class="spotCtaGhost" data-cmd="details:' +
              pkgIdx +
              '">Подробнее</button></div>'
            : '<button type="button" class="spotCta" data-cmd="details:' +
              pkgIdx +
              '">' +
              esc(slide.name) +
              ' ' +
              icon('forward') +
              '</button>';
          const shotUrl = imageUrlOf(slide);
          const artHtml = shotUrl
            ? '<div class="spotArt hasShot" aria-hidden="true"><img class="spotShot" src="' +
              esc(shotUrl) +
              '" alt=""><span class="spotMiniLogo">' +
              logo(slide, false) +
              '</span></div>'
            : '<div class="spotArt" aria-hidden="true">' + logo(slide, true) + '</div>';
          return (
            '<div class="spotSlide spot-' +
            esc(slide.id) +
            (isAct ? ' is-active' : '') +
            (isUpd ? ' has-update' : '') +
            '" data-slide="' +
            i +
            '" aria-hidden="' +
            (!isAct) +
            '">' +
            '<div class="spotBg" aria-hidden="true"></div>' +
            '<div class="spotOrb spotOrbA" aria-hidden="true"></div>' +
            '<div class="spotOrb spotOrbB" aria-hidden="true"></div>' +
            '<div class="spotCopy">' +
            badgeHtml +
            '<h1>' +
            esc(slide.headline || titles[slide.id] || slide.name) +
            '</h1>' +
            (desc ? '<p class="spotSub">' + esc(desc) + '</p>' : '') +
            ctaHtml +
            '</div>' +
            artHtml +
            '</div>'
          );
        })
        .join('');
      const navBtns =
        highlights.length > 1
          ? '<button type="button" class="spotNav spotPrev" data-cmd="featureStep:-1" aria-label="Предыдущий слайд">' +
            icon('back') +
            '</button>' +
            '<button type="button" class="spotNav spotNext" data-cmd="featureStep:1" aria-label="Следующий слайд">' +
            icon('forward') +
            '</button>'
          : '';
      const pagerHtml =
        highlights.length > 1
          ? '<div class="pager">' +
            highlights
              .map(
                (p, i) =>
                  '<button type="button" data-cmd="feature:' +
                  i +
                  '" aria-label="' +
                  esc(p.name) +
                  '" aria-pressed="' +
                  (i === activeIdx) +
                  '"></button>',
              )
              .join('') +
            '</div>'
          : '';
      content =
        '<div class="spotlight" id="spotlight" role="region" aria-roledescription="carousel" aria-label="Рекомендации Luma">' +
        slidesHtml +
        navBtns +
        pagerHtml +
        '</div>';
    }
    if (current === 'library')
      content +=
        row(
          button('batch:restore', 'Восстановить приложения', true),
          button('batch:requests', 'Очередь устройств'),
          host.nativeStore && host.storeFolder
            ? '<button type="button" class="folderBtn" data-cmd="openFolder">' +
              icon('folder') +
              ' Открыть папку</button>'
            : '',
        ) + '<div id="targets"></div>';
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
    else if (!userApps())
      content +=
        '<div class="empty">' +
        icon(search ? 'search' : 'library') +
        '<h2>' +
        (search
          ? 'Ничего не найдено'
          : category === 'Обновления'
            ? 'Нет доступных обновлений'
            : category === 'Установленные'
              ? 'Нет установленных приложений'
              : current === 'library'
                ? 'Установленные и сохранённые приложения появятся здесь'
                : channel() === 'test'
                  ? 'В тестовом канале пока пусто'
                  : catalogStatus) +
        '</h2>' +
        button('reset', 'Все приложения') +
        '</div>';
    $('#results').innerHTML =
      content +
      userApps() +
      '<div class="catalogStatus">' +
      icon('shield') +
      esc(catalogStatus) +
      (standaloneFallback
        ? ' · Установка приложений доступна без запуска Luma OS'
        : '') +
      '</div>';
    if (browsing && highlights.length > 1) {
      bindSpotlightEvents($('#spotlight'));
      startSpotlightTimer();
    } else {
      stopSpotlightTimer();
    }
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
  return false;
};
function renderQueue() {
  $('#queue').innerHTML = jobs.length
    ? '<h2>Очередь установки</h2>' +
      jobs
        .map((j, i) =>
          card(
            esc(j.p.name) + ' · ' + esc(j.p.version),
            '<progress max="' + j.p.size + '" value="' + j.count + '"></progress>',
            j.installing
              ? 'Установка…'
              : row(
                  esc(j.state),
                  j.done
                    ? !j.waiting && canOpen(j.p)
                      ? button('launch:' + j.p.id, 'Открыть', true)
                      : button('save:' + i, 'Установить', true)
                    : j.paused
                      ? button('resume:' + i, 'Продолжить')
                      : button('pause:' + i, 'Пауза'),
                  button('remove:' + i, 'Убрать'),
                ),
          ),
        )
        .join('')
    : '';
}
function updateIconProgress(p, pct) {
  for (const wrap of document.querySelectorAll(
    `[data-icon-for="${CSS.escape(p.id)}"]`,
  )) {
    const c = parseFloat(wrap.dataset.ringC || '163.4');
    const fill = wrap.querySelector('.ringFill');
    if (fill)
      fill.setAttribute(
        'stroke-dashoffset',
        (c * (1 - Math.max(0.06, pct / 100))).toFixed(1),
      );
    const lbl = wrap.querySelector('.iconPct');
    if (lbl) lbl.textContent = pct + '%';
  }
  for (const pill of document.querySelectorAll(
    `[data-busy-for="${CSS.escape(p.id)}"]`,
  )) {
    pill.textContent = pct + '%';
  }
}
async function storeAction(op, id) {
  const p = packages[id],
    j = jobs[id];
  switch (op) {
    case 'details':
      detailsHash = p.hash;
      activeShotIdx = 0;
      catalog();
      window.scrollTo(0, 0);
      return;
    case 'shot':
      activeShotIdx = Number(id) || 0;
      catalog();
      return;
    case 'zoomShot': {
      const sel = packages.find((x) => x.hash === detailsHash && !x.rollback);
      if (!sel) return;
      const shots = packageScreenshots(sel);
      const src = shots[activeShotIdx] || imageUrlOf(sel);
      if (!src) return;
      $('#shotLightbox')?.remove();
      const dlg = document.createElement('dialog');
      dlg.id = 'shotLightbox';
      dlg.className = 'shotLightbox';
      dlg.innerHTML =
        '<div class="shotLightboxHead"><b>' +
        esc(sel.name) +
        (shots.length > 1 ? ' · ' + (activeShotIdx + 1) + ' / ' + shots.length : '') +
        '</b><button type="button" data-cmd="closeShot">Закрыть</button></div>' +
        '<img src="' +
        esc(src) +
        '" alt="Интерфейс ' +
        esc(sel.name) +
        '">';
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
      return;
    }
    case 'closeShot':
      $('#shotLightbox')?.close();
      $('#shotLightbox')?.remove();
      return;
    case 'openFolder': {
      if (host.nativeStore && window.chrome?.webview) {
        const res = await callNativeStore({ op: 'openFolder' });
        if (!res?.ok) throw Error(res?.error || 'Не удалось открыть папку');
        toast('Открыта папка: ' + (res.path || host.storeFolder || 'Luma Store\\Apps'));
      } else {
        toast('Папка загрузок: ' + (host.storeFolder || 'Luma Store\\Apps'));
      }
      return;
    }
    case 'return': {
      const i = packages.findIndex((x) => x.hash === detailsHash);
      detailsHash = '';
      catalog();
      focusCmd('details:' + i);
      document.activeElement?.scrollIntoView({ block: 'nearest' });
      return;
    }
    case 'customOpen':
      if (embedded && custom[id])
        window.parent.postMessage(
          { launch: 'custom:' + custom[id].id },
          location.origin,
        );
      return;
    case 'customDelete': {
      if (
        !embedded ||
        !custom[id] ||
        !confirm('Удалить приложение «' + custom[id].name + '» из Code Studio?')
      )
        return;
      const r = await fetch('/api/kernel/custom-apps/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: custom[id].id }),
      });
      if (!r.ok || !(await r.json()).ok) throw Error('Ошибка удаления');
      window.parent.postMessage({ customChanged: true }, location.origin);
      return reloadInventory();
    }
    case 'open':
    case 'install':
    case 'uninstall':
      return manage(op, p);
    case 'launch': {
      const targetId = id || 'browser';
      const targetPkg = packages.find(
        (x) => x.id === targetId && x.platform === host.platform && !x.rollback,
      );
      if (window.Luma) {
        if (window.Luma.launchPkg)
          window.Luma.launchPkg(targetId, targetPkg?.packageName || '');
        else if (window.Luma.launchApp) window.Luma.launchApp(targetId);
        else window.Luma.launchBrowser();
      } else if (isLocalExeInstalled(targetId) && window.chrome?.webview) {
        const res = await callNativeStore({ op: 'launch', id: targetId });
        if (!res?.ok) throw Error(res?.error || 'Не удалось запустить приложение');
      } else if (desktop()) {
        await shell('launch', targetId);
      } else {
        window.__lastLaunched = targetId;
        toast('Запуск ' + targetId);
      }
      return;
    }
    case 'filter':
      category = id;
      return catalog();
    case 'feature':
      if ($('#spotlight')) setSpotlightSlide(+id);
      else {
        featured = +id;
        catalog();
      }
      return;
    case 'featureStep':
      if ($('#spotlight')) setSpotlightSlide(featured + +id);
      else {
        featured = Math.max(0, featured + +id);
        catalog();
      }
      return;
    case 'reset':
      local.channel = 'stable';
      return action('store');
    case 'channel':
      local.channel = channel() === 'stable' ? 'test' : 'stable';
      lastCheckBanner = '';
      return catalog();
    case 'refresh': {
      checkingUpdates = true;
      catalog();
      try {
        if (window.Luma?.rescan) window.Luma.rescan();
        else if (host.nativeStore && window.chrome?.webview)
          await callNativeStore({ op: 'rescan' }).catch(() => {});
        const ok = await update();
        checkingUpdates = false;
        const updates = availableUpdates();
        if (!ok) {
          lastCheckBanner = '';
          toast(host.preview ? catalogStatus : 'Не удалось подключиться · используется сохранённый каталог');
        } else if (updates.length > 0) {
          lastCheckBanner = '';
          toast(
            'Доступно обновлений: ' +
              updates.length +
              ' — ' +
              updates.map((u) => u.name).join(', '),
          );
        } else {
          lastCheckBanner =
            'Проверено в ' +
            new Date().toLocaleTimeString('ru', {
              hour: '2-digit',
              minute: '2-digit',
            }) +
            ' · ' +
            catalogStatus;
          toast('Нет обновлений для массовой установки');
        }
      } finally {
        checkingUpdates = false;
        redraw();
      }
      return;
    }
    case 'hold':
      if(held(p))local.removeItem(holdKey(p));
      else if(host.installed[p.id])local.setItem(holdKey(p),host.installed[p.id]);
      return catalog();
    case 'updateAll': {
      // Installing Store restarts this process. Complete other jobs first.
      const updates = availableUpdates().sort((a, b) => Number(a.id === 'store') - Number(b.id === 'store'));
      let queued = 0;
      for (const u of updates) {
        if(embedded&&u.id==='browser'){try{await manage('install',u);queued++;}catch(e){toast(e.message);}continue;}
        if (!jobs.some((x) => x.p.hash === u.hash && (!x.done || x.waiting))) {
          jobs.push({ p: u, count: 0, parts: [], state: 'Ожидает' });
          queued++;
        }
      }
      if (!queued) {
        toast('Обновления уже в очереди');
        return;
      }
      redraw();
      requestAnimationFrame(() =>
        $('#queue').scrollIntoView({ block: 'nearest' }),
      );
      break;
    }
    case 'favorite':
      if (library().includes(p.id)) removeFromLibrary(p.id);
      else addToLibrary(p.id);
      return catalog();
    case 'download':
      if (p.signerConflict) return toast('Обновите приложение из исходного источника');
      if (jobs.some((x) => x.p.hash === p.hash && (!x.done || x.waiting))) {
        toast('Файл уже в очереди');
        return;
      }
      jobs.push({ p, count: 0, parts: [], state: 'Ожидает' });
      redraw();
      requestAnimationFrame(() =>
        $('#queue').scrollIntoView({ block: 'nearest' }),
      );
      break;
    case 'pause':
      j.paused = true;
      j.state = 'Пауза';
      j.controller?.abort();
      redraw();
      break;
    case 'resume':
      j.paused = false;
      j.state = 'Ожидает';
      redraw();
      break;
    case 'remove':
      j.paused = true;
      j.controller?.abort();
      jobs.splice(+id, 1);
      redraw();
      break;
    case 'save':
      if(window.Luma && jobs.some(x=>x.waiting && x!==j))return toast('Сначала завершите текущую установку');
      return save(j);
  }
  renderQueue();
  await pump();
}
async function save(j) {
  if (j.p.kind === 'addon') {
    if (j.installing) return;
    j.installing = true;
    renderQueue();
    updateIconProgress(j.p, 96);
    try {
      if(j.bundled)await shell('install-local',j.p.id);
      else await shell('install', j.p.id, j.data, !!j.p.standalone);
    } finally {
      j.installing = false;
      renderQueue();
    }
    const pos = jobs.indexOf(j);
    if (pos >= 0) jobs.splice(pos, 1);
    addToLibrary(j.p.id);
    await reloadInventory();
    if (embedded) window.parent.postMessage({ changed: true }, location.origin);
    renderQueue();
    await confirmInstalled(j.p);
    toast(j.p.name + ' · установлено ' + j.p.version);
    return;
  }
  if (window.Luma) {
    if (window.Luma.beginVerifiedPkg && j.p.signerSha256 && j.p.versionCode)
      window.Luma.beginVerifiedPkg(j.p.file, j.p.hash, j.p.packageName, j.p.signerSha256, j.p.versionCode);
    else if (window.Luma.beginPkg)
      window.Luma.beginPkg(j.p.file, j.p.hash, j.p.packageName || '');
    else window.Luma.begin(j.p.file, j.p.hash);
    for (let i = 0; i < j.data.length; i += 24576)
      window.Luma.write(toBase64(j.data.subarray(i, i + 24576)));
    if (window.Luma.install() === false)
      throw Error(window.Luma.lastInstallError?.() || 'Пакет отклонён установщиком');
    j.waiting = true;
    j.state = 'Пакет проверен · подтвердите установку в системе';
    redraw();
  } else if (host.nativeStore && window.chrome?.webview) {
    if (!j.data) {
      toast('Файл уже сохранён');
      return;
    }
    const beginRes = await callNativeStore({
      op: 'saveBegin',
      id: j.p.id,
      version: j.p.version,
      file: j.p.file,
      hash: j.p.hash,
    });
    if (!beginRes?.ok)
      throw Error(beginRes?.error || 'Не удалось начать сохранение');
    try {
      for (let i = 0; i < j.data.length; i += 262144) {
        const chunkRes = await callNativeStore({
          op: 'saveChunk',
          data: toBase64(j.data.subarray(i, i + 262144)),
        });
        if (!chunkRes?.ok)
          throw Error(chunkRes?.error || 'Ошибка записи файла');
      }
      const endRes = await callNativeStore({ op: 'saveEnd' });
      if (!endRes?.ok)
        throw Error(endRes?.error || 'Не удалось завершить сохранение');
      j.saved = true;
      j.data = null;
      j.state = 'Установлено · добавлено в библиотеку';
      addToLibrary(j.p.id);
      applyInstalled(endRes.installed, endRes.launchable);
      if (host.installed[j.p.id]) await confirmInstalled(j.p);
      toast(j.p.name + ' установлено и добавлено в библиотеку');
    } catch (e) {
      await callNativeStore({ op: 'saveAbort' }).catch(() => {});
      throw e;
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([j.data]));
    a.download = j.p.file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    j.state = 'Загрузка запрошена · откройте файл после сохранения';
    toast(j.state);
    redraw();
  }
}
async function pump() {
  // Android grants the installer access to one APK at a time.
  if (busy || jobs.some((x) => x.waiting)) return;
  const j = jobs.find((j) => !j.paused && !j.done);
  if (!j) return;
  busy = true;
  try {
    if(j.p.standalone && portable[j.p.id]===j.p.version) {
      j.bundled=true;
      j.done=true;
      j.count=j.p.size;
      j.state='Установка из комплекта';
      await save(j);
      return;
    }
    j.controller = new AbortController();
    j.state = 'Загрузка';
    renderQueue();
    redraw();
    const r =
      (await deltaResponse(j)) ||
      (await fetch(downloadUrlOf(j.p), {
        headers: j.count ? { Range: 'bytes=' + j.count + '-' } : {},
        signal: j.controller.signal,
        credentials: 'omit',
      }));
    if (r.status === 416) {
      j.parts = [];
      j.count = 0;
      throw Error('Повторите установку');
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
      const progress =
        document.querySelectorAll('#queue progress')[jobs.indexOf(j)];
      if (progress) progress.value = j.count;
      updateIconProgress(j.p, jobPercent(j));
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
      j.state = 'Проверено · установка…';
      j.data = new Uint8Array(data);
      if (j.p.blocks)
        await LumaCloud.storage('put', 'pkg/' + j.p.platform + '/' + j.p.id, {
          blocks: j.p.blocks,
          data: j.data,
        }).catch(() => {});
      j.parts = [];
      updateIconProgress(j.p, 95);
      await save(j);
    }
  } catch (e) {
    if (!j.paused) {
      if (j.done) {
        j.state = e.message || 'Файл проверен. Повторите установку';
        return;
      }
      j.state = e.message;
      j.paused = true;
    }
  } finally {
    busy = false;
    renderQueue();
    redraw();
    void pump();
  }
}
window.installedChanged = (values, launchable) => {
  applyInstalled(values, launchable);
  if (!window.Luma) return;
  syncDynamicAndroidVersions();
  const index = jobs.findIndex((j) => j.waiting);
  if (index >= 0) {
    const j = jobs[index];
    if (
      host.installed[j.p.id] &&
      cmpVersion(host.installed[j.p.id], j.p.version) >= 0
    ) {
      jobs.splice(index, 1);
      void confirmInstalled(j.p);
      toast(j.p.name + ' · установлено');
      void pump();
    } else
      j.state =
        'Установка не подтверждена. Повторите или уберите пакет из очереди.';
  }
  renderQueue();
  redraw();
};
window.boot = async (config) => {
  host = config;
  host.installed = host.installed || {};
  if (host.sso) applyIncomingSso(host.sso);
  if (host.pairCode && /^[0-9a-f]{10}$/i.test(host.pairCode))
    pendingPairingCode = host.pairCode.toLowerCase();
  syncInstalledToLibrary(host.installed);
  if (host.platform.includes('tv')) document.body.classList.add('tv');
  if (host.kind === 'store') {
    document.body.classList.add('shop');
    document.title = 'Luma Store';
    $('#brand').innerHTML = icon('store') + 'Luma Store';
    current = 'store';
    menu();
    catalog();
    let auth;
    if (embedded) {
      auth = fetch('/api/kernel/luma-id/session', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.signedIn) {
            local.embeddedSignedIn = '1';
            if (d.server && validUrl(d.server)) local.server = d.server;
            if (d.profile) local.ssoProfile = JSON.stringify(d.profile);
          } else {
            local.removeItem('embeddedSignedIn');
            local.removeItem('ssoProfile');
            me = null;
          }
          return refresh(true);
        })
        .catch(() => {})
        .finally(() => menu());
    } else {
      auth = refresh(true).then(() => menu());
    }
    await Promise.all([update(), auth]);
    if (embedded && location.hash === '#cloud' && current !== 'cloud') {
      await action('cloud').catch((e) => toast(e.message));
    }
  } else if (host.kind === 'id') {
    document.body.classList.add('idapp');
    document.title = 'Luma ID';
    $('#brand').innerHTML = icon('shield') + 'Luma ID';
    current = 'account';
    menu();
    await refresh(true);
    menu();
    account();
    if (pendingPairingCode && me) showPairConfirm(pendingPairingCode);
  } else {
    $('#brand').innerHTML = icon('sparkle') + 'Luma ID';
    await action('account');
  }
  if (host.platform === 'tv') document.querySelector('button')?.focus();
};
if (embedded) {
  window.addEventListener('message', async (e) => {
    if (e.origin !== location.origin || e.data?.type !== 'luma-sso-sync') return;
    try {
      const r = await fetch('/api/kernel/luma-id/session', { cache: 'no-store' });
      const d = r.ok ? await r.json() : null;
      if (d?.signedIn) {
        local.embeddedSignedIn = '1';
        if (d.server && validUrl(d.server)) local.server = d.server;
        if (d.profile) local.ssoProfile = JSON.stringify(d.profile);
        await refresh(true);
      } else {
        local.removeItem('embeddedSignedIn');
        local.removeItem('ssoProfile');
        local.removeItem('token');
        me = null;
      }
      menu();
      if (current === 'account') account();
      else if (current === 'totp') totpView();
      else if (current === 'devices') devicesView();
      else if (current === 'share') void share();
    } catch {}
  });
  window.boot({ kind: 'store', platform: 'windows' });
} else if (location.hostname !== 'client.luma.invalid')
  window.boot({ kind: 'web', platform: 'web' });

// A previous verified download supplies reusable blocks. The regular pump still
// verifies the complete SHA-256 and the shell checks the publisher signature.
async function deltaResponse(j) {
  if (!j.p.blocks || j.count) return null;
  try {
    const old = await LumaCloud.storage(
      'get',
      'pkg/' + j.p.platform + '/' + j.p.id,
    );
    if (!old) return null;
    const reuse = new Map(old.blocks.map((hash, i) => [hash, i]));
    if (!j.p.blocks.some((h) => reuse.has(h))) return null;
    const blocks = [];
    let run = null,
      start = 0;
    for (const [i, hash] of j.p.blocks.entries()) {
      if (j.paused) return null;
      const left = i * 65536,
        right = Math.min(left + 65536, j.p.size);
      let part;
      if (reuse.has(hash)) {
        const offset = reuse.get(hash) * 65536;
        part = old.data.slice(offset, offset + right - left);
      } else {
        // Request adjacent changed blocks together. The final file is always rechecked.
        if (!run || left >= start + run.length) {
          let end = i + 1;
          while (
            end < j.p.blocks.length &&
            end - i < 64 &&
            !reuse.has(j.p.blocks[end])
          )
            end++;
          const limit = Math.min(j.p.size, end * 65536);
          const r = await fetch(downloadUrlOf(j.p), {
            headers: { Range: 'bytes=' + left + '-' + (limit - 1) },
            credentials: 'omit',
            signal: j.controller.signal,
          });
          if (r.status === 200) return r;
          if (r.status !== 206) return null;
          run = new Uint8Array(await r.arrayBuffer());
          if (run.length !== limit - left) return null;
          start = left;
        }
        part = run.subarray(left - start, right - start);
      }
      if (
        part.byteLength !== right - left ||
        (await LumaCloud.digest(part)) !== hash
      )
        return null;
      blocks.push(part);
      updateIconProgress(j.p, Math.floor((right / j.p.size) * 90));
    }
    return new Response(new Blob(blocks));
  } catch (e) {
    if (j.paused) throw e;
    return null;
  }
}

async function storeBatch(id) {
  const [op, key] = id.split('/');
  const box = $('#targets');
  if (op === 'restore') {
    if (me) {
      const { value } = await api('sync', { kind: 'library' });
      if (Array.isArray(value))
        local.library = JSON.stringify([...new Set([...value, ...library()])]);
    }
    await inventory();
    syncDynamicAndroidVersions();
    const items = packages.filter(
      (p) =>
        !p.rollback &&
        p.channel === channel() &&
        p.platform === host.platform &&
        library().includes(p.id) &&
        !host.installed[p.id] &&
        !['osbase', 'ospro', 'store'].includes(p.id),
    );
    if (!items.length) {
      redraw();
      return toast('В библиотеке нет отсутствующих совместимых приложений');
    }
    if (
      !confirm(
        'Восстановить приложения?\n' +
          items.map((p) => p.name + ' ' + p.version).join('\n'),
      )
    )
      return;
    for (const p of items) {
      if (embedded && p.id === 'browser') {
        try {
          await manage('install', p);
        } catch (e) {
          toast(e.message);
        }
      } else if (
        !jobs.some((j) => j.p.hash === p.hash && (!j.done || j.waiting))
      )
        jobs.push({ p, count: 0, parts: [], state: 'Ожидает' });
    }
    redraw();
    renderQueue();
    return pump();
  }
  if (!me) return action('account');
  if (op === 'cancel') {
    await api('cancel', { id: key });
    return storeBatch('requests');
  }
  if (op === 'requests') {
    const q = (await api('queue')).items;
    box.innerHTML = card(
      'Ожидают подтверждения',
      ...q.map((i) =>
        row(
          esc(i.name) + ' · ' + esc(i.url.slice(8)),
          button('batch:cancel/' + i.id, 'Отменить'),
        ),
      ),
      q.length ? '' : 'Очередь пуста',
    );
    return;
  }
  const p = packages[Number(key)];
  if (op === 'device') {
    await refresh();
    const devices = me.devices.filter(
      (d) =>
        active(d) &&
        d.id !== me.device &&
        packages.some(
          (x) =>
            x.id === p.id &&
            x.platform === d.name.split(' · ')[0] &&
            !x.rollback,
        ),
    );
    box.innerHTML = card(
      'Где установить ' + esc(p.name) + '?',
      ...devices.map(
        (d) =>
          '<label><input type="checkbox" data-target value="' +
          esc(d.id) +
          '"> ' +
          esc(d.name) +
          ' · ' +
          esc(d.id.slice(-4)) +
          '</label>',
      ),
      devices.length
        ? button('batch:send/' + key, 'Добавить в очередь', true)
        : 'Нет других совместимых устройств',
    );
  }
  if (op === 'send') {
    const targets = [...box.querySelectorAll('[data-target]:checked')].map(
      (e) => e.value,
    );
    if (!targets.length) throw Error('Выберите устройство');
    await api('install', { targets, product: p.id });
    box.textContent =
      'В очереди · ' +
      targets.length +
      '. Откройте «Запросы» на получателе для подтверждения.';
  }
}

let refreshingProfile = false;
async function refreshProfilePhoto() {
  if (refreshingProfile || document.hidden || !me || !navigator.onLine) return;
  refreshingProfile = true;
  const previous = me.avatar_image;
  try {
    await refresh(true);
    if (me && me.avatar_image !== previous) {
      menu();
      if (current === 'account' && pendingAvatarImage === undefined) {
        const avatar = $('#avatarPreview');
        if (avatar) avatar.innerHTML = renderAvatar(me, 'avatarHero');
        const profilePhoto = $('.profileHero .avatarHero');
        if (profilePhoto)
          profilePhoto.outerHTML = renderAvatar(me, 'avatarHero');
      }
    }
  } finally {
    refreshingProfile = false;
  }
}
window.addEventListener('focus', refreshProfilePhoto);
document.addEventListener('visibilitychange', refreshProfilePhoto);
setInterval(refreshProfilePhoto, 60000);
