// ==================== LUMA OS BETA H26.12.2: DYNAMIC ISLAND 2.0 TYPES ====================
// Full architectural mirror of Arusaky/Dynamic-Island- v1.7.4 adapted for Luma OS / Windows.

export type IslandAnimPreset = 'fruit' | 'spring' | 'smooth' | 'none';
export type IslandMaterial = 'pitch_black' | 'liquid_glass';
export type IslandBorderMode = 'static' | 'accent' | 'album';
export type IslandCoverShape = 'square' | 'circle';
export type IslandMusicStyle = 'classic' | 'waves';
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
  // Music & lyrics
  cover_shape: IslandCoverShape;
  expanded_music_style: IslandMusicStyle;
  lyrics_enabled: boolean;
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
  anim_elasticity: 68,
  material: 'pitch_black',
  border_mode: 'album',
  border_color: '#38bdf8',
  border_width: 1.0,
  glass_blur_px: 24,
  glass_sheen_enabled: true,
  cover_shape: 'square',
  expanded_music_style: 'waves',
  lyrics_enabled: true,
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

export interface IslandLyricLine {
  time_ms: number;
  text: string;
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
    | 'dnd'
    | string;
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
