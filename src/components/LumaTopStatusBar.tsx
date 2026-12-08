import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Camera,
  MapPin,
  Mic,
  Monitor,
  PhoneIncoming,
  RefreshCw,
  Shield,
  ShieldCheck,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

export type TopStatusBarMode = 'always' | 'hover' | 'hidden';

export interface SensorAppUsage {
  name: string;
  exe?: string;
  pid?: number;
  duration_sec?: number;
  packaged?: boolean;
}

export interface SensorChannelState {
  active: boolean;
  apps: SensorAppUsage[];
  devices: string[];
  summary: string;
}

export interface PrivacySensorsSnapshot {
  ok: boolean;
  microphone: SensorChannelState;
  camera: SensorChannelState;
  location: SensorChannelState;
  bluetooth: SensorChannelState;
  wifi: SensorChannelState;
  updated_at?: string;
}

export interface LumaTopStatusBarProps {
  isDark: boolean;
  visibilityMode?: TopStatusBarMode;
  netDownMbps: number;
  netUpMbps: number;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  vpnConnected: boolean;
  micActive: boolean;
  recordingActive: boolean;
  recordingSeconds: number;
  monitorModeLabel?: string;
  incomingCall?: { contact: string; phone: string } | null;
  onToggleWifi: () => void;
  onToggleBluetooth: () => void;
  onToggleVpn: () => void;
  onStopRecording?: () => void;
  onOpenMonitorSettings: () => void;
  onAnswerCall?: () => void;
  onRejectCall?: () => void;
  onOpenPrivateDesktop?: () => void;
  privateDesktopActive?: boolean;
}

type InspectorTab = 'all' | 'microphone' | 'camera' | 'location' | 'bluetooth' | 'wifi';

