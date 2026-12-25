import { useMissingApps } from '../components/installedApps';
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
  Heart,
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

// ==================== LUMA OS BETA H26.12.6: EXPANDED VIEWS (APPLE/MATERIAL MUSIC CARD DESIGN) ====================

function parseHexRgb(hex: string): [number, number, number] {
  const clean = (hex || '#c84b54').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (full.length !== 6) return [196, 78, 86];
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [196, 78, 86];
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 * (1 - w) + r2 * w, g1 * (1 - w) + g2 * w, b1 * (1 - w) + b2 * w);
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatMusicElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatMusicRemaining(remSec: number): string {
  const s = Math.max(0, Math.floor(remSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `−${m}:${String(rem).padStart(2, '0')}`;
}

/** 5-bar symmetric vertical animated equalizer matching the top-right corner of the music card design. */
const MusicEqualizer5Bars: React.FC<{ color: string; playing: boolean; onClick?: () => void; title?: string }> = ({
  color,
  playing,
  onClick,
  title,
}) => {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((p) => (p + dt * 5.2) % (Math.PI * 40));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const baseHeights = [16, 10, 26, 11, 15];
  const phases = [0.0, 1.3, 0.6, 2.2, 1.7];

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      title={title}
      className="flex items-center justify-center gap-[3.5px] h-8 px-1 shrink-0 cursor-pointer transition-opacity hover:opacity-90"
    >
      {baseHeights.map((baseH, idx) => {
        const h = playing
          ? Math.max(6, Math.min(28, baseH + Math.sin(phase + phases[idx]) * (idx === 2 ? 5.5 : 4.2)))
          : Math.round(baseH * 0.78);
        return (
          <span
            key={idx}
            className="w-[3.4px] rounded-full transition-[height] duration-75"
            style={{ height: `${h.toFixed(1)}px`, backgroundColor: color }}
          />
        );
      })}
    </button>
  );
};

/** Stacked speaker/output-device icon matching the bottom-right control in the music card design. */
const AudioOutputDeviceIcon: React.FC<{ className?: string }> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    {/* Back stacked card accent */}
    <path
      d="M5.5 7.5V18.2C5.5 19.3 6.4 20.2 7.5 20.2H15.2"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Front speaker enclosure */}
    <rect x="8.5" y="3.5" width="10.5" height="14" rx="2.2" fill="currentColor" />
    {/* Tweeter dot */}
    <circle cx="13.75" cy="7.2" r="1.15" fill="#231215" />
    {/* Woofer cone ring */}
    <circle cx="13.75" cy="12.7" r="2.8" stroke="#231215" strokeWidth="1.65" />
    <circle cx="13.75" cy="12.7" r="0.95" fill="#231215" />
  </svg>
);

