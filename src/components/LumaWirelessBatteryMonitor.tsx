import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bluetooth,
  Check,
  Copy,
  Edit3,
  Gamepad2,
  Headphones,
  Keyboard,
  Mouse,
  Pin,
  PinOff,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
  Zap,
} from 'lucide-react';

// ==================== LUMA OS BETA H26.12.5: WIRELESS DEVICE BATTERY MONITOR ====================
// Inspired by ZGMFX01A/Wireless-Device-Battery-Monitor:
// - Taskbar multi-style indicator (Capsule / Vertical / Number / Circle) + Priority + Stacked/Inline layout
// - Glass Flyout Panel with live 2.4GHz HID & Bluetooth devices, honest "Unknown" state (never 0%),
//   "Прежние показания" (Held / anomaly-filtered badge), sleeping/offline state, custom alias/icon/color,
//   and interactive 24h / 7d SVG Battery History Chart!
// - Full Settings Panel: Recognition Modes (Normal / Compatible / Read-only Probe Unknown), Polling & Rescan
//   intervals, Low-Battery hysteresis threshold, Floating Bluetooth Pill toggle, and Redacted Diagnostics export!

export type WirelessIndicatorStyle = 'capsule' | 'vertical' | 'number' | 'circle';
export type WirelessDisplayPriority = 'mouse' | 'keyboard' | 'bluetooth' | 'headset' | 'lowest';
export type WirelessDeviceIconKind = 'mouse' | 'keyboard' | 'headset' | 'gamepad' | 'bluetooth' | 'receiver24g';

export interface WirelessMonitorDevice {
  id: string;
  raw_name: string;
  display_name: string;
  alias?: string;
  category: WirelessDeviceIconKind;
  icon: WirelessDeviceIconKind;
  custom_icon?: string;
  custom_color?: string;
  connection: string;
  transport: string;
  source: string;
  vendor_id?: string;
  product_id?: string;
  manufacturer?: string;
  percentage: number; // -1 when unknown (NEVER faked as 0%)
  percentage_known: boolean;
  charging_state: 'discharging' | 'charging' | 'full' | 'unknown';
  online: boolean;
  held: boolean;
  held_reason?: string;
  compatible_inferred?: boolean;
  taskbar_pinned: boolean;
  low_alert_active: boolean;
  last_updated_at: string;
  last_reliable_at?: string;
}

export interface WirelessMonitorPrefs {
  indicator_style: WirelessIndicatorStyle;
  display_priority: WirelessDisplayPriority;
  taskbar_layout: 'inline' | 'stacked';
  taskbar_position: 'tray_left' | 'taskbar_left';
  recognition_mode: 'normal' | 'compatible';
  probe_unknown_devices: boolean;
  poll_interval_secs: number;
  rescan_interval_secs: number;
  low_battery_threshold: number;
  history_retention_days: number;
  show_floating_pill: boolean;
  show_taskbar_widget: boolean;
  device_overrides: Record<
    string,
    {
      alias?: string;
      custom_icon?: string;
      custom_color?: string;
      taskbar_pinned: boolean;
      hidden?: boolean;
    }
  >;
}

export interface WirelessHistoryPoint {
  ts: number;
  device_id: string;
  pct: number;
  charging: boolean;
  online: boolean;
  gap?: boolean;
}

export const DEFAULT_WIRELESS_MONITOR_PREFS: WirelessMonitorPrefs = {
  indicator_style: 'capsule',
  display_priority: 'lowest',
  taskbar_layout: 'inline',
  taskbar_position: 'tray_left',
  recognition_mode: 'normal',
  probe_unknown_devices: false,
  poll_interval_secs: 30,
  rescan_interval_secs: 300,
  low_battery_threshold: 20,
  history_retention_days: 7,
  show_floating_pill: true,
  show_taskbar_widget: true,
  device_overrides: {},
};

const ICON_OPTIONS: { id: WirelessDeviceIconKind; label: string }[] = [
  { id: 'mouse', label: 'Мышь' },
  { id: 'keyboard', label: 'Клавиатура' },
  { id: 'headset', label: 'Наушники' },
  { id: 'gamepad', label: 'Геймпад' },
  { id: 'bluetooth', label: 'Bluetooth' },
  { id: 'receiver24g', label: '2.4G' },
];

const COLOR_SWATCHES = ['', '#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#f43f5e', '#ec4899'];

