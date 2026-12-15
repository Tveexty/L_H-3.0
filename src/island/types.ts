// ==================== LUMA OS BETA H26.12.4: DYNAMIC ISLAND 2.0 TYPES & KARAOKE WORD ENGINE ====================
// Full architectural mirror of Arusaky/Dynamic-Island- v1.7.4 + H26.12.4 upgrades:
// - Live Track Banner (track_banner_enabled)
// - Word-by-word Karaoke Lyrics Highlighting (lyrics_word_highlight)
// - Animated Moving Wave Player Style & Wave Timeline (flow_wave + wave_seekbar_enabled)
// - Full Native Rust Win32 Interactive Overlay synchronization over all external Windows apps.

export type IslandAnimPreset = 'fruit' | 'spring' | 'smooth' | 'none';
export type IslandMaterial = 'pitch_black' | 'liquid_glass';
export type IslandBorderMode = 'static' | 'accent' | 'album';
export type IslandCoverShape = 'square' | 'circle';
export type IslandMusicStyle = 'classic' | 'waves' | 'flow_wave';
export type IslandIdleDisplay = 'clock' | 'network' | 'dot' | 'autohide';
export type IslandGestureAction = 'expand' | 'open_app' | 'play_pause' | 'next_track' | 'screenshot';

export type IslandActivityKind =
  | 'call'
  | 'timer_urgent'
  | 'event_toast'
  | 'notification'
  | 'download'
  | 'music'
  | 'timer'
  | 'stopwatch'
  | 'alarm'
  | 'idle';

export interface IslandV2Config {
  enabled: boolean;
  native_overlay_enabled: boolean;
  game_auto_hide: boolean;
  show_in_fullscreen: boolean;
  // Precision geometry (0.5 px step)
  offset_x: number;
  top_margin: number;
  idle_width: number;
  idle_height: number;
  activity_scale: number;
  corner_radius: number;
  // Physics
  anim_preset: IslandAnimPreset;
  anim_duration: number;
  anim_elasticity: number;
  // Materials
  material: IslandMaterial;
  border_mode: IslandBorderMode;
  border_color: string;
  border_width: number;
  glass_blur_px: number;
  glass_sheen_enabled: boolean;
  // Music, Track Banner, Word Karaoke & Moving Wave
  cover_shape: IslandCoverShape;
  expanded_music_style: IslandMusicStyle;
  lyrics_enabled: boolean;
  lyrics_word_highlight: boolean;
  track_banner_enabled: boolean;
  wave_seekbar_enabled: boolean;
  // Idle display
  idle_display: IslandIdleDisplay;
  // Gestures
  click_action: IslandGestureAction;
  double_click_action: IslandGestureAction;
  long_press_action: IslandGestureAction;
  hotkey_hide: string;
  pinned_apps: string[];
}

export const DEFAULT_ISLAND_V2_CONFIG: IslandV2Config = {
  enabled: true,
  native_overlay_enabled: true,
  game_auto_hide: true,
  show_in_fullscreen: false,
  offset_x: 0,
  top_margin: 10,
  idle_width: 148,
  idle_height: 34,
  activity_scale: 1.0,
  corner_radius: 22,
  anim_preset: 'fruit',
  anim_duration: 1.0,
  anim_elasticity: 66,
  material: 'pitch_black',
  border_mode: 'album',
  border_color: '#38bdf8',
  border_width: 1.0,
  glass_blur_px: 24,
  glass_sheen_enabled: false,
  cover_shape: 'square',
  expanded_music_style: 'flow_wave',
  lyrics_enabled: true,
  lyrics_word_highlight: true,
  track_banner_enabled: true,
  wave_seekbar_enabled: true,
  idle_display: 'clock',
  click_action: 'expand',
  double_click_action: 'play_pause',
  long_press_action: 'open_app',
  hotkey_hide: 'Ctrl+Shift+I',
  pinned_apps: ['explorer', 'app_store', 'broadcast_studio', 'code_studio', 'terminal', 'settings'],
};

export interface IslandAudioEndpoint {
  id: string;
  name: string;
  is_default?: boolean;
  form_factor?: string;
}

