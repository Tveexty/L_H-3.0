import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  Bell,
  Bluetooth,
  Download,
  Gamepad2,
  HardDrive,
  Hourglass,
  Layers,
  Music,
  Phone,
  RotateCcw,
  Sliders,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_ISLAND_V2_CONFIG,
  type IslandAnimPreset,
  type IslandGestureAction,
  type IslandV2Config,
} from './types';

// ==================== LUMA OS BETA H26.12.2: DYNAMIC ISLAND 2.0 SETTINGS STUDIO ====================
// Full Arusaky/Dynamic-Island- v1.7.4 configuration panel:
// - Precision 0.5px geometry sliders (X offset, top margin, idle W/H, activity scale, corner radius down to 0px)
// - 4 Spring Physics presets (Как Фрукт, Пружина, Плавно, Без анимации) + Duration & Elasticity sliders
// - 2 Chassis Materials (Classic Pitch Black w/ static/accent/album border + Liquid Glass w/ blur & cursor sheen)
// - Music style (square/circle cover, Классика/Волны, lrclib.net synced lyrics), Idle mode, Gesture mapping
// - Interactive Live Demo Triggers to test every card, Dual Bubble, Event Toast, Call & Inline Reply immediately!

interface DynamicIslandSettingsPanelProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
}

const LOCAL_CFG_KEY = 'luma_dynamic_island_v2_cfg_h26122';

const GESTURE_OPTIONS: { value: IslandGestureAction; label: string }[] = [
  { value: 'expand', label: 'Раскрыть / свернуть карточку' },
  { value: 'play_pause', label: 'Пауза / Воспроизведение' },
  { value: 'next_track', label: 'Следующий трек' },
  { value: 'screenshot', label: 'Скриншот без острова' },
  { value: 'open_app', label: 'Открыть настройки / приложение' },
];

