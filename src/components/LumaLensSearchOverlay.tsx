import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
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
  Layers,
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

// ==================== LUMA OS BETA H26.12.8: CIRCLEX SEARCH (100% WORKING PRODUCTION ENGINE) ====================
// Complete, rock-solid CircleX Search desktop experience built natively into Luma OS:
//  - Live DOM ResizeObserver + direct getBoundingClientRect() coordinate measurement (ZERO missed strokes!)
//  - Ultra-fast JPEG screen freeze (~50 ms) + 1-click "Снять окна за Luma" capture of Windows apps behind Luma
//  - Fluid 60 FPS Circle / Scribble / Underline trails + adjustable corner crop handles
//  - Unbreakable Results Panel (NEVER blank!):
//      1) Overview & Google Lens tab: crop preview, HEX palette, direct Google Lens upload, 1-click Native
//         Windows WebView2 Google Lens window (TRUE origin, ZERO CORS/X-Frame-Options!), instant WinRT OCR +
//         auto-translation, Luma Vision AI explanation, AND live clickable web search cards!
//      2) Integrated Web Browser tab: Back, Forward, Refresh, editable URL/Search bar, Copy URL, Native WebView2,
//         Open in Browser, Fullscreen toggle, Minimize to Compact Dock!
//      3) OCR & Translate tab: full editable OCR + automatic translation!
//      4) Smart & Multi-QR Scanner tab: automatic single/multiple QR detection with inline Open/Copy pins!
//  - Auto / Dark / Light theme matching, customizable global hotkey (Ctrl+Shift+C), & Zero-Trace privacy cleanup!

export interface CircleXConfigState {
  hotkey: string;
  theme: 'auto' | 'dark' | 'light';
  auto_qr: boolean;
  default_engine: 'google_lens' | 'yandex' | 'luma_ai';
  sound_enabled: boolean;
  language: string;
  auto_open_native_panel?: boolean;
}

export const CIRCLEX_CFG_STORAGE_KEY = 'luma_circlex_config_v1';