export interface IslandMediaSnapshot {
  available: boolean;
  is_playing: boolean;
  title: string;
  artist: string;
  album?: string;
  source_app: string;
  position_sec: number;
  duration_sec: number;
  thumbnail_base64?: string;
  dominant_hex: string;
  audio_outputs?: IslandAudioEndpoint[];
  active_output_id?: string;
  updated_at_ms?: number;
}

export interface IslandLyricWord {
  text: string;
  start_ms: number;
  end_ms: number;
}

export interface IslandLyricLine {
  time_ms: number;
  text: string;
  words?: IslandLyricWord[];
}

export interface IslandLyricsState {
  loading: boolean;
  synced: boolean;
  track: string;
  artist: string;
  lines: IslandLyricLine[];
  error?: string;
}

export interface IslandNotificationItem {
  id: string;
  app: string;
  sender: string;
  title: string;
  body: string;
  avatar?: string;
  timestamp: number;
  can_reply: boolean;
  win_notif_id?: number;
}

export interface IslandCallState {
  active: boolean;
  id?: string;
  app?: string;
  caller?: string;
  subtitle?: string;
  avatar?: string;
  state?: 'incoming' | 'active';
  started_at_ms?: number;
}

export interface IslandDownloadItem {
  id: string;
  label: string;
  source: string;
  percent: number;
  speed_kbps: number;
  done_bytes?: number;
  total_bytes?: number;
}

export interface IslandSystemEventItem {
  id: number;
  kind:
    | 'charge_on'
    | 'charge_off'
    | 'battery_low'
    | 'bt_connect'
    | 'bt_disconnect'
    | 'usb_in'
    | 'usb_out'
    | 'wifi'
    | 'volume'
    | 'mute'
    | 'mic'
    | 'dnd';
  title: string;
  subtitle?: string;
  percent: number;
  accent_hex?: string;
  created_at_ms: number;
  duration_ms: number;
}

export interface IslandTimerState {
  active: boolean;
  running: boolean;
  totalSec: number;
  remainingSec: number;
  finished: boolean;
  label?: string;
}

export interface IslandStopwatchState {
  active: boolean;
  running: boolean;
  elapsedMs: number;
  laps: number[];
}

export interface IslandAlarmState {
  enabled: boolean;
  hour: number;
  minute: number;
  ringing: boolean;
  label: string;
}

export interface IslandTelemetryMini {
  battery_present: boolean;
  battery_percent: number;
  battery_charging: boolean;
  net_down_mbps: number;
  net_up_mbps: number;
  cpu_percent: number;
  ram_percent: number;
  city?: string;
  weather_temp_c?: number;
  weather_desc?: string;
}

export interface IslandActivityDescriptor {
  kind: IslandActivityKind;
  priority: number;
  accentHex: string;
  compactWidth: number;
  compactHeight: number;
  expandedWidth: number;
  expandedHeight: number;
  urgentRed?: boolean;
}

const INLINE_WORD_TAG_RE = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>\s*([^<]+)/g;

function parseTagMs(mStr: string, sStr: string, fStr?: string): number {
  const mins = parseInt(mStr, 10) || 0;
  const secs = parseInt(sStr, 10) || 0;
  let ms = 0;
  if (fStr) {
    const padded = fStr.length === 1 ? `${fStr}00` : fStr.length === 2 ? `${fStr}0` : fStr.slice(0, 3);
    ms = parseInt(padded, 10) || 0;
  }
  return (mins * 60 + secs) * 1000 + ms;
}

/**
 * Computes word-by-word karaoke timings for a lyric line:
 * 1) Uses exact Enhanced LRC `<mm:ss.xx>word` timestamps if present;
 * 2) Otherwise distributes `[lineStartMs .. lineEndMs]` across words weighted by
 *    character/vowel length and punctuation breath pauses.
 */
