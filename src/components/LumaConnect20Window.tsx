import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Camera,
  ClipboardCopy,
  Home,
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
  const [tab, setTab] = useState<'mirror' | 'calls' | 'sms' | 'files'>('mirror');
  const [dialInput, setDialInput] = useState('');
  const [smsPhone, setSmsPhone] = useState('+7 916 555-82-19');
  const [smsText, setSmsText] = useState('');
  const [smsSim, setSmsSim] = useState<1 | 2>(1);
  const [phoneScreenOff, setPhoneScreenOff] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [kbdLang, setKbdLang] = useState<'RU' | 'EN'>('RU');
  const [pairCode, setPairCode] = useState('');
  const [pairUrl, setPairUrl] = useState('');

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
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void sync();
    const id = window.setInterval(() => void sync(), 4000);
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

  return (
    <div className="h-full flex flex-col p-4 gap-4 text-xs overflow-y-auto">
      {/* Header Bar: Device Status + Pairing Controls */}
      <div className={`p-4 rounded-[22px] border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-lg">
            <MonitorSmartphone className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm font-extrabold flex items-center gap-2">
              <span>{st?.device_name || 'Luma Connect 2.0 · Суперустройство'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  st?.paired ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 opacity-70'
                }`}
              >
                {st?.paired ? 'Подключено' : 'Ожидание сопряжения'}
              </span>
            </div>
            <div className="text-[11px] opacity-70 mt-0.5 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" /> {st?.battery_percent || 84}%
              </span>
              <span>{st?.network_label || 'mDNS LAN / USB'}</span>
              <span className="font-mono">{st?.mirror_codec || 'H.265'} · {st?.mirror_fps || 120} FPS</span>
              {pairCode && <span className="font-mono text-sky-400">PIN: {pairCode}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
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
            ['mirror', 'Экран смартфона (120 FPS)', <Smartphone className="w-3.5 h-3.5" />],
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

      {/* TAB 1: Screen Mirror 60-120 FPS */}
      {tab === 'mirror' && (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-4">
          <div className={`p-4 rounded-2xl border flex items-center justify-center gap-3 ${cardCls}`}>
            {/* Floating Luma Liquid Glass Phone Frame */}
            <div
              className={`rounded-[30px] border-[3px] border-white/20 bg-black shadow-2xl overflow-hidden flex flex-col transition-all ${
                landscape ? 'w-[420px] h-[230px]' : 'w-[240px] h-[440px]'
              }`}
            >
              {phoneScreenOff ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-4 text-white/80">
                  <Smartphone className="w-8 h-8 text-sky-400" />
                  <div className="font-bold">Экран смартфона выключен</div>
                  <div className="text-[10.5px]">Экономия батареи во время работы с ПК</div>
                </div>
              ) : (
                <div
                  className="flex-1 relative bg-cover bg-center p-3 flex flex-col justify-between"
                  style={{ backgroundImage: 'url("/luma-horizon-blue.jpg")' }}
                >
                  <div className="flex items-center justify-between text-[10px] text-white/85 font-mono">
                    <span>18:31</span>
                    <span>{st?.network_label || '5G'} · {st?.battery_percent || 84}%</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 my-auto">
                    {['Телефон', 'SMS', 'Галерея', 'Музыка', 'Заметки', 'Файлы'].map((app) => (
                      <button
                        key={app}
                        type="button"
                        onClick={() => onPushToast('Экран смартфона', `Открыто «${app}» в отдельном окне`, 'info')}
                        className="p-2 rounded-2xl bg-white/12 hover:bg-white/25 backdrop-blur-md text-[10px] font-bold text-white cursor-pointer transition"
                      >
                        {app}
                      </button>
                    ))}
                  </div>
                  <div className="text-center text-[10px] text-white/65">
                    Мышь · Свайп · Клавиатура ({kbdLang})
                  </div>
                </div>
              )}
            </div>

            {/* Side Hardware Toolbar: Back / Home / Menu / Screenshot / Rotate */}
            <div className="flex flex-col gap-2">
              {[
                ['Назад', <ArrowLeft className="w-4 h-4" />, () => onPushToast('Смартфон', 'Команда «Назад»', 'info')],
                ['Домой', <Home className="w-4 h-4" />, () => onPushToast('Смартфон', 'Команда «Домой»', 'info')],
                ['Меню', <Square className="w-4 h-4" />, () => onPushToast('Смартфон', 'Недавние приложения', 'info')],
                ['Скриншот', <Camera className="w-4 h-4" />, () => onPushToast('Смартфон', 'Скриншот сохранён на ПК', 'success')],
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
              <QrCode className="w-4 h-4 text-sky-400" /> Управление трансляцией
            </div>
            <label className="flex items-center justify-between cursor-pointer">
              <span>Отключить экран телефона</span>
              <input
                type="checkbox"
                checked={phoneScreenOff}
                onChange={(e) => setPhoneScreenOff(e.target.checked)}
                className="accent-blue-500"
              />
            </label>
            <div className="flex items-center justify-between">
              <span>Раскладка клавиатуры</span>
              <button
                type="button"
                onClick={() => setKbdLang((l) => (l === 'RU' ? 'EN' : 'RU'))}
                className="px-2.5 py-1 rounded-lg bg-white/10 font-mono font-bold cursor-pointer"
              >
                {kbdLang}
              </button>
            </div>
            {pairUrl && (
              <div className="p-2.5 rounded-xl bg-black/35 border border-white/10 text-[10.5px] font-mono break-all">
                Адрес сопряжения: {pairUrl}
              </div>
            )}
            <button
              type="button"
              onClick={() => void callAction('simulate_incoming', '+7 916 555-82-19', 'Мария')}
              className="w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-bold cursor-pointer"
            >
              Тест входящего звонка на ПК
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: PC Calls (Active Call + Dialer + Contacts + History) */}
      {tab === 'calls' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
            {st?.active_call ? (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 space-y-3 text-center">
                <div className="text-base font-extrabold">{st.active_call.contact}</div>
                <div className="text-xs opacity-75">{st.active_call.phone} · {st.active_call.status === 'ringing' ? 'Входящий вызов…' : 'Идёт разговор (Микрофон ПК)'}</div>
                <div className="flex justify-center gap-3">
                  {st.active_call.status === 'ringing' && (
                    <button
                      type="button"
                      onClick={() => void callAction('accept')}
                      className="px-4 py-2 rounded-full bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PhoneIncoming className="w-4 h-4" /> Принять
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void callAction(st.active_call?.status === 'ringing' ? 'reject' : 'hangup')}
                    className="px-4 py-2 rounded-full bg-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" /> Завершить
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="font-bold flex items-center gap-2">
                  <Mic className="w-4 h-4 text-emerald-400" /> Номеронабиратель (гарнитура ПК)
                </div>
                <input
                  value={dialInput}
                  onChange={(e) => setDialInput(e.target.value)}
                  placeholder="+7 ..."
                  className="w-full px-3 py-2.5 rounded-xl bg-black/35 border border-white/15 font-mono text-center text-base outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDialInput((v) => v + k)}
                      className="py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] font-bold text-sm cursor-pointer"
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!dialInput.trim()}
                  onClick={() => void callAction('dial', dialInput.trim())}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PhoneCall className="w-4 h-4" /> Позвонить с ПК
                </button>
              </>
            )}
          </div>

          <div className="space-y-3">
            <div className={`p-4 rounded-2xl border space-y-2 ${cardCls}`}>
              <div className="font-bold">Контакты</div>
              {(st?.contacts || []).map((c) => (
                <div key={c.id} className="flex items-center justify-between py-1.5">
                  <div>
                    <div className="font-bold">{c.name}</div>
                    <div className="text-[11px] opacity-60">{c.phone}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void callAction('dial', c.phone, c.name)}
                    className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className={`p-4 rounded-2xl border space-y-2 ${cardCls}`}>
              <div className="font-bold">История звонков</div>
              {(st?.call_history || []).slice(0, 6).map((h) => (
                <div key={h.id} className="flex items-center justify-between text-[11.5px]">
                  <span>{h.contact} ({h.direction === 'incoming' ? '↙' : '↗'})</span>
                  <span className="opacity-60">{h.duration} · {h.time}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SMS + SIM Selector + 1-Click 2FA Copy */}
      {tab === 'sms' && (
        <div className="space-y-3">
          <div className={`p-4 rounded-2xl border space-y-2.5 ${cardCls}`}>
            <div className="flex flex-wrap gap-2">
              <input
                value={smsPhone}
                onChange={(e) => setSmsPhone(e.target.value)}
                placeholder="Номер получателя..."
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
              />
              <div className="flex rounded-xl bg-white/10 p-0.5">
                {([1, 2] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSmsSim(s)}
                    className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${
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
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void sendSMS()}
                placeholder="Текст SMS-сообщения..."
                className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
              />
              <button
                type="button"
                onClick={() => void sendSMS()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Отправить
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {(st?.messages || []).map((m) => (
              <div key={m.id} className={`p-3.5 rounded-2xl border space-y-1.5 ${cardCls}`}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-sky-400">
                    {m.sender} · SIM {m.sim}
                  </span>
                  <span className="opacity-55">{m.time}</span>
                </div>
                <div className="text-[12.5px]">{m.text}</div>
                {m.otp_code && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(m.otp_code || '').catch(() => {});
                      onPushToast('Код 2FA скопирован', m.otp_code || '', 'success');
                    }}
                    className="px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" /> Скопировать код {m.otp_code}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Bidirectional File Drop & Shared Clipboard */}
      {tab === 'files' && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const count = e.dataTransfer?.files?.length || 0;
            if (count > 0) {
              onPushToast('Luma Share', `Отправлено файлов на смартфон: ${count}`, 'success');
            }
          }}
          className={`p-8 rounded-2xl border-2 border-dashed border-sky-400/40 text-center space-y-3 ${cardCls}`}
        >
          <Upload className="w-10 h-10 mx-auto text-sky-400" />
          <div className="text-sm font-extrabold">Перетащите файлы сюда для мгновенной отправки на смартфон</div>
          <div className="text-xs opacity-65">
            Общий буфер обмена (текст и скриншоты Ctrl + C / Ctrl + V) синхронизируется автоматически при подключении.
          </div>
        </div>
      )}
    </div>
  );
};
