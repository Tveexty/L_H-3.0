import React, { useEffect, useState } from 'react';
import {
  Bluetooth,
  Mic,
  Monitor,
  PhoneIncoming,
  Shield,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';

export interface LumaTopStatusBarProps {
  isDark: boolean;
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

function formatTimer(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LumaTopStatusBar: React.FC<LumaTopStatusBarProps> = React.memo(({
  isDark,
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

  useEffect(() => {
    if (!micActive) {
      setMicSec(0);
      return;
    }
    const id = window.setInterval(() => setMicSec((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [micActive]);

  const barCls = isDark
    ? 'bg-black/70 border-white/[0.08] text-zinc-100'
    : 'bg-white/75 border-zinc-900/[0.08] text-zinc-900';

  return (
    <div
      style={{ backdropFilter: 'blur(20px) saturate(160%)' }}
      className={`fixed top-0 left-0 right-0 h-8 z-[420] border-b px-3 flex items-center justify-between text-[11px] select-none transition-colors ${barCls}`}
    >
      {/* Left: Active Mic / Screen Recording Capsule + Private Desktop Badge */}
      <div className="flex items-center gap-2 min-w-0">
        {(micActive || recordingActive) ? (
          <button
            type="button"
            onClick={onStopRecording}
            title="Нажмите, чтобы остановить запись / микрофон"
            className="px-2.5 py-0.5 rounded-full bg-zinc-900/90 border border-white/15 text-white flex items-center gap-1.5 text-[10.5px] font-semibold shadow-sm cursor-pointer hover:bg-zinc-800 transition"
          >
            {recordingActive ? (
              <Video className="w-3 h-3 text-rose-400" />
            ) : (
              <Mic className="w-3 h-3 text-sky-400" />
            )}
            <span>{recordingActive ? 'Запись экрана' : 'Микрофон'}</span>
            <span className="opacity-35">|</span>
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span className="font-mono tabular-nums">
              {formatTimer(recordingActive ? recordingSeconds : micSec)}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 font-semibold tracking-tight opacity-85">
            <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
            <span>Luma OS 2.0</span>
          </div>
        )}

        {privateDesktopActive && (
          <span className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-300 text-[10px] font-bold">
            Приватный стол
          </span>
        )}
      </div>

      {/* Center: Incoming Call Interactive Capsule (if phone ringing) */}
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

      {/* Right: Live Network Speed + Quick Interactive Toggles (Wi-Fi / Bluetooth / Luma VPN) + Monitors */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Live Network Speed */}
        <div
          title="Текущая скорость сети в реальном времени"
          className={`hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[10.5px] tabular-nums ${
            isDark ? 'bg-white/[0.06] text-zinc-200' : 'bg-black/[0.05] text-zinc-800'
          }`}
        >
          <span className="text-sky-400">↓ {netDownMbps.toFixed(1)}</span>
          <span className="opacity-35">·</span>
          <span className="text-emerald-400">↑ {netUpMbps.toFixed(1)} Мбит/с</span>
        </div>

        {/* Interactive Wi-Fi Mini Toggle */}
        <button
          type="button"
          onClick={onToggleWifi}
          title={wifiEnabled ? 'Wi-Fi включён (нажмите для отключения)' : 'Wi-Fi выключен (нажмите для включения)'}
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            wifiEnabled
              ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35 hover:bg-sky-500/30'
              : isDark
              ? 'bg-white/[0.05] text-zinc-400 border border-transparent hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-500 border border-transparent hover:bg-black/10'
          }`}
        >
          {wifiEnabled ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          <span className="hidden md:inline">Wi-Fi</span>
        </button>

        {/* Interactive Bluetooth Mini Toggle */}
        <button
          type="button"
          onClick={onToggleBluetooth}
          title={bluetoothEnabled ? 'Bluetooth включён' : 'Bluetooth выключен'}
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            bluetoothEnabled
              ? 'bg-blue-500/20 text-blue-300 border border-blue-400/35 hover:bg-blue-500/30'
              : isDark
              ? 'bg-white/[0.05] text-zinc-400 border border-transparent hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-500 border border-transparent hover:bg-black/10'
          }`}
        >
          <Bluetooth className="w-3 h-3" />
          <span className="hidden md:inline">BT</span>
        </button>

        {/* Interactive Internet / Luma VPN Mini Toggle */}
        <button
          type="button"
          onClick={onToggleVpn}
          title={vpnConnected ? 'Luma VPN защищён (нажмите для отключения)' : 'Включить Luma VPN'}
          className={`px-2 py-0.5 rounded-full flex items-center gap-1 text-[10.5px] font-semibold transition cursor-pointer ${
            vpnConnected
              ? 'bg-emerald-500/22 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/32'
              : isDark
              ? 'bg-white/[0.05] text-zinc-400 border border-transparent hover:bg-white/10'
              : 'bg-black/[0.05] text-zinc-500 border border-transparent hover:bg-black/10'
          }`}
        >
          <Shield className="w-3 h-3" />
          <span>Luma VPN</span>
        </button>

        {/* Multi-Monitor Mode Quick Pill */}
        {monitorModeLabel && (
          <button
            type="button"
            onClick={onOpenMonitorSettings}
            title="Настройка нескольких мониторов"
            className={`hidden lg:flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition cursor-pointer ${
              isDark ? 'bg-white/[0.05] hover:bg-white/10 text-zinc-300' : 'bg-black/[0.05] hover:bg-black/10 text-zinc-700'
            }`}
          >
            <Monitor className="w-3 h-3 text-sky-400" />
            <span>{monitorModeLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
});
