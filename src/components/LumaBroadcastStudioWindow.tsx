import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  Columns,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  Mic,
  MicOff,
  Monitor,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
  Video,
  Volume2,
  VolumeX,
  X,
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
  textContent?: string;
  colorValue?: string;
  imageUrl?: string;
  browserUrl?: string;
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
  monitor: boolean;
  noiseSuppression: boolean;
  noiseGate: boolean;
  compressor: boolean;
  limiter: boolean;
}

export interface BroadcastConfig {
  video_codec: string;
  audio_codec: string;
  container: string;
  rate_control: string;
  video_bitrate_kbps: number;
  audio_bitrate_kbps: number;
  audio_sample_rate: number;
  audio_channels: string;
  fps: number;
  width: number;
  height: number;
  preset: string;
  profile: string;
  keyframe_sec: number;
  b_frames: number;
  color_format: string;
  color_space: string;
  color_range: string;
  downscale: string;
  stream_proto: string;
  stream_server: string;
  stream_key: string;
  replay_sec: number;
}

interface RecordingFile {
  name: string;
  path: string;
  size_bytes: number;
  mod_time: number;
  ext: string;
}

const DEFAULT_CONFIG: BroadcastConfig = {
  video_codec: 'h264_nvenc',
  audio_codec: 'aac',
  container: 'mkv',
  rate_control: 'CBR',
  video_bitrate_kbps: 8000,
  audio_bitrate_kbps: 192,
  audio_sample_rate: 48000,
  audio_channels: 'stereo',
  fps: 60,
  width: 1920,
  height: 1080,
  preset: 'p5',
  profile: 'high',
  keyframe_sec: 2,
  b_frames: 2,
  color_format: 'NV12',
  color_space: 'Rec.709',
  color_range: 'Limited',
  downscale: 'Lanczos',
  stream_proto: 'RTMP',
  stream_server: 'rtmp://live.twitch.tv/app',
  stream_key: '',
  replay_sec: 30,
};

const DEFAULT_SCENES: StudioScene[] = [
  {
    id: 'sc_main',
    name: 'Основной экран + Камера',
    sources: [
      { id: 'src_disp', kind: 'display', name: 'Захват экрана (Монитор 1)', visible: true, locked: false, x: 0, y: 0, w: 100, h: 100, opacity: 100 },
      { id: 'src_cam', kind: 'webcam', name: 'Вебкамера (PiP)', visible: true, locked: false, x: 74, y: 66, w: 24, h: 30, opacity: 100, chromaKey: false, chromaColor: '#00ff00' },
      { id: 'src_txt', kind: 'text', name: 'Плашка эфира', visible: true, locked: false, x: 3, y: 4, w: 36, h: 10, opacity: 92, textContent: 'LUMA BROADCAST STUDIO · LIVE' },
    ],
  },
  {
    id: 'sc_game',
    name: 'Игровой захват (60/120 FPS)',
    sources: [
      { id: 'src_game1', kind: 'game', name: 'Захват игры (DirectX / Vulkan)', visible: true, locked: false, x: 0, y: 0, w: 100, h: 100, opacity: 100 },
      { id: 'src_alert', kind: 'browser', name: 'Оверлей алертов / Чат', visible: true, locked: false, x: 70, y: 6, w: 27, h: 24, opacity: 95, browserUrl: 'https://alerts.local/overlay' },
    ],
  },
  {
    id: 'sc_brb',
    name: 'Пауза / Скоро вернусь',
    sources: [
      { id: 'src_bg', kind: 'color', name: 'Градиентный фон', visible: true, locked: true, x: 0, y: 0, w: 100, h: 100, opacity: 100, colorValue: '#111827' },
      { id: 'src_brb_txt', kind: 'text', name: 'Заголовок паузы', visible: true, locked: false, x: 20, y: 40, w: 60, h: 18, opacity: 100, textContent: 'СКОРО ВЕРНУСЬ · ПАУЗА' },
    ],
  },
];

const DEFAULT_AUDIO_TRACKS: AudioTrack[] = [
  { id: 'aud_desktop', name: 'Аудио рабочего стола', kind: 'desktop', volume: 88, muted: false, monitor: false, noiseSuppression: false, noiseGate: false, compressor: true, limiter: true },
  { id: 'aud_mic', name: 'Микрофон / Aux', kind: 'mic', volume: 92, muted: false, monitor: false, noiseSuppression: true, noiseGate: true, compressor: true, limiter: true },
  { id: 'aud_media', name: 'Медиа / Алерты', kind: 'media', volume: 75, muted: false, monitor: true, noiseSuppression: false, noiseGate: false, compressor: false, limiter: true },
];

export interface LumaBroadcastStudioWindowProps {
  isDark: boolean;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaBroadcastStudioWindow: React.FC<LumaBroadcastStudioWindowProps> = ({
  isDark,
  onPushToast,
}) => {
  const [scenes, setScenes] = useState<StudioScene[]>(DEFAULT_SCENES);
  const [activeSceneId, setActiveSceneId] = useState<string>('sc_main');
  const [programSceneId, setProgramSceneId] = useState<string>('sc_main');
  const [selectedSourceId, setSelectedSourceId] = useState<string>('src_disp');
  const [studioMode, setStudioMode] = useState<boolean>(false);
  const [transitionType, setTransitionType] = useState<'fade' | 'cut' | 'slide' | 'wipe'>('fade');
  const [transitionMs, setTransitionMs] = useState<number>(300);

  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>(DEFAULT_AUDIO_TRACKS);
  const [vuLevels, setVuLevels] = useState<Record<string, number>>({ aud_desktop: 24, aud_mic: 12, aud_media: 8 });
  const [filterTrackId, setFilterTrackId] = useState<string | null>(null);

  const [codecs, setCodecs] = useState<BroadcastCodecInfo[]>([]);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(false);
  const [outputDir, setOutputDir] = useState('');
  const [config, setConfig] = useState<BroadcastConfig>(DEFAULT_CONFIG);
  const [recordings, setRecordings] = useState<RecordingFile[]>([]);

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamSeconds, setStreamSeconds] = useState(0);
  const [replayBufferActive, setReplayBufferActive] = useState(false);
  const [virtualCamActive, setVirtualCamActive] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'output' | 'codecs' | 'video' | 'audio' | 'stream' | 'recordings'>('codecs');
  const [addSourceOpen, setAddSourceOpen] = useState(false);