/** Squiggly sinusoidal wave on the played segment -> solid circular playhead dot -> clean flat unplayed line. */
const AnimatedWaveSeekbar: React.FC<{
  positionSec: number;
  durationSec: number;
  playing: boolean;
  accentColor: string;
  waveEnabled: boolean;
  onSeek: (sec: number) => void;
}> = ({ positionSec, durationSec, playing, accentColor, waveEnabled, onSeek }) => {
  const [phase, setPhase] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!playing || !waveEnabled) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((p) => (p + dt * 4.4) % (Math.PI * 40));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, waveEnabled]);

  const safeDur = Math.max(1, durationSec);
  const pct = Math.max(0, Math.min(1, positionSec / safeDur));
  const width = 264;
  const height = 20;
  const midY = height / 2;
  const amp = waveEnabled ? (playing ? 3.5 : 2.8) : 0;
  const playheadX = Math.max(4, Math.min(width - 4, pct * width));

  const playedWavePath = useMemo(() => {
    if (!waveEnabled || playheadX <= 6) {
      return `M 2,${midY} L ${playheadX.toFixed(1)},${midY}`;
    }
    const pts: string[] = [];
    const step = 2.5;
    // Regular clean sinusoidal squiggle (~11.5 smooth waves across full width, tapering softly into the playhead dot)
    const freq = (Math.PI * 2 * 11.2) / width;
    for (let x = 2; x <= playheadX; x += step) {
      const distFromEnd = Math.max(0, playheadX - x);
      const endTaper = Math.min(1, distFromEnd / 10);
      const startTaper = Math.min(1, (x - 2) / 6);
      const y = midY + Math.sin(x * freq - phase) * amp * endTaper * startTaper;
      pts.push(`${x === 2 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(2)}`);
    }
    pts.push(`L${playheadX.toFixed(1)},${midY.toFixed(2)}`);
    return pts.join(' ');
  }, [phase, amp, midY, playheadX, waveEnabled]);

  const seekFromClientX = (clientX: number) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * safeDur);
  };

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
      className="flex-1 h-[20px] cursor-pointer touch-none select-none overflow-visible"
      aria-label="Шкала воспроизведения трека"
    >
      {/* Unplayed right segment: clean flat straight track */}
      <line
        x1={playheadX}
        y1={midY}
        x2={width - 2}
        y2={midY}
        stroke="rgba(255,255,255,0.32)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Played left segment: smooth continuous sinusoidal squiggly wave */}
      <path
        d={playedWavePath}
        fill="none"
        stroke={accentColor}
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Solid circular playhead dot matching the wave tint */}
      <circle cx={playheadX} cy={midY} r="4.4" fill={accentColor} />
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
  app_store: { label: 'Luma Store', icon: <Store className="w-3.5 h-3.5 text-cyan-400" /> },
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
  const missingApps = useMissingApps();
  const [replyText, setReplyText] = useState('');
  const [showAudioOutputs, setShowAudioOutputs] = useState(false);
  const [showLyricsPane, setShowLyricsPane] = useState(false);
  const [likedTracks, setLikedTracks] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('luma_island_liked_tracks_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [customTimerMin, setCustomTimerMin] = useState(5);
  const [idleToolTab, setIdleToolTab] = useState<'hub' | 'timer' | 'alarm'>('hub');
  const activeLyricRef = useRef<HTMLDivElement | null>(null);

  const toggleTrackLiked = (trackKey: string) => {
    setLikedTracks((prev) => {
      const next = { ...prev, [trackKey]: !prev[trackKey] };
      try {
        localStorage.setItem('luma_island_liked_tracks_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const karaoke = useMemo(
    () => resolveActiveKaraokeState(lyrics.lines, media.position_sec || 0, media.duration_sec || 0),
    [lyrics.lines, media.position_sec, media.duration_sec]
  );
  const activeLyricIdx = karaoke.lineIdx;

  useEffect(() => {
    if (showLyricsPane) {
      activeLyricRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, showLyricsPane]);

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
            <Check className="w-3 h-3 text-emerald-400" /> Скрыть
          </button>
        </div>

        {notification.can_reply ? (<form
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
        </form>) : <span className="text-xs text-white/70">Для ответа откройте приложение отправителя.</span>}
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

  // 8. EXPANDED MUSIC CARD (H26.12.6 Visual Design: Full-bleed Art Tint + 5-Bar EQ + Clean Karaoke Line + Squiggly Wave + 5-Icon Bar)
  if (primary.kind === 'music' && media.available) {
    const dom = media.dominant_hex || '#c44b55';
    const dur = media.duration_sec > 0 ? media.duration_sec : 200;
    const pos = Math.min(dur, Math.max(0, media.position_sec || 0));
    const rem = Math.max(0, dur - pos);
    const curStyle: IslandMusicStyle = STYLE_CYCLE.includes(config.expanded_music_style)
      ? config.expanded_music_style
      : 'flow_wave';
    const isVinyl = curStyle === 'waves';
    const useWaveSeekbar = config.wave_seekbar_enabled || curStyle === 'flow_wave';

    // Adaptive color wash derived from album art dominant color (soft pastel accent + rich deep card tint)
    const softTint = mixHex(dom, '#ffffff', 0.36);
    const eqTint = mixHex(dom, '#ff9aa2', 0.22);
    const midTint = mixHex(dom, '#1b0d10', 0.54);
    const bottomTint = mixHex(dom, '#261115', 0.40);
    const trackKey = `${media.title}|${media.artist}`;
    const isLiked = Boolean(likedTracks[trackKey]);

    const cycleMusicStyle = () => {
      const nextStyle = STYLE_CYCLE[(STYLE_CYCLE.indexOf(curStyle) + 1) % STYLE_CYCLE.length];
      onUpdateConfig({ expanded_music_style: nextStyle });
    };

    const activeLyricText = karaoke.lineText?.trim() || '';

    return (
      <div className="w-full h-full px-5 pt-4 pb-3.5 flex flex-col justify-between text-white select-none relative overflow-hidden">
        {/* Full-bleed Album Artwork Backdrop with Smooth Top-Dark to Dominant-Bottom Color Wash */}
        {media.thumbnail_base64 ? (
          <img
            src={media.thumbnail_base64}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-[1.04] opacity-75"
          />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: `linear-gradient(155deg, ${mixHex(dom, '#10121a', 0.65)} 0%, ${bottomTint} 100%)` }}
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(180deg, rgba(16,11,13,0.72) 0%, ${hexToRgba(midTint, 0.72)} 48%, ${hexToRgba(
              bottomTint,
              0.92
            )} 100%)`,
          }}
        />

        {/* ROW 1: Square Rounded Cover (56x56) + Bold Track Title & Artist + 5-Bar Equalizer */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div
            className={`shrink-0 overflow-hidden shadow-[0_8px_20px_rgba(0,0,0,0.45)] flex items-center justify-center relative ${
              isVinyl ? 'rounded-full' : 'rounded-[15px]'
            } ${isVinyl && media.is_playing ? 'luma-vinyl-spin' : ''}`}
            style={{
              width: '56px',
              height: '56px',
              background: `linear-gradient(135deg, ${dom}, #130b0d)`,
            }}
          >
            {media.thumbnail_base64 ? (
              <img src={media.thumbnail_base64} alt="" className="w-full h-full object-cover" />
            ) : (
              <Music className="w-6 h-6 text-white/90" />
            )}
            {isVinyl && <span className="w-3.5 h-3.5 rounded-full bg-[#120c0e] border border-white/25 absolute" />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-[19px] font-bold tracking-[-0.015em] text-white truncate leading-[1.18]">
              {media.title}
            </div>
            <div className="text-[13.5px] font-medium text-white/75 truncate mt-0.5 leading-snug">
              {media.artist || media.source_app || 'Неизвестный исполнитель'}
            </div>
          </div>

          <MusicEqualizer5Bars
            color={eqTint}
            playing={media.is_playing}
            onClick={cycleMusicStyle}
            title={`Стиль плеера: ${STYLE_LABEL[curStyle]} (нажмите для смены)`}
          />
        </div>

        {/* ROW 2: Clean Single-Line Live Synced Karaoke Lyric (click to open full scrollable lyrics) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowAudioOutputs(false);
            setShowLyricsPane((v) => !v);
          }}
          title="Нажмите, чтобы открыть полный синхронный текст песни"
          className="relative z-10 w-full text-left cursor-pointer py-0.5 transition-opacity hover:opacity-95 min-h-[24px] flex items-center"
        >
          {config.lyrics_enabled && activeLyricText ? (
            config.lyrics_word_highlight && karaoke.words.length > 0 ? (
              <div className="text-[15.5px] font-bold tracking-[-0.01em] leading-snug truncate w-full">
                {karaoke.words.map((wd, wIdx) => {
                  const isCurrentWord = wIdx === karaoke.activeWordIdx && karaoke.activeWordProgress < 1;
                  const isSungWord =
                    wIdx < karaoke.activeWordIdx ||
                    (wIdx === karaoke.activeWordIdx && karaoke.activeWordProgress >= 1);
                  const sweepPct = Math.round(karaoke.activeWordProgress * 100);
                  const suffix = wIdx < karaoke.words.length - 1 ? ' ' : '';

                  if (isCurrentWord) {
                    return (
                      <span
                        key={`${wd.start_ms}_${wIdx}`}
                        style={{
                          backgroundImage: `linear-gradient(90deg, #ffffff ${sweepPct}%, rgba(255,255,255,0.44) ${Math.min(
                            100,
                            sweepPct + 18
                          )}%)`,
                          WebkitBackgroundClip: 'text',
                          WebkitTextFillColor: 'transparent',
                        }}
                      >
                        {wd.text}
                        {suffix}
                      </span>
                    );
                  }

                  return (
                    <span
                      key={`${wd.start_ms}_${wIdx}`}
                      style={{ color: isSungWord ? '#ffffff' : 'rgba(255,255,255,0.42)' }}
                    >
                      {wd.text}
                      {suffix}
                    </span>
                  );
                })}
              </div>
            ) : (
              <div className="text-[15.5px] font-bold tracking-[-0.01em] leading-snug text-white truncate w-full">
                {activeLyricText}
              </div>
            )
          ) : (
            <div className="text-[14px] font-semibold tracking-[-0.01em] leading-snug text-white/48 truncate w-full">
              {lyrics.loading
                ? 'Синхронизация текста песни…'
                : media.album
                ? media.album
                : media.source_app || 'Windows Media'}
            </div>
          )}
        </button>

        {/* ROW 3: Squiggly Wave Timeline (Elapsed | Wave + Dot + Flat Remaining | -Remaining) */}
        <div className="relative z-10 flex items-center gap-3 text-[12px] font-medium text-white/85 tabular-nums">
          <span className="shrink-0 min-w-[30px] text-left">{formatMusicElapsed(pos)}</span>
          <AnimatedWaveSeekbar
            positionSec={pos}
            durationSec={dur}
            playing={media.is_playing}
            accentColor={softTint}
            waveEnabled={useWaveSeekbar}
            onSeek={(sec) => onControlMedia('playpause', { seekSec: sec })}
          />
          <span className="shrink-0 min-w-[36px] text-right">{formatMusicRemaining(rem)}</span>
        </div>

        {/* ROW 4: 5-Button Bottom Transport Bar (Heart · Prev · Translucent Circle Play/Pause · Next · Output Device) */}
        <div className="relative z-10 grid grid-cols-5 items-center justify-items-center pt-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleTrackLiked(trackKey);
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 active:scale-90 transition cursor-pointer"
            title={isLiked ? 'Убрать из избранного' : 'В избранное'}
          >
            <Heart
              className="w-[21px] h-[21px] transition-colors"
              style={isLiked ? { color: softTint, fill: softTint } : { color: 'rgba(255,255,255,0.88)' }}
              strokeWidth={2}
            />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onControlMedia('prev');
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 active:scale-90 transition cursor-pointer"
            title="Предыдущий трек"
          >
            <SkipBack className="w-[22px] h-[22px] fill-white text-white" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onControlMedia('playpause');
            }}
            className="w-[52px] h-[52px] rounded-full bg-white/[0.18] hover:bg-white/[0.26] text-white flex items-center justify-center cursor-pointer transition active:scale-92"
            title={media.is_playing ? 'Пауза' : 'Воспроизвести'}
          >
            {media.is_playing ? (
              <Pause className="w-[22px] h-[22px] fill-white text-white" />
            ) : (
              <Play className="w-[22px] h-[22px] fill-white text-white ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onControlMedia('next');
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 active:scale-90 transition cursor-pointer"
            title="Следующий трек"
          >
            <SkipForward className="w-[22px] h-[22px] fill-white text-white" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowLyricsPane(false);
              setShowAudioOutputs((v) => !v);
            }}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90 cursor-pointer ${
              showAudioOutputs ? 'bg-white/20 text-white' : 'text-white/90 hover:bg-white/10'
            }`}
            title="Переключить аудиовыход Windows"
          >
            <AudioOutputDeviceIcon className="w-[22px] h-[22px]" />
          </button>
        </div>

        {/* Inline Overlay: Windows CoreAudio Output Device Switcher */}
        {showAudioOutputs && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-20 bg-[#120d10]/92 backdrop-blur-md p-4 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-white/90 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" style={{ color: softTint }} /> Аудиовыход Windows
              </div>
              <button
                type="button"
                onClick={() => setShowAudioOutputs(false)}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white/80 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
              {(media.audio_outputs || []).length > 0 ? (
                media.audio_outputs!.map((dev) => {
                  const active = dev.id === media.active_output_id || dev.is_default;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      onClick={() => {
                        onControlMedia('set_output', { outputId: dev.id });
                        setShowAudioOutputs(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer transition ${
                        active ? 'bg-white/18 text-white font-bold' : 'bg-white/[0.05] hover:bg-white/12 text-white/80'
                      }`}
                    >
                      <span className="truncate">{dev.name}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: softTint }} />}
                    </button>
                  );
                })
              ) : (
                <div className="text-xs text-white/55 py-6 text-center">Аудиоустройства синхронизируются с Windows…</div>
              )}
            </div>
          </div>
        )}

        {/* Inline Overlay: Full Scrollable Synced Karaoke Lyrics Drawer */}
        {showLyricsPane && !showAudioOutputs && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-20 bg-[#120d10]/90 backdrop-blur-md p-4 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-white/90 truncate">
                {media.title} — Текст песни
              </div>
              <button
                type="button"
                onClick={() => setShowLyricsPane(false)}
                className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white/80 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 text-center px-1">
              {lyrics.loading ? (
                <div className="text-xs text-white/55 py-8">Поиск синхронного текста на lrclib.net…</div>
              ) : lyrics.lines.length > 0 ? (
                lyrics.lines.map((line, idx) => {
                  const isActive = idx === activeLyricIdx;
                  const cleanLine = line.text.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').trim();
                  return (
                    <div
                      key={`${line.time_ms}_${idx}`}
                      ref={isActive ? activeLyricRef : undefined}
                      className={`transition-all duration-200 leading-snug ${
                        isActive ? 'text-[14.5px] font-bold text-white' : 'text-[12px] text-white/40'
                      }`}
                    >
                      {cleanLine}
                    </div>
                  );
                })
              ) : (
                <div className="text-xs text-white/50 py-8">{lyrics.error || 'Синхронный текст не найден'}</div>
              )}
            </div>
          </div>
        )}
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
            {(config.pinned_apps || []).filter(id => !missingApps.includes(id)).slice(0, 6).map((appId) => {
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
