import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Keyboard,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

// ==================== LUMA OS BETA H26.12.7: CIRCLEX SEARCH (1:1 FULL FEATURE PARITY) ====================
// Complete CircleX Search desktop experience built natively into Luma OS:
//  - GPU-accelerated full-screen frozen overlay with fluid 60 FPS Circle / Scribble / Underline trails
//  - Adjustable corner crop handles + instant re-circle (auto-deletes old temporary capture)
//  - Instant Search Bar: type a query or website URL directly without drawing on screen
//  - Smart & Multi-QR Scanner: automatically detects 1 or multiple QR codes on screen with inline Open/Copy pins
//  - Direct Google Lens upload + Integrated Web Results Panel (Back, Forward, Refresh, URL bar, Copy URL,
//    Open in Browser, Fullscreen toggle, Minimize to Compact Dock, + Luma Vision AI & OCR/Translate tabs)
//  - Real-time Light / Dark theme matching (Auto / Dark / Light) & customizable global shortcut (default Ctrl+Shift+C)
//  - Privacy-first auto-deletion of temporary crops on redraw, close, and crash recovery

export interface CircleXConfigState {
  hotkey: string;
  theme: 'auto' | 'dark' | 'light';
  auto_qr: boolean;
  default_engine: 'google_lens' | 'yandex' | 'luma_ai';
  sound_enabled: boolean;
  language: string;
}

export const CIRCLEX_CFG_STORAGE_KEY = 'luma_circlex_config_v1';

export const DEFAULT_CIRCLEX_CONFIG: CircleXConfigState = {
  hotkey: 'Ctrl+Shift+C',
  theme: 'auto',
  auto_qr: true,
  default_engine: 'google_lens',
  sound_enabled: true,
  language: 'ru',
};

export function loadLocalCircleXConfig(): CircleXConfigState {
  try {
    const raw = localStorage.getItem(CIRCLEX_CFG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CircleXConfigState>;
      return { ...DEFAULT_CIRCLEX_CONFIG, ...parsed };
    }
  } catch {
    // ignore
  }
  return DEFAULT_CIRCLEX_CONFIG;
}

export function matchKeyboardEventToCombo(e: KeyboardEvent, combo: string): boolean {
  const parts = combo
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length < 2) return false;
  const needCtrl = parts.includes('ctrl') || parts.includes('control');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');
  const needMeta = parts.includes('win') || parts.includes('meta') || parts.includes('super');
  const mainKey = parts.find(
    (p) => !['ctrl', 'control', 'shift', 'alt', 'win', 'meta', 'super'].includes(p)
  );
  if (!mainKey) return false;
  if (e.ctrlKey !== needCtrl || e.shiftKey !== needShift || e.altKey !== needAlt || e.metaKey !== needMeta) {
    return false;
  }
  if (mainKey === 'space') return e.code === 'Space' || e.key === ' ';
  if (/^f([1-9]|1[0-2])$/.test(mainKey)) return e.code.toLowerCase() === mainKey;
  if (mainKey.length === 1 && /[a-z0-9]/.test(mainKey)) {
    return e.code.toLowerCase() === `key${mainKey}` || e.code.toLowerCase() === `digit${mainKey}` || e.key.toLowerCase() === mainKey;
  }
  return e.key.toLowerCase() === mainKey || e.code.toLowerCase() === mainKey;
}

function formatRecordedCombo(e: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.shiftKey) mods.push('Shift');
  if (e.altKey) mods.push('Alt');
  if (e.metaKey) mods.push('Win');
  if (mods.length === 0) return null;

  let key = '';
  if (e.code === 'Space') key = 'Space';
  else if (/^Key([A-Z])$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit([0-9])$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(e.code)) key = e.code;
  else if (['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(e.key)) return null;
  else if (e.key.length === 1) key = e.key.toUpperCase();
  else return null;

  return [...mods, key].join('+');
}

interface CircleAiConfigOverride {
  provider?: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  providerKeys?: Record<string, string>;
  providerModels?: Record<string, string>;
  providerUrls?: Record<string, string>;
}

interface LumaLensSearchOverlayProps {
  open: boolean;
  isDark: boolean;
  initialImageSrc?: string | null;
  initialSourceKind?: 'screen' | 'photo' | 'phone';
  preferCachedScreen?: boolean;
  aiConfig?: CircleAiConfigOverride;
  onClose: () => void;
  onAskAI?: (prompt: string) => void;
  onNotify?: (title: string, message: string, level?: 'info' | 'success' | 'warning') => void;
}

interface Point {
  x: number;
  y: number;
}

interface SelectionBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DetectedQRCode {
  id: string;
  rawValue: string;
  isUrl: boolean;
  // Normalized 0..1 coordinates relative to displayed image rect
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

interface LensEngineLink {
  id: string;
  name: string;
  url: string;
}

interface VisionSource {
  title: string;
  url: string;
  provider: string;
  snippet?: string;
}

type PanelMode = 'hidden' | 'docked' | 'fullscreen' | 'minimized';
type ResultsTab = 'lens' | 'ai' | 'ocr' | 'qr';
type GestureKind = 'circle' | 'scribble' | 'underline' | 'box';
type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | null;

function isLikelyUrl(val: string): boolean {
  const s = val.trim();
  if (/^https?:\/\//i.test(s)) return true;
  if (!/\s/.test(s) && /\.[a-z]{2,10}(\/|$)/i.test(s)) return true;
  return false;
}

function normalizeUrl(val: string): string {
  const s = val.trim();
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function buildProxySrc(targetUrl: string): string {
  return `/api/kernel/circlex/proxy?url=${encodeURIComponent(targetUrl)}`;
}

function playCircleXChime(enabled: boolean) {
  if (!enabled) return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.042);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.042);
      gain.gain.exponentialRampToValueAtTime(0.028 / (idx + 1), now + idx * 0.042 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.042 + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.042);
      osc.stop(now + idx * 0.042 + 0.28);
    });
    window.setTimeout(() => ctx.close().catch(() => {}), 500);
  } catch {
    // ignore audio block
  }
}

