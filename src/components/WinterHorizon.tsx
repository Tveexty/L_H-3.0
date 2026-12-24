import { useEffect, useState } from 'react';

const key = 'luma.winter.2027';
const midnight = new Date(2027, 0, 1).getTime();
const season = (t: number) =>
  t >= +new Date(2026, 11, 1) && t < +new Date(2027, 0, 15);
type Options = {
  mode: 'auto' | 'off' | 'on';
  theme: 'aurora' | 'indigo' | 'keep';
  snow: number;
  countdown: boolean;
};
const defaults: Options = {
  mode: 'auto',
  theme: 'keep',
  snow: 30,
  countdown: false,
};

function read(): Options {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') };
  } catch {
    return defaults;
  }
}

export function useWinter() {
  const [opts, set] = useState(read);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const enabled = opts.mode === 'on' || (opts.mode === 'auto' && season(now));
  const wallpaper =
    enabled && opts.theme !== 'keep' ? '/winter-' + opts.theme + '.svg' : '';
  function patch(changes: Partial<Options>) {
    const next = { ...opts, ...changes };
    localStorage.setItem(key, JSON.stringify(next));
    set(next);
  }
  return { opts, patch, enabled, wallpaper };
}

export function WinterSettings({
  winter,
}: {
  winter: ReturnType<typeof useWinter>;
}) {
  const { opts, patch, enabled } = winter;
  return (
    <section
      className="rounded-2xl text-white p-5 text-xs space-y-4 bg-cover"
      style={{
        backgroundImage:
          'linear-gradient(#0a10233b,#050924ed),url(/winter-aurora.svg)',
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h3 className="font-bold text-lg">❄ Winter Horizon</h3>В
          автоматическом режиме с 1 декабря до 15 января по местному времени
        </div>
        <select
          className="bg-slate-900 p-2 rounded-xl"
          aria-label="Зимнее оформление"
          value={opts.mode}
          onChange={(e) => patch({ mode: e.target.value as Options['mode'] })}
        >
          <option value="auto">Автоматически</option>
          <option value="on">Всегда</option>
          <option value="off">Выключено</option>
        </select>
      </div>
      <fieldset
        disabled={!enabled}
        className="flex flex-wrap items-center gap-3 disabled:opacity-50"
      >
        {(['keep', 'aurora', 'indigo'] as const).map((theme, i) => (
          <button
            key={theme}
            aria-pressed={opts.theme === theme}
            onClick={() => patch({ theme })}
            className="bg-white/10 p-2 rounded-lg aria-pressed:bg-white aria-pressed:text-black"
          >
            {['Мои обои', 'Сияние', 'Полярная ночь'][i]}
          </button>
        ))}
        <label>
          Снег{' '}
          <input
            type="range"
            min="0"
            max="100"
            value={opts.snow}
            onChange={(e) => patch({ snow: +e.target.value })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={opts.countdown}
            onChange={(e) => patch({ countdown: e.target.checked })}
          />{' '}
          До 2027 года
        </label>
      </fieldset>
    </section>
  );
}

export function WinterEffects({ opts }: { opts: Options }) {
  const [now, tick] = useState(Date.now);
  const [lock, setLock] = useState(false);
  useEffect(() => {
    let timeout = 0;
    const freeze = () => {
      setLock(true);
      clearTimeout(timeout);
      timeout = window.setTimeout(() => setLock(false), 750);
    };
    window.addEventListener('luma-winter-lock', freeze);
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => {
      clearTimeout(timeout);
      clearInterval(id);
      window.removeEventListener('luma-winter-lock', freeze);
    };
  }, []);
  const remaining = Math.floor((midnight - now) / 1000);
  const party = remaining <= 0 && remaining > -60;
  const count =
    Math.floor(remaining / 86400) +
    ' дн. ' +
    [3600, 60, 1]
      .map((n) =>
        String(Math.floor(remaining / n) % (n === 3600 ? 24 : 60)).padStart(
          2,
          '0',
        ),
      )
      .join(':');
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{ zIndex: 9720 }}
    >
      <style>{`
      [data-luma-taskbar],[data-luma-island]{box-shadow:inset 0 1px 1px #cbffff77,0 0 18px #75caff33!important}
      @keyframes drift27{from{transform:translate(0,-2vh)}to{transform:translate(5vw,103vh)}}
      @keyframes greet27{from{transform:translateY(-24px);opacity:0}}
      @media(prefers-reduced-motion:reduce){.flake27{display:none}.greet27{animation:none!important}}
    `}</style>
      {Array.from({ length: Math.floor(opts.snow / 2) }, (_, i) => (
        <i
          key={i}
          className="absolute rounded-full bg-white flake27"
          style={{
            left: ((i * 37) % 100) + '%',
            width: (i % 3) + 2,
            height: (i % 3) + 2,
            opacity: 0.3 + (i % 5) / 10,
            animation: `drift27 ${9 + (i % 13)}s linear -${(i * 7) % 19}s infinite`,
          }}
        />
      ))}
      {(party || (opts.countdown && remaining > 0)) && (
        <div
          className="absolute top-24 right-6 bg-slate-950/75 rounded-2xl px-4 py-3 text-white tabular-nums greet27"
          style={{ animation: 'greet27 800ms ease-out' }}
        >
          {party ? '✦ С Новым 2027 годом!' : '❄ До 2027 · ' + count}
        </div>
      )}
      {lock && (
        <div
          className="absolute inset-0 grid place-items-center text-white text-3xl bg-cover"
          style={{ backgroundImage: 'url(/winter-aurora.svg)' }}
        >
          ❄ Winter Horizon
        </div>
      )}
    </div>
  );
}
