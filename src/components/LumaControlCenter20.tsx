import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  BellOff,
  Bluetooth,
  Camera,
  Cast,
  Check,
  ChevronRight,
  Eye,
  Gamepad2,
  Headphones,
  Keyboard,
  Link2,
  Lock,
  Trash2,
  MapPin,
  Mic,
  Moon,
  Mouse,
  Music2,
  Palette,
  Pause,
  Pencil,
  Plane,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Scan,
  Share2,
  Shield,
  SkipBack,
  SkipForward,
  Smartphone,
  Speaker,
  Sun,
  Unplug,
  Video,
  Volume2,
  VolumeX,
  Watch,
  Wifi,
  X,
  Zap,
} from 'lucide-react';

export type CC20TileSize = '1x1' | '2x1' | '1x2' | '2x2' | '4x1' | '5x1';
export type CC20ButtonShape = 'circle' | 'squircle' | 'pill';

export interface CC20BlockItem {
  id: string;
  kind: 'capsule' | 'media' | 'slider' | 'toggle';
  label: string;
  size: CC20TileSize;
}

export interface CC20VisualPrefs {
  shape: CC20ButtonShape;
  blurPx: number;
  radiusPx: number;
  accentHex: string;
}

export interface CC20Preset {
  id: string;
  name: string;
  blocks: CC20BlockItem[];
  visual: CC20VisualPrefs;
}

const CC20_STORAGE_KEY = 'luma_control_center_20_v1';

const DEFAULT_CC20_BLOCKS: CC20BlockItem[] = [
  { id: 'wifi', kind: 'capsule', label: 'Wi-Fi', size: '2x1' },
  { id: 'bluetooth', kind: 'capsule', label: 'Bluetooth', size: '2x1' },
  { id: 'luma_share', kind: 'capsule', label: 'Luma Share', size: '2x1' },
  { id: 'superdevice', kind: 'capsule', label: 'Суперустройство', size: '2x1' },
  { id: 'media', kind: 'media', label: 'Медиаплеер', size: '5x1' },
  { id: 'brightness', kind: 'slider', label: 'Яркость', size: '5x1' },
  { id: 'volume', kind: 'slider', label: 'Громкость', size: '5x1' },
  { id: 'dnd', kind: 'toggle', label: 'Не беспокоить', size: '1x1' },
  { id: 'location', kind: 'toggle', label: 'Геолокация', size: '1x1' },
  { id: 'airplane', kind: 'toggle', label: 'Режим полёта', size: '1x1' },
  { id: 'cast', kind: 'toggle', label: 'Трансляция экрана', size: '1x1' },
  { id: 'eco', kind: 'toggle', label: 'Экономный режим', size: '1x1' },
  { id: 'eye_care', kind: 'toggle', label: 'Защита зрения', size: '1x1' },
  { id: 'dark_mode', kind: 'toggle', label: 'Тёмный режим', size: '1x1' },
  { id: 'screenshot', kind: 'toggle', label: 'Скриншот', size: '1x1' },
  { id: 'record', kind: 'toggle', label: 'Запись', size: '1x1' },
  { id: 'screen_search', kind: 'toggle', label: 'Поиск на экране', size: '1x1' },
  { id: 'lock', kind: 'toggle', label: 'Блокировка', size: '1x1' },
  { id: 'vpn', kind: 'toggle', label: 'Luma VPN', size: '1x1' },
  { id: 'scenarios', kind: 'toggle', label: 'Сценарии', size: '1x1' },
];

const DEFAULT_VISUAL: CC20VisualPrefs = {
  shape: 'circle',
  blurPx: 32,
  radiusPx: 26,
  accentHex: '#2563eb',
};

const ALL_CATALOG_IDS = DEFAULT_CC20_BLOCKS;

