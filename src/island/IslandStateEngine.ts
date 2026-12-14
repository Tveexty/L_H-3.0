import type {
  IslandActivityDescriptor,
  IslandActivityKind,
  IslandAlarmState,
  IslandCallState,
  IslandDownloadItem,
  IslandMediaSnapshot,
  IslandNotificationItem,
  IslandStopwatchState,
  IslandSystemEventItem,
  IslandTimerState,
  IslandV2Config,
} from './types';

// ==================== LUMA OS BETA H26.12.2: ISLAND STATE ENGINE ====================
// Strict 7-tier Activity Priority Queue + Dual Activity ("Second Bubble") Resolver:
// Priority order (Arusaky/Dynamic-Island- v1.7.4 reference):
//   1. Calls / Incoming Calls          (100)
//   2. Urgent Timer (<= 10 sec / Ring) (90)
//   3. Event Toasts & Notifications    (82 / 78)
//   4. Downloads & Network Transfers   (62)
//   5. Music (GSMTC)                   (50)
//   6. Normal Timer / Stopwatch / Alarm(40 / 38 / 34)
//   7. Idle                            (0)
// When >= 2 activities are active simultaneously, #1 occupies the main capsule and #2
// cleanly buds off into the circular satellite bubble on the right with liquid-drop separation!

export interface IslandStateInputs {
  config: IslandV2Config;
  media: IslandMediaSnapshot;
  notifications: IslandNotificationItem[];
  call: IslandCallState;
  downloads: IslandDownloadItem[];
  activeEvent: IslandSystemEventItem | null;
  timer: IslandTimerState;
  stopwatch: IslandStopwatchState;
  alarm: IslandAlarmState;
  swappedBubble: boolean;
  systemAccentHex: string;
}

export interface IslandResolvedLayout {
  primary: IslandActivityDescriptor;
  secondary: IslandActivityDescriptor | null;
  allActive: IslandActivityDescriptor[];
  resolvedAccentHex: string;
}

function makeDescriptor(
  kind: IslandActivityKind,
  priority: number,
  cfg: IslandV2Config,
  accentHex: string,
  urgentRed = false
): IslandActivityDescriptor {
  const s = cfg.activity_scale || 1.0;
  const baseH = cfg.idle_height || 34;

  switch (kind) {
    case 'call':
      return {
        kind,
        priority,
        accentHex: '#10b981',
        compactWidth: Math.round(292 * s),
        compactHeight: Math.round(Math.max(42, baseH + 8) * s),
        expandedWidth: 400,
        expandedHeight: 158,
      };
    case 'timer_urgent':
      return {
        kind,
        priority,
        accentHex: '#ef4444',
        compactWidth: Math.round(218 * s),
        compactHeight: Math.round(Math.max(38, baseH + 4) * s),
        expandedWidth: 368,
        expandedHeight: 162,
        urgentRed: true,
      };
    case 'event_toast':
      return {
        kind,
        priority,
        accentHex,
        compactWidth: Math.round(274 * s),
        compactHeight: Math.round(Math.max(40, baseH + 6) * s),
        expandedWidth: 360,
        expandedHeight: 112,
      };
    case 'notification':
      return {
        kind,
        priority,
        accentHex,
        compactWidth: Math.round(296 * s),
        compactHeight: Math.round(Math.max(40, baseH + 6) * s),
        expandedWidth: 410,
        expandedHeight: 196,
      };
    case 'download':
      return {
        kind,
        priority,
        accentHex: '#0ea5e9',
        compactWidth: Math.round(244 * s),
        compactHeight: Math.round(Math.max(36, baseH + 2) * s),
        expandedWidth: 382,
        expandedHeight: 148,
      };
    case 'music': {
      let expH = 216;
      if (cfg.lyrics_enabled) expH += 78;
      if (cfg.track_banner_enabled) expH += 44;
      if (cfg.expanded_music_style === 'flow_wave' || cfg.wave_seekbar_enabled) expH += 10;
      return {
        kind,
        priority,
        accentHex,
        compactWidth: Math.round((cfg.track_banner_enabled ? 248 : 228) * s),
        compactHeight: Math.round(Math.max(36, baseH + 2) * s),
        expandedWidth: 452,
        expandedHeight: expH,
      };
    }
    case 'timer':
      return {
        kind,
        priority,
        accentHex: '#f59e0b',
        compactWidth: Math.round(196 * s),
        compactHeight: Math.round(Math.max(36, baseH + 2) * s),
        expandedWidth: 368,
        expandedHeight: 162,
      };
    case 'stopwatch':
      return {
        kind,
        priority,
        accentHex: '#38bdf8',
        compactWidth: Math.round(202 * s),
        compactHeight: Math.round(Math.max(36, baseH + 2) * s),
        expandedWidth: 374,
        expandedHeight: 176,
      };
    case 'alarm':
      return {
        kind,
        priority,
        accentHex: '#a855f7',
        compactWidth: Math.round(198 * s),
        compactHeight: Math.round(Math.max(36, baseH + 2) * s),
        expandedWidth: 392,
        expandedHeight: 214,
      };
    case 'idle':
    default:
      return {
        kind: 'idle',
        priority: 0,
        accentHex,
        compactWidth: cfg.idle_display === 'dot' ? Math.max(96, cfg.idle_width * 0.72) : cfg.idle_width,
        compactHeight: cfg.idle_height,
        expandedWidth: 448,
        expandedHeight: 286,
        urgentRed,
      };
  }
}