function classifyGesture(pts: Point[], box: SelectionBox): GestureKind {
  if (pts.length < 4) return 'box';
  const ratio = box.w / Math.max(1, box.h);
  // Horizontal underline gesture under text
  if (box.h < 34 && box.w > 46 && ratio > 2.6) {
    return 'underline';
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  const closeDist = Math.hypot(last.x - first.x, last.y - first.y);
  const diag = Math.hypot(box.w, box.h);
  if (closeDist < Math.max(48, diag * 0.42)) {
    return 'circle';
  }
  return 'scribble';
}

export const LumaLensSearchOverlay: React.FC<LumaLensSearchOverlayProps> = ({
  open,
  isDark,
  initialImageSrc = null,
  preferCachedScreen = false,
  aiConfig,
  onClose,
  onAskAI,
  onNotify,
}) => {
  const [cfg, setCfg] = useState<CircleXConfigState>(() => loadLocalCircleXConfig());
  const effectiveDark = cfg.theme === 'auto' ? isDark : cfg.theme === 'dark';

  // Frozen screen image & canvas geometry
  const [screenImgSrc, setScreenImgSrc] = useState<string | null>(initialImageSrc);
  const [capturing, setCapturing] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [imageDims, setImageDims] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [imgRect, setImgRect] = useState<{ x: number; y: number; w: number; h: number }>({ x: 0, y: 0, w: 1, h: 1 });

  // Drawing / selection state
  const [selection, setSelection] = useState<SelectionBox | null>(null);
  const [gestureKind, setGestureKind] = useState<GestureKind>('circle');
  const [croppedDataUrl, setCroppedDataUrl] = useState<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [resizeHandle, setResizeHandle] = useState<ResizeHandle>(null);

  // Instant Search Bar & Settings Popover
  const [instantInput, setInstantInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recordingHotkey, setRecordingHotkey] = useState(false);

  // Smart Multi-QR Detection state
  const [qrCodes, setQrCodes] = useState<DetectedQRCode[]>([]);
  const [qrScanning, setQrScanning] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Integrated Web Results Panel (CircleX Bottom Browser Drawer / Fullscreen / Minimized Compact Dock)
  const [panelMode, setPanelMode] = useState<PanelMode>('hidden');
  const [panelHeightVh, setPanelHeightVh] = useState<number>(54);
  const [activeTab, setActiveTab] = useState<ResultsTab>('lens');

  // Integrated Browser History & Navigation
  const [browserHistory, setBrowserHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [addressBarInput, setAddressBarInput] = useState<string>('');
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);
  const [iframeLoading, setIframeLoading] = useState<boolean>(false);
  const [pageTitle, setPageTitle] = useState<string>('Google Lens');

  // Lens + OCR + Vision AI Results State
  const [lensLoading, setLensLoading] = useState(false);
  const [lensUploaded, setLensUploaded] = useState(false);
  const [lensEngines, setLensEngines] = useState<LensEngineLink[]>([]);
  const [ocrText, setOcrText] = useState('');
  const [translationText, setTranslationText] = useState('');
  const [dominantColors, setDominantColors] = useState<string[]>([]);
  const [aiReply, setAiReply] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSources, setAiSources] = useState<VisionSource[]>([]);

  // Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const trailPtsRef = useRef<Point[]>([]);
  const rafTrailRef = useRef<number>(0);
  const lensAbortRef = useRef<AbortController | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const resizingPanelRef = useRef<boolean>(false);

  const currentUrl = historyIdx >= 0 && historyIdx < browserHistory.length ? browserHistory[historyIdx] : '';

  // Load persisted backend CircleX config once
  useEffect(() => {
    if (!open) return;
    fetch('/api/kernel/circlex/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d?.config) {
          const merged = { ...DEFAULT_CIRCLEX_CONFIG, ...d.config } as CircleXConfigState;
          setCfg(merged);
          try {
            localStorage.setItem(CIRCLEX_CFG_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, [open]);

  const updateCircleXConfig = useCallback(
    (patch: Partial<CircleXConfigState>) => {
      setCfg((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(CIRCLEX_CFG_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        fetch('/api/kernel/circlex/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        }).catch(() => {});

        if (patch.hotkey && patch.hotkey !== prev.hotkey) {
          fetch('/api/kernel/circlex/hotkey', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hotkey: patch.hotkey }),
          }).catch(() => {});
          window.dispatchEvent(new CustomEvent('luma-circlex-hotkey-changed', { detail: { hotkey: patch.hotkey } }));
          onNotify?.('CircleX Search', `Глобальная клавиша изменена на ${patch.hotkey}`, 'success');
        }
        return next;
      });
    },
    [onNotify]
  );

  // Sync rendered image bounding rect inside viewport for accurate pixel-to-image mapping
  const recomputeImgRect = useCallback(() => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return;
    const sr = stage.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    if (ir.width > 0 && ir.height > 0) {
      setImgRect({
        x: ir.left - sr.left,
        y: ir.top - sr.top,
        w: ir.width,
        h: ir.height,
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', recomputeImgRect);
    return () => window.removeEventListener('resize', recomputeImgRect);
  }, [open, recomputeImgRect]);

  // Smart Multi-QR Scanner using browser-native BarcodeDetector (Chromium/Edge/Chrome on Windows!)
  const scanImageForQRCodes = useCallback(async (imgEl: HTMLImageElement) => {
    if (!imgEl || imgEl.naturalWidth === 0) return;
    const BD = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => {
        detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue?: string; boundingBox?: DOMRectReadOnly }>>;
      };
    }).BarcodeDetector;
    if (!BD) {
      setQrCodes([]);
      return;
    }
    setQrScanning(true);
    try {
      const detector = new BD({ formats: ['qr_code'] });
      const results = await detector.detect(imgEl);
      const nw = imgEl.naturalWidth || 1;
      const nh = imgEl.naturalHeight || 1;
      const mapped: DetectedQRCode[] = [];
      const seen = new Set<string>();
      results.forEach((item, idx) => {
        const val = (item.rawValue || '').trim();
        if (!val || seen.has(val)) return;
        seen.add(val);
        const bb = item.boundingBox;
        mapped.push({
          id: `qr_${idx}_${Date.now()}`,
          rawValue: val,
          isUrl: isLikelyUrl(val),
          nx: bb ? Math.max(0, Math.min(0.95, bb.x / nw)) : 0.45,
          ny: bb ? Math.max(0, Math.min(0.95, bb.y / nh)) : 0.45,
          nw: bb ? Math.max(0.03, Math.min(1, bb.width / nw)) : 0.1,
          nh: bb ? Math.max(0.03, Math.min(1, bb.height / nh)) : 0.1,
        });
      });
      setQrCodes(mapped);
    } catch {
      setQrCodes([]);
    } finally {
      setQrScanning(false);
    }
  }, []);

  // Capture live desktop frame on open (or consume pre-captured frame from global hotkey)
  const captureLiveScreen = useCallback(
    async (useCached: boolean) => {
      setCapturing(true);
      setCaptureError('');
      setSelection(null);
      setCroppedDataUrl(null);
      setQrCodes([]);
      try {
        const qs = useCached ? 'prefer_cached=1&' : '';
        const resp = await fetch(`/api/kernel/capture/screen-now?${qs}t=${Date.now()}`);
        const data = await resp.json();
        if (data?.ok && data?.image_base64) {
          setScreenImgSrc(data.image_base64);
          if (data.width && data.height) {
            setImageDims({ w: data.width, h: data.height });
          }
        } else {
          setCaptureError(data?.error || 'Захват экрана недоступен в этом окружении — используйте строку поиска или загрузите фото');
        }
      } catch {
        setCaptureError('Не удалось выполнить снимок экрана — введите запрос в строку поиска или загрузите изображение');
      } finally {
        setCapturing(false);
      }
    },
    []
  );

  // Initialize overlay on open & auto-purge temporary captures on close!
  useEffect(() => {
    if (!open) {
      lensAbortRef.current?.abort();
      aiAbortRef.current?.abort();
      setPanelMode('hidden');
      setSelection(null);
      setCroppedDataUrl(null);
      setQrCodes([]);
      setSettingsOpen(false);
      setRecordingHotkey(false);
      return;
    }

    playCircleXChime(cfg.sound_enabled);
    setInstantInput('');
    setPanelMode('hidden');
    setActiveTab('lens');
    setSelection(null);
    setCroppedDataUrl(null);
    setOcrText('');
    setTranslationText('');
    setAiReply('');
    setAiSources([]);
    setDominantColors([]);

    if (initialImageSrc) {
      setScreenImgSrc(initialImageSrc);
      setCaptureError('');
    } else {
      void captureLiveScreen(preferCachedScreen);
    }
  }, [open, initialImageSrc, preferCachedScreen, captureLiveScreen, cfg.sound_enabled]);

  // Privacy-first cleanup whenever closing CircleX Search
  const handleCloseWithCleanup = useCallback(() => {
    lensAbortRef.current?.abort();
    aiAbortRef.current?.abort();
    fetch('/api/kernel/circlex/cleanup', { method: 'POST' }).catch(() => {});
    onClose();
  }, [onClose]);

  // Navigate inside Integrated Web Results Panel
  const navigatePanelTo = useCallback((rawUrl: string, openIfHidden = true, titleHint?: string) => {
    const clean = rawUrl.trim();
    if (!clean) return;
    setBrowserHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      if (sliced[sliced.length - 1] === clean) return sliced;
      const next = [...sliced, clean];
      setHistoryIdx(next.length - 1);
      return next;
    });
    setAddressBarInput(clean);
    if (titleHint) setPageTitle(titleHint);
    setIframeLoading(true);
    setActiveTab('lens');
    if (openIfHidden) {
      setPanelMode((m) => (m === 'hidden' || m === 'minimized' ? 'docked' : m));
    }
  }, [historyIdx]);

  // Listen to link clicks & page title notifications from the proxied iframe inside Results Panel
  useEffect(() => {
    if (!open) return;
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const data = ev.data as { type?: string; url?: string; title?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'circlex-nav' && data.url) {
        navigatePanelTo(data.url, true);
      } else if (data.type === 'circlex-loaded') {
        setIframeLoading(false);
        if (data.title) setPageTitle(data.title);
        if (data.url) setAddressBarInput(data.url);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [open, navigatePanelTo]);

  // Keyboard shortcuts inside open CircleX overlay (Escape closes / Hotkey recorder captures combo)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingHotkey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setRecordingHotkey(false);
          return;
        }
        const combo = formatRecordedCombo(e);
        if (combo) {
          setRecordingHotkey(false);
          updateCircleXConfig({ hotkey: combo });
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (settingsOpen) {
          setSettingsOpen(false);
        } else if (panelMode === 'fullscreen') {
          setPanelMode('docked');
        } else if (panelMode === 'docked') {
          setPanelMode('minimized');
        } else {
          handleCloseWithCleanup();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, recordingHotkey, settingsOpen, panelMode, updateCircleXConfig, handleCloseWithCleanup]);

  // Crop selected region cleanly in native image pixels and dispatch Google Lens + Luma Vision AI!
  const runSearchForSelection = useCallback(
    async (box: SelectionBox, gKind: GestureKind) => {
      const img = imgRef.current;
      if (!img || !img.naturalWidth || imgRect.w <= 0 || imgRect.h <= 0) return;

      // Immediately purge old temp capture before starting new search
      fetch('/api/kernel/circlex/cleanup', { method: 'POST' }).catch(() => {});

      const scaleX = img.naturalWidth / imgRect.w;
      const scaleY = img.naturalHeight / imgRect.h;
      const sx = Math.max(0, Math.round((box.x - imgRect.x) * scaleX));
      const sy = Math.max(0, Math.round((box.y - imgRect.y) * scaleY));
      const sw = Math.max(16, Math.min(img.naturalWidth - sx, Math.round(box.w * scaleX)));
      const sh = Math.max(16, Math.min(img.naturalHeight - sy, Math.round(box.h * scaleY)));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const ctx = cropCanvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const cropData = cropCanvas.toDataURL('image/jpeg', 0.92);
      setCroppedDataUrl(cropData);

      // Show Integrated Results Panel cleanly!
      setPanelMode((m) => (m === 'fullscreen' ? 'fullscreen' : 'docked'));
      setActiveTab(cfg.default_engine === 'luma_ai' ? 'ai' : 'lens');
      setLensLoading(true);
      setLensUploaded(false);
      setAiLoading(true);
      setAiReply('');
      setAiSources([]);
      setOcrText('');
      setTranslationText('');

      // 1. Direct Google Lens Upload + Local OS OCR (/api/kernel/circlex/lens)
      lensAbortRef.current?.abort();
      const lCtrl = new AbortController();
      lensAbortRef.current = lCtrl;
      fetch('/api/kernel/circlex/lens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: cropData,
          query: instantInput.trim(),
          language: cfg.language || 'ru',
          gesture_kind: gKind,
        }),
        signal: lCtrl.signal,
      })
        .then((r) => r.json())
        .then((d) => {
          if (lCtrl.signal.aborted) return;
          setLensLoading(false);
          if (d?.ok) {
            setLensUploaded(Boolean(d.lens_uploaded));
            if (Array.isArray(d.engines)) setLensEngines(d.engines);
            if (typeof d.ocr_text === 'string') setOcrText(d.ocr_text);
            if (typeof d.translation === 'string') setTranslationText(d.translation);
            if (Array.isArray(d.dominant_colors)) setDominantColors(d.dominant_colors);

            const targetUrl =
              cfg.default_engine === 'yandex' && Array.isArray(d.engines)
                ? d.engines.find((e: LensEngineLink) => e.id === 'yandex_img')?.url || d.lens_url
                : d.lens_url;
            if (targetUrl) {
              setBrowserHistory([targetUrl]);
              setHistoryIdx(0);
              setAddressBarInput(targetUrl);
              setPageTitle(d.lens_uploaded ? 'Google Lens — Результаты' : 'Поиск по области');
              setIframeLoading(true);
            }
          }
        })
        .catch(() => {
          if (!lCtrl.signal.aborted) setLensLoading(false);
        });

      // 2. Parallel Luma Vision AI Multimodal Stream (/api/kernel/circle-search)
      aiAbortRef.current?.abort();
      const aCtrl = new AbortController();
      aiAbortRef.current = aCtrl;
      fetch('/api/kernel/circle-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: cropData,
          query: instantInput.trim(),
          stream: false,
          source_device: 'pc',
          provider: aiConfig?.provider || '',
          model: aiConfig?.model || '',
          api_key: aiConfig?.apiKey || '',
          base_url: aiConfig?.baseUrl || '',
        }),
        signal: aCtrl.signal,
      })
        .then((r) => r.json())
        .then((d) => {
          if (aCtrl.signal.aborted) return;
          setAiLoading(false);
          if (d?.reply) setAiReply(String(d.reply));
          if (d?.ocr_text && !ocrText) setOcrText(String(d.ocr_text));
          if (Array.isArray(d?.sources)) setAiSources(d.sources);
        })
        .catch(() => {
          if (!aCtrl.signal.aborted) setAiLoading(false);
        });
    },
    [imgRect, cfg.default_engine, cfg.language, instantInput, aiConfig, ocrText]
  );

  // Instant Search Bar submit (type ANY query OR URL without drawing!)
  const handleInstantSearchSubmit = useCallback(
    async (rawText: string) => {
      const q = rawText.trim();
      if (!q) return;
      try {
        const resp = await fetch('/api/kernel/circlex/search-bar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: q, engine: 'google' }),
        });
        const data = await resp.json();
        if (data?.ok && data?.url) {
          navigatePanelTo(data.url, true, data.is_direct ? q : `Поиск: ${q}`);
          return;
        }
      } catch {
        // fallback local resolution
      }
      const url = isLikelyUrl(q) ? normalizeUrl(q) : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
      navigatePanelTo(url, true, q);
    },
    [navigatePanelTo]
  );

  // Render glowing 60 FPS animated CircleX gesture trail onto overlay canvas
  const renderTrailFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pts = trailPtsRef.current;
    if (pts.length < 2) return;

    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));

    const grad = ctx.createLinearGradient(minX, minY, Math.max(minX + 40, maxX), Math.max(minY + 40, maxY));
    grad.addColorStop(0, '#4285F4');
    grad.addColorStop(0.35, '#EA4335');
    grad.addColorStop(0.68, '#FBBC05');
    grad.addColorStop(1, '#34A853');

    const strokeSmoothPath = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    };

    // Soft outer glow stroke
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = grad;
    ctx.lineWidth = 10;
    ctx.globalAlpha = 0.28;
    strokeSmoothPath();
    ctx.stroke();

    // Crisp luminous core stroke
    ctx.lineWidth = 4.2;
    ctx.globalAlpha = 0.96;
    strokeSmoothPath();
    ctx.stroke();

    // Highlight inner white core
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.82;
    strokeSmoothPath();
    ctx.stroke();

    // Subtle sparkle tip at current cursor head
    const head = pts[pts.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, []);

  // Pointer handlers for fluid Circle / Scribble / Underline drawing AND corner handle resizing
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || panelMode === 'fullscreen' || settingsOpen) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Only draw within displayed image bounds
    if (x < imgRect.x || x > imgRect.x + imgRect.w || y < imgRect.y || y > imgRect.y + imgRect.h) return;

    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setSelection(null);
    trailPtsRef.current = [{ x, y }];
    renderTrailFrame();
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = Math.max(imgRect.x, Math.min(imgRect.x + imgRect.w, e.clientX - rect.left));
    const y = Math.max(imgRect.y, Math.min(imgRect.y + imgRect.h, e.clientY - rect.top));

    if (resizeHandle && selection) {
      setSelection((prev) => {
        if (!prev) return prev;
        let { x: bx, y: by, w: bw, h: bh } = prev;
        const right = bx + bw;
        const bottom = by + bh;
        if (resizeHandle === 'nw') {
          bx = Math.min(x, right - 24);
          by = Math.min(y, bottom - 24);
          bw = right - bx;
          bh = bottom - by;
        } else if (resizeHandle === 'ne') {
          by = Math.min(y, bottom - 24);
          bw = Math.max(24, x - bx);
          bh = bottom - by;
        } else if (resizeHandle === 'sw') {
          bx = Math.min(x, right - 24);
          bw = right - bx;
          bh = Math.max(24, y - by);
        } else if (resizeHandle === 'se') {
          bw = Math.max(24, x - bx);
          bh = Math.max(24, y - by);
        }
        return { x: bx, y: by, w: bw, h: bh };
      });
      return;
    }

    if (!isDrawing) return;
    const pts = trailPtsRef.current;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= 2.5) {
      pts.push({ x, y });
      cancelAnimationFrame(rafTrailRef.current);
      rafTrailRef.current = requestAnimationFrame(renderTrailFrame);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (resizeHandle && selection) {
      setResizeHandle(null);
      void runSearchForSelection(selection, 'box');
      return;
    }
    if (!isDrawing) return;
    setIsDrawing(false);
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const pts = trailPtsRef.current;
    // Clear live trail cleanly after finalizing bounding box
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    trailPtsRef.current = [];

    if (pts.length < 3) return;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);
    let w = maxX - minX;
    let h = maxY - minY;
    if (w < 14 && h < 14) return;

    const rawBox: SelectionBox = { x: minX, y: minY, w: Math.max(24, w), h: Math.max(24, h) };
    const detected = classifyGesture(pts, rawBox);
    setGestureKind(detected);

    // If user underlined text, smoothly expand bounding box upward to capture the full text line!
    if (detected === 'underline') {
      const expandUp = 44;
      const expandPad = 10;
      minX = Math.max(imgRect.x, minX - expandPad);
      maxX = Math.min(imgRect.x + imgRect.w, maxX + expandPad);
      minY = Math.max(imgRect.y, minY - expandUp);
      maxY = Math.min(imgRect.y + imgRect.h, maxY + 10);
      w = maxX - minX;
      h = maxY - minY;
    } else {
      const pad = 6;
      minX = Math.max(imgRect.x, minX - pad);
      minY = Math.max(imgRect.y, minY - pad);
      w = Math.min(imgRect.x + imgRect.w - minX, Math.max(28, w + pad * 2));
      h = Math.min(imgRect.y + imgRect.h - minY, Math.max(28, h + pad * 2));
    }

    const finalBox: SelectionBox = { x: minX, y: minY, w, h };
    setSelection(finalBox);
    void runSearchForSelection(finalBox, detected);
  };

  // Drag top handle of docked panel to resize height smoothly
  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      if (!resizingPanelRef.current) return;
      const vh = ((window.innerHeight - e.clientY) / window.innerHeight) * 100;
      setPanelHeightVh(Math.max(30, Math.min(84, vh)));
    };
    const onUp = () => {
      resizingPanelRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [open]);

  const copyWithBadge = useCallback(
    async (text: string, badgeId: string, label?: string) => {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(badgeId);
        window.setTimeout(() => setCopiedId((c) => (c === badgeId ? null : c)), 1600);
        if (label) onNotify?.('CircleX Search', `${label} скопировано`, 'success');
      } catch {
        // ignore
      }
    },
    [onNotify]
  );

  const openExternalBrowser = useCallback((url: string) => {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  }, []);

  const handleSaveCropPng = useCallback(() => {
    if (!croppedDataUrl) return;
    const a = document.createElement('a');
    a.href = croppedDataUrl;
    a.download = `CircleX_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`;
    a.click();
    onNotify?.('CircleX Search', 'Фрагмент сохранён в Загрузки', 'success');
  }, [croppedDataUrl, onNotify]);

  const handleUploadImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenImgSrc(reader.result);
        setCaptureError('');
        setSelection(null);
        setCroppedDataUrl(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const canGoBack = historyIdx > 0;
  const canGoForward = historyIdx >= 0 && historyIdx < browserHistory.length - 1;

  const gestureLabel = useMemo(() => {
    if (gestureKind === 'underline') return 'Подчёркивание';
    if (gestureKind === 'scribble') return 'Заштриховка';
    if (gestureKind === 'box') return 'Область';
    return 'Обводка';
  }, [gestureKind]);

  if (!open) return null;

  const panelBg = effectiveDark
    ? 'bg-[#12151f]/96 text-zinc-100 border-white/14'
    : 'bg-white/96 text-zinc-900 border-zinc-900/15';
  const surfaceBg = effectiveDark
    ? 'bg-white/[0.06] border-white/12 text-zinc-100'
    : 'bg-zinc-900/[0.05] border-zinc-900/12 text-zinc-900';
  const mutedTxt = effectiveDark ? 'text-zinc-400' : 'text-zinc-600';
  const pillSurface = effectiveDark
    ? 'bg-[#111520]/90 text-white border-white/18 shadow-[0_14px_42px_rgba(0,0,0,0.62)]'
    : 'bg-white/94 text-zinc-900 border-zinc-900/16 shadow-[0_14px_38px_rgba(0,0,0,0.22)]';

  return (
    <div
      className="fixed inset-0 z-[9960] select-none overflow-hidden"
      style={{
        backgroundColor: effectiveDark ? '#07090f' : '#eef1f6',
      }}
    >
      {/* Subtle Google/CircleX multi-hue edge activation frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          boxShadow: 'inset 0 0 0 2px rgba(66,133,244,0.42), inset 0 0 36px rgba(66,133,244,0.14)',
        }}
      />

      {/* FULL-SCREEN FROZEN STAGE + DRAWING CANVAS */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        className="relative w-full h-full flex items-center justify-center cursor-crosshair touch-none"
      >
        {screenImgSrc ? (
          <img
            ref={imgRef}
            src={screenImgSrc}
            alt="Замороженный экран CircleX Search"
            draggable={false}
            onLoad={(e) => {
              const el = e.currentTarget;
              setImageDims({ w: el.naturalWidth, h: el.naturalHeight });
              recomputeImgRect();
              if (cfg.auto_qr) {
                void scanImageForQRCodes(el);
              }
            }}
            className="max-w-full max-h-full w-auto h-auto object-contain pointer-events-none"
          />
        ) : (
          <div className={`max-w-md text-center px-6 py-8 rounded-3xl border ${pillSurface}`}>
            {capturing ? (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
                <div className="text-sm font-bold">Заморозка экрана…</div>
              </div>
            ) : (
              <div className="space-y-3">
                <ScanSearch className="w-9 h-9 mx-auto text-blue-500" />
                <div className="text-base font-extrabold">CircleX Search готов</div>
                <p className={`text-xs leading-relaxed ${mutedTxt}`}>
                  {captureError || 'Введите запрос или ссылку в строку поиска внизу, либо загрузите изображение.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void captureLiveScreen(false)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Повторить захват
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${surfaceBg}`}
                  >
                    <Upload className="w-3.5 h-3.5" /> Загрузить фото
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dim scrim outside the active selection box (spotlight cutout effect!) */}
        {selection && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'rgba(0,0,0,0.46)',
              clipPath: `polygon(0% 0%, 0% 100%, ${selection.x}px 100%, ${selection.x}px ${selection.y}px, ${
                selection.x + selection.w
              }px ${selection.y}px, ${selection.x + selection.w}px ${selection.y + selection.h}px, ${selection.x}px ${
                selection.y + selection.h
              }px, ${selection.x}px 100%, 100% 100%, 100% 0%)`,
            }}
          />
        )}

        {/* Adjustable CircleX Selection Frame with 4 Rounded Corner Handles */}
        {selection && (
          <div
            style={{
              left: `${selection.x}px`,
              top: `${selection.y}px`,
              width: `${selection.w}px`,
              height: `${selection.h}px`,
            }}
            className="absolute z-20 rounded-2xl border-2 border-white shadow-[0_0_0_1px_rgba(66,133,244,0.8),0_12px_32px_rgba(0,0,0,0.45)] pointer-events-none"
          >
            {/* Corner Drag Handles */}
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
              const posCls =
                corner === 'nw'
                  ? '-top-2 -left-2 cursor-nwse-resize'
                  : corner === 'ne'
                  ? '-top-2 -right-2 cursor-nesw-resize'
                  : corner === 'sw'
                  ? '-bottom-2 -left-2 cursor-nesw-resize'
                  : '-bottom-2 -right-2 cursor-nwse-resize';
              return (
                <button
                  key={corner}
                  type="button"
                  aria-label="Изменить область выделения"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setResizeHandle(corner);
                  }}
                  className={`pointer-events-auto absolute w-4 h-4 rounded-full bg-white border-2 border-blue-500 shadow ${posCls}`}
                />
              );
            })}

            {/* Mini Selection Action Pill above box */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className={`pointer-events-auto absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-1 rounded-full border backdrop-blur-xl text-[11px] font-bold whitespace-nowrap ${pillSurface}`}
            >
              <span className="px-1.5 text-[10px] font-mono opacity-75">{gestureLabel}</span>
              <button
                type="button"
                onClick={() => void runSearchForSelection(selection, gestureKind)}
                className="px-2 py-0.5 rounded-full bg-blue-600 text-white hover:bg-blue-500 cursor-pointer inline-flex items-center gap-1"
              >
                <Search className="w-3 h-3" /> Lens
              </button>
              {ocrText && (
                <button
                  type="button"
                  onClick={() => void copyWithBadge(ocrText, 'ocr_pill', 'Текст')}
                  className="px-2 py-0.5 rounded-full hover:bg-white/10 cursor-pointer inline-flex items-center gap-1"
                >
                  {copiedId === 'ocr_pill' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  Текст
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveCropPng}
                className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
                title="Сохранить фрагмент"
              >
                <Download className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* SMART & MULTI-QR INLINE SCREEN PINS (detected directly over each QR code on screen!) */}
        {qrCodes.map((qr) => {
          const left = imgRect.x + qr.nx * imgRect.w;
          const top = imgRect.y + qr.ny * imgRect.h;
          const width = Math.max(36, qr.nw * imgRect.w);
          const height = Math.max(36, qr.nh * imgRect.h);
          return (
            <div
              key={qr.id}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }}
              className="absolute z-25 rounded-xl border-2 border-emerald-400 bg-emerald-400/15 shadow-lg"
            >
              <div
                className={`absolute left-1/2 -translate-x-1/2 -bottom-11 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border backdrop-blur-xl text-[11px] font-bold whitespace-nowrap shadow-xl ${pillSurface}`}
              >
                <QrCode className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="max-w-[160px] truncate">{qr.rawValue}</span>
                {qr.isUrl && (
                  <button
                    type="button"
                    onClick={() => navigatePanelTo(normalizeUrl(qr.rawValue), true, qr.rawValue)}
                    className="px-2 py-0.5 rounded-full bg-emerald-500 text-white hover:bg-emerald-400 cursor-pointer"
                  >
                    Открыть
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void copyWithBadge(qr.rawValue, qr.id, 'QR-код')}
                  className="px-2 py-0.5 rounded-full bg-blue-600/20 hover:bg-blue-600/35 text-blue-400 cursor-pointer inline-flex items-center gap-1"
                >
                  {copiedId === qr.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedId === qr.id ? 'OK' : 'Коп.'}
                </button>
              </div>
            </div>
          );
        })}

        {/* 60 FPS Live Gesture Trail Canvas */}
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 w-full h-full z-30" />
      </div>

      {/* TOP FLOATING CIRCLEX HEADER BAR */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed top-4 inset-x-4 z-40 flex flex-wrap items-center justify-between gap-2 pointer-events-none"
      >
        <div
          className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-full border backdrop-blur-xl ${pillSurface}`}
        >
          <span className="w-6 h-6 rounded-full bg-gradient-to-tr from-[#4285F4] via-[#EA4335] to-[#34A853] flex items-center justify-center text-white shadow">
            <ScanSearch className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-extrabold tracking-tight">CircleX Search</span>
          <span className={`hidden sm:inline text-[11px] ${mutedTxt}`}>
            Обведите, заштрихуйте или подчеркните на экране
          </span>
          <kbd
            className={`px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-bold ${surfaceBg}`}
            title="Настраиваемая глобальная клавиша запуска"
          >
            {cfg.hotkey}
          </kbd>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {/* Multi-QR Counter Badge */}
          {(qrCodes.length > 0 || qrScanning) && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('qr');
                setPanelMode('docked');
              }}
              className={`px-3 py-2 rounded-full border backdrop-blur-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${pillSurface}`}
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-400" />
              {qrScanning ? 'Поиск QR…' : `QR найдено: ${qrCodes.length}`}
            </button>
          )}

          {/* Re-capture / Upload Photo / Settings / Close */}
          <div className={`flex items-center gap-1 p-1 rounded-full border backdrop-blur-xl ${pillSurface}`}>
            <button
              type="button"
              onClick={() => void captureLiveScreen(false)}
              className="p-1.5 rounded-full hover:bg-blue-500/15 cursor-pointer transition"
              title="Обновить снимок экрана"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${capturing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-1.5 rounded-full hover:bg-blue-500/15 cursor-pointer transition"
              title="Открыть локальное фото"
            >
              <ImageIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`p-1.5 rounded-full cursor-pointer transition ${
                settingsOpen ? 'bg-blue-600 text-white' : 'hover:bg-blue-500/15'
              }`}
              title="Настройки CircleX Search (горячая клавиша, тема, QR)"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCloseWithCleanup}
              className="p-1.5 rounded-full hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer transition"
              title="Закрыть и удалить временный снимок (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* CIRCLEX SETTINGS POPOVER (Universal Hotkey Recorder + Auto/Dark/Light Theme + Privacy) */}
      {settingsOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`fixed top-16 right-4 z-50 w-80 rounded-2xl border p-4 backdrop-blur-2xl shadow-2xl space-y-3.5 ${panelBg}`}
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-extrabold flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-blue-500" /> Настройки CircleX Search
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Customizable Global Shortcut Recorder */}
          <div className="space-y-1.5">
            <div className={`text-[11px] font-bold flex items-center gap-1.5 ${mutedTxt}`}>
              <Keyboard className="w-3.5 h-3.5" /> Глобальная горячая клавиша
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRecordingHotkey((v) => !v)}
                className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono font-bold cursor-pointer transition ${
                  recordingHotkey
                    ? 'border-blue-500 bg-blue-500/20 text-blue-400 animate-pulse'
                    : surfaceBg
                }`}
              >
                {recordingHotkey ? 'Нажмите комбинацию…' : cfg.hotkey}
              </button>
              <button
                type="button"
                onClick={() => updateCircleXConfig({ hotkey: 'Ctrl+Shift+C' })}
                className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer ${surfaceBg}`}
                title="Сбросить на Ctrl+Shift+C"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className={`text-[10px] ${mutedTxt}`}>
              По умолчанию <b>Ctrl+Shift+C</b> (+ всегда доступен Ctrl+Shift+Space). Работает поверх всех окон Windows.
            </div>
          </div>

          {/* Real-Time Theme Matching (Auto / Dark / Light) */}
          <div className="space-y-1.5">
            <div className={`text-[11px] font-bold ${mutedTxt}`}>Оформление панели</div>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  ['auto', 'Авто'],
                  ['dark', 'Тёмная'],
                  ['light', 'Светлая'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => updateCircleXConfig({ theme: id })}
                  className={`py-1.5 rounded-xl border font-bold cursor-pointer transition ${
                    cfg.theme === id ? 'bg-blue-600 border-blue-500 text-white' : surfaceBg
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Engine & Smart QR Toggles */}
          <div className="space-y-1.5">
            <div className={`text-[11px] font-bold ${mutedTxt}`}>Поисковик по умолчанию</div>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  ['google_lens', 'Google Lens'],
                  ['yandex', 'Яндекс'],
                  ['luma_ai', 'Luma AI'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => updateCircleXConfig({ default_engine: id })}
                  className={`py-1.5 rounded-xl border font-bold cursor-pointer transition ${
                    cfg.default_engine === id ? 'bg-blue-600 border-blue-500 text-white' : surfaceBg
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => updateCircleXConfig({ auto_qr: !cfg.auto_qr })}
              className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between text-xs font-bold cursor-pointer ${surfaceBg}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-emerald-400" /> Авто-сканер Multi-QR
              </span>
              <span className={cfg.auto_qr ? 'text-emerald-400' : mutedTxt}>{cfg.auto_qr ? 'ВКЛ' : 'ВЫКЛ'}</span>
            </button>
            <button
              type="button"
              onClick={() => updateCircleXConfig({ sound_enabled: !cfg.sound_enabled })}
              className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between text-xs font-bold cursor-pointer ${surfaceBg}`}
            >
              <span>Звуковой отклик запуска</span>
              <span className={cfg.sound_enabled ? 'text-emerald-400' : mutedTxt}>
                {cfg.sound_enabled ? 'ВКЛ' : 'ВЫКЛ'}
              </span>
            </button>
          </div>

          <div className={`p-2.5 rounded-xl border text-[10.5px] flex items-start gap-2 ${surfaceBg}`}>
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              <b>Приватность:</b> временные скриншоты обрабатываются локально и удаляются сразу при новом круге или закрытии.
            </span>
          </div>
        </div>
      )}

      {/* INSTANT SEARCH BAR (Type query or website URL directly without drawing!) — visible when panel is hidden */}
      {panelMode === 'hidden' && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,600px)]"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleInstantSearchSubmit(instantInput);
            }}
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-full border backdrop-blur-2xl ${pillSurface}`}
          >
            <Search className="w-4 h-4 text-blue-500 shrink-0" />
            <input
              type="text"
              value={instantInput}
              onChange={(e) => setInstantInput(e.target.value)}
              placeholder="Введите запрос, ссылку (например github.com) или обведите на экране…"
              className="flex-1 bg-transparent text-xs sm:text-sm font-medium outline-none placeholder:opacity-60 min-w-0"
            />
            {instantInput && (
              <button
                type="button"
                onClick={() => setInstantInput('')}
                className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer transition shrink-0"
            >
              Найти
            </button>
          </form>
        </div>
      )}

      {/* MINIMIZED COMPACT DOCK PILL (Exact CircleX minimize control!) */}
      {panelMode === 'minimized' && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3.5 py-2 rounded-full border backdrop-blur-2xl ${pillSurface}`}
        >
          {croppedDataUrl && (
            <img src={croppedDataUrl} alt="" className="w-7 h-7 rounded-lg object-cover border border-white/20 shrink-0" />
          )}
          <div className="min-w-0 max-w-[220px]">
            <div className="text-xs font-extrabold truncate">{pageTitle || 'CircleX Search'}</div>
            <div className={`text-[10px] truncate ${mutedTxt}`}>{currentUrl || 'Нажмите чтобы развернуть'}</div>
          </div>
          <button
            type="button"
            onClick={() => setPanelMode('docked')}
            className="px-3 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
          >
            <Maximize2 className="w-3 h-3" /> Развернуть
          </button>
          <button
            type="button"
            onClick={() => setPanelMode('fullscreen')}
            className={`p-1.5 rounded-full border cursor-pointer ${surfaceBg}`}
            title="На весь экран"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCloseWithCleanup}
            className="p-1.5 rounded-full hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
            title="Закрыть CircleX Search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* INTEGRATED WEB RESULTS PANEL (Docked Bottom Sheet OR Fullscreen!) */}
      {(panelMode === 'docked' || panelMode === 'fullscreen') && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={
            panelMode === 'fullscreen'
              ? { inset: '0px', height: '100vh' }
              : { left: '16px', right: '16px', bottom: '12px', height: `${panelHeightVh}vh` }
          }
          className={`fixed z-50 border backdrop-blur-2xl shadow-2xl flex flex-col overflow-hidden transition-[height,border-radius] duration-200 ${
            panelMode === 'fullscreen' ? 'rounded-none' : 'rounded-3xl'
          } ${panelBg}`}
        >
          {/* Draggable Resize Grip (in docked mode) */}
          {panelMode === 'docked' && (
            <div
              onPointerDown={() => {
                resizingPanelRef.current = true;
              }}
              className="w-full py-1.5 flex items-center justify-center cursor-ns-resize shrink-0"
              title="Потяните, чтобы изменить высоту панели результатов"
            >
              <div className={`w-11 h-1 rounded-full ${effectiveDark ? 'bg-white/25' : 'bg-zinc-900/20'}`} />
            </div>
          )}

          {/* INTEGRATED BROWSER TOOLBAR (Back, Forward, Refresh, URL/Search Bar, Copy URL, Open in Browser, Fullscreen, Minimize, Close) */}
          <div
            className={`px-3 py-2 border-b flex flex-wrap items-center gap-1.5 shrink-0 ${
              effectiveDark ? 'border-white/10' : 'border-zinc-900/10'
            }`}
          >
            {/* Crop Thumbnail Preview */}
            {croppedDataUrl && (
              <img
                src={croppedDataUrl}
                alt=""
                className="w-7 h-7 rounded-lg object-cover border border-white/20 shrink-0"
                title={`Выделенная область (${imageDims.w}×${imageDims.h})`}
              />
            )}

            {/* Back / Forward / Refresh */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => {
                  if (!canGoBack) return;
                  const nextIdx = historyIdx - 1;
                  setHistoryIdx(nextIdx);
                  setAddressBarInput(browserHistory[nextIdx]);
                  setIframeLoading(true);
                }}
                className="p-1.5 rounded-lg hover:bg-blue-500/15 disabled:opacity-30 cursor-pointer"
                title="Назад"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={() => {
                  if (!canGoForward) return;
                  const nextIdx = historyIdx + 1;
                  setHistoryIdx(nextIdx);
                  setAddressBarInput(browserHistory[nextIdx]);
                  setIframeLoading(true);
                }}
                className="p-1.5 rounded-lg hover:bg-blue-500/15 disabled:opacity-30 cursor-pointer"
                title="Вперёд"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIframeReloadKey((k) => k + 1);
                  setIframeLoading(true);
                }}
                className="p-1.5 rounded-lg hover:bg-blue-500/15 cursor-pointer"
                title="Обновить страницу"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${iframeLoading || lensLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Editable Address / Instant Search Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleInstantSearchSubmit(addressBarInput);
              }}
              className={`flex-1 min-w-[180px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${surfaceBg}`}
            >
              <Globe className="w-3.5 h-3.5 opacity-60 shrink-0" />
              <input
                type="text"
                value={addressBarInput}
                onChange={(e) => setAddressBarInput(e.target.value)}
                placeholder="Введите URL или поисковый запрос…"
                className="flex-1 bg-transparent outline-none font-mono text-[11.5px] min-w-0"
              />
            </form>

            {/* Copy URL & Open in External Browser */}
            <button
              type="button"
              disabled={!currentUrl}
              onClick={() => void copyWithBadge(currentUrl, 'panel_url', 'Ссылка')}
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${surfaceBg}`}
              title="Копировать URL"
            >
              {copiedId === 'panel_url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{copiedId === 'panel_url' ? 'Скопировано' : 'URL'}</span>
            </button>
            <button
              type="button"
              disabled={!currentUrl}
              onClick={() => openExternalBrowser(currentUrl)}
              className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              title="Открыть в системном браузере"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden md:inline">В браузере</span>
            </button>

            {/* Window Controls: Minimize to Compact Dock, Fullscreen Toggle, Close */}
            <div className="flex items-center gap-0.5 pl-1">
              <button
                type="button"
                onClick={() => setPanelMode('minimized')}
                className="p-1.5 rounded-lg hover:bg-blue-500/15 cursor-pointer"
                title="Свернуть в компактную панель (Dock)"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPanelMode((m) => (m === 'fullscreen' ? 'docked' : 'fullscreen'))}
                className="p-1.5 rounded-lg hover:bg-blue-500/15 cursor-pointer"
                title={panelMode === 'fullscreen' ? 'Выйти из полноэкранного режима' : 'Развернуть на весь экран'}
              >
                {panelMode === 'fullscreen' ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleCloseWithCleanup}
                className="p-1.5 rounded-lg hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                title="Закрыть CircleX Search"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* RESULT TABS BAR (Google Lens / Luma Vision AI / OCR & Translate / Multi-QR) */}
          <div
            className={`px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 ${
              effectiveDark ? 'border-white/10 bg-white/[0.02]' : 'border-zinc-900/10 bg-zinc-900/[0.02]'
            }`}
          >
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['lens', 'Google Lens', <Search key="l" className="w-3 h-3" />],
                  ['ai', 'Luma Vision AI', <Sparkles key="a" className="w-3 h-3" />],
                  ['ocr', `Текст и Перевод${ocrText ? ' ●' : ''}`, <Languages key="o" className="w-3 h-3" />],
                  ['qr', `QR-коды (${qrCodes.length})`, <QrCode key="q" className="w-3 h-3" />],
                ] as const
              ).map(([id, label, icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === id
                      ? 'bg-blue-600 text-white'
                      : effectiveDark
                      ? 'hover:bg-white/10 text-zinc-300'
                      : 'hover:bg-zinc-900/10 text-zinc-700'
                  }`}
                >
                  {icon} {label}
                </button>
              ))}
            </div>

            {/* Quick Search Engine Switcher Pills */}
            {lensEngines.length > 0 && activeTab === 'lens' && (
              <div className="flex items-center gap-1 flex-wrap">
                {lensEngines.map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => navigatePanelTo(eng.url, true, eng.name)}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                      currentUrl === eng.url ? 'border-blue-500 bg-blue-500/20 text-blue-400' : surfaceBg
                    }`}
                  >
                    {eng.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* PANEL BODY */}
          <div className="flex-1 min-h-0 relative overflow-hidden">
            {/* TAB 1: INTEGRATED GOOGLE LENS & WEB BROWSER */}
            {activeTab === 'lens' && (
              <div className="w-full h-full relative flex flex-col">
                {lensLoading && !currentUrl ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
                    <div className="text-xs font-bold">Отправка выделенной области в Google Lens…</div>
                  </div>
                ) : currentUrl ? (
                  <>
                    {!lensUploaded && croppedDataUrl && currentUrl.includes('lens.google.com') && (
                      <div
                        className={`px-3 py-1.5 border-b text-[11px] flex items-center justify-between gap-2 shrink-0 ${
                          effectiveDark ? 'bg-blue-500/10 border-white/10' : 'bg-blue-50 border-blue-200'
                        }`}
                      >
                        <span>
                          Совет: если Google запросит проверку браузера, нажмите <b>«В браузере»</b> или переключитесь на вкладку <b>Luma Vision AI</b>.
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('ai')}
                          className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-bold cursor-pointer shrink-0"
                        >
                          Открыть AI-анализ
                        </button>
                      </div>
                    )}
                    <iframe
                      key={`${currentUrl}_${iframeReloadKey}`}
                      src={buildProxySrc(currentUrl)}
                      title="CircleX Integrated Results"
                      onLoad={() => setIframeLoading(false)}
                      sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
                      className="w-full flex-1 border-0 bg-white"
                    />
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center">
                    <ScanSearch className="w-8 h-8 text-blue-500 opacity-75" />
                    <div className="text-sm font-bold">Обведите объект или введите запрос в адресной строке</div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: LUMA VISION AI MULTIMODAL ANALYSIS */}
            {activeTab === 'ai' && (
              <div className="w-full h-full overflow-y-auto p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-500" />
                    <span className="text-xs font-extrabold">Визуальный анализ Luma Vision AI</span>
                  </div>
                  {dominantColors.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      {dominantColors.slice(0, 5).map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => void copyWithBadge(hex, `col_${hex}`, `Цвет ${hex}`)}
                          title={`Копировать цвет ${hex}`}
                          className="w-5 h-5 rounded-full border border-white/30 cursor-pointer shadow-sm"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {aiLoading ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" /> Анализ изображения и текста…
                  </div>
                ) : (
                  <div className={`p-4 rounded-2xl border text-xs leading-relaxed whitespace-pre-wrap ${surfaceBg}`}>
                    {aiReply || 'Обведите область экрана для мгновенного распознавания объекта, текста или товара.'}
                  </div>
                )}

                {aiSources.length > 0 && (
                  <div className="space-y-1.5">
                    <div className={`text-[11px] font-bold ${mutedTxt}`}>Найденные источники</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {aiSources.slice(0, 6).map((src, i) => (
                        <button
                          key={`${src.url}_${i}`}
                          type="button"
                          onClick={() => navigatePanelTo(src.url, true, src.title)}
                          className={`p-2.5 rounded-xl border text-left hover:border-blue-500/60 transition cursor-pointer ${surfaceBg}`}
                        >
                          <div className="text-xs font-bold truncate">{src.title}</div>
                          {src.snippet && <div className={`text-[11px] line-clamp-2 mt-0.5 ${mutedTxt}`}>{src.snippet}</div>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onAskAI && (aiReply || ocrText) && (
                  <button
                    type="button"
                    onClick={() => {
                      onAskAI(`Продолжи разбор выделенной области экрана:\n${ocrText || aiReply.slice(0, 400)}`);
                      handleCloseWithCleanup();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Продолжить в Luma AI
                  </button>
                )}
              </div>
            )}

            {/* TAB 3: INSTANT OCR TEXT EXTRACTION & TRANSLATION */}
            {activeTab === 'ocr' && (
              <div className="w-full h-full overflow-y-auto p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold">Распознанный текст (Windows OCR)</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!ocrText}
                      onClick={() => void copyWithBadge(ocrText, 'ocr_full', 'Распознанный текст')}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${surfaceBg}`}
                    >
                      {copiedId === 'ocr_full' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      Копировать
                    </button>
                    <button
                      type="button"
                      disabled={!ocrText}
                      onClick={() => void handleInstantSearchSubmit(ocrText)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Search className="w-3.5 h-3.5" /> Найти текст
                    </button>
                  </div>
                </div>
                <textarea
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  placeholder="Выделите или подчеркните текст на экране — он мгновенно появится здесь…"
                  rows={5}
                  className={`w-full p-3 rounded-2xl border text-xs font-mono outline-none resize-none ${surfaceBg}`}
                />
                {translationText && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-emerald-400">Автоматический перевод</span>
                      <button
                        type="button"
                        onClick={() => void copyWithBadge(translationText, 'tr_full', 'Перевод')}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${surfaceBg}`}
                      >
                        Копировать перевод
                      </button>
                    </div>
                    <div className={`p-3 rounded-2xl border text-xs leading-relaxed whitespace-pre-wrap ${surfaceBg}`}>
                      {translationText}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: SMART & MULTI-QR SCANNER RESULTS */}
            {activeTab === 'qr' && (
              <div className="w-full h-full overflow-y-auto p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">Обнаруженные QR-коды на экране ({qrCodes.length})</span>
                  <button
                    type="button"
                    onClick={() => imgRef.current && void scanImageForQRCodes(imgRef.current)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${surfaceBg}`}
                  >
                    <RefreshCw className={`w-3 h-3 ${qrScanning ? 'animate-spin' : ''}`} /> Пересканировать
                  </button>
                </div>
                {qrCodes.length === 0 ? (
                  <div className={`p-6 rounded-2xl border text-center text-xs ${surfaceBg} ${mutedTxt}`}>
                    На текущем экране QR-коды не обнаружены. Поддерживается одновременное распознавание нескольких QR-кодов.
                  </div>
                ) : (
                  qrCodes.map((qr, idx) => (
                    <div
                      key={qr.id}
                      className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${surfaceBg}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
                          #{idx + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold break-all">{qr.rawValue}</div>
                          <div className={`text-[10px] ${mutedTxt}`}>{qr.isUrl ? 'Веб-ссылка' : 'Текстовый QR-код'}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {qr.isUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() => navigatePanelTo(normalizeUrl(qr.rawValue), true, qr.rawValue)}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                            >
                              Открыть здесь
                            </button>
                            <button
                              type="button"
                              onClick={() => openExternalBrowser(normalizeUrl(qr.rawValue))}
                              className={`p-1.5 rounded-xl border cursor-pointer ${surfaceBg}`}
                              title="В браузере"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void copyWithBadge(qr.rawValue, `tab_${qr.id}`, 'QR-код')}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${surfaceBg}`}
                        >
                          {copiedId === `tab_${qr.id}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          Копировать
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadImageFile}
        className="hidden"
      />
    </div>
  );
};

export default LumaLensSearchOverlay;