export function semanticBatteryColor(pct: number, known: boolean, charging: string, customColor?: string): string {
  if (customColor && /^#[0-9A-Fa-f]{6}$/.test(customColor)) return customColor;
  if (!known) return '#94a3b8';
  if (charging === 'charging' || charging === 'full') return '#10b981';
  if (pct <= 15) return '#f43f5e';
  if (pct <= 35) return '#f59e0b';
  return '#10b981';
}

export function renderCategoryGlyph(icon: string, className = 'w-3.5 h-3.5', color?: string): React.ReactNode {
  const style = color ? { color } : undefined;
  switch (icon) {
    case 'mouse':
      return <Mouse className={className} style={style} />;
    case 'keyboard':
      return <Keyboard className={className} style={style} />;
    case 'headset':
    case 'headphones':
      return <Headphones className={className} style={style} />;
    case 'gamepad':
      return <Gamepad2 className={className} style={style} />;
    case 'bluetooth':
      return <Bluetooth className={className} style={style} />;
    default:
      return <Radio className={className} style={style} />;
  }
}

export function pickPrimaryMonitorDevice(
  devices: WirelessMonitorDevice[],
  priority: WirelessDisplayPriority
): WirelessMonitorDevice | null {
  const online = devices.filter((d) => d.online);
  const pool = online.length > 0 ? online : devices;
  if (pool.length === 0) return null;

  if (priority === 'lowest') {
    const withPct = pool.filter((d) => d.percentage_known);
    if (withPct.length > 0) {
      return [...withPct].sort((a, b) => a.percentage - b.percentage)[0];
    }
    return pool[0];
  }

  const wanted = pool.filter((d) => {
    if (priority === 'bluetooth') return d.connection.toLowerCase().includes('bluetooth') || d.icon === 'bluetooth';
    return d.category === priority || d.icon === priority;
  });
  if (wanted.length > 0) {
    const known = wanted.find((d) => d.percentage_known);
    return known || wanted[0];
  }
  const knownAny = pool.find((d) => d.percentage_known);
  return knownAny || pool[0];
}

// ==================== SHARED LIVE MONITOR HOOK ====================
export function useWirelessBatteryMonitor(
  onLowBatteryAlert?: (title: string, msg: string) => void,
  onFloatingPillSync?: (visible: boolean) => void
) {
  const [devices, setDevices] = useState<WirelessMonitorDevice[]>([]);
  const [prefs, setPrefs] = useState<WirelessMonitorPrefs>(DEFAULT_WIRELESS_MONITOR_PREFS);
  const [updatedAt, setUpdatedAt] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  const fetchState = useCallback(
    async (opts?: { refresh?: boolean; rescan?: boolean; ackAlerts?: boolean }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (opts?.refresh) params.set('refresh', '1');
        if (opts?.rescan) params.set('rescan', '1');
        if (opts?.ackAlerts !== false) params.set('ack_alerts', '1');
        const qs = params.toString();
        const r = await fetch(`/api/kernel/wireless-monitor/state${qs ? `?${qs}` : ''}`);
        if (!r.ok) return;
        const d = await r.json();
        if (Array.isArray(d?.devices)) setDevices(d.devices);
        if (d?.prefs) {
          setPrefs({ ...DEFAULT_WIRELESS_MONITOR_PREFS, ...d.prefs });
          if (typeof d.prefs.show_floating_pill === 'boolean') {
            onFloatingPillSync?.(d.prefs.show_floating_pill);
          }
        }
        if (typeof d?.updated_at === 'string') setUpdatedAt(d.updated_at);
        if (Array.isArray(d?.low_alerts) && d.low_alerts.length > 0 && onLowBatteryAlert) {
          for (const al of d.low_alerts) {
            onLowBatteryAlert(
              `Низкий заряд: ${al.display_name}`,
              `Осталось ${al.percentage}% (порог ${al.threshold}%). Подключите зарядку.`
            );
          }
        }
      } catch {
        // offline
      } finally {
        setLoading(false);
      }
    },
    [onLowBatteryAlert, onFloatingPillSync]
  );

  const updatePrefs = useCallback(
    async (patch: Partial<WirelessMonitorPrefs>) => {
      setPrefs((prev) => ({ ...prev, ...patch }));
      if (typeof patch.show_floating_pill === 'boolean') {
        onFloatingPillSync?.(patch.show_floating_pill);
      }
      try {
        const r = await fetch('/api/kernel/wireless-monitor/prefs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (r.ok) {
          const d = await r.json();
          if (d?.prefs) setPrefs({ ...DEFAULT_WIRELESS_MONITOR_PREFS, ...d.prefs });
          if (Array.isArray(d?.devices)) setDevices(d.devices);
        }
      } catch {
        // offline
      }
      window.dispatchEvent(new CustomEvent('luma-wireless-monitor-updated'));
    },
    [onFloatingPillSync]
  );

  const updateDevice = useCallback(
    async (payload: {
      id: string;
      alias?: string;
      custom_icon?: string;
      custom_color?: string;
      taskbar_pinned?: boolean;
      forget?: boolean;
    }) => {
      try {
        const r = await fetch('/api/kernel/wireless-monitor/device', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (r.ok) {
          const d = await r.json();
          if (Array.isArray(d?.devices)) setDevices(d.devices);
          if (d?.prefs) setPrefs({ ...DEFAULT_WIRELESS_MONITOR_PREFS, ...d.prefs });
        }
      } catch {
        // offline
      }
      window.dispatchEvent(new CustomEvent('luma-wireless-monitor-updated'));
    },
    []
  );

  useEffect(() => {
    void fetchState({ refresh: false, ackAlerts: true });
    const onExternalSync = () => void fetchState({ refresh: false, ackAlerts: false });
    window.addEventListener('luma-wireless-monitor-updated', onExternalSync);
    return () => window.removeEventListener('luma-wireless-monitor-updated', onExternalSync);
  }, [fetchState]);

  useEffect(() => {
    const ms = Math.max(5000, (prefs.poll_interval_secs || 30) * 1000);
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchState({ refresh: false, ackAlerts: true });
    }, ms);
    return () => window.clearInterval(id);
  }, [prefs.poll_interval_secs, fetchState]);

  return { devices, prefs, updatedAt, loading, fetchState, updatePrefs, updateDevice };
}

// ==================== 1. TASKBAR MULTI-STYLE INDICATOR (CAPSULE / VERTICAL / NUMBER / CIRCLE) ====================
interface WirelessTaskbarIndicatorProps {
  devices: WirelessMonitorDevice[];
  prefs: WirelessMonitorPrefs;
  isPixel?: boolean;
  btnCls: string;
  active: boolean;
  onClick: () => void;
}