export const DynamicIslandSettingsPanel: React.FC<DynamicIslandSettingsPanelProps> = ({
  surfaceCls,
  btnCls,
  mutedCls,
}) => {
  const [cfg, setCfg] = useState<IslandV2Config>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_CFG_KEY) || 'null');
      if (saved) return { ...DEFAULT_ISLAND_V2_CONFIG, ...saved };
    } catch {
      // ignore
    }
    return DEFAULT_ISLAND_V2_CONFIG;
  });

  const [statusBarMode, setStatusBarMode] = useState<'always' | 'hover' | 'hidden'>(() => {
    try {
      const m = localStorage.getItem('luma_top_statusbar_mode_v1');
      if (m === 'hover' || m === 'hidden' || m === 'always') return m;
    } catch {
      // ignore
    }
    return 'always';
  });

  useEffect(() => {
    const onBarMode = (ev: Event) => {
      const m = (ev as CustomEvent)?.detail;
      if (m === 'always' || m === 'hover' || m === 'hidden') setStatusBarMode(m);
    };
    window.addEventListener('luma-top-statusbar-mode-changed', onBarMode);
    return () => window.removeEventListener('luma-top-statusbar-mode-changed', onBarMode);
  }, []);

  const changeStatusBarMode = (mode: 'always' | 'hover' | 'hidden') => {
    setStatusBarMode(mode);
    try {
      localStorage.setItem('luma_top_statusbar_mode_v1', mode);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent('luma-top-statusbar-mode-changed', { detail: mode }));
  };

  useEffect(() => {
    fetch('/api/kernel/island/v2/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d?.config) setCfg((prev) => ({ ...prev, ...d.config }));
      })
      .catch(() => {});
  }, []);

  const patch = (nextPart: Partial<IslandV2Config>) => {
    setCfg((prev) => {
      const next = { ...prev, ...nextPart };
      try {
        localStorage.setItem(LOCAL_CFG_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      void fetch('/api/kernel/island/v2/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {});
      window.dispatchEvent(new CustomEvent('luma-island-v2-config-changed', { detail: next }));
      return next;
    });
  };

  const fireDemo = (detail: Record<string, unknown>) => {
    window.dispatchEvent(new CustomEvent('luma-island-v2-demo', { detail }));
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Master Toggle */}
      <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-black flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 text-fuchsia-400" />
              <span>Dynamic Island 2.0</span>
              <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/40 text-[10px] font-mono font-bold">
                BETA H26.12.4 · LumaCore-RS 4.0 (Rust)
              </span>
            </div>
            <div className={`text-[11px] mt-0.5 ${mutedCls}`}>
              Полноценный интерактивный Rust Win32-оверлей поверх всех окон, Баннер трека, Караоке-подсветка текущего слова песни, Живая движущаяся волна и физика 60–240 FPS.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => patch(DEFAULT_ISLAND_V2_CONFIG)}
              className={`px-2.5 py-1.5 rounded-xl border font-semibold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}
              title="Сбросить все параметры острова"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Сброс
            </button>
            <button
              type="button"
              onClick={() => patch({ enabled: !cfg.enabled })}
              className={`px-3.5 py-1.5 rounded-xl font-black cursor-pointer transition ${
                cfg.enabled ? 'bg-emerald-500 text-white' : 'bg-zinc-600/40 text-zinc-300'
              }`}
            >
              {cfg.enabled ? 'ВКЛЮЧЁН' : 'ВЫКЛЮЧЕН'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => patch({ native_overlay_enabled: !cfg.native_overlay_enabled })}
            className={`p-2.5 rounded-xl border text-left cursor-pointer ${
              cfg.native_overlay_enabled ? 'border-sky-500/60 bg-sky-500/10' : btnCls
            }`}
          >
            <div className="font-bold">Поверх всех окон (Rust Win32)</div>
            <div className={`text-[10px] ${mutedCls}`}>
              {cfg.native_overlay_enabled
                ? 'Полноценная карточка, кнопки, обложка и караоке поверх любых программ'
                : 'Только внутри Luma OS'}
            </div>
          </button>
          <button
            type="button"
            onClick={() => patch({ game_auto_hide: !cfg.game_auto_hide })}
            className={`p-2.5 rounded-xl border text-left cursor-pointer ${
              cfg.game_auto_hide ? 'border-emerald-500/60 bg-emerald-500/10' : btnCls
            }`}
          >
            <div className="font-bold flex items-center gap-1">
              <Gamepad2 className="w-3.5 h-3.5 text-emerald-400" /> Игровой режим (автоскрытие)
            </div>
            <div className={`text-[10px] ${mutedCls}`}>
              {cfg.game_auto_hide ? 'Скрывается в полноэкранных играх' : 'Всегда видим'} · <kbd>Ctrl+Shift+I</kbd>
            </div>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('luma-island-v2-toggle-hide'))}
            className={`p-2.5 rounded-xl border text-left cursor-pointer ${btnCls}`}
          >
            <div className="font-bold">Скрыть / Показать сейчас</div>
            <div className={`text-[10px] ${mutedCls}`}>Временное скрытие (горячая клавиша Ctrl+Shift+I)</div>
          </button>
        </div>

        {/* Top Status Bar Visibility Mode Quick Control */}
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">Верхняя строка состояния (Status Bar)</span>
            <span className={`text-[10px] ${mutedCls}`}>Чтобы не перекрывать Dynamic Island 2.0</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['always', 'Всегда видна'],
                ['hover', 'При наведении'],
                ['hidden', 'Всегда скрыта'],
              ] as ['always' | 'hover' | 'hidden', string][]
            ).map(([mId, lbl]) => (
              <button
                key={mId}
                type="button"
                onClick={() => changeStatusBarMode(mId)}
                className={`py-1.5 px-2.5 rounded-xl border font-bold cursor-pointer transition ${
                  statusBarMode === mId ? 'border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-200' : btnCls
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Sandbox / Demo Triggers */}
      <div className={`p-4 rounded-2xl border space-y-2.5 ${surfaceCls}`}>
        <div className="font-extrabold flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-sky-400" /> Живая проверка карточек и «Второго пузыря» (Dual Activity)
          </span>
          <button
            type="button"
            onClick={() => fireDemo({ type: 'clear_demos' })}
            className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" /> Очистить демо
          </button>
        </div>
        <div className={`text-[11px] ${mutedCls}`}>
          Нажмите «Музыка» + «Таймер 15с», чтобы сразу увидеть <b>Второй пузырь с отрывающейся каплей</b> и красную пульсацию последних 10 секунд!
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => fireDemo({ type: 'music', title: 'Blinding Lights', artist: 'The Weeknd', color: '#f43f5e' })}
            className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Music className="w-3.5 h-3.5" /> Музыка + Текст
          </button>
          <button
            type="button"
            onClick={() => fireDemo({ type: 'timer', sec: 15 })}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Hourglass className="w-3.5 h-3.5" /> Таймер 15с
          </button>
          <button
            type="button"
            onClick={() => fireDemo({ type: 'stopwatch' })}
            className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Timer className="w-3.5 h-3.5" /> Секундомер
          </button>
          <button
            type="button"
            onClick={() => fireDemo({ type: 'alarm' })}
            className="px-3 py-1.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <AlarmClock className="w-3.5 h-3.5" /> Будильник (Дуга сна)
          </button>
          <button
            type="button"
            onClick={() =>
              void fetch('/api/kernel/island/v2/notifications/simulate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  app: 'Telegram',
                  sender: 'Даниил',
                  body: 'Как тебе новый Dynamic Island 2.0 с Liquid Glass в H26.12.2?',
                }),
              })
            }
            className="px-3 py-1.5 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" /> Уведомление + Ответ
          </button>
          <button
            type="button"
            onClick={() =>
              void fetch('/api/kernel/island/v2/call/simulate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ app: 'Discord', caller: 'Команда Luma OS' }),
              })
            }
            className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Phone className="w-3.5 h-3.5" /> Входящий звонок
          </button>
          <button
            type="button"
            onClick={() => fireDemo({ type: 'download' })}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Загрузка
          </button>
          <button
            type="button"
            onClick={() =>
              fireDemo({
                type: 'event',
                kind: 'bt_connect',
                title: 'AirPods Pro 2 подключены',
                subtitle: 'Bluetooth LE Audio',
                percent: 94,
                accent: '#38bdf8',
              })
            }
            className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bluetooth className="w-3.5 h-3.5" /> Bluetooth 94%
          </button>
          <button
            type="button"
            onClick={() =>
              fireDemo({
                type: 'event',
                kind: 'usb_in',
                title: 'Подключён USB-накопитель',
                subtitle: 'Диск E: · Samsung T7',
                percent: -1,
                accent: '#10b981',
              })
            }
            className="px-3 py-1.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5" /> USB Событие
          </button>
        </div>
      </div>

      {/* 1. Materials: Classic Pitch Black vs Liquid Glass */}
      <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
        <div className="font-extrabold">Материал корпуса и обводка</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => patch({ material: 'pitch_black' })}
            className={`p-3 rounded-xl border text-left cursor-pointer ${
              cfg.material === 'pitch_black' ? 'border-sky-500 bg-sky-500/15 ring-1 ring-sky-500/40' : btnCls
            }`}
          >
            <div className="font-black">1. Classic Pitch Black (#0A0A0C)</div>
            <div className={`text-[10.5px] mt-0.5 ${mutedCls}`}>
              Глубокий чёрный корпус, мягкая тень и динамическая обводка (статичный цвет / акцент / цвет обложки трека).
            </div>
          </button>
          <button
            type="button"
            onClick={() => patch({ material: 'liquid_glass' })}
            className={`p-3 rounded-xl border text-left cursor-pointer ${
              cfg.material === 'liquid_glass' ? 'border-fuchsia-500 bg-fuchsia-500/15 ring-1 ring-fuchsia-500/40' : btnCls
            }`}
          >
            <div className="font-black">2. Liquid Glass (Acrylic / Mica)</div>
            <div className={`text-[10.5px] mt-0.5 ${mutedCls}`}>
              Матовое стекло с размытием фона, внутренней стеклянной кромкой и цветным бликом, следующим за курсором.
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <div className="space-y-1">
            <div className={mutedCls}>Цвет обводки / блика</div>
            <div className="flex gap-1">
              {(
                [
                  ['album', 'Обложка'],
                  ['accent', 'Система'],
                  ['static', 'Свой'],
                ] as const
              ).map(([m, l]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => patch({ border_mode: m })}
                  className={`flex-1 py-1.5 rounded-lg border font-bold cursor-pointer ${
                    cfg.border_mode === m ? 'bg-[var(--luma-accent)] border-[var(--luma-accent)] text-white' : btnCls
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between">
              <span className={mutedCls}>Толщина обводки</span>
              <span className="font-mono font-bold">{cfg.border_width.toFixed(1)} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              step={0.5}
              value={cfg.border_width}
              onChange={(e) => patch({ border_width: Number(e.target.value) })}
              className="w-full accent-[var(--luma-accent)] cursor-pointer"
            />
          </div>

          {cfg.material === 'liquid_glass' ? (
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className={mutedCls}>Размытие Liquid Glass</span>
                <span className="font-mono font-bold">{cfg.glass_blur_px} px</span>
              </div>
              <input
                type="range"
                min={8}
                max={44}
                step={1}
                value={cfg.glass_blur_px}
                onChange={(e) => patch({ glass_blur_px: Number(e.target.value) })}
                className="w-full accent-fuchsia-500 cursor-pointer"
              />
            </div>
          ) : (
            <div className="space-y-1">
              <div className={mutedCls}>Статичный цвет обводки</div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={cfg.border_color}
                  onChange={(e) => patch({ border_color: e.target.value, border_mode: 'static' })}
                  className="w-8 h-7 rounded cursor-pointer border-0 bg-transparent"
                />
                <span className="font-mono font-bold">{cfg.border_color}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. Spring Physics & Animation Presets */}
      <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
        <div className="font-extrabold">Физика анимаций (60+ FPS · Жидкое раскрытие)</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              ['fruit', 'Как Фрукт', 'Упругое желе + overshoot'],
              ['spring', 'Пружина', 'Классический spring'],
              ['smooth', 'Плавно', 'Cubic-bezier ease-out'],
              ['none', 'Без анимации', 'Мгновенно'],
            ] as [IslandAnimPreset, string, string][]
          ).map(([id, label, desc]) => (
            <button
              key={id}
              type="button"
              onClick={() => patch({ anim_preset: id })}
              className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                cfg.anim_preset === id ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)]' : btnCls
              }`}
            >
              <div className="font-bold">{label}</div>
              <div className={`text-[10px] ${mutedCls}`}>{desc}</div>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex justify-between">
              <span className={mutedCls}>Длительность анимации</span>
              <span className="font-mono font-bold">{cfg.anim_duration.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={cfg.anim_duration}
              onChange={(e) => patch({ anim_duration: Number(e.target.value) })}
              className="w-full accent-[var(--luma-accent)] cursor-pointer"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between">
              <span className={mutedCls}>Упругость (Elasticity / Bounce)</span>
              <span className="font-mono font-bold">{Math.round(cfg.anim_elasticity)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={cfg.anim_elasticity}
              onChange={(e) => patch({ anim_elasticity: Number(e.target.value) })}
              className="w-full accent-[var(--luma-accent)] cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* 3. Precision 0.5px Geometry Tuning */}
      <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
        <div className="font-extrabold flex items-center gap-1.5">
          <Sliders className="w-4 h-4 text-sky-400" /> Точная настройка геометрии (шаг 0.5 px)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { label: 'Смещение по X', key: 'offset_x' as const, min: -400, max: 400, step: 0.5, unit: 'px' },
            { label: 'Отступ сверху', key: 'top_margin' as const, min: 0, max: 120, step: 0.5, unit: 'px' },
            { label: 'Ширина в покое', key: 'idle_width' as const, min: 96, max: 260, step: 0.5, unit: 'px' },
            { label: 'Высота в покое', key: 'idle_height' as const, min: 26, max: 52, step: 0.5, unit: 'px' },
            { label: 'Коэфф. расширения', key: 'activity_scale' as const, min: 0.85, max: 1.35, step: 0.05, unit: '×' },
            { label: 'Скругление углов (до 0 px)', key: 'corner_radius' as const, min: 0, max: 36, step: 0.5, unit: 'px' },
          ].map((s) => (
            <div key={s.key} className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className={mutedCls}>{s.label}</span>
                <span className="font-mono font-bold">
                  {Number(cfg[s.key]).toFixed(s.step === 0.05 ? 2 : 1)} {s.unit}
                </span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={Number(cfg[s.key])}
                onChange={(e) => patch({ [s.key]: Number(e.target.value) } as Partial<IslandV2Config>)}
                className="w-full accent-[var(--luma-accent)] cursor-pointer"
              />
            </div>
          ))}
        </div>
      </div>

      {/* 4. Music, Idle Mode & Gestures */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
          <div className="font-extrabold">Музыка, Баннер трека, Караоке-текст и Волна</div>
          <div className="space-y-2">
            <div className="space-y-1">
              <div className={mutedCls}>Стиль плеера в раскрытом виде</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['classic', 'Классика'],
                    ['waves', 'Винил-Волны'],
                    ['flow_wave', 'Живая волна'],
                  ] as const
                ).map(([st, lbl]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => patch({ expanded_music_style: st })}
                    className={`py-1.5 px-2 rounded-lg border font-bold cursor-pointer ${
                      cfg.expanded_music_style === st
                        ? 'bg-[var(--luma-accent)] text-white border-[var(--luma-accent)]'
                        : btnCls
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className={mutedCls}>Форма обложки в компактной капсуле</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['square', 'circle'] as const).map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => patch({ cover_shape: sh })}
                    className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                      cfg.cover_shape === sh ? 'bg-[var(--luma-accent)] text-white border-[var(--luma-accent)]' : btnCls
                    }`}
                  >
                    {sh === 'square' ? 'Квадрат' : 'Круг'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => patch({ track_banner_enabled: !cfg.track_banner_enabled })}
              className={`w-full p-2.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                cfg.track_banner_enabled ? 'border-fuchsia-500/50 bg-fuchsia-500/10' : btnCls
              }`}
            >
              <div className="text-left">
                <div className="font-bold">Баннер работающего трека в плеере</div>
                <div className={`text-[10px] ${mutedCls}`}>Панорамный баннер обложки «Сейчас играет» и бейдж плеера</div>
              </div>
              <span className="font-mono font-bold text-fuchsia-300 shrink-0">
                {cfg.track_banner_enabled ? 'ВКЛ' : 'ВЫКЛ'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => patch({ wave_seekbar_enabled: !cfg.wave_seekbar_enabled })}
              className={`w-full p-2.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                cfg.wave_seekbar_enabled ? 'border-sky-500/50 bg-sky-500/10' : btnCls
              }`}
            >
              <div className="text-left">
                <div className="font-bold">Движущаяся волна вместо плоской линии</div>
                <div className={`text-[10px] ${mutedCls}`}>Живая 60 FPS звуковая волна прогресса трека с перемоткой</div>
              </div>
              <span className="font-mono font-bold text-sky-300 shrink-0">
                {cfg.wave_seekbar_enabled ? 'ВКЛ' : 'ВЫКЛ'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => patch({ lyrics_enabled: !cfg.lyrics_enabled })}
              className={`w-full p-2.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                cfg.lyrics_enabled ? 'border-emerald-500/50 bg-emerald-500/10' : btnCls
              }`}
            >
              <div className="text-left">
                <div className="font-bold">Синхронный текст песен (lrclib.net)</div>
                <div className={`text-[10px] ${mutedCls}`}>Автозагрузка синхронных текстов LRC по треку</div>
              </div>
              <span className="font-mono font-bold text-emerald-400 shrink-0">
                {cfg.lyrics_enabled ? 'ВКЛ' : 'ВЫКЛ'}
              </span>
            </button>

            {cfg.lyrics_enabled && (
              <button
                type="button"
                onClick={() => patch({ lyrics_word_highlight: !cfg.lyrics_word_highlight })}
                className={`w-full p-2.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                  cfg.lyrics_word_highlight ? 'border-amber-500/50 bg-amber-500/10' : btnCls
                }`}
              >
                <div className="text-left">
                  <div className="font-bold">Караоке-подсветка текущего слова</div>
                  <div className={`text-[10px] ${mutedCls}`}>Высвечивает, где и на каком именно слове сейчас поётся песня</div>
                </div>
                <span className="font-mono font-bold text-amber-300 shrink-0">
                  {cfg.lyrics_word_highlight ? 'ВКЛ' : 'ВЫКЛ'}
                </span>
              </button>
            )}
          </div>

          <div className="space-y-1">
            <div className={mutedCls}>Отображение пустого острова (Idle)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
              {(
                [
                  ['clock', 'Часы'],
                  ['network', 'Сеть ↓/↑'],
                  ['dot', 'Точка'],
                  ['autohide', 'Автоскрытие'],
                ] as const
              ).map(([m, l]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => patch({ idle_display: m })}
                  className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                    cfg.idle_display === m ? 'bg-[var(--luma-accent)] text-white border-[var(--luma-accent)]' : btnCls
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
          <div className="font-extrabold">Управление и жесты (мышь + тачпад)</div>
          {(
            [
              ['click_action', 'Одиночный клик'],
              ['double_click_action', 'Двойной клик'],
              ['long_press_action', 'Долгое нажатие'],
            ] as const
          ).map(([field, label]) => (
            <div key={field} className="flex items-center justify-between gap-2">
              <span className={mutedCls}>{label}</span>
              <select
                value={cfg[field]}
                onChange={(e) => patch({ [field]: e.target.value as IslandGestureAction })}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold outline-none ${btnCls}`}
              >
                {GESTURE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-slate-900 text-white">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <div className={`p-2.5 rounded-xl border text-[10.5px] leading-relaxed ${btnCls} ${mutedCls}`}>
            <b>Свайпы:</b> потяните вниз — раскрыть карточку · свайп вверх — свернуть / убрать уведомление · толчок влево/вправо — переключить трек.
          </div>
        </div>
      </div>
    </div>
  );
};
