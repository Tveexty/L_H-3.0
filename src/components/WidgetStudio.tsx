import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BatteryMedium,
  CalendarDays,
  Check,
  Clock3,
  Cpu,
  Hourglass,
  MemoryStick,
  Monitor,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { CustomUserWidgetSpec, CustomWidgetEvalCtx } from './LumaCustomWidgetBuilder';
import {
  type Recipe,
  type Metric,
  type Palette,
  metrics,
  palettes,
  defaultRecipe,
  isRecipe,
  parseRecipe,
  dateFromPrompt,
  widgetSpec,
} from '../utils/widgetStudio';

const icons = {
  time: Clock3,
  date: CalendarDays,
  cpu: Cpu,
  ram: MemoryStick,
  battery: BatteryMedium,
  gpu: Monitor,
  day: Sun,
  countdown: Hourglass,
};
const examples = [
  ['Мой день', 'Фиолетовые часы с секундами, дата и прогресс дня'],
  ['Система', 'Широкий мятный виджет «Ресурсы ПК» с CPU, RAM, GPU и зарядом'],
  ['Новый год', 'Розовый отсчёт до Нового года и часы'],
];
type Live = CustomWidgetEvalCtx['telemetry'];
function describe(key: Metric, r: Recipe, now: Date, live: Live): [string, number?] {
  const localTime = (options: Intl.DateTimeFormatOptions) => now.toLocaleTimeString('ru-RU', options);
  switch (key) {
    case 'time':
      return [localTime({ hour: '2-digit', minute: '2-digit', second: r.seconds ? '2-digit' : undefined })];
    case 'date':
      return [now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', weekday: 'short' })];
    case 'day': {
      const p = Math.floor((now.getHours() * 60 + now.getMinutes()) / 14.4);
      return [p + '%', p];
    }
    case 'countdown': {
      const delta = Math.max(0, Date.parse(r.deadline + 'T00:00:00') - now.getTime());
      const days = Math.floor(delta / 86400000);
      return [
        delta === 0
          ? 'Наступило'
          : days > 0
            ? days + ' дн. ' + (Math.floor(delta / 3600000) % 24) + ' ч.'
            : Math.floor(delta / 3600000) + ' ч. ' + (Math.floor(delta / 60000) % 60) + ' мин.',
      ];
    }
    default: {
      const v = { cpu: live.cpu_percent, ram: live.ram_percent, gpu: live.gpu_percent, battery: live.battery_pct }[key];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return ['—'];
      return [Math.round(v) + '%', v];
    }
  }
}

export function StudioCard({
  recipe: r,
  live,
  now,
  edit,
}: {
  recipe: Recipe;
  live: Live;
  now: Date;
  edit?: () => void;
}) {
  const [, accent, light, dark] = palettes[r.palette];
  return (
    <section
      data-studio-widget={r.title}
      className="h-full w-full text-white relative overflow-hidden flex flex-col"
      style={{
        containerType: 'size',
        background: `radial-gradient(ellipse at 94% -15%,${light},transparent 72%),linear-gradient(135deg,${dark},${dark}ec)`,
      }}
    >
      <div
        className="absolute inset-0 flex flex-col"
        style={{ padding: 'clamp(8px,5cqh,18px) clamp(12px,5cqw,22px)', gap: '4cqh' }}
      >
        <div className="flex items-center gap-2">
          <Sparkles size={14} style={{ color: accent }} />
          <b className="truncate text-[12px] tracking-wide flex-1">{r.title}</b>
          {edit && (
            <button
              aria-label="Изменить виджет"
              onClick={(e) => {
                e.stopPropagation();
                edit();
              }}
              className="opacity-60 hover:opacity-100"
            >
              <Pencil size={13} />
            </button>
          )}
        </div>
        <div
          className="flex-1 min-h-0 grid gap-1.5"
          style={{ gridTemplateColumns: r.metrics.length > 1 ? '1fr 1fr' : '1fr', gridAutoRows: 'minmax(0,1fr)' }}
        >
          {r.metrics.map((key, i) => {
            const [value, percent] = describe(key, r, now, live);
            const Icon = icons[key],
              hero = r.metrics.length === 1 || (r.metrics.length === 3 && i === 0);
            return (
              <div
                key={key}
                className="relative min-w-0 flex flex-col justify-center rounded-xl bg-white/[0.055] border border-white/[0.06]"
                style={{ gridColumn: hero ? '1/-1' : undefined, padding: '0 3.5cqw' }}
              >
                <div className="flex items-center gap-1.5 text-white/70" style={{ fontSize: 'clamp(9px,5.9cqh,12px)' }}>
                  <Icon size={12} style={{ color: accent }} />
                  {metrics[key]}
                </div>
                <b
                  className="tabular-nums truncate leading-tight font-semibold tracking-tight"
                  style={{
                    fontSize: `clamp(11px,min(${hero ? 18 : 14}cqh, ${(hero ? 136 : 57) / Math.max(4, value.length)}cqw),44px)`,
                  }}
                >
                  {value}
                </b>
                {percent !== undefined && (
                  <div className="mt-[2cqh] rounded-full bg-white/10 h-1 overflow-hidden">
                    <div className="h-full rounded-full" style={{ background: accent, width: percent + '%' }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

type Props = {
  initial?: CustomUserWidgetSpec | null;
  prompt?: string;
  live: Live;
  close: () => void;
  manual: () => void;
  save: (s: CustomUserWidgetSpec) => void;
  placementError?: string;
};
export function WidgetStudio({ initial, prompt = '', live, close, manual, save, placementError }: Props) {
  const [recipe, set] = useState<Recipe>(() => (isRecipe(initial?.studio) ? initial.studio : defaultRecipe()));
  const [text, setText] = useState(prompt.slice(0, 600));
  const [mode, setMode] = useState<'offline' | 'ollama'>('offline');
  const [model, setModel] = useState('');
  const [now, tick] = useState(() => new Date());
  const [busy, loading] = useState(false);
  const [error, fail] = useState(''),
    [status, info] = useState('');
  const worker = useRef<AbortController | null>(null);
  useEffect(() => {
    const interval = setInterval(() => tick(new Date()), 1000);
    const ctrl = new AbortController();
    fetch('/api/kernel/ai2/config', { signal: ctrl.signal })
      .then((r) => r.json())
      .then(({ config }) => {
        if (config?.provider === 'ollama') setModel(config.custom_model || '');
      })
      .catch(() => {});
    return () => {
      clearInterval(interval);
      ctrl.abort();
      worker.current?.abort();
    };
  }, []);
  const generate = async () => {
    if (!text.trim() || busy || (mode === 'ollama' && !model)) return;
    fail('');
    info('');
    const ctrl = new AbortController();
    worker.current = ctrl;
    loading(true);
    try {
      if (mode === 'offline') {
        set(parseRecipe(text));
        info('Макет собран на устройстве');
        return;
      }
      const res = await fetch('/api/kernel/ai2/widget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text.trim() }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (!res.ok || !data.recipe) throw Error(data.error || 'Не удалось получить макет');
      const draft = { ...data.recipe, deadline: dateFromPrompt(text) };
      if (!isRecipe(draft)) throw Error('Проверьте параметры виджета');
      if (!ctrl.signal.aborted) {
        set(draft);
        info('Макет создан · ' + data.model);
      }
    } catch (e) {
      fail(
        ctrl.signal.aborted ? 'Генерация остановлена' : e instanceof Error ? e.message : 'Не удалось получить ответ',
      );
    } finally {
      loading(false);
      worker.current = null;
    }
  };
  const patch = (p: Partial<Recipe>) => {
    set((prev) => ({ ...prev, ...p }));
    fail('');
    info('');
  };
  const selected = 'bg-violet-400/15 text-violet-200 ring-1 ring-inset ring-violet-400/50';
  const idle = 'bg-white/5 hover:bg-white/10 text-white/70';
  const canSave = !busy && !error && isRecipe(recipe);
  return (
    <div
      className="fixed inset-0 z-[12000] flex items-center justify-center p-3 bg-[#040311]/70 backdrop-blur-md"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Widget Studio"
        className="w-full max-w-[900px] max-h-[94dvh] overflow-y-auto text-slate-100 rounded-[26px] border border-white/15 shadow-2xl bg-[#11111d] text-sm"
      >
        <header className="flex items-center gap-3 px-6 py-4 border-b border-white/10">
          <div className="rounded-2xl bg-gradient-to-tr from-indigo-600 to-fuchsia-400 p-2.5">
            <Sparkles size={20} />
          </div>
          <div className="grow">
            <div className="text-[11px] text-violet-300 tracking-[0.17em] font-bold">LUMA AI</div>
            <h2 className="font-semibold text-lg leading-tight">Widget Studio</h2>
          </div>
          {!initial && (
            <button className="flex items-center gap-1.5 text-xs text-white/60 hover:text-white" onClick={manual}>
              <SlidersHorizontal size={14} /> Ручной редактор
            </button>
          )}
          <button onClick={close} aria-label="Закрыть студию" className="p-2 rounded-xl hover:bg-white/10">
            <X size={18} />
          </button>
        </header>
        <div className="grid md:grid-cols-[1.03fr_1fr]">
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label className="font-medium" htmlFor="widget-prompt">
                Опишите виджет
              </label>
              <div className="flex gap-1 text-xs">
                {(['offline', 'ollama'] as const).map((key) => (
                  <button
                    key={key}
                    disabled={busy}
                    aria-pressed={mode === key}
                    onClick={() => {
                      setMode(key);
                      fail('');
                      info('');
                    }}
                    className={'rounded-lg px-3 py-1.5 ' + (mode === key ? selected : idle)}
                  >
                    {key === 'offline' ? 'Без модели' : 'Ollama'}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="widget-prompt"
              className="w-full rounded-2xl bg-black/25 border border-white/15 p-3.5 outline-none focus:border-violet-400 resize-none"
              rows={3}
              maxLength={600}
              value={text}
              disabled={busy}
              autoFocus
              placeholder="Например, широкие часы с датой и зарядом в оттенках лаванды"
              onChange={(e) => {
                setText(e.target.value);
                info('');
                fail('');
              }}
              onKeyDown={(e) => {
                if (e.ctrlKey && e.key === 'Enter') void generate();
              }}
            />
            <div className="flex flex-wrap gap-2">
              {examples.map(([name, value]) => (
                <button
                  key={name}
                  disabled={busy}
                  className={'rounded-full py-1.5 px-3 text-xs ' + idle}
                  onClick={() => {
                    setText(value);
                    fail('');
                    info('');
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-white/55">
              {mode === 'offline'
                ? 'Разбор по ключевым словам. Название можно указать в кавычках.'
                : model
                  ? 'Описание будет отправлено настроенному серверу Ollama · ' + model
                  : 'Сначала выберите Ollama и модель в настройках Luma AI.'}
            </p>
            <button
              className="w-full flex gap-2 items-center justify-center py-3 rounded-xl font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-50"
              disabled={!busy && (!text.trim() || (mode === 'ollama' && !model))}
              onClick={() => (busy ? worker.current?.abort() : void generate())}
            >
              <Sparkles size={16} />
              {busy ? 'Остановить' : 'Собрать макет'}
            </button>
            {(error || status) && (
              <div role="status" className={'text-xs ' + (error ? 'text-rose-300' : 'text-teal-300')}>
                {error || status}
              </div>
            )}
            <fieldset disabled={busy}>
              <legend className="text-xs font-semibold text-white/75 mb-2">Показатели · до четырёх</legend>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(metrics) as Metric[]).map((key) => {
                  const active = recipe.metrics.includes(key);
                  const Icon = icons[key];
                  return (
                    <button
                      key={key}
                      className={
                        'flex items-center text-left gap-2 rounded-xl px-3 py-2 text-xs disabled:opacity-50 ' +
                        (active ? selected : idle)
                      }
                      aria-pressed={active}
                      onClick={() =>
                        patch({ metrics: active ? recipe.metrics.filter((m) => m !== key) : [...recipe.metrics, key] })
                      }
                      disabled={active ? recipe.metrics.length === 1 : recipe.metrics.length === 4}
                    >
                      <Icon size={14} />
                      {metrics[key]}
                      {active && <Check size={12} className="ml-auto" />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="flex flex-col gap-4 p-6 bg-[#191829]">
            <div className="flex justify-between text-xs text-white/65">
              <span>Предпросмотр</span>
              <span>{recipe.wide ? 'Широкий' : 'Обычный'}</span>
            </div>
            <div
              className="flex items-center justify-center rounded-2xl min-h-[214px] border border-white/5"
              style={{
                background:
                  'radial-gradient(ellipse at 70% 45%,#44346c70,transparent 70%),radial-gradient(#ffffff15 1px,transparent 1px) 0 0 / 14px 14px',
              }}
            >
              <div
                className="overflow-hidden rounded-[22px] shadow-xl ring-1 ring-white/15"
                style={{ width: recipe.wide ? '93%' : '74%', height: recipe.metrics.length > 2 ? 184 : 134 }}
              >
                <StudioCard recipe={recipe} live={live} now={now} />
              </div>
            </div>
            <label className="text-xs text-white/75">
              Название
              <input
                value={recipe.title}
                maxLength={36}
                disabled={busy}
                onChange={(e) => patch({ title: e.target.value })}
                className="block w-full mt-2 px-3 py-2.5 text-sm bg-black/20 border border-white/10 rounded-xl text-white"
              />
            </label>
            <div className="flex items-center justify-between text-xs text-white/75">
              <span>{palettes[recipe.palette][0]}</span>
              <div className="flex gap-2.5">
                {(Object.keys(palettes) as Palette[]).map((p) => (
                  <button
                    disabled={busy}
                    key={p}
                    aria-label={palettes[p][0]}
                    title={palettes[p][0]}
                    onClick={() => patch({ palette: p })}
                    className={
                      'rounded-full w-6 h-6 flex justify-center items-center ' +
                      (recipe.palette === p ? 'ring-2 ring-offset-2 ring-offset-[#191829] ring-white' : '')
                    }
                    style={{ background: 'linear-gradient(145deg,' + palettes[p][1] + ',' + palettes[p][2] + ')' }}
                  >
                    {recipe.palette === p && <Check size={13} />}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <label>
                <input
                  disabled={busy}
                  type="checkbox"
                  className="accent-violet-500 mr-2"
                  checked={recipe.wide}
                  onChange={(e) => patch({ wide: e.target.checked })}
                />
                Широкий
              </label>
              {recipe.metrics.includes('time') && (
                <label>
                  <input
                    disabled={busy}
                    className="accent-violet-500 mr-2"
                    type="checkbox"
                    checked={recipe.seconds}
                    onChange={(e) => patch({ seconds: e.target.checked })}
                  />
                  Секунды
                </label>
              )}
              {recipe.metrics.includes('countdown') && (
                <label>
                  Событие{' '}
                  <input
                    type="date"
                    disabled={busy}
                    className="bg-black/20 [color-scheme:dark]"
                    value={recipe.deadline}
                    onChange={(e) => patch({ deadline: e.target.value })}
                  />
                </label>
              )}
            </div>
            <div className="mt-auto">
              {placementError && (
                <p role="alert" className="mb-2 text-xs text-rose-300">
                  {placementError}
                </p>
              )}
              <button
                disabled={!canSave}
                className="rounded-xl w-full py-3 flex items-center justify-center gap-2 font-semibold bg-white text-[#241d3b] disabled:opacity-50 hover:bg-violet-100"
                onClick={() => save(widgetSpec(recipe, initial?.id))}
              >
                {initial ? 'Сохранить изменения' : 'На рабочий стол'} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
