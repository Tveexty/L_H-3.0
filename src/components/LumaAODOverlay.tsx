import React, { useEffect, useState } from 'react';
import { BatteryCharging, Bell, Music2 } from 'lucide-react';

export type AODStyle = 'digital' | 'analog' | 'cosmos' | 'custom';

export interface LumaAODConfig {
  enabled: boolean;
  idleMinutes: 1 | 3 | 5 | 15;
  style: AODStyle;
  showNotifications: boolean;
  showMedia: boolean;
  showBattery: boolean;
  wakeOnMouse: boolean;
  scheduleOnly: boolean;
  scheduleFrom: string;
  scheduleTo: string;
  burnInShift: boolean;
  customMediaUrl: string;
}

export const AOD_STORAGE_KEY = 'luma_aod_config_20';

export function loadAODConfig(): LumaAODConfig {
  const def: LumaAODConfig = {
    enabled: false,
    idleMinutes: 5,
    style: 'cosmos',
    showNotifications: true,
    showMedia: true,
    showBattery: true,
    wakeOnMouse: true,
    scheduleOnly: false,
    scheduleFrom: '22:00',
    scheduleTo: '07:00',
    burnInShift: true,
    customMediaUrl: '',
  };
  try {
    const raw = JSON.parse(localStorage.getItem(AOD_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') return { ...def, ...raw };
  } catch {
    /* fallback */
  }
  return def;
}

export function saveAODConfig(cfg: LumaAODConfig): void {
  try {
    localStorage.setItem(AOD_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

export interface LumaAODOverlayProps {
  active: boolean;
  config: LumaAODConfig;
  batteryPercent: number;
  batteryCharging: boolean;
  notifCount: number;
  mediaTitle: string;
  onWake: () => void;
}

export const LumaAODOverlay: React.FC<LumaAODOverlayProps> = ({
  active,
  config,
  batteryPercent,
  batteryCharging,
  notifCount,
  mediaTitle,
  onWake,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [shift, setShift] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!active) return;
    const tId = window.setInterval(() => setNow(new Date()), 1000);
    // OLED Burn-in protection: gently shift elements every 45s
    const sId = window.setInterval(() => {
      if (!config.burnInShift) return;
      setShift({
        x: Math.round((Math.random() - 0.5) * 44),
        y: Math.round((Math.random() - 0.5) * 32),
      });
    }, 45000);
    return () => {
      window.clearInterval(tId);
      window.clearInterval(sId);
    };
  }, [active, config.burnInShift]);

  if (!active) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const dateStr = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const hourDeg = ((now.getHours() % 12) + now.getMinutes() / 60) * 30;
  const minDeg = now.getMinutes() * 6;

  return (
    <div
      onClick={onWake}
      onMouseMove={() => config.wakeOnMouse && onWake()}
      onKeyDown={onWake}
      tabIndex={0}
      className="fixed inset-0 z-[990] bg-black text-white flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer"
    >
      {/* Subtle Cosmic Arc for 'cosmos' style */}
      {config.style === 'cosmos' && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-[-45vh] h-[75vh] rounded-[50%] opacity-40"
          style={{
            background: 'radial-gradient(ellipse at top, rgba(56,189,248,0.45), rgba(10,36,99,0.22) 38%, transparent 70%)',
            boxShadow: '0 -2px 42px rgba(96, 200, 255, 0.35)',
          }}
        />
      )}

      {config.style === 'custom' && config.customMediaUrl && (
        <img
          src={config.customMediaUrl}
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35"
        />
      )}

      <div
        style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}
        className="relative z-10 flex flex-col items-center gap-5 transition-transform duration-1000"
      >
        {config.style === 'analog' ? (
          <div className="w-48 h-48 rounded-full border-2 border-white/25 relative flex items-center justify-center">
            <div
              className="absolute w-1.5 h-14 bg-white rounded-full origin-bottom bottom-1/2"
              style={{ transform: `rotate(${hourDeg}deg)` }}
            />
            <div
              className="absolute w-1 h-20 bg-sky-400 rounded-full origin-bottom bottom-1/2"
              style={{ transform: `rotate(${minDeg}deg)` }}
            />
            <div className="w-3 h-3 rounded-full bg-white" />
          </div>
        ) : (
          <div className="text-[96px] font-extralight tracking-tight leading-none tabular-nums">
            {hh}
            <span className="text-sky-400 animate-pulse">:</span>
            {mm}
          </div>
        )}

        <div className="text-base font-medium opacity-70 capitalize">{dateStr}</div>

        {/* Status Indicators Row */}
        <div className="flex items-center gap-4 pt-3 text-xs opacity-75">
          {config.showBattery && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06]">
              <BatteryCharging className={`w-3.5 h-3.5 ${batteryCharging ? 'text-emerald-400' : 'text-zinc-300'}`} />
              {batteryPercent}%
            </span>
          )}
          {config.showNotifications && notifCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06]">
              <Bell className="w-3.5 h-3.5 text-sky-400" />
              {notifCount}
            </span>
          )}
          {config.showMedia && mediaTitle && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] max-w-[220px] truncate">
              <Music2 className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span className="truncate">{mediaTitle}</span>
            </span>
          )}
        </div>
      </div>

      <div className="absolute bottom-6 text-[11px] opacity-35">
        Luma Always-On Display · {config.wakeOnMouse ? 'Пошевелите мышью или нажмите для пробуждения' : 'Нажмите для пробуждения'}
      </div>
    </div>
  );
};
