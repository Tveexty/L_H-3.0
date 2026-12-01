import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CloudSun,
  Cpu,
  HardDrive,
  Lock,
  Moon,
  Move,
  Palette,
  RotateCcw,
  Sparkles,
  StickyNote,
  Sun,
  Sunrise,
  Sunset,
  Unlock,
} from 'lucide-react';
import type { LiveSystemTelemetry } from '../data/launcherData';

export type DayCycleMode = 'auto' | 'dawn' | 'day' | 'sunset' | 'night' | 'off';
export type DayPhase = 'dawn' | 'day' | 'sunset' | 'night';
export type DepthWidgetId = 'clock' | 'weather' | 'monitor' | 'notes';
export type DepthWidgetSize = 'sm' | 'md' | 'lg';

export interface DepthWidgetState {
  id: DepthWidgetId;
  enabled: boolean;
  locked: boolean;
  size: DepthWidgetSize;
  x: number; // px from left
  y: number; // px from top
}

export interface DepthWidgetsConfig {
  dayCycleMode: DayCycleMode;
  dayCycleIntensity: number; // 0..100
  widgets: Record<DepthWidgetId, DepthWidgetState>;
  noteText: string;
}

export const DEPTH_CONFIG_STORAGE_KEY = 'luma_depth_widgets_daycycle_v19';

export function getDefaultDepthWidgetsConfig(): DepthWidgetsConfig {
  return {
    dayCycleMode: 'auto',
    dayCycleIntensity: 55,
    noteText: '• Luma OS 1.9: Alt+Space — Luma Quick Search\n• Win+V — Умный буфер обмена\n• Перетащите файлы к краю — Luma Shelf',
    widgets: {
      clock: { id: 'clock', enabled: false, locked: false, size: 'lg', x: 56, y: 64 },
      weather: { id: 'weather', enabled: false, locked: false, size: 'md', x: 56, y: 240 },
      monitor: { id: 'monitor', enabled: false, locked: false, size: 'md', x: 340, y: 240 },
      notes: { id: 'notes', enabled: false, locked: false, size: 'md', x: 56, y: 390 },
    },
  };
}

export function loadDepthWidgetsConfig(): DepthWidgetsConfig {
  const def = getDefaultDepthWidgetsConfig();
  try {
    const raw = JSON.parse(localStorage.getItem(DEPTH_CONFIG_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        dayCycleMode: raw.dayCycleMode || def.dayCycleMode,
        dayCycleIntensity: typeof raw.dayCycleIntensity === 'number' ? raw.dayCycleIntensity : def.dayCycleIntensity,
        noteText: typeof raw.noteText === 'string' ? raw.noteText : def.noteText,
        widgets: {
          clock: { ...def.widgets.clock, ...(raw.widgets?.clock || {}) },
          weather: { ...def.widgets.weather, ...(raw.widgets?.weather || {}) },
          monitor: { ...def.widgets.monitor, ...(raw.widgets?.monitor || {}) },
          notes: { ...def.widgets.notes, ...(raw.widgets?.notes || {}) },
        },
      };
    }
  } catch {
    /* fallback */
  }
  return def;
}