export function resolveIslandActivities(input: IslandStateInputs): IslandResolvedLayout {
  const { config, media, notifications, call, downloads, activeEvent, timer, stopwatch, alarm, swappedBubble, systemAccentHex } =
    input;

  const albumAccent = media.dominant_hex || '#38bdf8';
  const baseAccent =
    config.border_mode === 'static'
      ? config.border_color || '#38bdf8'
      : config.border_mode === 'accent'
      ? systemAccentHex || '#38bdf8'
      : albumAccent;

  const active: IslandActivityDescriptor[] = [];

  // 1. Calls (Highest priority: 100)
  if (call.active) {
    active.push(makeDescriptor('call', 100, config, '#10b981'));
  }

  // 2. Urgent Timer (<= 10 seconds remaining or finished ringing: 90)
  if (timer.active && (timer.finished || (timer.running && timer.remainingSec <= 10))) {
    active.push(makeDescriptor('timer_urgent', 90, config, '#ef4444', true));
  }

  // 3a. Short System Event Toast (82)
  if (activeEvent) {
    active.push(makeDescriptor('event_toast', 82, config, activeEvent.accent_hex || baseAccent));
  }

  // 3b. Notifications (78)
  if (notifications.length > 0) {
    active.push(makeDescriptor('notification', 78, config, '#38bdf8'));
  }

  // 4. Downloads / Network active transfer (62)
  if (downloads.length > 0) {
    active.push(makeDescriptor('download', 62, config, '#0ea5e9'));
  }

  // 5. Music GSMTC (50)
  if (media.available && media.title) {
    active.push(makeDescriptor('music', media.is_playing ? 52 : 46, config, albumAccent));
  }

  // 6a. Regular Timer (40)
  if (timer.active && !(timer.finished || (timer.running && timer.remainingSec <= 10))) {
    active.push(makeDescriptor('timer', 40, config, '#f59e0b'));
  }

  // 6b. Stopwatch (38)
  if (stopwatch.active) {
    active.push(makeDescriptor('stopwatch', 38, config, '#38bdf8'));
  }

  // 6c. Alarm (34)
  if (alarm.enabled || alarm.ringing) {
    active.push(makeDescriptor('alarm', alarm.ringing ? 95 : 34, config, '#a855f7', alarm.ringing));
  }

  active.sort((a, b) => b.priority - a.priority);

  if (active.length === 0) {
    const idle = makeDescriptor('idle', 0, config, baseAccent);
    return { primary: idle, secondary: null, allActive: [idle], resolvedAccentHex: baseAccent };
  }

  let primary = active[0];
  let secondary: IslandActivityDescriptor | null = active.length >= 2 ? active[1] : null;

  // User clicked the detached Second Bubble -> swap Primary <-> Secondary!
  if (swappedBubble && secondary) {
    const tmp = primary;
    primary = secondary;
    secondary = tmp;
  }

  const resolvedAccentHex =
    primary.urgentRed
      ? '#ef4444'
      : config.border_mode === 'static'
      ? config.border_color
      : config.border_mode === 'accent'
      ? systemAccentHex
      : primary.accentHex || albumAccent;

  return { primary, secondary, allActive: active, resolvedAccentHex };
}