export const WirelessTaskbarIndicator: React.FC<WirelessTaskbarIndicatorProps> = ({
  devices,
  prefs,
  isPixel = false,
  btnCls,
  active,
  onClick,
}) => {
  if (!prefs.show_taskbar_widget) return null;

  const pinned = devices.filter((d) => d.taskbar_pinned);
  const shownList =
    pinned.length > 0
      ? pinned.slice(0, 3)
      : (() => {
          const primary = pickPrimaryMonitorDevice(devices, prefs.display_priority);
          return primary ? [primary] : [];
        })();

  if (shownList.length === 0) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Монитор батарей беспроводных устройств (2.4GHz / Bluetooth)"
        className={`hidden md:flex items-center gap-1.5 px-2 h-8 ${isPixel ? 'rounded-full' : 'rounded-xl'} border text-[11px] font-mono cursor-pointer shrink-0 transition ${
          active ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)]' : btnCls
        }`}
      >
        <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
      </button>
    );
  }

  const renderSingleDevice = (dev: WirelessMonitorDevice) => {
    const pct = dev.percentage_known ? Math.max(0, Math.min(100, dev.percentage)) : 0;
    const color = semanticBatteryColor(dev.percentage, dev.percentage_known, dev.charging_state, dev.custom_color);
    const isChg = dev.charging_state === 'charging';
    const pctText = dev.percentage_known ? `${pct}%` : '—';

    if (prefs.indicator_style === 'circle') {
      const r = 9;
      const circ = 2 * Math.PI * r;
      const offset = dev.percentage_known ? circ * (1 - pct / 100) : circ;
      return (
        <div key={dev.id} className="flex items-center gap-1">
          <div className="relative w-6 h-6 flex items-center justify-center shrink-0">
            <svg width="24" height="24" viewBox="0 0 24 24" className="-rotate-90">
              <circle cx="12" cy="12" r={r} fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="2.4" />
              <circle
                cx="12"
                cy="12"
                r={r}
                fill="none"
                stroke={color}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center">
              {renderCategoryGlyph(dev.icon, 'w-2.5 h-2.5', color)}
            </span>
          </div>
          {prefs.taskbar_layout === 'stacked' ? (
            <div className="flex flex-col leading-none text-left">
              <span className="text-[9px] opacity-70 max-w-[54px] truncate">{dev.display_name}</span>
              <span className="text-[10px] font-bold" style={{ color }}>
                {pctText}
                {isChg ? '⚡' : ''}
              </span>
            </div>
          ) : (
            <span className="text-[10.5px] font-bold" style={{ color }}>
              {pctText}
              {isChg ? '⚡' : ''}
            </span>
          )}
        </div>
      );
    }

    if (prefs.indicator_style === 'vertical') {
      return (
        <div key={dev.id} className="flex items-center gap-1.5">
          <div className="flex flex-col items-center">
            <div className="w-1.5 h-[2px] rounded-t-sm bg-current opacity-50" />
            <div className="w-3 h-4 rounded-[3px] border border-current/35 p-[1px] flex items-end overflow-hidden">
              <div
                className="w-full rounded-[1px] transition-all"
                style={{ height: dev.percentage_known ? `${Math.max(12, pct)}%` : '0%', backgroundColor: color }}
              />
            </div>
          </div>
          {prefs.taskbar_layout === 'stacked' ? (
            <div className="flex flex-col leading-none text-left">
              <span className="text-[8.5px] opacity-65 max-w-[54px] truncate">{dev.display_name}</span>
              <span className="text-[10px] font-bold" style={{ color }}>
                {pctText}
                {isChg ? '⚡' : ''}
              </span>
            </div>
          ) : (
            <span className="text-[10.5px] font-bold" style={{ color }}>
              {pctText}
              {isChg ? '⚡' : ''}
            </span>
          )}
        </div>
      );
    }

    if (prefs.indicator_style === 'number') {
      return (
        <div key={dev.id} className="flex items-center gap-1">
          {renderCategoryGlyph(dev.icon, 'w-3 h-3 shrink-0', color)}
          <span className="text-[11px] font-black tabular-nums" style={{ color }}>
            {pctText}
            {isChg ? '⚡' : ''}
          </span>
        </div>
      );
    }

    // Default: 'capsule'
    return (
      <div key={dev.id} className="flex items-center gap-1.5">
        {renderCategoryGlyph(dev.icon, 'w-3.5 h-3.5 shrink-0', color)}
        {prefs.taskbar_layout === 'stacked' ? (
          <div className="flex flex-col leading-none text-left gap-0.5">
            <span className="text-[8.5px] opacity-70 max-w-[64px] truncate">{dev.display_name}</span>
            <div className="flex items-center gap-1">
              <div className="w-7 h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
              </div>
              <span className="text-[9.5px] font-bold tabular-nums" style={{ color }}>
                {pctText}
                {isChg ? '⚡' : ''}
              </span>
            </div>
          </div>
        ) : (
          <>
            <span className="hidden 2xl:inline max-w-[66px] truncate text-[10.5px] opacity-85">{dev.display_name}</span>
            <span className="font-bold tabular-nums" style={{ color }}>
              {pctText}
              {isChg ? '⚡' : ''}
            </span>
          </>
        )}
      </div>
    );
  };

  const tooltip = shownList
    .map(
      (d) =>
        `${d.display_name} (${d.connection}): ${d.percentage_known ? `${d.percentage}%` : 'Неизвестно'}${
          d.charging_state === 'charging' ? ' · Заряжается' : ''
        }${!d.online ? ' · Спит' : ''}${d.held ? ' · Прежние показания' : ''}`
    )
    .join('\n');

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${tooltip}\nНажмите, чтобы открыть монитор беспроводных батарей`}
      className={`hidden md:flex items-center gap-2.5 px-2.5 h-8 ${isPixel ? 'rounded-full' : 'rounded-xl'} border text-[11px] font-mono cursor-pointer shrink-0 transition ${
        active ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)]' : btnCls
      }`}
    >
      {shownList.map(renderSingleDevice)}
    </button>
  );
};

// ==================== 2. INTERACTIVE SVG BATTERY HISTORY CHART ====================
const DeviceHistoryChart: React.FC<{
  deviceId: string;
  color: string;
  isDark: boolean;
}> = ({ deviceId, color, isDark }) => {
  const [days, setDays] = useState<1 | 7>(1);
  const [points, setPoints] = useState<WirelessHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/kernel/wireless-monitor/history?device_id=${encodeURIComponent(deviceId)}&days=${days}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        setPoints(Array.isArray(d?.points) ? d.points.filter((p: WirelessHistoryPoint) => p.pct >= 0) : []);
      })
      .catch(() => {
        if (active) setPoints([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [deviceId, days]);

  const segments = useMemo(() => {
    if (points.length === 0) return [];
    const W = 280;
    const H = 74;
    const minTs = points[0].ts;
    const maxTs = Math.max(minTs + 60, points[points.length - 1].ts);
    const toXY = (pt: WirelessHistoryPoint) => ({
      x: 6 + ((pt.ts - minTs) / (maxTs - minTs)) * (W - 12),
      y: H - 8 - (Math.max(0, Math.min(100, pt.pct)) / 100) * (H - 16),
      charging: pt.charging,
      pct: pt.pct,
      ts: pt.ts,
    });

    const groups: { pts: ReturnType<typeof toXY>[]; charging: boolean }[] = [];
    let cur: ReturnType<typeof toXY>[] = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (pt.gap && cur.length > 0) {
        groups.push({ pts: cur, charging: cur.some((c) => c.charging) });
        cur = [];
      }
      cur.push(toXY(pt));
    }
    if (cur.length > 0) groups.push({ pts: cur, charging: cur.some((c) => c.charging) });
    return groups;
  }, [points]);

  const minPct = points.length > 0 ? Math.min(...points.map((p) => p.pct)) : null;
  const maxPct = points.length > 0 ? Math.max(...points.map((p) => p.pct)) : null;

  return (
    <div className={`p-2.5 rounded-xl border space-y-2 ${isDark ? 'bg-black/35 border-white/10' : 'bg-slate-50 border-zinc-200'}`}>
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-bold flex items-center gap-1">
          <Activity className="w-3 h-3" style={{ color }} />
          История заряда {points.length > 0 ? `(${points.length} точек)` : ''}
        </span>
        <div className="flex items-center gap-1">
          {([1, 7] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-bold cursor-pointer ${
                days === d
                  ? 'bg-sky-500 text-white'
                  : isDark
                  ? 'bg-white/5 hover:bg-white/15 text-zinc-300'
                  : 'bg-zinc-200 text-zinc-700'
              }`}
            >
              {d === 1 ? '24ч' : '7д'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-[74px] flex items-center justify-center text-[10px] opacity-60">Загрузка журнала…</div>
      ) : points.length < 2 ? (
        <div className="h-[64px] flex items-center justify-center text-center text-[10px] opacity-60 px-2">
          Накапливается история разряда/заряда (записи сохраняются в JSONL автоматически при опросе)
        </div>
      ) : (
        <>
          <svg viewBox="0 0 280 74" className="w-full h-[74px] overflow-visible">
            {[0, 50, 100].map((v) => {
              const y = 66 - (v / 100) * 58;
              return (
                <g key={v}>
                  <line
                    x1="6"
                    x2="274"
                    y1={y}
                    y2={y}
                    stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}
                    strokeDasharray="2 3"
                  />
                  <text x="275" y={y + 3} fontSize="7" fill="currentColor" opacity="0.45" textAnchor="end">
                    {v}%
                  </text>
                </g>
              );
            })}
            {segments.map((seg, idx) => {
              const dLine = seg.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              const stroke = seg.charging ? '#10b981' : color;
              return (
                <g key={idx}>
                  {seg.pts.length > 1 && (
                    <path d={dLine} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                  {seg.pts.length === 1 && <circle cx={seg.pts[0].x} cy={seg.pts[0].y} r="2.8" fill={stroke} />}
                </g>
              );
            })}
          </svg>
          <div className="flex items-center justify-between text-[9.5px] font-mono opacity-65">
            <span>Мин: {minPct}%</span>
            <span>Макс: {maxPct}%</span>
            <span>{new Date(points[points.length - 1].ts * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        </>
      )}
    </div>
  );
};

