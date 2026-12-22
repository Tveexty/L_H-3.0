import React, { useEffect, useState } from 'react';
import {
  Download,
  MessageSquare,
  MonitorSmartphone,
  Phone,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Upload,
  Wifi,
} from 'lucide-react';
import { mobile, type MobileStatus } from '../utils/mobile';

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
}

export interface LumaConnect20WindowProps {
  isDark: boolean;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaConnect20Window: React.FC<LumaConnect20WindowProps> = ({
  isDark,

  onPushToast,
}) => {
  const [st, setSt] = useState<ConnectState | null>(null);
  const [tab, setTab] = useState<'connect' | 'screen' | 'files'>('connect');
  const [commSub, setCommSub] = useState<'mirror' | 'calls' | 'sms'>('mirror');
  const [link, setLink] = useState<MobileStatus>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [inbox, setInbox] = useState<{ id: string; name: string; size: number }[]>([]);
  const [pending, setPending] = useState(false);
  const phone = link?.phone;
  const action = async (kind: string, target = '', text = '') => {
    if (pending) return;
    setPending(true);
    try {
      setLink(await mobile(kind, target, text));
      if (kind === 'reply') setDrafts((prev) => ({ ...prev, [target]: '' }));
      if (kind === 'usb') onPushToast('USB', 'Запущен scrcpy. Подтвердите подключение на телефоне.', 'info');
    } catch (e) {
      onPushToast('Luma Connect', String(e), 'warning');
    } finally {
      setPending(false);
    }
  };
  useEffect(() => {
    let stopped = false;
    let timer = 0;
    async function sync() {
      try {
        const [state, status] = await Promise.all([
          mobile(),
          fetch('/api/kernel/connect2/status').then((r) => r.json()),
        ]);
        if (stopped) return;
        setLink(state);
        setSt(status.connect);
        if (tab === 'files') {
          const info = await fetch('/api/kernel/oxygen-connect/status').then((r) => r.json());
          if (!stopped) setInbox(info.inbox || []);
        }
      } catch {
        if (!stopped) setLink(undefined);
      } finally {
        if (!stopped) timer = window.setTimeout(sync, 1500);
      }
    }
    void sync();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [tab]);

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
        next ? 'success' : 'info',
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

  const bg = isDark ? 'bg-[#0b0e14] text-zinc-100' : 'bg-[#f6f7fb] text-zinc-900';
  const card = isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white border-zinc-200';
  const button = 'rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 px-4 py-2 text-xs font-bold text-white';
  return (
    <div className={`h-full w-full flex flex-col overflow-hidden ${bg}`}>
      {/* Simple Clean Header */}
      <div
        className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${isDark ? 'border-white/10 bg-black/25' : 'border-zinc-200 bg-white'}`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-black tracking-tight flex items-center gap-2">
              Luma Connect
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${link?.online ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-500/20 text-zinc-400'}`}
              >
                {link?.online ? `Подключён · ${phone?.Device}` : 'Не подключён'}
              </span>
            </div>
            <div className="text-[11px] opacity-60">
              {link?.online ? `${'TLS'} · Батарея ${phone?.Battery}%` : 'H26.12.9 · Wi-Fi / USB'}
            </div>
          </div>
        </div>

        {/* 3 Simple Tabs */}
        <div
          className={`flex p-1 rounded-xl border ${isDark ? 'bg-white/[0.04] border-white/10' : 'bg-zinc-100 border-zinc-200'}`}
        >
          {(
            [
              { id: 'connect', label: 'Подключение', icon: Wifi },
              { id: 'screen', label: 'Экран и Связь', icon: MonitorSmartphone },
              { id: 'files', label: 'Файлы', icon: Upload },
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
            <section className={`rounded-3xl border p-5 space-y-4 ${card}`}>
              <div className="flex flex-wrap justify-between gap-3 items-center">
                <h2 className="font-bold">Luma Connect для Android · β</h2>
                <a download href="/LumaConnect_H26.12.9.apk" className="text-sky-500 flex items-center gap-1 text-sm">
                  <Download size={16} />
                  Скачать APK
                </a>
              </div>
              <p className="text-sm opacity-80">
                Подключите оба устройства к одной Wi-Fi сети. На телефоне введите IP и одноразовый код. Сверьте
                отпечаток перед подтверждением.
              </p>
              {link?.ip && !link.paired && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">Скачать APK на телефон по QR-коду</summary>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <img src="/api/kernel/mobile/apk.svg" alt="Загрузить Luma Connect Beta" width={164} height={164} />
                    <div className="min-w-0 flex-1 break-all">
                      <p className="font-mono">http://{link.ip}:49218/api/download/beta.apk</p>
                      <p className="mt-1 opacity-75">Используйте домашнюю сеть. Сверьте SHA-256 с патч-ноутом.</p>
                    </div>
                  </div>
                </details>
              )}
              {link?.code && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    ['IPv4', link.ip],
                    ['Код · 3 минуты', link.code],
                    ['Отпечаток TLS', link.fingerprint],
                  ].map(([k, v]) => (
                    <div key={k} className="bg-sky-500/10 rounded-xl p-3">
                      <div className="text-xs opacity-70">{k}</div>
                      <strong className="font-mono break-all">{v}</strong>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {!link?.paired && (
                  <button className={button} disabled={pending} onClick={() => void action('start')}>
                    {link?.code ? 'Новый код' : 'Начать сопряжение'}
                  </button>
                )}
                {(link?.paired || link?.code) && (
                  <button className={button} onClick={() => void action('stop')}>
                    Завершить сеанс
                  </button>
                )}
                <button className={button} onClick={() => void action('usb')}>
                  Управление по USB
                </button>
              </div>
              <p className="text-xs opacity-70">
                Для управления Android мышью и клавиатурой установите scrcpy от Genymobile в PATH и разрешите отладку
                USB только на своём ПК. Отключите отладку после работы.
              </p>
            </section>
            {/* Simplified Phone Unlock Guard ("Это вы?") */}
            <div className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4 ${card}`}>
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${st?.require_phone_unlock ? 'bg-emerald-500/20 text-emerald-400' : 'bg-white/10 opacity-70'}`}
                >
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
                    Включите запросы входа на телефоне. Проверка Luma не заменяет вход Windows.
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
              <div className={`rounded-2xl border p-5 text-center space-y-4 ${card}`}>
                {link?.online && st?.live_mirror_active ? (
                  <img
                    className="max-h-[65vh] max-w-full mx-auto rounded-2xl"
                    src="/api/kernel/connect2/phone-stream.mjpeg"
                    alt="Трансляция Android"
                  />
                ) : (
                  <p>На телефоне нажмите «Транслировать экран на ПК» и разрешите захват экрана.</p>
                )}
                <button className={button} onClick={() => void action('usb')}>
                  Открыть управление Android · scrcpy USB
                </button>
                <p className="text-xs opacity-70">
                  Для обратной трансляции нажмите «Смотреть экран ПК» на Android. Коснитесь изображения, чтобы щёлкнуть
                  мышью.
                </p>
              </div>
            )}
            {commSub === 'calls' && (
              <section className={`rounded-2xl border p-5 space-y-4 ${card}`}>
                <h3 className="font-bold">
                  {phone?.Call === 'ringing'
                    ? 'Входящий вызов'
                    : phone?.Call === 'active'
                      ? 'Разговор'
                      : phone?.Call === 'idle'
                        ? 'Нет вызовов'
                        : 'Разрешите управление звонками в Android'}
                </h3>
                <div className="flex gap-3">
                  {phone?.Call === 'ringing' && (
                    <>
                      <button disabled={pending} className={button} onClick={() => void action('answer', phone.CallID)}>
                        Ответить
                      </button>
                      <button disabled={pending} className={button} onClick={() => void action('reject', phone.CallID)}>
                        Отклонить
                      </button>
                    </>
                  )}
                  {phone?.Call === 'active' && (
                    <button className={button} onClick={() => void action('end', phone.CallID)}>
                      Завершить
                    </button>
                  )}
                </div>
                <p className="text-xs opacity-70">
                  Звук остаётся на телефоне или его гарнитуре. Ответ с Android 8, завершение с Android 9. Поддержка
                  зависит от прошивки.
                </p>
              </section>
            )}
            {commSub === 'sms' && (
              <section className="space-y-3">
                {!phone?.Messages?.length && (
                  <p className="text-sm opacity-80">
                    Включите SMS в Luma Connect на Android. Здесь появятся уведомления приложения SMS с быстрым ответом.
                    Для отправки разблокируйте телефон.
                  </p>
                )}
                {phone?.Messages?.map((msg) => (
                  <div key={msg.ID} className={`rounded-2xl border p-4 space-y-3 ${card}`}>
                    <b>{msg.Sender}</b>
                    <p className="break-words text-sm">{msg.Text}</p>
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void action('reply', msg.ID, drafts[msg.ID]);
                      }}
                    >
                      <input
                        maxLength={480}
                        className="flex-1 min-w-0 bg-zinc-500/10 rounded-xl px-3"
                        placeholder="Текст ответа"
                        value={drafts[msg.ID] || ''}
                        onChange={(e) => setDrafts({ ...drafts, [msg.ID]: e.target.value })}
                      />
                      <button disabled={pending || !drafts[msg.ID]?.trim()} className={button} aria-label="Ответить">
                        <Send size={16} />
                      </button>
                    </form>
                  </div>
                ))}
              </section>
            )}
            {phone?.Result && (
              <p role="status" className="text-sm text-sky-500">
                {phone.Result}
              </p>
            )}
          </div>
        )}

        {tab === 'files' && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className={`rounded-2xl border p-6 text-center space-y-3 ${card}`}>
              <Upload className="w-10 h-10 text-sky-400 mx-auto" />
              <div className="text-sm font-black">Передача фото и файлов</div>
              <div className="text-xs opacity-65">
                Выберите файл до 30 МиБ и нажмите «Получить файл с ПК» на телефоне. В очереди до 12 файлов.
              </div>
              <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold cursor-pointer">
                <Upload className="w-4 h-4" /> Отправить файл на телефон
                <input
                  type="file"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    e.target.value = '';
                    if (file.size > 30 * 1024 * 1024 || !link?.online) {
                      onPushToast('Luma Connect', 'Подключите телефон и выберите файл до 30 МиБ', 'warning');
                      return;
                    }
                    const fd = new FormData();
                    fd.append('file', file);
                    const r = await fetch('/api/kernel/oxygen-connect/upload', { method: 'POST', body: fd }).catch(
                      () => null,
                    );
                    onPushToast(
                      'Luma Connect',
                      r?.ok ? `«${file.name}» в очереди` : 'Ошибка добавления в очередь',
                      r?.ok ? 'success' : 'warning',
                    );
                  }}
                />
              </label>
              {link?.files?.map((f) => (
                <p key={f.ID} className="text-xs">
                  Ожидает получения · {f.Name} · {Math.ceil(f.Size / 1024)} КБ
                </p>
              ))}
              <h3 className="border-t pt-3 font-semibold">Получено с телефона</h3>
              {inbox.map((f) => (
                <a
                  key={f.id}
                  className="block text-sky-500 text-xs"
                  download={f.name}
                  href={'/api/kernel/oxygen-connect/inbox-file?name=' + encodeURIComponent(f.name)}
                >
                  {f.name} · {Math.ceil(f.size / 1024)} КБ
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
