import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Camera,
  Circle,
  Columns,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal,
  FlipVertical,
  FolderOpen,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Mic,
  Monitor,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  RotateCw,
  Settings,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlock,
  Upload,
  Video,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  AudioTrack,
  BroadcastCodecInfo,
  BroadcastConfig,
  DEFAULT_CONFIG,
  LumaBroadcastSettingsModal,
  ObsSettingsTabId,
  RecordingFile,
  StudioScene,
  StudioSource,
  WindowsAudioDevice,
  WindowsMonitorInfo,
  WindowsOpenApp,
} from './LumaBroadcastSettingsModal';
import {
  LumaBroadcastAdvancedAudioModal,
  LumaBroadcastAutoWizardModal,
  LumaBroadcastFiltersModal,
  SourceFilterConfig,
} from './LumaBroadcastObsExtras';

export type { BroadcastCodecInfo, BroadcastConfig, StudioScene, StudioSource, AudioTrack };

const DEFAULT_SCENES: StudioScene[] = [
  {
    id: 'sc_main',
    name: 'Основной экран + Камера',
    sources: [
      { id: 'src_disp', kind: 'display', name: 'Захват экрана (Монитор 1)', visible: true, locked: false, x: 0, y: 0, w: 100, h: 100, opacity: 100, monitorIndex: 1 },
      { id: 'src_cam', kind: 'webcam', name: 'Вебкамера (PiP)', visible: true, locked: false, x: 74, y: 66, w: 24, h: 30, opacity: 100, chromaKey: false, chromaColor: '#00ff00', chromaSimilarity: 72, filters: { maskShape: 'rounded' } },
      { id: 'src_txt', kind: 'text', name: 'Плашка эфира', visible: true, locked: false, x: 3, y: 4, w: 36, h: 10, opacity: 92, textContent: 'LUMA BROADCAST STUDIO 2.0.4 · LIVE' },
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
  {
    id: 'aud_desktop',
    name: 'Аудио рабочего стола',
    kind: 'desktop',
    volume: 100,
    muted: false,
    monitor: 'off',
    syncOffsetMs: 0,
    tracks: [true, true, false, false, false, false],
    noiseSuppression: false,
    noiseGate: false,
    compressor: true,
    limiter: true,
  },
  {
    id: 'aud_mic',
    name: 'Микрофон / Aux',
    kind: 'mic',
    volume: 100,
    muted: false,
    monitor: 'off',
    syncOffsetMs: 0,
    tracks: [true, false, true, false, false, false],
    noiseSuppression: true,
    noiseGate: true,
    compressor: true,
    limiter: true,
  },
];

interface RealTelemetryState {
  cpuPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gpuName: string;
  netUpMbps: number;
  measuredFps: number;
  renderMs: number;
  totalFrames: number;
  missedFrames: number;
  liveBitrateKbps: number;
  recordedBytes: number;
}

interface MeterReading {
  pct: number;
  db: number;
  peakPct: number;
}

type ObsTransitionKind = 'fade' | 'cut' | 'slide' | 'wipe' | 'luma_wipe' | 'stinger';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00ff00').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [0, 255, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function volumeToDbLabel(volPct: number, muted: boolean): string {
  if (muted || volPct <= 0) return '-∞ дБ';
  const db = 20 * Math.log10(volPct / 100);
  return `${db.toFixed(1)} дБ`;
}

function rmsToDb(rms: number): number {
  if (rms <= 0.0008) return -Infinity;
  return Math.max(-60, Math.min(0, 20 * Math.log10(rms)));
}

function dbToMeterPct(db: number): number {
  if (!Number.isFinite(db) || db <= -60) return 0;
  return Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
}

function matchKeyboardCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const parts = combo.split('+').map((p) => p.trim().toLowerCase());
  const needCtrl = parts.includes('ctrl');
  const needAlt = parts.includes('alt');
  const needShift = parts.includes('shift');
  const main = parts.find((p) => !['ctrl', 'alt', 'shift'].includes(p)) || '';
  if (e.ctrlKey !== needCtrl || e.altKey !== needAlt || e.shiftKey !== needShift) return false;
  return e.key.toLowerCase() === main;
}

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
  const [transitionType, setTransitionType] = useState<ObsTransitionKind>('fade');
  const [transitionMs, setTransitionMs] = useState<number>(350);

  // OBS Profiles & Scene Collections
  const [activeProfileName, setActiveProfileName] = useState<string>('Основной (1080p60)');
  const [collectionName, setCollectionName] = useState<string>('Коллекция Luma');

  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>(DEFAULT_AUDIO_TRACKS);
  const [meters, setMeters] = useState<Record<string, MeterReading>>({});
  const [filterTrackId, setFilterTrackId] = useState<string | null>(null);

  // Real system hardware & telemetry from Go Kernel
  const [codecs, setCodecs] = useState<BroadcastCodecInfo[]>([]);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(false);
  const [outputDir, setOutputDir] = useState('');
  const [monitors, setMonitors] = useState<WindowsMonitorInfo[]>([]);
  const [openWindows, setOpenWindows] = useState<WindowsOpenApp[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<WindowsAudioDevice[]>([]);
  const [audioInputs, setAudioInputs] = useState<WindowsAudioDevice[]>([]);
  const [telemetry, setTelemetry] = useState<RealTelemetryState>({
    cpuPercent: 0,
    ramUsedGb: 0,
    ramTotalGb: 0,
    gpuName: '',
    netUpMbps: 0,
    measuredFps: 0,
    renderMs: 0,
    totalFrames: 0,
    missedFrames: 0,
    liveBitrateKbps: 0,
    recordedBytes: 0,
  });

  const [config, setConfig] = useState<BroadcastConfig>(DEFAULT_CONFIG);
  const [recordings, setRecordings] = useState<RecordingFile[]>([]);

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamSeconds, setStreamSeconds] = useState(0);
  const [replayBufferActive, setReplayBufferActive] = useState(false);
  const [virtualCamActive, setVirtualCamActive] = useState(false);

  // OBS Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<ObsSettingsTabId>('output');
  const [filtersModalSrcId, setFiltersModalSrcId] = useState<string | null>(null);
  const [advAudioOpen, setAdvAudioOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [addSourceOpen, setAddSourceOpen] = useState(false);

  const [displayActive, setDisplayActive] = useState(false);
  const [displayAudioActive, setDisplayAudioActive] = useState(false);
  const [webcamActive, setWebcamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);

  const programCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chromaOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const transitionAnimRef = useRef<{ startTs: number; durationMs: number; kind: ObsTransitionKind } | null>(null);
  const displayVideoRef = useRef<HTMLVideoElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const desktopAudioCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const desktopAnalyserRef = useRef<AnalyserNode | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const replayChunksRef = useRef<Blob[]>([]);
  const replayRecRef = useRef<MediaRecorder | null>(null);
  const collectionImportRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    srcId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    canvasW: number;
    canvasH: number;
  } | null>(null);

  const perfStatsRef = useRef({
    framesInWindow: 0,
    windowStart: performance.now(),
    lastFrameTs: performance.now(),
    renderMsAccum: 0,
    renderSamples: 0,
    totalFrames: 0,
    missedFrames: 0,
    measuredFps: 0,
    avgRenderMs: 0,
  });
  const liveBitrateRef = useRef({ kbps: 0, totalBytes: 0 });
  const peakHoldRef = useRef<Record<string, number>>({});

  const activeScene = scenes.find((s) => s.id === activeSceneId) || scenes[0];
  const programScene = scenes.find((s) => s.id === programSceneId) || activeScene;
  const selectedSource = activeScene?.sources.find((s) => s.id === selectedSourceId) || null;
  const filtersModalSource = activeScene?.sources.find((s) => s.id === filtersModalSrcId) || null;

  const triggerProgramTransition = (targetSceneId: string) => {
    setProgramSceneId(targetSceneId);
    if (transitionType !== 'cut') {
      transitionAnimRef.current = {
        startTs: performance.now(),
        durationMs: Math.max(80, transitionMs),
        kind: transitionType,
      };
    }
  };

  const refreshBackend = useCallback(async () => {
    try {
      const [cRes, rRes, sRes, mRes, wRes, aRes] = await Promise.all([
        fetch('/api/kernel/broadcast/codecs').catch(() => null),
        fetch('/api/kernel/broadcast/recordings').catch(() => null),
        fetch('/api/kernel/broadcast/state').catch(() => null),
        fetch('/api/kernel/monitors/status').catch(() => null),
        fetch('/api/kernel/windows').catch(() => null),
        fetch('/api/kernel/audio/devices').catch(() => null),
      ]);

      if (cRes?.ok) {
        const cd = await cRes.json();
        if (Array.isArray(cd?.codecs)) {
          setCodecs(cd.codecs);
          const hasCur = cd.codecs.some((c: BroadcastCodecInfo) => c.id === config.video_codec && c.available);
          if (!hasCur) {
            const best = cd.codecs.find((c: BroadcastCodecInfo) => c.kind === 'video' && c.available);
            if (best) setConfig((prev) => ({ ...prev, video_codec: best.id }));
          }
        }
        setFfmpegAvailable(Boolean(cd?.ffmpeg_available));
        if (cd?.output_dir) setOutputDir(String(cd.output_dir));
      }
      if (rRes?.ok) {
        const rd = await rRes.json();
        if (Array.isArray(rd?.recordings)) setRecordings(rd.recordings);
      }
      if (sRes?.ok) {
        const sd = await sRes.json();
        if (Array.isArray(sd?.scenes) && sd.scenes.length > 0) setScenes(sd.scenes);
        if (sd?.config) setConfig((prev) => ({ ...prev, ...sd.config }));
        if (Array.isArray(sd?.audioTracks) && sd.audioTracks.length > 0) {
          setAudioTracks(
            sd.audioTracks.map((t: Partial<AudioTrack>, idx: number) => ({
              ...DEFAULT_AUDIO_TRACKS[idx % DEFAULT_AUDIO_TRACKS.length],
              ...t,
              monitor:
                t.monitor === 'monitor_only' || t.monitor === 'monitor_and_output'
                  ? t.monitor
                  : 'off',
              syncOffsetMs: typeof t.syncOffsetMs === 'number' ? t.syncOffsetMs : 0,
              tracks: Array.isArray(t.tracks) && t.tracks.length === 6
                ? (t.tracks as [boolean, boolean, boolean, boolean, boolean, boolean])
                : [true, true, false, false, false, false],
            }))
          );
        }
      }
      if (mRes?.ok) {
        const md = await mRes.json();
        if (Array.isArray(md?.monitors)) setMonitors(md.monitors);
      }
      if (wRes?.ok) {
        const wd = await wRes.json();
        if (Array.isArray(wd?.windows)) setOpenWindows(wd.windows);
      }
      if (aRes?.ok) {
        const ad = await aRes.json();
        if (Array.isArray(ad?.outputs)) setAudioOutputs(ad.outputs);
        if (Array.isArray(ad?.inputs)) setAudioInputs(ad.inputs);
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
      void micAudioCtxRef.current?.close().catch(() => {});
      void desktopAudioCtxRef.current?.close().catch(() => {});
    };
  }, [refreshBackend]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const p = perfStatsRef.current;
      const br = liveBitrateRef.current;
      try {
        const r = await fetch('/api/kernel/status', { cache: 'no-store' });
        if (r.ok && active) {
          const d = await r.json();
          setTelemetry({
            cpuPercent: typeof d?.cpu_percent === 'number' ? d.cpu_percent : 0,
            ramUsedGb: typeof d?.ram_used_gb === 'number' ? d.ram_used_gb : 0,
            ramTotalGb: typeof d?.ram_total_gb === 'number' ? d.ram_total_gb : 0,
            gpuName: typeof d?.gpu_name === 'string' ? d.gpu_name : '',
            netUpMbps: typeof d?.net_up_mbps === 'number' ? d.net_up_mbps : 0,
            measuredFps: p.measuredFps,
            renderMs: p.avgRenderMs,
            totalFrames: p.totalFrames,
            missedFrames: p.missedFrames,
            liveBitrateKbps: br.kbps,
            recordedBytes: br.totalBytes,
          });
          return;
        }
      } catch {
        /* ignore */
      }
      if (active) {
        setTelemetry((prev) => ({
          ...prev,
          measuredFps: p.measuredFps,
          renderMs: p.avgRenderMs,
          totalFrames: p.totalFrames,
          missedFrames: p.missedFrames,
          liveBitrateKbps: br.kbps,
          recordedBytes: br.totalBytes,
        }));
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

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

  const meterSampleBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const recBlobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = recBlobUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (!micActive && !displayAudioActive) {
      const zeroed: Record<string, MeterReading> = {};
      for (const tr of audioTracks) {
        peakHoldRef.current[tr.id] = 0;
        zeroed[tr.id] = { pct: 0, db: -60, peakPct: 0 };
      }
      setMeters(zeroed);
      return;
    }

    const decayStep =
      config.meter_decay_rate === 'slow' ? 1.2 : config.meter_decay_rate === 'medium' ? 2.4 : 4.2;

    const readAnalyserRms = (analyser: AnalyserNode | null): number => {
      if (!analyser) return 0;
      if (!meterSampleBufRef.current || meterSampleBufRef.current.length !== analyser.fftSize) {
        meterSampleBufRef.current = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      }
      const buf = meterSampleBufRef.current;
      analyser.getFloatTimeDomainData(buf);
      let sumSq = 0;
      let peakAbs = 0;
      for (let i = 0; i < buf.length; i++) {
        const s = buf[i];
        sumSq += s * s;
        const a = Math.abs(s);
        if (a > peakAbs) peakAbs = a;
      }
      const rms = Math.sqrt(sumSq / buf.length);
      return config.peak_meter_type === 'true_peak' ? Math.max(rms, peakAbs * 0.85) : rms;
    };

    const id = window.setInterval(() => {
      const micRms = micActive ? readAnalyserRms(micAnalyserRef.current) : 0;
      const deskRms = displayAudioActive ? readAnalyserRms(desktopAnalyserRef.current) : 0;

      const next: Record<string, MeterReading> = {};
      for (const tr of audioTracks) {
        let rawRms = 0;
        if (!tr.muted && tr.volume > 0) {
          if (tr.kind === 'mic') rawRms = micRms * (tr.volume / 100);
          else if (tr.kind === 'desktop') rawRms = deskRms * (tr.volume / 100);
        }
        const db = rmsToDb(rawRms);
        const pct = dbToMeterPct(db);
        const prevPeak = peakHoldRef.current[tr.id] ?? 0;
        const nextPeak = pct >= prevPeak ? pct : Math.max(pct, prevPeak - decayStep);
        peakHoldRef.current[tr.id] = nextPeak;
        next[tr.id] = { pct, db, peakPct: nextPeak };
      }
      setMeters(next);
    }, 60);
    return () => window.clearInterval(id);
  }, [audioTracks, micActive, displayAudioActive, config.meter_decay_rate, config.peak_meter_type]);

  // Draw a single scene onto a target 2D canvas WITH ALL OBS Video Filters, Crop, Mask, Flip/Rotate, Scroll & Transitions!
  const drawSceneToCanvas = useCallback(
    (
      cvs: HTMLCanvasElement,
      sceneToDraw: StudioScene | undefined,
      showSelectionOverlay: boolean,
      showLiveBadge: boolean,
      nowTs: number
    ) => {
      const ctx = cvs.getContext('2d');
      if (!ctx) return;
      const W = cvs.width;
      const H = cvs.height;
      ctx.fillStyle = '#07090f';
      ctx.fillRect(0, 0, W, H);

      for (const src of sceneToDraw?.sources || []) {
        if (!src.visible) continue;
        const f: SourceFilterConfig = src.filters || {};
        const rx = (src.x / 100) * W;
        const ry = (src.y / 100) * H;
        const rw = (src.w / 100) * W;
        const rh = (src.h / 100) * H;

        // Apply Crop / Pad region
        const cL = ((f.cropLeft || 0) / 100) * rw;
        const cR = ((f.cropRight || 0) / 100) * rw;
        const cT = ((f.cropTop || 0) / 100) * rh;
        const cB = ((f.cropBottom || 0) / 100) * rh;
        const vx = rx + cL;
        const vy = ry + cT;
        const vw = Math.max(10, rw - cL - cR);
        const vh = Math.max(10, rh - cT - cB);

        ctx.save();
        ctx.globalAlpha = Math.max(0.05, Math.min(1, src.opacity / 100));

        // Apply Color Correction filter string
        const filterParts: string[] = [];
        if (f.brightness !== undefined && f.brightness !== 100) filterParts.push(`brightness(${f.brightness}%)`);
        if (f.contrast !== undefined && f.contrast !== 100) filterParts.push(`contrast(${f.contrast}%)`);
        if (f.saturate !== undefined && f.saturate !== 100) filterParts.push(`saturate(${f.saturate}%)`);
        if (f.hueRotate) filterParts.push(`hue-rotate(${f.hueRotate}deg)`);
        if (f.sepia) filterParts.push(`sepia(${f.sepia}%)`);
        if (filterParts.length > 0) ctx.filter = filterParts.join(' ');

        // Apply Flip & Rotation around layer center
        const cx = vx + vw / 2;
        const cy = vy + vh / 2;
        if (f.flipH || f.flipV || f.rotationDeg) {
          ctx.translate(cx, cy);
          if (f.rotationDeg) ctx.rotate((f.rotationDeg * Math.PI) / 180);
          ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
          ctx.translate(-cx, -cy);
        }

        // Apply Mask clip (Rounded / Circle / Crop box)
        ctx.beginPath();
        if (f.maskShape === 'circle') {
          ctx.ellipse(cx, cy, vw / 2, vh / 2, 0, 0, Math.PI * 2);
        } else if (f.maskShape === 'rounded') {
          const rad = Math.min(24, vw * 0.14, vh * 0.14);
          ctx.roundRect(vx, vy, vw, vh, rad);
        } else {
          ctx.rect(vx, vy, vw, vh);
        }
        ctx.clip();

        if (src.kind === 'display' || src.kind === 'window' || src.kind === 'game') {
          const vid = displayVideoRef.current;
          if (vid && displayActive && vid.readyState >= 2) {
            ctx.drawImage(vid, rx, ry, rw, rh);
          } else {
            const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
            grad.addColorStop(0, '#0b1120');
            grad.addColorStop(0.5, '#161b33');
            grad.addColorStop(1, '#0c2742');
            ctx.fillStyle = grad;
            ctx.fillRect(rx, ry, rw, rh);

            ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
            ctx.lineWidth = 2;
            ctx.strokeRect(rx + 10, ry + 10, rw - 20, rh - 20);

            const targetMon = monitors.find((m) => m.index === (src.monitorIndex || 1)) || monitors[0];
            ctx.fillStyle = '#f8fafc';
            ctx.font = '700 26px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              src.targetWindowTitle ? `${src.name}: ${src.targetWindowTitle}` : src.name,
              rx + rw / 2,
              ry + rh / 2 - 14
            );
            ctx.fillStyle = '#94a3b8';
            ctx.font = '500 15px Inter, system-ui, sans-serif';
            const monLabel = targetMon
              ? `Монитор #${targetMon.index}: ${targetMon.width}×${targetMon.height} @ ${targetMon.refresh_hz || 60} Гц`
              : `${config.base_width}×${config.base_height} → ${config.width}×${config.height} @ ${config.fps} FPS`;
            ctx.fillText(
              `Нажмите «Подключить экран» выше для захвата · ${monLabel}`,
              rx + rw / 2,
              ry + rh / 2 + 18
            );
          }
        } else if (src.kind === 'webcam') {
          const wvid = webcamVideoRef.current;
          if (wvid && webcamActive && wvid.readyState >= 2) {
            if (src.chromaKey) {
              if (!chromaOffscreenRef.current) {
                chromaOffscreenRef.current = document.createElement('canvas');
              }
              const off = chromaOffscreenRef.current;
              const cw = 320;
              const ch = 180;
              if (off.width !== cw) off.width = cw;
              if (off.height !== ch) off.height = ch;
              const octx = off.getContext('2d', { willReadFrequently: true });
              if (octx) {
                octx.drawImage(wvid, 0, 0, cw, ch);
                const frame = octx.getImageData(0, 0, cw, ch);
                const px = frame.data;
                const [kr, kg, kb] = hexToRgb(src.chromaColor || '#00ff00');
                const sim = Math.max(15, Math.min(180, src.chromaSimilarity ?? 78));
                const simSq = sim * sim;
                for (let i = 0; i < px.length; i += 4) {
                  const dr = px[i] - kr;
                  const dg = px[i + 1] - kg;
                  const db = px[i + 2] - kb;
                  const distSq = dr * dr + dg * dg + db * db;
                  if (distSq < simSq) {
                    px[i + 3] = 0;
                  } else if (distSq < simSq * 1.6) {
                    px[i + 3] = Math.round(((distSq - simSq) / (simSq * 0.6)) * 255);
                  }
                }
                octx.putImageData(frame, 0, 0);
                ctx.drawImage(off, rx, ry, rw, rh);
              }
            } else {
              ctx.drawImage(wvid, rx, ry, rw, rh);
            }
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
          ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.fillStyle = '#f8fafc';
          ctx.font = '800 26px Inter, system-ui, sans-serif';
          ctx.textAlign = 'left';
          const scrollOffset = f.scrollSpeedX ? (((nowTs / 1000) * f.scrollSpeedX) % (rw + 240)) : 0;
          ctx.fillText(src.textContent || src.name, rx + 18 + scrollOffset, ry + rh / 2 + 9);
        } else if (src.kind === 'browser') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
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
        ctx.restore();

        // Interactive OBS-style red selection frame with corner handles (drawn outside clip!)
        if (showSelectionOverlay && src.id === selectedSourceId && !isRecording) {
          ctx.save();
          ctx.strokeStyle = src.locked ? '#f59e0b' : '#f43f5e';
          ctx.lineWidth = 2.5;
          ctx.setLineDash(src.locked ? [4, 4] : []);
          ctx.strokeRect(vx + 1, vy + 1, vw - 2, vh - 2);
          ctx.setLineDash([]);
          const hs = 8;
          ctx.fillStyle = src.locked ? '#f59e0b' : '#f43f5e';
          for (const [hx, hy] of [
            [vx, vy],
            [vx + vw - hs, vy],
            [vx, vy + vh - hs],
            [vx + vw - hs, vy + vh - hs],
          ]) {
            ctx.fillRect(hx, hy, hs, hs);
          }
          ctx.restore();
        }
      }

      // Live Transition Visual Overlay on Program Canvas (Fade / Wipe / Luma Wipe / Stinger)
      if (showLiveBadge && transitionAnimRef.current) {
        const tr = transitionAnimRef.current;
        const prog = (nowTs - tr.startTs) / tr.durationMs;
        if (prog >= 1) {
          transitionAnimRef.current = null;
        } else {
          ctx.save();
          if (tr.kind === 'fade') {
            ctx.fillStyle = `rgba(0,0,0,${(1 - prog).toFixed(2)})`;
            ctx.fillRect(0, 0, W, H);
          } else if (tr.kind === 'wipe' || tr.kind === 'luma_wipe') {
            ctx.fillStyle = tr.kind === 'luma_wipe' ? 'rgba(56,189,248,0.85)' : '#000000';
            ctx.fillRect(prog * W, 0, (1 - prog) * W, H);
          } else if (tr.kind === 'stinger') {
            const flash = Math.sin(prog * Math.PI);
            const g = ctx.createLinearGradient(0, 0, W, H);
            g.addColorStop(0, `rgba(244,63,94,${(flash * 0.9).toFixed(2)})`);
            g.addColorStop(1, `rgba(99,102,241,${(flash * 0.9).toFixed(2)})`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
          }
          ctx.restore();
        }
      }

      if (showLiveBadge && (isRecording || isStreaming)) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(W - 225, 14, 210, 32);
        ctx.fillStyle = isStreaming ? '#ef4444' : '#f43f5e';
        ctx.beginPath();
        ctx.arc(W - 206, 30, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 13px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(
          `${isStreaming ? 'LIVE' : 'REC'} ${config.video_codec.toUpperCase()}`,
          W - 192,
          35
        );
        ctx.restore();
      }
    },
    [displayActive, webcamActive, selectedSourceId, isRecording, isStreaming, config, monitors]
  );

  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const t0 = performance.now();
      const p = perfStatsRef.current;

      const targetFrameMs = 1000 / Math.min(60, Math.max(10, config.fps || 60));
      const dt = now - p.lastFrameTs;
      p.lastFrameTs = now;
      p.totalFrames += 1;
      if (dt > targetFrameMs * 1.65 && dt < 2000) {
        p.missedFrames += 1;
      }

      if (studioMode && previewCanvasRef.current) {
        drawSceneToCanvas(previewCanvasRef.current, activeScene, true, false, now);
      }
      if (programCanvasRef.current) {
        drawSceneToCanvas(
          programCanvasRef.current,
          studioMode ? programScene : activeScene,
          !studioMode,
          true,
          now
        );
      }

      const renderMs = performance.now() - t0;
      p.framesInWindow += 1;
      p.renderMsAccum += renderMs;
      p.renderSamples += 1;

      if (now - p.windowStart >= 1000) {
        p.measuredFps = (p.framesInWindow * 1000) / (now - p.windowStart);
        p.avgRenderMs = p.renderSamples > 0 ? p.renderMsAccum / p.renderSamples : 0;
        p.framesInWindow = 0;
        p.renderMsAccum = 0;
        p.renderSamples = 0;
        p.windowStart = now;
      }

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [activeScene, programScene, studioMode, config.fps, drawSceneToCanvas]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cvs = e.currentTarget;
    const rect = cvs.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;

    const sources = activeScene?.sources || [];
    for (let i = sources.length - 1; i >= 0; i--) {
      const s = sources[i];
      if (!s.visible) continue;
      if (px >= s.x && px <= s.x + s.w && py >= s.y && py <= s.y + s.h) {
        setSelectedSourceId(s.id);
        if (!s.locked) {
          dragStateRef.current = {
            srcId: s.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            origX: s.x,
            origY: s.y,
            canvasW: rect.width,
            canvasH: rect.height,
          };
          cvs.setPointerCapture(e.pointerId);
        }
        return;
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragStateRef.current;
    if (!st) return;
    const dxPct = ((e.clientX - st.startClientX) / st.canvasW) * 100;
    const dyPct = ((e.clientY - st.startClientY) / st.canvasH) * 100;
    let nx = Math.max(0, Math.min(95, Math.round(st.origX + dxPct)));
    let ny = Math.max(0, Math.min(95, Math.round(st.origY + dyPct)));
    if (config.snapping_enabled) {
      const snapPct = Math.max(1, Math.round(config.snap_sensitivity / 5));
      if (nx <= snapPct) nx = 0;
      if (ny <= snapPct) ny = 0;
    }
    updateSource(st.srcId, { x: nx, y: ny });
  };

  const handleCanvasPointerUp = () => {
    dragStateRef.current = null;
  };

  const connectDisplayCapture = async () => {
    try {
      if (displayActive && displayStreamRef.current) {
        displayStreamRef.current.getTracks().forEach((t) => t.stop());
        displayStreamRef.current = null;
        desktopAnalyserRef.current = null;
        void desktopAudioCtxRef.current?.close().catch(() => {});
        desktopAudioCtxRef.current = null;
        setDisplayActive(false);
        setDisplayAudioActive(false);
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
      if (stream.getAudioTracks().length > 0) {
        try {
          const ac = new AudioContext({ sampleRate: config.audio_sample_rate });
          const src = ac.createMediaStreamSource(stream);
          const analyser = ac.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          desktopAudioCtxRef.current = ac;
          desktopAnalyserRef.current = analyser;
          setDisplayAudioActive(true);
        } catch {
          setDisplayAudioActive(false);
        }
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        displayStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        displayStreamRef.current = null;
        void desktopAudioCtxRef.current?.close().catch(() => {});
        desktopAudioCtxRef.current = null;
        desktopAnalyserRef.current = null;
        setDisplayActive(false);
        setDisplayAudioActive(false);
      });
      setDisplayActive(true);
      onPushToast('Luma Broadcast Studio', 'Захват экрана/окна подключён', 'success');
    } catch {
      onPushToast('Luma Broadcast Studio', 'Захват экрана отменён пользователем', 'info');
    }
  };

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

  const connectMic = async () => {
    try {
      if (micActive && micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        micAnalyserRef.current = null;
        void micAudioCtxRef.current?.close().catch(() => {});
        micAudioCtxRef.current = null;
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
      const ac = new AudioContext({ sampleRate: config.audio_sample_rate });
      const src = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      micAudioCtxRef.current = ac;
      micAnalyserRef.current = analyser;
      setMicActive(true);
      onPushToast('Аудиомикшер', 'Микрофон подключён (реальный измеритель dBFS)', 'success');
    } catch {
      onPushToast('Аудиомикшер', 'Нет доступа к микрофону', 'warning');
    }
  };

  const takeOutputScreenshot = () => {
    const cvs = programCanvasRef.current;
    if (!cvs) return;
    const url = cvs.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `LumaStudio_Shot_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`;
    a.click();
    onPushToast('Скриншот Программы', 'PNG-кадр сохранён из эфирного холста', 'success');
  };

  const exportSceneCollection = () => {
    const bundle = {
      schema: 'luma_obs_collection_v204',
      profile: activeProfileName,
      collection: collectionName,
      exported_at: new Date().toISOString(),
      scenes,
      config,
      audioTracks,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LumaBroadcast_${collectionName.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onPushToast('Коллекция сцен', 'Экспортировано в JSON (сцены, фильтры, профиль OBS)', 'success');
  };

  const importSceneCollection = (file: File) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result || '{}'));
        if (Array.isArray(d?.scenes) && d.scenes.length > 0) {
          setScenes(d.scenes);
          setActiveSceneId(d.scenes[0].id);
          setProgramSceneId(d.scenes[0].id);
        }
        if (d?.config) setConfig((p) => ({ ...p, ...d.config }));
        if (Array.isArray(d?.audioTracks)) setAudioTracks(d.audioTracks);
        if (d?.collection) setCollectionName(String(d.collection));
        onPushToast('Коллекция сцен', `Импортирована коллекция «${d?.collection || file.name}»`, 'success');
      } catch {
        onPushToast('Коллекция сцен', 'Ошибка чтения JSON коллекции', 'warning');
      }
    };
    r.readAsText(file);
  };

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
      liveBitrateRef.current = { kbps: 0, totalBytes: 0 };
      setIsRecording(false);
      setIsPaused(false);
      return;
    }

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
          liveBitrateRef.current = { kbps: config.video_bitrate_kbps, totalBytes: 0 };
          onPushToast('Luma Broadcast Studio', `Нативная запись (${config.video_codec.toUpperCase()} · ${config.container.toUpperCase()}) запущена`, 'success');
          return;
        }
      } catch {
        /* fallback */
      }
    }

    const cvs = programCanvasRef.current;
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
      const targetBps = Math.max(
        1500,
        config.output_mode === 'advanced' ? config.rec_bitrate_kbps : config.video_bitrate_kbps
      );
      const mr = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: targetBps * 1000,
        audioBitsPerSecond: Math.max(96, config.audio_bitrate_kbps) * 1000,
      });
      recChunksRef.current = [];
      liveBitrateRef.current = { kbps: 0, totalBytes: 0 };
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recChunksRef.current.push(ev.data);
          liveBitrateRef.current = {
            kbps: Math.round((ev.data.size * 8) / 1000),
            totalBytes: liveBitrateRef.current.totalBytes + ev.data.size,
          };
        }
      };
      mr.onstop = async () => {
        const blob = new Blob(recChunksRef.current, { type: mime });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const fileName = `LumaStudio_${stamp}_${config.video_codec}.${ext}`;
        liveBitrateRef.current = { kbps: 0, totalBytes: 0 };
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
          /* fallback download */
        }
        const recUrl = URL.createObjectURL(blob);
        recBlobUrlsRef.current.add(recUrl);
        const a = document.createElement('a');
        a.href = recUrl;
        a.download = fileName;
        a.click();
        window.setTimeout(() => {
          URL.revokeObjectURL(recUrl);
          recBlobUrlsRef.current.delete(recUrl);
        }, 4000);
        onPushToast('Запись сохранена', fileName, 'success');
      };
      mr.start(1000);
      mediaRecRef.current = mr;
      setRecSeconds(0);
      setIsRecording(true);
      setIsPaused(false);
      onPushToast('Luma Broadcast Studio', `Запись запущена (${mime} · ${targetBps} kbps)`, 'success');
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
        if (config.auto_record_on_stream && !isRecording) {
          void toggleRecording();
        }
        onPushToast('Эфир запущен', `${config.stream_service} · ${config.stream_proto} · ${config.video_bitrate_kbps} kbps`, 'success');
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
    const cvs = programCanvasRef.current;
    if (!cvs) return;
    try {
      const stream = cvs.captureStream(30);
      const { mime } = pickBrowserMime();
      const mr = new MediaRecorder(stream, { mimeType: mime });
      replayChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          replayChunksRef.current.push(ev.data);
          const maxChunks = Math.max(5, config.replay_sec);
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
    const name = `${config.replay_prefix || 'Replay'}_${config.replay_sec}s_${Date.now()}.${ext}`;
    const r = await fetch(`/api/kernel/broadcast/save-blob?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body: blob,
    }).catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      if (Array.isArray(d?.recordings)) setRecordings(d.recordings);
    }
    onPushToast('Мгновенный повтор сохранён', name, 'success');
  };

  useEffect(() => {
    if (settingsOpen || filtersModalSrcId || advAudioOpen || wizardOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const hk = config.hotkeys || {};
      if (matchKeyboardCombo(e, hk.start_record) && !isRecording) {
        e.preventDefault();
        void toggleRecording();
      } else if (matchKeyboardCombo(e, hk.stop_record) && isRecording) {
        e.preventDefault();
        void toggleRecording();
      } else if (matchKeyboardCombo(e, hk.pause_record) && isRecording) {
        e.preventDefault();
        if (mediaRecRef.current) {
          if (isPaused) mediaRecRef.current.resume();
          else mediaRecRef.current.pause();
        }
        setIsPaused((p) => !p);
      } else if (matchKeyboardCombo(e, hk.save_replay) && replayBufferActive) {
        e.preventDefault();
        void saveReplayClip();
      } else if (matchKeyboardCombo(e, hk.transition) && studioMode) {
        e.preventDefault();
        triggerProgramTransition(activeSceneId);
      } else if (matchKeyboardCombo(e, hk.mute_mic)) {
        e.preventDefault();
        setAudioTracks((prev) => prev.map((x) => (x.kind === 'mic' ? { ...x, muted: !x.muted } : x)));
      } else if (matchKeyboardCombo(e, hk.mute_desktop)) {
        e.preventDefault();
        setAudioTracks((prev) => prev.map((x) => (x.kind === 'desktop' ? { ...x, muted: !x.muted } : x)));
      } else {
        for (const sc of scenes) {
          if (matchKeyboardCombo(e, hk[`scene:${sc.id}`] || '')) {
            e.preventDefault();
            setActiveSceneId(sc.id);
            if (!studioMode) triggerProgramTransition(sc.id);
            break;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen, filtersModalSrcId, advAudioOpen, wizardOpen, config.hotkeys, isRecording, isPaused, replayBufferActive, studioMode, activeSceneId, scenes]);

  const addScene = () => {
    const id = `sc_${Date.now()}`;
    const next: StudioScene = {
      id,
      name: `Сцена ${scenes.length + 1}`,
      sources: [{ id: `src_${Date.now()}`, kind: 'display', name: 'Захват экрана', visible: true, locked: false, x: 0, y: 0, w: 100, h: 100, opacity: 100, monitorIndex: 1 }],
    };
    setScenes((prev) => [...prev, next]);
    setActiveSceneId(id);
    if (!studioMode) triggerProgramTransition(id);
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
      chromaColor: '#00ff00',
      chromaSimilarity: 72,
      monitorIndex: monitors[0]?.index || 1,
      targetWindowTitle: kind === 'window' || kind === 'game' ? openWindows[0]?.title : undefined,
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

  const moveSourceOrder = (srcId: string, delta: -1 | 1) => {
    setScenes((prev) =>
      prev.map((sc) => {
        if (sc.id !== activeSceneId) return sc;
        const idx = sc.sources.findIndex((s) => s.id === srcId);
        const nextIdx = idx + delta;
        if (idx < 0 || nextIdx < 0 || nextIdx >= sc.sources.length) return sc;
        const arr = [...sc.sources];
        const [item] = arr.splice(idx, 1);
        arr.splice(nextIdx, 0, item);
        return { ...sc, sources: arr };
      })
    );
  };

  const duplicateSource = (src: StudioSource) => {
    const copy: StudioSource = {
      ...src,
      id: `src_${Date.now()}`,
      name: `${src.name} (Копия)`,
      x: Math.min(90, src.x + 3),
      y: Math.min(90, src.y + 3),
    };
    setScenes((prev) => prev.map((sc) => (sc.id === activeSceneId ? { ...sc, sources: [...sc.sources, copy] } : sc)));
    setSelectedSourceId(copy.id);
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

  const missedPct =
    telemetry.totalFrames > 0 ? ((telemetry.missedFrames / telemetry.totalFrames) * 100).toFixed(1) : '0.0';
  const panelCls = isDark ? 'bg-[#12151f] border-white/10' : 'bg-white border-zinc-200';

  return (
    <div className={`h-full w-full flex flex-col overflow-hidden text-xs ${isDark ? 'bg-[#0a0c12] text-zinc-100' : 'bg-zinc-100 text-zinc-900'}`}>
      <video ref={displayVideoRef} className="hidden" muted playsInline />
      <video ref={webcamVideoRef} className="hidden" muted playsInline />
      <input
        ref={collectionImportRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importSceneCollection(f);
          e.target.value = '';
        }}
      />

      {/* Classic OBS Studio Top Menu Strip */}
      <div className={`px-3 py-1 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] ${isDark ? 'bg-[#0c0f17] border-white/10 text-zinc-300' : 'bg-zinc-200 border-zinc-300 text-zinc-800'}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={exportSceneCollection} className="px-2 py-0.5 rounded hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer" title="Экспортировать коллекцию сцен и профиль в JSON">
            <Download className="w-3 h-3 text-sky-400" /> Экспорт сцен
          </button>
          <button type="button" onClick={() => collectionImportRef.current?.click()} className="px-2 py-0.5 rounded hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer" title="Импортировать коллекцию сцен JSON">
            <Upload className="w-3 h-3 text-emerald-400" /> Импорт сцен
          </button>
          <span className="opacity-30">|</span>
          <button type="button" onClick={() => setWizardOpen(true)} className="px-2 py-0.5 rounded hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer text-amber-300 font-semibold">
            <Wand2 className="w-3 h-3" /> Мастер автонастройки
          </button>
          <button type="button" onClick={() => setAdvAudioOpen(true)} className="px-2 py-0.5 rounded hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer">
            <Volume2 className="w-3 h-3 text-emerald-400" /> Расш. свойства аудио
          </button>
          <button type="button" onClick={takeOutputScreenshot} className="px-2 py-0.5 rounded hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer">
            <Camera className="w-3 h-3 text-violet-400" /> Скриншот вывода
          </button>
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px]">
          <select
            value={activeProfileName}
            onChange={(e) => {
              const v = e.target.value;
              setActiveProfileName(v);
              if (v === 'Стрим 1080p60') setConfig((p) => ({ ...p, width: 1920, height: 1080, fps: 60, video_bitrate_kbps: 6000, rate_control: 'CBR' }));
              else if (v === 'Запись 4K60') setConfig((p) => ({ ...p, width: 3840, height: 2160, fps: 60, rec_bitrate_kbps: 45000, container: 'mkv' }));
              onPushToast('Профиль OBS', `Переключён профиль: ${v}`, 'info');
            }}
            className="px-1.5 py-0.5 rounded bg-black/35 border border-white/15 text-zinc-200 outline-none"
          >
            <option value="Основной (1080p60)">Профиль: Основной (1080p60)</option>
            <option value="Стрим 1080p60">Профиль: Стрим 1080p60</option>
            <option value="Запись 4K60">Профиль: Запись 4K60</option>
          </select>
          <span className="opacity-65 hidden sm:inline">Коллекция: {collectionName}</span>
        </div>
      </div>

      {/* Top Studio Hardware Capture Bar */}
      <div className={`px-3 py-2 border-b flex flex-wrap items-center gap-2 ${isDark ? 'bg-[#10131c] border-white/10' : 'bg-white border-zinc-200'}`}>
        <div className="flex items-center gap-2 mr-1">
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-600 to-purple-600 text-white flex items-center justify-center shadow">
            <Radio className="w-4 h-4" />
          </span>
          <div>
            <div className="font-black text-xs leading-none">Luma Broadcast Studio 2.0.4</div>
            <div className="text-[10px] opacity-60 mt-0.5 font-mono">
              {config.video_codec.toUpperCase()} · {config.container.toUpperCase()} · {config.width}×{config.height} @ {config.fps} FPS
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
          <Mic className="w-3.5 h-3.5" /> {micActive ? 'Микрофон вкл' : 'Микрофон'}
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          {selectedSource && (
            <button
              type="button"
              onClick={() => setFiltersModalSrcId(selectedSource.id)}
              className="px-2.5 py-1.5 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 text-fuchsia-300 font-bold flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" /> Фильтры слоя
            </button>
          )}
          <button
            type="button"
            onClick={() => setStatsOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer ${
              statsOpen ? 'bg-emerald-500 text-white' : 'bg-white/[0.08] hover:bg-white/15'
            }`}
          >
            <Activity className="w-3.5 h-3.5" /> Статистика
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsTab('output');
              setSettingsOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" /> Настройки (OBS)
          </button>
        </div>
      </div>

      {/* Center Live Viewport (Single or Dual-Canvas Studio Mode + Stats or Properties Inspector) */}
      <div className="flex-1 min-h-[210px] p-2.5 flex gap-2.5 items-center justify-center overflow-hidden bg-black/50 relative">
        {studioMode && (
          <div className="flex-1 h-full flex flex-col items-center justify-center min-w-0">
            <div className="text-[10px] uppercase tracking-wider font-bold text-amber-400 mb-1 flex items-center gap-2">
              <span>Предпросмотр: {activeScene?.name}</span>
              <button
                type="button"
                onClick={() => {
                  triggerProgramTransition(activeSceneId);
                  onPushToast('Режим студии', `Переход (${transitionType}, ${transitionMs} мс) → ${activeScene?.name}`, 'success');
                }}
                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-extrabold cursor-pointer"
              >
                Переход →
              </button>
            </div>
            <div className="relative w-full flex-1 flex items-center justify-center min-h-0">
              <canvas
                ref={previewCanvasRef}
                width={1280}
                height={720}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className="max-w-full max-h-full aspect-video rounded-xl border border-amber-500/50 shadow-xl bg-black cursor-move"
              />
            </div>
          </div>
        )}

        <div className="flex-1 h-full flex flex-col items-center justify-center min-w-0">
          {studioMode && (
            <div className="text-[10px] uppercase tracking-wider font-bold text-rose-400 mb-1">
              Программа (Эфир / Запись): {programScene?.name}
            </div>
          )}
          <div className="relative w-full flex-1 flex items-center justify-center min-h-0">
            <canvas
              ref={programCanvasRef}
              width={1280}
              height={720}
              onPointerDown={!studioMode ? handleCanvasPointerDown : undefined}
              onPointerMove={!studioMode ? handleCanvasPointerMove : undefined}
              onPointerUp={!studioMode ? handleCanvasPointerUp : undefined}
              className={`max-w-full max-h-full aspect-video rounded-xl border shadow-2xl bg-black ${
                studioMode ? 'border-rose-500/50' : 'border-white/15 cursor-move'
              }`}
            />
          </div>
        </div>

        {/* Real OBS-style Live Telemetry & Stats Dock */}
        {statsOpen && (
          <div className={`w-64 shrink-0 h-full overflow-y-auto rounded-xl border p-3 space-y-2 text-[11px] font-mono ${panelCls}`}>
            <div className="font-black text-xs text-emerald-400 flex items-center gap-1.5 font-sans">
              <Activity className="w-3.5 h-3.5" /> Статистика (реальные данные)
            </div>
            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <div className="flex justify-between"><span className="opacity-65">ЦП (CPU):</span><span className="font-bold">{telemetry.cpuPercent.toFixed(1)}%</span></div>
              <div className="flex justify-between"><span className="opacity-65">ОЗУ (RAM):</span><span className="font-bold">{telemetry.ramUsedGb.toFixed(1)} / {telemetry.ramTotalGb.toFixed(1)} ГБ</span></div>
              <div className="flex justify-between"><span className="opacity-65">FPS (измерено):</span><span className="font-bold text-emerald-400">{telemetry.measuredFps.toFixed(2)} / {config.fps}</span></div>
              <div className="flex justify-between"><span className="opacity-65">Время кадра:</span><span className="font-bold">{telemetry.renderMs.toFixed(2)} мс</span></div>
              <div className="flex justify-between"><span className="opacity-65">Пропуск рендера:</span><span className={telemetry.missedFrames > 0 ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>{telemetry.missedFrames} / {telemetry.totalFrames} ({missedPct}%)</span></div>
              <div className="flex justify-between"><span className="opacity-65">Битрейт (живой):</span><span className="font-bold text-sky-400">{telemetry.liveBitrateKbps} kb/s</span></div>
              <div className="flex justify-between"><span className="opacity-65">Записано сессия:</span><span className="font-bold">{(telemetry.recordedBytes / (1024 * 1024)).toFixed(2)} МБ</span></div>
              <div className="flex justify-between"><span className="opacity-65">Отдача сети:</span><span className="font-bold">{telemetry.netUpMbps.toFixed(2)} Мбит/с</span></div>
              <div className="pt-1.5 border-t border-white/10 text-[10px] space-y-1 opacity-75">
                <div>GPU: {telemetry.gpuName || 'Авто'}</div>
                <div>Кодек: {config.video_codec} ({config.rate_control})</div>
                <div>Движок: {ffmpegAvailable ? 'FFmpeg HW' : 'Canvas + WebAudio'}</div>
                <div>Мониторов: {monitors.length} · Аудио: {audioOutputs.length}/{audioInputs.length}</div>
              </div>
            </div>
          </div>
        )}

        {/* Selected Source Full Transform & Properties Inspector */}
        {selectedSource && !statsOpen && (
          <div className={`w-60 shrink-0 h-full overflow-y-auto rounded-xl border p-2.5 space-y-2 hidden xl:block ${panelCls}`}>
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider opacity-65 flex items-center justify-between">
              <span>Трансформация и слой</span>
              <span className="text-sky-400">{selectedSource.kind}</span>
            </div>
            <input
              type="text"
              value={selectedSource.name}
              onChange={(e) => updateSource(selectedSource.id, { name: e.target.value })}
              className="w-full px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] outline-none"
            />
            {/* OBS Transform Quick Bar: Fit, Flip H, Flip V, Rotate 90°, Filters */}
            <div className="grid grid-cols-5 gap-1">
              <button
                type="button"
                title="По размеру экрана (Fit to Screen)"
                onClick={() => updateSource(selectedSource.id, { x: 0, y: 0, w: 100, h: 100 })}
                className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-sky-500/25 flex justify-center cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Отразить по горизонтали"
                onClick={() => updateSource(selectedSource.id, { filters: { ...selectedSource.filters, flipH: !selectedSource.filters?.flipH } })}
                className={`p-1.5 rounded-lg flex justify-center cursor-pointer ${selectedSource.filters?.flipH ? 'bg-sky-500 text-white' : 'bg-white/[0.07] hover:bg-white/15'}`}
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Отразить по вертикали"
                onClick={() => updateSource(selectedSource.id, { filters: { ...selectedSource.filters, flipV: !selectedSource.filters?.flipV } })}
                className={`p-1.5 rounded-lg flex justify-center cursor-pointer ${selectedSource.filters?.flipV ? 'bg-sky-500 text-white' : 'bg-white/[0.07] hover:bg-white/15'}`}
              >
                <FlipVertical className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Повернуть на 90°"
                onClick={() => updateSource(selectedSource.id, { filters: { ...selectedSource.filters, rotationDeg: ((selectedSource.filters?.rotationDeg || 0) + 90) % 360 } })}
                className="p-1.5 rounded-lg bg-white/[0.07] hover:bg-white/15 flex justify-center cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Фильтры слоя (Цвет, Обрезка, Маска, Хромакей)"
                onClick={() => setFiltersModalSrcId(selectedSource.id)}
                className="p-1.5 rounded-lg bg-fuchsia-500/25 hover:bg-fuchsia-500/40 text-fuchsia-300 flex justify-center cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
            </div>

            {selectedSource.kind === 'display' && monitors.length > 0 && (
              <select
                value={selectedSource.monitorIndex || monitors[0].index}
                onChange={(e) => updateSource(selectedSource.id, { monitorIndex: Number(e.target.value) })}
                className="w-full px-2 py-1 rounded-lg bg-zinc-900 border border-white/15 text-[11px] text-white"
              >
                {monitors.map((m) => (
                  <option key={m.index} value={m.index}>
                    Монитор #{m.index}: {m.width}×{m.height} @ {m.refresh_hz || 60}Hz
                  </option>
                ))}
              </select>
            )}
            {(selectedSource.kind === 'window' || selectedSource.kind === 'game') && openWindows.length > 0 && (
              <select
                value={selectedSource.targetWindowTitle || ''}
                onChange={(e) => updateSource(selectedSource.id, { targetWindowTitle: e.target.value })}
                className="w-full px-2 py-1 rounded-lg bg-zinc-900 border border-white/15 text-[11px] text-white"
              >
                <option value="">Выбрать окно Windows...</option>
                {openWindows.map((w) => (
                  <option key={`${w.pid}-${w.title}`} value={w.title}>
                    {w.friendly_name || w.name}: {w.title.slice(0, 34)}
                  </option>
                ))}
              </select>
            )}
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
              <label>X: {selectedSource.x}%<input type="range" min={0} max={95} value={selectedSource.x} onChange={(e) => updateSource(selectedSource.id, { x: Number(e.target.value) })} className="w-full accent-sky-500" /></label>
              <label>Y: {selectedSource.y}%<input type="range" min={0} max={95} value={selectedSource.y} onChange={(e) => updateSource(selectedSource.id, { y: Number(e.target.value) })} className="w-full accent-sky-500" /></label>
              <label>Шир: {selectedSource.w}%<input type="range" min={10} max={100} value={selectedSource.w} onChange={(e) => updateSource(selectedSource.id, { w: Number(e.target.value) })} className="w-full accent-sky-500" /></label>
              <label>Выс: {selectedSource.h}%<input type="range" min={8} max={100} value={selectedSource.h} onChange={(e) => updateSource(selectedSource.id, { h: Number(e.target.value) })} className="w-full accent-sky-500" /></label>
            </div>
            <label className="block text-[10px]">
              Прозрачность: {selectedSource.opacity}%
              <input type="range" min={10} max={100} value={selectedSource.opacity} onChange={(e) => updateSource(selectedSource.id, { opacity: Number(e.target.value) })} className="w-full accent-sky-500" />
            </label>
          </div>
        )}
      </div>

      {/* Bottom 5-Dock OBS Deck: Scenes | Sources (with Z-Order & Duplicate) | Audio Mixer | Transitions | Controls */}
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
                  if (!studioMode) triggerProgramTransition(sc.id);
                  setSelectedSourceId(sc.sources[0]?.id || '');
                }}
                onDoubleClick={() => {
                  if (studioMode && config.double_click_transition) {
                    triggerProgramTransition(sc.id);
                  }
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

        {/* Dock 2: Sources (with OBS Z-order Up/Down, Duplicate, Filters, Visibility, Lock) */}
        <div className={`rounded-xl border flex flex-col overflow-hidden relative ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between font-bold text-[11px]">
            <span className="flex items-center gap-1.5"><Video className="w-3.5 h-3.5 text-violet-400" /> Источники</span>
            <div className="flex items-center gap-0.5">
              {selectedSource && (
                <>
                  <button type="button" onClick={() => moveSourceOrder(selectedSource.id, 1)} className="p-0.5 rounded hover:bg-white/10 cursor-pointer" title="Выше (вперёд)">
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button type="button" onClick={() => moveSourceOrder(selectedSource.id, -1)} className="p-0.5 rounded hover:bg-white/10 cursor-pointer" title="Ниже (назад)">
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button type="button" onClick={() => duplicateSource(selectedSource)} className="p-0.5 rounded hover:bg-white/10 cursor-pointer" title="Дублировать источник">
                    <Copy className="w-3 h-3" />
                  </button>
                </>
              )}
              <button type="button" onClick={() => setAddSourceOpen((v) => !v)} className="p-0.5 rounded hover:bg-white/10 cursor-pointer" title="Добавить источник">
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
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
                className={`px-2 py-1 rounded-lg cursor-pointer flex items-center gap-1 text-[11px] ${
                  src.id === selectedSourceId ? 'bg-violet-500/25 border border-violet-500/50 font-bold' : 'hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate flex-1">{src.name}</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); setFiltersModalSrcId(src.id); }} className="opacity-65 hover:text-fuchsia-400 cursor-pointer" title="Фильтры">
                  <Sparkles className="w-3 h-3" />
                </button>
                <button type="button" onClick={(e) => { e.stopPropagation(); updateSource(src.id, { visible: !src.visible }); }} className="opacity-70 hover:opacity-100 cursor-pointer">
                  {src.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-rose-400" />}
                </button>
                <button type="button" onClick={(e) => { e.stopPropagation(); updateSource(src.id, { locked: !src.locked }); }} className="opacity-70 hover:opacity-100 cursor-pointer">
                  {src.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                </button>
                <button type="button" onClick={(e) => { e.stopPropagation(); removeSource(src.id); }} className="opacity-60 hover:text-rose-400 cursor-pointer">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Dock 3: Real dBFS Audio Mixer */}
        <div className={`rounded-xl border flex flex-col overflow-hidden ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between font-bold text-[11px]">
            <span className="flex items-center gap-1.5"><Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Микшер аудио</span>
            <button type="button" onClick={() => setAdvAudioOpen(true)} className="text-[10px] text-sky-400 hover:underline cursor-pointer">
              Матрица 1–6
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2.5">
            {audioTracks.map((tr) => {
              const m = meters[tr.id] || { pct: 0, db: -Infinity, peakPct: 0 };
              const connected = tr.kind === 'mic' ? micActive : tr.kind === 'desktop' ? displayAudioActive : false;
              return (
                <div key={tr.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] gap-1">
                    <span className="truncate font-semibold flex items-center gap-1">
                      {tr.name}
                      <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[9.5px] opacity-70">{volumeToDbLabel(tr.volume, tr.muted)}</span>
                      <button
                        type="button"
                        onClick={() => setFilterTrackId(filterTrackId === tr.id ? null : tr.id)}
                        className={`p-0.5 rounded cursor-pointer ${filterTrackId === tr.id ? 'text-sky-400' : 'opacity-65 hover:opacity-100'}`}
                      >
                        <Sparkles className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAudioTracks((prev) => prev.map((x) => (x.id === tr.id ? { ...x, muted: !x.muted } : x)))}
                        className="cursor-pointer"
                      >
                        {tr.muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : tr.kind === 'mic' ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-black/60 overflow-hidden relative">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${m.pct}%`,
                        background:
                          m.pct > 85
                            ? 'linear-gradient(90deg, #22c55e 0%, #f59e0b 68%, #ef4444 100%)'
                            : m.pct > 66
                            ? 'linear-gradient(90deg, #22c55e 0%, #f59e0b 100%)'
                            : '#22c55e',
                      }}
                    />
                    {m.peakPct > 1 && <div className="absolute top-0 bottom-0 w-0.5 bg-white/90" style={{ left: `calc(${Math.min(99, m.peakPct)}% - 1px)` }} />}
                  </div>
                  <div className="flex items-center justify-between text-[8.5px] font-mono opacity-45 leading-none">
                    <span>-60</span><span>-40</span><span>-20</span><span>-9</span><span>{Number.isFinite(m.db) ? `${m.db.toFixed(0)} dB` : '-∞'}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={tr.volume}
                    onChange={(e) => setAudioTracks((prev) => prev.map((x) => (x.id === tr.id ? { ...x, volume: Number(e.target.value), muted: false } : x)))}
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
                          onClick={() => setAudioTracks((prev) => prev.map((x) => (x.id === tr.id ? { ...x, [fk]: !x[fk] } : x)))}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer ${tr[fk] ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/5 opacity-55'}`}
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

        {/* Dock 4: OBS Scene Transitions (Fade, Cut, Slide, Wipe, Luma Wipe, Stinger) & Replay */}
        <div className={`rounded-xl border flex flex-col overflow-hidden ${panelCls}`}>
          <div className="px-2.5 py-1.5 border-b border-white/10 font-bold text-[11px] flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-amber-400" /> Переходы сцен
          </div>
          <div className="p-2 space-y-2 flex-1 overflow-y-auto">
            <select
              value={transitionType}
              onChange={(e) => setTransitionType(e.target.value as ObsTransitionKind)}
              className="w-full px-2 py-1 rounded-lg bg-zinc-900 border border-white/15 text-[11px] text-white outline-none"
            >
              <option value="fade">Затухание (Fade)</option>
              <option value="cut">Обрезка (Cut)</option>
              <option value="slide">Сдвиг (Slide)</option>
              <option value="wipe">Шторка (Wipe)</option>
              <option value="luma_wipe">Luma Wipe (Неоновая)</option>
              <option value="stinger">Стингер (Stinger Flash)</option>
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
                <RotateCcw className="w-3 h-3" /> {replayBufferActive ? `Буфер (${config.replay_sec}с) ВКЛ` : 'Запустить буфер повтора'}
              </button>
              {replayBufferActive && (
                <button type="button" onClick={() => void saveReplayClip()} className="w-full py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-[10.5px] font-bold cursor-pointer">
                  Сохранить повтор ({config.replay_sec} с)
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Dock 5: OBS Controls */}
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
                  title="Пауза записи"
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
                  setSettingsTab('general');
                  setSettingsOpen(true);
                }}
                className="flex-1 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Sliders className="w-3 h-3" /> Настройки
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Live Telemetry Status Bar */}
      <div className={`px-3 py-1 border-t flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono ${isDark ? 'bg-[#080a10] border-white/10 text-zinc-300' : 'bg-zinc-200 border-zinc-300 text-zinc-800'}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={isStreaming ? 'text-rose-400 font-bold' : 'opacity-70'}>LIVE: {formatSec(streamSeconds)}</span>
          <span className={isRecording ? 'text-emerald-400 font-bold' : 'opacity-70'}>REC: {formatSec(recSeconds)}</span>
          <span>CPU: <b>{telemetry.cpuPercent.toFixed(1)}%</b></span>
          <span>RAM: <b>{telemetry.ramUsedGb.toFixed(1)}/{telemetry.ramTotalGb.toFixed(0)} ГБ</b></span>
          <span>{telemetry.measuredFps.toFixed(2)} FPS ({telemetry.renderMs.toFixed(1)} мс)</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={telemetry.missedFrames > 0 ? 'text-amber-400' : 'text-emerald-400'}>
            Пропущено кадров: {telemetry.missedFrames} ({missedPct}%)
          </span>
          <span className={telemetry.liveBitrateKbps > 0 ? 'text-sky-400 font-bold' : 'opacity-70'}>
            {telemetry.liveBitrateKbps} kb/s
          </span>
          <button
            type="button"
            onClick={() => {
              setSettingsTab('recordings');
              setSettingsOpen(true);
            }}
            className="underline hover:text-sky-400 cursor-pointer flex items-center gap-1"
          >
            <FolderOpen className="w-3 h-3" /> Записи ({recordings.length})
          </button>
        </div>
      </div>

      {/* Full 7-Tab 1:1 OBS Studio Settings Modal */}
      <LumaBroadcastSettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        config={config}
        setConfig={setConfig}
        codecs={codecs}
        monitors={monitors}
        audioOutputs={audioOutputs}
        audioInputs={audioInputs}
        scenes={scenes}
        recordings={recordings}
        outputDir={outputDir}
        isDark={isDark}
        onRefreshHardware={() => void refreshBackend()}
        onPushToast={onPushToast}
      />

      {/* OBS Pro Modals: Source Filters, Advanced Audio Matrix, Auto-Configuration Wizard */}
      <LumaBroadcastFiltersModal
        source={filtersModalSource}
        onClose={() => setFiltersModalSrcId(null)}
        onUpdate={(patch) => filtersModalSource && updateSource(filtersModalSource.id, patch)}
        isDark={isDark}
      />
      <LumaBroadcastAdvancedAudioModal
        open={advAudioOpen}
        onClose={() => setAdvAudioOpen(false)}
        audioTracks={audioTracks}
        setAudioTracks={setAudioTracks}
        isDark={isDark}
      />
      <LumaBroadcastAutoWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        gpuName={telemetry.gpuName}
        ramTotalGb={telemetry.ramTotalGb}
        monitors={monitors}
        codecs={codecs}
        onApplyPreset={(patch, summary) => {
          setConfig((prev) => ({ ...prev, ...patch }));
          onPushToast('Мастер автонастройки OBS', summary, 'success');
        }}
        isDark={isDark}
      />
    </div>
  );
};