// ==================== 3. FULL SETTINGS PANEL (EMBEDDED IN SETTINGS & FLYOUT) ====================
interface WirelessBatterySettingsProps {
  prefs: WirelessMonitorPrefs;
  onUpdatePrefs: (patch: Partial<WirelessMonitorPrefs>) => Promise<void> | void;
  onRescan: () => Promise<void> | void;
  loading: boolean;
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  onPushToast: (title: string, msg: string, type?: 'info' | 'success' | 'warning') => void;
  compact?: boolean;
}

export const LumaWirelessBatterySettingsSection: React.FC<WirelessBatterySettingsProps> = ({
  prefs,
  onUpdatePrefs,
  onRescan,
  loading,
  isDark,
  surfaceCls,
  btnCls,
  mutedCls,
  onPushToast,
  compact = false,
}) => {
  const [diagCopying, setDiagCopying] = useState(false);
  const [diagCopied, setDiagCopied] = useState(false);

  const copyDiagnostics = async () => {
    setDiagCopying(true);
    try {
      const r = await fetch('/api/kernel/wireless-monitor/diagnostics');
      const d = r.ok ? await r.json() : null;
      const report = String(d?.report || 'Нет диагностических данных');
      await navigator.clipboard.writeText(report);
      setDiagCopied(true);
      onPushToast('Диагностика скопирована', 'Отчёт без серийных номеров, MAC-адресов и локальных путей скопирован в буфер', 'success');
      window.setTimeout(() => setDiagCopied(false), 2500);
    } catch {
      onPushToast('Диагностика', 'Не удалось скопировать отчёт', 'warning');
    } finally {
      setDiagCopying(false);
    }
  };

  return (
    <div className={`space-y-3 text-xs ${compact ? '' : `p-4 rounded-2xl border ${surfaceCls}`}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-black flex items-center gap-2 flex-wrap">
            <BatteryCharging className="w-4 h-4 text-emerald-400" />
            <span>Монитор батарей беспроводных устройств</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-400/35 text-[9.5px] font-mono font-bold">
              2.4GHz HID · BT · BLE
            </span>
          </div>
          <div className={`text-[11px] mt-0.5 ${mutedCls}`}>
            Честные показания (не подменяет неизвестно на 0%), фильтрация скачков «Прежние показания», история JSONL и гибкий виджет панели задач.
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRescan()}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Обновить сейчас
          </button>
          <button
            type="button"
            disabled={diagCopying}
            onClick={() => void copyDiagnostics()}
            title="Скопировать обезличенный диагностический отчёт (без серийных номеров и путей)"
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
          >
            {diagCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {diagCopied ? 'Скопировано' : 'Скопировать диагностику'}
          </button>
        </div>
      </div>

      {/* Quick Visibility Toggles: Floating Bluetooth Pill + Taskbar Widget */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void onUpdatePrefs({ show_floating_pill: !prefs.show_floating_pill })}
          className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition ${
            prefs.show_floating_pill ? 'border-cyan-400/50 bg-cyan-500/10' : btnCls
          }`}
        >
          <div className="min-w-0">
            <div className="font-bold truncate">Плавающее окно Bluetooth в углу</div>
            <div className={`text-[10px] ${mutedCls}`}>
              {prefs.show_floating_pill ? 'Показывает капсулу устройства в правом верхнем углу' : 'Отключено — не мешает поверх окон'}
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold shrink-0 ${
              prefs.show_floating_pill ? 'bg-cyan-500 text-white' : 'bg-zinc-600/40 text-zinc-300'
            }`}
          >
            {prefs.show_floating_pill ? 'ВКЛ' : 'ВЫКЛ'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void onUpdatePrefs({ show_taskbar_widget: !prefs.show_taskbar_widget })}
          className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition ${
            prefs.show_taskbar_widget ? 'border-emerald-400/50 bg-emerald-500/10' : btnCls
          }`}
        >
          <div className="min-w-0">
            <div className="font-bold truncate">Индикатор на панели задач</div>
            <div className={`text-[10px] ${mutedCls}`}>
              {prefs.show_taskbar_widget ? 'Отображает закреплённые или приоритетные устройства' : 'Скрыт с панели задач'}
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold shrink-0 ${
              prefs.show_taskbar_widget ? 'bg-emerald-500 text-white' : 'bg-zinc-600/40 text-zinc-300'
            }`}
          >
            {prefs.show_taskbar_widget ? 'ВКЛ' : 'ВЫКЛ'}
          </span>
        </button>
      </div>

      {/* 4 Indicator Styles + Display Priority + Layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <div className={`text-[10.5px] font-bold ${mutedCls}`}>Стиль значка в панели задач</div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ['capsule', 'Капсула'],
                ['vertical', 'Столбик'],
                ['number', 'Число %'],
                ['circle', 'Кольцо'],
              ] as [WirelessIndicatorStyle, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => void onUpdatePrefs({ indicator_style: id })}
                className={`py-1.5 px-2 rounded-xl border font-bold text-[10.5px] cursor-pointer transition ${
                  prefs.indicator_style === id ? 'bg-[var(--luma-accent)] border-[var(--luma-accent)] text-white' : btnCls
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className={`text-[10.5px] font-bold ${mutedCls}`}>Приоритет отображения</div>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['lowest', 'Мин. %'],
                ['mouse', 'Мышь'],
                ['keyboard', 'Клава'],
                ['headset', 'Звук'],
                ['bluetooth', 'BT'],
              ] as [WirelessDisplayPriority, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => void onUpdatePrefs({ display_priority: id })}
                className={`py-1.5 px-1.5 rounded-xl border font-bold text-[10px] cursor-pointer transition ${
                  prefs.display_priority === id ? 'bg-[var(--luma-accent)] border-[var(--luma-accent)] text-white' : btnCls
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Polling, Rescan, Low-battery alert, Layout, Retention */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className="space-y-1">
          <span className={`text-[10px] font-bold block ${mutedCls}`}>Опрос заряда</span>
          <select
            value={prefs.poll_interval_secs}
            onChange={(e) => void onUpdatePrefs({ poll_interval_secs: Number(e.target.value) })}
            className={`w-full px-2 py-1.5 rounded-xl border text-[11px] font-mono outline-none cursor-pointer ${
              isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
            }`}
          >
            <option value={5}>5 сек</option>
            <option value={10}>10 сек</option>
            <option value={15}>15 сек</option>
            <option value={30}>30 сек (рек.)</option>
            <option value={60}>1 мин</option>
            <option value={120}>2 мин</option>
            <option value={300}>5 мин</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className={`text-[10px] font-bold block ${mutedCls}`}>Поиск устройств</span>
          <select
            value={prefs.rescan_interval_secs}
            onChange={(e) => void onUpdatePrefs({ rescan_interval_secs: Number(e.target.value) })}
            className={`w-full px-2 py-1.5 rounded-xl border text-[11px] font-mono outline-none cursor-pointer ${
              isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
            }`}
          >
            <option value={0}>Выкл (вручную)</option>
            <option value={60}>1 мин</option>
            <option value={180}>3 мин</option>
            <option value={300}>5 мин</option>
            <option value={600}>10 мин</option>
            <option value={1800}>30 мин</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className={`text-[10px] font-bold block ${mutedCls}`}>Напоминание АКБ</span>
          <select
            value={prefs.low_battery_threshold}
            onChange={(e) => void onUpdatePrefs({ low_battery_threshold: Number(e.target.value) })}
            className={`w-full px-2 py-1.5 rounded-xl border text-[11px] font-mono outline-none cursor-pointer ${
              isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
            }`}
          >
            <option value={0}>Выкл</option>
            <option value={10}>≤ 10%</option>
            <option value={15}>≤ 15%</option>
            <option value={20}>≤ 20% (рек.)</option>
            <option value={30}>≤ 30%</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className={`text-[10px] font-bold block ${mutedCls}`}>Раскладка и история</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => void onUpdatePrefs({ taskbar_layout: prefs.taskbar_layout === 'inline' ? 'stacked' : 'inline' })}
              className={`flex-1 py-1.5 px-1.5 rounded-xl border text-[10px] font-bold cursor-pointer ${btnCls}`}
              title="1 строка / 2 строки в панели задач"
            >
              {prefs.taskbar_layout === 'inline' ? '1 стр.' : '2 стр.'}
            </button>
            <select
              value={prefs.history_retention_days}
              onChange={(e) => void onUpdatePrefs({ history_retention_days: Number(e.target.value) })}
              title="Срок хранения JSONL-истории батарей"
              className={`px-1.5 py-1.5 rounded-xl border text-[10px] font-mono outline-none cursor-pointer ${
                isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
              }`}
            >
              <option value={3}>3д</option>
              <option value={7}>7д</option>
              <option value={14}>14д</option>
              <option value={30}>30д</option>
            </select>
          </div>
        </label>
      </div>

      {/* Recognition Mode: Normal vs Compatible + Read-only Probe Unknown Devices */}
      <div className={`p-3 rounded-xl border space-y-2 ${isDark ? 'bg-black/25 border-white/10' : 'bg-slate-50 border-zinc-200'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" /> Режим распознавания устройств (2.4GHz HID)
          </span>
          <span className={`text-[10px] font-mono ${mutedCls}`}>
            {prefs.recognition_mode === 'compatible' ? 'Экспериментальный' : 'Стабильный'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void onUpdatePrefs({ recognition_mode: 'normal', probe_unknown_devices: false })}
            className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
              prefs.recognition_mode === 'normal' ? 'border-emerald-400/60 bg-emerald-500/12' : btnCls
            }`}
          >
            <div className="font-bold">Обычный режим (по умолчанию)</div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>
              Только проверенные правила (Logitech HID++, Razer, SteelSeries, Ardor, Ajazz, IO, VXE/ATK, Bluetooth).
            </div>
          </button>
          <button
            type="button"
            onClick={() => void onUpdatePrefs({ recognition_mode: 'compatible' })}
            className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
              prefs.recognition_mode === 'compatible' ? 'border-amber-400/60 bg-amber-500/12' : btnCls
            }`}
          >
            <div className="font-bold">Совместимый режим (эксп.)</div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>
              Распознаёт родственные 2.4GHz мыши и клавиатуры на общих приёмниках с общим значком категории.
            </div>
          </button>
        </div>

        {prefs.recognition_mode === 'compatible' && (
          <div
            onClick={() => void onUpdatePrefs({ probe_unknown_devices: !prefs.probe_unknown_devices })}
            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
              prefs.probe_unknown_devices
                ? 'border-amber-400/60 bg-amber-500/15'
                : isDark
                ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                : 'bg-white border-zinc-200 hover:bg-zinc-50'
            }`}
          >
            <div className="min-w-0">
              <div className="font-bold flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-amber-400" /> Поиск неизвестных устройств (только чтение)
              </div>
              <div className={`text-[10px] ${mutedCls}`}>
                Отправляет безопасные read-only HID-запросы заряда незарегистрированным беспроводным приёмникам.
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold shrink-0 ${
                prefs.probe_unknown_devices ? 'bg-amber-500 text-black' : 'bg-zinc-600/40 text-zinc-300'
              }`}
            >
              {prefs.probe_unknown_devices ? 'ВКЛ' : 'ВЫКЛ'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

// ==================== 4. GLASS TRAY FLYOUT PANEL (WINDOWS STYLE) ====================
interface LumaWirelessBatteryFlyoutProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  devices: WirelessMonitorDevice[];
  prefs: WirelessMonitorPrefs;
  updatedAt: string;
  loading: boolean;
  onRefresh: (rescan?: boolean) => Promise<void> | void;
  onUpdatePrefs: (patch: Partial<WirelessMonitorPrefs>) => Promise<void> | void;
  onUpdateDevice: (payload: {
    id: string;
    alias?: string;
    custom_icon?: string;
    custom_color?: string;
    taskbar_pinned?: boolean;
    forget?: boolean;
  }) => Promise<void> | void;
  onOpenBluetoothSettings: () => void;
  onPushToast: (title: string, msg: string, type?: 'info' | 'success' | 'warning') => void;
}

export const LumaWirelessBatteryFlyout: React.FC<LumaWirelessBatteryFlyoutProps> = ({
  open,
  onClose,
  isDark,
  devices,
  prefs,
  updatedAt,
  loading,
  onRefresh,
  onUpdatePrefs,
  onUpdateDevice,
  onOpenBluetoothSettings,
  onPushToast,
}) => {
  const [showSettings, setShowSettings] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAlias, setEditAlias] = useState('');
  const [editIcon, setEditIcon] = useState<string>('');
  const [editColor, setEditColor] = useState<string>('');
  const [historyId, setHistoryId] = useState<string | null>(null);

  if (!open) return null;

  const surfaceCls = isDark
    ? 'bg-[#0b101b]/92 border-white/12 text-zinc-100'
    : 'bg-white/94 border-slate-900/12 text-slate-900';
  const cardCls = isDark ? 'bg-white/[0.045] border-white/10' : 'bg-slate-50 border-slate-200';
  const btnCls = isDark
    ? 'bg-white/[0.06] border-white/10 hover:bg-white/12 text-zinc-100'
    : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-800';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  const startEdit = (dev: WirelessMonitorDevice) => {
    setEditingId(dev.id);
    setEditAlias(dev.alias || '');
    setEditIcon(dev.custom_icon || '');
    setEditColor(dev.custom_color || '');
    setHistoryId(null);
  };

  const saveEdit = async (devId: string) => {
    await onUpdateDevice({
      id: devId,
      alias: editAlias,
      custom_icon: editIcon,
      custom_color: editColor,
    });
    setEditingId(null);
    onPushToast('Устройство обновлено', 'Имя, значок и цвет сохранены', 'success');
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{ backdropFilter: 'blur(26px) saturate(160%)', WebkitBackdropFilter: 'blur(26px) saturate(160%)' }}
      className={`fixed bottom-16 right-4 z-[9500] w-[390px] max-w-[calc(100vw-2rem)] max-h-[82vh] rounded-[24px] border shadow-[0_24px_70px_rgba(0,0,0,0.58)] flex flex-col overflow-hidden luma-animate-in ${surfaceCls}`}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13.5px] font-black flex items-center gap-2">
            <BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">Монитор батарей</span>
          </div>
          <div className={`text-[10px] font-mono ${mutedCls}`}>
            {devices.length} устр. · {updatedAt ? `обн. ${updatedAt}` : 'готов'} · {prefs.recognition_mode === 'compatible' ? 'Совместимый' : 'Обычный'}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh(true)}
            title="Пересканировать 2.4GHz HID и Bluetooth устройства"
            className={`p-1.5 rounded-xl border cursor-pointer transition ${btnCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            title="Настройки монитора батарей"
            className={`p-1.5 rounded-xl border cursor-pointer transition ${
              showSettings ? 'bg-sky-500 border-sky-400 text-white' : btnCls
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onClose} className={`p-1.5 rounded-xl border cursor-pointer transition ${btnCls}`}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Add / Rescan Strip (Keyboard 2.4G + Bluetooth + Floating Pill Toggle) */}
      <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center gap-1.5 text-[10.5px]">
        <button
          type="button"
          onClick={() => void onRefresh(true)}
          className={`px-2.5 py-1 rounded-xl border font-bold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}
          title="Проверить 2.4GHz приёмники мышей и клавиатур"
        >
          <Keyboard className="w-3 h-3 text-cyan-400" /> 2.4G / Клава
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenBluetoothSettings();
          }}
          className={`px-2.5 py-1 rounded-xl border font-bold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}
          title="Управление Bluetooth-устройствами"
        >
          <Bluetooth className="w-3 h-3 text-sky-400" /> Bluetooth
        </button>
        <button
          type="button"
          onClick={() => void onUpdatePrefs({ show_floating_pill: !prefs.show_floating_pill })}
          title="Включить или отключить плавающее окно Bluetooth в углу экрана"
          className={`ml-auto px-2 py-1 rounded-xl border text-[10px] font-bold cursor-pointer transition ${
            prefs.show_floating_pill
              ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-300'
              : isDark
              ? 'border-white/10 bg-white/[0.04] text-zinc-400'
              : 'border-slate-200 bg-slate-100 text-slate-500'
          }`}
        >
          Окно BT: {prefs.show_floating_pill ? 'ВКЛ' : 'ВЫКЛ'}
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-3.5 overflow-y-auto space-y-2.5 flex-1">
        {showSettings ? (
          <LumaWirelessBatterySettingsSection
            prefs={prefs}
            onUpdatePrefs={onUpdatePrefs}
            onRescan={() => onRefresh(true)}
            loading={loading}
            isDark={isDark}
            surfaceCls={cardCls}
            btnCls={btnCls}
            mutedCls={mutedCls}
            onPushToast={onPushToast}
            compact
          />
        ) : devices.length === 0 ? (
          <div className={`p-6 rounded-2xl border text-center space-y-2 text-xs ${cardCls}`}>
            <Radio className="w-7 h-7 mx-auto opacity-45" />
            <div className="font-bold">Беспроводные устройства не найдены</div>
            <div className={`text-[11px] ${mutedCls}`}>
              Подключите 2.4 ГГц приёмник (мышь / клавиатура / гарнитура) или сопрягите Bluetooth-устройство, затем нажмите «Обновить».
            </div>
            <button
              type="button"
              onClick={() => void onRefresh(true)}
              className="px-3 py-1.5 rounded-xl bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
            >
              Сканировать устройства
            </button>
          </div>
        ) : (
          devices.map((dev) => {
            const pct = dev.percentage_known ? Math.max(0, Math.min(100, dev.percentage)) : 0;
            const accent = semanticBatteryColor(dev.percentage, dev.percentage_known, dev.charging_state, dev.custom_color);
            const isEditing = editingId === dev.id;
            const showHist = historyId === dev.id;

            return (
              <div
                key={dev.id}
                className={`p-3 rounded-2xl border space-y-2 transition ${cardCls} ${!dev.online ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-white/10"
                      style={{ backgroundColor: `${accent}1e` }}
                    >
                      {renderCategoryGlyph(dev.icon, 'w-4 h-4', accent)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-extrabold truncate flex items-center gap-1.5">
                        <span className="truncate">{dev.display_name}</span>
                        {dev.charging_state === 'charging' && (
                          <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 text-[9px] font-bold inline-flex items-center gap-0.5 shrink-0">
                            <Zap className="w-2.5 h-2.5" /> Зарядка
                          </span>
                        )}
                      </div>
                      <div className={`text-[10px] font-mono flex flex-wrap items-center gap-1.5 ${mutedCls}`}>
                        <span>{dev.connection}</span>
                        {!dev.online && <span className="text-amber-400 font-bold">· Спит / Не в сети</span>}
                        {dev.held && (
                          <span
                            title={dev.held_reason || 'Удерживаются последние надёжные показания'}
                            className="inline-flex items-center gap-0.5 text-amber-400 font-bold"
                          >
                            <AlertTriangle className="w-2.5 h-2.5" /> Прежние показания
                          </span>
                        )}
                        {dev.compatible_inferred && <span className="text-sky-400">· Совмест.</span>}
                      </div>
                    </div>
                  </div>

                  {/* Large Honest Battery Number (NEVER fakes unknown as 0%) */}
                  <div className="text-right shrink-0">
                    {dev.percentage_known ? (
                      <div className="text-lg font-mono font-black tabular-nums leading-none" style={{ color: accent }}>
                        {pct}%
                      </div>
                    ) : (
                      <div className={`text-[10.5px] font-mono font-bold ${mutedCls}`}>Неизвестно</div>
                    )}
                    <div className={`text-[9px] font-mono mt-0.5 ${mutedCls}`}>{dev.last_updated_at}</div>
                  </div>
                </div>

                {/* Progress Bar */}
                {dev.percentage_known && (
                  <div className="h-1.5 rounded-full bg-black/25 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: accent }}
                    />
                  </div>
                )}

                {/* Action Row */}
                <div className="flex items-center justify-between gap-1.5 pt-0.5 text-[10px]">
                  <span className={`font-mono truncate ${mutedCls}`}>
                    {dev.source}
                    {dev.vendor_id ? ` · ${dev.vendor_id}:${dev.product_id}` : ''}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onUpdateDevice({ id: dev.id, taskbar_pinned: !dev.taskbar_pinned })}
                      title={dev.taskbar_pinned ? 'Открепить с панели задач' : 'Закрепить на панели задач'}
                      className={`p-1 rounded-lg border cursor-pointer transition ${
                        dev.taskbar_pinned ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-400' : btnCls
                      }`}
                    >
                      {dev.taskbar_pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryId((cur) => (cur === dev.id ? null : dev.id))}
                      title="График истории заряда (24ч / 7д)"
                      className={`p-1 rounded-lg border cursor-pointer transition ${
                        showHist ? 'border-sky-400/50 bg-sky-500/20 text-sky-400' : btnCls
                      }`}
                    >
                      <Activity className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => (isEditing ? setEditingId(null) : startEdit(dev))}
                      title="Переименовать, сменить значок и цвет"
                      className={`p-1 rounded-lg border cursor-pointer transition ${
                        isEditing ? 'border-violet-400/50 bg-violet-500/20 text-violet-300' : btnCls
                      }`}
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    {!dev.online && (
                      <button
                        type="button"
                        onClick={() => void onUpdateDevice({ id: dev.id, forget: true })}
                        title="Удалить спящее устройство из списка"
                        className={`p-1 rounded-lg border cursor-pointer transition hover:text-rose-400 ${btnCls}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Appearance / Alias Editor */}
                {isEditing && (
                  <div className={`p-2.5 rounded-xl border space-y-2 text-[11px] ${isDark ? 'bg-black/40 border-white/10' : 'bg-white border-slate-200'}`}>
                    <input
                      value={editAlias}
                      onChange={(e) => setEditAlias(e.target.value)}
                      placeholder={dev.raw_name}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] outline-none ${
                        isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                    <div className="grid grid-cols-6 gap-1">
                      {ICON_OPTIONS.map((ic) => (
                        <button
                          key={ic.id}
                          type="button"
                          onClick={() => setEditIcon(ic.id)}
                          title={ic.label}
                          className={`py-1.5 rounded-lg border flex items-center justify-center cursor-pointer ${
                            (editIcon || dev.category) === ic.id ? 'border-sky-400 bg-sky-500/20 text-sky-300' : btnCls
                          }`}
                        >
                          {renderCategoryGlyph(ic.id, 'w-3.5 h-3.5')}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex || 'auto'}
                            type="button"
                            onClick={() => setEditColor(hex)}
                            title={hex || 'Автоцвет'}
                            style={{ backgroundColor: hex || '#64748b' }}
                            className={`w-4 h-4 rounded-full cursor-pointer border ${
                              editColor === hex ? 'ring-2 ring-white scale-110' : 'border-white/25 opacity-80'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${btnCls}`}
                        >
                          Отмена
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdit(dev.id)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Сохранить
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Interactive Battery History Chart */}
                {showHist && <DeviceHistoryChart deviceId={dev.id} color={accent} isDark={isDark} />}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