export interface LumaControlCenter20Props {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  wifiEnabled: boolean;
  wifiName: string;
  bluetoothEnabled: boolean;
  bluetoothLabel: string;
  lumaShareActive: boolean;
  phoneName: string;
  phoneBattery?: number;
  vpnConnected: boolean;
  recordingActive: boolean;
  micActive: boolean;
  mediaTitle: string;
  mediaArtist: string;
  mediaPlaying: boolean;
  brightness: number;
  volume: number;
  muted: boolean;
  dndEnabled: boolean;
  eyeCareEnabled: boolean;
  ecoEnabled: boolean;
  onToggleWifi: () => void;
  onToggleBluetooth: () => void;
  onToggleLumaShare: () => void;
  onOpenSuperDevice: () => void;
  onOpenNetworkSettings: () => void;
  onOpenBluetoothSettings: () => void;
  onOpenWirelessMonitor?: () => void;
  onMediaAction: (act: 'prev' | 'playpause' | 'next') => void;
  onBrightnessChange: (v: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onToggleDnd: () => void;
  onToggleEyeCare: () => void;
  onToggleDark: () => void;
  onToggleEco: () => void;
  onToggleVpn: () => void;
  onScreenshot: () => void;
  onToggleRecord: () => void;
  onOpenScreenSearch: () => void;
  onLockPC: () => void;
  onOpenScenarios: () => void;
  onOpenCast: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

interface InlineBtDevice {
  name: string;
  address: string;
  instance_id: string;
  device_type: string;
  battery_percent: number;
  connected: boolean;
  paired: boolean;
  discovered: boolean;
  status: string;
  transport: string;
}

export const LumaControlCenter20: React.FC<LumaControlCenter20Props> = (props) => {
  const { open, onClose, isDark } = props;
  const [blocks, setBlocks] = useState<CC20BlockItem[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CC20_STORAGE_KEY) || 'null');
      if (Array.isArray(saved?.blocks) && saved.blocks.length > 0) return saved.blocks;
    } catch {
      /* fallback */
    }
    return DEFAULT_CC20_BLOCKS;
  });
  const [visual, setVisual] = useState<CC20VisualPrefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CC20_STORAGE_KEY) || 'null');
      if (saved?.visual) return { ...DEFAULT_VISUAL, ...saved.visual };
    } catch {
      /* fallback */
    }
    return DEFAULT_VISUAL;
  });
  const [presets, setPresets] = useState<CC20Preset[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CC20_STORAGE_KEY) || 'null');
      if (Array.isArray(saved?.presets)) return saved.presets;
    } catch {
      /* fallback */
    }
    return [];
  });

  const [editMode, setEditMode] = useState(false);
  const [styleMode, setStyleMode] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [inlinePanel, setInlinePanel] = useState<'wifi' | 'bluetooth' | null>(null);
  const [locationOn, setLocationOn] = useState(true);
  const [airplaneOn, setAirplaneOn] = useState(false);
  const [presetName, setPresetName] = useState('');

  const [inlineWifiList, setInlineWifiList] = useState<{ ssid: string; signal: number; connected?: boolean }[]>([]);
  const [inlineBtList, setInlineBtList] = useState<InlineBtDevice[]>([]);
  const [btScanning, setBtScanning] = useState(false);
  const [btBusyKey, setBtBusyKey] = useState<string | null>(null);
  const [btPinTarget, setBtPinTarget] = useState<InlineBtDevice | null>(null);
  const [btPinValue, setBtPinValue] = useState('');

  interface AudioEndpointItem {
    id: string;
    name: string;
    kind: 'output' | 'input';
    is_default?: boolean;
    form_factor?: string;
    status?: string;
  }
  const [audioOutputs, setAudioOutputs] = useState<AudioEndpointItem[]>([]);
  const [audioInputs, setAudioInputs] = useState<AudioEndpointItem[]>([]);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioSwitchingId, setAudioSwitchingId] = useState<string | null>(null);
  const [audioPickerExpanded, setAudioPickerExpanded] = useState(false);

  const loadAudioDevices = async (forceRefresh = false) => {
    setAudioLoading(true);
    try {
      const r = await fetch(`/api/kernel/audio/devices${forceRefresh ? '?refresh=1' : ''}`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.outputs)) setAudioOutputs(d.outputs);
        if (Array.isArray(d?.inputs)) setAudioInputs(d.inputs);
      }
    } catch {
      /* offline */
    } finally {
      setAudioLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadAudioDevices(false);
  }, [open]);

  const handleSelectAudioDevice = async (dev: AudioEndpointItem) => {
    if (!dev.id || audioSwitchingId) return;
    setAudioSwitchingId(dev.id);
    try {
      const r = await fetch('/api/kernel/audio/default', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: dev.id, kind: dev.kind }),
      });
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.devices?.outputs)) setAudioOutputs(d.devices.outputs);
        if (Array.isArray(d?.devices?.inputs)) setAudioInputs(d.devices.inputs);
        props.onPushToast(
          dev.kind === 'input' ? 'Ввод звука (Микрофон)' : 'Вывод звука',
          `Активное устройство: ${dev.name}`,
          'success'
        );
      } else {
        props.onPushToast('Звук', `Не удалось переключить на «${dev.name}»`, 'warning');
      }
    } catch {
      props.onPushToast('Звук', 'Нет связи с аудиоподсистемой LumaCore', 'warning');
    } finally {
      setAudioSwitchingId(null);
    }
  };

  interface LiveWinNotif {
    id: string;
    win_notif_id?: number;
    app: string;
    app_key: string;
    app_aumid?: string;
    app_icon?: string;
    avatar_url?: string;
    sender: string;
    title: string;
    body: string;
    time: string;
  }
  const [liveNotifs, setLiveNotifs] = useState<LiveWinNotif[]>([]);
  const [winrtStatus, setWinrtStatus] = useState<string>('unknown');
  const [expandedNotifIds, setExpandedNotifIds] = useState<Record<string, boolean>>({});

  // Subscribe to real-time SSE stream from LumaCore WinRT UserNotificationListener + WPN DB + UIA!
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const fetchInitial = async () => {
      try {
        const r = await fetch('/api/kernel/notifications/live');
        if (r.ok && alive) {
          const d = await r.json();
          if (Array.isArray(d?.notifications)) setLiveNotifs(d.notifications);
          if (d?.diagnostics?.winrt_access_status) setWinrtStatus(String(d.diagnostics.winrt_access_status));
        }
      } catch {
        /* offline */
      }
    };
    void fetchInitial();

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/kernel/notifications/stream');
      es.onmessage = (ev) => {
        if (!alive) return;
        try {
          const d = JSON.parse(ev.data);
          if (Array.isArray(d?.notifications)) setLiveNotifs(d.notifications);
          if (d?.diagnostics?.winrt_access_status) setWinrtStatus(String(d.diagnostics.winrt_access_status));
        } catch {
          /* ignore */
        }
      };
    } catch {
      /* fallback polling */
    }
    const pollId = window.setInterval(() => {
      if (!es || es.readyState === EventSource.CLOSED) void fetchInitial();
    }, 2000);
    return () => {
      alive = false;
      window.clearInterval(pollId);
      if (es) es.close();
    };
  }, [open]);

  const handleFocusNotifApp = (n: LiveWinNotif) => {
    void fetch('/api/kernel/notifications/focus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: n.id,
        app: n.app,
        app_key: n.app_key,
        app_aumid: n.app_aumid || '',
        title: n.title || n.sender,
      }),
    }).catch(() => {});
    props.onPushToast(n.app || 'Уведомление', `Переход в ${n.app || 'приложение'}`, 'info');
  };

  const handleDismissNotif = (e: React.MouseEvent, n: LiveWinNotif) => {
    e.stopPropagation();
    setLiveNotifs((prev) => prev.filter((x) => x.id !== n.id));
    void fetch('/api/kernel/notifications/dismiss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: n.id, win_notif_id: n.win_notif_id || 0 }),
    }).catch(() => {});
  };

  const handleClearAllNotifs = () => {
    setLiveNotifs([]);
    void fetch('/api/kernel/notifications/clear', { method: 'POST' }).catch(() => {});
  };

  useEffect(() => {
    try {
      localStorage.setItem(CC20_STORAGE_KEY, JSON.stringify({ blocks, visual, presets }));
    } catch {
      /* ignore */
    }
  }, [blocks, visual, presets]);

  const normalizeBtDevices = (arr: any[]): InlineBtDevice[] =>
    arr.map((b: any) => ({
      name: String(b.name || 'Устройство'),
      address: String(b.address || ''),
      instance_id: String(b.instance_id || b.address || ''),
      device_type: String(b.device_type || 'other'),
      battery_percent: typeof b.battery_percent === 'number' ? b.battery_percent : -1,
      connected: Boolean(b.connected),
      paired: Boolean(b.paired ?? !b.discovered),
      discovered: Boolean(b.discovered),
      status: String(b.status || (b.connected ? 'Подключено' : 'Готово')),
      transport: String(b.transport || 'Bluetooth'),
    }));

  const loadBluetoothDevices = async (activeScan = false) => {
    setBtScanning(true);
    try {
      const r = await fetch(`/api/kernel/bluetooth/devices${activeScan ? '?scan=1' : ''}`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.devices)) {
          setInlineBtList(normalizeBtDevices(d.devices));
        }
      }
    } catch {
      /* offline */
    } finally {
      setBtScanning(false);
    }
  };

  const handleBluetoothAction = async (
    dev: InlineBtDevice,
    action: 'connect' | 'disconnect' | 'pair' | 'unpair',
    pin = ''
  ) => {
    const key = `${dev.address || dev.instance_id || dev.name}_${action}`;
    if (btBusyKey) return;
    setBtBusyKey(key);
    try {
      const r = await fetch('/api/kernel/bluetooth/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: dev.name,
          address: dev.address,
          instance_id: dev.instance_id,
          action,
          pin,
        }),
      });
      const d = r.ok ? await r.json().catch(() => null) : null;
      if (Array.isArray(d?.status?.devices)) {
        setInlineBtList(normalizeBtDevices(d.status.devices));
      } else {
        await loadBluetoothDevices(false);
      }
      if (action === 'connect' || action === 'disconnect') {
        void loadAudioDevices(true);
      }
      setBtPinTarget(null);
      setBtPinValue('');
      const fallbackMsg =
        action === 'disconnect'
          ? `Устройство «${dev.name}» отключено`
          : action === 'unpair'
          ? `Устройство «${dev.name}» забыто`
          : action === 'pair'
          ? `Сопряжение с «${dev.name}» выполнено`
          : `Подключение к «${dev.name}» выполнено`;
      props.onPushToast('Bluetooth', d?.message || fallbackMsg, d?.ok === false ? 'warning' : 'success');
    } catch {
      props.onPushToast('Bluetooth', `Не удалось выполнить действие для «${dev.name}»`, 'warning');
    } finally {
      setBtBusyKey(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    // Always fetch live Bluetooth devices on open so the Bluetooth capsule shows exact connected device + battery %!
    void loadBluetoothDevices(false);
  }, [open, props.bluetoothEnabled]);

  useEffect(() => {
    if (!open || !inlinePanel) return;
    if (inlinePanel === 'wifi') {
      fetch('/api/kernel/wifi/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.networks)) {
            setInlineWifiList(
              d.networks.slice(0, 8).map((n: any) => ({
                ssid: String(n.ssid || 'Сеть'),
                signal: Number(n.signal || 0),
                connected: Boolean(n.connected || (d.active_ssid && n.ssid === d.active_ssid)),
              }))
            );
          }
        })
        .catch(() => {});
    } else if (inlinePanel === 'bluetooth') {
      void loadBluetoothDevices(false);
    }
  }, [open, inlinePanel]);

  if (!open) return null;

  const hiddenCatalog = ALL_CATALOG_IDS.filter((c) => !blocks.some((b) => b.id === c.id));

  const cycleSize = (id: string) => {
    const order: CC20TileSize[] = ['1x1', '2x1', '1x2', '2x2', '4x1', '5x1'];
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        const next = order[(order.indexOf(b.size) + 1) % order.length];
        return { ...b, size: next };
      })
    );
  };

  const handleDropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    setBlocks((prev) => {
      const fromIdx = prev.findIndex((b) => b.id === dragId);
      const toIdx = prev.findIndex((b) => b.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setDragId(null);
  };

  const savePreset = () => {
    const nm = presetName.trim() || `Пресет ${presets.length + 1}`;
    const next: CC20Preset = {
      id: `p_${Date.now()}`,
      name: nm,
      blocks: [...blocks],
      visual: { ...visual },
    };
    setPresets((prev) => [next, ...prev.slice(0, 5)]);
    setPresetName('');
    props.onPushToast('Панель управления', `Пресет «${nm}» сохранён`, 'success');
  };

  const capsules = blocks.filter((b) => b.kind === 'capsule');
  const mediaAndSliders = blocks.filter((b) => b.kind === 'media' || b.kind === 'slider');
  const toggles = blocks.filter((b) => b.kind === 'toggle');

  const shapeCls =
    visual.shape === 'circle'
      ? 'rounded-full'
      : visual.shape === 'squircle'
      ? 'rounded-[16px]'
      : 'rounded-2xl';

  const getToggleState = (id: string): { active: boolean; icon: React.ReactNode; onClick: () => void } => {
    switch (id) {
      case 'dnd':
        return { active: props.dndEnabled, icon: <BellOff className="w-5 h-5" />, onClick: props.onToggleDnd };
      case 'location':
        return {
          active: locationOn,
          icon: <MapPin className="w-5 h-5" />,
          onClick: () => {
            setLocationOn((v) => {
              const next = !v;
              props.onPushToast('Геолокация', next ? 'Определение местоположения включено' : 'Геолокация отключена', 'info');
              return next;
            });
          },
        };
      case 'airplane':
        return {
          active: airplaneOn,
          icon: <Plane className="w-5 h-5" />,
          onClick: () => {
            const next = !airplaneOn;
            setAirplaneOn(next);
            if (next) {
              if (props.wifiEnabled) props.onToggleWifi();
              if (props.bluetoothEnabled) props.onToggleBluetooth();
              props.onPushToast('Режим полёта', 'Беспроводные модули Wi-Fi и Bluetooth отключены', 'info');
            } else {
              if (!props.wifiEnabled) props.onToggleWifi();
              props.onPushToast('Режим полёта', 'Режим полёта выключен', 'success');
            }
          },
        };
      case 'cast':
        return {
          active: false,
          icon: <Cast className="w-5 h-5" />,
          onClick: () => {
            onClose();
            props.onOpenCast();
          },
        };
      case 'eco':
        return { active: props.ecoEnabled, icon: <BatteryCharging className="w-5 h-5" />, onClick: props.onToggleEco };
      case 'eye_care':
        return { active: props.eyeCareEnabled, icon: <Eye className="w-5 h-5" />, onClick: props.onToggleEyeCare };
      case 'dark_mode':
        return { active: isDark, icon: <Moon className="w-5 h-5" />, onClick: props.onToggleDark };
      case 'screenshot':
        return {
          active: false,
          icon: <Camera className="w-5 h-5" />,
          onClick: () => {
            onClose();
            props.onScreenshot();
          },
        };
      case 'record':
        return { active: props.recordingActive, icon: <Video className="w-5 h-5" />, onClick: props.onToggleRecord };
      case 'screen_search':
        return {
          active: false,
          icon: <Scan className="w-5 h-5" />,
          onClick: () => {
            onClose();
            props.onOpenScreenSearch();
          },
        };
      case 'lock':
        return {
          active: false,
          icon: <Lock className="w-5 h-5" />,
          onClick: () => {
            onClose();
            props.onLockPC();
          },
        };
      case 'vpn':
        return { active: props.vpnConnected, icon: <Shield className="w-5 h-5" />, onClick: props.onToggleVpn };
      default:
        return {
          active: false,
          icon: <Zap className="w-5 h-5" />,
          onClick: () => {
            onClose();
            props.onOpenScenarios();
          },
        };
    }
  };

  const subSurfaceCls = isDark
    ? 'bg-black/45 border-white/10 text-zinc-100'
    : 'bg-zinc-100/95 border-zinc-200 text-zinc-900';
  const tileInactiveCls = isDark
    ? 'bg-white/10 text-zinc-300 hover:bg-white/15'
    : 'bg-zinc-200/90 text-zinc-700 hover:bg-zinc-300/80';

  return (
    <div
      style={{
        backdropFilter: `blur(${Math.max(24, visual.blurPx)}px) saturate(195%)`,
        WebkitBackdropFilter: `blur(${Math.max(24, visual.blurPx)}px) saturate(195%)`,
        borderRadius: `${visual.radiusPx}px`,
        boxShadow: isDark
          ? '0 28px 90px rgba(0,0,0,0.68), inset 0 1.5px 1.5px rgba(255,255,255,0.26), inset 0 -1px 4px rgba(56,189,248,0.12)'
          : '0 24px 70px rgba(15,23,42,0.22), inset 0 1.5px 1.5px rgba(255,255,255,0.92)',
      }}
      className={`fixed right-3 bottom-16 z-[9200] w-[404px] max-w-[calc(100vw-24px)] max-h-[min(640px,calc(100vh-116px))] overflow-y-auto border p-4 space-y-3 select-none luma-animate-in ${
        isDark
          ? 'bg-[#0b1222]/84 border-white/[0.16] text-zinc-100'
          : 'bg-white/88 border-slate-900/12 text-zinc-900'
      }`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (catalogOpen) setCatalogOpen(false);
        else if (inlinePanel) setInlinePanel(null);
        else if (styleMode) setStyleMode(false);
        else if (editMode) setEditMode(false);
        else onClose();
      }}
    >
      {/* Top Active Process Pill (ONLY when genuinely recording, mic in real OS use, or VPN connected) */}
      {(props.recordingActive || props.micActive || props.vpnConnected) && (
        <div className="flex justify-center">
          <div
            className={`px-3.5 py-1 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-2 ${
              isDark ? 'bg-black/55 border-white/10 text-white' : 'bg-zinc-100 border-zinc-300 text-zinc-900'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center">
              {props.recordingActive ? (
                <Video className="w-3 h-3" />
              ) : props.vpnConnected ? (
                <Shield className="w-3 h-3" />
              ) : (
                <Mic className="w-3 h-3" />
              )}
            </span>
            <span>
              {props.recordingActive
                ? 'Запись с экрана'
                : props.vpnConnected
                ? 'Luma VPN активен'
                : 'Микрофон используется'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-55" />
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[17px] font-bold tracking-tight">Панель управления</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setEditMode((v) => !v);
              setStyleMode(false);
            }}
            title="Редактировать сетку (Drag-and-Drop и размеры)"
            className={`p-2 rounded-xl transition cursor-pointer ${
              editMode
                ? 'bg-[var(--luma-accent)] text-white'
                : isDark
                ? 'hover:bg-white/10 text-zinc-300'
                : 'hover:bg-black/5 text-zinc-700'
            }`}
          >
            {editMode ? <Check className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setStyleMode((v) => !v);
              setEditMode(false);
            }}
            title="Настройка стиля стекла, формы и цвета"
            className={`p-2 rounded-xl transition cursor-pointer ${
              styleMode
                ? 'bg-[var(--luma-accent)] text-white'
                : isDark
                ? 'hover:bg-white/10 text-zinc-300'
                : 'hover:bg-black/5 text-zinc-700'
            }`}
          >
            <Palette className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl transition cursor-pointer ${
              isDark ? 'hover:bg-white/10 text-zinc-400' : 'hover:bg-black/5 text-zinc-600'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Style Customizer Drawer */}
      {styleMode && (
        <div className={`p-3 rounded-2xl border space-y-2.5 text-xs ${subSurfaceCls}`}>
          <div className="flex items-center justify-between">
            <span className="font-bold">Стиль Luma Liquid Glass</span>
            <button
              type="button"
              onClick={() => setVisual(DEFAULT_VISUAL)}
              className="text-[11px] opacity-70 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Сброс
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['circle', 'Круглые'],
                ['squircle', 'Скруглённые'],
                ['pill', 'Капсулы'],
              ] as const
            ).map(([sh, lbl]) => (
              <button
                key={sh}
                type="button"
                onClick={() => setVisual((v) => ({ ...v, shape: sh }))}
                className={`py-1.5 rounded-xl font-semibold border cursor-pointer ${
                  visual.shape === sh
                    ? 'border-[var(--luma-accent)] bg-[var(--luma-accent)] text-white'
                    : isDark
                    ? 'border-white/10 bg-white/5'
                    : 'border-zinc-300 bg-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] opacity-75">
              <span>Размытие (Blur)</span>
              <span>{visual.blurPx}px</span>
            </div>
            <input
              type="range"
              min={8}
              max={48}
              value={visual.blurPx}
              onChange={(e) => setVisual((v) => ({ ...v, blurPx: Number(e.target.value) }))}
              className="w-full accent-[var(--luma-accent)]"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] opacity-75">
              <span>Скругление панели</span>
              <span>{visual.radiusPx}px</span>
            </div>
            <input
              type="range"
              min={14}
              max={36}
              value={visual.radiusPx}
              onChange={(e) => setVisual((v) => ({ ...v, radiusPx: Number(e.target.value) }))}
              className="w-full accent-[var(--luma-accent)]"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            {['#2563eb', '#0ea5e9', '#10b981', '#8b5cf6', '#f43f5e', '#f59e0b'].map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setVisual((v) => ({ ...v, accentHex: hex }))}
                style={{ backgroundColor: hex }}
                className={`w-6 h-6 rounded-full cursor-pointer transition ${
                  visual.accentHex === hex ? 'ring-2 ring-offset-1 ring-sky-400 scale-110' : 'opacity-80 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Edit Mode Toolbar */}
      {editMode && (
        <div className="p-2.5 rounded-2xl bg-sky-500/12 border border-sky-400/35 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className={`font-bold ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
              Перетаскивайте блоки · Клик по размеру
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCatalogOpen((v) => !v)}
                className="px-2 py-1 rounded-lg bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Блок
              </button>
              <button
                type="button"
                onClick={() => setBlocks(DEFAULT_CC20_BLOCKS)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-black/10 hover:bg-black/15'
                }`}
              >
                Сброс
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Имя пресета раскладки..."
              className={`flex-1 px-2.5 py-1 rounded-lg border text-[11px] outline-none ${
                isDark ? 'bg-black/35 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
              }`}
            />
            <button
              type="button"
              onClick={savePreset}
              className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
            >
              Сохранить
            </button>
          </div>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setBlocks(p.blocks);
                    setVisual(p.visual);
                    props.onPushToast('Пресет загружен', p.name, 'info');
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold cursor-pointer ${
                    isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-black/10 hover:bg-black/15'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2x2 Large Dual Capsules */}
      <div className="grid grid-cols-2 gap-2.5">
        {capsules.map((b) => {
          const isWifi = b.id === 'wifi';
          const isBt = b.id === 'bluetooth';
          const isShare = b.id === 'luma_share';
          const connectedBtList = inlineBtList.filter((d) => d.connected);
          const primaryBt = connectedBtList[0];
          const active = isWifi
            ? props.wifiEnabled
            : isBt
            ? props.bluetoothEnabled
            : isShare
            ? props.lumaShareActive
            : Boolean(props.phoneName);
          const title = isWifi
            ? props.wifiName || 'Wi-Fi'
            : isBt
            ? primaryBt
              ? primaryBt.name
              : props.bluetoothLabel || 'Bluetooth'
            : isShare
            ? 'Luma Share'
            : props.phoneName || 'Суперустройство';
          const subtitle = isWifi
            ? props.wifiEnabled
              ? 'Подключено'
              : 'Выкл'
            : isBt
            ? !props.bluetoothEnabled
              ? 'Выкл'
              : primaryBt
              ? `${
                  primaryBt.battery_percent >= 0 ? `${primaryBt.battery_percent}% · ` : ''
                }${connectedBtList.length > 1 ? `ещё +${connectedBtList.length - 1}` : 'Подключено'}`
              : 'Выбрать устройство'
            : isShare
            ? props.lumaShareActive
              ? 'Видим рядом'
              : 'Выкл'
            : props.phoneBattery
            ? `Заряд ${props.phoneBattery}%`
            : 'Экосистема';

          return (
            <div
              key={b.id}
              draggable={editMode}
              onDragStart={() => setDragId(b.id)}
              onDragOver={(e) => editMode && e.preventDefault()}
              onDrop={() => handleDropOn(b.id)}
              className={`relative rounded-[20px] p-2.5 flex items-center gap-2.5 border transition ${
                isDark
                  ? 'bg-black/50 border-white/[0.08] hover:border-white/20'
                  : 'bg-zinc-100 border-zinc-200 hover:border-zinc-300'
              } ${editMode ? 'ring-1 ring-sky-400/50 cursor-grab' : ''} ${
                (isWifi && inlinePanel === 'wifi') || (isBt && inlinePanel === 'bluetooth')
                  ? 'border-sky-400/60 ring-1 ring-sky-400/30'
                  : ''
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (isWifi) props.onToggleWifi();
                  else if (isBt) props.onToggleBluetooth();
                  else if (isShare) props.onToggleLumaShare();
                  else {
                    onClose();
                    props.onOpenSuperDevice();
                  }
                }}
                style={{ backgroundColor: active ? visual.accentHex : undefined }}
                className={`w-10 h-10 ${shapeCls} flex items-center justify-center shrink-0 transition cursor-pointer ${
                  active ? 'text-white shadow-md' : tileInactiveCls
                }`}
                title={isBt ? 'Включить / выключить Bluetooth' : undefined}
              >
                {isWifi ? (
                  <Wifi className="w-5 h-5" />
                ) : isBt ? (
                  <Bluetooth className="w-5 h-5" />
                ) : isShare ? (
                  <Share2 className="w-5 h-5" />
                ) : (
                  <Smartphone className="w-5 h-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isWifi) setInlinePanel((p) => (p === 'wifi' ? null : 'wifi'));
                  else if (isBt) setInlinePanel((p) => (p === 'bluetooth' ? null : 'bluetooth'));
                  else if (isShare) props.onToggleLumaShare();
                  else {
                    onClose();
                    props.onOpenSuperDevice();
                  }
                }}
                className="min-w-0 flex-1 text-left cursor-pointer"
                title={isBt ? 'Выбрать устройство Bluetooth для подключения или отключения' : undefined}
              >
                <div className="text-[12.5px] font-bold truncate leading-tight">{title}</div>
                <div className="text-[10.5px] opacity-65 truncate">{subtitle}</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isWifi) setInlinePanel((p) => (p === 'wifi' ? null : 'wifi'));
                  else if (isBt) setInlinePanel((p) => (p === 'bluetooth' ? null : 'bluetooth'));
                  else if (isShare) props.onToggleLumaShare();
                  else {
                    onClose();
                    props.onOpenSuperDevice();
                  }
                }}
                className="p-0.5 cursor-pointer"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 opacity-55 shrink-0 transition-transform ${
                    (isWifi && inlinePanel === 'wifi') || (isBt && inlinePanel === 'bluetooth') ? 'rotate-90 text-sky-400 opacity-100' : ''
                  }`}
                />
              </button>

              {editMode && (
                <div className="absolute -top-2 -right-1 flex gap-1">
                  <button
                    type="button"
                    onClick={() => cycleSize(b.id)}
                    className="px-1.5 py-0.5 rounded-md bg-sky-500 text-white text-[9px] font-mono font-bold cursor-pointer"
                  >
                    {b.size}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlocks((prev) => prev.filter((x) => x.id !== b.id))}
                    className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center cursor-pointer"
                  >
                    –
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Inline Expandable Live Quick Picker (Wi-Fi / Full Bluetooth Manager) */}
      {inlinePanel && (
        <div className={`p-3 rounded-2xl border space-y-2.5 text-xs ${subSurfaceCls}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold flex items-center gap-1.5">
              {inlinePanel === 'wifi' ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-sky-400" /> Сети Wi-Fi рядом
                </>
              ) : (
                <>
                  <Bluetooth className="w-3.5 h-3.5 text-sky-400" /> Устройства Bluetooth
                </>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              {inlinePanel === 'bluetooth' && (
                <>
                  <button
                    type="button"
                    disabled={btScanning}
                    onClick={() => void loadBluetoothDevices(true)}
                    title="Активный поиск устройств Bluetooth рядом"
                    className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                      isDark ? 'bg-white/5 border-white/10 hover:bg-white/15' : 'bg-white border-zinc-300 hover:bg-zinc-100'
                    }`}
                  >
                    <RefreshCw className={`w-3 h-3 ${btScanning ? 'animate-spin text-sky-400' : ''}`} />
                    {btScanning ? 'Поиск…' : 'Найти'}
                  </button>
                  {props.onOpenWirelessMonitor && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        props.onOpenWirelessMonitor?.();
                      }}
                      title="Открыть монитор батарей 2.4G / Bluetooth"
                      className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                        isDark ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300 hover:bg-emerald-500/20' : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      }`}
                    >
                      <BatteryCharging className="w-3 h-3" /> АКБ
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (inlinePanel === 'wifi') props.onOpenNetworkSettings();
                  else props.onOpenBluetoothSettings();
                }}
                className="text-sky-500 font-bold hover:underline cursor-pointer text-[11px]"
              >
                Все →
              </button>
            </div>
          </div>

          {inlinePanel === 'wifi' && inlineWifiList.length > 0 && (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {inlineWifiList.map((n) => (
                <button
                  key={n.ssid}
                  type="button"
                  onClick={() => {
                    void fetch('/api/kernel/wifi/connect', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ssid: n.ssid }),
                    }).catch(() => {});
                    props.onPushToast('Wi-Fi', `Подключение к ${n.ssid}…`, 'info');
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-left cursor-pointer ${
                    n.connected
                      ? 'bg-sky-500/20 text-sky-400 font-bold'
                      : isDark
                      ? 'hover:bg-white/10'
                      : 'hover:bg-black/5'
                  }`}
                >
                  <span className="truncate">{n.ssid}</span>
                  <span className="text-[10.5px] opacity-70">{n.connected ? 'Подкл.' : `${n.signal}%`}</span>
                </button>
              ))}
            </div>
          )}

          {inlinePanel === 'bluetooth' && (
            <div className="space-y-2">
              {!props.bluetoothEnabled && (
                <div className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${isDark ? 'bg-black/30 border-white/10' : 'bg-white border-zinc-200'}`}>
                  <span className="text-[11px] opacity-75">Радиомодуль Bluetooth выключен</span>
                  <button
                    type="button"
                    onClick={props.onToggleBluetooth}
                    className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[10.5px] font-bold cursor-pointer"
                  >
                    Включить
                  </button>
                </div>
              )}

              {btPinTarget && (
                <div className={`p-2.5 rounded-xl border space-y-2 ${isDark ? 'bg-sky-500/10 border-sky-400/30' : 'bg-sky-50 border-sky-200'}`}>
                  <div className="text-[11px] font-bold">Сопряжение с «{btPinTarget.name}» (PIN опционально)</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={btPinValue}
                      onChange={(e) => setBtPinValue(e.target.value)}
                      placeholder="PIN-код (или оставьте пустым)"
                      className={`flex-1 px-2 py-1 rounded-lg border text-[11px] outline-none ${
                        isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleBluetoothAction(btPinTarget, 'pair', btPinValue)}
                      className="px-2.5 py-1 rounded-lg bg-sky-500 text-white text-[10.5px] font-bold cursor-pointer"
                    >
                      Сопрячь
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBtPinTarget(null);
                        setBtPinValue('');
                      }}
                      className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {inlineBtList.length === 0 ? (
                <div className="py-4 text-center text-[11px] opacity-65 space-y-2">
                  <div>{btScanning ? 'Идёт поиск устройств Bluetooth…' : 'Устройства не найдены'}</div>
                  {!btScanning && (
                    <button
                      type="button"
                      onClick={() => void loadBluetoothDevices(true)}
                      className="px-3 py-1 rounded-lg bg-sky-500/20 text-sky-400 font-bold cursor-pointer hover:bg-sky-500/30"
                    >
                      Сканировать устройства рядом
                    </button>
                  )}
                </div>
              ) : (
                (() => {
                  const connectedDevs = inlineBtList.filter((d) => d.connected);
                  const pairedDevs = inlineBtList.filter((d) => !d.connected && d.paired);
                  const nearbyDevs = inlineBtList.filter((d) => !d.connected && !d.paired);

                  const renderDevIcon = (type: string, isConn: boolean) => {
                    const cls = `w-3.5 h-3.5 shrink-0 ${isConn ? 'text-sky-400' : 'opacity-70'}`;
                    switch (type) {
                      case 'headphones':
                        return <Headphones className={cls} />;
                      case 'mouse':
                        return <Mouse className={cls} />;
                      case 'keyboard':
                        return <Keyboard className={cls} />;
                      case 'gamepad':
                        return <Gamepad2 className={cls} />;
                      case 'phone':
                        return <Smartphone className={cls} />;
                      case 'watch':
                        return <Watch className={cls} />;
                      default:
                        return <Bluetooth className={cls} />;
                    }
                  };

                  const renderBtRow = (dev: InlineBtDevice, idx: number, section: 'connected' | 'paired' | 'nearby') => {
                    const idKey = dev.address || dev.instance_id || `${dev.name}_${idx}`;
                    const isBusy = btBusyKey !== null && btBusyKey.startsWith(`${dev.address || dev.instance_id || dev.name}_`);
                    const hasBat = dev.battery_percent >= 0 && dev.battery_percent <= 100;
                    const matchedAudio =
                      section === 'connected'
                        ? audioOutputs.find(
                            (o) =>
                              o.name &&
                              (o.name.toLowerCase().includes(dev.name.toLowerCase()) ||
                                dev.name.toLowerCase().includes(o.name.toLowerCase().split('(')[0].trim()))
                          )
                        : undefined;

                    return (
                      <div
                        key={`${section}_${idKey}`}
                        className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 transition ${
                          section === 'connected'
                            ? isDark
                              ? 'bg-sky-500/14 border-sky-400/35'
                              : 'bg-sky-50 border-sky-300'
                            : isDark
                            ? 'bg-black/25 border-white/[0.06] hover:border-white/15'
                            : 'bg-white/75 border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              section === 'connected' ? 'bg-sky-500/20' : isDark ? 'bg-white/5' : 'bg-zinc-200/70'
                            }`}
                          >
                            {renderDevIcon(dev.device_type, section === 'connected')}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-bold truncate flex items-center gap-1.5">
                              <span className="truncate">{dev.name}</span>
                              {hasBat && (
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-mono font-extrabold shrink-0 ${
                                    dev.battery_percent <= 20
                                      ? 'bg-rose-500/20 text-rose-400'
                                      : dev.battery_percent <= 45
                                      ? 'bg-amber-500/20 text-amber-400'
                                      : 'bg-emerald-500/20 text-emerald-400'
                                  }`}
                                >
                                  {dev.battery_percent}%
                                </span>
                              )}
                            </div>
                            <div className="text-[9.5px] opacity-60 truncate font-mono">
                              {section === 'connected'
                                ? 'Подключено сейчас'
                                : section === 'paired'
                                ? 'Сопряжено · не подключено'
                                : 'Найдено рядом'}
                              {dev.address ? ` · ${dev.address}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {matchedAudio && !matchedAudio.is_default && (
                            <button
                              type="button"
                              onClick={() => void handleSelectAudioDevice(matchedAudio)}
                              title={`Вывести звук на ${matchedAudio.name}`}
                              className="px-1.5 py-1 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <Volume2 className="w-3 h-3" />
                            </button>
                          )}
                          {section === 'connected' ? (
                            <button
                              type="button"
                              disabled={Boolean(btBusyKey)}
                              onClick={() => void handleBluetoothAction(dev, 'disconnect')}
                              className="px-2 py-1 rounded-lg bg-rose-500/18 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Unplug className="w-3 h-3" />}
                              Отключить
                            </button>
                          ) : section === 'paired' ? (
                            <>
                              <button
                                type="button"
                                disabled={Boolean(btBusyKey)}
                                onClick={() => void handleBluetoothAction(dev, 'connect')}
                                className="px-2 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Link2 className="w-3 h-3" />}
                                Подкл.
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(btBusyKey)}
                                onClick={() => void handleBluetoothAction(dev, 'unpair')}
                                title="Забыть сопряжённое устройство"
                                className={`p-1 rounded-lg border cursor-pointer disabled:opacity-50 ${
                                  isDark ? 'border-white/10 hover:bg-rose-500/20 hover:text-rose-300' : 'border-zinc-300 hover:bg-rose-50 hover:text-rose-600'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(btBusyKey)}
                              onClick={() => setBtPinTarget(dev)}
                              className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Radio className="w-3 h-3" />
                              Сопрячь
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  };

                  return (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                      {connectedDevs.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[9.5px] font-mono uppercase tracking-wider text-sky-400 font-bold px-0.5">
                            Подключённые ({connectedDevs.length})
                          </div>
                          {connectedDevs.map((d, i) => renderBtRow(d, i, 'connected'))}
                        </div>
                      )}
                      {pairedDevs.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[9.5px] font-mono uppercase tracking-wider opacity-60 font-bold px-0.5">
                            Сопряжённые ({pairedDevs.length})
                          </div>
                          {pairedDevs.map((d, i) => renderBtRow(d, i, 'paired'))}
                        </div>
                      )}
                      {nearbyDevs.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[9.5px] font-mono uppercase tracking-wider text-amber-400 font-bold px-0.5">
                            Доступные рядом ({nearbyDevs.length})
                          </div>
                          {nearbyDevs.map((d, i) => renderBtRow(d, i, 'nearby'))}
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          )}
        </div>
      )}

      {/* Wide Media Player + Full-width Capsule Sliders (Brightness & Volume) */}
      <div className="space-y-2.5">
        {mediaAndSliders.map((b) => {
          if (b.kind === 'media') {
            return (
              <div
                key={b.id}
                draggable={editMode}
                onDragStart={() => setDragId(b.id)}
                onDragOver={(e) => editMode && e.preventDefault()}
                onDrop={() => handleDropOn(b.id)}
                className={`rounded-[20px] px-3.5 py-3 border flex items-center gap-3 ${
                  isDark ? 'bg-black/55 border-white/[0.08]' : 'bg-zinc-100 border-zinc-200'
                }`}
              >
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-500/30 to-indigo-500/30 border border-white/10 flex items-center justify-center shrink-0">
                  <Music2 className="w-5 h-5 text-sky-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-bold truncate">
                    {props.mediaTitle || 'Медиа не воспроизводится'}
                  </div>
                  <div className="text-[11px] opacity-60 truncate">{props.mediaArtist || 'Плеер Luma OS'}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => props.onMediaAction('prev')}
                    className={`p-1.5 rounded-full cursor-pointer ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onMediaAction('playpause')}
                    className={`p-2 rounded-full cursor-pointer ${isDark ? 'bg-white/12 hover:bg-white/20' : 'bg-black/10 hover:bg-black/20'}`}
                  >
                    {props.mediaPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onMediaAction('next')}
                    className={`p-1.5 rounded-full cursor-pointer ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          }

          const isBright = b.id === 'brightness';
          const minVal = isBright ? 10 : 0;
          const val = isBright ? props.brightness : props.muted ? 0 : props.volume;
          const setVal = (nv: number) => {
            const clamped = Math.max(minVal, Math.min(100, Math.round(nv)));
            if (isBright) props.onBrightnessChange(clamped);
            else props.onVolumeChange(clamped);
          };
          const updateFromPointer = (clientX: number, el: HTMLDivElement) => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0) return;
            const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            setVal(minVal + ratio * (100 - minVal));
          };

          return (
            <div
              key={b.id}
              role="slider"
              aria-label={isBright ? 'Яркость' : 'Громкость'}
              aria-valuemin={minVal}
              aria-valuemax={100}
              aria-valuenow={val}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  /* ignore */
                }
                e.currentTarget.dataset.dragging = '1';
                updateFromPointer(e.clientX, e.currentTarget);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.dataset.dragging !== '1') return;
                e.stopPropagation();
                updateFromPointer(e.clientX, e.currentTarget);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                e.currentTarget.dataset.dragging = '0';
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  /* ignore */
                }
              }}
              onPointerCancel={(e) => {
                e.currentTarget.dataset.dragging = '0';
              }}
              onWheel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setVal(val + (e.deltaY < 0 ? 5 : -5));
              }}
              className={`group relative h-11 rounded-full border overflow-hidden flex items-center cursor-ew-resize select-none touch-none ${
                isDark ? 'bg-black/60 border-white/[0.10]' : 'bg-zinc-200/90 border-zinc-300'
              }`}
            >
              <div
                style={{
                  width: `${Math.max(10, val)}%`,
                  backgroundColor: isDark ? '#e2e6ee' : visual.accentHex,
                }}
                className="absolute inset-y-0 left-0 rounded-full pointer-events-none transition-[width] duration-75"
              >
                <div
                  className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-5 rounded-full transition-transform group-hover:scale-110 ${
                    isDark ? 'bg-zinc-900/35' : 'bg-white/75'
                  }`}
                />
              </div>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isBright) props.onToggleMute();
                }}
                className={`relative z-10 pl-3.5 pr-2 cursor-pointer ${isDark ? 'text-zinc-900' : 'text-white'}`}
                title={isBright ? 'Яркость экрана (тяните мышкой или крутите колёсико)' : 'Вкл / Выкл звук (тяните мышкой или крутите колёсико)'}
              >
                {isBright ? (
                  <Sun className="w-4 h-4" />
                ) : props.muted || props.volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <span
                className={`relative z-10 text-[11px] font-bold pointer-events-none ${
                  isDark ? 'mix-blend-difference text-white/90' : val > 35 ? 'text-white' : 'text-zinc-800'
                }`}
              >
                {isBright ? 'Яркость' : 'Громкость'}
              </span>
              <span
                className={`relative z-10 ml-auto pr-3.5 text-[11px] font-mono font-bold pointer-events-none ${
                  isDark ? 'mix-blend-difference text-white' : val > 85 ? 'text-white' : 'text-zinc-900'
                }`}
              >
                {val}%
              </span>
            </div>
          );
        })}

        {/* Audio Output (Speakers/Headphones) & Input (Microphone) Selector Card */}
        {(() => {
          const activeOut = audioOutputs.find((d) => d.is_default) || audioOutputs[0];
          const activeIn = audioInputs.find((d) => d.is_default) || audioInputs[0];
          return (
            <div
              className={`rounded-[20px] border transition ${
                isDark
                  ? 'bg-black/42 border-white/[0.10] shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]'
                  : 'bg-zinc-100/90 border-zinc-200'
              }`}
            >
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => {
                    setAudioPickerExpanded((v) => !v);
                    if (!audioPickerExpanded && audioOutputs.length === 0 && audioInputs.length === 0) {
                      void loadAudioDevices(true);
                    }
                  }}
                  className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  title="Выбрать устройство вывода (динамики/наушники) и ввода (микрофон)"
                >
                  <span className="w-7 h-7 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                    {activeOut?.form_factor === 'headphones' || activeOut?.form_factor === 'headset' ? (
                      <Headphones className="w-3.5 h-3.5" />
                    ) : (
                      <Speaker className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold leading-tight flex items-center gap-1.5">
                      <span>Ввод и вывод звука</span>
                      <span className="text-[9.5px] font-mono opacity-60">
                        ({audioOutputs.length} выв · {audioInputs.length} вв)
                      </span>
                    </div>
                    <div className="text-[10px] opacity-65 truncate">
                      {activeOut?.name || 'Устройство вывода'} · {activeIn?.name || 'Микрофон'}
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-3.5 h-3.5 opacity-60 shrink-0 transition-transform ${
                      audioPickerExpanded ? 'rotate-90' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void loadAudioDevices(true);
                  }}
                  title="Обновить список аудиоустройств Windows"
                  className={`p-1.5 rounded-xl cursor-pointer transition ${
                    isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${audioLoading ? 'animate-spin text-sky-400' : ''}`} />
                </button>
              </div>

              {audioPickerExpanded && (
                <div
                  className={`px-3 pb-3 pt-1.5 space-y-2.5 border-t ${
                    isDark ? 'border-white/[0.08]' : 'border-zinc-200/80'
                  }`}
                >
                  {/* Playback / Output Devices */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider opacity-65 flex items-center gap-1.5 px-1">
                      <Volume2 className="w-3 h-3 text-sky-400" />
                      <span>Вывод звука (Динамики / Наушники)</span>
                    </div>
                    {audioOutputs.length === 0 ? (
                      <div className="text-[11px] opacity-55 px-2 py-1">
                        {audioLoading ? 'Поиск устройств вывода…' : 'Нет доступных устройств вывода'}
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                        {audioOutputs.map((dev) => {
                          const isBusy = audioSwitchingId === dev.id;
                          return (
                            <button
                              key={dev.id}
                              type="button"
                              disabled={Boolean(audioSwitchingId)}
                              onClick={() => void handleSelectAudioDevice(dev)}
                              className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-[11.5px] transition cursor-pointer disabled:opacity-60 ${
                                dev.is_default
                                  ? 'bg-sky-500/22 border border-sky-400/40 text-sky-300 font-bold'
                                  : isDark
                                  ? 'bg-white/[0.04] hover:bg-white/[0.10] border border-transparent text-zinc-200'
                                  : 'bg-white/75 hover:bg-white border border-zinc-200/70 text-zinc-800'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {dev.form_factor === 'headphones' || dev.form_factor === 'headset' ? (
                                  <Headphones className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                ) : (
                                  <Speaker className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                )}
                                <span className="truncate">{dev.name}</span>
                              </span>
                              <span className="shrink-0 text-[10px] font-mono">
                                {isBusy ? '…' : dev.is_default ? <Check className="w-3.5 h-3.5 text-sky-400" /> : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Capture / Input Devices (Microphones) */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider opacity-65 flex items-center gap-1.5 px-1">
                      <Mic className="w-3 h-3 text-emerald-400" />
                      <span>Ввод звука (Микрофон)</span>
                    </div>
                    {audioInputs.length === 0 ? (
                      <div className="text-[11px] opacity-55 px-2 py-1">
                        {audioLoading ? 'Поиск микрофонов…' : 'Нет доступных устройств ввода'}
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                        {audioInputs.map((dev) => {
                          const isBusy = audioSwitchingId === dev.id;
                          return (
                            <button
                              key={dev.id}
                              type="button"
                              disabled={Boolean(audioSwitchingId)}
                              onClick={() => void handleSelectAudioDevice(dev)}
                              className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-[11.5px] transition cursor-pointer disabled:opacity-60 ${
                                dev.is_default
                                  ? 'bg-emerald-500/22 border border-emerald-400/40 text-emerald-300 font-bold'
                                  : isDark
                                  ? 'bg-white/[0.04] hover:bg-white/[0.10] border border-transparent text-zinc-200'
                                  : 'bg-white/75 hover:bg-white border border-zinc-200/70 text-zinc-800'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <Mic className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                <span className="truncate">{dev.name}</span>
                              </span>
                              <span className="shrink-0 text-[10px] font-mono">
                                {isBusy ? '…' : dev.is_default ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* 5-Column Grid of Circular Quick Toggles with Labels */}
      <div className="grid grid-cols-5 gap-x-2 gap-y-3 pt-1">
        {toggles.map((b) => {
          const st = getToggleState(b.id);
          return (
            <div
              key={b.id}
              draggable={editMode}
              onDragStart={() => setDragId(b.id)}
              onDragOver={(e) => editMode && e.preventDefault()}
              onDrop={() => handleDropOn(b.id)}
              className="relative flex flex-col items-center gap-1.5"
            >
              <button
                type="button"
                onClick={st.onClick}
                style={{ backgroundColor: st.active ? visual.accentHex : undefined }}
                className={`w-12 h-12 ${shapeCls} flex items-center justify-center transition cursor-pointer ${
                  st.active
                    ? 'text-white shadow-[0_6px_20px_rgba(37,99,235,0.42)]'
                    : isDark
                    ? 'bg-black/60 hover:bg-white/12 text-zinc-200 border border-white/[0.07]'
                    : 'bg-zinc-200 hover:bg-zinc-300 text-zinc-800 border border-zinc-300/60'
                }`}
              >
                {st.icon}
              </button>
              <span className="text-[10px] text-center leading-tight opacity-80 line-clamp-2 max-w-[62px]">
                {b.label}
              </span>
              {editMode && (
                <button
                  type="button"
                  onClick={() => setBlocks((prev) => prev.filter((x) => x.id !== b.id))}
                  className="absolute -top-1 right-0 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center cursor-pointer"
                >
                  –
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Native Windows Notifications Live Card (WinRT UserNotificationListener + WPN + UIA · Luma Liquid Glass) */}
      <div
        className={`rounded-[22px] border p-3 space-y-2 ${
          isDark
            ? 'bg-black/38 border-white/[0.12] shadow-[inset_0_1px_1px_rgba(255,255,255,0.16)]'
            : 'bg-slate-100/85 border-slate-200 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
              <Bell className="w-3.5 h-3.5" />
            </span>
            <span className="text-[12.5px] font-extrabold truncate">Уведомления Windows</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                liveNotifs.length > 0
                  ? 'bg-sky-500 text-white'
                  : isDark
                  ? 'bg-white/10 text-zinc-400'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {liveNotifs.length}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {winrtStatus === 'denied' && (
              <button
                type="button"
                onClick={() => {
                  void fetch('/api/kernel/notifications/request-access',{method:'POST'}).then(async r=>{
                    if(!r.ok)throw Error();
                    const d=await r.json();
                    props.onPushToast('Уведомления Windows',d.settings?'Разрешите доступ в параметрах Windows и вернитесь в Luma.':'Повторно запрошен доступ Windows','info')
                  }).catch(()=>props.onPushToast('Уведомления Windows','Откройте параметры конфиденциальности Windows.','warning'));
                }}
                className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-400 text-[10px] font-bold cursor-pointer hover:bg-amber-500/30"
              >
                Параметры доступа
              </button>
            )}
            {liveNotifs.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllNotifs}
                title="Очистить все уведомления в Luma OS и Windows"
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  isDark ? 'bg-white/10 hover:bg-rose-500/25 hover:text-rose-300' : 'bg-slate-200 hover:bg-rose-100 hover:text-rose-700'
                }`}
              >
                <Trash2 className="w-2.5 h-2.5" /> Очистить
              </button>
            )}
          </div>
        </div>

        {liveNotifs.length === 0 ? (
          <div className="text-[11px] opacity-60 text-center py-2.5">
            Нет новых уведомлений · Перехват Telegram, браузеров и Windows активен (Live)
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5">
            {liveNotifs.slice(0, 12).map((n) => {
              const expanded = Boolean(expandedNotifIds[n.id]);
              const badgeColor =
                n.app_key === 'telegram'
                  ? 'bg-sky-500/22 text-sky-400 border-sky-400/35'
                  : n.app_key === 'discord'
                  ? 'bg-indigo-500/22 text-indigo-400 border-indigo-400/35'
                  : n.app_key === 'whatsapp'
                  ? 'bg-emerald-500/22 text-emerald-400 border-emerald-400/35'
                  : n.app_key === 'browser'
                  ? 'bg-amber-500/22 text-amber-400 border-amber-400/35'
                  : isDark
                  ? 'bg-white/10 text-zinc-300 border-white/15'
                  : 'bg-slate-200 text-slate-700 border-slate-300';
              const iconSrc = n.app_icon || n.avatar_url;
              return (
                <div
                  key={n.id}
                  onClick={() => handleFocusNotifApp(n)}
                  title="Нажмите, чтобы открыть окно приложения"
                  className={`group rounded-2xl border p-2.5 transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.05] hover:bg-white/[0.11] border-white/[0.08]'
                      : 'bg-white hover:bg-sky-50/70 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {iconSrc ? (
                      <img
                        src={iconSrc}
                        alt={n.app}
                        className="w-8 h-8 rounded-xl object-cover shrink-0 border border-white/15"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {(n.app || 'W').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`px-1.5 py-0.2 rounded-md border text-[9.5px] font-bold truncate max-w-[140px] ${badgeColor}`}>
                          {n.app || 'Windows'}
                        </span>
                        <span className="text-[10px] font-mono opacity-55 shrink-0">{n.time}</span>
                      </div>
                      <div className="text-[12px] font-extrabold truncate">{n.sender || n.title}</div>
                      {n.body && (
                        <div
                          onClick={(e) => {
                            if (n.body.length > 75) {
                              e.stopPropagation();
                              setExpandedNotifIds((prev) => ({ ...prev, [n.id]: !prev[n.id] }));
                            }
                          }}
                          className={`text-[11px] opacity-80 leading-snug whitespace-pre-line ${
                            expanded ? '' : 'line-clamp-2'
                          }`}
                        >
                          {n.body}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDismissNotif(e, n)}
                      title="Удалить уведомление (также удаляется в Windows)"
                      className={`p-1 rounded-lg opacity-55 hover:opacity-100 shrink-0 cursor-pointer transition ${
                        isDark ? 'hover:bg-white/15 text-zinc-300' : 'hover:bg-slate-200 text-slate-600'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Slide-out Catalog of Hidden Blocks (+ Добавить блок) */}
      {editMode && catalogOpen && (
        <div className={`p-3 rounded-2xl border space-y-2 ${subSurfaceCls}`}>
          <div className="text-[11px] font-bold opacity-80">Доступные модули</div>
          {hiddenCatalog.length === 0 ? (
            <div className="text-[11px] opacity-55">Все модули уже размещены на панели</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {hiddenCatalog.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBlocks((prev) => [...prev, item])}
                  className={`px-2.5 py-1 rounded-xl hover:bg-sky-500 hover:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                    isDark ? 'bg-white/10' : 'bg-zinc-200'
                  }`}
                >
                  <Plus className="w-3 h-3" /> {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
