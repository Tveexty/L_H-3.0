import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Camera,
  ClipboardCopy,
  Download,
  Home,
  Lock,
  MessageSquare,
  Mic,
  MonitorSmartphone,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  QrCode,
  RotateCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Upload,
  Usb,
  Wifi,
} from 'lucide-react';

interface PhoneContact {
  id: string;
  name: string;
  phone: string;
  avatar: string;
}

interface PhoneCallRecord {
  id: string;
  contact: string;
  phone: string;
  direction: string;
  status: string;
  duration: string;
  time: string;
  sim: number;
}

interface PhoneSMSMessage {
  id: string;
  sender: string;
  phone: string;
  text: string;
  direction: string;
  sim: number;
  time: string;
  otp_code?: string;
}

interface UnlockChallenge {
  id: string;
  pc_name: string;
  method: string;
  status: 'pending' | 'approved' | 'denied' | 'expired';
  created_at_ms: number;
  expires_at_ms: number;
  resolved_by?: string;
}

interface Connect20State {
  paired: boolean;
  device_name: string;
  device_ip: string;
  connection_mode: string;
  battery_percent: number;
  network_label: string;
  mirror_fps: number;
  mirror_codec: string;
  phone_screen_off: boolean;
  live_mirror_active?: boolean;
  last_phone_frame_ms?: number;
  require_phone_unlock?: boolean;
  lockdown_active?: boolean;
  lockdown_reason?: string;
  active_unlock_challenge?: UnlockChallenge | null;
  apk_version?: string;
  apk_github_url?: string;
  active_call?: PhoneCallRecord | null;
  contacts: PhoneContact[];
  call_history: PhoneCallRecord[];
  messages: PhoneSMSMessage[];
}

