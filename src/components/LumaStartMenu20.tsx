import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  Layers,
  Lock,
  LogOut,
  Moon,
  Power,
  RotateCcw,
  Settings,
  ShieldCheck,
  StickyNote,
  Globe,
  ShoppingBag,
  Smartphone,
} from 'lucide-react';

export interface StartRecentFile {
  name: string;
  path: string;
  ext: string;
  kind: 'image' | 'video' | 'audio' | 'document' | 'code' | 'archive' | 'other';
  time_label: string;
  thumbnail?: string;
}

export interface StartRecentApp {
  id: string;
  label: string;
  color: string;
  icon: React.ReactNode;
  onLaunch: () => void;
}

export interface LumaStartMenu20Props {
  taskbarPosition?: 'top' | 'bottom' | 'left' | 'right';
  taskbarSize?: number;
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  userName: string;
  userAvatarImage?: string;
  userEmail?: string;
  activeDesktop: number;
  desktopsCount: number;
  privateDesktopActive: boolean;
  onSwitchDesktop: (n: number) => void;
  onCreateDesktop: () => void;
  onTogglePrivateDesktop: () => void;
  onOpenExplorerRecent: () => void;
  onOpenAllApps: () => void;
  onOpenSettings: () => void;
  onOpenProfile?: () => void;
  onOpenWindow: (win: string) => void;
  onPowerAction: (action: 'shutdown' | 'sleep' | 'restart' | 'lock' | 'signout' | 'exit_luma') => void;
  recentAppsOverride?: StartRecentApp[];
  uninstalledAppIds?: string[];
}

function fileBadgeMeta(kind: StartRecentFile['kind']): { bg: string; icon: React.ReactNode } {
  switch (kind) {
    case 'video':
      return { bg: 'bg-orange-500', icon: <FileVideo className="w-4 h-4 text-white" /> };
    case 'image':
      return { bg: 'bg-emerald-500', icon: <FileImage className="w-4 h-4 text-white" /> };
    case 'audio':
      return { bg: 'bg-rose-500', icon: <FileAudio className="w-4 h-4 text-white" /> };
    case 'code':
      return { bg: 'bg-indigo-500', icon: <FileCode2 className="w-4 h-4 text-white" /> };
    case 'document':
      return { bg: 'bg-sky-500', icon: <FileText className="w-4 h-4 text-white" /> };
    default:
      return { bg: 'bg-slate-500', icon: <FileText className="w-4 h-4 text-white" /> };
  }
}