export function computeLyricWords(rawText: string, lineStartMs: number, lineEndMs: number): IslandLyricWord[] {
  const trimmed = (rawText || '').trim();
  if (!trimmed || trimmed === '♪') {
    return trimmed ? [{ text: trimmed, start_ms: lineStartMs, end_ms: Math.max(lineStartMs + 400, lineEndMs) }] : [];
  }

  // 1. Check Enhanced LRC word tags: <00:14.20>Word
  if (trimmed.includes('<') && trimmed.includes('>')) {
    const tagged: { ms: number; word: string }[] = [];
    INLINE_WORD_TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = INLINE_WORD_TAG_RE.exec(trimmed)) !== null) {
      const w = m[4].trim();
      if (w) {
        tagged.push({ ms: parseTagMs(m[1], m[2], m[3]), word: w });
      }
    }
    if (tagged.length > 0) {
      return tagged.map((item, idx) => ({
        text: item.word,
        start_ms: item.ms,
        end_ms: idx + 1 < tagged.length ? Math.max(item.ms + 80, tagged[idx + 1].ms) : Math.max(item.ms + 300, lineEndMs),
      }));
    }
  }

  // 2. Smart syllable & punctuation weighted interpolation
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const effectiveSpan = Math.max(450, Math.min(8500, (lineEndMs - lineStartMs) * 0.9));

  const weights = tokens.map((tok) => {
    const cleanLen = tok.replace(/[^\p{L}\p{N}]/gu, '').length || 1;
    const vowels = (tok.match(/[aeiouyаеёиоуыэюя]/gi) || []).length;
    const punctPause = /[,.;:!?—–-]$/.test(tok) ? 1.45 : 0;
    return Math.max(1.1, cleanLen * 0.65 + vowels * 0.85 + punctPause);
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  let cursor = lineStartMs;
  return tokens.map((tok, i) => {
    const dur = (weights[i] / totalWeight) * effectiveSpan;
    const start = Math.round(cursor);
    const end = Math.round(cursor + dur);
    cursor += dur;
    return { text: tok, start_ms: start, end_ms: Math.max(start + 60, end) };
  });
}

export interface ActiveKaraokeSnapshot {
  lineIdx: number;
  lineText: string;
  nextLineText: string;
  words: IslandLyricWord[];
  activeWordIdx: number;
  activeWordProgress: number; // 0..1 within active word
}

export function resolveActiveKaraokeState(
  lines: IslandLyricLine[],
  positionSec: number,
  durationSec: number
): ActiveKaraokeSnapshot {
  if (!lines || lines.length === 0) {
    return { lineIdx: -1, lineText: '', nextLineText: '', words: [], activeWordIdx: -1, activeWordProgress: 0 };
  }
  const posMs = Math.max(0, positionSec * 1000);
  let lineIdx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time_ms <= posMs + 120) {
      lineIdx = i;
    } else {
      break;
    }
  }
  const curLine = lines[lineIdx];
  const nextLine = lineIdx + 1 < lines.length ? lines[lineIdx + 1] : null;
  const fallbackEnd = durationSec > 0 ? durationSec * 1000 : curLine.time_ms + 4200;
  const lineEndMs = nextLine ? Math.max(curLine.time_ms + 500, nextLine.time_ms) : Math.max(curLine.time_ms + 3600, fallbackEnd);

  const cleanText = curLine.text.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').trim();
  const nextClean = nextLine ? nextLine.text.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').trim() : '';
  const words = curLine.words && curLine.words.length > 0 ? curLine.words : computeLyricWords(curLine.text, curLine.time_ms, lineEndMs);

  let activeWordIdx = -1;
  let activeWordProgress = 0;
  for (let w = 0; w < words.length; w++) {
    const wd = words[w];
    if (posMs >= wd.start_ms && posMs <= wd.end_ms) {
      activeWordIdx = w;
      const span = Math.max(40, wd.end_ms - wd.start_ms);
      activeWordProgress = Math.max(0, Math.min(1, (posMs - wd.start_ms) / span));
      break;
    }
    if (posMs > wd.end_ms) {
      activeWordIdx = w;
      activeWordProgress = 1;
    }
  }
  if (activeWordIdx === -1 && words.length > 0 && posMs < words[0].start_ms) {
    activeWordIdx = 0;
    activeWordProgress = 0;
  }

  return {
    lineIdx,
    lineText: cleanText,
    nextLineText: nextClean,
    words,
    activeWordIdx,
    activeWordProgress,
  };
}