function formatTimer(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LumaTopStatusBar: React.FC<LumaTopStatusBarProps> = React.memo(({
  isDark,
  visibilityMode = 'always',
  netDownMbps,
  netUpMbps,
  wifiEnabled,
  bluetoothEnabled,
  vpnConnected,
  micActive,
  recordingActive,
  recordingSeconds,
  monitorModeLabel,
  incomingCall,
  onToggleWifi,
  onToggleBluetooth,
  onToggleVpn,
  onStopRecording,
  onOpenMonitorSettings,
  onAnswerCall,
  onRejectCall,
  privateDesktopActive,
}) => {
  const [micSec, setMicSec] = useState(0);
  const [sensors, setSensors] = useState<PrivacySensorsSnapshot | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('all');
  const [hoverRevealed, setHoverRevealed] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const revealHoverBar = () => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setHoverRevealed(true);
  };

  const scheduleHideHoverBar = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setHoverRevealed(false);
    }, 450);
  };

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const pollSensors = async () => {
    if (visibilityMode === 'hidden') return;
    try {
      const r = await fetch('/api/kernel/system/privacy-sensors');
      if (r.ok) {
        const d = await r.json();
        if (d?.ok) setSensors(d);
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void pollSensors();
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void pollSensors();
    }, inspectorOpen ? 1800 : 4500);
    return () => window.clearInterval(id);
  }, [inspectorOpen]);

  const realMicActive = Boolean(sensors?.microphone?.active) && micActive;
  const realCamActive = Boolean(sensors?.camera?.active);
  const realLocActive = Boolean(sensors?.location?.active);

  useEffect(() => {
    if (!realMicActive) {
      setMicSec(0);
      return;
    }
    const id = window.setInterval(() => setMicSec((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [realMicActive]);

  // Close popover when clicking anywhere on desktop
  useEffect(() => {
    if (!inspectorOpen) return;
    const onDocClick = () => setInspectorOpen(false);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [inspectorOpen]);

  const openSensorTab = (tab: InspectorTab, e: React.MouseEvent) => {
    e.stopPropagation();
    if (inspectorOpen && inspectorTab === tab) {
      setInspectorOpen(false);
    } else {
      setInspectorTab(tab);
      setInspectorOpen(true);
      void pollSensors();
    }
  };

  const barCls = isDark
    ? 'bg-black/72 border-white/[0.08] text-zinc-100'
    : 'bg-white/85 border-zinc-900/[0.10] text-zinc-900';

  const popCls = isDark
    ? 'bg-[#0b1222]/92 border-white/18 text-zinc-100 shadow-[0_26px_70px_rgba(0,0,0,0.72),inset_0_1px_1px_rgba(255,255,255,0.22)]'
    : 'bg-white/94 border-slate-300/90 text-slate-900 shadow-[0_22px_60px_rgba(15,23,42,0.22),inset_0_1px_1px_rgba(255,255,255,0.95)]';

  const cardSubCls = isDark ? 'bg-white/[0.05] border-white/[0.09]' : 'bg-slate-100/90 border-slate-200';

  const renderChannelCard = (
    key: InspectorTab,
    title: string,
    icon: React.ReactNode,
    ch: SensorChannelState | undefined,
    accent: string,
    actionBtn?: React.ReactNode
  ) => {
    if (inspectorTab !== 'all' && inspectorTab !== key) return null;
    const active = Boolean(ch?.active);
    const apps = ch?.apps || [];
    const devs = ch?.devices || [];
    return (
      <div key={key} className={`rounded-2xl border p-3 space-y-2 ${cardSubCls}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${accent}`}>
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-[12px] font-bold flex items-center gap-1.5">
                <span>{title}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : isDark
                      ? 'bg-white/10 text-zinc-400'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {active ? 'Активно сейчас' : 'Не используется'}
                </span>
              </div>
              <div className="text-[10.5px] opacity-70 truncate">{ch?.summary || 'Нет активных процессов'}</div>
            </div>
          </div>
          {actionBtn}
        </div>

        {apps.length > 0 ? (
          <div className="space-y-1 pt-0.5">
            {apps.map((a, idx) => (
              <div
                key={`${a.name}_${idx}`}
                className={`px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-[11px] ${
                  isDark ? 'bg-black/35' : 'bg-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold truncate">{a.name}</div>
                  {a.exe && (
                    <div className="text-[10px] font-mono opacity-60 truncate">
                      {a.exe}
                      {a.pid ? ` · PID ${a.pid}` : ''}
                    </div>
                  )}
                </div>
                {typeof a.duration_sec === 'number' && a.duration_sec > 0 && (
                  <span className="text-[10px] font-mono text-sky-400 shrink-0">
                    {formatTimer(a.duration_sec)}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[10.5px] opacity-55 px-1">Сейчас ни одно приложение не использует {title.toLowerCase()}.</div>
        )}

        {devs.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {devs.map((d, i) => (
              <span
                key={`${d}_${i}`}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-mono ${
                  isDark ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-100 text-sky-800'
                }`}
              >
                {d}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (visibilityMode === 'hidden') {
    return null;
  }

  const isHoverMode = visibilityMode === 'hover';
  const barShown = !isHoverMode || hoverRevealed || inspectorOpen || Boolean(incomingCall) || recordingActive;

  return (
    <>
      {/* In hover mode, place invisible top-edge hover strips on LEFT and RIGHT edges (leaving center 280px open for Dynamic Island 2.0!) */}
      {isHoverMode && !barShown && (
        <>
          <div
            onMouseEnter={revealHoverBar}
            style={{ width: 'calc(50% - 140px)' }}
            className="fixed top-0 left-0 h-2.5 z-[430] pointer-events-auto"
          />
          <div
            onMouseEnter={revealHoverBar}
            style={{ width: 'calc(50% - 140px)' }}
            className="fixed top-0 right-0 h-2.5 z-[430] pointer-events-auto"
          />
        </>
      )}

      <div
        style={{
          backdropFilter: 'blur(20px) saturate(160%)',
          transform: barShown ? 'translate3d(0, 0, 0)' : 'translate3d(0, -105%, 0)',
          opacity: barShown ? 1 : 0,
        }}
        onMouseEnter={isHoverMode ? revealHoverBar : undefined}
        onMouseLeave={isHoverMode ? scheduleHideHoverBar : undefined}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        className={`fixed top-0 left-0 right-0 h-8 z-[420] border-b px-3 flex items-center justify-between text-[11px] select-none transition-[transform,opacity,background-color] duration-200 ease-out ${
          barShown ? 'pointer-events-auto' : 'pointer-events-none'
        } ${barCls}`}
      >
      {/* Left: STRICTLY HIDE Mic when unused! Only show live active Privacy Pills (Mic / Cam / GPS / Recording) */}
      <div className="flex items-center gap-1.5 min-w-0">
        {recordingActive ? (
          <button
            type="button"
            onClick={onStopRecording}
            title="Нажмите, чтобы остановить запись экрана"
            className="px-2.5 py-0.5 rounded-full border bg-rose-600/90 border-rose-400/50 text-white flex items-center gap-1.5 text-[10.5px] font-semibold shadow-sm cursor-pointer"
          >
            <Video className="w-3 h-3" />
            <span>Запись экрана</span>
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span className="font-mono tabular-nums">{formatTimer(recordingSeconds)}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 font-semibold tracking-tight opacity-85">
            <span
              style={{ backgroundColor: 'var(--luma-accent)' }}
              className="w-2 h-2 rounded-full shadow-[0_0_8px_var(--luma-accent)]"
            />
            <span>Luma OS 2.0</span>
          </div>
        )}

        {/* Active Microphone Capsule — ONLY visible when an actual running Windows app is recording! */}
        {realMicActive && (
          <button
            type="button"
            onClick={(e) => openSensorTab('microphone', e)}
            title="Нажмите, чтобы увидеть, какое приложение использует микрофон"
            className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-300 flex items-center gap-1 text-[10.5px] font-bold cursor-pointer hover:bg-amber-500/30 transition"
          >
            <Mic className="w-3 h-3 text-amber-400" />
            <span className="max-w-[110px] truncate">{sensors?.microphone?.apps?.[0]?.name || 'Микрофон'}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="font-mono tabular-nums">{formatTimer(micSec)}</span>
          </button>
        )}

        {/* Active Camera Capsule — ONLY visible when an app uses webcam */}
        {realCamActive && (
          <button
            type="button"
            onClick={(e) => openSensorTab('camera', e)}
            title="Нажмите, чтобы увидеть, какое приложение использует камеру"
            className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 flex items-center gap-1 text-[10.5px] font-bold cursor-pointer hover:bg-emerald-500/30 transition"
          >
            <Camera className="w-3 h-3" />
            <span className="max-w-[95px] truncate">{sensors?.camera?.apps?.[0]?.name || 'Камера'}</span>
          </button>
        )}

        {/* Active GPS/Location Capsule — ONLY visible when an app queries location */}
        {realLocActive && (
          <button
            type="button"
            onClick={(e) => openSensorTab('location', e)}
            title="Нажмите, чтобы увидеть, какое приложение использует геолокацию (GPS)"
            className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/45 text-sky-300 flex items-center gap-1 text-[10.5px] font-bold cursor-pointer hover:bg-sky-500/30 transition"
          >
            <MapPin className="w-3 h-3" />
            <span className="max-w-[95px] truncate">{sensors?.location?.apps?.[0]?.name || 'GPS'}</span>
          </button>
        )}

        {privateDesktopActive && (
          <span
            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
              isDark
                ? 'bg-violet-500/20 border-violet-400/40 text-violet-300'
                : 'bg-violet-500/15 border-violet-500/35 text-violet-700'
            }`}
          >
            Приватный стол
          </span>
        )}
      </div>

      {/* Center: Incoming Call Interactive Capsule */}
      {incomingCall && (
        <div className="px-2.5 py-0.5 rounded-full bg-emerald-600/95 text-white flex items-center gap-2 shadow-lg animate-pulse">
          <PhoneIncoming className="w-3.5 h-3.5" />
          <span className="font-bold truncate max-w-[160px]">{incomingCall.contact}</span>
          <button
            type="button"
            onClick={onAnswerCall}
            className="px-2 py-0.2 rounded-full bg-white text-emerald-700 text-[10px] font-black cursor-pointer hover:bg-emerald-50"
          >
            Принять
          </button>
          <button
            type="button"
            onClick={onRejectCall}
            className="px-2 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black cursor-pointer hover:bg-rose-600"
          >
            Откл.
          </button>
        </div>
      )}

      {/* Right: Live Network Speed + Clickable Hardware/Privacy Sensor Inspector Badges */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          title="Текущая скорость сети в реальном времени"
          className={`hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[10.5px] tabular-nums ${
            isDark ? 'bg-white/[0.06] text-zinc-200' : 'bg-black/[0.06] text-zinc-800'
          }`}
        >
          <span className={isDark ? 'text-sky-400' : 'text-sky-600'}>↓ {netDownMbps.toFixed(1)}</span>
          <span className="opacity-35">·</span>
          <span className={isDark ? 'text-emerald-400' : 'text-emerald-600'}>↑ {netUpMbps.toFixed(1)} Мбит/с</span>
        </div>

        {/* Clickable Privacy / Sensors Inspector Button (Mic, Camera, GPS, BT, Wi-Fi usage right now!) */}
        <button
          type="button"
          onClick={(e) => openSensorTab('all', e)}
          title="Монитор датчиков: кто сейчас использует микрофон, камеру, GPS, Bluetooth и Wi-Fi"
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            inspectorOpen
              ? 'bg-sky-500 text-white shadow'
              : isDark
              ? 'bg-white/[0.06] hover:bg-white/12 text-zinc-200 border border-white/10'
              : 'bg-black/[0.06] hover:bg-black/10 text-zinc-800 border border-black/10'
          }`}
        >
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          <span className="hidden md:inline">Датчики</span>
        </button>

        {/* Clickable GPS/Location Sensor Badge */}
        <button
          type="button"
          onClick={(e) => openSensorTab('location', e)}
          title="Геолокация / GPS — нажмите, чтобы посмотреть активные приложения"
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            realLocActive
              ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
              : isDark
              ? 'bg-white/[0.05] text-zinc-300 hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-700 hover:bg-black/10'
          }`}
        >
          <MapPin className="w-3 h-3" />
          <span className="hidden xl:inline">GPS</span>
        </button>

        {/* Clickable Wi-Fi Badge (Click -> inspect SSID/adapter & quick toggle) */}
        <button
          type="button"
          onClick={(e) => openSensorTab('wifi', e)}
          onDoubleClick={onToggleWifi}
          title="Wi-Fi — нажмите для деталей подключения и управления"
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            wifiEnabled
              ? isDark
                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35 hover:bg-sky-500/30'
                : 'bg-sky-500/15 text-sky-700 border border-sky-500/35 hover:bg-sky-500/25'
              : isDark
              ? 'bg-white/[0.05] text-zinc-400 border border-transparent hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-600 border border-transparent hover:bg-black/10'
          }`}
        >
          {wifiEnabled ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          <span className="hidden md:inline">Wi-Fi</span>
        </button>

        {/* Clickable Bluetooth Badge (Click -> see exact connected BT devices!) */}
        <button
          type="button"
          onClick={(e) => openSensorTab('bluetooth', e)}
          onDoubleClick={onToggleBluetooth}
          title="Bluetooth — нажмите, чтобы увидеть подключённые устройства"
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            bluetoothEnabled
              ? isDark
                ? 'bg-blue-500/20 text-blue-300 border border-blue-400/35 hover:bg-blue-500/30'
                : 'bg-blue-500/15 text-blue-700 border border-blue-500/35 hover:bg-blue-500/25'
              : isDark
              ? 'bg-white/[0.05] text-zinc-400 border border-transparent hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-600 border border-transparent hover:bg-black/10'
          }`}
        >
          <Bluetooth className="w-3 h-3" />
          <span className="hidden md:inline">BT</span>
        </button>

        <button
          type="button"
          onClick={onToggleVpn}
          title={vpnConnected ? 'Luma VPN защищён (нажмите для отключения)' : 'Включить Luma VPN'}
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            vpnConnected
              ? isDark
                ? 'bg-emerald-500/22 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/32'
                : 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/35 hover:bg-emerald-500/25'
              : isDark
              ? 'bg-white/[0.05] text-zinc-400 border border-transparent hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-600 border border-transparent hover:bg-black/10'
          }`}
        >
          <Shield className="w-3 h-3" />
          <span>Luma VPN</span>
        </button>

        {monitorModeLabel && (
          <button
            type="button"
            onClick={onOpenMonitorSettings}
            title="Настройка нескольких мониторов"
            className={`hidden lg:flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer ${
              isDark ? 'bg-white/[0.05] hover:bg-white/10 text-zinc-300' : 'bg-black/[0.06] hover:bg-black/10 text-zinc-700'
            }`}
          >
            <Monitor className="w-3 h-3 text-sky-500" />
            <span>{monitorModeLabel}</span>
          </button>
        )}
      </div>

      {/* 3D Liquid Glass Live Hardware & Privacy Sensor Inspector Popover */}
      {inspectorOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setInspectorOpen(false);
          }}
          style={{ backdropFilter: 'blur(30px) saturate(185%)', WebkitBackdropFilter: 'blur(30px) saturate(185%)' }}
          className={`fixed top-10 right-3 z-[9650] w-[370px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-96px)] overflow-y-auto rounded-[26px] border p-3.5 space-y-2.5 luma-animate-in ${popCls}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-extrabold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                Монитор датчиков и устройств
              </div>
              <div className="text-[10px] opacity-65">
                Кто использует микрофон, камеру, GPS, Bluetooth и Wi-Fi прямо сейчас
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void pollSensors()}
                title="Обновить"
                className={`p-1.5 rounded-xl cursor-pointer ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                className={`p-1.5 rounded-xl cursor-pointer ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['all', 'Все'],
                ['microphone', 'Микрофон'],
                ['camera', 'Камера'],
                ['location', 'GPS'],
                ['bluetooth', 'Bluetooth'],
                ['wifi', 'Wi-Fi'],
              ] as [InspectorTab, string][]
            ).map(([tId, lbl]) => (
              <button
                key={tId}
                type="button"
                onClick={() => setInspectorTab(tId)}
                className={`px-2.5 py-1 rounded-xl text-[10.5px] font-bold cursor-pointer transition ${
                  inspectorTab === tId
                    ? 'bg-sky-500 text-white'
                    : isDark
                    ? 'bg-white/[0.06] hover:bg-white/12 text-zinc-300'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {renderChannelCard(
              'microphone',
              'Микрофон',
              <Mic className="w-3.5 h-3.5 text-amber-400" />,
              sensors?.microphone,
              'bg-amber-500/20'
            )}
            {renderChannelCard(
              'camera',
              'Веб-камера',
              <Camera className="w-3.5 h-3.5 text-emerald-400" />,
              sensors?.camera,
              'bg-emerald-500/20'
            )}
            {renderChannelCard(
              'location',
              'GPS / Геолокация',
              <MapPin className="w-3.5 h-3.5 text-sky-400" />,
              sensors?.location,
              'bg-sky-500/20'
            )}
            {renderChannelCard(
              'bluetooth',
              'Bluetooth',
              <Bluetooth className="w-3.5 h-3.5 text-blue-400" />,
              sensors?.bluetooth,
              'bg-blue-500/20',
              <button
                type="button"
                onClick={onToggleBluetooth}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                  bluetoothEnabled ? 'bg-blue-600 text-white' : isDark ? 'bg-white/10 text-zinc-300' : 'bg-slate-200 text-slate-800'
                }`}
              >
                {bluetoothEnabled ? 'Вкл' : 'Выкл'}
              </button>
            )}
            {renderChannelCard(
              'wifi',
              'Wi-Fi',
              <Wifi className="w-3.5 h-3.5 text-cyan-400" />,
              sensors?.wifi,
              'bg-cyan-500/20',
              <button
                type="button"
                onClick={onToggleWifi}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                  wifiEnabled ? 'bg-sky-600 text-white' : isDark ? 'bg-white/10 text-zinc-300' : 'bg-slate-200 text-slate-800'
                }`}
              >
                {wifiEnabled ? 'Вкл' : 'Выкл'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
    </>
  );
});
