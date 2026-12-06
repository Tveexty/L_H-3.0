import React, { useEffect, useState } from 'react';
import { Clock, Eye, MapPin, Move, Sliders, Sparkles } from 'lucide-react';

export type WallpaperClockStyleId =
  | 'minimal'
  | 'liquid-glass'
  | 'neon-horizon'
  | 'editorial-serif'
  | 'analog-chrono'
  | 'split-stack';

export type WallpaperClockAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface WallpaperClockConfig {
  enabled: boolean;
  style: WallpaperClockStyleId;
  anchor: WallpaperClockAnchor;
  posX: number; // 5..95 (%)
  posY: number; // 8..88 (%)
  scale: number; // 0.6..1.8
  opacity: number; // 25..100 (%)
  showSeconds: boolean;
  showDate: boolean;
  customColor: string; // '' = auto adaptive
}

export const DEFAULT_WALLPAPER_CLOCK_CONFIG: WallpaperClockConfig = {
  enabled: false,
  style: 'liquid-glass',
  anchor: 'top-center',
  posX: 50,
  posY: 22,
  scale: 1.0,
  opacity: 90,
  showSeconds: false,
  showDate: true,
  customColor: '',
};

export const WALLPAPER_CLOCK_STYLES: {
  id: WallpaperClockStyleId;
  name: string;
  subtitle: string;
}[] = [
  { id: 'minimal', name: 'Minimal Ultra', subtitle: 'Тонкая современная типографика' },
  { id: 'liquid-glass', name: 'Liquid Glass 3D', subtitle: 'Полупрозрачный объёмный блик' },
  { id: 'neon-horizon', name: 'Horizon Неон', subtitle: 'Градиентное свечение и шкала секунд' },
  { id: 'editorial-serif', name: 'Editorial Классика', subtitle: 'Крупный дизайнерский Serif' },
  { id: 'analog-chrono', name: 'Аналоговый Хронограф', subtitle: 'Циферблат прямо на обоях' },
  { id: 'split-stack', name: 'Вертикальный Стек', subtitle: 'Огромные двухстрочные часы HH/MM' },
];

export const WALLPAPER_CLOCK_ANCHORS: {
  id: WallpaperClockAnchor;
  label: string;
  x: number;
  y: number;
}[] = [
  { id: 'top-left', label: 'Сверху слева', x: 16, y: 18 },
  { id: 'top-center', label: 'Сверху по центру', x: 50, y: 18 },
  { id: 'top-right', label: 'Сверху справа', x: 84, y: 18 },
  { id: 'center-left', label: 'По центру слева', x: 18, y: 48 },
  { id: 'center', label: 'Центр экрана', x: 50, y: 46 },
  { id: 'center-right', label: 'По центру справа', x: 82, y: 48 },
  { id: 'bottom-left', label: 'Снизу слева', x: 18, y: 76 },
  { id: 'bottom-center', label: 'Снизу по центру', x: 50, y: 76 },
  { id: 'bottom-right', label: 'Снизу справа', x: 82, y: 76 },
];

/**
 * Renders the clock DIRECTLY inside the wallpaper layer (strictly behind icons, folders, widgets, and windows).
 * Non-interactive (`pointer-events-none`) so it behaves as a native part of the desktop wallpaper, NOT a widget.
 */