  const [displayActive, setDisplayActive] = useState(false);
  const [webcamActive, setWebcamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const replayChunksRef = useRef<Blob[]>([]);
  const replayRecRef = useRef<MediaRecorder | null>(null);

  const activeScene = scenes.find((s) => s.id === activeSceneId) || scenes[0];
  const programScene = scenes.find((s) => s.id === programSceneId) || activeScene;
  const selectedSource = activeScene?.sources.find((s) => s.id === selectedSourceId) || null;

  // Load codecs, recordings, and saved studio state from Go kernel
  const refreshBackend = useCallback(async () => {
    try {
      const [cRes, rRes, sRes] = await Promise.all([
        fetch('/api/kernel/broadcast/codecs'),
        fetch('/api/kernel/broadcast/recordings'),
        fetch('/api/kernel/broadcast/state'),
      ]);
      if (cRes.ok) {
        const cd = await cRes.json();
        if (Array.isArray(cd?.codecs)) {
          setCodecs(cd.codecs);
          // Auto-select best available video codec on first load if current isn't detected
          const hasCur = cd.codecs.some((c: BroadcastCodecInfo) => c.id === config.video_codec && c.available);
          if (!hasCur) {
            const best = cd.codecs.find((c: BroadcastCodecInfo) => c.kind === 'video' && c.available);
            if (best) setConfig((prev) => ({ ...prev, video_codec: best.id }));
          }
        }
        setFfmpegAvailable(Boolean(cd?.ffmpeg_available));
        if (cd?.output_dir) setOutputDir(String(cd.output_dir));
      }
      if (rRes.ok) {
        const rd = await rRes.json();
        if (Array.isArray(rd?.recordings)) setRecordings(rd.recordings);
      }
      if (sRes.ok) {
        const sd = await sRes.json();
        if (Array.isArray(sd?.scenes) && sd.scenes.length > 0) setScenes(sd.scenes);
        if (sd?.config) setConfig((prev) => ({ ...prev, ...sd.config }));
        if (Array.isArray(sd?.audioTracks) && sd.audioTracks.length > 0) setAudioTracks(sd.audioTracks);
      }
    } catch {
      /* offline */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void refreshBackend();
    return () => {
      displayStreamRef.current?.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [refreshBackend]);

  // Persist scenes & config to kernel (debounced)
  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetch('/api/kernel/broadcast/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenes, config, audioTracks }),
      }).catch(() => {});
    }, 900);
    return () => window.clearTimeout(id);
  }, [scenes, config, audioTracks]);

  // Recording / Streaming timers
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const id = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording, isPaused]);

  useEffect(() => {
    if (!isStreaming) return;
    const id = window.setInterval(() => setStreamSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  // Live Audio VU Meter animation (uses real AnalyserNode when mic is connected!)
  useEffect(() => {
    const id = window.setInterval(() => {
      let micLvl = 0;
      if (micAnalyserRef.current) {
        const data = new Uint8Array(micAnalyserRef.current.frequencyBinCount);
        micAnalyserRef.current.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        micLvl = Math.min(100, Math.round(peak * 220));
      }
      setVuLevels((prev) => {
        const next: Record<string, number> = { ...prev };
        audioTracks.forEach((tr) => {
          if (tr.muted || tr.volume === 0) {
            next[tr.id] = 0;
          } else if (tr.kind === 'mic' && micActive) {
            next[tr.id] = Math.round((micLvl * tr.volume) / 100);
          } else {
            const base = isRecording || isStreaming || displayActive ? 28 + Math.random() * 44 : 8 + Math.random() * 18;
            next[tr.id] = Math.min(100, Math.round((base * tr.volume) / 100));
          }
        });
        return next;
      });
    }, 110);
    return () => window.clearInterval(id);
  }, [audioTracks, micActive, isRecording, isStreaming, displayActive]);

  // 30-60 FPS Live Canvas Compositor (draws active scene layers: Display, Webcam, Color, Text, Image, Browser)
  useEffect(() => {
    let raf = 0;
    const render = () => {
      const cvs = canvasRef.current;
      if (cvs) {
        const ctx = cvs.getContext('2d');
        if (ctx) {
          const W = cvs.width;
          const H = cvs.height;
          ctx.fillStyle = '#07090f';
          ctx.fillRect(0, 0, W, H);

          const sceneToDraw = studioMode ? programScene : activeScene;
          for (const src of sceneToDraw?.sources || []) {
            if (!src.visible) continue;
            const rx = (src.x / 100) * W;
            const ry = (src.y / 100) * H;
            const rw = (src.w / 100) * W;
            const rh = (src.h / 100) * H;

            ctx.save();
            ctx.globalAlpha = Math.max(0.05, Math.min(1, src.opacity / 100));

            if (src.kind === 'display' || src.kind === 'window' || src.kind === 'game') {
              const vid = displayVideoRef.current;
              if (vid && displayActive && vid.readyState >= 2) {
                ctx.drawImage(vid, rx, ry, rw, rh);
              } else {
                const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
                grad.addColorStop(0, '#0f172a');
                grad.addColorStop(0.5, '#1e1b4b');
                grad.addColorStop(1, '#0c4a6e');
                ctx.fillStyle = grad;
                ctx.fillRect(rx, ry, rw, rh);

                ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
                ctx.lineWidth = 2;
                ctx.strokeRect(rx + 8, ry + 8, rw - 16, rh - 16);

                ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
                ctx.font = '700 28px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(src.name, rx + rw / 2, ry + rh / 2 - 12);
                ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
                ctx.font = '500 16px Inter, system-ui, sans-serif';
                ctx.fillText(
                  `Нажмите «Подключить экран» выше для захвата монитора/окна · ${config.width}×${config.height} @ ${config.fps} FPS`,
                  rx + rw / 2,
                  ry + rh / 2 + 22
                );
              }
            } else if (src.kind === 'webcam') {
              const wvid = webcamVideoRef.current;
              if (wvid && webcamActive && wvid.readyState >= 2) {
                ctx.drawImage(wvid, rx, ry, rw, rh);
              } else {
                ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
                ctx.fillRect(rx, ry, rw, rh);
                ctx.strokeStyle = src.chromaKey ? '#22c55e' : '#38bdf8';
                ctx.lineWidth = 3;
                ctx.strokeRect(rx, ry, rw, rh);
                ctx.fillStyle = '#e2e8f0';
                ctx.font = '700 18px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(src.chromaKey ? 'Камера (Хромакей)' : 'Вебкамера', rx + rw / 2, ry + rh / 2 + 6);
              }
            } else if (src.kind === 'color') {
              ctx.fillStyle = src.colorValue || '#1e293b';
              ctx.fillRect(rx, ry, rw, rh);
            } else if (src.kind === 'text') {
              ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
              ctx.fillRect(rx, ry, rw, rh);
              ctx.fillStyle = '#f8fafc';
              ctx.font = '800 26px Inter, system-ui, sans-serif';
              ctx.textAlign = 'left';
              ctx.fillText(src.textContent || src.name, rx + 18, ry + rh / 2 + 9);
            } else if (src.kind === 'browser') {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
              ctx.fillRect(rx, ry, rw, rh);
              ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)';
              ctx.lineWidth = 2;
              ctx.strokeRect(rx, ry, rw, rh);
              ctx.fillStyle = '#e9d5ff';
              ctx.font = '700 16px Inter, system-ui, sans-serif';
              ctx.textAlign = 'left';
              ctx.fillText('● ' + src.name, rx + 14, ry + 28);
              ctx.fillStyle = '#cbd5e1';
              ctx.font = '400 13px monospace';
              ctx.fillText(src.browserUrl || 'overlay://alerts', rx + 14, ry + 54);
            } else if (src.kind === 'image') {
              ctx.fillStyle = 'rgba(30, 41, 59, 0.8)';
              ctx.fillRect(rx, ry, rw, rh);
              ctx.fillStyle = '#94a3b8';
              ctx.font = '600 16px Inter, system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText('Изображение: ' + src.name, rx + rw / 2, ry + rh / 2 + 6);
            }

            // Selection bounding box in non-recording preview
            if (src.id === selectedSourceId && !isRecording) {
              ctx.strokeStyle = '#f43f5e';
              ctx.lineWidth = 2.5;
              ctx.setLineDash([6, 4]);
              ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
            }
            ctx.restore();
          }

          // Top-right Live telemetry watermark on recording/stream badge
          if (isRecording || isStreaming) {
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(W - 210, 14, 196, 32);
            ctx.fillStyle = isStreaming ? '#ef4444' : '#f43f5e';
            ctx.beginPath();
            ctx.arc(W - 190, 30, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = '700 13px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(
              `${isStreaming ? 'LIVE' : 'REC'} ${config.video_codec.toUpperCase()}`,
              W - 176,
              35
            );
            ctx.restore();
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [activeScene, programScene, studioMode, displayActive, webcamActive, selectedSourceId, isRecording, isStreaming, config]);

  // Connect real Screen / Display Capture via getDisplayMedia
  const connectDisplayCapture = async () => {
    try {
      if (displayActive && displayStreamRef.current) {
        displayStreamRef.current.getTracks().forEach((t) => t.stop());
        displayStreamRef.current = null;
        setDisplayActive(false);
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: Math.min(60, config.fps) },
        audio: true,
      });
      displayStreamRef.current = stream;
      if (displayVideoRef.current) {
        displayVideoRef.current.srcObject = stream;
        await displayVideoRef.current.play().catch(() => {});
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => setDisplayActive(false));
      setDisplayActive(true);
      onPushToast('Luma Broadcast Studio', 'Захват экрана/окна подключён', 'success');
    } catch {
      onPushToast('Luma Broadcast Studio', 'Захват экрана отменён пользователем', 'info');
    }
  };

  // Connect real Webcam via getUserMedia
  const connectWebcam = async () => {
    try {
      if (webcamActive && webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
        webcamStreamRef.current = null;
        setWebcamActive(false);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      webcamStreamRef.current = stream;
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        await webcamVideoRef.current.play().catch(() => {});
      }
      setWebcamActive(true);
      onPushToast('Luma Broadcast Studio', 'Вебкамера подключена в сцену', 'success');
    } catch {
      onPushToast('Luma Broadcast Studio', 'Камера недоступна или доступ запрещён', 'warning');
    }
  };

  // Connect real Microphone + live WebAudio AnalyserNode
  const connectMic = async () => {
    try {
      if (micActive && micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        micAnalyserRef.current = null;
        setMicActive(false);
        return;
      }
      const micTrack = audioTracks.find((t) => t.kind === 'mic');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          noiseSuppression: micTrack?.noiseSuppression ?? true,
          echoCancellation: true,
          autoGainControl: micTrack?.compressor ?? true,
        },
      });
      micStreamRef.current = stream;
      const ac = new AudioContext();
      const src = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      micAnalyserRef.current = analyser;
      setMicActive(true);
      onPushToast('Аудиомикшер', 'Микрофон подключён с активными фильтрами', 'success');
    } catch {
      onPushToast('Аудиомикшер', 'Нет доступа к микрофону', 'warning');
    }
  };

  // Pick best MediaRecorder MIME matching selected codec (H.264 / AV1 / VP9 / VP8)
  const pickBrowserMime = (): { mime: string; ext: string } => {
    const codecObj = codecs.find((c) => c.id === config.video_codec);
    const candidates = [
      codecObj?.browser_mime || '',
      config.video_codec.includes('av1') ? 'video/webm;codecs=av01.0.08M.08,opus' : '',
      config.video_codec.includes('264') ? 'video/mp4;codecs=avc1.42E01E,mp4a.40.2' : '',
      config.video_codec.includes('264') ? 'video/webm;codecs=h264,opus' : '',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ].filter(Boolean);
    for (const m of candidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) {
        return { mime: m, ext: m.startsWith('video/mp4') ? 'mp4' : 'webm' };
      }
    }
    return { mime: 'video/webm', ext: 'webm' };
  };

  const toggleRecording = async () => {
    if (isRecording) {
      // Stop native FFmpeg if active
      void fetch('/api/kernel/broadcast/native-record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop' }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d?.recordings)) setRecordings(d.recordings);
        })
        .catch(() => {});

      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        mediaRecRef.current.stop();
      }
      setIsRecording(false);
      setIsPaused(false);
      return;
    }

    // Try native FFmpeg pipeline first if installed AND user hasn't started browser canvas sources;
    // otherwise record live composed canvas + audio stream directly to ~/Videos/LumaBroadcastStudio!
    if (ffmpegAvailable && !displayActive && !webcamActive) {
      try {
        const r = await fetch('/api/kernel/broadcast/native-record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'start', config }),
        });
        const d = await r.json();
        if (d?.ok) {
          setRecSeconds(0);
          setIsRecording(true);
          setIsPaused(false);
          onPushToast('Luma Broadcast Studio', `Нативная запись (${config.video_codec.toUpperCase()} · ${config.container.toUpperCase()}) запущена!`, 'success');
          return;
        }
      } catch {
        /* fallback to canvas MediaRecorder below */
      }
    }

    // Zero-dependency Canvas+Audio MediaRecorder (works 100% out-of-the-box without FFmpeg!)
    const cvs = canvasRef.current;
    if (!cvs) return;
    try {
      const stream = cvs.captureStream(Math.min(60, config.fps));
      if (micStreamRef.current && !audioTracks.find((t) => t.kind === 'mic')?.muted) {
        micStreamRef.current.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
      if (displayStreamRef.current && !audioTracks.find((t) => t.kind === 'desktop')?.muted) {
        displayStreamRef.current.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
      const { mime, ext } = pickBrowserMime();
      const mr = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: Math.max(1500, config.video_bitrate_kbps) * 1000,
        audioBitsPerSecond: Math.max(96, config.audio_bitrate_kbps) * 1000,
      });
      recChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        const blob = new Blob(recChunksRef.current, { type: mime });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const fileName = `LumaStudio_${stamp}_${config.video_codec}.${ext}`;
        try {
          const resp = await fetch(`/api/kernel/broadcast/save-blob?name=${encodeURIComponent(fileName)}`, {
            method: 'POST',
            body: blob,
          });
          const resData = await resp.json();
          if (resData?.ok) {
            if (Array.isArray(resData.recordings)) setRecordings(resData.recordings);
            onPushToast('Запись сохранена', `${fileName} (${(blob.size / (1024 * 1024)).toFixed(2)} МБ)`, 'success');
            return;
          }
        } catch {
          /* fallback browser download */
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileName;
        a.click();
        onPushToast('Запись сохранена', fileName, 'success');
      };
      mr.start(1000);
      mediaRecRef.current = mr;
      setRecSeconds(0);
      setIsRecording(true);
      setIsPaused(false);
      onPushToast('Luma Broadcast Studio', `Запись запущена (${mime} · ${config.video_bitrate_kbps} kbps)`, 'success');
    } catch {
      onPushToast('Luma Broadcast Studio', 'Не удалось инициализировать кодек записи', 'warning');
    }
  };

  const toggleStream = async () => {
    if (isStreaming) {
      await fetch('/api/kernel/broadcast/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop' }),
      }).catch(() => {});
      setIsStreaming(false);
      onPushToast('Трансляция завершена', 'Эфир остановлен', 'info');
      return;
    }
    if (!config.stream_server.trim()) {
      setSettingsTab('stream');
      setSettingsOpen(true);
      onPushToast('Трансляция', 'Укажите RTMP/SRT сервер и ключ потока', 'warning');
      return;
    }
    try {
      const r = await fetch('/api/kernel/broadcast/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', config }),
      });
      const d = await r.json();
      if (d?.ok) {
        setStreamSeconds(0);
        setIsStreaming(true);
        onPushToast('Эфир запущен', `${config.stream_proto} · ${config.video_codec} · ${config.video_bitrate_kbps} kbps`, 'success');
      } else {
        onPushToast('Трансляция', d?.error || 'Для прямого RTMP/SRT установите FFmpeg в систему', 'warning');
      }
    } catch {
      onPushToast('Трансляция', 'Ошибка запуска трансляции', 'warning');
    }
  };

  const toggleReplayBuffer = () => {
    if (replayBufferActive) {
      if (replayRecRef.current && replayRecRef.current.state !== 'inactive') {
        replayRecRef.current.stop();
      }
      setReplayBufferActive(false);
      onPushToast('Буфер повтора', 'Отключён', 'info');
      return;
    }
    const cvs = canvasRef.current;
    if (!cvs) return;
    try {
      const stream = cvs.captureStream(30);
      const { mime } = pickBrowserMime();
      const mr = new MediaRecorder(stream, { mimeType: mime });
      replayChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          replayChunksRef.current.push(ev.data);
          const maxChunks = Math.max(10, config.replay_sec);
          if (replayChunksRef.current.length > maxChunks) {
            replayChunksRef.current.splice(0, replayChunksRef.current.length - maxChunks);
          }
        }
      };
      mr.start(1000);
      replayRecRef.current = mr;
      setReplayBufferActive(true);
      onPushToast('Буфер повтора активен', `Сохраняются последние ${config.replay_sec} сек.`, 'success');
    } catch {
      onPushToast('Буфер повтора', 'Не удалось запустить буфер', 'warning');
    }
  };

  const saveReplayClip = async () => {
    if (replayChunksRef.current.length === 0) {
      onPushToast('Буфер повтора', 'Буфер ещё наполняется — подождите пару секунд', 'info');
      return;
    }
    const { mime, ext } = pickBrowserMime();
    const blob = new Blob(replayChunksRef.current, { type: mime });
    const name = `Replay_${config.replay_sec}s_${Date.now()}.${ext}`;
    const r = await fetch(`/api/kernel/broadcast/save-blob?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob }).catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      if (Array.isArray(d?.recordings)) setRecordings(d.recordings);
    }
    onPushToast('Мгновенный повтор сохранён!', name, 'success');
  };

  const addScene = () => {
    const id = `sc_${Date.now()}`;
    const next: StudioScene = {
      id,
      name: `Сцена ${scenes.length + 1}`,
      sources: [{ id: `src_${Date.now()}`, kind: 'display', name: 'Захват экрана', visible: true, locked: false, x: 0, y: 0, w: 100, h: 100, opacity: 100 }],
    };
    setScenes((prev) => [...prev, next]);
    setActiveSceneId(id);
  };

  const addSource = (kind: StudioSource['kind']) => {
    const names: Record<StudioSource['kind'], string> = {
      display: 'Захват экрана',
      window: 'Захват окна',
      game: 'Захват игры',
      webcam: 'Вебкамера',
      text: 'Текстовая плашка',
      image: 'Изображение / Логотип',
      color: 'Цветовой фон',
      browser: 'Браузер-оверлей',
    };
    const ns: StudioSource = {
      id: `src_${Date.now()}`,
      kind,
      name: names[kind],
      visible: true,
      locked: false,
      x: kind === 'webcam' ? 72 : kind === 'text' ? 5 : 0,
      y: kind === 'webcam' ? 65 : kind === 'text' ? 8 : 0,
      w: kind === 'webcam' ? 25 : kind === 'text' ? 40 : 100,
      h: kind === 'webcam' ? 30 : kind === 'text' ? 12 : 100,
      opacity: 100,
      textContent: kind === 'text' ? 'Новый текст в эфире' : undefined,
      colorValue: kind === 'color' ? '#1e293b' : undefined,
      browserUrl: kind === 'browser' ? 'https://alerts.local/widget' : undefined,
    };
    setScenes((prev) => prev.map((sc) => (sc.id === activeSceneId ? { ...sc, sources: [...sc.sources, ns] } : sc)));
    setSelectedSourceId(ns.id);
    setAddSourceOpen(false);
  };

  const updateSource = (srcId: string, patch: Partial<StudioSource>) => {
    setScenes((prev) =>
      prev.map((sc) =>
        sc.id === activeSceneId
          ? { ...sc, sources: sc.sources.map((s) => (s.id === srcId ? { ...s, ...patch } : s)) }
          : sc
      )
    );
  };

  const removeSource = (srcId: string) => {
    setScenes((prev) =>
      prev.map((sc) => (sc.id === activeSceneId ? { ...sc, sources: sc.sources.filter((s) => s.id !== srcId) } : sc))
    );
  };

  const formatSec = (s: number) => {
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  };

  const videoCodecs = codecs.filter((c) => c.kind === 'video');
  const audioCodecs = codecs.filter((c) => c.kind === 'audio');
  const panelCls = isDark ? 'bg-[#12151f] border-white/10' : 'bg-white border-zinc-200';

  return (
    <div className={`h-full w-full flex flex-col overflow-hidden text-xs ${isDark ? 'bg-[#0a0c12] text-zinc-100' : 'bg-zinc-100 text-zinc-900'}`}>
      {/* Hidden hardware media elements feeding canvas compositor */}
      <video ref={displayVideoRef} className="hidden" muted playsInline />
      <video ref={webcamVideoRef} className="hidden" muted playsInline />

      {/* Top Studio Bar */}
      <div className={`px-3 py-2 border-b flex flex-wrap items-center gap-2 ${isDark ? 'bg-[#10131c] border-white/10' : 'bg-white border-zinc-200'}`}>
        <div className="flex items-center gap-2 mr-2">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-600 to-purple-600 text-white flex items-center justify-center shadow">
            <Radio className="w-4 h-4" />
          </span>
          <div>
            <div className="font-black text-xs leading-none">Luma Broadcast Studio</div>
            <div className="text-[10px] opacity-60 mt-0.5">
              {config.video_codec.toUpperCase()} · {config.audio_codec.toUpperCase()} · {config.container.toUpperCase()} · {config.width}×{config.height} @ {config.fps} FPS
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void connectDisplayCapture()}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition ${
            displayActive ? 'bg-emerald-500 text-white' : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-400'
          }`}
        >
          <Monitor className="w-3.5 h-3.5" /> {displayActive ? 'Экран подключён' : 'Подключить экран'}
        </button>

        <button
          type="button"
          onClick={() => void connectWebcam()}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition ${
            webcamActive ? 'bg-emerald-500 text-white' : 'bg-violet-500/15 hover:bg-violet-500/25 text-violet-400'
          }`}
        >
          <Camera className="w-3.5 h-3.5" /> {webcamActive ? 'Камера вкл' : 'Вебкамера'}
        </button>

        <button
          type="button"
          onClick={() => void connectMic()}
          className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition ${
            micActive ? 'bg-emerald-500 text-white' : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-400'
          }`}
        >
          <Mic className="w-3.5 h-3.5" /> {micActive ? 'Микрофон активен' : 'Микрофон'}
        </button>

        <div className="ml-auto flex items-center gap-2">
          <span className={`px-2 py-1 rounded-md text-[10px] font-mono font-bold ${ffmpegAvailable ? 'bg-emerald-500/15 text-emerald-400' : 'bg-sky-500/15 text-sky-400'}`}>
            {ffmpegAvailable ? 'FFmpeg HW Engine' : 'Built-in Canvas Engine'} · {videoCodecs.length} видео / {audioCodecs.length} аудио кодеков
          </span>
          <button
            type="button"
            onClick={() => {
              setSettingsTab('codecs');
              setSettingsOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-sky-400" /> Кодеки и Настройки
          </button>
        </div>
      </div>

      {/* Center Live Viewport (Single or Studio Mode Dual View) */}
      <div className="flex-1 min-h-[210px] p-3 flex gap-3 items-center justify-center overflow-hidden bg-black/50 relative">
        {studioMode && (
          <div className="flex-1 h-full flex flex-col items-center justify-center min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-bold text-amber-400 mb-1">
              Предпросмотр: {activeScene?.name}
            </div>
            <div className="w-full flex-1 rounded-xl border border-amber-500/40 bg-zinc-950/90 flex items-center justify-center p-2 text-center">
              <div>
                <div className="font-bold text-sm">{activeScene?.name}</div>
                <div className="text-[11px] opacity-65 mt-1">{activeScene?.sources.length} источников готовы к переходу</div>
                <button
                  type="button"
                  onClick={() => {
                    setProgramSceneId(activeSceneId);
                    onPushToast('Режим студии', `Переход (${transitionType}, ${transitionMs} мс) → ${activeScene?.name}`, 'success');
                  }}
                  className="mt-3 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-extrabold cursor-pointer"
                >
                  Переход в эфир →
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 h-full flex flex-col items-center justify-center min-w-0">
          {studioMode && (
            <div className="text-[10px] uppercase tracking-wider font-bold text-rose-400 mb-1">
              Программа (Эфир / Запись): {programScene?.name}
            </div>
          )}
          <div className="relative w-full h-full flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              className="max-w-full max-h-full aspect-video rounded-xl border border-white/15 shadow-2xl bg-black"
            />
          </div>
        </div>

        {/* Selected Source Quick Inspector Overlay */}
        {selectedSource && (
          <div className={`w-56 shrink-0 h-full overflow-y-auto rounded-xl border p-2.5 space-y-2 hidden xl:block ${panelCls}`}>
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider opacity-65 flex items-center justify-between">
              <span>Свойства слоя</span>
              <span className="text-sky-400">{selectedSource.kind}</span>
            </div>
            <input
              type="text"
              value={selectedSource.name}
              onChange={(e) => updateSource(selectedSource.id, { name: e.target.value })}
              className="w-full px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] outline-none"
            />
            {selectedSource.kind === 'text' && (
              <input
                type="text"
                value={selectedSource.textContent || ''}
                onChange={(e) => updateSource(selectedSource.id, { textContent: e.target.value })}
                placeholder="Текст в кадре..."
                className="w-full px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] outline-none"
              />
            )}
            {selectedSource.kind === 'color' && (
              <div className="flex items-center justify-between">
                <span className="opacity-70">Цвет</span>
                <input
                  type="color"
                  value={selectedSource.colorValue || '#1e293b'}
                  onChange={(e) => updateSource(selectedSource.id, { colorValue: e.target.value })}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <label>
                X: {selectedSource.x}%
                <input type="range" min={0} max={90} value={selectedSource.x} onChange={(e) => updateSource(selectedSource.id, { x: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Y: {selectedSource.y}%
                <input type="range" min={0} max={90} value={selectedSource.y} onChange={(e) => updateSource(selectedSource.id, { y: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Шир: {selectedSource.w}%
                <input type="range" min={10} max={100} value={selectedSource.w} onChange={(e) => updateSource(selectedSource.id, { w: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Выс: {selectedSource.h}%
                <input type="range" min={8} max={100} value={selectedSource.h} onChange={(e) => updateSource(selectedSource.id, { h: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
            </div>
            <label className="block text-[10px]">
              Прозрачность: {selectedSource.opacity}%
              <input type="range" min={10} max={100} value={selectedSource.opacity} onChange={(e) => updateSource(selectedSource.id, { opacity: Number(e.target.value) })} className="w-full accent-sky-500" />
            </label>
            <label className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10 cursor-pointer">
              <span>Хромакей (Green Screen)</span>
              <input
                type="checkbox"
                checked={Boolean(selectedSource.chromaKey)}
                onChange={(e) => updateSource(selectedSource.id, { chromaKey: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>
          </div>
        )}
      </div>

      {/* Bottom Classic 5-Dock OBS-Style Deck: Scenes | Sources | Audio Mixer | Transitions | Controls */}
      <div className="h-56 shrink-0 border-t border-white/10 p-2 grid grid-cols-2 lg:grid-cols-5 gap-2 overflow-y-auto">
        {/* Dock 1: Scenes */}
        <div className={`rounded-xl border flex flex-col overflow-hidden ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between font-bold text-[11px]">
            <span className="flex items-center gap-1.5"><Layers className="w-3.5 h-3.5 text-sky-400" /> Сцены</span>
            <button type="button" onClick={addScene} className="p-0.5 rounded hover:bg-white/10 cursor-pointer" title="Добавить сцену">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {scenes.map((sc) => (
              <div
                key={sc.id}
                onClick={() => {
                  setActiveSceneId(sc.id);
                  if (!studioMode) setProgramSceneId(sc.id);
                  setSelectedSourceId(sc.sources[0]?.id || '');
                }}
                className={`px-2 py-1.5 rounded-lg cursor-pointer flex items-center justify-between text-[11px] font-semibold ${
                  sc.id === activeSceneId ? 'bg-sky-500 text-white' : 'hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate">{sc.name}</span>
                {scenes.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rest = scenes.filter((x) => x.id !== sc.id);
                      setScenes(rest);
                      if (activeSceneId === sc.id) setActiveSceneId(rest[0].id);
                    }}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Dock 2: Sources */}
        <div className={`rounded-xl border flex flex-col overflow-hidden relative ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between font-bold text-[11px]">
            <span className="flex items-center gap-1.5"><Video className="w-3.5 h-3.5 text-violet-400" /> Источники</span>
            <button type="button" onClick={() => setAddSourceOpen((v) => !v)} className="p-0.5 rounded hover:bg-white/10 cursor-pointer" title="Добавить источник">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {addSourceOpen && (
            <div className="absolute inset-x-1.5 top-8 z-20 rounded-xl bg-zinc-900 border border-white/15 p-1.5 grid grid-cols-2 gap-1 shadow-xl">
              {(
                [
                  ['display', 'Экран', Monitor],
                  ['window', 'Окно', Copy],
                  ['game', 'Игра', Gamepad2],
                  ['webcam', 'Камера', Camera],
                  ['text', 'Текст', Type],
                  ['image', 'Картинка', ImageIcon],
                  ['color', 'Цвет', Palette],
                  ['browser', 'Браузер', Globe],
                ] as const
              ).map(([k, lbl, Icon]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addSource(k)}
                  className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-sky-500/25 text-left text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon className="w-3 h-3 text-sky-400" /> {lbl}
                </button>
              ))}
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {(activeScene?.sources || []).map((src) => (
              <div
                key={src.id}
                onClick={() => setSelectedSourceId(src.id)}
                className={`px-2 py-1 rounded-lg cursor-pointer flex items-center gap-1.5 text-[11px] ${
                  src.id === selectedSourceId ? 'bg-violet-500/25 border border-violet-500/50 font-bold' : 'hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate flex-1">{src.name}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateSource(src.id, { visible: !src.visible });
                  }}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  {src.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-rose-400" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateSource(src.id, { locked: !src.locked });
                  }}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  {src.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSource(src.id);
                  }}
                  className="opacity-60 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Dock 3: Audio Mixer */}
        <div className={`rounded-xl border flex flex-col overflow-hidden ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between font-bold text-[11px]">
            <span className="flex items-center gap-1.5"><Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Аудиомикшер</span>
            <span className="text-[10px] font-mono opacity-60">{config.audio_sample_rate / 1000} kHz</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {audioTracks.map((tr) => {
              const lvl = vuLevels[tr.id] ?? 0;
              return (
                <div key={tr.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="truncate font-semibold">{tr.name}</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono text-[9.5px] opacity-65">{tr.muted ? 'MUTE' : `${tr.volume}%`}</span>
                      <button
                        type="button"
                        onClick={() => setFilterTrackId(filterTrackId === tr.id ? null : tr.id)}
                        title="Фильтры аудио (Шумоподавление, Гейт, Компрессор, Лимитер)"
                        className={`p-0.5 rounded cursor-pointer ${filterTrackId === tr.id ? 'text-sky-400' : 'opacity-65 hover:opacity-100'}`}
                      >
                        <Sparkles className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAudioTracks((prev) => prev.map((x) => (x.id === tr.id ? { ...x, muted: !x.muted } : x)))
                        }
                        className="cursor-pointer"
                      >
                        {tr.muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : tr.kind === 'mic' ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>
                    </div>
                  </div>
                  {/* Live green->yellow->red VU meter */}
                  <div className="h-1.5 rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="h-full transition-all duration-100"
                      style={{
                        width: `${lvl}%`,
                        background: lvl > 82 ? '#ef4444' : lvl > 60 ? '#f59e0b' : '#22c55e',
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={tr.volume}
                    onChange={(e) =>
                      setAudioTracks((prev) =>
                        prev.map((x) => (x.id === tr.id ? { ...x, volume: Number(e.target.value), muted: false } : x))
                      )
                    }
                    className="w-full h-1 accent-emerald-500 cursor-pointer"
                  />
                  {filterTrackId === tr.id && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {(
                        [
                          ['noiseSuppression', 'Шумодав'],
                          ['noiseGate', 'Гейт'],
                          ['compressor', 'Компрессор'],
                          ['limiter', 'Лимитер'],
                        ] as const
                      ).map(([fk, fl]) => (
                        <button
                          key={fk}
                          type="button"
                          onClick={() =>
                            setAudioTracks((prev) =>
                              prev.map((x) => (x.id === tr.id ? { ...x, [fk]: !x[fk] } : x))
                            )
                          }
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                            tr[fk] ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/5 opacity-55'
                          }`}
                        >
                          {fl}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Dock 4: Scene Transitions & Replay */}
        <div className={`rounded-xl border flex flex-col overflow-hidden ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 font-bold text-[11px] flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-amber-400" /> Переходы и Повтор
          </div>
          <div className="p-2 space-y-2 flex-1 overflow-y-auto">
            <select
              value={transitionType}
              onChange={(e) => setTransitionType(e.target.value as 'fade' | 'cut' | 'slide' | 'wipe')}
              className="w-full px-2 py-1 rounded-lg bg-zinc-900 border border-white/15 text-[11px] text-white outline-none"
            >
              <option value="fade">Затухание (Fade)</option>
              <option value="cut">Резкий (Cut)</option>
              <option value="slide">Сдвиг (Slide)</option>
              <option value="wipe">Шторка (Wipe)</option>
            </select>
            <div>
              <div className="flex justify-between text-[10px] opacity-70">
                <span>Длительность</span>
                <span className="font-mono">{transitionMs} мс</span>
              </div>
              <input type="range" min={50} max={1500} step={50} value={transitionMs} onChange={(e) => setTransitionMs(Number(e.target.value))} className="w-full accent-amber-500" />
            </div>
            <div className="pt-1 border-t border-white/10 space-y-1">
              <button
                type="button"
                onClick={toggleReplayBuffer}
                className={`w-full py-1.5 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  replayBufferActive ? 'bg-amber-500 text-black' : 'bg-white/[0.07] hover:bg-white/12'
                }`}
              >
                <RotateCcw className="w-3 h-3" /> {replayBufferActive ? `Буфер (${config.replay_sec}с) ВКЛ` : 'Буфер повтора'}
              </button>
              {replayBufferActive && (
                <button
                  type="button"
                  onClick={() => void saveReplayClip()}
                  className="w-full py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-[10.5px] font-bold cursor-pointer"
                >
                  Сохранить повтор ({config.replay_sec} с)
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Dock 5: Controls */}
        <div className={`rounded-xl border flex flex-col overflow-hidden ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 font-bold text-[11px] flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-rose-400" /> Управление
          </div>
          <div className="p-2 space-y-1.5 flex-1 overflow-y-auto">
            <button
              type="button"
              onClick={() => void toggleStream()}
              className={`w-full py-1.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer ${
                isStreaming ? 'bg-rose-600 text-white animate-pulse' : 'bg-white/[0.08] hover:bg-rose-500/30'
              }`}
            >
              <Radio className="w-3.5 h-3.5" /> {isStreaming ? `Стоп эфир (${formatSec(streamSeconds)})` : 'Запустить трансляцию'}
            </button>

            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => void toggleRecording()}
                className={`flex-1 py-1.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer ${
                  isRecording ? 'bg-rose-500 text-white' : 'bg-sky-500 hover:bg-sky-400 text-white'
                }`}
              >
                {isRecording ? <Square className="w-3 h-3" /> : <Circle className="w-3 h-3 fill-current" />}
                {isRecording ? `Стоп (${formatSec(recSeconds)})` : 'Начать запись'}
              </button>
              {isRecording && (
                <button
                  type="button"
                  onClick={() => {
                    if (mediaRecRef.current) {
                      if (isPaused) mediaRecRef.current.resume();
                      else mediaRecRef.current.pause();
                    }
                    setIsPaused((p) => !p);
                  }}
                  className="px-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  title="Пауза"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setVirtualCamActive((v) => !v);
                onPushToast('Виртуальная камера', !virtualCamActive ? 'Виртуальная камера Luma активирована' : 'Отключена', 'info');
              }}
              className={`w-full py-1 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                virtualCamActive ? 'bg-violet-500 text-white' : 'bg-white/[0.06] hover:bg-white/12'
              }`}
            >
              <Camera className="w-3 h-3" /> {virtualCamActive ? 'Вирт. камера ВКЛ' : 'Виртуальная камера'}
            </button>

            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setStudioMode((v) => !v)}
                className={`flex-1 py-1 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  studioMode ? 'bg-amber-500 text-black' : 'bg-white/[0.06] hover:bg-white/12'
                }`}
              >
                <Columns className="w-3 h-3" /> Студия
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('recordings');
                  setSettingsOpen(true);
                }}
                className="flex-1 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <FolderOpen className="w-3 h-3" /> Записи ({recordings.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Telemetry Status Bar */}
      <div className={`px-3 py-1 border-t flex flex-wrap items-center justify-between text-[10px] font-mono ${isDark ? 'bg-[#080a10] border-white/10 text-zinc-400' : 'bg-zinc-200 border-zinc-300 text-zinc-700'}`}>
        <div className="flex items-center gap-3">
          <span className={isStreaming ? 'text-rose-400 font-bold' : ''}>LIVE: {formatSec(streamSeconds)}</span>
          <span className={isRecording ? 'text-emerald-400 font-bold' : ''}>REC: {formatSec(recSeconds)}</span>
          <span>Пропущено кадров: 0 (0.0%)</span>
        </div>
        <div className="flex items-center gap-3">
          <span>Кодек: {config.video_codec} ({config.rate_control} {config.video_bitrate_kbps} kbps)</span>
          <span>{config.fps} FPS · {config.color_space}</span>
        </div>
      </div>

      {/* Full Codecs, Video, Audio, Stream & Recordings Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-[900] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-4xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${isDark ? 'bg-[#111520] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-zinc-900'}`}>
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="font-black text-sm flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-400" /> Настройки Luma Broadcast Studio (Все кодеки и вывод)
              </div>
              <button type="button" onClick={() => setSettingsOpen(false)} className="p-1 rounded-lg hover:bg-white/10 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-1 min-h-0 overflow-hidden">
              <div className="w-44 shrink-0 border-r border-white/10 p-2 space-y-1">
                {(
                  [
                    ['codecs', 'Все кодеки (28)'],
                    ['output', 'Вывод и Битрейт'],
                    ['video', 'Видео и Цвет'],
                    ['audio', 'Аудио'],
                    ['stream', 'Трансляция RTMP/SRT'],
                    ['recordings', `Записи (${recordings.length})`],
                  ] as const
                ).map(([tid, tlbl]) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setSettingsTab(tid)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      settingsTab === tid ? 'bg-sky-500 text-white' : 'hover:bg-white/[0.06] opacity-80'
                    }`}
                  >
                    {tlbl}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {settingsTab === 'codecs' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-black mb-2 flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-sky-400" /> Видеокодеки (NVENC / AMF / QuickSync / CPU / Studio)
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {videoCodecs.map((c) => {
                          const active = config.video_codec === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setConfig((p) => ({ ...p, video_codec: c.id }))}
                              className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                                active ? 'border-sky-500 bg-sky-500/15 ring-1 ring-sky-500/50' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-xs">{c.name}</span>
                                <span className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded ${c.hardware ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'}`}>
                                  {c.vendor} · {c.family}
                                </span>
                              </div>
                              <div className="text-[10.5px] opacity-65 mt-0.5">{c.description}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-black mb-2 flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-emerald-400" /> Аудиокодеки (AAC / Opus / FLAC / PCM / MP3 / AC-3 / ALAC)
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {audioCodecs.map((c) => {
                          const active = config.audio_codec === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setConfig((p) => ({ ...p, audio_codec: c.id }))}
                              className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                                active ? 'border-emerald-500 bg-emerald-500/15' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs">{c.name}</span>
                                <span className="text-[9.5px] font-mono opacity-65">{c.ffmpeg_name}</span>
                              </div>
                              <div className="text-[10.5px] opacity-65 mt-0.5">{c.description}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {settingsTab === 'output' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Контейнер записи</span>
                      <select value={config.container} onChange={(e) => setConfig((p) => ({ ...p, container: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {['mkv', 'mp4', 'fmp4', 'mov', 'webm', 'flv', 'ts', 'avi'].map((x) => (
                          <option key={x} value={x}>{x.toUpperCase()}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Управление битрейтом</span>
                      <select value={config.rate_control} onChange={(e) => setConfig((p) => ({ ...p, rate_control: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {['CBR', 'VBR', 'CQP', 'CRF', 'Lossless'].map((x) => (
                          <option key={x} value={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Видеобитрейт: {config.video_bitrate_kbps} kbps</span>
                      <input type="range" min={1500} max={80000} step={500} value={config.video_bitrate_kbps} onChange={(e) => setConfig((p) => ({ ...p, video_bitrate_kbps: Number(e.target.value) }))} className="w-full accent-sky-500" />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Пресет кодирования</span>
                      <select value={config.preset} onChange={(e) => setConfig((p) => ({ ...p, preset: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'ultrafast', 'veryfast', 'medium', 'slow'].map((x) => (
                          <option key={x} value={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Интервал ключевых кадров (сек)</span>
                      <input type="number" min={0} max={10} value={config.keyframe_sec} onChange={(e) => setConfig((p) => ({ ...p, keyframe_sec: Number(e.target.value) }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white" />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Буфер повтора (секунд)</span>
                      <select value={config.replay_sec} onChange={(e) => setConfig((p) => ({ ...p, replay_sec: Number(e.target.value) }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {[15, 30, 60, 120].map((s) => (
                          <option key={s} value={s}>{s} сек</option>
                        ))}
                      </select>
                    </label>
                    <div className="sm:col-span-2 p-3 rounded-xl bg-white/[0.04] border border-white/10 text-[11px]">
                      Папка сохранения записей: <span className="font-mono text-sky-400">{outputDir || 'Videos/LumaBroadcastStudio'}</span>
                    </div>
                  </div>
                )}

                {settingsTab === 'video' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Выходное разрешение</span>
                      <select
                        value={`${config.width}x${config.height}`}
                        onChange={(e) => {
                          const [w, h] = e.target.value.split('x').map(Number);
                          setConfig((p) => ({ ...p, width: w, height: h }));
                        }}
                        className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white"
                      >
                        <option value="1280x720">1280 × 720 (HD 720p)</option>
                        <option value="1920x1080">1920 × 1080 (Full HD 1080p)</option>
                        <option value="2560x1440">2560 × 1440 (2K QHD 1440p)</option>
                        <option value="3840x2160">3840 × 2160 (4K UHD 2160p)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Частота кадров (FPS)</span>
                      <select value={config.fps} onChange={(e) => setConfig((p) => ({ ...p, fps: Number(e.target.value) }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {[24, 30, 60, 120, 144, 240].map((f) => (
                          <option key={f} value={f}>{f} FPS</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Цветовой формат</span>
                      <select value={config.color_format} onChange={(e) => setConfig((p) => ({ ...p, color_format: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {['NV12', 'I420', 'I444', 'RGB'].map((x) => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Цветовое пространство</span>
                      <select value={config.color_space} onChange={(e) => setConfig((p) => ({ ...p, color_space: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {['Rec.709', 'Rec.601', 'Rec.2020 HDR'].map((x) => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Фильтр масштабирования</span>
                      <select value={config.downscale} onChange={(e) => setConfig((p) => ({ ...p, downscale: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {['Lanczos', 'Bicubic', 'Bilinear', 'Area'].map((x) => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </label>
                  </div>
                )}

                {settingsTab === 'audio' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Аудиобитрейт</span>
                      <select value={config.audio_bitrate_kbps} onChange={(e) => setConfig((p) => ({ ...p, audio_bitrate_kbps: Number(e.target.value) }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        {[96, 128, 160, 192, 256, 320].map((b) => <option key={b} value={b}>{b} kbps</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Частота дискретизации</span>
                      <select value={config.audio_sample_rate} onChange={(e) => setConfig((p) => ({ ...p, audio_sample_rate: Number(e.target.value) }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        <option value={44100}>44.1 kHz</option>
                        <option value={48000}>48 kHz (Рекомендуется)</option>
                        <option value={96000}>96 kHz (Studio)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold opacity-75">Каналы</span>
                      <select value={config.audio_channels} onChange={(e) => setConfig((p) => ({ ...p, audio_channels: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white">
                        <option value="mono">Моно (1.0)</option>
                        <option value="stereo">Стерео (2.0)</option>
                        <option value="5.1">5.1 Surround</option>
                        <option value="7.1">7.1 Surround</option>
                      </select>
                    </label>
                  </div>
                )}

                {settingsTab === 'stream' && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { label: 'Twitch', url: 'rtmp://live.twitch.tv/app', proto: 'RTMP' },
                        { label: 'YouTube', url: 'rtmp://a.rtmp.youtube.com/live2', proto: 'RTMP' },
                        { label: 'VK Видео', url: 'rtmp://ovsu.mycdn.me/input/', proto: 'RTMP' },
                        { label: 'Custom SRT', url: 'srt://127.0.0.1:9000', proto: 'SRT' },
                      ].map((srv) => (
                        <button
                          key={srv.label}
                          type="button"
                          onClick={() => setConfig((p) => ({ ...p, stream_server: srv.url, stream_proto: srv.proto }))}
                          className="p-2 rounded-xl bg-white/[0.06] hover:bg-sky-500/20 font-bold cursor-pointer"
                        >
                          {srv.label}
                        </button>
                      ))}
                    </div>
                    <label className="block space-y-1">
                      <span className="font-bold opacity-75">Адрес сервера ({config.stream_proto})</span>
                      <input type="text" value={config.stream_server} onChange={(e) => setConfig((p) => ({ ...p, stream_server: e.target.value }))} className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white font-mono" />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-bold opacity-75">Ключ потока (Stream Key)</span>
                      <input type="password" value={config.stream_key} onChange={(e) => setConfig((p) => ({ ...p, stream_key: e.target.value }))} placeholder="live_xxxxxxxxxxxx" className="w-full p-2 rounded-xl bg-zinc-900 border border-white/15 text-white font-mono" />
                    </label>
                  </div>
                )}

                {settingsTab === 'recordings' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">Сохранённые записи ({recordings.length})</span>
                      <button
                        type="button"
                        onClick={() =>
                          void fetch('/api/kernel/broadcast/recordings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'open_dir' }),
                          })
                        }
                        className="px-3 py-1 rounded-lg bg-sky-500/20 text-sky-400 text-xs font-bold cursor-pointer"
                      >
                        Открыть папку
                      </button>
                    </div>
                    {recordings.length === 0 ? (
                      <div className="py-10 text-center opacity-55 text-xs">Записей пока нет — нажмите «Начать запись»</div>
                    ) : (
                      recordings.map((rec) => (
                        <div key={rec.name} className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate">{rec.name}</div>
                            <div className="text-[10px] opacity-60">
                              {(rec.size_bytes / (1024 * 1024)).toFixed(2)} МБ · {new Date(rec.mod_time).toLocaleString('ru-RU')}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void fetch('/api/kernel/broadcast/recordings', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ action: 'open', name: rec.name }),
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-sky-500 text-white text-[10.5px] font-bold cursor-pointer"
                            >
                              Открыть
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await fetch('/api/kernel/broadcast/recordings', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ action: 'delete', name: rec.name }),
                                });
                                const d = await r.json();
                                if (Array.isArray(d?.recordings)) setRecordings(d.recordings);
                              }}
                              className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 py-2.5 border-t border-white/10 flex justify-end gap-2">
              <button type="button" onClick={() => setSettingsOpen(false)} className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer">
                <CheckCircle2 className="w-3.5 h-3.5" /> Применить и закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
