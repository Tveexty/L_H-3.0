import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  Camera,
  Check,
  Code2,
  Download,
  Flag,
  FolderOpen,
  Headphones,
  Hourglass,
  Lock,
  Mic,
  Music,
  Pause,
  Phone,
  PhoneOff,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Settings,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Square,
  Store,
  Terminal,
  Timer as TimerIcon,
  Volume2,
  X,
} from 'lucide-react';
import {
  resolveActiveKaraokeState,
  type IslandActivityDescriptor,
  type IslandAlarmState,
  type IslandCallState,
  type IslandDownloadItem,
  type IslandLyricsState,
  type IslandMediaSnapshot,
  type IslandMusicStyle,
  type IslandNotificationItem,
  type IslandStopwatchState,
  type IslandSystemEventItem,
  type IslandTelemetryMini,
  type IslandTimerState,
  type IslandV2Config,
} from './types';
import { formatSpeedCompact, formatStopwatchShort, formatTimerMMSS } from './IslandCompactViews';

// ==================== LUMA OS BETA H26.12.4: EXPANDED VIEWS (TRACK BANNER + WORD KARAOKE + MOVING WAVE) ====================

const FlowWaveBackdrop: React.FC<{ color: string; playing: boolean }> = ({ color, playing }) => {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((p) => (p + dt * 3.1) % (Math.PI * 40));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const buildRibbon = (amp: number, freq: number, speedMult: number, yBase: number) => {
    const pts: string[] = [];
    const w = 440;
    for (let x = 0; x <= w; x += 10) {
      const nx = x / w;
      const y =
        yBase +
        Math.sin(nx * freq - phase * speedMult) * amp +
        Math.cos(nx * (freq * 1.6) + phase * 0.7 * speedMult) * (amp * 0.42);
      pts.push(`${x === 0 ? 'M' : 'L'}${x},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const a = playing ? 1 : 0.28;
  return (
    <svg
      viewBox="0 0 440 160"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-32 w-full opacity-35"
      aria-hidden="true"
    >
      <path d={buildRibbon(14 * a, 7.5, 1.0, 92)} fill="none" stroke={color} strokeWidth="2.2" opacity="0.7" />
      <path d={buildRibbon(10 * a, 10.5, 1.35, 108)} fill="none" stroke="#ffffff" strokeWidth="1.4" opacity="0.32" />
      <path d={buildRibbon(17 * a, 5.5, 0.75, 122)} fill="none" stroke={color} strokeWidth="3" opacity="0.4" />
    </svg>
  );
};

const AnimatedWaveSeekbar: React.FC<{
  positionSec: number;
  durationSec: number;
  playing: boolean;
  accentColor: string;
  onSeek: (sec: number) => void;
}> = ({ positionSec, durationSec, playing, accentColor, onSeek }) => {
  const [phase, setPhase] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((p) => (p + dt * 5.6) % (Math.PI * 40));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const safeDur = Math.max(1, durationSec);
  const pct = Math.max(0, Math.min(1, positionSec / safeDur));
  const width = 280;
  const height = 22;
  const midY = height / 2;
  const amp = playing ? 4.8 : 1.5;

  const wavePath = useMemo(() => {
    const d: string[] = [];
    for (let x = 0; x <= width; x += 3) {
      const nx = x / width;
      // Soft taper near edges so ends join cleanly
      const edgeEnv = Math.sin(Math.min(1, nx * 8) * (Math.PI / 2)) * Math.sin(Math.min(1, (1 - nx) * 8) * (Math.PI / 2));
      const y =
        midY +
        (Math.sin(nx * 24 - phase) * amp + Math.sin(nx * 41 + phase * 1.3) * (amp * 0.34)) * edgeEnv;
      d.push(`${x === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(2)}`);
    }
    return d.join(' ');
  }, [phase, amp, midY]);

  const playheadX = pct * width;
  const edgeEnvHead =
    Math.sin(Math.min(1, pct * 8) * (Math.PI / 2)) * Math.sin(Math.min(1, (1 - pct) * 8) * (Math.PI / 2));
  const playheadY =
    midY + (Math.sin(pct * 24 - phase) * amp + Math.sin(pct * 41 + phase * 1.3) * (amp * 0.34)) * edgeEnvHead;

  const seekFromClientX = (clientX: number) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * safeDur);
  };

  const clipId = 'luma-wave-played-clip';

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      onPointerDown={(e) => {
        e.stopPropagation();
        draggingRef.current = true;
        (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
        seekFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        e.stopPropagation();
        seekFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return;
        e.stopPropagation();
        draggingRef.current = false;
        try {
          (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }}
      className="flex-1 h-[22px] cursor-pointer touch-none select-none overflow-visible"
      aria-label="Живая волна прогресса трека"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="-6" width={Math.max(2, playheadX)} height={height + 12} />
        </clipPath>
      </defs>
      {/* Unplayed subtle wave */}
      <path d={wavePath} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="2.1" strokeLinecap="round" />
      {/* Played glowing animated wave */}
      <path
        d={wavePath}
        clipPath={`url(#${clipId})`}
        fill="none"
        stroke={accentColor}
        strokeWidth="2.8"
        strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 6px ${accentColor}aa)` }}
      />
      {/* Luminous wave-riding playhead orb */}
      <circle
        cx={playheadX}
        cy={playheadY}
        r="4.2"
        fill="#ffffff"
        stroke={accentColor}
        strokeWidth="2"
        style={{ filter: `drop-shadow(0 0 8px ${accentColor})` }}
      />
    </svg>
  );
};

interface ExpandedViewProps {
  primary: IslandActivityDescriptor;
  config: IslandV2Config;
  media: IslandMediaSnapshot;
  lyrics: IslandLyricsState;
  notification: IslandNotificationItem | null;
  call: IslandCallState;
  download: IslandDownloadItem | null;
  activeEvent: IslandSystemEventItem | null;
  timer: IslandTimerState;
  stopwatch: IslandStopwatchState;
  alarm: IslandAlarmState;
  telemetry: IslandTelemetryMini;
  now: Date;
  onUpdateConfig: (patch: Partial<IslandV2Config>) => void;
  onControlMedia: (action: 'playpause' | 'prev' | 'next' | 'set_output', extra?: { outputId?: string; seekSec?: number }) => void;
  onReplyNotification: (notif: IslandNotificationItem, text: string) => void;
  onDismissNotification: (notif: IslandNotificationItem) => void;
  onCallAction: (action: 'accept' | 'reject' | 'end') => void;
  onStartTimerMinutes: (mins: number) => void;
  onToggleTimerPause: () => void;
  onAddTimerMinute: () => void;
  onCancelTimer: () => void;
  onToggleStopwatch: () => void;
  onLapOrResetStopwatch: () => void;
  onStopStopwatch: () => void;
  onUpdateAlarm: (patch: Partial<IslandAlarmState>) => void;
  onScreenshotWithoutIsland: () => void;
  onLockPC: () => void;
  onLaunchApp: (appId: string) => void;
  onOpenIslandSettings: () => void;
  onCollapse: () => void;
}

const APP_SHORTCUT_META: Record<string, { label: string; icon: React.ReactNode }> = {
  explorer: { label: 'Файлы', icon: <FolderOpen className="w-3.5 h-3.5 text-amber-400" /> },
  app_store: { label: 'Магазин', icon: <Store className="w-3.5 h-3.5 text-cyan-400" /> },
  broadcast_studio: { label: 'OBS', icon: <Radio className="w-3.5 h-3.5 text-rose-400" /> },
  code_studio: { label: 'Code', icon: <Code2 className="w-3.5 h-3.5 text-sky-400" /> },
  terminal: { label: 'Терминал', icon: <Terminal className="w-3.5 h-3.5 text-emerald-400" /> },
  settings: { label: 'Настройки', icon: <Settings className="w-3.5 h-3.5 text-zinc-300" /> },
};

function computeSleepArc(now: Date, alarmH: number, alarmM: number) {
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const targetMins = alarmH * 60 + alarmM;
  let diff = targetMins - nowMins;
  if (diff <= 0) diff += 24 * 60;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  const startAngle = (nowMins / (24 * 60)) * 360 - 90;
  const sweepAngle = Math.max(8, (diff / (24 * 60)) * 360);
  return { hrs, mins, startAngle, sweepAngle };
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeSvgArc(cx: number, cy: number, r: number, startAngle: number, sweepAngle: number) {
  const endAngle = startAngle + Math.min(359.5, sweepAngle);
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = sweepAngle > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const STYLE_CYCLE: IslandMusicStyle[] = ['classic', 'waves', 'flow_wave'];
const STYLE_LABEL: Record<IslandMusicStyle, string> = {
  classic: 'Классика',
  waves: 'Винил',
  flow_wave: 'Живая волна',
};

export const IslandExpandedContent: React.FC<ExpandedViewProps> = ({
  primary,
  config,
  media,
  lyrics,
  notification,
  call,
  download,
  activeEvent,
  timer,
  stopwatch,
  alarm,
  telemetry,
  now,
  onUpdateConfig,
  onControlMedia,
  onReplyNotification,
  onDismissNotification,
  onCallAction,
  onStartTimerMinutes,
  onToggleTimerPause,
  onAddTimerMinute,
  onCancelTimer,
  onToggleStopwatch,
  onLapOrResetStopwatch,
  onStopStopwatch,
  onUpdateAlarm,
  onScreenshotWithoutIsland,
  onLockPC,
  onLaunchApp,
  onOpenIslandSettings,
  onCollapse,
}) => {
  const [replyText, setReplyText] = useState('');
  const [showAudioOutputs, setShowAudioOutputs] = useState(false);
  const [showLyricsPane, setShowLyricsPane] = useState(config.lyrics_enabled);
  const [customTimerMin, setCustomTimerMin] = useState(5);
  const [idleToolTab, setIdleToolTab] = useState<'hub' | 'timer' | 'alarm'>('hub');
  const activeLyricRef = useRef<HTMLDivElement | null>(null);

  const karaoke = useMemo(
    () => resolveActiveKaraokeState(lyrics.lines, media.position_sec || 0, media.duration_sec || 0),
    [lyrics.lines, media.position_sec, media.duration_sec]
  );
  const activeLyricIdx = karaoke.lineIdx;

  useEffect(() => {
    activeLyricRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeLyricIdx]);

  // 1. EXPANDED CALL CARD
  if (primary.kind === 'call' && call.active) {
    const elapsedSec = call.started_at_ms ? Math.max(0, Math.floor((Date.now() - call.started_at_ms) / 1000)) : 0;
    return (
      <div className="w-full h-full p-4 flex flex-col justify-between text-white select-none">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-lg font-black shrink-0 shadow-lg shadow-emerald-500/30">
              {(call.caller || 'C').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                {call.app || 'Звонок'} · {call.state === 'active' ? formatTimerMMSS(elapsedSec) : 'Входящий вызов'}
              </div>
              <div className="text-base font-extrabold truncate">{call.caller || 'Абонент'}</div>
              <div className="text-[11px] text-white/60 truncate">{call.subtitle || 'Голосовой вызов'}</div>
            </div>
          </div>
          <Mic className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" />
        </div>
        <div className="flex items-center gap-2.5">
          {call.state !== 'active' && (
            <button
              type="button"
              onClick={() => onCallAction('accept')}
              className="flex-1 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Phone className="w-4 h-4" /> Принять
            </button>
          )}
          <button
            type="button"
            onClick={() => onCallAction(call.state === 'active' ? 'end' : 'reject')}
            className="flex-1 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <PhoneOff className="w-4 h-4" /> {call.state === 'active' ? 'Завершить звонок' : 'Отклонить'}
          </button>
        </div>
      </div>
    );
  }

  // 2. EXPANDED TIMER CARD (Circular SVG progress ring around Pause + Cancel + +1m)
  if ((primary.kind === 'timer_urgent' || primary.kind === 'timer') && timer.active) {
    const isRed = timer.finished || timer.remainingSec <= 10;
    const pct = timer.totalSec > 0 ? Math.max(0, Math.min(1, timer.remainingSec / timer.totalSec)) : 0;
    const r = 24;
    const circ = 2 * Math.PI * r;
    const strokeCol = isRed ? '#ef4444' : '#f59e0b';
    return (
      <div className="w-full h-full p-4 flex items-center justify-between gap-4 text-white select-none">
        <div className="flex items-center gap-3.5">
          <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
            <svg width="56" height="56" className="-rotate-90 absolute inset-0">
              <circle cx="28" cy="28" r={r} stroke="rgba(255,255,255,0.14)" strokeWidth="4" fill="none" />
              <circle
                cx="28"
                cy="28"
                r={r}
                stroke={strokeCol}
                strokeWidth="4"
                fill="none"
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - pct)}
                strokeLinecap="round"
                className="transition-all duration-300"
              />
            </svg>
            <button
              type="button"
              onClick={onToggleTimerPause}
              className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition active:scale-95 ${
                isRed ? 'bg-rose-500/30 text-rose-300' : 'bg-amber-500/25 text-amber-300'
              }`}
              title={timer.running ? 'Пауза' : 'Продолжить'}
            >
              {timer.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
          </div>
          <div>
            <div className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${isRed ? 'text-rose-400' : 'text-amber-400'}`}>
              <Hourglass className="w-3 h-3" /> {timer.finished ? 'Время вышло!' : 'Таймер'}
            </div>
            <div className={`text-3xl font-mono font-black tabular-nums leading-tight ${isRed ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
              {formatTimerMMSS(timer.remainingSec)}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={onAddTimerMinute}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> +1 мин
          </button>
          <button
            type="button"
            onClick={onCancelTimer}
            className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Отмена
          </button>
        </div>
      </div>
    );
  }

  // 3. EXPANDED STOPWATCH CARD
  if (primary.kind === 'stopwatch' && stopwatch.active) {
    return (
      <div className="w-full h-full p-4 flex flex-col justify-between text-white select-none">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1">
              <TimerIcon className="w-3 h-3" /> Секундомер
            </div>
            <div className="text-3xl font-mono font-black tabular-nums">
              {formatStopwatchShort(stopwatch.elapsedMs)}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleStopwatch}
              className="w-10 h-10 rounded-full bg-sky-500 hover:bg-sky-400 text-white flex items-center justify-center cursor-pointer"
              title={stopwatch.running ? 'Пауза' : 'Старт'}
            >
              {stopwatch.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={onLapOrResetStopwatch}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              title={stopwatch.running ? 'Круг' : 'Сброс'}
            >
              {stopwatch.running ? <Flag className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onStopStopwatch}
              className="w-9 h-9 rounded-full bg-rose-500/25 hover:bg-rose-500/35 text-rose-300 flex items-center justify-center cursor-pointer"
              title="Стоп и закрыть"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {stopwatch.laps.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pt-1 text-[10px] font-mono">
            {stopwatch.laps.slice(0, 5).map((lap, idx) => (
              <span key={idx} className="px-2 py-0.5 rounded-lg bg-white/10 text-sky-200 shrink-0">
                #{stopwatch.laps.length - idx} {formatStopwatchShort(lap)}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 4. EXPANDED ALARM CARD (24h Sleep Dial Arc + Sleep Duration Calc)
  if (primary.kind === 'alarm' && (alarm.enabled || alarm.ringing)) {
    const arc = computeSleepArc(now, alarm.hour, alarm.minute);
    const arcPath = describeSvgArc(44, 44, 34, arc.startAngle, arc.sweepAngle);
    return (
      <div className="w-full h-full p-4 flex items-center justify-between gap-4 text-white select-none">
        <div className="relative w-[88px] h-[88px] shrink-0 flex items-center justify-center">
          <svg width="88" height="88">
            <circle cx="44" cy="44" r="34" stroke="rgba(255,255,255,0.12)" strokeWidth="7" fill="none" />
            <path d={arcPath} stroke="#a855f7" strokeWidth="7" fill="none" strokeLinecap="round" />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <AlarmClock className={`w-4 h-4 ${alarm.ringing ? 'text-rose-400 animate-bounce' : 'text-violet-300'}`} />
            <span className="text-[11px] font-mono font-black mt-0.5">
              {String(alarm.hour).padStart(2, '0')}:{String(alarm.minute).padStart(2, '0')}
            </span>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
              {alarm.ringing ? 'Будильник звенит!' : 'Дуга сна · Будильник'}
            </div>
            <div className="text-lg font-extrabold">
              Сон: {arc.hrs} ч {arc.mins} мин
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={`${String(alarm.hour).padStart(2, '0')}:${String(alarm.minute).padStart(2, '0')}`}
              onChange={(e) => {
                const [hh, mm] = e.target.value.split(':').map(Number);
                if (!Number.isNaN(hh) && !Number.isNaN(mm)) onUpdateAlarm({ hour: hh, minute: mm, ringing: false });
              }}
              className="px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-xs font-mono text-white outline-none"
            />
            <button
              type="button"
              onClick={() => onUpdateAlarm({ enabled: false, ringing: false })}
              className="px-3 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 text-rose-200 text-xs font-bold cursor-pointer"
            >
              Выключить
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. EXPANDED NOTIFICATION CARD WITH INLINE REPLY
  if (primary.kind === 'notification' && notification) {
    return (
      <div className="w-full h-full p-4 flex flex-col justify-between gap-2.5 text-white select-none">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {notification.avatar ? (
              <img src={notification.avatar} alt="" className="w-10 h-10 rounded-2xl object-cover shrink-0 border border-white/20" />
            ) : (
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-sm font-black shrink-0">
                {(notification.sender || notification.app || 'N').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-sky-400 uppercase tracking-wider">{notification.app}</div>
              <div className="text-sm font-extrabold truncate">{notification.sender || notification.title}</div>
              <div className="text-xs text-white/80 line-clamp-2 leading-snug mt-0.5">{notification.body}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismissNotification(notification)}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Check className="w-3 h-3 text-emerald-400" /> Прочитано
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!replyText.trim()) return;
            onReplyNotification(notification, replyText);
            setReplyText('');
            onCollapse();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder={`Быстрый ответ в ${notification.app}…`}
            className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 focus:border-sky-400 text-xs text-white placeholder:text-white/45 outline-none"
          />
          <button
            type="submit"
            className="px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    );
  }

  // 6. EXPANDED DOWNLOADS & NETWORK CARD
  if (primary.kind === 'download' && download) {
    const speedMb = download.speed_kbps > 0 ? download.speed_kbps / 1024 : telemetry.net_down_mbps;
    return (
      <div className="w-full h-full p-4 flex flex-col justify-between text-white select-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Download className="w-4 h-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-sky-400 uppercase tracking-wider">{download.source}</div>
              <div className="text-xs font-extrabold truncate">{download.label}</div>
            </div>
          </div>
          <span className="text-lg font-mono font-black text-sky-300 tabular-nums">{download.percent}%</span>
        </div>
        <div className="space-y-1.5">
          <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, download.percent))}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10.5px] font-mono text-white/65">
            <span className="flex items-center gap-1 text-emerald-400">
              <ArrowDown className="w-3 h-3" /> {formatSpeedCompact(speedMb)}
            </span>
            <span className="flex items-center gap-1 text-sky-400">
              <ArrowUp className="w-3 h-3" /> {formatSpeedCompact(telemetry.net_up_mbps)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 7. EXPANDED EVENT TOAST
  if (primary.kind === 'event_toast' && activeEvent) {
    return (
      <div className="w-full h-full p-4 flex items-center justify-between gap-3 text-white select-none">
        <div>
          <div className="text-sm font-extrabold">{activeEvent.title}</div>
          {activeEvent.subtitle && <div className="text-xs text-white/70 mt-0.5">{activeEvent.subtitle}</div>}
        </div>
        {activeEvent.percent >= 0 && (
          <span className="text-xl font-mono font-black" style={{ color: activeEvent.accent_hex || '#38bdf8' }}>
            {activeEvent.percent}%
          </span>
        )}
      </div>
    );
  }

  // 8. EXPANDED MUSIC CARD (Active Track Banner + Classic / Vinyl / Live Flow Wave + Word-by-Word Karaoke Lyrics + Moving Wave Seekbar!)
  if (primary.kind === 'music' && media.available) {
    const dom = media.dominant_hex || '#38bdf8';
    const dur = media.duration_sec > 0 ? media.duration_sec : 200;
    const pos = Math.min(dur, Math.max(0, media.position_sec || 0));
    const curStyle: IslandMusicStyle = STYLE_CYCLE.includes(config.expanded_music_style)
      ? config.expanded_music_style
      : 'flow_wave';
    const isVinyl = curStyle === 'waves';
    const isFlowWave = curStyle === 'flow_wave';
    const useWaveSeekbar = config.wave_seekbar_enabled || isFlowWave;

    const cycleMusicStyle = () => {
      const nextStyle = STYLE_CYCLE[(STYLE_CYCLE.indexOf(curStyle) + 1) % STYLE_CYCLE.length];
      onUpdateConfig({ expanded_music_style: nextStyle });
    };

    return (
      <div className="w-full h-full p-3.5 flex flex-col justify-between gap-2 text-white select-none relative overflow-hidden">
        {/* Ambient glow & multi-ribbon Flow Wave backdrop */}
        {(isVinyl || isFlowWave) && (
          <div
            className="pointer-events-none absolute -top-12 -right-12 w-52 h-52 rounded-full blur-3xl opacity-30"
            style={{ backgroundColor: dom }}
          />
        )}
        {isFlowWave && <FlowWaveBackdrop color={dom} playing={media.is_playing} />}

        {/* ACTIVE TRACK BANNER (when track_banner_enabled is true!) */}
        {config.track_banner_enabled && (
          <div
            className="relative z-10 rounded-2xl overflow-hidden border border-white/15 px-3 py-1.5 flex items-center justify-between gap-2 shrink-0"
            style={{
              background: `linear-gradient(100deg, ${dom}52 0%, rgba(15,23,42,0.78) 58%, ${dom}38 100%)`,
              boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 6px 18px -6px ${dom}66`,
            }}
          >
            {media.thumbnail_base64 && (
              <img
                src={media.thumbnail_base64}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-25 blur-md scale-110"
              />
            )}
            <div className="relative z-10 flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${media.is_playing ? 'animate-pulse' : 'opacity-50'}`}
                style={{ backgroundColor: dom, boxShadow: `0 0 8px ${dom}` }}
              />
              <span className="text-[9.5px] font-black uppercase tracking-wider text-white/90 shrink-0">
                {media.is_playing ? 'Сейчас играет' : 'На паузе'}
              </span>
              <span className="text-white/35 text-[10px]">·</span>
              <span className="text-[10.5px] font-bold text-white/95 truncate">
                {media.title}
                {media.artist ? ` — ${media.artist}` : ''}
              </span>
            </div>
            <span className="relative z-10 px-2 py-0.5 rounded-full bg-black/45 border border-white/15 text-[9px] font-mono font-bold text-white/85 shrink-0">
              {media.source_app || 'GSMTC'}
            </span>
          </div>
        )}

        {/* Top row: Vinyl/Square Cover + Title/Artist + Style & Output switches */}
        <div className="flex items-center gap-3 relative z-10">
          <div
            className={`w-13 h-13 shrink-0 overflow-hidden border border-white/20 shadow-lg flex items-center justify-center relative ${
              isVinyl ? 'rounded-full' : 'rounded-2xl'
            } ${isVinyl && media.is_playing ? 'luma-vinyl-spin' : ''}`}
            style={{ width: '52px', height: '52px', background: `linear-gradient(135deg, ${dom}, #090d16)` }}
          >
            {media.thumbnail_base64 ? (
              <img src={media.thumbnail_base64} alt="" className="w-full h-full object-cover" />
            ) : (
              <Music className="w-6 h-6 text-white" />
            )}
            {isVinyl && (
              <span className="w-3.5 h-3.5 rounded-full bg-[#0a0a0c] border border-white/30 absolute" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            {!config.track_banner_enabled && (
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-70 flex items-center gap-1.5">
                <span className="truncate">{media.source_app || 'GSMTC'}</span>
              </div>
            )}
            <div className="text-sm font-black truncate leading-tight">{media.title}</div>
            <div className="text-xs text-white/65 truncate">{media.artist || 'Неизвестный исполнитель'}</div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={cycleMusicStyle}
                className="px-2 py-0.5 rounded-lg bg-white/12 hover:bg-white/22 text-[9.5px] font-bold cursor-pointer transition"
                title="Переключить стиль плеера: Классика / Винил / Живая волна"
              >
                {STYLE_LABEL[curStyle]}
              </button>
              <button
                type="button"
                onClick={() => setShowLyricsPane((v) => !v)}
                className={`px-2 py-0.5 rounded-lg text-[9.5px] font-bold cursor-pointer transition ${
                  showLyricsPane ? 'bg-white/25 text-white' : 'bg-white/10 text-white/70 hover:bg-white/20'
                }`}
                title="Синхронный караоке-текст песен по словам (lrclib.net)"
              >
                Текст
              </button>
              <button
                type="button"
                onClick={() => setShowAudioOutputs((v) => !v)}
                className={`p-1 rounded-lg cursor-pointer transition ${
                  showAudioOutputs ? 'bg-sky-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white/80'
                }`}
                title="Переключить аудиовыход Windows"
              >
                <Headphones className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Audio Output Switcher Dropdown */}
        {showAudioOutputs && (
          <div className="relative z-10 rounded-xl bg-black/60 border border-white/15 p-2 space-y-1 max-h-24 overflow-y-auto">
            <div className="text-[9.5px] font-bold uppercase text-white/50 px-1 flex items-center gap-1">
              <Volume2 className="w-3 h-3" /> Аудиовыход Windows
            </div>
            {(media.audio_outputs || []).length > 0 ? (
              media.audio_outputs!.map((dev) => (
                <button
                  key={dev.id}
                  type="button"
                  onClick={() => {
                    onControlMedia('set_output', { outputId: dev.id });
                    setShowAudioOutputs(false);
                  }}
                  className={`w-full px-2 py-1 rounded-lg text-left text-[11px] flex items-center justify-between cursor-pointer ${
                    dev.id === media.active_output_id || dev.is_default
                      ? 'bg-sky-500/25 text-sky-300 font-bold'
                      : 'hover:bg-white/10 text-white/80'
                  }`}
                >
                  <span className="truncate">{dev.name}</span>
                  {(dev.id === media.active_output_id || dev.is_default) && <Check className="w-3 h-3 shrink-0" />}
                </button>
              ))
            ) : (
              <div className="text-[10.5px] text-white/55 px-1">Аудиоустройства синхронизируются с Windows…</div>
            )}
          </div>
        )}

        {/* Synced Karaoke Lyrics Viewer with Exact Word-by-Word Highlighting! */}
        {showLyricsPane && !showAudioOutputs && (
          <div className="relative z-10 rounded-xl bg-white/[0.06] border border-white/10 px-3 py-1.5 h-[72px] overflow-y-auto space-y-1 text-center">
            {lyrics.loading ? (
              <div className="text-[11px] text-white/55 py-3">Поиск синхронного текста на lrclib.net…</div>
            ) : lyrics.lines.length > 0 ? (
              lyrics.lines.map((line, idx) => {
                const isActive = idx === activeLyricIdx;
                const cleanLine = line.text.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').trim();
                if (!isActive || !config.lyrics_word_highlight || karaoke.words.length === 0) {
                  return (
                    <div
                      key={`${line.time_ms}_${idx}`}
                      ref={isActive ? activeLyricRef : undefined}
                      style={isActive ? { color: dom } : undefined}
                      className={`transition-all duration-200 leading-snug ${
                        isActive ? 'text-xs font-black scale-[1.02]' : 'text-[10.5px] text-white/35'
                      }`}
                    >
                      {cleanLine}
                    </div>
                  );
                }

                // Word-by-word Karaoke rendering on active lyric line!
                return (
                  <div
                    key={`${line.time_ms}_${idx}`}
                    ref={activeLyricRef}
                    className="text-[12.5px] font-extrabold leading-relaxed flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 py-0.5"
                  >
                    {karaoke.words.map((wd, wIdx) => {
                      const isCurrentWord = wIdx === karaoke.activeWordIdx && karaoke.activeWordProgress < 1;
                      const isSungWord =
                        wIdx < karaoke.activeWordIdx ||
                        (wIdx === karaoke.activeWordIdx && karaoke.activeWordProgress >= 1);
                      const sweepPct = Math.round(karaoke.activeWordProgress * 100);

                      if (isCurrentWord) {
                        return (
                          <span
                            key={`${wd.start_ms}_${wIdx}`}
                            style={{
                              backgroundColor: `${dom}2e`,
                              boxShadow: `0 0 12px ${dom}55, inset 0 -1.5px 0 ${dom}`,
                              transform: 'scale(1.08)',
                            }}
                            className="px-1.5 py-0.2 rounded-md inline-block transition-transform duration-100"
                          >
                            <span
                              style={{
                                backgroundImage: `linear-gradient(90deg, #ffffff ${sweepPct}%, ${dom} ${sweepPct}%, rgba(255,255,255,0.48) ${Math.min(
                                  100,
                                  sweepPct + 16
                                )}%)`,
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                              }}
                            >
                              {wd.text}
                            </span>
                          </span>
                        );
                      }

                      return (
                        <span
                          key={`${wd.start_ms}_${wIdx}`}
                          className={`inline-block transition-colors duration-150 ${
                            isSungWord ? 'text-white/95' : 'text-white/38'
                          }`}
                        >
                          {wd.text}
                        </span>
                      );
                    })}
                  </div>
                );
              })
            ) : (
              <div className="text-[10.5px] text-white/45 py-3">{lyrics.error || 'Синхронный текст не найден'}</div>
            )}
          </div>
        )}

        {/* Interactive Timeline (Animated Moving Audio Wave OR Classic Slider) + Transport Controls */}
        <div className="space-y-1.5 relative z-10">
          <div className="flex items-center gap-2 text-[10px] font-mono text-white/65 tabular-nums">
            <span className="w-8 text-left">{formatTimerMMSS(pos)}</span>
            {useWaveSeekbar ? (
              <AnimatedWaveSeekbar
                positionSec={pos}
                durationSec={dur}
                playing={media.is_playing}
                accentColor={dom}
                onSeek={(sec) => onControlMedia('playpause', { seekSec: sec })}
              />
            ) : (
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.round(dur))}
                value={Math.round(pos)}
                onChange={(e) => onControlMedia('playpause', { seekSec: Number(e.target.value) })}
                className="flex-1 h-1.5 rounded-full cursor-pointer"
                style={{ accentColor: dom }}
              />
            )}
            <span className="w-8 text-right">{formatTimerMMSS(dur)}</span>
          </div>

          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => onControlMedia('prev')}
              className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer transition active:scale-90"
              title="Предыдущий трек"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onControlMedia('playpause')}
              style={{ backgroundColor: dom, boxShadow: `0 6px 20px -4px ${dom}aa` }}
              className="w-9 h-9 rounded-full text-white flex items-center justify-center cursor-pointer transition active:scale-90"
              title={media.is_playing ? 'Пауза' : 'Воспроизвести'}
            >
              {media.is_playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => onControlMedia('next')}
              className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer transition active:scale-90"
              title="Следующий трек"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 9. EXPANDED IDLE QUICK CONTROL HUB (Clock, Battery/PC, Weather, Quick Timer 1-99m, Stopwatch/Alarm, Screenshot w/o Island, Lock PC, Pinned Apps)
  return (
    <div className="w-full h-full p-4 flex flex-col justify-between gap-2.5 text-white select-none">
      {/* Header Row: Large Clock + Date + Battery/Weather + Settings gear */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-2xl font-mono font-black tabular-nums leading-none">
            {now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
          <div className="text-[11px] text-white/60 capitalize mt-1">
            {now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right text-[10.5px] leading-tight">
            <div className="font-bold text-sky-300 flex items-center justify-end gap-1">
              <Sparkles className="w-3 h-3" />
              {typeof telemetry.weather_temp_c === 'number'
                ? `${Math.round(telemetry.weather_temp_c)}°C · ${telemetry.city || 'Погода'}`
                : telemetry.city || `CPU ${Math.round(telemetry.cpu_percent)}%`}
            </div>
            <div className="text-white/60 flex items-center justify-end gap-1 mt-0.5">
              <BatteryCharging className="w-3 h-3 text-emerald-400" />
              {telemetry.battery_present
                ? `${telemetry.battery_percent}% ${telemetry.battery_charging ? '⚡' : ''}`
                : `RAM ${Math.round(telemetry.ram_percent)}%`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onCollapse();
              onOpenIslandSettings();
            }}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            title="Настройки Dynamic Island 2.0"
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sub-mode switcher: Hub / Quick Timer (1-99 min) / Sleep Alarm */}
      <div className="flex items-center gap-1.5 text-[10.5px]">
        {(
          [
            ['hub', 'Быстрая панель'],
            ['timer', 'Таймер 1–99 м'],
            ['alarm', 'Будильник'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setIdleToolTab(k)}
            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition ${
              idleToolTab === k ? 'bg-sky-500 text-white' : 'bg-white/10 text-white/75 hover:bg-white/15'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {idleToolTab === 'hub' && (
        <>
          {/* Quick Actions: Timer 5m, Stopwatch, Screenshot without Island, Lock PC */}
          <div className="grid grid-cols-4 gap-1.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => setIdleToolTab('timer')}
              className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/25 flex flex-col items-center gap-1 cursor-pointer"
            >
              <Hourglass className="w-4 h-4 text-amber-400" />
              <span className="font-bold">Таймер</span>
            </button>
            <button
              type="button"
              onClick={onToggleStopwatch}
              className="p-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/25 flex flex-col items-center gap-1 cursor-pointer"
            >
              <TimerIcon className="w-4 h-4 text-sky-400" />
              <span className="font-bold">Секунд.</span>
            </button>
            <button
              type="button"
              onClick={onScreenshotWithoutIsland}
              className="p-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 flex flex-col items-center gap-1 cursor-pointer"
              title="Остров мгновенно скроется на 1 кадр перед захватом экрана"
            >
              <Camera className="w-4 h-4 text-emerald-400" />
              <span className="font-bold truncate">Скриншот</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCollapse();
                onLockPC();
              }}
              className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 flex flex-col items-center gap-1 cursor-pointer"
            >
              <Lock className="w-4 h-4 text-rose-400" />
              <span className="font-bold">Блок ПК</span>
            </button>
          </div>

          {/* Pinned App Shortcuts Row */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5">
            {(config.pinned_apps || []).slice(0, 6).map((appId) => {
              const meta = APP_SHORTCUT_META[appId] || { label: appId, icon: <Store className="w-3.5 h-3.5 text-sky-400" /> };
              return (
                <button
                  key={appId}
                  type="button"
                  onClick={() => {
                    onCollapse();
                    onLaunchApp(appId);
                  }}
                  className="flex-1 min-w-[60px] py-1.5 px-2 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/10 flex flex-col items-center gap-1 text-[10px] font-semibold cursor-pointer transition"
                >
                  {meta.icon}
                  <span className="truncate max-w-full">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {idleToolTab === 'timer' && (
        <div className="space-y-2.5 my-auto">
          <div className="flex items-center gap-2">
            {[1, 5, 10, 25].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onStartTimerMinutes(m)}
                className="flex-1 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-extrabold cursor-pointer"
              >
                {m} мин
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={1}
              max={99}
              value={customTimerMin}
              onChange={(e) => setCustomTimerMin(Number(e.target.value))}
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-mono font-bold w-14 text-right">{customTimerMin} мин</span>
            <button
              type="button"
              onClick={() => onStartTimerMinutes(customTimerMin)}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer"
            >
              Старт
            </button>
          </div>
        </div>
      )}

      {idleToolTab === 'alarm' && (
        <div className="flex items-center justify-between gap-3 my-auto">
          <div className="space-y-1">
            <div className="text-xs font-bold text-violet-300">Время звонка будильника</div>
            <div className="text-[11px] text-white/65">
              Сон: {computeSleepArc(now, alarm.hour, alarm.minute).hrs} ч {computeSleepArc(now, alarm.hour, alarm.minute).mins} мин
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={`${String(alarm.hour).padStart(2, '0')}:${String(alarm.minute).padStart(2, '0')}`}
              onChange={(e) => {
                const [hh, mm] = e.target.value.split(':').map(Number);
                if (!Number.isNaN(hh) && !Number.isNaN(mm)) onUpdateAlarm({ hour: hh, minute: mm });
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono text-white outline-none"
            />
            <button
              type="button"
              onClick={() => onUpdateAlarm({ enabled: true, ringing: false })}
              className="px-3 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-black cursor-pointer"
            >
              Включить
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