export const LumaStartMenu20: React.FC<LumaStartMenu20Props> = ({
  open,
  taskbarPosition = 'bottom',
  taskbarSize = 52,
  onClose,
  isDark,
  userName,
  userAvatarImage,
  userEmail,
  activeDesktop,
  desktopsCount,
  privateDesktopActive,
  onSwitchDesktop,
  onCreateDesktop,
  onTogglePrivateDesktop,
  onOpenExplorerRecent,
  onOpenAllApps,
  onOpenSettings,
  onOpenProfile,
  onOpenWindow,
  onPowerAction,
  recentAppsOverride,
  uninstalledAppIds = [],
}) => {
  const [recentFiles, setRecentFiles] = useState<StartRecentFile[]>([]);
  const [powerMenuOpen, setPowerMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setPowerMenuOpen(false);
      setDesktopMenuOpen(false);
      return;
    }
    fetch('/api/kernel/explorer/recent?limit=11')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.files)) setRecentFiles(d.files);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const openDiskFile = (path: string, name: string) => {
    onClose();
    void fetch('/api/kernel/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: `rec_${Date.now()}`, name, target: path, path, type: 'file' }),
    }).catch(() => {});
  };

  const side = taskbarPosition === 'left' || taskbarPosition === 'right';
  const gap = taskbarSize + 16;
  const topThree = recentFiles.slice(0, 3);
  const listFiles = recentFiles.slice(3, 11);

  const rawDefaultApps: StartRecentApp[] = recentAppsOverride || [
    {
      id: 'luma_browser',
      label: 'Luma Browser',
      color: 'from-blue-600 to-indigo-600',
      icon: <Globe className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenWindow('luma_browser'),
    },
    {
      id: 'explorer',
      label: 'Файлы',
      color: 'from-amber-400 to-yellow-500',
      icon: <FolderOpen className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenWindow('explorer'),
    },
    {
      id: 'app_store',
      label: 'Luma Store',
      color: 'from-emerald-400 via-teal-500 to-blue-600',
      icon: <ShoppingBag className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenWindow('app_store'),
    },
    {
      id: 'broadcast_studio',
      label: 'Broadcast Studio',
      color: 'from-rose-600 to-purple-700',
      icon: <FileText className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenWindow('broadcast_studio'),
    },
    {
      id: 'notes',
      label: 'Заметки',
      color: 'from-yellow-400 to-amber-500',
      icon: <StickyNote className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenWindow('notes'),
    },
    {
      id: 'superdevice',
      label: 'Luma Connect',
      color: 'from-sky-500 to-indigo-600',
      icon: <Smartphone className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenWindow('connect20'),
    },
    {
      id: 'settings',
      label: 'Настройки',
      color: 'from-zinc-500 to-zinc-700',
      icon: <Settings className="w-6 h-6 text-white" />,
      onLaunch: () => onOpenSettings(),
    },
  ];
  const defaultApps = rawDefaultApps.filter((a) => !uninstalledAppIds.includes(a.id));

  const handleRmbBack = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (powerMenuOpen) {
      setPowerMenuOpen(false);
    } else if (desktopMenuOpen) {
      setDesktopMenuOpen(false);
    } else {
      onClose();
    }
  };

  return (
    <div
      data-luma-start={taskbarPosition}
      style={{
        backdropFilter: 'blur(34px) saturate(175%)',
        [taskbarPosition]: gap,
        ...(side ? {top:12} : {left:12}),
        maxHeight: `calc(100dvh - ${side ? 24 : gap + 12}px)`,
        maxWidth: `calc(100vw - ${side ? gap + 12 : 24}px)`,
      }}
      className={`fixed z-[9150] w-[540px] rounded-[28px] border shadow-[0_28px_90px_rgba(0,0,0,0.68)] overflow-y-auto overscroll-contain luma-animate-in ${
        isDark
          ? 'bg-[#17191f]/95 border-white/[0.12] text-zinc-100'
          : 'bg-white/96 border-zinc-900/12 text-zinc-900'
      }`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={handleRmbBack}
    >
      <div className="p-5 pb-4 space-y-5">
        {/* Top Block: Недавние файлы */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold opacity-75">Недавние файлы</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExplorerRecent();
              }}
              className="text-xs opacity-65 hover:opacity-100 inline-flex items-center gap-0.5 cursor-pointer"
            >
              Ещё <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topThree.length > 0 ? (
            <div className="grid grid-cols-3 gap-2.5">
              {topThree.map((f) => {
                const meta = fileBadgeMeta(f.kind);
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => openDiskFile(f.path, f.name)}
                    className={`group rounded-2xl overflow-hidden border text-left transition cursor-pointer ${
                      isDark
                        ? 'bg-[#22252d] border-white/[0.08] hover:border-[var(--luma-accent)]'
                        : 'bg-zinc-100 border-zinc-200 hover:border-[var(--luma-accent)]'
                    }`}
                  >
                    <div
                      className={`h-[88px] w-full flex items-center justify-center overflow-hidden ${
                        isDark ? 'bg-black/40' : 'bg-zinc-200/70'
                      }`}
                    >
                      {f.thumbnail ? (
                        <img src={f.thumbnail} alt="" className="w-full h-full object-cover group-hover:scale-105 transition" />
                      ) : (
                        <div className={`w-10 h-10 rounded-xl ${meta.bg} flex items-center justify-center shadow-md`}>
                          {meta.icon}
                        </div>
                      )}
                    </div>
                    <div className={`px-2.5 py-2 ${isDark ? 'bg-[#1f222a] text-zinc-100' : 'bg-white text-zinc-900'}`}>
                      <div className="text-[11.5px] font-semibold truncate">{f.name}</div>
                      <div className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{f.time_label}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              className={`px-4 py-6 rounded-2xl text-center text-xs opacity-65 ${
                isDark ? 'bg-white/[0.04]' : 'bg-black/[0.04]'
              }`}
            >
              Открытые и недавние файлы появятся здесь автоматически
            </div>
          )}

          {listFiles.length > 0 && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1">
              {listFiles.map((f) => {
                const meta = fileBadgeMeta(f.kind);
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => openDiskFile(f.path, f.name)}
                    className={`flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left transition cursor-pointer ${
                      isDark ? 'hover:bg-white/[0.07]' : 'hover:bg-black/[0.05]'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-lg ${meta.bg} flex items-center justify-center shrink-0 shadow-sm`}>
                      {meta.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium truncate">{f.name}</div>
                      <div className="text-[10.5px] opacity-55 truncate">{f.time_label}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Middle Block: Недавние приложения */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold opacity-75">Недавние приложения</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAllApps();
              }}
              className="text-xs opacity-65 hover:opacity-100 inline-flex items-center gap-0.5 cursor-pointer"
            >
              Ещё <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-6 gap-2">
            {defaultApps.slice(0, 6).map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  onClose();
                  app.onLaunch();
                }}
                className={`flex flex-col items-center gap-1.5 p-1.5 rounded-2xl transition cursor-pointer group ${
                  isDark ? 'hover:bg-white/[0.07]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-[15px] bg-gradient-to-br ${app.color} flex items-center justify-center shadow-md group-hover:scale-105 transition`}
                >
                  {app.icon}
                </div>
                <span className="text-[11px] font-medium truncate max-w-full opacity-90">{app.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Bar: Profile on Left; Desktops/Private Desktop, Settings, Full 5-Action Power Menu on Right */}
      <div
        className={`px-5 py-3 border-t flex items-center justify-between rounded-b-[28px] relative ${
          isDark ? 'border-white/[0.08] bg-black/25' : 'border-zinc-900/[0.08] bg-black/[0.03]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onClose();
            (onOpenProfile || onOpenSettings)();
          }}
          className="flex items-center gap-2.5 hover:opacity-90 transition cursor-pointer min-w-0"
        >
          {userAvatarImage ? (
            <img
              src={userAvatarImage}
              alt=""
              className="w-8 h-8 rounded-full object-cover shadow-sm ring-1 ring-white/20 shrink-0"
            />
          ) : (
            <div
              style={{ backgroundColor: 'var(--luma-accent)' }}
              className="w-8 h-8 rounded-full text-white font-black text-xs flex items-center justify-center shadow-sm shrink-0"
            >
              {(userName || 'L')[0].toUpperCase()}
            </div>
          )}
          <div className="text-left min-w-0">
            <div className="text-[13px] font-semibold leading-tight truncate max-w-[240px]">
              {userName || 'Пользователь Luma'}
            </div>
            {userEmail && (
              <div className="text-[10.5px] opacity-55 leading-tight truncate max-w-[240px]">
                {userEmail}
              </div>
            )}
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          {/* Desktops & Private Desktop Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDesktopMenuOpen((v) => !v);
                setPowerMenuOpen(false);
              }}
              title="Рабочие столы и Приватный рабочий стол"
              className={`p-2 rounded-xl transition cursor-pointer ${
                privateDesktopActive
                  ? 'bg-violet-500/25 text-violet-400'
                  : isDark
                  ? 'hover:bg-white/10 text-zinc-300'
                  : 'hover:bg-black/5 text-zinc-700'
              }`}
            >
              <Layers className="w-4 h-4" />
            </button>
            {desktopMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute right-0 bottom-11 w-60 p-2 rounded-2xl border shadow-2xl space-y-1.5 z-50 ${
                  isDark ? 'bg-[#1b1e27] border-white/15 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
                }`}
              >
                <div className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider opacity-55">
                  Рабочие столы
                </div>
                <div className="flex flex-wrap gap-1.5 px-1">
                  {Array.from({ length: desktopsCount }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        onSwitchDesktop(n);
                        onClose();
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        activeDesktop === n && !privateDesktopActive
                          ? 'bg-[var(--luma-accent)] text-white'
                          : isDark
                          ? 'bg-white/[0.07] hover:bg-white/15'
                          : 'bg-zinc-100 hover:bg-zinc-200'
                      }`}
                    >
                      Стол {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      onCreateDesktop();
                      onClose();
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-zinc-100 hover:bg-zinc-200'
                    }`}
                  >
                    + Новый
                  </button>
                </div>
                <div className={`h-px my-1 ${isDark ? 'bg-white/10' : 'bg-zinc-200'}`} />
                <button
                  type="button"
                  onClick={() => {
                    onTogglePrivateDesktop();
                    onClose();
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
                    privateDesktopActive
                      ? 'bg-violet-500 text-white'
                      : isDark
                      ? 'bg-violet-500/15 hover:bg-violet-500/25 text-violet-300'
                      : 'bg-violet-500/10 hover:bg-violet-500/20 text-violet-700'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  {privateDesktopActive ? 'Выйти из Приватного стола' : 'Приватный рабочий стол'}
                </button>
              </div>
            )}
          </div>

          {/* Settings Gear */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            title="Настройки Luma OS"
            className={`p-2 rounded-xl transition cursor-pointer ${
              isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {/* Power Menu: ALL 5 Working Actions (Restart / Shutdown / Sleep / Lock / Sign out) */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPowerMenuOpen((v) => !v);
                setDesktopMenuOpen(false);
              }}
              title="Питание (Перезапуск / Выключение / Сон / Блокировка / Выход)"
              className={`p-2 rounded-xl transition cursor-pointer ${
                powerMenuOpen
                  ? 'bg-rose-500/20 text-rose-500'
                  : isDark
                  ? 'hover:bg-white/10 text-zinc-300'
                  : 'hover:bg-black/5 text-zinc-700'
              }`}
            >
              <Power className="w-4 h-4" />
            </button>
            {powerMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute right-0 bottom-11 w-56 p-1.5 rounded-2xl border shadow-2xl space-y-0.5 z-50 ${
                  isDark ? 'bg-[#1b1e27] border-white/15 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
                }`}
              >
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider opacity-55">
                  Управление питанием
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPowerMenuOpen(false);
                    onClose();
                    onPowerAction('lock');
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-zinc-100'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5 text-indigo-400" />
                  Заблокировать
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPowerMenuOpen(false);
                    onClose();
                    onPowerAction('exit_luma');
                  }}
                  title="Закрыть оболочку Luma OS и вернуться в Windows"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-zinc-100'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5 text-cyan-400" />
                  Выйти из системы
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPowerMenuOpen(false);
                    onClose();
                    onPowerAction('sleep');
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-zinc-100'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-sky-400" />
                  Сон
                </button>
                <div className={`my-1 h-px ${isDark ? 'bg-white/10' : 'bg-zinc-200'}`} />
                <button
                  type="button"
                  onClick={() => {
                    setPowerMenuOpen(false);
                    onClose();
                    onPowerAction('restart');
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-zinc-100'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                  Перезапустить
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPowerMenuOpen(false);
                    onClose();
                    onPowerAction('shutdown');
                  }}
                  className="w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 text-rose-500 hover:bg-rose-500/15 cursor-pointer transition"
                >
                  <Power className="w-3.5 h-3.5" />
                  Выключить
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
