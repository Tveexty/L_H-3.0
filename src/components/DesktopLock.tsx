import React, { useEffect, useState } from 'react';
import { LockKeyhole, ExternalLink, Play } from 'lucide-react';

type Status = { available: boolean; minutes: number; idle: number; requested: boolean; error: string };
const url = '/api/kernel/desktop-lock';
const change = 'luma-lock-change';
const preview = 'luma-lock-preview';
const themes = {
  Север:
    'radial-gradient(ellipse at 90% 125%, #0e9b96, transparent 62%), radial-gradient(ellipse at 15% 120%, #664ee4, transparent 63%), #090e25',
  Заря: 'radial-gradient(ellipse at 100% 110%, #f97358, transparent 60%), radial-gradient(ellipse at 20% 100%, #993983, transparent 60%), #210e2e',
  Графит: 'radial-gradient(ellipse at 40% 120%, #455466, transparent 70%), #0b1018',
};
type Theme = keyof typeof themes;
function readTheme(): Theme {
  const v = localStorage.getItem('luma_lock_theme');
  return v && Object.hasOwn(themes, v) ? (v as Theme) : 'Север';
}
async function status(minutes?: number, signal?: AbortSignal): Promise<Status> {
  const r = await fetch(url, {
    signal,
    cache: 'no-store',
    ...(minutes === undefined
      ? {}
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutes }) }),
  });
  if (!r.ok) throw Error();
  return r.json();
}
export function DesktopLockSettings({ lock }: { lock: () => void }) {
  const [info, set] = useState<Status>();
  const [theme, select] = useState(readTheme);
  const [error, fail] = useState('');
  const [busy, pending] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    status(undefined, c.signal)
      .then(set)
      .catch(() => {
        if (!c.signal.aborted) fail('Не удалось получить настройки блокировки.');
      });
    return () => c.abort();
  }, []);
  async function save(minutes: number) {
    pending(true);
    fail('');
    try {
      const next = await status(minutes);
      set(next);
      window.dispatchEvent(new Event(change));
    } catch {
      fail('Не удалось сохранить интервал. Проверьте подключение к ядру.');
    } finally {
      pending(false);
    }
  }
  const button =
    'inline-flex items-center gap-2 rounded-xl bg-slate-400/15 px-3 py-2 text-xs font-semibold hover:bg-slate-400/25 disabled:opacity-40';
  return (
    <section className="rounded-3xl border border-slate-400/25 p-5 space-y-4">
      <h3 className="font-bold flex items-center gap-2">
        <LockKeyhole size={18} /> Блокировка Windows
      </h3>
      <p className="text-sm opacity-80">
        Luma покажет заставку за 10 секунд до блокировки. Двигайте мышью или нажмите клавишу, чтобы продолжить работу.
        Для входа используйте Windows Hello или PIN Windows.
      </p>
      <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
        При бездействии
        <select
          aria-label="Интервал блокировки"
          className="bg-slate-400/15 rounded-xl p-2"
          disabled={busy || !info?.available}
          value={info?.minutes ?? 0}
          onChange={(e) => save(Number(e.target.value))}
        >
          {[0, 1, 3, 5, 10, 15, 30, 60].map((m) => (
            <option className="text-black bg-white" key={m} value={m}>
              {m ? m + ' мин' : 'Выключено'}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(themes) as Theme[]).map((t) => (
          <button
            key={t}
            aria-pressed={theme === t}
            onClick={() => {
              localStorage.setItem('luma_lock_theme', t);
              select(t);
            }}
            style={{ background: themes[t] }}
            className={
              'rounded-xl px-4 py-3 text-xs text-white ' + (t === theme ? 'ring-2 ring-violet-400 ring-offset-1' : '')
            }
          >
            {t}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={() => window.dispatchEvent(new Event(preview))}>
          <Play size={14} />
          Предпросмотр заставки
        </button>
        <button disabled={!info?.available} className={button} onClick={lock}>
          Заблокировать сейчас
        </button>
        <button
          disabled={!info?.available}
          className={button}
          onClick={async () => {
            try {
              if (
                !(
                  await fetch(url + '/personalize', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}',
                  })
                ).ok
              )
                throw Error();
              fail('');
            } catch {
              fail('Откройте «Персонализация → Экран блокировки» в параметрах Windows.');
            }
          }}
        >
          <ExternalLink size={14} />
          Фон экрана Windows
        </button>
      </div>
      <p className="text-xs opacity-70">
        {info?.available
          ? 'Таймер работает, пока запущена Luma. Windows может заблокировать ПК раньше. Win + L блокирует сразу.'
          : 'Для системной блокировки запустите приложение Luma OS в Windows.'}
      </p>
      {(error || info?.error) && (
        <p role="alert" className="text-sm text-rose-500">
          {error || info?.error}
        </p>
      )}
    </section>
  );
}
export function DesktopLockOverlay({ onError }: { onError: (message: string) => void }) {
  const report = React.useRef(onError);
  report.current = onError;
  const [seconds, set] = useState(0);
  const [demo, show] = useState(0);
  useEffect(() => {
    let lastError = '';
    let timer: number;
    let current: AbortController;
    const poll = async () => {
      const c = (current = new AbortController());
      let delay = 1000;
      try {
        const info = await status(undefined, c.signal);
        if (c.signal.aborted) return;
        if (info.error && info.error !== lastError) report.current(info.error);
        lastError = info.error;
        const left = info.minutes * 60 - info.idle;
        set(info.available && !info.requested && left > 0 && left <= 10 ? left : 0);
        if (!info.available || !info.minutes) return;
        delay = Math.min(30000, Math.max(1000, (left - 10) * 1000));
      } catch {
        if (c.signal.aborted) return;
        set(0);
        delay = 15000;
      }
      timer = window.setTimeout(poll, delay);
    };
    function stop() {
      current?.abort();
      window.clearTimeout(timer);
    }
    function start() {
      stop();
      void poll();
    }
    function test() {
      show(10);
    }
    start();
    window.addEventListener(change, start);
    window.addEventListener(preview, test);
    return () => {
      stop();
      window.removeEventListener(change, start);
      window.removeEventListener(preview, test);
    };
  }, []);
  useEffect(() => {
    if (!demo) return;
    const timer = window.setTimeout(() => show((d) => d - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [demo]);
  const active = seconds > 0 || demo > 0;
  useEffect(() => {
    if (!active) return;
    function dismiss(e: Event) {
      if (e.type === 'pointermove' && demo) return;
      if (e.type === 'keydown') {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      show(0);
      set(0);
    }
    window.addEventListener('keydown', dismiss, true);
    window.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('pointermove', dismiss, true);
    return () => {
      window.removeEventListener('keydown', dismiss, true);
      window.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('pointermove', dismiss, true);
    };
  }, [active, !!demo]);
  if (!active) return null;
  const now = new Date();
  const left = seconds || demo;
  return (
    <div
      role="dialog"
      aria-label="Заставка Luma"
      className="fixed inset-0 z-[999999] flex flex-col items-center justify-center gap-4 text-white text-center"
      style={{ background: themes[readTheme()] }}
    >
      <LockKeyhole size={32} strokeWidth={1.4} />
      <span className="text-xs tracking-[.35em] font-semibold">{seconds ? 'LUMA OS' : 'LUMA OS · ПРОСМОТР'}</span>
      <time className="text-[clamp(72px,13vw,180px)] font-light tracking-tighter leading-none tabular-nums">
        {now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
      </time>
      <p className="text-xl">{now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <div className="mt-12 w-72 h-1 bg-white/20 rounded-full overflow-hidden">
        <div className="bg-white h-full transition-all duration-700" style={{ width: left * 10 + '%' }} />
      </div>
      <p>
        {seconds ? 'До блокировки Windows' : 'До конца просмотра'} · {left} с
      </p>
      <p className="opacity-80 text-sm">
        {seconds ? 'Нажмите клавишу или сдвиньте мышь для отмены' : 'ПК не будет заблокирован · Esc для выхода'}
      </p>
    </div>
  );
}