export const LumaWallpaperClock: React.FC<{
  config: WallpaperClockConfig;
  isDark: boolean;
  accentHex?: string;
  previewMode?: boolean;
}> = ({ config, isDark, accentHex = '#38bdf8', previewMode = false }) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!config.enabled && !previewMode) return;
    const ms = config.showSeconds || config.style === 'analog-chrono' || config.style === 'neon-horizon' ? 1000 : 15000;
    const id = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(id);
  }, [config.enabled, config.showSeconds, config.style, previewMode]);

  if (!config.enabled && !previewMode) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const dateLabel = now.toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const datePretty = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);

  const scale = Math.max(0.55, Math.min(1.9, config.scale || 1)) * (previewMode ? 0.42 : 1);
  const opacity = Math.max(0.2, Math.min(1, (config.opacity ?? 90) / 100));
  const posX = Math.max(5, Math.min(95, config.posX ?? 50));
  const posY = Math.max(8, Math.min(88, config.posY ?? 22));
  const baseColor = config.customColor || (isDark ? '#f8fafc' : '#0f172a');

  const secDeg = now.getSeconds() * 6;
  const minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
  const hrDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;

  const renderClockBody = () => {
    switch (config.style) {
      case 'minimal':
        return (
          <div className="flex flex-col items-center text-center">
            <div
              className="font-extralight tracking-[-0.04em] leading-none tabular-nums"
              style={{
                fontSize: '112px',
                color: baseColor,
                textShadow: isDark ? '0 8px 36px rgba(0,0,0,0.45)' : '0 4px 24px rgba(255,255,255,0.65)',
              }}
            >
              {hh}:{mm}
              {config.showSeconds && <span className="text-[46px] font-light opacity-70 ml-2">{ss}</span>}
            </div>
            {config.showDate && (
              <div
                className="mt-2 text-[19px] font-medium tracking-[0.14em] uppercase opacity-80"
                style={{ color: baseColor, textShadow: '0 2px 14px rgba(0,0,0,0.4)' }}
              >
                {datePretty}
              </div>
            )}
          </div>
        );

      case 'liquid-glass':
        return (
          <div className="flex flex-col items-center text-center">
            <div
              className="font-black tracking-[-0.05em] leading-none tabular-nums"
              style={{
                fontSize: '132px',
                backgroundImage: config.customColor
                  ? `linear-gradient(180deg, ${config.customColor} 0%, ${config.customColor}66 100%)`
                  : isDark
                  ? 'linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(226,232,240,0.62) 56%, rgba(148,163,184,0.28) 100%)'
                  : 'linear-gradient(180deg, rgba(15,23,42,0.92) 0%, rgba(51,65,85,0.55) 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: isDark
                  ? 'drop-shadow(0 14px 32px rgba(0,0,0,0.42)) drop-shadow(0 1px 0 rgba(255,255,255,0.35))'
                  : 'drop-shadow(0 10px 24px rgba(255,255,255,0.55))',
              }}
            >
              {hh}:{mm}
              {config.showSeconds && <span className="text-[52px] font-bold ml-2 opacity-80">{ss}</span>}
            </div>
            {config.showDate && (
              <div
                className="mt-2 px-5 py-1.5 rounded-full text-[16px] font-semibold tracking-wide backdrop-blur-md border"
                style={{
                  color: baseColor,
                  backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.45)',
                  borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.14)',
                }}
              >
                {datePretty}
              </div>
            )}
          </div>
        );

      case 'neon-horizon':
        return (
          <div className="flex flex-col items-center text-center">
            <div
              className="font-extrabold tracking-[0.04em] leading-none tabular-nums"
              style={{
                fontSize: '116px',
                backgroundImage: `linear-gradient(115deg, ${config.customColor || accentHex} 0%, #c084fc 52%, #f472b6 100%)`,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: `drop-shadow(0 0 26px ${config.customColor || accentHex}88)`,
              }}
            >
              {hh}:{mm}
              {config.showSeconds && <span className="text-[48px] ml-2">{ss}</span>}
            </div>
            <div className="w-64 h-1 rounded-full overflow-hidden mt-3 bg-white/15">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${(now.getSeconds() / 60) * 100}%`,
                  background: `linear-gradient(90deg, ${config.customColor || accentHex}, #ec4899)`,
                }}
              />
            </div>
            {config.showDate && (
              <div className="mt-2.5 text-[15px] font-mono tracking-[0.22em] uppercase" style={{ color: baseColor }}>
                {datePretty}
              </div>
            )}
          </div>
        );

      case 'editorial-serif':
        return (
          <div className="flex flex-col items-center text-center">
            {config.showDate && (
              <div
                className="mb-1 text-[17px] italic tracking-widest opacity-85"
                style={{ fontFamily: 'Georgia, Cambria, serif', color: baseColor }}
              >
                {datePretty}
              </div>
            )}
            <div
              className="leading-none tabular-nums"
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontSize: '134px',
                fontWeight: 400,
                letterSpacing: '-0.03em',
                color: baseColor,
                textShadow: isDark ? '0 12px 44px rgba(0,0,0,0.5)' : '0 8px 26px rgba(255,255,255,0.55)',
              }}
            >
              {hh}
              <span className="opacity-55 mx-1">:</span>
              {mm}
              {config.showSeconds && <span className="text-[48px] opacity-65 ml-2">{ss}</span>}
            </div>
          </div>
        );

      case 'analog-chrono':
        return (
          <div className="flex flex-col items-center text-center">
            <svg width="196" height="196" viewBox="0 0 200 200" className="drop-shadow-[0_12px_28px_rgba(0,0,0,0.45)]">
              <circle
                cx="100"
                cy="100"
                r="92"
                fill={isDark ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.26)'}
                stroke={baseColor}
                strokeOpacity="0.45"
                strokeWidth="2.5"
              />
              {Array.from({ length: 12 }).map((_, i) => {
                const a = (i * 30 * Math.PI) / 180;
                const r1 = i % 3 === 0 ? 74 : 80;
                const r2 = 88;
                return (
                  <line
                    key={i}
                    x1={100 + r1 * Math.sin(a)}
                    y1={100 - r1 * Math.cos(a)}
                    x2={100 + r2 * Math.sin(a)}
                    y2={100 - r2 * Math.cos(a)}
                    stroke={baseColor}
                    strokeWidth={i % 3 === 0 ? 3.2 : 1.6}
                    strokeLinecap="round"
                    strokeOpacity={i % 3 === 0 ? 0.95 : 0.55}
                  />
                );
              })}
              <line
                x1="100"
                y1="100"
                x2={100 + 48 * Math.sin((hrDeg * Math.PI) / 180)}
                y2={100 - 48 * Math.cos((hrDeg * Math.PI) / 180)}
                stroke={baseColor}
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <line
                x1="100"
                y1="100"
                x2={100 + 68 * Math.sin((minDeg * Math.PI) / 180)}
                y2={100 - 68 * Math.cos((minDeg * Math.PI) / 180)}
                stroke={baseColor}
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              {config.showSeconds && (
                <line
                  x1="100"
                  y1="112"
                  x2={100 + 76 * Math.sin((secDeg * Math.PI) / 180)}
                  y2={100 - 76 * Math.cos((secDeg * Math.PI) / 180)}
                  stroke={config.customColor || accentHex}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              )}
              <circle cx="100" cy="100" r="5" fill={config.customColor || accentHex} />
            </svg>
            {config.showDate && (
              <div
                className="mt-2.5 text-[16px] font-semibold tracking-[0.14em] uppercase"
                style={{ color: baseColor, textShadow: '0 2px 14px rgba(0,0,0,0.45)' }}
              >
                {datePretty} · {hh}:{mm}
              </div>
            )}
          </div>
        );

      case 'split-stack':
        return (
          <div className="flex flex-col items-center text-center leading-none">
            <div
              className="font-black tracking-[-0.06em] tabular-nums"
              style={{
                fontSize: '126px',
                lineHeight: 0.86,
                color: baseColor,
                textShadow: isDark ? '0 14px 36px rgba(0,0,0,0.45)' : '0 8px 24px rgba(255,255,255,0.55)',
              }}
            >
              {hh}
            </div>
            <div
              className="font-black tracking-[-0.06em] tabular-nums"
              style={{
                fontSize: '126px',
                lineHeight: 0.86,
                color: config.customColor || accentHex,
                opacity: 0.9,
                textShadow: isDark ? '0 14px 36px rgba(0,0,0,0.45)' : '0 8px 24px rgba(255,255,255,0.55)',
              }}
            >
              {mm}
            </div>
            {config.showSeconds && (
              <div className="mt-1.5 text-[24px] font-mono font-bold opacity-75" style={{ color: baseColor }}>
                :{ss}
              </div>
            )}
            {config.showDate && (
              <div
                className="mt-3 text-[15px] font-bold tracking-[0.18em] uppercase opacity-80"
                style={{ color: baseColor }}
              >
                {datePretty}
              </div>
            )}
          </div>
        );
    }
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-hidden z-[2]"
    >
      <div
        style={{
          position: 'absolute',
          left: `${posX}%`,
          top: `${posY}%`,
          transform: `translate(-50%, -50%) scale(${scale})`,
          opacity,
          transformOrigin: 'center center',
          transition: 'left 220ms ease, top 220ms ease, transform 200ms ease, opacity 200ms ease',
        }}
      >
        {renderClockBody()}
      </div>
    </div>
  );
};