export function saveDepthWidgetsConfig(cfg: DepthWidgetsConfig): void {
  try {
    localStorage.setItem(DEPTH_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

export function resolveEffectiveDayPhase(mode: DayCycleMode, date = new Date()): DayPhase | null {
  if (mode === 'off') return null;
  if (mode !== 'auto') return mode;
  const h = date.getHours();
  if (h >= 5 && h < 9) return 'dawn';
  if (h >= 9 && h < 17) return 'day';
  if (h >= 17 && h < 21) return 'sunset';
  return 'night';
}

const PHASE_META: Record<
  DayPhase,
  {
    label: string;
    gradient: string;
    glow: string;
    accent: string;
    tempTint: string;
  }
> = {
  dawn: {
    label: 'Рассвет',
    gradient:
      'radial-gradient(ellipse 90% 60% at 22% 95%, rgba(251, 146, 60, 0.34) 0%, rgba(244, 114, 182, 0.20) 45%, rgba(56, 189, 248, 0.08) 100%)',
    glow: 'rgba(251, 146, 60, 0.28)',
    accent: '#fb923c',
    tempTint: 'linear-gradient(180deg, rgba(251,191,36,0.06) 0%, rgba(244,114,182,0.12) 100%)',
  },
  day: {
    label: 'День',
    gradient:
      'radial-gradient(ellipse 85% 55% at 78% 8%, rgba(56, 189, 248, 0.22) 0%, rgba(16, 185, 129, 0.08) 50%, rgba(255, 255, 255, 0.02) 100%)',
    glow: 'rgba(56, 189, 248, 0.22)',
    accent: '#38bdf8',
    tempTint: 'linear-gradient(180deg, rgba(125,211,252,0.07) 0%, rgba(16,185,129,0.03) 100%)',
  },
  sunset: {
    label: 'Закат',
    gradient:
      'radial-gradient(ellipse 95% 65% at 80% 92%, rgba(249, 115, 22, 0.36) 0%, rgba(168, 85, 247, 0.24) 52%, rgba(15, 23, 42, 0.14) 100%)',
    glow: 'rgba(249, 115, 22, 0.30)',
    accent: '#f97316',
    tempTint: 'linear-gradient(180deg, rgba(168,85,247,0.10) 0%, rgba(249,115,22,0.14) 100%)',
  },
  night: {
    label: 'Ночь',
    gradient:
      'radial-gradient(ellipse 85% 65% at 20% 10%, rgba(59, 130, 246, 0.20) 0%, rgba(99, 102, 241, 0.14) 45%, rgba(2, 6, 23, 0.38) 100%)',
    glow: 'rgba(99, 102, 241, 0.24)',
    accent: '#818cf8',
    tempTint: 'linear-gradient(180deg, rgba(2,6,23,0.28) 0%, rgba(15,23,42,0.18) 100%)',
  },
};

/**
 * GPU-accelerated atmospheric lighting layer that adapts seamlessly to time of day
 * over ANY existing static or live wallpaper without replacing user wallpapers.
 */
export const LumaDayCycleAtmosphere: React.FC<{
  mode: DayCycleMode;
  intensity: number;
}> = React.memo(({ mode, intensity }) => {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    if (mode !== 'auto') return;
    const id = window.setInterval(() => setTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [mode]);

  const phase = useMemo(() => resolveEffectiveDayPhase(mode, new Date(tick)), [mode, tick]);
  if (!phase || intensity <= 0) return null;
  const spec = PHASE_META[phase];
  const opacity = Math.max(0.08, Math.min(1, intensity / 100));

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[1] transition-all duration-1000"
      style={{ opacity }}
    >
      <div className="absolute inset-0" style={{ background: spec.gradient }} />
      <div className="absolute inset-0" style={{ background: spec.tempTint }} />
    </div>
  );
});

export interface LumaDepthWidgetsOverlayProps {
  config: DepthWidgetsConfig;
  onChangeConfig: (updater: (prev: DepthWidgetsConfig) => DepthWidgetsConfig) => void;
  isDark: boolean;
  liveSystem: LiveSystemTelemetry | null;
}

export const LumaDepthWidgetsOverlay: React.FC<LumaDepthWidgetsOverlayProps> = ({
  config,
  onChangeConfig,
  isDark,
  liveSystem,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [draggingId, setDraggingId] = useState<DepthWidgetId | null>(null);
  const dragMetaRef = useRef<{ id: DepthWidgetId; startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const anyEnabled = Object.values(config.widgets).some((w) => w.enabled);

  useEffect(() => {
    if (!anyEnabled) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [anyEnabled]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const dm = dragMetaRef.current;
      if (!dm) return;
      const nx = Math.max(12, Math.min(window.innerWidth - 180, dm.origX + (e.clientX - dm.startX)));
      const ny = Math.max(12, Math.min(window.innerHeight - 120, dm.origY + (e.clientY - dm.startY)));
      onChangeConfig((prev) => ({
        ...prev,
        widgets: {
          ...prev.widgets,
          [dm.id]: { ...prev.widgets[dm.id], x: Math.round(nx), y: Math.round(ny) },
        },
      }));
    };
    const onUp = () => {
      if (dragMetaRef.current) {
        dragMetaRef.current = null;
        setDraggingId(null);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [onChangeConfig]);

  if (!anyEnabled) return null;

  const phase = resolveEffectiveDayPhase(config.dayCycleMode, now) || 'day';
  const phaseSpec = PHASE_META[phase];

  const startWidgetDrag = (e: React.PointerEvent, w: DepthWidgetState) => {
    if (w.locked) return;
    if ((e.target as HTMLElement).closest('button, textarea, input')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    dragMetaRef.current = { id: w.id, startX: e.clientX, startY: e.clientY, origX: w.x, origY: w.y };
    setDraggingId(w.id);
  };

  const toggleLock = (id: DepthWidgetId) => {
    onChangeConfig((prev) => ({
      ...prev,
      widgets: {
        ...prev.widgets,
        [id]: { ...prev.widgets[id], locked: !prev.widgets[id].locked },
      },
    }));
  };

  const cycleSize = (id: DepthWidgetId) => {
    const order: DepthWidgetSize[] = ['sm', 'md', 'lg'];
    onChangeConfig((prev) => {
      const cur = prev.widgets[id].size;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      return {
        ...prev,
        widgets: {
          ...prev.widgets,
          [id]: { ...prev.widgets[id], size: next },
        },
      };
    });
  };

  const glassCardBase = isDark
    ? 'bg-zinc-950/38 border-white/16 text-white shadow-[0_20px_60px_rgba(0,0,0,0.45)]'
    : 'bg-white/48 border-white/60 text-zinc-900 shadow-[0_20px_50px_rgba(15,23,42,0.16)]';

  const cpuPct = Math.round(liveSystem?.cpu_percent ?? 12);
  const ramPct = Math.round(liveSystem?.ram_percent ?? 34);
  const ramUsed = (liveSystem?.ram_used_gb ?? 5.4).toFixed(1);
  const ramTotal = (liveSystem?.ram_total_gb ?? 16).toFixed(0);
  const primaryDisk = liveSystem?.disks?.[0];
  const ssdPct = primaryDisk ? Math.round(primaryDisk.percent ?? 45) : 45;
  const ssdFree = primaryDisk ? (primaryDisk.free_gb ?? 120).toFixed(0) : '120';
  const city = liveSystem?.location?.city || 'Москва';

  const timeStr = now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const secStr = now.toLocaleTimeString('ru-RU', { second: '2-digit' }).slice(-2);
  const dateStr = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

  const renderControls = (w: DepthWidgetState) => (
    <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          cycleSize(w.id);
        }}
        title="Размер виджета (S / M / L)"
        className="px-1.5 py-0.5 rounded-lg text-[9px] font-mono font-bold bg-black/35 hover:bg-black/55 text-white border border-white/15 cursor-pointer uppercase"
      >
        {w.size}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleLock(w.id);
        }}
        title={w.locked ? 'Открепить (разрешить перетаскивание)' : 'Зафиксировать позицию на рабочем столе'}
        className={`p-1 rounded-lg border cursor-pointer ${
          w.locked
            ? 'bg-emerald-500/80 border-emerald-300/60 text-white'
            : 'bg-black/35 hover:bg-black/55 border-white/15 text-white'
        }`}
      >
        {w.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
      </button>
    </div>
  );

  const wClock = config.widgets.clock;
  const wWeather = config.widgets.weather;
  const wMonitor = config.widgets.monitor;
  const wNotes = config.widgets.notes;

  return (
    <div className="pointer-events-none fixed inset-0 z-[12] overflow-hidden">
      {/* 1. Liquid Glass Depth Clock */}
      {wClock.enabled && (
        <div
          data-no-marquee="true"
          onPointerDown={(e) => startWidgetDrag(e, wClock)}
          style={{
            left: wClock.x,
            top: wClock.y,
            backdropFilter: 'blur(26px) saturate(165%)',
          }}
          className={`pointer-events-auto group fixed rounded-[28px] border transition-shadow select-none luma-glass-edge ${glassCardBase} ${
            wClock.locked ? 'cursor-default' : draggingId === 'clock' ? 'cursor-grabbing scale-[1.01]' : 'cursor-grab'
          } ${wClock.size === 'lg' ? 'px-7 py-5 min-w-[310px]' : wClock.size === 'md' ? 'px-5 py-4 min-w-[240px]' : 'px-4 py-3 min-w-[190px]'}`}
        >
          {renderControls(wClock)}
          <div className="flex items-baseline gap-2 leading-none">
            <span
              className={`font-black tracking-tight ${
                wClock.size === 'lg' ? 'text-7xl' : wClock.size === 'md' ? 'text-5xl' : 'text-4xl'
              }`}
              style={{
                textShadow: `0 8px 32px ${phaseSpec.glow}`,
              }}
            >
              {timeStr}
            </span>
            <span className="text-lg font-mono font-bold opacity-60">{secStr}</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold capitalize opacity-85">{dateStr}</span>
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-white/15"
              style={{ backgroundColor: phaseSpec.glow }}
            >
              {phaseSpec.label}
            </span>
          </div>
        </div>
      )}

      {/* 2. Liquid Glass Weather Widget */}
      {wWeather.enabled && (
        <div
          data-no-marquee="true"
          onPointerDown={(e) => startWidgetDrag(e, wWeather)}
          style={{
            left: wWeather.x,
            top: wWeather.y,
            backdropFilter: 'blur(24px) saturate(165%)',
          }}
          className={`pointer-events-auto group fixed rounded-[24px] border select-none luma-glass-edge ${glassCardBase} ${
            wWeather.locked ? 'cursor-default' : draggingId === 'weather' ? 'cursor-grabbing' : 'cursor-grab'
          } ${wWeather.size === 'lg' ? 'w-[290px] p-5' : wWeather.size === 'md' ? 'w-[245px] p-4' : 'w-[205px] p-3'}`}
        >
          {renderControls(wWeather)}
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider opacity-70">{city}</div>
              <div className={`font-black leading-tight mt-0.5 ${wWeather.size === 'lg' ? 'text-4xl' : 'text-3xl'}`}>
                {phase === 'night' ? '+11°' : phase === 'dawn' ? '+14°' : phase === 'sunset' ? '+18°' : '+21°'}
              </div>
              <div className="text-[11px] opacity-80 mt-0.5">
                {phase === 'night' ? 'Ясное небо' : phase === 'dawn' ? 'Лёгкая дымка' : phase === 'sunset' ? 'Тёплый вечер' : 'Малооблачно'}
              </div>
            </div>
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center border border-white/20"
              style={{ backgroundColor: phaseSpec.glow }}
            >
              {phase === 'night' ? (
                <Moon className="w-6 h-6" />
              ) : phase === 'dawn' ? (
                <Sunrise className="w-6 h-6" />
              ) : phase === 'sunset' ? (
                <Sunset className="w-6 h-6" />
              ) : (
                <CloudSun className="w-6 h-6" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Liquid Glass System Monitor (CPU / RAM / SSD) */}
      {wMonitor.enabled && (
        <div
          data-no-marquee="true"
          onPointerDown={(e) => startWidgetDrag(e, wMonitor)}
          style={{
            left: wMonitor.x,
            top: wMonitor.y,
            backdropFilter: 'blur(24px) saturate(165%)',
          }}
          className={`pointer-events-auto group fixed rounded-[24px] border select-none luma-glass-edge ${glassCardBase} ${
            wMonitor.locked ? 'cursor-default' : draggingId === 'monitor' ? 'cursor-grabbing' : 'cursor-grab'
          } ${wMonitor.size === 'lg' ? 'w-[320px] p-5' : wMonitor.size === 'md' ? 'w-[265px] p-4' : 'w-[225px] p-3'}`}
        >
          {renderControls(wMonitor)}
          <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-75 flex items-center gap-1.5 mb-2.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Монитор системы
          </div>
          <div className="space-y-2 text-xs">
            <div>
              <div className="flex justify-between font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 opacity-80">
                  <Cpu className="w-3 h-3 text-sky-400" /> CPU
                </span>
                <span className="font-bold">{cpuPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/12 overflow-hidden mt-1">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-500" style={{ width: `${Math.min(100, cpuPct)}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between font-mono text-[11px]">
                <span className="opacity-80">RAM ({ramUsed}/{ramTotal} ГБ)</span>
                <span className="font-bold">{ramPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/12 overflow-hidden mt-1">
                <div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-all duration-500" style={{ width: `${Math.min(100, ramPct)}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 opacity-80">
                  <HardDrive className="w-3 h-3 text-emerald-400" /> SSD ({ssdFree} ГБ своб.)
                </span>
                <span className="font-bold">{ssdPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/12 overflow-hidden mt-1">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-500" style={{ width: `${Math.min(100, ssdPct)}%` }} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Liquid Glass Quick Notes */}
      {wNotes.enabled && (
        <div
          data-no-marquee="true"
          onPointerDown={(e) => startWidgetDrag(e, wNotes)}
          style={{
            left: wNotes.x,
            top: wNotes.y,
            backdropFilter: 'blur(24px) saturate(165%)',
          }}
          className={`pointer-events-auto group fixed rounded-[24px] border select-none luma-glass-edge ${glassCardBase} ${
            wNotes.locked ? 'cursor-default' : draggingId === 'notes' ? 'cursor-grabbing' : 'cursor-grab'
          } ${wNotes.size === 'lg' ? 'w-[340px] p-5' : wNotes.size === 'md' ? 'w-[280px] p-4' : 'w-[235px] p-3'}`}
        >
          {renderControls(wNotes)}
          <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-75 flex items-center gap-1.5 mb-2">
            <StickyNote className="w-3.5 h-3.5 text-amber-400" />
            Быстрые заметки
          </div>
          <textarea
            value={config.noteText}
            onChange={(e) =>
              onChangeConfig((prev) => ({
                ...prev,
                noteText: e.target.value,
              }))
            }
            rows={wNotes.size === 'lg' ? 6 : wNotes.size === 'md' ? 4 : 3}
            placeholder="Запишите идею или задачу..."
            className={`w-full resize-none rounded-xl px-2.5 py-2 text-xs leading-relaxed outline-none border ${
              isDark
                ? 'bg-black/25 border-white/10 text-white placeholder:text-white/40'
                : 'bg-white/45 border-black/10 text-zinc-900 placeholder:text-zinc-500'
            }`}
          />
        </div>
      )}
    </div>
  );
};

export interface LumaDayCycleAndDepthSettingsCardProps {
  config: DepthWidgetsConfig;
  onChangeConfig: (updater: (prev: DepthWidgetsConfig) => DepthWidgetsConfig) => void;
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
}

export const LumaDayCycleAndDepthSettingsCard: React.FC<LumaDayCycleAndDepthSettingsCardProps> = ({
  config,
  onChangeConfig,
  surfaceCls,
  btnCls,
  mutedCls,
}) => {
  const modes: { id: DayCycleMode; label: string; icon: React.ReactNode }[] = [
    { id: 'auto', label: 'Авто (время)', icon: <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> },
    { id: 'dawn', label: 'Рассвет', icon: <Sunrise className="w-3.5 h-3.5 text-amber-400" /> },
    { id: 'day', label: 'День', icon: <Sun className="w-3.5 h-3.5 text-sky-400" /> },
    { id: 'sunset', label: 'Закат', icon: <Sunset className="w-3.5 h-3.5 text-orange-400" /> },
    { id: 'night', label: 'Ночь', icon: <Moon className="w-3.5 h-3.5 text-indigo-400" /> },
    { id: 'off', label: 'Выкл', icon: <Palette className="w-3.5 h-3.5 opacity-60" /> },
  ];

  const widgetDefs: { id: DepthWidgetId; title: string; desc: string }[] = [
    { id: 'clock', title: 'Крупные часы с датой', desc: 'Минималистичная типографика Liquid Glass' },
    { id: 'weather', title: 'Погода', desc: 'Температура, город и фаза дня' },
    { id: 'monitor', title: 'Монитор CPU / RAM / SSD', desc: 'Живые стеклянные шкалы нагрузки' },
    { id: 'notes', title: 'Быстрые заметки', desc: 'Прозрачный блокнот прямо на столе' },
  ];

  return (
    <div className={`p-4 rounded-2xl border space-y-4 ${surfaceCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold flex items-center gap-2">
            <Sunrise className="w-4 h-4 text-amber-400" />
            Динамический цикл дня и Виджеты глубины (Liquid Glass · 1.9)
          </div>
          <div className={`text-xs ${mutedCls}`}>
            Атмосферное освещение поверх любых обоев и свободно перемещаемые стеклянные виджеты с фиксацией позиции
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChangeConfig(() => getDefaultDepthWidgetsConfig())}
          className={`px-2.5 py-1.5 rounded-xl border text-xs inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Сбросить позиции
        </button>
      </div>

      {/* Day cycle selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold">Освещение «Цикл дня» поверх обоев</span>
          <span className={`font-mono text-[11px] ${mutedCls}`}>Интенсивность: {config.dayCycleIntensity}%</span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-xs">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeConfig((prev) => ({ ...prev, dayCycleMode: m.id }))}
              className={`px-2.5 py-2 rounded-xl border font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                config.dayCycleMode === m.id
                  ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)] ring-1 ring-[var(--luma-accent)]'
                  : btnCls
              }`}
            >
              {m.icon}
              <span>{m.label}</span>
            </button>
          ))}
        </div>
        {config.dayCycleMode !== 'off' && (
          <input
            type="range"
            min={10}
            max={100}
            value={config.dayCycleIntensity}
            onChange={(e) =>
              onChangeConfig((prev) => ({ ...prev, dayCycleIntensity: Number(e.target.value) }))
            }
            className="w-full accent-[var(--luma-accent)]"
          />
        )}
      </div>

      {/* 4 Liquid Glass Depth Widgets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        {widgetDefs.map((d) => {
          const st = config.widgets[d.id];
          return (
            <div
              key={d.id}
              className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                st.enabled ? 'border-[var(--luma-accent)]/60 bg-[var(--luma-accent-soft)]' : btnCls
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold truncate">{d.title}</div>
                <div className={`text-[11px] truncate ${mutedCls}`}>{d.desc}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {st.enabled && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        widgets: {
                          ...prev.widgets,
                          [d.id]: { ...prev.widgets[d.id], locked: !prev.widgets[d.id].locked },
                        },
                      }))
                    }
                    title={st.locked ? 'Зафиксирован' : 'Свободное перемещение'}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      st.locked ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : btnCls
                    }`}
                  >
                    {st.locked ? <Lock className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig((prev) => ({
                      ...prev,
                      widgets: {
                        ...prev.widgets,
                        [d.id]: { ...prev.widgets[d.id], enabled: !prev.widgets[d.id].enabled },
                      },
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    st.enabled
                      ? 'bg-[var(--luma-accent)] text-white'
                      : 'bg-white/10 hover:bg-white/15 border border-white/15'
                  }`}
                >
                  {st.enabled ? 'Вкл' : 'Добавить'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
