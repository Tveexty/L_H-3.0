import React from 'react';
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  BatteryLow,
  Bell,
  Bluetooth,
  Download,
  HardDrive,
  Hourglass,
  Mic,
  MicOff,
  Moon,
  Music,
  Phone,
  PhoneOff,
  Timer as TimerIcon,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type {
  IslandActivityDescriptor,
  IslandAlarmState,
  IslandCallState,
  IslandDownloadItem,
  IslandMediaSnapshot,
  IslandNotificationItem,
  IslandStopwatchState,
  IslandSystemEventItem,
  IslandTelemetryMini,
  IslandTimerState,
  IslandV2Config,
} from './types';

// ==================== LUMA OS BETA H26.12.2: COMPACT VIEWS + DETACHED SECOND BUBBLE ====================

export function formatTimerMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatStopwatchShort(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatSpeedCompact(mbps: number): string {
  if (mbps >= 1) return `${mbps.toFixed(1)} МБ/с`;
  const kbps = Math.max(0, Math.round(mbps * 1024));
  return `${kbps} КБ/с`;
}

// Smooth 60 FPS dominant-color audio equalizer (CSS keyframes driven on GPU compositor)
const EqualizerBars: React.FC<{ color: string; playing: boolean; compact?: boolean }> = ({
  color,
  playing,
  compact = false,
}) => (
  <div className={`flex items-end ${compact ? 'gap-[2px] h-3' : 'gap-[2.5px] h-3.5'} shrink-0`} aria-label="Equalizer">
    {[0, 0.14, 0.28, 0.08, 0.22].map((delay, i) => (
      <span
        key={i}
        style={{
          backgroundColor: color,
          animationDelay: `${delay}s`,
          animationDuration: `${0.52 + (i % 3) * 0.14}s`,
          height: playing ? '100%' : '30%',
          opacity: playing ? 1 : 0.45,
        }}
        className={`w-[2.5px] rounded-full transition-all ${playing ? 'luma-wave-bar' : ''}`}
      />
    ))}
  </div>
);

const MiniFlowWave: React.FC<{ color: string; playing: boolean }> = ({ color, playing }) => {
  const [phase, setPhase] = React.useState(0);
  React.useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((p) => (p + dt * 6.2) % (Math.PI * 20));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const pts: string[] = [];
  const w = 32;
  const mid = 8;
  const amp = playing ? 4.4 : 1.3;
  for (let x = 0; x <= w; x += 2) {
    const nx = x / w;
    const env = Math.sin(nx * Math.PI);
    const y = mid + Math.sin(nx * 9.5 - phase) * amp * env + Math.sin(nx * 17 + phase * 0.7) * (amp * 0.32) * env;
    pts.push(`${x === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }

  return (
    <svg width={w} height={16} className="shrink-0 overflow-visible" aria-label="Live Audio Wave">
      <path
        d={pts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 5px ${color}88)` }}
      />
    </svg>
  );
};

interface CompactViewProps {
  primary: IslandActivityDescriptor;
  config: IslandV2Config;
  media: IslandMediaSnapshot;
  trackBannerFlash?: boolean;
  notification: IslandNotificationItem | null;
  call: IslandCallState;
  download: IslandDownloadItem | null;
  activeEvent: IslandSystemEventItem | null;
  timer: IslandTimerState;
  stopwatch: IslandStopwatchState;
  alarm: IslandAlarmState;
  telemetry: IslandTelemetryMini;
  now: Date;
  onCallAction: (action: 'accept' | 'reject' | 'end') => void;
}

