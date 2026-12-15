import React, { useCallback, useEffect, useState } from 'react';
import {
  BatteryCharging,
  ChevronUp,
  Cpu,
  ExternalLink,
  Image as ImageIcon,
  Monitor,
  RefreshCw,
  ScanSearch,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';

// ==================== LUMA OS BETA H26.12.7: SYSTEM TRAY HIDDEN ICONS OVERFLOW ====================
// Windows 11-style compact chevron (^) button in the taskbar system tray + clean floating icon grid
// showing real Windows resident/tray applications (with native .ico PNG icons, focus/restore & close)
// plus quick access to Luma OS resident services and native Windows NotifyIconOverflowWindow.

export interface SystemTrayIconItem {
  id: string;
  pid: number;
  hwnd?: number;
  process_name: string;
  friendly_name: string;
  tooltip: string;
  exe_path?: string;
  icon_url?: string;
  mem_mb: number;
  source: string;
  has_window: boolean;
}

export const TrayOverflowChevronButton: React.FC<{
  open: boolean;
  isDark: boolean;
  isPixel: boolean;
  taskbarPosition: 'bottom' | 'top' | 'left' | 'right';
  btnCls: string;
  badgeCount?: number;
  onClick: () => void;
}> = ({ open, isPixel, taskbarPosition, btnCls, badgeCount = 0, onClick }) => {
  const isVertical = taskbarPosition === 'left' || taskbarPosition === 'right';
  const rotateCls =
    taskbarPosition === 'top'
      ? open
        ? 'rotate-0'
        : 'rotate-180'
      : taskbarPosition === 'left'
      ? open
        ? '-rotate-90'
        : 'rotate-90'
      : taskbarPosition === 'right'
      ? open
        ? 'rotate-90'
        : '-rotate-90'
      : open
      ? 'rotate-180'
      : 'rotate-0';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title="Показать скрытые значки системного трея"
      aria-label="Скрытые значки системного трея"
      className={`relative ${isVertical ? 'w-9 h-7' : 'w-7 h-8'} ${
        isPixel ? 'rounded-full' : 'rounded-lg'
      } border flex items-center justify-center transition cursor-pointer shrink-0 ${
        open ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)] text-[var(--luma-accent)]' : btnCls
      }`}
    >
      <ChevronUp className={`w-3.5 h-3.5 transition-transform duration-200 ${rotateCls}`} />
      {badgeCount > 0 && !open && (
        <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 pointer-events-none" />
      )}
    </button>
  );
};

interface LumaTrayOverflowFlyoutProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  taskbarPosition: 'bottom' | 'top' | 'left' | 'right';
  onOpenCircleX: () => void;
  onOpenDynamicIslandSettings: () => void;
  onOpenWirelessBattery: () => void;
  onOpenWallpaperEngine: () => void;
  onOpenConnect: () => void;
  onOpenTaskMgr: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaTrayOverflowFlyout: React.FC<LumaTrayOverflowFlyoutProps> = ({
  open,
  onClose,
  isDark,
  taskbarPosition,
  onOpenCircleX,
  onOpenDynamicIslandSettings,
  onOpenWirelessBattery,
  onOpenWallpaperEngine,
  onOpenConnect,
  onOpenTaskMgr,
  onPushToast,
}) => {
  const [icons, setIcons] = useState<SystemTrayIconItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [nativeAvail, setNativeAvail] = useState(false);
  const [ctxItem, setCtxItem] = useState<SystemTrayIconItem | null>(null);

  const fetchTrayIcons = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/kernel/tray/icons');
      if (resp.ok) {
        const d = await resp.json();
        if (d?.ok) {
          setIcons(Array.isArray(d.icons) ? d.icons : []);
          setNativeAvail(Boolean(d.native_overflow_available));
        }
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setCtxItem(null);
      return;
    }
    void fetchTrayIcons();
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, fetchTrayIcons, onClose]);

  const runTrayAction = useCallback(
    async (action: 'focus' | 'close' | 'open_native_overflow', item?: SystemTrayIconItem) => {
      try {
        const resp = await fetch('/api/kernel/tray/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            pid: item?.pid || 0,
            hwnd: item?.hwnd || 0,
            exe_path: item?.exe_path || '',
          }),
        });
        const d = await resp.json().catch(() => null);
        if (action === 'focus' && item) {
          onClose();
        } else if (action === 'close' && item) {
          setCtxItem(null);
          onPushToast('Системный трей', `Завершено: ${item.friendly_name}`, 'info');
          window.setTimeout(() => void fetchTrayIcons(), 350);
        } else if (action === 'open_native_overflow') {
          onClose();
        } else if (d && !d.ok) {
          onPushToast('Системный трей', d.error || 'Не удалось выполнить действие', 'warning');
        }
      } catch {
        onPushToast('Системный трей', 'Не удалось связаться с ядром Luma', 'warning');
      }
    },
    [fetchTrayIcons, onClose, onPushToast]
  );

  if (!open) return null;

  const posCls =
    taskbarPosition === 'top'
      ? 'top-[58px] right-4'
      : taskbarPosition === 'left'
      ? 'bottom-16 left-[72px]'
      : taskbarPosition === 'right'
      ? 'bottom-16 right-[72px]'
      : 'bottom-[62px] right-36';

  const shellCls = isDark
    ? 'bg-[#111521]/94 border-white/14 text-zinc-100 shadow-[0_20px_54px_rgba(0,0,0,0.68)]'
    : 'bg-white/95 border-zinc-900/14 text-zinc-900 shadow-[0_20px_48px_rgba(0,0,0,0.22)]';
  const tileCls = isDark
    ? 'bg-white/[0.04] hover:bg-white/[0.12] border-white/[0.08]'
    : 'bg-zinc-900/[0.04] hover:bg-zinc-900/[0.10] border-zinc-900/[0.08]';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-zinc-600';

  const residentLumaServices = [
    {
      id: 'circlex',
      label: 'CircleX Search',
      sub: 'Ctrl+Shift+C',
      icon: <ScanSearch className="w-4 h-4 text-blue-400" />,
      onClick: () => {
        onClose();
        onOpenCircleX();
      },
    },
    {
      id: 'island',
      label: 'Dynamic Island',
      sub: '2.0 Rust',
      icon: <Sparkles className="w-4 h-4 text-fuchsia-400" />,
      onClick: () => {
        onClose();
        onOpenDynamicIslandSettings();
      },
    },
    {
      id: 'battery',
      label: 'Батареи 2.4G/BT',
      sub: 'Монитор',
      icon: <BatteryCharging className="w-4 h-4 text-emerald-400" />,
      onClick: () => {
        onClose();
        onOpenWirelessBattery();
      },
    },
    {
      id: 'wp_engine',
      label: 'Wallpaper Eng.',
      sub: 'Обои',
      icon: <ImageIcon className="w-4 h-4 text-sky-400" />,
      onClick: () => {
        onClose();
        onOpenWallpaperEngine();
      },
    },
    {
      id: 'connect',
      label: 'Luma Connect',
      sub: 'Смартфон',
      icon: <Smartphone className="w-4 h-4 text-violet-400" />,
      onClick: () => {
        onClose();
        onOpenConnect();
      },
    },
  ];

  return (
    <>
      {/* Click-outside scrim */}
      <div
        onMouseDown={onClose}
        className="fixed inset-0 z-[9480] bg-transparent"
      />

      <div
        onMouseDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className={`luma-animate-in fixed ${posCls} z-[9495] w-[276px] rounded-2xl border backdrop-blur-2xl p-3 space-y-2.5 select-none ${shellCls}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="text-[11px] font-extrabold tracking-tight flex items-center gap-1.5">
            <span>Скрытые значки</span>
            {icons.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${isDark ? 'bg-white/10' : 'bg-zinc-900/10'}`}>
                {icons.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void fetchTrayIcons()}
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              title="Обновить список значков"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTaskMgr();
              }}
              className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              title="Диспетчер задач"
            >
              <Cpu className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Real Windows System Tray & Resident Background Apps Grid */}
        {icons.length > 0 ? (
          <div className="grid grid-cols-5 gap-1.5 max-h-[168px] overflow-y-auto pr-0.5">
            {icons.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void runTrayAction('focus', item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCtxItem((cur) => (cur?.id === item.id ? null : item));
                }}
                title={`${item.tooltip || item.friendly_name} (${Math.round(item.mem_mb)} МБ)\nЛКМ — открыть · ПКМ — действия`}
                className={`relative h-10 rounded-xl border flex items-center justify-center transition active:scale-92 cursor-pointer ${tileCls} ${
                  ctxItem?.id === item.id ? 'ring-1 ring-[var(--luma-accent)]' : ''
                }`}
              >
                {item.icon_url ? (
                  <img
                    src={item.icon_url}
                    alt={item.friendly_name}
                    className="w-5 h-5 object-contain rounded-[3px]"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <Monitor className="w-4 h-4 text-sky-400" />
                )}
              </button>
            ))}
          </div>
        ) : (
          <div className={`py-3 px-2 rounded-xl border text-center text-[11px] ${tileCls} ${mutedCls}`}>
            {loading ? 'Поиск значков системного трея…' : 'Скрытых фоновых приложений Windows не найдено'}
          </div>
        )}

        {/* Inline Context Action Strip when user right-clicks a tray icon */}
        {ctxItem && (
          <div
            className={`p-2 rounded-xl border space-y-1.5 text-[11px] ${
              isDark ? 'bg-black/45 border-white/15' : 'bg-zinc-900/[0.06] border-zinc-900/15'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold truncate">{ctxItem.friendly_name}</span>
              <button
                type="button"
                onClick={() => setCtxItem(null)}
                className="p-0.5 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void runTrayAction('focus', ctxItem)}
                className="flex-1 py-1 rounded-lg bg-[var(--luma-accent)] text-white font-bold cursor-pointer"
              >
                Открыть
              </button>
              <button
                type="button"
                onClick={() => void runTrayAction('close', ctxItem)}
                className="flex-1 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-400 font-bold cursor-pointer"
              >
                Закрыть
              </button>
            </div>
          </div>
        )}

        {/* Divider + Compact Luma OS Resident Services Icons Row */}
        <div className={`pt-2 border-t space-y-1.5 ${isDark ? 'border-white/10' : 'border-zinc-900/10'}`}>
          <div className={`text-[10px] font-bold uppercase tracking-wider px-0.5 ${mutedCls}`}>
            Службы Luma OS
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {residentLumaServices.map((svc) => (
              <button
                key={svc.id}
                type="button"
                onClick={svc.onClick}
                title={`${svc.label} (${svc.sub})`}
                className={`h-10 rounded-xl border flex items-center justify-center transition active:scale-92 cursor-pointer ${tileCls}`}
              >
                {svc.icon}
              </button>
            ))}
          </div>
        </div>

        {/* Native Windows Overflow Quick Link (on Windows) */}
        {nativeAvail && (
          <button
            type="button"
            onClick={() => void runTrayAction('open_native_overflow')}
            className={`w-full py-1.5 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${tileCls}`}
          >
            <ExternalLink className="w-3 h-3 opacity-75" />
            <span>Открыть нативный трей Windows</span>
          </button>
        )}
      </div>
    </>
  );
};

export default LumaTrayOverflowFlyout;