export interface LumaConnect20WindowProps {
  isDark: boolean;
  onStatusSync?: (st: { paired: boolean; deviceName: string; battery: number; incomingCall: { contact: string; phone: string } | null }) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaConnect20Window: React.FC<LumaConnect20WindowProps> = ({
  isDark,
  onStatusSync,
  onPushToast,
}) => {
  const [st, setSt] = useState<Connect20State | null>(null);
  const [tab, setTab] = useState<'mirror' | 'security' | 'calls' | 'sms' | 'files'>('mirror');
  const [dialInput, setDialInput] = useState('');
  const [smsPhone, setSmsPhone] = useState('+7 916 555-82-19');
  const [smsText, setSmsText] = useState('');
  const [smsSim, setSmsSim] = useState<1 | 2>(1);
  const [phoneScreenOff, setPhoneScreenOff] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [kbdLang, setKbdLang] = useState<'RU' | 'EN'>('RU');
  const [pairCode, setPairCode] = useState('');
  const [pairUrl, setPairUrl] = useState('');
  const [lanIp, setLanIp] = useState('');

  const sync = async () => {
    try {
      const r = await fetch('/api/kernel/connect2/status');
      if (r.ok) {
        const d = await r.json();
        if (d?.connect) {
          setSt(d.connect);
          onStatusSync?.({
            paired: Boolean(d.connect.paired),
            deviceName: d.connect.device_name || 'Смартфон',
            battery: d.connect.battery_percent || 84,
            incomingCall:
              d.connect.active_call && d.connect.active_call.status === 'ringing'
                ? { contact: d.connect.active_call.contact, phone: d.connect.active_call.phone }
                : null,
          });
        }
      }
      const r2 = await fetch('/api/kernel/oxygen-connect/status');
      if (r2.ok) {
        const d2 = await r2.json();
        if (d2?.pin) setPairCode(String(d2.pin));
        if (d2?.pair_url) setPairUrl(String(d2.pair_url));
        if (d2?.lan_ip) setLanIp(String(d2.lan_ip));
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void sync();
    const id = window.setInterval(() => void sync(), 2500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pairDevice = async (mode: 'wifi_mdns' | 'usb_direct', disconnect = false) => {
    const r = await fetch('/api/kernel/connect2/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_name: mode === 'usb_direct' ? 'Смартфон (USB 120 FPS)' : 'Смартфон (Luma Connect LAN)',
        connection_mode: mode,
        battery_percent: 88,
        network_label: mode === 'usb_direct' ? 'USB Direct · 0.8 мс' : 'Wi-Fi 6 · mDNS',
        disconnect,
      }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      onPushToast(
        'Luma Connect 2.0',
        disconnect ? 'Смартфон отключён' : `Подключено (${mode === 'usb_direct' ? 'USB-кабель' : 'LAN / QR'})`,
        disconnect ? 'info' : 'success'
      );
    }
  };

  const toggleRequirePhoneUnlock = async () => {
    const next = !st?.require_phone_unlock;
    const r = await fetch('/api/kernel/connect2/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ require_phone_unlock: next }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      onPushToast(
        'Защита разблокировки со смартфона',
        next
          ? 'Включено: ПК не разблокируется без нажатия «Да» в окне «Это вы?» на телефоне'
          : 'Отключено: стандартная разблокировка ПК',
        next ? 'success' : 'info'
      );
    }
  };

  const sendTestUnlockChallenge = async () => {
    const r = await fetch('/api/kernel/connect2/unlock-challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'manual' }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      onPushToast(
        'Запрос «Это вы?» отправлен',
        'На смартфоне (Luma Connect APK или веб-компаньоне) появилось всплывающее окно «Да / Нет»',
        'info'
      );
    }
  };

  const clearLockdown = async () => {
    const r = await fetch('/api/kernel/connect2/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lockdown_active: false }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      onPushToast('Luma Ecosystem Shield', 'Блокировка снята', 'success');
    }
  };

  const sendPhoneInput = (kind: string, x?: number, y?: number) => {
    void fetch('/api/kernel/connect2/phone-input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, x, y }),
    }).catch(() => {});
  };

  const callAction = async (action: string, phone = '', contact = '') => {
    const r = await fetch('/api/kernel/connect2/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, phone, contact, sim: smsSim }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
    }
  };

  const sendSMS = async () => {
    if (!smsPhone.trim() || !smsText.trim()) return;
    const r = await fetch('/api/kernel/connect2/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send', phone: smsPhone.trim(), text: smsText.trim(), sim: smsSim }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      setSmsText('');
      onPushToast('SMS отправлено', `SIM ${smsSim} → ${smsPhone}`, 'success');
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  const chStatus = st?.active_unlock_challenge?.status;

  return (
    <div className="h-full flex flex-col p-4 gap-4 text-xs overflow-y-auto">
      {/* Header Bar: Device Status + APK Download + Pairing Controls */}
      <div className={`p-4 rounded-[22px] border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-lg">
            <MonitorSmartphone className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm font-extrabold flex items-center gap-2 flex-wrap">
              <span>{st?.device_name || 'Luma Connect 2.0 · Суперустройство'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  st?.paired
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : isDark
                    ? 'bg-white/10 opacity-75'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {st?.paired ? 'Подключено' : 'Ожидание подключения APK'}
              </span>
              {st?.live_mirror_active && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-400">
                  LIVE ЭКРАН
                </span>
              )}
            </div>
            <div className="text-[11px] opacity-75 mt-0.5 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" /> {st?.battery_percent || 84}%
              </span>
              {lanIp && <span className="font-mono">IP: {lanIp}:49218</span>}
              {pairCode && <span className="font-mono text-sky-400 font-bold">PIN: {pairCode}</span>}
              <span className="font-mono opacity-75">APK v{st?.apk_version || '2.0.0'} (GitHub OTA)</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/kernel/connect2/apk"
            download="LumaConnect_2.0.apk"
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:brightness-110 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer shadow"
          >
            <Download className="w-3.5 h-3.5" /> Скачать APK 2.0
          </a>
          <button
            type="button"
            onClick={() => void pairDevice('wifi_mdns')}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Wifi className="w-3.5 h-3.5" /> LAN / QR
          </button>
          <button
            type="button"
            onClick={() => void pairDevice('usb_direct')}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Usb className="w-3.5 h-3.5" /> USB Direct
          </button>
          {st?.paired && (
            <button
              type="button"
              onClick={() => void pairDevice('wifi_mdns', true)}
              className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-400 font-bold cursor-pointer"
            >
              Отключить
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['mirror', 'Экран смартфона & APK', <Smartphone className="w-3.5 h-3.5" />],
            ['security', 'Защита входа («Это вы?»)', <ShieldCheck className="w-3.5 h-3.5" />],
            ['calls', 'Звонки и контакты', <Phone className="w-3.5 h-3.5" />],
            ['sms', 'Сообщения (SMS + 2FA)', <MessageSquare className="w-3.5 h-3.5" />],
            ['files', 'Обмен файлами и буфер', <Upload className="w-3.5 h-3.5" />],
          ] as const
        ).map(([id, lbl, ic]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              tab === id
                ? 'bg-blue-600 text-white shadow-sm'
                : isDark
                ? 'bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200'
                : 'bg-slate-200/80 hover:bg-slate-300/80 text-slate-800'
            }`}
          >
            {ic} {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: Live Phone Screen Mirror + QR Pairing + APK */}
      {tab === 'mirror' && (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_290px] gap-4">
          <div className={`p-4 rounded-2xl border flex items-center justify-center gap-3 ${cardCls}`}>
            {/* Floating Luma Liquid Glass Phone Frame */}
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
                const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
                sendPhoneInput('tap', rx, ry);
              }}
              className={`rounded-[30px] border-[3px] border-white/25 bg-black shadow-2xl overflow-hidden flex flex-col transition-all cursor-pointer ${
                landscape ? 'w-[440px] h-[240px]' : 'w-[250px] h-[460px]'
              }`}
            >
              {phoneScreenOff ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-4 text-white/80">
                  <Smartphone className="w-8 h-8 text-sky-400" />
                  <div className="font-bold">Экран смартфона выключен</div>
                  <div className="text-[10.5px]">Экономия батареи во время работы с ПК</div>
                </div>
              ) : st?.live_mirror_active ? (
                <img
                  src="/api/kernel/connect2/phone-stream.mjpeg"
                  alt="Живой экран смартфона"
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <div
                  className="flex-1 relative bg-cover bg-center p-3 flex flex-col justify-between"
                  style={{ backgroundImage: 'url("/luma-horizon-blue.jpg")' }}
                >
                  <div className="flex items-center justify-between text-[10px] text-white/85 font-mono">
                    <span>Luma Connect</span>
                    <span>{st?.network_label || 'Wi-Fi'} · {st?.battery_percent || 84}%</span>
                  </div>
                  <div className="my-auto text-center space-y-2 bg-black/45 backdrop-blur-md rounded-2xl p-3 border border-white/15">
                    <Smartphone className="w-7 h-7 text-sky-300 mx-auto" />
                    <div className="text-xs font-extrabold text-white">Ожидание трансляции APK</div>
                    <div className="text-[10px] text-white/75 leading-relaxed">
                      Откройте <b>Luma Connect 2.0</b> на Android, введите IP <b className="font-mono">{lanIp || 'ПК'}</b> и PIN <b className="font-mono">{pairCode || '------'}</b>, затем нажмите «Транслировать экран на ПК».
                    </div>
                  </div>
                  <div className="text-center text-[10px] text-white/75">
                    Мышь · Тач · Клавиатура ({kbdLang})
                  </div>
                </div>
              )}
            </div>

            {/* Side Hardware Toolbar: Back / Home / Menu / Screenshot / Rotate */}
            <div className="flex flex-col gap-2">
              {[
                ['Назад', <ArrowLeft className="w-4 h-4" />, () => { sendPhoneInput('back'); onPushToast('Смартфон', 'Команда «Назад» отправлена', 'info'); }],
                ['Домой', <Home className="w-4 h-4" />, () => { sendPhoneInput('home'); onPushToast('Смартфон', 'Команда «Домой» отправлена', 'info'); }],
                ['Меню', <Square className="w-4 h-4" />, () => { sendPhoneInput('recents'); onPushToast('Смартфон', 'Недавние приложения', 'info'); }],
                ['Скриншот', <Camera className="w-4 h-4" />, () => { sendPhoneInput('screenshot'); onPushToast('Смартфон', 'Запрос скриншота отправлен', 'success'); }],
                ['Поворот', <RotateCw className="w-4 h-4" />, () => setLandscape((v) => !v)],
              ].map(([title, ic, fn]) => (
                <button
                  key={title as string}
                  type="button"
                  title={title as string}
                  onClick={fn as () => void}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer transition ${
                    isDark
                      ? 'bg-white/10 hover:bg-blue-600 text-white'
                      : 'bg-slate-200 hover:bg-blue-600 text-slate-800 hover:text-white'
                  }`}
                >
                  {ic as React.ReactNode}
                </button>
              ))}
            </div>
          </div>

          <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
            <div className="font-bold flex items-center gap-2">
              <QrCode className="w-4 h-4 text-sky-400" /> Сопряжение Android APK (v2.0)
            </div>

            {/* Scannable Offline QR Code */}
            <div className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-white text-slate-900">
              <img
                src="/api/kernel/oxygen-connect/qr.svg"
                alt="QR сопряжения Luma Connect 2.0"
                className="w-36 h-36 object-contain"
              />
              <div className="text-[10.5px] font-mono font-bold text-slate-700 text-center">
                {lanIp ? `${lanIp}:49218` : 'LAN :49218'} · PIN: {pairCode || '------'}
              </div>
            </div>

            <div className="text-[11px] opacity-75 leading-relaxed">
              Приложение <b>LumaConnect_2.0.apk</b> поддерживает просмотр экрана ПК, живую трансляцию экрана смартфона (MediaProjection), подтверждение входа «Это вы?» и автообновление через GitHub (`Tveexty/L_H-3.0`).
            </div>

            <label className="flex items-center justify-between cursor-pointer pt-1">
              <span>Скрыть экран в окне</span>
              <input
                type="checkbox"
                checked={phoneScreenOff}
                onChange={(e) => setPhoneScreenOff(e.target.checked)}
                className="accent-blue-500"
              />
            </label>
            <div className="flex items-center justify-between">
              <span>Раскладка ввода</span>
              <button
                type="button"
                onClick={() => setKbdLang((l) => (l === 'RU' ? 'EN' : 'RU'))}
                className="px-2.5 py-1 rounded-lg bg-blue-500/20 text-sky-400 font-mono font-bold cursor-pointer"
              >
                {kbdLang}
              </button>
            </div>
            {pairUrl && (
              <div className={`p-2 rounded-xl text-[10px] font-mono break-all ${isDark ? 'bg-black/30' : 'bg-slate-100'}`}>
                {pairUrl}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Phone Unlock Guard ("Это вы? Да / Нет") */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`p-5 rounded-2xl border space-y-4 ${cardCls}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-extrabold">Разблокировка только через смартфон</div>
                  <div className="text-[11px] opacity-70">Всплывающее окно «Это вы? Да / Нет»</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleRequirePhoneUnlock()}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition ${
                  st?.require_phone_unlock
                    ? 'bg-emerald-500 text-white shadow'
                    : isDark
                    ? 'bg-white/10 text-zinc-300'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {st?.require_phone_unlock ? 'ВКЛ' : 'ВЫКЛ'}
              </button>
            </div>

            <div className="text-[11.5px] opacity-80 leading-relaxed space-y-1.5">
              <p>• Когда опция включена, при попытке разблокировать ПК на экране смартфона мгновенно всплывает окно: <b>«Это вы? Да / Нет»</b>.</p>
              <p>• <b>«Да»</b> — компьютер мгновенно разблокируется.</p>
              <p>• <b>«Нет»</b> — немедленно активируется <b>полная блокировка доступа</b> (экран блокируется, вход запрещён до подтверждения владельцем).</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void sendTestUnlockChallenge()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" /> Отправить тестовый запрос «Это вы?»
              </button>
              {st?.lockdown_active && (
                <button
                  type="button"
                  onClick={() => void clearLockdown()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldAlert className="w-4 h-4" /> Снять экстренную блокировку
                </button>
              )}
            </div>
          </div>

          <div className={`p-5 rounded-2xl border space-y-3 ${cardCls}`}>
            <div className="font-bold text-sm">Статус последнего запроса</div>
            {st?.lockdown_active ? (
              <div className="p-3.5 rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-300 space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> АКТИВНА ПОЛНАЯ БЛОКИРОВКА
                </div>
                <div className="text-[11px]">{st.lockdown_reason || 'Отклонено со смартфона'}</div>
              </div>
            ) : chStatus ? (
              <div
                className={`p-3.5 rounded-2xl border space-y-1 ${
                  chStatus === 'approved'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-400'
                    : chStatus === 'pending'
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-400'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-400'
                }`}
              >
                <div className="font-extrabold">
                  {chStatus === 'pending'
                    ? 'Ожидание ответа на смартфоне («Это вы?»)...'
                    : chStatus === 'approved'
                    ? 'Подтверждено владельцем («Да»)'
                    : chStatus === 'denied'
                    ? 'Отклонено владельцем («Нет»)'
                    : 'Время запроса истекло'}
                </div>
                <div className="text-[11px] opacity-80">
                  ПК: {st?.active_unlock_challenge?.pc_name} · ID: {st?.active_unlock_challenge?.id}
                </div>
              </div>
            ) : (
              <div className="text-[11.5px] opacity-65">
                Запросов разблокировки пока не отправлялось. Включите защиту выше или нажмите «Отправить тестовый запрос».
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Calls & Dialer */}
      {tab === 'calls' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
            <div className="font-bold flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-emerald-400" /> Телефон и вызовы с ПК
              </span>
              <button
                type="button"
                onClick={() => void callAction('simulate_incoming', '+7 916 555-82-19', 'Мария')}
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-400 text-[10.5px] font-bold cursor-pointer"
              >
                Тест входящего
              </button>
            </div>

            {st?.active_call && (
              <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm flex items-center gap-1.5">
                    <PhoneIncoming className="w-4 h-4 text-emerald-400 animate-pulse" />
                    {st.active_call.contact}
                  </div>
                  <div className="text-[11px] opacity-75">
                    {st.active_call.phone} · {st.active_call.status === 'ringing' ? 'Входящий вызов...' : 'Разговор (гарнитура ПК)'}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {st.active_call.status === 'ringing' && (
                    <button
                      type="button"
                      onClick={() => void callAction('accept')}
                      className="px-3 py-1.5 rounded-full bg-emerald-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5" /> Принять
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void callAction(st.active_call?.status === 'ringing' ? 'reject' : 'hangup')}
                    className="px-3 py-1.5 rounded-full bg-rose-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <PhoneOff className="w-3.5 h-3.5" /> Завершить
                  </button>
                </div>
              </div>
            )}

            <input
              value={dialInput}
              onChange={(e) => setDialInput(e.target.value)}
              placeholder="+7 (___) ___-__-__"
              className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono outline-none ${
                isDark ? 'bg-black/35 border-white/12' : 'bg-slate-100 border-slate-300'
              }`}
            />
            <div className="grid grid-cols-3 gap-1.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDialInput((p) => p + d)}
                  className={`py-2.5 rounded-xl font-mono text-sm font-bold cursor-pointer ${
                    isDark ? 'bg-white/[0.06] hover:bg-white/[0.14]' : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!dialInput.trim()}
              onClick={() => void callAction('dial', dialInput.trim())}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Phone className="w-4 h-4" /> Позвонить через смартфон
            </button>
          </div>

          <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
            <div className="font-bold">Контакты и журнал вызовов</div>
            <div className="space-y-1.5">
              {(st?.contacts || []).map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl flex items-center justify-between ${
                    isDark ? 'bg-white/[0.04]' : 'bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-full bg-blue-500/20 text-sky-400 font-bold flex items-center justify-center">
                      {c.avatar}
                    </span>
                    <div>
                      <div className="font-bold">{c.name}</div>
                      <div className="text-[10.5px] opacity-65 font-mono">{c.phone}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void callAction('dial', c.phone, c.name)}
                    className="p-2 rounded-full bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-white cursor-pointer transition"
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SMS + 2FA OTP */}
      {tab === 'sms' && (
        <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold">SMS-сообщения и автоматические коды 2FA</div>
            <div className="flex items-center gap-1.5">
              {([1, 2] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSmsSim(s)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    smsSim === s ? 'bg-blue-600 text-white' : 'opacity-70'
                  }`}
                >
                  SIM {s}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              value={smsPhone}
              onChange={(e) => setSmsPhone(e.target.value)}
              placeholder="Номер получателя"
              className={`w-44 px-3 py-2 rounded-xl border outline-none font-mono ${
                isDark ? 'bg-black/35 border-white/12' : 'bg-slate-100 border-slate-300'
              }`}
            />
            <input
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void sendSMS()}
              placeholder="Написать SMS прямо с клавиатуры ПК..."
              className={`flex-1 px-3 py-2 rounded-xl border outline-none ${
                isDark ? 'bg-black/35 border-white/12' : 'bg-slate-100 border-slate-300'
              }`}
            />
            <button
              type="button"
              onClick={() => void sendSMS()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> Отправить
            </button>
          </div>

          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {(st?.messages || []).map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-2xl border flex items-start justify-between gap-3 ${
                  isDark ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold flex items-center gap-2">
                    <span>{m.sender}</span>
                    <span className="text-[10px] opacity-55 font-mono">SIM {m.sim} · {m.time}</span>
                  </div>
                  <div className="opacity-85 leading-relaxed">{m.text}</div>
                </div>
                {m.otp_code && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(m.otp_code || '').catch(() => {});
                      onPushToast('2FA код скопирован', `Код ${m.otp_code} в буфере обмена`, 'success');
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 text-sky-400 font-mono font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" /> {m.otp_code}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Files & Clipboard */}
      {tab === 'files' && (
        <div className={`p-5 rounded-2xl border space-y-3 ${cardCls}`}>
          <div className="font-bold text-sm">Двусторонний обмен файлами и общий буфер обмена</div>
          <p className="opacity-75 leading-relaxed">
            Установите <b>LumaConnect_2.0.apk</b> на Android или отсканируйте QR-код на вкладке «Экран смартфона» — фото и файлы со смартфона автоматически падают на рабочий стол и Полку Luma, а буфер обмена синхронизируется мгновенно.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/kernel/connect2/apk"
              download="LumaConnect_2.0.apk"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Скачать LumaConnect_2.0.apk
            </a>
            <button
              type="button"
              onClick={() => {
                if (pairUrl) navigator.clipboard?.writeText(pairUrl).catch(() => {});
                onPushToast('Luma Connect 2.0', 'Ссылка сопряжения скопирована', 'info');
              }}
              className={`px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                isDark ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-200 hover:bg-slate-300'
              }`}
            >
              <ClipboardCopy className="w-4 h-4" /> Скопировать LAN-адрес
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