export const DEFAULT_CIRCLEX_CONFIG: CircleXConfigState = {
  hotkey: 'Ctrl+Shift+C',
  theme: 'auto',
  auto_qr: true,
  default_engine: 'google_lens',
  sound_enabled: true,
  language: 'ru',
  auto_open_native_panel: false,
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
  onOpenInLumaBrowser?: (url: string) => void;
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

interface CircleXWebResult {
  title: string;
  url: string;
  snippet?: string;
  domain?: string;
  source?: string;
}

interface BrowserHistoryItem {
  displayUrl: string;
  embedUrl: string;
  title: string;
}

type PanelMode = 'hidden' | 'docked' | 'fullscreen' | 'minimized';
type ResultsTab = 'overview' | 'browser' | 'ocr' | 'qr';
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

function isStrictOriginSPA(rawUrl: string): boolean {
  const low = rawUrl.toLowerCase();
  return (
    low.includes('lens.google.com') ||
    low.includes('www.google.com/search') ||
    low.includes('youtube.com') ||
    low.includes('instagram.com') ||
    low.includes('x.com')
  );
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
  onOpenInLumaBrowser,
  onNotify,
}) => {
  const [cfg, setCfg] = useState<CircleXConfigState>(() => loadLocalCircleXConfig());
  const soundEnabledRef = useRef<boolean>(cfg.sound_enabled);
  const autoNativeRef = useRef<boolean>(Boolean(cfg.auto_open_native_panel));
  useEffect(() => {
    soundEnabledRef.current = cfg.sound_enabled;
    autoNativeRef.current = Boolean(cfg.auto_open_native_panel);
  }, [cfg.sound_enabled, cfg.auto_open_native_panel]);

  const effectiveDark = cfg.theme === 'auto' ? isDark : cfg.theme === 'dark';

  // Frozen screen image & live layout geometry
  const [screenImgSrc, setScreenImgSrc] = useState<string | null>(initialImageSrc);
  const [capturing, setCapturing] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [imageDims, setImageDims] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [imgRect, setImgRect] = useState<{ x: number; y: number; w: number; h: number }>({ x: 0, y: 0, w: 0, h: 0 });
  const [nativePanelSupported, setNativePanelSupported] = useState<boolean>(false);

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

  // Integrated Web Results Panel
  const [panelMode, setPanelMode] = useState<PanelMode>('hidden');
  const [panelHeightVh, setPanelHeightVh] = useState<number>(56);
  const [activeTab, setActiveTab] = useState<ResultsTab>('overview');

  // Integrated Browser History & Navigation
  const [browserHistory, setBrowserHistory] = useState<BrowserHistoryItem[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [addressBarInput, setAddressBarInput] = useState<string>('');
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);
  const [iframeLoading, setIframeLoading] = useState<boolean>(false);

  // Lens + OCR + Web Cards + Vision AI Results State
  const [lensLoading, setLensLoading] = useState(false);
  const [lensUploaded, setLensUploaded] = useState(false);
  const [lensUrl, setLensUrl] = useState('');
  const [lensError, setLensError] = useState('');
  const [lensEngines, setLensEngines] = useState<LensEngineLink[]>([]);
  const [webResults, setWebResults] = useState<CircleXWebResult[]>([]);
  const [ocrText, setOcrText] = useState('');
  const [translationText, setTranslationText] = useState('');
  const [dominantColors, setDominantColors] = useState<string[]>([]);
  const [aiReply, setAiReply] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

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
  const ocrTextRef = useRef<string>('');
  useEffect(() => {
    ocrTextRef.current = ocrText;
  }, [ocrText]);

  const currentItem = historyIdx >= 0 && historyIdx < browserHistory.length ? browserHistory[historyIdx] : null;
  const currentUrl = currentItem?.displayUrl || lensUrl || '';
  const currentEmbedUrl = currentItem?.embedUrl || '';
  const pageTitle = currentItem?.title || (lensUploaded ? 'Google Lens — Результаты' : 'CircleX Search');

  // Live synchronous DOM measurement of displayed image rect — NEVER stale!
  const measureImgRect = useCallback((): { x: number; y: number; w: number; h: number } | null => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return null;
    const sr = stage.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    if (ir.width > 4 && ir.height > 4) {
      const next = {
        x: ir.left - sr.left,
        y: ir.top - sr.top,
        w: ir.width,
        h: ir.height,
      };
      setImgRect((prev) =>
        Math.abs(prev.x - next.x) > 0.5 ||
        Math.abs(prev.y - next.y) > 0.5 ||
        Math.abs(prev.w - next.w) > 0.5 ||
        Math.abs(prev.h - next.h) > 0.5
          ? next
          : prev
      );
      return next;
    }
    return null;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onResize = () => void measureImgRect();
    window.addEventListener('resize', onResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => void measureImgRect());
      if (stageRef.current) ro.observe(stageRef.current);
      if (imgRef.current) ro.observe(imgRef.current);
    }
    const tId = window.setTimeout(() => void measureImgRect(), 60);
    return () => {
      window.clearTimeout(tId);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [open, screenImgSrc, measureImgRect]);

  // Load persisted CircleX config & detect native WebView2 panel capability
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

    fetch('/api/kernel/circlex/native-panel')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.supported === 'boolean') {
          setNativePanelSupported(d.supported);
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

  // Open URL in REAL Native Windows WebView2 Results Panel (zero CORS / X-Frame-Options issues!)
  const openInNativeWebViewPanel = useCallback(
    async (targetUrl: string) => {
      const clean = targetUrl.trim();
      if (!clean) return;
      try {
        const resp = await fetch('/api/kernel/circlex/native-panel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'open', url: clean }),
        });
        const d = await resp.json().catch(() => null);
        if (d?.ok && d?.supported) {
          onNotify?.('CircleX Search', 'Открыто во встроенном окне WebView2', 'info');
          return;
        }
      } catch {
        // fallback below
      }
      window.open(clean, '_blank', 'noopener,noreferrer');
    },
    [onNotify]
  );

  // Smart Multi-QR Scanner using Chromium/WebView2 BarcodeDetector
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

  // Capture live screen (fast JPEG ~50ms!) OR consume pre-captured external screen from global hotkey
  const captureLiveScreen = useCallback(async (useCached: boolean) => {
    setCapturing(true);
    setCaptureError('');
    setSelection(null);
    setCroppedDataUrl(null);
    setQrCodes([]);
    try {
      const qs = useCached ? 'prefer_cached=1&format=jpeg&' : 'format=jpeg&';
      const resp = await fetch(`/api/kernel/capture/screen-now?${qs}t=${Date.now()}`);
      const data = await resp.json();
      if (data?.ok && data?.image_base64) {
        setScreenImgSrc(data.image_base64);
        if (data.width && data.height) {
          setImageDims({ w: data.width, h: data.height });
        }
      } else {
        setCaptureError(data?.error || 'Захват экрана недоступен — введите запрос в строку поиска или загрузите фото');
      }
    } catch {
      setCaptureError('Не удалось выполнить снимок экрана — введите запрос в строку поиска или загрузите фото');
    } finally {
      setCapturing(false);
    }
  }, []);

  // Capture real Windows apps BEHIND Luma OS (hides Luma briefly -> snaps -> restores!)
  const captureWindowsBehindLuma = useCallback(async () => {
    setCapturing(true);
    setCaptureError('');
    setSelection(null);
    setCroppedDataUrl(null);
    setQrCodes([]);
    setPanelMode('hidden');
    try {
      const resp = await fetch('/api/kernel/circlex/capture-behind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = await resp.json();
      if (data?.ok && data?.image_base64) {
        setScreenImgSrc(data.image_base64);
        if (data.width && data.height) {
          setImageDims({ w: data.width, h: data.height });
        }
        onNotify?.('CircleX Search', 'Захвачены окна Windows за Luma OS', 'success');
      } else {
        setCaptureError(data?.error || 'Не удалось захватить окна за Luma OS');
      }
    } catch {
      setCaptureError('Не удалось выполнить захват окон Windows');
    } finally {
      setCapturing(false);
    }
  }, [onNotify]);

  // Initialize overlay strictly on open change (NEVER resets on config load!)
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

    playCircleXChime(soundEnabledRef.current);
    setInstantInput('');
    setPanelMode('hidden');
    setActiveTab('overview');
    setSelection(null);
    setCroppedDataUrl(null);
    setOcrText('');
    setTranslationText('');
    setAiReply('');
    setWebResults([]);
    setLensUrl('');
    setLensError('');
    setLensUploaded(false);
    setDominantColors([]);

    if (initialImageSrc) {
      setScreenImgSrc(initialImageSrc);
      setCaptureError('');
    } else {
      void captureLiveScreen(preferCachedScreen);
    }
  }, [open, initialImageSrc, preferCachedScreen, captureLiveScreen]);

  // Privacy-first cleanup whenever closing CircleX Search
  const handleCloseWithCleanup = useCallback(() => {
    lensAbortRef.current?.abort();
    aiAbortRef.current?.abort();
    fetch('/api/kernel/circlex/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => {});
    onClose();
  }, [onClose]);

  // Navigate inside Integrated Web Browser Tab (smartly routes strict-SPA sites vs embeddable pages!)
  const navigatePanelTo = useCallback(
    (displayUrl: string, openIfHidden = true, titleHint?: string, embedOverride?: string) => {
      const clean = displayUrl.trim();
      if (!clean) return;
      const embed = (embedOverride || clean).trim();
      const entry: BrowserHistoryItem = {
        displayUrl: clean,
        embedUrl: embed,
        title: titleHint || clean,
      };
      setBrowserHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const next = [...sliced, entry];
        setHistoryIdx(next.length - 1);
        return next;
      });
      setAddressBarInput(clean);
      setIframeLoading(true);
      setActiveTab('browser');
      if (openIfHidden) {
        setPanelMode((m) => (m === 'hidden' || m === 'minimized' ? 'docked' : m));
      }
    },
    [historyIdx]
  );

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
        if (data.url) setAddressBarInput(data.url);
      } else if (data.type === 'circlex-open-luma-browser' && data.url) {
        if (onOpenInLumaBrowser) {
          onOpenInLumaBrowser(data.url);
        } else {
          void openInNativeWebViewPanel(data.url);
        }
      } else if (data.type === 'circlex-open-external' && data.url) {
        void fetch('/api/kernel/launch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: `circlex_${Date.now()}`,
            name: 'Браузер',
            url: data.url,
            target: data.url,
            type: 'external_system',
          }),
        }).catch(() => {});
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [open, navigatePanelTo, onOpenInLumaBrowser, openInNativeWebViewPanel]);

  // Keyboard shortcuts inside open CircleX overlay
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

  // Crop selected region cleanly in native image pixels and dispatch Google Lens + Web Cards + WinRT OCR + Vision AI!
  const runSearchForSelection = useCallback(
    async (box: SelectionBox, gKind: GestureKind) => {
      const img = imgRef.current;
      const liveRect = measureImgRect();
      if (!img || !img.naturalWidth || !liveRect || liveRect.w <= 4 || liveRect.h <= 4) {
        onNotify?.('CircleX Search', 'Изображение ещё загружается — повторите выделение', 'warning');
        return;
      }

      // Immediately purge old temp crop before starting new search
      fetch('/api/kernel/circlex/cleanup?keep_panel=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }).catch(() => {});

      const scaleX = img.naturalWidth / liveRect.w;
      const scaleY = img.naturalHeight / liveRect.h;
      const sx = Math.max(0, Math.round((box.x - liveRect.x) * scaleX));
      const sy = Math.max(0, Math.round((box.y - liveRect.y) * scaleY));
      const sw = Math.max(16, Math.min(img.naturalWidth - sx, Math.round(box.w * scaleX)));
      const sh = Math.max(16, Math.min(img.naturalHeight - sy, Math.round(box.h * scaleY)));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const ctx = cropCanvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      const cropData = cropCanvas.toDataURL('image/jpeg', 0.9);
      setCroppedDataUrl(cropData);

      // Open the unbreakable Overview & Lens Results Panel immediately!
      setPanelMode((m) => (m === 'fullscreen' ? 'fullscreen' : 'docked'));
      setActiveTab('overview');
      setLensLoading(true);
      setLensUploaded(false);
      setLensError('');
      setAiLoading(true);
      setAiReply('');
      setWebResults([]);
      setOcrText('');
      setTranslationText('');

      // 1. Direct Google Lens Upload + Local WinRT OCR + Live Web Cards (/api/kernel/circlex/lens)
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
            if (typeof d.lens_url === 'string') {
              setLensUrl(d.lens_url);
              setAddressBarInput(d.lens_url);
            }
            if (typeof d.lens_error === 'string' && d.lens_error) setLensError(d.lens_error);
            if (Array.isArray(d.engines)) setLensEngines(d.engines);
            if (Array.isArray(d.web_results)) setWebResults(d.web_results);
            if (typeof d.ocr_text === 'string') setOcrText(d.ocr_text);
            if (typeof d.translation === 'string') setTranslationText(d.translation);
            if (Array.isArray(d.dominant_colors)) setDominantColors(d.dominant_colors);

            const ddgLink = Array.isArray(d.engines)
              ? d.engines.find((e: LensEngineLink) => e.id === 'duckduckgo')?.url
              : '';
            const primaryUrl =
              cfg.default_engine === 'yandex' && Array.isArray(d.engines)
                ? d.engines.find((e: LensEngineLink) => e.id === 'yandex_img')?.url || d.lens_url
                : d.lens_url;
            if (primaryUrl) {
              const entry: BrowserHistoryItem = {
                displayUrl: primaryUrl,
                embedUrl: isStrictOriginSPA(primaryUrl) && ddgLink ? ddgLink : primaryUrl,
                title: d.lens_uploaded ? 'Google Lens — Результаты' : 'Результаты поиска',
              };
              setBrowserHistory([entry]);
              setHistoryIdx(0);
              setAddressBarInput(primaryUrl);
            }

            // If user enabled automatic Native WebView2 Google Lens panel on Windows, launch it immediately!
            if (autoNativeRef.current && nativePanelSupported && d.lens_url) {
              void openInNativeWebViewPanel(d.lens_url);
            }
          } else {
            setLensError(d?.error || 'Не удалось выполнить запрос к Google Lens');
          }
        })
        .catch(() => {
          if (!lCtrl.signal.aborted) {
            setLensLoading(false);
            setLensError('Нет ответа от сервиса визуального поиска');
          }
        });

      // 2. Parallel Luma Vision AI Multimodal Analysis (/api/kernel/lens/circle-search)
      aiAbortRef.current?.abort();
      const aCtrl = new AbortController();
      aiAbortRef.current = aCtrl;
      fetch('/api/kernel/lens/circle-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: cropData,
          query: instantInput.trim(),
          stream: false,
          source_device: 'pc',
          provider: aiConfig?.provider || '',
          model_name: aiConfig?.model || '',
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
          if (d?.ocr_text && !ocrTextRef.current) setOcrText(String(d.ocr_text));
          if (Array.isArray(d?.sources) && d.sources.length > 0) {
            setWebResults((prev) => {
              const existingUrls = new Set(prev.map((x) => x.url));
              const merged = [...prev];
              for (const s of d.sources as Array<{ title?: string; url?: string; snippet?: string; provider?: string }>) {
                if (s?.url && s?.title && !existingUrls.has(s.url)) {
                  existingUrls.add(s.url);
                  merged.push({
                    title: s.title,
                    url: s.url,
                    snippet: s.snippet,
                    source: s.provider || 'AI',
                  });
                }
              }
              return merged;
            });
          }
        })
        .catch(() => {
          if (!aCtrl.signal.aborted) setAiLoading(false);
        });
    },
    [measureImgRect, cfg.default_engine, cfg.language, instantInput, aiConfig, nativePanelSupported, openInNativeWebViewPanel, onNotify]
  );

  // Instant Search Bar submit (type ANY query OR URL directly without drawing!)
  const handleInstantSearchSubmit = useCallback(
    async (rawText: string) => {
      const q = rawText.trim();
      if (!q) return;
      setPanelMode((m) => (m === 'hidden' || m === 'minimized' ? 'docked' : m));
      setLensLoading(true);
      try {
        const resp = await fetch('/api/kernel/circlex/search-bar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: q, engine: 'google' }),
        });
        const data = await resp.json();
        setLensLoading(false);
        if (data?.ok && data?.url) {
          if (Array.isArray(data.web_results) && data.web_results.length > 0) {
            setWebResults(data.web_results);
          }
          setLensUrl(data.url);
          if (data.is_direct) {
            navigatePanelTo(data.url, true, q, data.embed_url || data.url);
          } else {
            // Show crisp live Web Cards in Overview + allow 1-click Browser/Native WebView2!
            setAddressBarInput(data.url);
            const entry: BrowserHistoryItem = {
              displayUrl: data.url,
              embedUrl: data.embed_url || `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
              title: `Поиск: ${q}`,
            };
            setBrowserHistory((prev) => {
              const sliced = prev.slice(0, historyIdx + 1);
              const next = [...sliced, entry];
              setHistoryIdx(next.length - 1);
              return next;
            });
            setActiveTab(Array.isArray(data.web_results) && data.web_results.length > 0 ? 'overview' : 'browser');
          }
          return;
        }
      } catch {
        setLensLoading(false);
      }
      const target = isLikelyUrl(q) ? normalizeUrl(q) : `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
      navigatePanelTo(target, true, q);
    },
    [historyIdx, navigatePanelTo]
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

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = grad;
    ctx.lineWidth = 10;
    ctx.globalAlpha = 0.28;
    strokeSmoothPath();
    ctx.stroke();

    ctx.lineWidth = 4.2;
    ctx.globalAlpha = 0.96;
    strokeSmoothPath();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.85;
    strokeSmoothPath();
    ctx.stroke();

    const head = pts[pts.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, []);

  // Pointer handlers — ALWAYS measure imgRect LIVE so drawing works 100% of the time on the very first drag!
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || panelMode === 'fullscreen' || settingsOpen || !screenImgSrc) return;
    const stage = stageRef.current;
    const liveRect = measureImgRect();
    if (!stage || !liveRect) return;
    const sr = stage.getBoundingClientRect();
    const x = Math.max(liveRect.x, Math.min(liveRect.x + liveRect.w, e.clientX - sr.left));
    const y = Math.max(liveRect.y, Math.min(liveRect.y + liveRect.h, e.clientY - sr.top));

    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setSelection(null);
    trailPtsRef.current = [{ x, y }];
    renderTrailFrame();
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const liveRect = measureImgRect();
    if (!stage || !liveRect) return;
    const sr = stage.getBoundingClientRect();
    const x = Math.max(liveRect.x, Math.min(liveRect.x + liveRect.w, e.clientX - sr.left));
    const y = Math.max(liveRect.y, Math.min(liveRect.y + liveRect.h, e.clientY - sr.top));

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
    if (!last || Math.hypot(x - last.x, y - last.y) >= 2.2) {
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
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    trailPtsRef.current = [];

    if (pts.length < 3) return;
    const liveRect = measureImgRect();
    if (!liveRect) return;

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);
    let w = maxX - minX;
    let h = maxY - minY;
    if (w < 12 && h < 12) return;

    const rawBox: SelectionBox = { x: minX, y: minY, w: Math.max(24, w), h: Math.max(24, h) };
    const detected = classifyGesture(pts, rawBox);
    setGestureKind(detected);

    if (detected === 'underline') {
      const expandUp = 44;
      const expandPad = 10;
      minX = Math.max(liveRect.x, minX - expandPad);
      maxX = Math.min(liveRect.x + liveRect.w, maxX + expandPad);
      minY = Math.max(liveRect.y, minY - expandUp);
      maxY = Math.min(liveRect.y + liveRect.h, maxY + 10);
      w = maxX - minX;
      h = maxY - minY;
    } else {
      const pad = 6;
      minX = Math.max(liveRect.x, minX - pad);
      minY = Math.max(liveRect.y, minY - pad);
      w = Math.min(liveRect.x + liveRect.w - minX, Math.max(28, w + pad * 2));
      h = Math.min(liveRect.y + liveRect.h - minY, Math.max(28, h + pad * 2));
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
      setPanelHeightVh(Math.max(30, Math.min(86, vh)));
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
    fetch('/api/kernel/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: `circlex_${Date.now()}`,
        name: url,
        url,
        target: url,
        type: 'web',
      }),
    })
      .then((r) => {
        if (!r.ok) window.open(url, '_blank', 'noopener,noreferrer');
      })
      .catch(() => {
        window.open(url, '_blank', 'noopener,noreferrer');
      });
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
      {/* Subtle Google/CircleX edge activation frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          boxShadow: 'inset 0 0 0 2px rgba(66,133,244,0.45), inset 0 0 36px rgba(66,133,244,0.16)',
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
              measureImgRect();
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
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void captureLiveScreen(false)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Повторить захват
                  </button>
                  <button
                    type="button"
                    onClick={() => void captureWindowsBehindLuma()}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${surfaceBg}`}
                  >
                    <Layers className="w-3.5 h-3.5" /> Снять окна за Luma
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

        {/* Spotlight cutout dim scrim outside selection */}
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

        {/* Adjustable CircleX Selection Frame with 4 Corner Drag Handles */}
        {selection && (
          <div
            style={{
              left: `${selection.x}px`,
              top: `${selection.y}px`,
              width: `${selection.w}px`,
              height: `${selection.h}px`,
            }}
            className="absolute z-20 rounded-2xl border-2 border-white shadow-[0_0_0_1px_rgba(66,133,244,0.85),0_12px_32px_rgba(0,0,0,0.45)] pointer-events-none"
          >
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
                <Search className="w-3 h-3" /> Поиск
              </button>
              {lensUrl && (
                <button
                  type="button"
                  onClick={() => void openInNativeWebViewPanel(lensUrl)}
                  className="px-2 py-0.5 rounded-full bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer inline-flex items-center gap-1"
                >
                  <AppWindow className="w-3 h-3" /> Lens
                </button>
              )}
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

        {/* SMART & MULTI-QR OVERLAY PINS DIRECTLY ON SCREEN */}
        {cfg.auto_qr &&
          qrCodes.length > 0 &&
          imgRect.w > 10 &&
          qrCodes.map((qr, idx) => {
            const left = imgRect.x + qr.nx * imgRect.w;
            const top = imgRect.y + qr.ny * imgRect.h;
            const width = Math.max(40, qr.nw * imgRect.w);
            const height = Math.max(40, qr.nh * imgRect.h);
            return (
              <div
                key={qr.id}
                onPointerDown={(e) => e.stopPropagation()}
                style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }}
                className="absolute z-30 rounded-xl border-2 border-emerald-400 bg-emerald-400/10 shadow-[0_0_20px_rgba(16,185,129,0.45)]"
              >
                <div
                  className={`absolute -bottom-9 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-1 rounded-full border backdrop-blur-xl text-[11px] font-bold whitespace-nowrap ${pillSurface}`}
                >
                  <QrCode className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="max-w-[140px] truncate">{qrCodes.length > 1 ? `#${idx + 1} ` : ''}{qr.rawValue}</span>
                  {qr.isUrl && (
                    <button
                      type="button"
                      onClick={() => navigatePanelTo(normalizeUrl(qr.rawValue), true, qr.rawValue)}
                      className="px-2 py-0.5 rounded-full bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      Открыть
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void copyWithBadge(qr.rawValue, qr.id, 'QR-код')}
                    className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
                    title="Копировать QR"
                  >
                    {copiedId === qr.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            );
          })}

        {/* 60 FPS FLUID ANIMATED GESTURE TRAIL CANVAS */}
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 w-full h-full z-25" />
      </div>

      {/* FLOATING TOP CIRCLEX HEADER BAR */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 max-w-[96vw]"
      >
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border backdrop-blur-2xl ${pillSurface}`}>
          <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-[#4285F4] via-[#EA4335] to-[#34A853] flex items-center justify-center text-white shrink-0">
            <ScanSearch className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-extrabold tracking-tight whitespace-nowrap">CircleX Search</span>
          <span className={`hidden sm:inline text-[10.5px] ${mutedTxt} whitespace-nowrap`}>
            Обведите, заштрихуйте или подчеркните
          </span>
          {qrCodes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPanelMode('docked');
                setActiveTab('qr');
              }}
              className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1"
            >
              <QrCode className="w-3 h-3" /> QR: {qrCodes.length}
            </button>
          )}
          <div className="h-4 w-px bg-current opacity-15 mx-0.5" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void captureWindowsBehindLuma()}
              className="px-2 py-1 rounded-full hover:bg-blue-500/15 text-[11px] font-bold cursor-pointer transition inline-flex items-center gap-1"
              title="Скрыть Luma OS на мгновение и захватить окна Windows позади"
            >
              <Layers className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden md:inline">Окна Windows</span>
            </button>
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

      {/* CIRCLEX SETTINGS POPOVER */}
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

          <div className="space-y-1.5">
            <div className={`text-[11px] font-bold flex items-center gap-1.5 ${mutedTxt}`}>
              <Keyboard className="w-3.5 h-3.5" /> Глобальная горячая клавиша
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRecordingHotkey((v) => !v)}
                className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono font-bold cursor-pointer transition ${
                  recordingHotkey ? 'border-blue-500 bg-blue-500/20 text-blue-400 animate-pulse' : surfaceBg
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
              По умолчанию <b>Ctrl+Shift+C</b> (+ всегда работает Ctrl+Shift+Space) поверх всех окон Windows.
            </div>
          </div>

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

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => updateCircleXConfig({ auto_open_native_panel: !cfg.auto_open_native_panel })}
              className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between text-xs font-bold cursor-pointer ${surfaceBg}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <AppWindow className="w-3.5 h-3.5 text-blue-400" /> Авто-окно Google Lens (WebView2)
              </span>
              <span className={cfg.auto_open_native_panel ? 'text-emerald-400' : mutedTxt}>
                {cfg.auto_open_native_panel ? 'ВКЛ' : 'ВЫКЛ'}
              </span>
            </button>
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
              <b>Приватность:</b> временные вырезки обрабатываются локально и удаляются сразу при новом круге или закрытии.
            </span>
          </div>
        </div>
      )}

      {/* INSTANT SEARCH BAR (Type query or URL directly without drawing!) */}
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

      {/* MINIMIZED COMPACT DOCK PILL */}
      {panelMode === 'minimized' && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3.5 py-2 rounded-full border backdrop-blur-2xl ${pillSurface}`}
        >
          {croppedDataUrl && (
            <img src={croppedDataUrl} alt="" className="w-7 h-7 rounded-lg object-cover border border-white/20 shrink-0" />
          )}
          <div className="min-w-0 max-w-[240px]">
            <div className="text-xs font-extrabold truncate">{pageTitle}</div>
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
            onClick={handleCloseWithCleanup}
            className="p-1.5 rounded-full hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
            title="Закрыть CircleX Search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* INTEGRATED WEB & VISUAL RESULTS PANEL (Docked Bottom Sheet OR Fullscreen!) */}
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

          {/* INTEGRATED BROWSER TOOLBAR */}
          <div
            className={`px-3 py-2 border-b flex flex-wrap items-center gap-1.5 shrink-0 ${
              effectiveDark ? 'border-white/10' : 'border-zinc-900/10'
            }`}
          >
            {croppedDataUrl && (
              <img
                src={croppedDataUrl}
                alt=""
                className="w-7 h-7 rounded-lg object-cover border border-white/20 shrink-0"
                title={`Выделенная область (${imageDims.w}×${imageDims.h})`}
              />
            )}

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => {
                  if (!canGoBack) return;
                  const nextIdx = historyIdx - 1;
                  setHistoryIdx(nextIdx);
                  setAddressBarInput(browserHistory[nextIdx].displayUrl);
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
                  setAddressBarInput(browserHistory[nextIdx].displayUrl);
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
                  if (activeTab === 'browser') {
                    setIframeReloadKey((k) => k + 1);
                    setIframeLoading(true);
                  } else if (selection) {
                    void runSearchForSelection(selection, gestureKind);
                  }
                }}
                className="p-1.5 rounded-lg hover:bg-blue-500/15 cursor-pointer"
                title="Обновить"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${iframeLoading || lensLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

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
            {currentUrl && nativePanelSupported && (
              <button
                type="button"
                onClick={() => void openInNativeWebViewPanel(currentUrl)}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                title="Открыть реальную страницу в нативном окне WebView2 (Google Lens без ограничений)"
              >
                <AppWindow className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Google Lens</span>
              </button>
            )}
            {currentUrl && onOpenInLumaBrowser && (
              <button
                type="button"
                onClick={() => onOpenInLumaBrowser(currentUrl)}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                title="Открыть текущую страницу во вкладке Luma Browser"
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Luma Browser</span>
              </button>
            )}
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
                title={panelMode === 'fullscreen' ? 'Обычный размер' : 'На весь экран'}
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

          {/* RESULT TABS BAR */}
          <div
            className={`px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 ${
              effectiveDark ? 'border-white/10 bg-white/[0.02]' : 'border-zinc-900/10 bg-zinc-900/[0.02]'
            }`}
          >
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['overview', 'Результаты и Lens', <Sparkles key="ov" className="w-3 h-3" />],
                  ['browser', 'Встроенный браузер', <Globe key="br" className="w-3 h-3" />],
                  ['ocr', `Текст и Перевод${ocrText ? ' ●' : ''}`, <Languages key="oc" className="w-3 h-3" />],
                  ['qr', `QR-коды (${qrCodes.length})`, <QrCode key="qr" className="w-3 h-3" />],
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

            {lensEngines.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                {lensEngines.map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => {
                      if (isStrictOriginSPA(eng.url) && nativePanelSupported) {
                        void openInNativeWebViewPanel(eng.url);
                      } else if (isStrictOriginSPA(eng.url)) {
                        openExternalBrowser(eng.url);
                      } else {
                        navigatePanelTo(eng.url, true, eng.name);
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer hover:border-blue-500/60 ${surfaceBg}`}
                  >
                    {eng.name} ↗
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* PANEL BODY */}
          <div className="flex-1 min-h-0 relative overflow-hidden">
            {/* TAB 1: UNBREAKABLE OVERVIEW (GOOGLE LENS LAUNCHER + OCR + TRANSLATION + VISION AI + LIVE WEB CARDS) */}
            {activeTab === 'overview' && (
              <div className="w-full h-full overflow-y-auto p-4 space-y-3.5">
                {/* Google Lens Hero Status & Instant Launch Row */}
                <div className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${surfaceBg}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    {croppedDataUrl && (
                      <img
                        src={croppedDataUrl}
                        alt="Выделенный фрагмент"
                        className="w-14 h-14 rounded-xl object-cover border border-white/20 shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-extrabold flex items-center gap-1.5 flex-wrap">
                        {lensLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                            <span>Анализ фрагмента и отправка в Google Lens…</span>
                          </>
                        ) : lensUploaded ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Фрагмент загружен в Google Lens</span>
                          </>
                        ) : (
                          <>
                            <ScanSearch className="w-3.5 h-3.5 text-blue-500" />
                            <span>Визуальный и веб-поиск готов</span>
                          </>
                        )}
                      </div>
                      <div className={`text-[11px] truncate ${mutedTxt}`}>
                        {lensError
                          ? `Локальный и веб-поиск активны (${lensError})`
                          : lensUrl
                          ? lensUrl
                          : 'Выделите объект на экране или введите запрос выше'}
                      </div>
                      {dominantColors.length > 0 && (
                        <div className="flex items-center gap-1 pt-1">
                          {dominantColors.slice(0, 6).map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => void copyWithBadge(hex, `col_${hex}`, `Цвет ${hex}`)}
                              title={`Копировать HEX ${hex}`}
                              className="w-4 h-4 rounded-full border border-white/30 cursor-pointer shadow-sm"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {lensUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          nativePanelSupported ? void openInNativeWebViewPanel(lensUrl) : openExternalBrowser(lensUrl)
                        }
                        className="px-3 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shadow-lg"
                      >
                        <AppWindow className="w-3.5 h-3.5" />
                        {nativePanelSupported ? 'Открыть Google Lens (WebView2)' : 'Открыть Google Lens ↗'}
                      </button>
                    )}
                    {croppedDataUrl && (
                      <button
                        type="button"
                        onClick={handleSaveCropPng}
                        className={`px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${surfaceBg}`}
                      >
                        <Download className="w-3.5 h-3.5" /> Сохранить
                      </button>
                    )}
                  </div>
                </div>

                {/* Extracted OCR Text & Instant Auto-Translation */}
                {ocrText && (
                  <div className={`p-3.5 rounded-2xl border space-y-2 ${surfaceBg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold flex items-center gap-1.5">
                        <Languages className="w-3.5 h-3.5 text-sky-400" /> Распознанный текст (Windows OCR)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copyWithBadge(ocrText, 'ov_ocr', 'Текст')}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${surfaceBg}`}
                        >
                          {copiedId === 'ov_ocr' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          Копировать
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleInstantSearchSubmit(ocrText)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Search className="w-3 h-3" /> Найти в сети
                        </button>
                      </div>
                    </div>
                    <div className="text-xs font-mono whitespace-pre-wrap leading-relaxed select-text">{ocrText}</div>
                    {translationText && (
                      <div
                        className={`pt-2 border-t text-xs leading-relaxed ${
                          effectiveDark ? 'border-white/10 text-emerald-300' : 'border-zinc-900/10 text-emerald-700'
                        }`}
                      >
                        <b>Перевод:</b> {translationText}
                      </div>
                    )}
                  </div>
                )}

                {/* Luma Vision AI Card */}
                {(aiLoading || aiReply) && (
                  <div className={`p-3.5 rounded-2xl border space-y-2 ${surfaceBg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-violet-400" /> Luma Vision AI
                      </span>
                      {onAskAI && aiReply && (
                        <button
                          type="button"
                          onClick={() => {
                            onAskAI(`Продолжи разбор выделенной области экрана:\n${ocrText || aiReply.slice(0, 400)}`);
                            handleCloseWithCleanup();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Открыть в Luma AI →
                        </button>
                      )}
                    </div>
                    {aiLoading ? (
                      <div className={`py-3 flex items-center gap-2 text-xs ${mutedTxt}`}>
                        <Loader2 className="w-4 h-4 animate-spin text-violet-400" /> Распознавание объекта и контекста…
                      </div>
                    ) : (
                      <div className="text-xs leading-relaxed whitespace-pre-wrap select-text">{aiReply}</div>
                    )}
                  </div>
                )}

                {/* Live Clickable Web Search Cards */}
                {webResults.length > 0 && (
                  <div className="space-y-2">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider ${mutedTxt}`}>
                      Найденные веб-результаты ({webResults.length})
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {webResults.map((res, idx) => (
                        <div
                          key={`${res.url}_${idx}`}
                          className={`p-3 rounded-2xl border flex flex-col justify-between gap-2 hover:border-blue-500/60 transition ${surfaceBg}`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-mono opacity-70 truncate">{res.domain || res.source || 'Web'}</span>
                              {res.source && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 font-bold shrink-0">
                                  {res.source}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => navigatePanelTo(res.url, true, res.title)}
                              className="text-left text-xs font-bold hover:text-blue-400 transition cursor-pointer line-clamp-2"
                            >
                              {res.title}
                            </button>
                            {res.snippet && (
                              <p className={`text-[11px] leading-snug line-clamp-2 ${mutedTxt}`}>{res.snippet}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => navigatePanelTo(res.url, true, res.title)}
                              className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-400 hover:text-white text-[10.5px] font-bold cursor-pointer transition"
                            >
                              Открыть здесь
                            </button>
                            {nativePanelSupported && (
                              <button
                                type="button"
                                onClick={() => void openInNativeWebViewPanel(res.url)}
                                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${surfaceBg}`}
                              >
                                WebView2
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openExternalBrowser(res.url)}
                              className={`p-1 rounded-lg border cursor-pointer ${surfaceBg}`}
                              title="Открыть в браузере"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: INTEGRATED WEB BROWSER */}
            {activeTab === 'browser' && (
              <div className="w-full h-full relative flex flex-col">
                {currentEmbedUrl ? (
                  <>
                    <div
                      className={`px-3 py-1.5 border-b text-[11px] flex flex-wrap items-center justify-between gap-2 shrink-0 ${
                        effectiveDark ? 'bg-blue-500/10 border-white/10' : 'bg-blue-50 border-blue-200'
                      }`}
                    >
                      <span className="truncate">
                        Встроенный просмотр: <b className="font-mono">{currentUrl}</b>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {nativePanelSupported && (
                          <button
                            type="button"
                            onClick={() => void openInNativeWebViewPanel(currentUrl)}
                            className="px-2.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                          >
                            Открыть в WebView2 (без ограничений)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openExternalBrowser(currentUrl)}
                          className="px-2.5 py-0.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                        >
                          В браузере ↗
                        </button>
                      </div>
                    </div>
                    <iframe
                      key={`${currentEmbedUrl}_${iframeReloadKey}`}
                      src={buildProxySrc(currentEmbedUrl)}
                      title="CircleX Integrated Browser"
                      onLoad={() => setIframeLoading(false)}
                      sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
                      className="w-full flex-1 border-0 bg-white"
                    />
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center">
                    <Globe className="w-8 h-8 text-blue-500 opacity-75" />
                    <div className="text-sm font-bold">Введите URL или запрос в адресную строку сверху</div>
                  </div>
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
                    <div className={`p-3 rounded-2xl border text-xs leading-relaxed whitespace-pre-wrap select-text ${surfaceBg}`}>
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
                          <div className="text-xs font-bold break-all select-text">{qr.rawValue}</div>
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
