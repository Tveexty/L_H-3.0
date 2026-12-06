import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Home,
  Lock,
  MessageSquare,
  MonitorSmartphone,
  Phone,
  PhoneCall,
  PhoneOff,
  QrCode,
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

interface ConnectState {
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
  onStatusSync?: (st: {
    paired: boolean;
    deviceName: string;
    battery: number;
    incomingCall: { contact: string; phone: string } | null;
  }) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

/**
 * Luma Connect (Redesigned 2.0.2): clean, super-simple 3-tab layout without "2.0" suffix.
 * Tabs: 1) Подключение (QR + APK + 1-click USB/Wi-Fi + Защита входа «Это вы?»),
 *       2) Экран и Связь (зеркало экрана + звонки/SMS),
 *       3) Файлы и Буфер (обмен файлами и текстом).
 */
export const LumaConnect20Window: React.FC<LumaConnect20WindowProps> = ({
  isDark,
  onStatusSync,
  onPushToast,
}) => {
  const [st, setSt] = useState<ConnectState | null>(null);
  const [tab, setTab] = useState<'connect' | 'screen' | 'files'>('connect');
  const [commSub, setCommSub] = useState<'mirror' | 'calls' | 'sms'>('mirror');
  const [dialInput, setDialInput] = useState('');
  const [smsPhone, setSmsPhone] = useState('+7 916 555-82-19');
  const [smsText, setSmsText] = useState('');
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
        device_name: mode === 'usb_direct' ? 'Смартфон (USB)' : 'Смартфон (Wi-Fi)',
        connection_mode: mode,
        battery_percent: 88,
        network_label: mode === 'usb_direct' ? 'USB Direct' : 'Wi-Fi LAN',
        disconnect,
      }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      onPushToast(
        'Luma Connect',
        disconnect ? 'Смартфон отключён' : `Подключено (${mode === 'usb_direct' ? 'USB-кабель' : 'Wi-Fi / QR'})`,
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
        'Luma Connect',
        next ? 'Защита «Это вы?» включена' : 'Защита входа со смартфона отключена',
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
      onPushToast('Luma Connect', 'Отправлен запрос «Это вы?» на телефон', 'info');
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
      onPushToast('Luma Connect', 'Блокировка снята', 'success');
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
      body: JSON.stringify({ action, phone, contact, sim: 1 }),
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
      body: JSON.stringify({ phone: smsPhone, text: smsText, sim: 1 }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.connect) setSt(d.connect);
      setSmsText('');
      onPushToast('Luma Connect', 'SMS отправлено', 'success');
    }
  };

  const bg = isDark ? 'bg-[#0b0e14] text-zinc-100' : 'bg-[#f6f7fb] text-zinc-900';
  const card = isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white border-zinc-200';
  const companionUrl = pairUrl || (lanIp ? `http://${lanIp}:17171/companion` : `${window.location.origin}/companion`);
  const qrImgSrc = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(companionUrl)}`;

  return (
    <div className={`h-full w-full flex flex-col overflow-hidden ${bg}`}>
      {/* Simple Clean Header */}
      <div className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${isDark ? 'border-white/10 bg-black/25' : 'border-zinc-200 bg-white'}`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-black tracking-tight flex items-center gap-2">
              Luma Connect
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${st?.paired ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-500/20 text-zinc-400'}`}>
                {st?.paired ? `Подключён · ${st.device_name}` : 'Не подключён'}
              </span>
            </div>
            <div className="text-[11px] opacity-60">
              {st?.paired
                ? `${st.network_label} · Батарея ${st.battery_percent}%`
                : 'Наведите камеру телефона на QR-код или подключите по USB'}
            </div>
          </div>
        </div>

        {/* 3 Simple Tabs */}
        <div className={`flex p-1 rounded-xl border ${isDark ? 'bg-white/[0.04] border-white/10' : 'bg-zinc-100 border-zinc-200'}`}>
          {(
            [
              { id: 'connect', label: 'Подключение', icon: QrCode },
              { id: 'screen', label: 'Экран и Связь', icon: MonitorSmartphone },
              { id: 'files', label: 'Файлы и Буфер', icon: Upload },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  tab === t.id ? 'bg-sky-500 text-white shadow' : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-5">
        {tab === 'connect' && (
          <div className="max-w-3xl mx-auto space-y-4">
            {/* Step-by-step Quick Pairing Card */}
            <div className={`rounded-2xl border p-5 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6 items-center ${card}`}>
              <div className="flex flex-col items-center gap-2">
                <div className="p-2.5 rounded-2xl bg-white shadow-md">
                  <img src={qrImgSrc} alt="QR Luma Connect" className="w-40 h-40 rounded-lg" />
                </div>
                {pairCode && (
                  <div className="text-xs font-mono font-black tracking-[0.22em] px-3 py-1 rounded-lg bg-sky-500/15 text-sky-400">
                    PIN: {pairCode}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="text-base font-black">Подключите смартфон за 10 секунд</div>
                <ol className="text-xs space-y-1.5 opacity-80 list-decimal list-inside">
                  <li>Отсканируйте QR-код камерой телефона или установите приложение <b>Luma Connect APK</b>.</li>
                  <li>Убедитесь, что ПК и смартфон в одной Wi-Fi сети, либо подключите USB-кабель.</li>
                  <li>Нажмите кнопку подключения ниже — экран, уведомления и файлы заработают сразу.</li>
                </ol>

                <div className="flex flex-wrap gap-2 pt-1">
                  {!st?.paired ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void pairDevice('wifi_mdns')}
                        className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Wifi className="w-4 h-4" /> Подключить по Wi-Fi
                      </button>
                      <button
                        type="button"
                        onClick={() => void pairDevice('usb_direct')}
                        className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Usb className="w-4 h-4" /> Подключить по USB
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void pairDevice('wifi_mdns', true)}
                      className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-extrabold cursor-pointer"
                    >
                      Отключить смартфон
                    </button>
                  )}

                  <a
                    href="/LumaConnect_2.0.apk"
                    download="LumaConnect.apk"
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                      isDark ? 'border-white/15 bg-white/[0.06] hover:bg-white/10' : 'border-zinc-300 bg-zinc-100 hover:bg-zinc-200'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" /> Скачать APK
                  </a>
                </div>
              </div>
            </div>

            {/* Simplified Phone Unlock Guard ("Это вы?") */}
            <div className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4 ${card}`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${st?.require_phone_unlock ? 'bg-emerald-500/20 text-emerald-400' : 'bg-white/10 opacity-70'}`}>
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold flex items-center gap-2">
                    Подтверждение входа с телефона («Это вы?»)
                    {st?.lockdown_active && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500 text-white">Заблокировано</span>
                    )}
                  </div>
                  <div className="text-[11px] opacity-65">
                    ПК не разблокируется, пока вы не нажмёте «Да» на телефоне. При «Нет» доступ полностью блокируется.
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {st?.lockdown_active && (
                  <button
                    type="button"
                    onClick={() => void clearLockdown()}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer flex items-center gap-1"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" /> Снять блок
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void sendTestUnlockChallenge()}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer"
                >
                  Тест «Это вы?»
                </button>
                <button
                  type="button"
                  onClick={() => void toggleRequirePhoneUnlock()}
                  className={`px-4 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                    st?.require_phone_unlock ? 'bg-emerald-500 text-white' : 'bg-white/10 opacity-80 hover:opacity-100'
                  }`}
                >
                  {st?.require_phone_unlock ? 'Включено' : 'Включить'}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'screen' && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex items-center gap-2">
              {(
                [
                  ['mirror', 'Экран смартфона', MonitorSmartphone],
                  ['calls', 'Звонки', Phone],
                  ['sms', 'Сообщения SMS', MessageSquare],
                ] as const
              ).map(([sid, slbl, Icon]) => (
                <button
                  key={sid}
                  type="button"
                  onClick={() => setCommSub(sid)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    commSub === sid ? 'bg-sky-500 text-white' : `${card} border opacity-75 hover:opacity-100`
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {slbl}
                </button>
              ))}
            </div>

            {commSub === 'mirror' && (
              <div className={`rounded-2xl border p-5 flex flex-col items-center gap-4 ${card}`}>
                <div
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    sendPhoneInput('tap', (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
                  }}
                  className="w-64 h-[420px] rounded-[28px] border-4 border-zinc-700 bg-black relative overflow-hidden flex flex-col items-center justify-center cursor-pointer shadow-2xl"
                >
                  {st?.live_mirror_active ? (
                    <img
                      src={`/api/kernel/connect2/phone-frame?t=${st.last_phone_frame_ms || 0}`}
                      alt="Экран телефона"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="p-5 text-center space-y-2">
                      <Smartphone className="w-10 h-10 text-sky-400 mx-auto" />
                      <div className="text-xs font-bold text-white">
                        {st?.paired ? st.device_name : 'Ожидание экрана смартфона'}
                      </div>
                      <div className="text-[10.5px] text-zinc-400">
                        Откройте Luma Connect на телефоне и нажмите «Транслировать экран»
                      </div>
                      {st?.paired && (
                        <div className="inline-flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-500/15 px-2.5 py-1 rounded-full">
                          <BatteryCharging className="w-3 h-3" /> {st.battery_percent}%
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Simple Android Nav Bar */}
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => sendPhoneInput('back')} className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer" title="Назад">
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => sendPhoneInput('home')} className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer" title="Домой">
                    <Home className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => sendPhoneInput('recents')} className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer" title="Недавние">
                    <Square className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => sendPhoneInput('lock')} className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer" title="Блокировка">
                    <Lock className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {commSub === 'calls' && (
              <div className={`rounded-2xl border p-4 space-y-3 ${card}`}>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dialInput}
                    onChange={(e) => setDialInput(e.target.value)}
                    placeholder="+7 999 000-00-00"
                    className="flex-1 px-3 py-2 rounded-xl bg-black/25 border border-white/10 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void callAction('dial', dialInput, dialInput)}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" /> Позвонить
                  </button>
                </div>
                {st?.active_call && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-between">
                    <div className="text-xs font-bold">{st.active_call.contact} · {st.active_call.phone}</div>
                    <button
                      type="button"
                      onClick={() => void callAction('end')}
                      className="px-3 py-1 rounded-lg bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <PhoneOff className="w-3.5 h-3.5" /> Сбросить
                    </button>
                  </div>
                )}
                <div className="space-y-1.5">
                  {(st?.contacts || []).map((c) => (
                    <div key={c.id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold">{c.name}</div>
                        <div className="text-[11px] opacity-60">{c.phone}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void callAction('dial', c.phone, c.name)}
                        className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {commSub === 'sms' && (
              <div className={`rounded-2xl border p-4 space-y-3 ${card}`}>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={smsPhone}
                    onChange={(e) => setSmsPhone(e.target.value)}
                    placeholder="Номер телефона"
                    className="w-44 px-3 py-2 rounded-xl bg-black/25 border border-white/10 text-xs outline-none"
                  />
                  <input
                    type="text"
                    value={smsText}
                    onChange={(e) => setSmsText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void sendSMS()}
                    placeholder="Текст SMS..."
                    className="flex-1 px-3 py-2 rounded-xl bg-black/25 border border-white/10 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void sendSMS()}
                    className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Отправить
                  </button>
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {(st?.messages || []).map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                      <div className="flex justify-between text-[11px] opacity-65 mb-1">
                        <span className="font-bold">{m.sender} ({m.phone})</span>
                        <span>{m.time}</span>
                      </div>
                      <div className="text-xs">{m.text}</div>
                      {m.otp_code && (
                        <button
                          type="button"
                          onClick={() => {
                            void fetch('/api/kernel/clipboard', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ text: m.otp_code }),
                            });
                            onPushToast('Luma Connect', `Код ${m.otp_code} скопирован`, 'success');
                          }}
                          className="mt-2 px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-400 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ClipboardCopy className="w-3 h-3" /> Копировать код {m.otp_code}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'files' && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className={`rounded-2xl border p-6 text-center space-y-3 ${card}`}>
              <Upload className="w-10 h-10 text-sky-400 mx-auto" />
              <div className="text-sm font-black">Мгновенная передача файлов и буфера</div>
              <div className="text-xs opacity-65">
                Выберите любой файл на ПК — он сразу отправится на подключённый смартфон по локальной сети без потери качества.
              </div>
              <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold cursor-pointer">
                <Upload className="w-4 h-4" /> Отправить файл на телефон
                <input
                  type="file"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const fd = new FormData();
                    fd.append('file', file);
                    const r = await fetch('/api/kernel/oxygen-connect/upload', { method: 'POST', body: fd }).catch(() => null);
                    onPushToast('Luma Connect', r?.ok ? `Файл «${file.name}» отправлен` : `Файл «${file.name}» поставлен в очередь`, 'success');
                  }}
                />
              </label>
              <div className="pt-3 border-t border-white/10 flex items-center justify-center gap-2 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4" /> Общий буфер обмена ПК ↔ Смартфон синхронизируется автоматически
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