export const IslandCompactContent: React.FC<CompactViewProps> = ({
  primary,
  config,
  media,
  trackBannerFlash = false,
  notification,
  call,
  download,
  activeEvent,
  timer,
  stopwatch,
  alarm,
  telemetry,
  now,
  onCallAction,
}) => {
  // 1. INCOMING / ACTIVE CALL
  if (primary.kind === 'call' && call.active) {
    return (
      <div className="w-full h-full px-2.5 flex items-center justify-between gap-2 text-white select-none">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0 relative">
            <Phone className="w-3.5 h-3.5 text-white animate-pulse" />
            <span className="absolute inset-0 rounded-full ring-2 ring-emerald-400/50 animate-ping" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] font-bold truncate">{call.caller || call.app}</div>
            <div className="text-[9px] text-emerald-300/90 truncate">
              {call.state === 'active' ? 'Разговор идёт' : call.app || 'Звонок'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
          {call.state !== 'active' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCallAction('accept');
              }}
              title="Принять звонок"
              className="w-6 h-6 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center cursor-pointer transition-transform active:scale-90"
            >
              <Phone className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCallAction(call.state === 'active' ? 'end' : 'reject');
            }}
            title={call.state === 'active' ? 'Завершить' : 'Отклонить'}
            className="w-6 h-6 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center cursor-pointer transition-transform active:scale-90"
          >
            <PhoneOff className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  // 2. URGENT TIMER (<= 10 sec red) OR REGULAR TIMER
  if ((primary.kind === 'timer_urgent' || primary.kind === 'timer') && timer.active) {
    const isRed = timer.finished || timer.remainingSec <= 10;
    return (
      <div className="w-full h-full px-3 flex items-center justify-between gap-2 text-white select-none">
        <div className="flex items-center gap-1.5">
          <Hourglass
            className={`w-3.5 h-3.5 shrink-0 ${isRed ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`}
          />
          <span className={`text-[10.5px] font-semibold ${isRed ? 'text-rose-300' : 'text-amber-200/90'}`}>
            {timer.finished ? 'Готово!' : 'Таймер'}
          </span>
        </div>
        <span
          className={`text-[13px] font-mono font-black tabular-nums ${
            isRed ? 'text-rose-400 animate-pulse' : 'text-amber-300'
          }`}
        >
          {formatTimerMMSS(timer.remainingSec)}
        </span>
      </div>
    );
  }

  // 3. SHORT SYSTEM EVENT TOAST
  if (primary.kind === 'event_toast' && activeEvent) {
    const acc = activeEvent.accent_hex || '#38bdf8';
    const renderEvIcon = () => {
      switch (activeEvent.kind) {
        case 'charge_on':
        case 'charge_off':
          return <BatteryCharging className="w-3.5 h-3.5" style={{ color: acc }} />;
        case 'battery_low':
          return <BatteryLow className="w-3.5 h-3.5 text-rose-400" />;
        case 'bt_connect':
        case 'bt_disconnect':
          return <Bluetooth className="w-3.5 h-3.5" style={{ color: acc }} />;
        case 'usb_in':
        case 'usb_out':
          return <HardDrive className="w-3.5 h-3.5" style={{ color: acc }} />;
        case 'wifi':
          return <Wifi className="w-3.5 h-3.5" style={{ color: acc }} />;
        case 'mute':
          return <VolumeX className="w-3.5 h-3.5" style={{ color: acc }} />;
        case 'volume':
          return <Volume2 className="w-3.5 h-3.5" style={{ color: acc }} />;
        case 'mic':
          return activeEvent.percent === 0 ? (
            <MicOff className="w-3.5 h-3.5 text-rose-400" />
          ) : (
            <Mic className="w-3.5 h-3.5 text-emerald-400" />
          );
        case 'dnd':
          return <Moon className="w-3.5 h-3.5" style={{ color: acc }} />;
        default:
          return <Bell className="w-3.5 h-3.5" style={{ color: acc }} />;
      }
    };
    return (
      <div className="w-full h-full px-3 flex items-center justify-between gap-2.5 text-white select-none">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center shrink-0">
            {renderEvIcon()}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] font-bold truncate">{activeEvent.title}</div>
            {activeEvent.subtitle && (
              <div className="text-[9px] text-white/65 truncate">{activeEvent.subtitle}</div>
            )}
          </div>
        </div>
        {activeEvent.percent >= 0 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-11 h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{ width: `${Math.min(100, Math.max(0, activeEvent.percent))}%`, backgroundColor: acc }}
              />
            </div>
            <span className="text-[10px] font-mono font-bold tabular-nums" style={{ color: acc }}>
              {activeEvent.percent}%
            </span>
          </div>
        )}
      </div>
    );
  }

  // 4. NOTIFICATION
  if (primary.kind === 'notification' && notification) {
    return (
      <div className="w-full h-full px-2.5 flex items-center justify-between gap-2 text-white select-none">
        <div className="flex items-center gap-2 min-w-0">
          {notification.avatar ? (
            <img
              src={notification.avatar}
              alt=""
              className="w-6 h-6 rounded-full object-cover shrink-0 border border-white/20"
            />
          ) : (
            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-[10px] font-black shrink-0">
              {(notification.sender || notification.app || 'N').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 leading-tight">
            <div className="text-[10.5px] font-bold truncate flex items-center gap-1">
              <span className="truncate">{notification.sender || notification.title}</span>
              <span className="text-[9px] text-sky-400 font-semibold shrink-0">{notification.app}</span>
            </div>
            <div className="text-[9.5px] text-white/70 truncate">{notification.body}</div>
          </div>
        </div>
        <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0 animate-pulse" />
      </div>
    );
  }

  // 5. DOWNLOAD / NETWORK TRANSFER
  if (primary.kind === 'download' && download) {
    const r = 8;
    const circ = 2 * Math.PI * r;
    const dash = circ - (circ * Math.min(100, Math.max(0, download.percent))) / 100;
    return (
      <div className="w-full h-full px-3 flex items-center justify-between gap-2 text-white select-none">
        <div className="flex items-center gap-2 min-w-0">
          <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-[11px] font-semibold truncate">{download.label}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10.5px] font-mono font-bold text-sky-300 tabular-nums">{download.percent}%</span>
          <svg width="20" height="20" className="-rotate-90">
            <circle cx="10" cy="10" r={r} stroke="rgba(255,255,255,0.16)" strokeWidth="2.4" fill="none" />
            <circle
              cx="10"
              cy="10"
              r={r}
              stroke="#38bdf8"
              strokeWidth="2.4"
              fill="none"
              strokeDasharray={circ}
              strokeDashoffset={dash}
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    );
  }

  // 6. MUSIC (GSMTC): Track Banner backdrop + square/circle cover + Moving Wave or 60 FPS equalizer
  if (primary.kind === 'music' && media.available) {
    const dom = media.dominant_hex || '#38bdf8';
    const isCircle = config.cover_shape === 'circle';
    if (config.track_banner_enabled && trackBannerFlash) {
      return (
        <div className="relative flex items-center gap-3 w-full h-full px-3 text-white overflow-hidden" role="status" aria-live="polite"
          style={{background: 'linear-gradient(120deg,' + dom + '66,#090a0d)'}}>
          {media.thumbnail_base64 && <img src={media.thumbnail_base64} alt="" className="absolute inset-0 w-full h-full object-cover blur-xl opacity-40"/>}
          <div className="absolute inset-0 bg-gradient-to-r from-black/20 via-black/60 to-black/70"/>
          <div className={'relative shrink-0 overflow-hidden shadow-lg grid place-items-center w-12 h-12 ring-1 ring-white/20 ' + (isCircle ? 'rounded-full' : 'rounded-xl')}>
            {media.thumbnail_base64 ? <img src={media.thumbnail_base64} alt="" className="w-full h-full object-cover"/> : <Music/>}
          </div>
          <div className="relative min-w-0 flex-1 leading-tight">
            <div className="text-[9px] font-semibold uppercase tracking-wider truncate text-white/75">{media.source_app || 'Сейчас играет'}</div>
            <div className="truncate text-sm font-bold my-0.5">{media.title}</div>
            <div className="truncate text-xs text-white/80">{media.artist}</div>
          </div>
          <div className="relative shrink-0"><MiniFlowWave color="#fff" playing={media.is_playing}/></div>
          {media.duration_sec > 0 && <div className="absolute bottom-0 left-0 h-0.5 bg-white/80" style={{width: Math.min(100, 100 * media.position_sec / media.duration_sec) + '%'}}/>}
        </div>
      );
    }
    const useWave = config.expanded_music_style === 'flow_wave' || config.wave_seekbar_enabled;
    return (
      <div className="w-full h-full px-2.5 flex items-center justify-between gap-2 text-white select-none relative overflow-hidden">
        {config.track_banner_enabled && (
          <div
            className="pointer-events-none absolute inset-0 opacity-30 transition-opacity duration-500"
            style={{
              background: `linear-gradient(90deg, ${dom}66 0%, rgba(10,10,12,0.15) 60%, ${dom}44 100%)`,
            }}
          />
        )}
        <div className="flex items-center gap-2 min-w-0 relative z-10">
          <div
            className={`w-6 h-6 overflow-hidden shrink-0 flex items-center justify-center border border-white/20 shadow-sm ${
              isCircle ? 'rounded-full' : 'rounded-md'
            }`}
            style={{ background: `linear-gradient(135deg, ${dom}, #0f172a)` }}
          >
            {media.thumbnail_base64 ? (
              <img src={media.thumbnail_base64} alt="" className="w-full h-full object-cover" />
            ) : (
              <Music className="w-3.5 h-3.5 text-white" />
            )}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] font-bold truncate">{media.title}</div>
            {media.artist && !trackBannerFlash && (
              <div className="text-[9px] text-white/60 truncate">{media.artist}</div>
            )}
          </div>
        </div>
        <div className="relative z-10 shrink-0">
          {useWave ? (
            <MiniFlowWave color={dom} playing={media.is_playing} />
          ) : (
            <EqualizerBars color={dom} playing={media.is_playing} compact />
          )}
        </div>
      </div>
    );
  }

  // 7. STOPWATCH
  if (primary.kind === 'stopwatch' && stopwatch.active) {
    return (
      <div className="w-full h-full px-3 flex items-center justify-between gap-2 text-white select-none">
        <div className="flex items-center gap-1.5">
          <TimerIcon className="w-3.5 h-3.5 text-sky-400" />
          <span className="text-[10.5px] font-semibold text-white/80">Секундомер</span>
        </div>
        <span className="text-[12px] font-mono font-bold text-sky-300 tabular-nums">
          {formatStopwatchShort(stopwatch.elapsedMs)}
        </span>
      </div>
    );
  }

  // 8. ALARM
  if (primary.kind === 'alarm' && (alarm.enabled || alarm.ringing)) {
    return (
      <div className="w-full h-full px-3 flex items-center justify-between gap-2 text-white select-none">
        <div className="flex items-center gap-1.5">
          <AlarmClock className={`w-3.5 h-3.5 ${alarm.ringing ? 'text-rose-400 animate-bounce' : 'text-violet-400'}`} />
          <span className="text-[10.5px] font-semibold text-violet-200">{alarm.ringing ? 'Будильник!' : 'Сон'}</span>
        </div>
        <span className="text-[12px] font-mono font-black tabular-nums text-violet-300">
          {String(alarm.hour).padStart(2, '0')}:{String(alarm.minute).padStart(2, '0')}
        </span>
      </div>
    );
  }

  // 9. IDLE (Clock / Network Speed / Dot)
  if (config.idle_display === 'network') {
    return (
      <div className="w-full h-full px-3 flex items-center justify-between gap-2 text-[10px] font-mono text-white/90 select-none">
        <span className="flex items-center gap-0.5 text-emerald-400 font-bold">
          <ArrowDown className="w-3 h-3" />
          {formatSpeedCompact(telemetry.net_down_mbps)}
        </span>
        <span className="flex items-center gap-0.5 text-sky-400 font-bold">
          <ArrowUp className="w-3 h-3" />
          {formatSpeedCompact(telemetry.net_up_mbps)}
        </span>
      </div>
    );
  }

  if (config.idle_display === 'dot') {
    return (
      <div className="w-full h-full px-3 flex items-center justify-center gap-2 select-none">
        <span className="w-2 h-2 rounded-full bg-emerald-400/90 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
        <span className="text-[10px] font-mono text-white/55 tracking-widest">LUMA</span>
      </div>
    );
  }

  return (
    <div className="w-full h-full px-3 flex items-center justify-between gap-2 text-white select-none">
      <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] shrink-0" />
      <span className="text-[12px] font-mono font-extrabold tabular-nums tracking-tight">
        {now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
      </span>
      <span className="text-[9.5px] font-mono text-white/55 truncate">
        {telemetry.battery_present ? `${telemetry.battery_percent}%` : `${Math.round(telemetry.cpu_percent)}%`}
      </span>
    </div>
  );
};

// ==================== DETACHED SECOND BUBBLE (DUAL ACTIVITY) ====================

interface SecondaryBubbleProps {
  secondary: IslandActivityDescriptor;
  media: IslandMediaSnapshot;
  timer: IslandTimerState;
  stopwatch: IslandStopwatchState;
  download: IslandDownloadItem | null;
}

export const IslandSecondaryBubbleContent: React.FC<SecondaryBubbleProps> = ({
  secondary,
  media,
  timer,
  stopwatch,
  download,
}) => {
  if (secondary.kind === 'music') {
    const dom = media.dominant_hex || '#38bdf8';
    return (
      <div className="w-full h-full flex items-center justify-center relative overflow-hidden rounded-full">
        {media.thumbnail_base64 ? (
          <img src={media.thumbnail_base64} alt="" className="w-full h-full object-cover opacity-85" />
        ) : (
          <EqualizerBars color={dom} playing={media.is_playing} compact />
        )}
      </div>
    );
  }
  if (secondary.kind === 'timer' || secondary.kind === 'timer_urgent') {
    const isRed = timer.remainingSec <= 10 || timer.finished;
    return (
      <div className={`flex flex-col items-center justify-center leading-none ${isRed ? 'text-rose-400 animate-pulse' : 'text-amber-300'}`}>
        <Hourglass className="w-3 h-3 mb-0.5" />
        <span className="text-[8.5px] font-mono font-black tabular-nums">{formatTimerMMSS(timer.remainingSec)}</span>
      </div>
    );
  }
  if (secondary.kind === 'stopwatch') {
    return (
      <div className="flex flex-col items-center justify-center text-sky-300 leading-none">
        <TimerIcon className="w-3 h-3" />
        <span className="text-[8px] font-mono font-bold tabular-nums">{Math.floor(stopwatch.elapsedMs / 1000)}s</span>
      </div>
    );
  }
  if (secondary.kind === 'download' && download) {
    return (
      <div className="flex flex-col items-center justify-center text-sky-300 leading-none">
        <Download className="w-3 h-3" />
        <span className="text-[8.5px] font-mono font-black">{download.percent}%</span>
      </div>
    );
  }
  if (secondary.kind === 'notification') {
    return <Bell className="w-4 h-4 text-sky-400 animate-pulse" />;
  }
  if (secondary.kind === 'call') {
    return <Phone className="w-4 h-4 text-emerald-400 animate-pulse" />;
  }
  return <AlarmClock className="w-4 h-4 text-violet-400" />;
};