/**
 * Dedicated Settings panel card for configuring the Wallpaper-Embedded Clock (styles, 9-point anchor, X/Y sliders, scale & opacity).
 */
export const LumaWallpaperClockSettingsCard: React.FC<{
  config: WallpaperClockConfig;
  onChange: (next: WallpaperClockConfig) => void;
  isDark: boolean;
  wallpaperImageUrl?: string;
  accentHex?: string;
}> = ({ config, onChange, isDark, wallpaperImageUrl, accentHex = '#38bdf8' }) => {
  const cardCls = isDark
    ? 'bg-zinc-900/70 border-white/10 text-zinc-100'
    : 'bg-white/90 border-zinc-200 text-zinc-900';

  const patch = (p: Partial<WallpaperClockConfig>) => onChange({ ...config, ...p });

  return (
    <div className={`rounded-2xl border p-4 space-y-4 ${cardCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow">
            <Clock className="w-4 h-4" />
          </span>
          <div>
            <div className="text-sm font-extrabold flex items-center gap-2">
              Часы прямо в обоях
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400">
                Не виджет · 2.0.2
              </span>
            </div>
            <div className="text-[11px] opacity-65">
              Встраиваются напрямую в слой обоев позади всех иконок, папок и виджетов · 6 стилей и любое местоположение
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => patch({ enabled: !config.enabled })}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            config.enabled
              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25'
              : isDark
              ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              : 'bg-zinc-200 text-zinc-800 hover:bg-zinc-300'
          }`}
        >
          {config.enabled ? 'Включено' : 'Включить'}
        </button>
      </div>

      {/* Live interactive miniature wallpaper preview */}
      <div
        className="relative w-full h-44 rounded-xl overflow-hidden border border-white/10"
        style={{
          backgroundImage: wallpaperImageUrl
            ? `url(${wallpaperImageUrl})`
            : 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0c4a6e 100%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="absolute inset-0 bg-black/25" />
        <LumaWallpaperClock
          config={{ ...config, enabled: true }}
          isDark={true}
          accentHex={accentHex}
          previewMode={true}
        />
        <div className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur text-[10px] text-white/85 flex items-center gap-1.5">
          <Eye className="w-3 h-3 text-sky-400" />
          Предпросмотр слоя обоев · X {config.posX}% · Y {config.posY}%
        </div>
      </div>

      {/* 6 Clock Versions */}
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider opacity-65 mb-2 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          Выберите версию часов (6 стилей)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {WALLPAPER_CLOCK_STYLES.map((st) => {
            const active = config.style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => patch({ style: st.id, enabled: true })}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-500/15 ring-1 ring-sky-500/50'
                    : isDark
                    ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                    : 'border-zinc-200 bg-zinc-50 hover:bg-zinc-100'
                }`}
              >
                <div className="text-xs font-bold">{st.name}</div>
                <div className="text-[10px] opacity-65 mt-0.5 leading-snug">{st.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 9-point Anchor Position Selector + Fine X/Y Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-65 mb-2 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-amber-400" />
            Быстрая позиция на экране
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {WALLPAPER_CLOCK_ANCHORS.map((anc) => {
              const active = config.anchor === anc.id && Math.abs(config.posX - anc.x) <= 3 && Math.abs(config.posY - anc.y) <= 3;
              return (
                <button
                  key={anc.id}
                  type="button"
                  onClick={() => patch({ anchor: anc.id, posX: anc.x, posY: anc.y, enabled: true })}
                  className={`py-2 px-1.5 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                    active
                      ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                      : isDark
                      ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                      : 'border-zinc-200 bg-zinc-50 hover:bg-zinc-100'
                  }`}
                >
                  {anc.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-65 flex items-center gap-1.5">
            <Move className="w-3.5 h-3.5 text-emerald-400" />
            Точное положение и размер
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span>Горизонталь (X)</span>
              <span className="font-mono font-bold">{config.posX}%</span>
            </div>
            <input
              type="range"
              min={8}
              max={92}
              value={config.posX}
              onChange={(e) => patch({ posX: Number(e.target.value), enabled: true })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span>Вертикаль (Y)</span>
              <span className="font-mono font-bold">{config.posY}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={86}
              value={config.posY}
              onChange={(e) => patch({ posY: Number(e.target.value), enabled: true })}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>Размер</span>
                <span className="font-mono font-bold">{Math.round(config.scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={60}
                max={170}
                value={Math.round(config.scale * 100)}
                onChange={(e) => patch({ scale: Number(e.target.value) / 100 })}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span>Прозрачность</span>
                <span className="font-mono font-bold">{config.opacity}%</span>
              </div>
              <input
                type="range"
                min={25}
                max={100}
                value={config.opacity}
                onChange={(e) => patch({ opacity: Number(e.target.value) })}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Extra Toggles & Color */}
      <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
        <button
          type="button"
          onClick={() => patch({ showDate: !config.showDate })}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
            config.showDate ? 'border-sky-500/50 bg-sky-500/15 text-sky-400' : 'border-white/10 opacity-70'
          }`}
        >
          Дата: {config.showDate ? 'Вкл' : 'Выкл'}
        </button>
        <button
          type="button"
          onClick={() => patch({ showSeconds: !config.showSeconds })}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
            config.showSeconds ? 'border-sky-500/50 bg-sky-500/15 text-sky-400' : 'border-white/10 opacity-70'
          }`}
        >
          Секунды: {config.showSeconds ? 'Вкл' : 'Выкл'}
        </button>
        <div className="flex items-center gap-1.5 ml-auto text-xs">
          <Sliders className="w-3.5 h-3.5 opacity-60" />
          <span className="opacity-70">Цвет:</span>
          {['', '#ffffff', '#38bdf8', '#a855f7', '#fbbf24', '#34d399', '#f43f5e'].map((clr) => (
            <button
              key={clr || 'auto'}
              type="button"
              onClick={() => patch({ customColor: clr })}
              title={clr || 'Авто'}
              className={`w-5 h-5 rounded-full border cursor-pointer ${
                config.customColor === clr ? 'ring-2 ring-sky-400 scale-110' : 'border-white/30'
              }`}
              style={{
                background: clr || 'conic-gradient(#fff, #38bdf8, #a855f7, #fff)',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
