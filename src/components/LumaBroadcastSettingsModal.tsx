import React, { useState } from 'react';
import {
  Cpu,
  FolderOpen,
  Keyboard,
  Monitor,
  Radio,
  Settings,
  Sliders,
  Video,
  Volume2,
  Wrench,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';

export interface BroadcastCodecInfo {
  id: string;
  ffmpeg_name: string;
  name: string;
  family: string;
  kind: 'video' | 'audio';
  hardware: boolean;
  vendor: string;
  available: boolean;
  browser_mime?: string;
  description: string;
}

export interface WindowsMonitorInfo {
  index: number;
  id: string;
  name: string;
  primary: boolean;
  width: number;
  height: number;
  refresh_hz: number;
}

export interface WindowsOpenApp {
  pid: number;
  name: string;
  friendly_name?: string;
  title: string;
}

export interface WindowsAudioDevice {
  id: string;
  name: string;
  kind: 'output' | 'input';
  is_default: boolean;
  form_factor?: string;
}

export interface StudioSource {
  id: string;
  kind: 'display' | 'window' | 'game' | 'webcam' | 'text' | 'image' | 'color' | 'browser';
  name: string;
  visible: boolean;
  locked: boolean;
  x: number; // % 0..100
  y: number; // % 0..100
  w: number; // % 5..100
  h: number; // % 5..100
  opacity: number; // 0..100
  chromaKey?: boolean;
  chromaColor?: string;
  chromaSimilarity?: number; // 1..150
  textContent?: string;
  colorValue?: string;
  imageUrl?: string;
  browserUrl?: string;
  monitorIndex?: number;
  targetWindowTitle?: string;
  filters?: {
    brightness?: number;
    contrast?: number;
    saturate?: number;
    hueRotate?: number;
    sepia?: number;
    cropLeft?: number;
    cropRight?: number;
    cropTop?: number;
    cropBottom?: number;
    maskShape?: 'none' | 'rounded' | 'circle';
    scrollSpeedX?: number;
    flipH?: boolean;
    flipV?: boolean;
    rotationDeg?: number;
  };
}

export interface StudioScene {
  id: string;
  name: string;
  sources: StudioSource[];
}

export interface AudioTrack {
  id: string;
  name: string;
  kind: 'desktop' | 'mic' | 'media';
  volume: number; // 0..100
  muted: boolean;
  monitor: 'off' | 'monitor_only' | 'monitor_and_output';
  syncOffsetMs: number;
  tracks: [boolean, boolean, boolean, boolean, boolean, boolean];
  noiseSuppression: boolean;
  noiseGate: boolean;
  compressor: boolean;
  limiter: boolean;
  deviceId?: string;
}

export interface RecordingFile {
  name: string;
  path: string;
  size_bytes: number;
  mod_time: number;
  ext: string;
}

export interface AudioTrackOutputCfg {
  bitrate: number;
  name: string;
}

export interface BroadcastConfig {
  // General (Общие)
  language: string;
  studio_theme: string;
  confirm_stream_start: boolean;
  confirm_stream_stop: boolean;
  confirm_rec_stop: boolean;
  auto_record_on_stream: boolean;
  keep_rec_when_stream_stops: boolean;
  hide_studio_from_capture: boolean;
  snapping_enabled: boolean;
  snap_sensitivity: number;
  double_click_transition: boolean;
  tray_icon: boolean;

  // Stream (Трансляция)
  stream_service: string;
  stream_proto: string;
  stream_server: string;
  stream_key: string;
  ignore_streaming_limits: boolean;

  // Output (Вывод: Простой / Расширенный)
  output_mode: 'simple' | 'advanced';
  video_codec: string;
  rec_video_codec: string;
  audio_codec: string;
  container: string;
  rec_quality: string;
  rec_path: string;
  rec_file_format: string;
  rec_split_mode: 'none' | 'time' | 'size';
  rec_split_value: number;
  rec_tracks: [boolean, boolean, boolean, boolean, boolean, boolean];
  stream_audio_track: number;
  twitch_vod_track: boolean;
  rate_control: string;
  video_bitrate_kbps: number;
  rec_bitrate_kbps: number;
  cqp_level: number;
  audio_bitrate_kbps: number;
  preset: string;
  tuning: string;
  multipass: string;
  profile: string;
  look_ahead: boolean;
  psycho_visual_tuning: boolean;
  gpu_index: number;
  keyframe_sec: number;
  b_frames: number;
  rescale_output: boolean;
  rescale_width: number;
  rescale_height: number;
  audio_tracks_cfg: AudioTrackOutputCfg[];
  replay_enabled: boolean;
  replay_sec: number;
  replay_max_ram_mb: number;
  replay_prefix: string;

  // Audio (Аудио)
  audio_sample_rate: number;
  audio_channels: string;
  desktop_audio_1: string;
  desktop_audio_2: string;
  mic_aux_1: string;
  mic_aux_2: string;
  mic_aux_3: string;
  mic_aux_4: string;
  meter_decay_rate: 'fast' | 'medium' | 'slow';
  peak_meter_type: 'sample' | 'true_peak';
  monitoring_device: string;
  disable_windows_ducking: boolean;

  // Video (Видео)
  base_width: number;
  base_height: number;
  width: number;
  height: number;
  downscale: string;
  fps: number;

  // Hotkeys (Горячие клавиши)
  hotkeys: Record<string, string>;

  // Advanced (Расширенные)
  process_priority: string;
  renderer: string;
  color_format: string;
  color_space: string;
  color_range: string;
  sdr_white_level_nits: number;
  hdr_nominal_peak_nits: number;
  auto_remux_mp4: boolean;
  stream_delay_enabled: boolean;
  stream_delay_sec: number;
  stream_delay_preserve: boolean;
  auto_reconnect: boolean;
  reconnect_delay_sec: number;
  reconnect_max_retries: number;
  bind_ip: string;
  dynamic_bitrate: boolean;
  network_optimizations: boolean;
  browser_hw_accel: boolean;
}

export const DEFAULT_CONFIG: BroadcastConfig = {
  language: 'Русский (ru-RU)',
  studio_theme: 'Luma Dark (OBS Yami)',
  confirm_stream_start: false,
  confirm_stream_stop: true,
  confirm_rec_stop: false,
  auto_record_on_stream: false,
  keep_rec_when_stream_stops: true,
  hide_studio_from_capture: false,
  snapping_enabled: true,
  snap_sensitivity: 10,
  double_click_transition: true,
  tray_icon: true,

  stream_service: 'Twitch',
  stream_proto: 'RTMP',
  stream_server: 'rtmp://live.twitch.tv/app',
  stream_key: '',
  ignore_streaming_limits: false,

  output_mode: 'advanced',
  video_codec: 'h264_nvenc',
  rec_video_codec: 'same_as_stream',
  audio_codec: 'aac',
  container: 'mkv',
  rec_quality: 'high',
  rec_path: '',
  rec_file_format: '%CCYY-%MM-%DD %hh-%mm-%ss',
  rec_split_mode: 'none',
  rec_split_value: 60,
  rec_tracks: [true, true, false, false, false, false],
  stream_audio_track: 1,
  twitch_vod_track: false,
  rate_control: 'CBR',
  video_bitrate_kbps: 8000,
  rec_bitrate_kbps: 20000,
  cqp_level: 18,
  audio_bitrate_kbps: 192,
  preset: 'p5',
  tuning: 'hq',
  multipass: 'qres',
  profile: 'high',
  look_ahead: false,
  psycho_visual_tuning: true,
  gpu_index: 0,
  keyframe_sec: 2,
  b_frames: 2,
  rescale_output: false,
  rescale_width: 1920,
  rescale_height: 1080,
  audio_tracks_cfg: [
    { bitrate: 192, name: 'Общий микс (Эфир)' },
    { bitrate: 192, name: 'Аудио рабочего стола' },
    { bitrate: 160, name: 'Микрофон / Голос' },
    { bitrate: 160, name: 'Discord / Голосовой чат' },
    { bitrate: 160, name: 'Музыка / VOD' },
    { bitrate: 160, name: 'Алерты / Звуки' },
  ],
  replay_enabled: true,
  replay_sec: 30,
  replay_max_ram_mb: 512,
  replay_prefix: 'Replay',

  audio_sample_rate: 48000,
  audio_channels: 'stereo',
  desktop_audio_1: 'default',
  desktop_audio_2: 'disabled',
  mic_aux_1: 'default',
  mic_aux_2: 'disabled',
  mic_aux_3: 'disabled',
  mic_aux_4: 'disabled',
  meter_decay_rate: 'fast',
  peak_meter_type: 'sample',
  monitoring_device: 'default',
  disable_windows_ducking: true,

  base_width: 1920,
  base_height: 1080,
  width: 1920,
  height: 1080,
  downscale: 'Lanczos',
  fps: 60,

  hotkeys: {
    start_stream: '',
    stop_stream: '',
    start_record: 'F9',
    stop_record: 'F10',
    pause_record: 'F11',
    toggle_replay: '',
    save_replay: 'F8',
    toggle_vcam: '',
    toggle_studio_mode: '',
    transition: 'Ctrl+Shift+T',
    mute_desktop: '',
    mute_mic: 'Ctrl+Shift+M',
  },

  process_priority: 'above_normal',
  renderer: 'Direct3D 11',
  color_format: 'NV12',
  color_space: 'Rec.709',
  color_range: 'Limited',
  sdr_white_level_nits: 300,
  hdr_nominal_peak_nits: 1000,
  auto_remux_mp4: false,
  stream_delay_enabled: false,
  stream_delay_sec: 20,
  stream_delay_preserve: true,
  auto_reconnect: true,
  reconnect_delay_sec: 2,
  reconnect_max_retries: 25,
  bind_ip: 'default',
  dynamic_bitrate: true,
  network_optimizations: true,
  browser_hw_accel: true,
};

export type ObsSettingsTabId =
  | 'general'
  | 'stream'
  | 'output'
  | 'audio'
  | 'video'
  | 'hotkeys'
  | 'advanced'
  | 'recordings';

const STREAM_SERVICES: {
  id: string;
  label: string;
  proto: string;
  servers: { label: string; url: string }[];
}[] = [
  {
    id: 'Twitch',
    label: 'Twitch',
    proto: 'RTMP',
    servers: [
      { label: 'Авто (Рекомендуется)', url: 'rtmp://ingest.global-contribute.live-video.net/app' },
      { label: 'Европа: Франкфурт / Варшава', url: 'rtmp://live-fra.twitch.tv/app' },
      { label: 'Европа: Стокгольм', url: 'rtmp://live-arn.twitch.tv/app' },
      { label: 'Основной RTMP', url: 'rtmp://live.twitch.tv/app' },
    ],
  },
  {
    id: 'YouTube',
    label: 'YouTube - RTMPS',
    proto: 'RTMPS',
    servers: [
      { label: 'Primary YouTube ingest server', url: 'rtmps://a.rtmps.youtube.com/live2' },
      { label: 'Backup YouTube ingest server', url: 'rtmps://b.rtmps.youtube.com/live2?backup=1' },
      { label: 'YouTube HLS / RTMP', url: 'rtmp://a.rtmp.youtube.com/live2' },
    ],
  },
  {
    id: 'VK Видео',
    label: 'VK Видео / VK Play Live',
    proto: 'RTMP',
    servers: [
      { label: 'VK Видео Live (Основной)', url: 'rtmp://ovsu.mycdn.me/input/' },
      { label: 'VK Play Live (Москва)', url: 'rtmp://msk.rtmp.vkplay.live/live/' },
    ],
  },
  {
    id: 'Kick',
    label: 'Kick',
    proto: 'RTMPS',
    servers: [
      { label: 'Kick Global Ingest (RTMPS)', url: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app' },
    ],
  },
  {
    id: 'Restream',
    label: 'Restream.io (Мультистрим)',
    proto: 'RTMP',
    servers: [
      { label: 'Автовыбор узла', url: 'rtmp://live.restream.io/live' },
    ],
  },
  {
    id: 'Custom',
    label: 'Пользовательский (RTMP / RTMPS / SRT / WHIP)',
    proto: 'RTMP',
    servers: [
      { label: 'Локальный SRT', url: 'srt://127.0.0.1:9000?mode=caller' },
      { label: 'Пользовательский RTMP', url: 'rtmp://127.0.0.1/live' },
    ],
  },
];

const HOTKEY_ROWS: { key: string; label: string }[] = [
  { key: 'start_stream', label: 'Запустить трансляцию' },
  { key: 'stop_stream', label: 'Остановить трансляцию' },
  { key: 'start_record', label: 'Начать запись' },
  { key: 'stop_record', label: 'Остановить запись' },
  { key: 'pause_record', label: 'Пауза / Возобновить запись' },
  { key: 'toggle_replay', label: 'Запустить / Остановить буфер повтора' },
  { key: 'save_replay', label: 'Сохранить повтор из буфера' },
  { key: 'toggle_vcam', label: 'Запустить / Остановить виртуальную камеру' },
  { key: 'toggle_studio_mode', label: 'Переключить Режим студии' },
  { key: 'transition', label: 'Переход (Режим студии)' },
  { key: 'mute_desktop', label: 'Откл./Вкл. звук: Аудио рабочего стола' },
  { key: 'mute_mic', label: 'Откл./Вкл. звук: Микрофон / Aux' },
];

export const LumaBroadcastSettingsModal: React.FC<{
  open: boolean;
  initialTab: ObsSettingsTabId;
  onClose: () => void;
  config: BroadcastConfig;
  setConfig: React.Dispatch<React.SetStateAction<BroadcastConfig>>;
  codecs: BroadcastCodecInfo[];
  monitors: WindowsMonitorInfo[];
  audioOutputs: WindowsAudioDevice[];
  audioInputs: WindowsAudioDevice[];
  scenes: StudioScene[];
  recordings: RecordingFile[];
  outputDir: string;
  isDark: boolean;
  onRefreshHardware: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}> = ({
  open,
  initialTab,
  onClose,
  config,
  setConfig,
  codecs,
  monitors,
  audioOutputs,
  audioInputs,
  scenes,
  recordings,
  outputDir,
  isDark,
  onRefreshHardware,
  onPushToast,
}) => {
  const [tab, setTab] = useState<ObsSettingsTabId>(initialTab);
  const [outputSubTab, setOutputSubTab] = useState<'stream' | 'record' | 'audio' | 'replay'>('stream');
  const [showKey, setShowKey] = useState(false);
  const [capturingHotkey, setCapturingHotkey] = useState<string | null>(null);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  if (!open) return null;

  const videoCodecs = codecs.filter((c) => c.kind === 'video');
  const audioCodecs = codecs.filter((c) => c.kind === 'audio');
  const inputCls = isDark
    ? 'w-full px-2.5 py-1.5 rounded-lg bg-[#0c0f17] border border-white/15 text-xs text-white outline-none focus:border-sky-500'
    : 'w-full px-2.5 py-1.5 rounded-lg bg-zinc-100 border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-sky-500';
  const sectionCls = isDark
    ? 'p-3.5 rounded-xl border border-white/10 bg-white/[0.03] space-y-3'
    : 'p-3.5 rounded-xl border border-zinc-200 bg-zinc-50 space-y-3';

  const patch = (p: Partial<BroadcastConfig>) => setConfig((prev) => ({ ...prev, ...p }));

  const formatHotkey = (e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      setCapturingHotkey(null);
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (capturingHotkey) {
        patch({ hotkeys: { ...config.hotkeys, [capturingHotkey]: '' } });
      }
      setCapturingHotkey(null);
      return;
    }
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const parts: string[] = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    const main = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    parts.push(main);
    if (capturingHotkey) {
      patch({ hotkeys: { ...config.hotkeys, [capturingHotkey]: parts.join('+') } });
    }
    setCapturingHotkey(null);
  };

  const primaryMon = monitors.find((m) => m.primary) || monitors[0];
  const curServiceObj = STREAM_SERVICES.find((s) => s.id === config.stream_service) || STREAM_SERVICES[0];

  const TABS: { id: ObsSettingsTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'general', label: 'Общие', icon: Settings },
    { id: 'stream', label: 'Трансляция', icon: Radio },
    { id: 'output', label: 'Вывод', icon: Sliders },
    { id: 'audio', label: 'Аудио', icon: Volume2 },
    { id: 'video', label: 'Видео', icon: Video },
    { id: 'hotkeys', label: 'Горячие клавиши', icon: Keyboard },
    { id: 'advanced', label: 'Расширенные', icon: Wrench },
    { id: 'recordings', label: `Записи (${recordings.length})`, icon: FolderOpen },
  ];

  return (
    <div className="fixed inset-0 z-[950] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
      <div
        className={`w-full max-w-5xl h-[86vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark ? 'bg-[#121622] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-zinc-900'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </span>
            <div>
              <div className="font-black text-sm leading-tight">Настройки Luma Broadcast Studio</div>
              <div className="text-[10.5px] opacity-60">
                Полная совместимость с профилем настроек OBS Studio · {videoCodecs.length} видео / {audioCodecs.length} аудио кодеков
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onRefreshHardware();
                onPushToast('Оборудование обновлено', 'Обновлены мониторы, кодеки и аудиоустройства Windows', 'info');
              }}
              className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/15 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Обновить устройства
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left OBS-style navigation sidebar + Right Content */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <div className="w-48 shrink-0 border-r border-white/10 p-2 space-y-1 overflow-y-auto">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                  tab === id ? 'bg-sky-500 text-white shadow' : 'hover:bg-white/[0.06] opacity-80'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* ==================== 1. ОБЩИЕ (GENERAL) ==================== */}
            {tab === 'general' && (
              <div className="space-y-4">
                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Общие</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Язык интерфейса</span>
                      <select value={config.language} onChange={(e) => patch({ language: e.target.value })} className={inputCls}>
                        <option value="Русский (ru-RU)">Русский (ru-RU)</option>
                        <option value="English (en-US)">English (en-US)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Тема оформления</span>
                      <select value={config.studio_theme} onChange={(e) => patch({ studio_theme: e.target.value })} className={inputCls}>
                        <option value="Luma Dark (OBS Yami)">Luma Dark (OBS Yami)</option>
                        <option value="OBS Dark Classic">OBS Dark Classic</option>
                        <option value="Luma Glass">Luma Glass</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Вывод и подтверждения</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ['confirm_stream_start', 'Показывать диалог подтверждения при запуске трансляции'],
                        ['confirm_stream_stop', 'Показывать диалог подтверждения при остановке трансляции'],
                        ['confirm_rec_stop', 'Показывать диалог подтверждения при остановке записи'],
                        ['auto_record_on_stream', 'Автоматически записывать при трансляции'],
                        ['keep_rec_when_stream_stops', 'Продолжать запись после остановки трансляции'],
                        ['hide_studio_from_capture', 'Скрывать окно студии при захвате экрана'],
                        ['tray_icon', 'Включить значок области уведомлений'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <label key={k} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(config[k])}
                          onChange={(e) => patch({ [k]: e.target.checked })}
                          className="accent-sky-500"
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Привязка источников и Режим студии</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={config.snapping_enabled}
                        onChange={(e) => patch({ snapping_enabled: e.target.checked })}
                        className="accent-sky-500"
                      />
                      <span>Привязка выравнивания источников к краям холста</span>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Чувствительность привязки: {config.snap_sensitivity} пикс.</span>
                      <input
                        type="range"
                        min={2}
                        max={30}
                        value={config.snap_sensitivity}
                        onChange={(e) => patch({ snap_sensitivity: Number(e.target.value) })}
                        className="w-full accent-sky-500"
                      />
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={config.double_click_transition}
                        onChange={(e) => patch({ double_click_transition: e.target.checked })}
                        className="accent-sky-500"
                      />
                      <span>Переход к сцене по двойному клику в режиме студии</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 2. ТРАНСЛЯЦИЯ (STREAM) ==================== */}
            {tab === 'stream' && (
              <div className={sectionCls}>
                <div className="font-black text-xs uppercase tracking-wider text-sky-400">Подключение к трансляции</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold opacity-75">Сервис</span>
                    <select
                      value={config.stream_service}
                      onChange={(e) => {
                        const found = STREAM_SERVICES.find((s) => s.id === e.target.value);
                        patch({
                          stream_service: e.target.value,
                          stream_proto: found?.proto || 'RTMP',
                          stream_server: found?.servers[0]?.url || config.stream_server,
                        });
                      }}
                      className={inputCls}
                    >
                      {STREAM_SERVICES.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold opacity-75">Протокол передачи</span>
                    <select value={config.stream_proto} onChange={(e) => patch({ stream_proto: e.target.value })} className={inputCls}>
                      {['RTMP', 'RTMPS', 'SRT', 'RIST', 'WHIP'].map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] font-bold opacity-75">Сервер (узел приёма)</span>
                    <div className="flex flex-wrap gap-1.5 mb-1.5">
                      {curServiceObj.servers.map((srv) => (
                        <button
                          key={srv.url}
                          type="button"
                          onClick={() => patch({ stream_server: srv.url })}
                          className={`px-2 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer ${
                            config.stream_server === srv.url ? 'bg-sky-500 text-white' : 'bg-white/[0.06] hover:bg-white/12'
                          }`}
                        >
                          {srv.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={config.stream_server}
                      onChange={(e) => patch({ stream_server: e.target.value })}
                      placeholder="rtmp://live.twitch.tv/app"
                      className={`${inputCls} font-mono`}
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] font-bold opacity-75">Ключ потока (Stream Key)</span>
                    <div className="flex gap-2">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={config.stream_key}
                        onChange={(e) => patch({ stream_key: e.target.value })}
                        placeholder="live_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                        className={`${inputCls} font-mono flex-1`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        className="px-3 rounded-lg bg-white/10 hover:bg-white/15 flex items-center gap-1 text-xs font-bold cursor-pointer"
                      >
                        {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {showKey ? 'Скрыть' : 'Показать'}
                      </button>
                    </div>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-xs sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={config.ignore_streaming_limits}
                      onChange={(e) => patch({ ignore_streaming_limits: e.target.checked })}
                      className="accent-sky-500"
                    />
                    <span>Игнорировать рекомендации и лимиты битрейта сервиса потокового вещания</span>
                  </label>
                </div>
              </div>
            )}

            {/* ==================== 3. ВЫВОД (OUTPUT: SIMPLE / ADVANCED) ==================== */}
            {tab === 'output' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-white/10 bg-white/[0.03]">
                  <span className="font-bold text-xs">Режим вывода</span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['simple', 'Простой'],
                        ['advanced', 'Расширенный'],
                      ] as const
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => patch({ output_mode: m })}
                        className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          config.output_mode === m ? 'bg-sky-500 text-white' : 'bg-white/[0.07] hover:bg-white/15'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {config.output_mode === 'simple' ? (
                  <>
                    <div className={sectionCls}>
                      <div className="font-black text-xs uppercase tracking-wider text-sky-400">Потоковое вещание</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="space-y-1">
                          <span className="text-[11px] font-bold opacity-75">Битрейт видео (kbps)</span>
                          <input type="number" min={500} max={80000} step={250} value={config.video_bitrate_kbps} onChange={(e) => patch({ video_bitrate_kbps: Number(e.target.value) })} className={inputCls} />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-bold opacity-75">Кодировщик видео (все 20 кодеков)</span>
                          <select value={config.video_codec} onChange={(e) => patch({ video_codec: e.target.value })} className={inputCls}>
                            {videoCodecs.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} [{c.vendor} · {c.family}]
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-bold opacity-75">Битрейт аудио</span>
                          <select value={config.audio_bitrate_kbps} onChange={(e) => patch({ audio_bitrate_kbps: Number(e.target.value) })} className={inputCls}>
                            {[64, 96, 128, 160, 192, 256, 320].map((b) => <option key={b} value={b}>{b} kbps</option>)}
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-bold opacity-75">Кодировщик аудио</span>
                          <select value={config.audio_codec} onChange={(e) => patch({ audio_codec: e.target.value })} className={inputCls}>
                            {audioCodecs.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.ffmpeg_name})</option>)}
                          </select>
                        </label>
                      </div>
                    </div>

                    <div className={sectionCls}>
                      <div className="font-black text-xs uppercase tracking-wider text-sky-400">Запись</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="space-y-1 sm:col-span-2">
                          <span className="text-[11px] font-bold opacity-75">Путь записи</span>
                          <input type="text" value={config.rec_path || outputDir} onChange={(e) => patch({ rec_path: e.target.value })} className={`${inputCls} font-mono`} />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-bold opacity-75">Качество записи</span>
                          <select value={config.rec_quality} onChange={(e) => patch({ rec_quality: e.target.value })} className={inputCls}>
                            <option value="same">Как у трансляции</option>
                            <option value="high">Высокое качество, средний размер файла</option>
                            <option value="indistinguishable">Неотличимое качество, большой размер файла</option>
                            <option value="lossless">Без потерь (Lossless), огромный размер</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[11px] font-bold opacity-75">Формат записи (контейнер)</span>
                          <select value={config.container} onChange={(e) => patch({ container: e.target.value })} className={inputCls}>
                            {['mkv', 'mp4', 'fmp4', 'mov', 'webm', 'flv', 'ts', 'avi'].map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}
                          </select>
                        </label>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* 4 Exact OBS Advanced Output Sub-tabs */}
                    <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-2">
                      {(
                        [
                          ['stream', 'Потоковое вещание'],
                          ['record', 'Запись'],
                          ['audio', 'Аудио (6 дорожек)'],
                          ['replay', 'Буфер повтора'],
                        ] as const
                      ).map(([sid, slbl]) => (
                        <button
                          key={sid}
                          type="button"
                          onClick={() => setOutputSubTab(sid)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            outputSubTab === sid ? 'bg-sky-500 text-white' : 'bg-white/[0.06] hover:bg-white/12'
                          }`}
                        >
                          {slbl}
                        </button>
                      ))}
                    </div>

                    {outputSubTab === 'stream' && (
                      <div className="space-y-3">
                        <div className={sectionCls}>
                          <div className="font-black text-xs uppercase tracking-wider text-sky-400">Настройки кодировщика потокового вещания</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Звуковая дорожка</span>
                              <div className="flex gap-1.5">
                                {[1, 2, 3, 4, 5, 6].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => patch({ stream_audio_track: n })}
                                    className={`w-7 h-7 rounded-lg font-mono font-bold text-xs cursor-pointer ${
                                      config.stream_audio_track === n ? 'bg-sky-500 text-white' : 'bg-white/[0.07]'
                                    }`}
                                  >
                                    {n}
                                  </button>
                                ))}
                              </div>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer text-xs pt-5">
                              <input type="checkbox" checked={config.twitch_vod_track} onChange={(e) => patch({ twitch_vod_track: e.target.checked })} className="accent-sky-500" />
                              <span>Звуковая дорожка Twitch VOD (дорожка 2)</span>
                            </label>
                            <label className="space-y-1 sm:col-span-2">
                              <span className="text-[11px] font-bold opacity-75 flex items-center gap-1.5">
                                <Cpu className="w-3.5 h-3.5 text-sky-400" /> Кодировщик видео (NVENC / AMF / QuickSync / x264 / AV1 / ProRes)
                              </span>
                              <select value={config.video_codec} onChange={(e) => patch({ video_codec: e.target.value })} className={inputCls}>
                                {videoCodecs.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name} — {c.vendor} ({c.family}) {c.available ? '✓' : ''}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Кодировщик аудио</span>
                              <select value={config.audio_codec} onChange={(e) => patch({ audio_codec: e.target.value })} className={inputCls}>
                                {audioCodecs.map((c) => (
                                  <option key={c.id} value={c.id}>{c.name} ({c.ffmpeg_name})</option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Управление битрейтом</span>
                              <select value={config.rate_control} onChange={(e) => patch({ rate_control: e.target.value })} className={inputCls}>
                                {['CBR', 'VBR', 'CQP', 'CRF', 'Lossless'].map((x) => <option key={x} value={x}>{x}</option>)}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Битрейт: {config.video_bitrate_kbps} kbps</span>
                              <input type="number" min={500} max={100000} step={250} value={config.video_bitrate_kbps} onChange={(e) => patch({ video_bitrate_kbps: Number(e.target.value) })} className={inputCls} />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Интервал ключевых кадров (0 = авто), сек</span>
                              <input type="number" min={0} max={10} value={config.keyframe_sec} onChange={(e) => patch({ keyframe_sec: Number(e.target.value) })} className={inputCls} />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Предустановка (Preset)</span>
                              <select value={config.preset} onChange={(e) => patch({ preset: e.target.value })} className={inputCls}>
                                <option value="p1">P1: Самая быстрая (наименьшее качество)</option>
                                <option value="p2">P2: Быстрее</option>
                                <option value="p3">P3: Быстрая</option>
                                <option value="p4">P4: Средняя (сбалансированная)</option>
                                <option value="p5">P5: Медленная (хорошее качество)</option>
                                <option value="p6">P6: Медленнее (лучшее качество)</option>
                                <option value="p7">P7: Самая медленная (макс. качество)</option>
                                <option value="ultrafast">x264/x265: ultrafast</option>
                                <option value="veryfast">x264/x265: veryfast</option>
                                <option value="medium">x264/x265: medium</option>
                                <option value="slow">x264/x265: slow</option>
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Регулировка (Tuning)</span>
                              <select value={config.tuning} onChange={(e) => patch({ tuning: e.target.value })} className={inputCls}>
                                <option value="hq">Высокое качество (High Quality)</option>
                                <option value="ll">Низкая задержка (Low Latency)</option>
                                <option value="ull">Сверхнизкая задержка (Ultra Low Latency)</option>
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Многопроходный режим</span>
                              <select value={config.multipass} onChange={(e) => patch({ multipass: e.target.value })} className={inputCls}>
                                <option value="disabled">Один проход</option>
                                <option value="qres">Два прохода (четверть разрешения)</option>
                                <option value="fullres">Два прохода (полное разрешение)</option>
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Профиль (Profile)</span>
                              <select value={config.profile} onChange={(e) => patch({ profile: e.target.value })} className={inputCls}>
                                <option value="high">high</option>
                                <option value="main">main</option>
                                <option value="baseline">baseline</option>
                                <option value="high10">high10 (10-bit HDR)</option>
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">GPU индекс</span>
                              <input type="number" min={0} max={3} value={config.gpu_index} onChange={(e) => patch({ gpu_index: Number(e.target.value) })} className={inputCls} />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] font-bold opacity-75">Максимум B-кадров</span>
                              <input type="number" min={0} max={4} value={config.b_frames} onChange={(e) => patch({ b_frames: Number(e.target.value) })} className={inputCls} />
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer text-xs">
                              <input type="checkbox" checked={config.look_ahead} onChange={(e) => patch({ look_ahead: e.target.checked })} className="accent-sky-500" />
                              <span>Предпросмотр (Look-ahead)</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer text-xs">
                              <input type="checkbox" checked={config.psycho_visual_tuning} onChange={(e) => patch({ psycho_visual_tuning: e.target.checked })} className="accent-sky-500" />
                              <span>Психовизуальная настройка (Psycho Visual Tuning)</span>
                            </label>
                          </div>
                        </div>
                      </div>
                    )}

                    {outputSubTab === 'record' && (
                      <div className={sectionCls}>
                        <div className="font-black text-xs uppercase tracking-wider text-sky-400">Параметры записи</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="space-y-1 sm:col-span-2">
                            <span className="text-[11px] font-bold opacity-75">Путь записи</span>
                            <input type="text" value={config.rec_path || outputDir} onChange={(e) => patch({ rec_path: e.target.value })} className={`${inputCls} font-mono`} />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Формат записи (контейнер)</span>
                            <select value={config.container} onChange={(e) => patch({ container: e.target.value })} className={inputCls}>
                              <option value="mkv">Видео Matroska (.mkv) — безопасно при сбое</option>
                              <option value="mp4">MPEG-4 (.mp4)</option>
                              <option value="fmp4">Фрагментированный MP4 (.mp4)</option>
                              <option value="mov">QuickTime (.mov)</option>
                              <option value="webm">WebM (.webm)</option>
                              <option value="ts">MPEG-TS (.ts)</option>
                              <option value="flv">Flash Video (.flv)</option>
                              <option value="avi">AVI Raw (.avi)</option>
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Кодировщик видео для записи</span>
                            <select value={config.rec_video_codec} onChange={(e) => patch({ rec_video_codec: e.target.value })} className={inputCls}>
                              <option value="same_as_stream">(Использовать кодировщик трансляции)</option>
                              {videoCodecs.map((c) => <option key={c.id} value={c.id}>{c.name} [{c.vendor}]</option>)}
                            </select>
                          </label>
                          <div className="space-y-1 sm:col-span-2">
                            <span className="text-[11px] font-bold opacity-75">Звуковые дорожки в файле записи (до 6 независимых дорожек)</span>
                            <div className="flex flex-wrap gap-2">
                              {[0, 1, 2, 3, 4, 5].map((idx) => (
                                <label key={idx} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] cursor-pointer text-xs font-mono">
                                  <input
                                    type="checkbox"
                                    checked={config.rec_tracks[idx]}
                                    onChange={(e) => {
                                      const next = [...config.rec_tracks] as [boolean, boolean, boolean, boolean, boolean, boolean];
                                      next[idx] = e.target.checked;
                                      patch({ rec_tracks: next });
                                    }}
                                    className="accent-sky-500"
                                  />
                                  <span>Дорожка {idx + 1}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Битрейт записи (kbps) / CQP</span>
                            <input type="number" min={1000} max={120000} step={500} value={config.rec_bitrate_kbps} onChange={(e) => patch({ rec_bitrate_kbps: Number(e.target.value) })} className={inputCls} />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Автоматическое разделение файла</span>
                            <select value={config.rec_split_mode} onChange={(e) => patch({ rec_split_mode: e.target.value as 'none' | 'time' | 'size' })} className={inputCls}>
                              <option value="none">Отключено</option>
                              <option value="time">По времени (минуты)</option>
                              <option value="size">По размеру (МБ)</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    )}

                    {outputSubTab === 'audio' && (
                      <div className={sectionCls}>
                        <div className="font-black text-xs uppercase tracking-wider text-sky-400">Аудиодорожки вывода (1–6)</div>
                        <div className="space-y-2">
                          {config.audio_tracks_cfg.map((t, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                              <span className="col-span-2 text-xs font-mono font-bold opacity-75">Дорожка {idx + 1}</span>
                              <select
                                value={t.bitrate}
                                onChange={(e) => {
                                  const next = [...config.audio_tracks_cfg];
                                  next[idx] = { ...next[idx], bitrate: Number(e.target.value) };
                                  patch({ audio_tracks_cfg: next });
                                }}
                                className={`${inputCls} col-span-3`}
                              >
                                {[64, 96, 128, 160, 192, 256, 320].map((b) => <option key={b} value={b}>{b} kbps</option>)}
                              </select>
                              <input
                                type="text"
                                value={t.name}
                                onChange={(e) => {
                                  const next = [...config.audio_tracks_cfg];
                                  next[idx] = { ...next[idx], name: e.target.value };
                                  patch({ audio_tracks_cfg: next });
                                }}
                                className={`${inputCls} col-span-7`}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {outputSubTab === 'replay' && (
                      <div className={sectionCls}>
                        <div className="font-black text-xs uppercase tracking-wider text-sky-400">Буфер повтора (Мгновенные клипы)</div>
                        <label className="flex items-center gap-2 cursor-pointer text-xs">
                          <input type="checkbox" checked={config.replay_enabled} onChange={(e) => patch({ replay_enabled: e.target.checked })} className="accent-sky-500" />
                          <span>Включить буфер повтора</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Макс. время повтора (сек)</span>
                            <input type="number" min={5} max={300} value={config.replay_sec} onChange={(e) => patch({ replay_sec: Number(e.target.value) })} className={inputCls} />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Максимум памяти (МБ)</span>
                            <input type="number" min={128} max={8192} step={64} value={config.replay_max_ram_mb} onChange={(e) => patch({ replay_max_ram_mb: Number(e.target.value) })} className={inputCls} />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-bold opacity-75">Префикс файла</span>
                            <input type="text" value={config.replay_prefix} onChange={(e) => patch({ replay_prefix: e.target.value })} className={inputCls} />
                          </label>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ==================== 4. АУДИО (AUDIO — REAL WINDOWS DEVICES) ==================== */}
            {tab === 'audio' && (
              <div className="space-y-4">
                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Общие параметры аудио</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Частота дискретизации</span>
                      <select value={config.audio_sample_rate} onChange={(e) => patch({ audio_sample_rate: Number(e.target.value) })} className={inputCls}>
                        <option value={44100}>44.1 kHz</option>
                        <option value={48000}>48 kHz (Рекомендуется)</option>
                        <option value={96000}>96 kHz (Studio)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Каналы</span>
                      <select value={config.audio_channels} onChange={(e) => patch({ audio_channels: e.target.value })} className={inputCls}>
                        <option value="mono">Моно (1.0)</option>
                        <option value="stereo">Стерео (2.0)</option>
                        <option value="2.1">2.1</option>
                        <option value="4.0">4.0</option>
                        <option value="4.1">4.1</option>
                        <option value="5.1">5.1 Surround</option>
                        <option value="7.1">7.1 Surround</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-emerald-400 flex items-center justify-between">
                    <span>Глобальные аудиоустройства (реальные устройства Windows CoreAudio)</span>
                    <span className="font-mono text-[10px] opacity-70">{audioOutputs.length} выходов · {audioInputs.length} входов</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        ['desktop_audio_1', 'Аудио рабочего стола', audioOutputs],
                        ['desktop_audio_2', 'Аудио рабочего стола 2', audioOutputs],
                        ['mic_aux_1', 'Микрофон / доп. аудио', audioInputs],
                        ['mic_aux_2', 'Микрофон / доп. аудио 2', audioInputs],
                        ['mic_aux_3', 'Микрофон / доп. аудио 3', audioInputs],
                        ['mic_aux_4', 'Микрофон / доп. аудио 4', audioInputs],
                      ] as const
                    ).map(([k, lbl, list]) => (
                      <label key={k} className="space-y-1">
                        <span className="text-[11px] font-bold opacity-75">{lbl}</span>
                        <select value={config[k]} onChange={(e) => patch({ [k]: e.target.value })} className={inputCls}>
                          <option value="disabled">Отключено</option>
                          <option value="default">По умолчанию (Windows)</option>
                          {list.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} {d.is_default ? '★' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>

                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Измерители и мониторинг</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Скорость спада измерителя</span>
                      <select value={config.meter_decay_rate} onChange={(e) => patch({ meter_decay_rate: e.target.value as 'fast' | 'medium' | 'slow' })} className={inputCls}>
                        <option value="fast">Быстрая (23.5 дБ/с)</option>
                        <option value="medium">Средняя (PPM Тип I)</option>
                        <option value="slow">Медленная (PPM Тип II)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Тип измерителя пиков</span>
                      <select value={config.peak_meter_type} onChange={(e) => patch({ peak_meter_type: e.target.value as 'sample' | 'true_peak' })} className={inputCls}>
                        <option value="sample">Пик выборки (Sample Peak)</option>
                        <option value="true_peak">Истинный пик (True Peak — выше точность)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Устройство прослушивания аудио (Monitoring)</span>
                      <select value={config.monitoring_device} onChange={(e) => patch({ monitoring_device: e.target.value })} className={inputCls}>
                        <option value="default">По умолчанию</option>
                        {audioOutputs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs pt-5">
                      <input type="checkbox" checked={config.disable_windows_ducking} onChange={(e) => patch({ disable_windows_ducking: e.target.checked })} className="accent-sky-500" />
                      <span>Отключить приглушение звука Windows при звонках</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 5. ВИДЕО (VIDEO — WITH REAL MONITORS) ==================== */}
            {tab === 'video' && (
              <div className={sectionCls}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Видео и масштабирование</div>
                  {primaryMon && (
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          base_width: primaryMon.width,
                          base_height: primaryMon.height,
                          width: primaryMon.width,
                          height: primaryMon.height,
                          fps: primaryMon.refresh_hz >= 60 ? 60 : primaryMon.refresh_hz || 60,
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Monitor className="w-3 h-3" /> По монитору ({primaryMon.width}×{primaryMon.height} @ {primaryMon.refresh_hz || 60} Гц)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold opacity-75">Базовое (холст) разрешение</span>
                    <select
                      value={`${config.base_width}x${config.base_height}`}
                      onChange={(e) => {
                        const [w, h] = e.target.value.split('x').map(Number);
                        patch({ base_width: w, base_height: h });
                      }}
                      className={inputCls}
                    >
                      <option value="1280x720">1280 × 720 (16:9 HD)</option>
                      <option value="1920x1080">1920 × 1080 (16:9 Full HD)</option>
                      <option value="2560x1080">2560 × 1080 (21:9 Ultrawide)</option>
                      <option value="2560x1440">2560 × 1440 (16:9 QHD 2K)</option>
                      <option value="3440x1440">3440 × 1440 (21:9 UWQHD)</option>
                      <option value="3840x2160">3840 × 2160 (16:9 UHD 4K)</option>
                      {primaryMon && !['1280x720', '1920x1080', '2560x1080', '2560x1440', '3440x1440', '3840x2160'].includes(`${primaryMon.width}x${primaryMon.height}`) && (
                        <option value={`${primaryMon.width}x${primaryMon.height}`}>
                          {primaryMon.width} × {primaryMon.height} (Текущий экран)
                        </option>
                      )}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold opacity-75">Выходное (масштабированное) разрешение</span>
                    <select
                      value={`${config.width}x${config.height}`}
                      onChange={(e) => {
                        const [w, h] = e.target.value.split('x').map(Number);
                        patch({ width: w, height: h });
                      }}
                      className={inputCls}
                    >
                      <option value="1280x720">1280 × 720 (HD 720p)</option>
                      <option value="1600x900">1600 × 900 (900p)</option>
                      <option value="1920x1080">1920 × 1080 (Full HD 1080p)</option>
                      <option value="2560x1440">2560 × 1440 (2K QHD 1440p)</option>
                      <option value="3840x2160">3840 × 2160 (4K UHD 2160p)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold opacity-75">Фильтр масштабирования</span>
                    <select value={config.downscale} onChange={(e) => patch({ downscale: e.target.value })} className={inputCls}>
                      <option value="Bilinear">Билинейный (быстрый, размытие при масштабе)</option>
                      <option value="Area">По области (взвешенная сумма 4/6/9)</option>
                      <option value="Bicubic">Бикубический (четкое масштабирование, 16 выборок)</option>
                      <option value="Lanczos">Метод Ланцоша (четкое масштабирование, 36 выборок)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold opacity-75">Общие значения FPS</span>
                    <select value={config.fps} onChange={(e) => patch({ fps: Number(e.target.value) })} className={inputCls}>
                      {[10, 20, 24, 29.97, 30, 48, 50, 59.94, 60, 120, 144, 240].map((f) => (
                        <option key={f} value={f}>{f} FPS</option>
                      ))}
                    </select>
                  </label>
                </div>

                {monitors.length > 0 && (
                  <div className="pt-2 border-t border-white/10">
                    <div className="text-[11px] font-bold opacity-70 mb-1.5">Обнаруженные мониторы в системе ({monitors.length}):</div>
                    <div className="flex flex-wrap gap-2">
                      {monitors.map((m) => (
                        <span key={m.id || m.index} className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-mono">
                          #{m.index} {m.name} · {m.width}×{m.height} @ {m.refresh_hz || 60}Hz {m.primary ? '(Основной)' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== 6. ГОРЯЧИЕ КЛАВИШИ (HOTKEYS) ==================== */}
            {tab === 'hotkeys' && (
              <div className={sectionCls} onKeyDown={capturingHotkey ? formatHotkey : undefined}>
                <div className="flex items-center justify-between">
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">
                    Горячие клавиши управления (нажмите поле и введите комбинацию, Backspace — очистить)
                  </div>
                </div>
                <div className="space-y-1.5">
                  {HOTKEY_ROWS.map((row) => {
                    const isCap = capturingHotkey === row.key;
                    const val = config.hotkeys[row.key] || '';
                    return (
                      <div key={row.key} className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
                        <span className="text-xs">{row.label}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCapturingHotkey(isCap ? null : row.key)}
                            className={`min-w-[140px] px-3 py-1 rounded-lg font-mono text-xs border cursor-pointer text-center ${
                              isCap
                                ? 'border-sky-400 bg-sky-500/20 text-sky-300 animate-pulse'
                                : 'border-white/15 bg-black/30'
                            }`}
                          >
                            {isCap ? 'Нажмите клавишу...' : val || 'Не назначено'}
                          </button>
                          {val && (
                            <button
                              type="button"
                              onClick={() => patch({ hotkeys: { ...config.hotkeys, [row.key]: '' } })}
                              className="p-1 rounded hover:bg-white/10 opacity-65 hover:opacity-100 cursor-pointer"
                              title="Очистить"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {scenes.map((sc) => {
                    const hkKey = `scene:${sc.id}`;
                    const isCap = capturingHotkey === hkKey;
                    const val = config.hotkeys[hkKey] || '';
                    return (
                      <div key={hkKey} className="flex items-center justify-between gap-3 py-1 border-b border-white/[0.06]">
                        <span className="text-xs">Переключиться на сцену: <b>{sc.name}</b></span>
                        <button
                          type="button"
                          onClick={() => setCapturingHotkey(isCap ? null : hkKey)}
                          className={`min-w-[140px] px-3 py-1 rounded-lg font-mono text-xs border cursor-pointer text-center ${
                            isCap
                              ? 'border-sky-400 bg-sky-500/20 text-sky-300 animate-pulse'
                              : 'border-white/15 bg-black/30'
                          }`}
                        >
                          {isCap ? 'Нажмите клавишу...' : val || 'Не назначено'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== 7. РАСШИРЕННЫЕ (ADVANCED) ==================== */}
            {tab === 'advanced' && (
              <div className="space-y-4">
                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Общие и Видео (Цвет / HDR)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Приоритет процесса</span>
                      <select value={config.process_priority} onChange={(e) => patch({ process_priority: e.target.value })} className={inputCls}>
                        <option value="high">Высокий</option>
                        <option value="above_normal">Выше среднего (Рекомендуется)</option>
                        <option value="normal">Обычный</option>
                        <option value="below_normal">Ниже среднего</option>
                        <option value="idle">Низкий</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Рендерер</span>
                      <select value={config.renderer} onChange={(e) => patch({ renderer: e.target.value })} className={inputCls}>
                        <option value="Direct3D 11">Direct3D 11 (Аппаратный GPU)</option>
                        <option value="OpenGL">OpenGL</option>
                        <option value="WebGPU Canvas">WebGPU / Canvas 2D</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Цветовой формат</span>
                      <select value={config.color_format} onChange={(e) => patch({ color_format: e.target.value })} className={inputCls}>
                        <option value="NV12">NV12 (8-bit, 4:2:0, 2 плоскости)</option>
                        <option value="I420">I420 (8-bit, 4:2:0, 3 плоскости)</option>
                        <option value="I444">I444 (8-bit, 4:4:4)</option>
                        <option value="P010">P010 (10-bit HDR, 4:2:0)</option>
                        <option value="RGB">BGRA / RGB (Без сжатия цветности)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Цветовое пространство</span>
                      <select value={config.color_space} onChange={(e) => patch({ color_space: e.target.value })} className={inputCls}>
                        <option value="Rec.709">Rec. 709 (Стандарт HD / YouTube / Twitch)</option>
                        <option value="sRGB">sRGB</option>
                        <option value="Rec.601">Rec. 601</option>
                        <option value="Rec.2100 (PQ)">Rec. 2100 (PQ HDR10)</option>
                        <option value="Rec.2100 (HLG)">Rec. 2100 (HLG HDR)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Цветовой диапазон</span>
                      <select value={config.color_range} onChange={(e) => patch({ color_range: e.target.value })} className={inputCls}>
                        <option value="Limited">Ограниченный (Limited 16–235)</option>
                        <option value="Full">Полный (Full 0–255)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Форматирование имени файла</span>
                      <input type="text" value={config.rec_file_format} onChange={(e) => patch({ rec_file_format: e.target.value })} className={`${inputCls} font-mono`} />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Уровень белого SDR (нит)</span>
                      <input type="number" min={80} max={500} value={config.sdr_white_level_nits} onChange={(e) => patch({ sdr_white_level_nits: Number(e.target.value) })} className={inputCls} />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Номинальный пик HDR (нит)</span>
                      <input type="number" min={400} max={4000} step={100} value={config.hdr_nominal_peak_nits} onChange={(e) => patch({ hdr_nominal_peak_nits: Number(e.target.value) })} className={inputCls} />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs pt-1">
                    <input type="checkbox" checked={config.auto_remux_mp4} onChange={(e) => patch({ auto_remux_mp4: e.target.checked })} className="accent-sky-500" />
                    <span>Автоматически переупаковывать (Remux) записи MKV в MP4</span>
                  </label>
                </div>

                <div className={sectionCls}>
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">Задержка потока, Переподключение и Сеть</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={config.stream_delay_enabled} onChange={(e) => patch({ stream_delay_enabled: e.target.checked })} className="accent-sky-500" />
                      <span>Включить задержку трансляции</span>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Длительность задержки (сек)</span>
                      <input type="number" min={1} max={1800} value={config.stream_delay_sec} onChange={(e) => patch({ stream_delay_sec: Number(e.target.value) })} className={inputCls} />
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={config.auto_reconnect} onChange={(e) => patch({ auto_reconnect: e.target.checked })} className="accent-sky-500" />
                      <span>Автоматически переподключаться при обрыве</span>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Пауза повтора (сек) / Макс. попыток</span>
                      <div className="flex gap-2">
                        <input type="number" min={1} max={60} value={config.reconnect_delay_sec} onChange={(e) => patch({ reconnect_delay_sec: Number(e.target.value) })} className={inputCls} />
                        <input type="number" min={1} max={100} value={config.reconnect_max_retries} onChange={(e) => patch({ reconnect_max_retries: Number(e.target.value) })} className={inputCls} />
                      </div>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold opacity-75">Привязка к IP (Bind to IP)</span>
                      <select value={config.bind_ip} onChange={(e) => patch({ bind_ip: e.target.value })} className={inputCls}>
                        <option value="default">По умолчанию</option>
                        <option value="ipv4">Только IPv4</option>
                        <option value="ipv6">Только IPv6</option>
                      </select>
                    </label>
                    <div className="space-y-2 pt-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={config.dynamic_bitrate} onChange={(e) => patch({ dynamic_bitrate: e.target.checked })} className="accent-sky-500" />
                        <span>Динамически изменять битрейт при перегрузке сети</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={config.network_optimizations} onChange={(e) => patch({ network_optimizations: e.target.checked })} className="accent-sky-500" />
                        <span>Включить оптимизацию сети и TCP Pacing</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={config.browser_hw_accel} onChange={(e) => patch({ browser_hw_accel: e.target.checked })} className="accent-sky-500" />
                        <span>Аппаратное ускорение источников браузера</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 8. ЗАПИСИ (RECORDINGS) ==================== */}
            {tab === 'recordings' && (
              <div className={sectionCls}>
                <div className="flex items-center justify-between">
                  <div className="font-black text-xs uppercase tracking-wider text-sky-400">
                    Сохранённые записи ({recordings.length})
                  </div>
                  <span className="text-[11px] font-mono opacity-65">{config.rec_path || outputDir || 'Videos/LumaBroadcastStudio'}</span>
                </div>
                {recordings.length === 0 ? (
                  <div className="p-6 text-center opacity-60 text-xs">
                    Записей пока нет. Нажмите «Начать запись» в главной панели управления студии.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {recordings.map((rec) => (
                      <div key={rec.path} className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-bold text-xs truncate">{rec.name}</div>
                          <div className="text-[10.5px] font-mono opacity-60">
                            {(rec.size_bytes / (1024 * 1024)).toFixed(2)} МБ · {new Date(rec.mod_time * 1000).toLocaleString('ru-RU')}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono text-[10px] uppercase">
                          {rec.ext || 'video'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* OBS-Style Bottom Action Bar: OK / Применить / Отмена */}
        <div className="px-4 py-2.5 border-t border-white/10 flex items-center justify-between shrink-0">
          <div className="text-[11px] opacity-65 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Настройки синхронизируются с ядром Luma OS в реальном времени
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onPushToast('Настройки применены', `${config.video_codec.toUpperCase()} · ${config.width}×${config.height} @ ${config.fps} FPS`, 'success');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer"
            >
              Применить
            </button>
            <button
              type="button"
              onClick={() => {
                onPushToast('Настройки сохранены', 'Профиль Luma Broadcast Studio обновлён', 'success');
                onClose();
              }}
              className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold cursor-pointer"
            >
              ОК
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
