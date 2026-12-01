import React, { useEffect, useMemo, useState } from 'react';
import {
  AppWindow,
  Calculator,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  FileText,
  Film,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Image as ImageIcon,
  Monitor,
  Search,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { AppItem, InstalledAppInfo } from '../data/launcherData';

type LauncherCategory = 'all' | 'system' | 'devices';

interface DrawerEntry {
  id: string;
  name: string;
  category: 'system' | 'devices' | 'app';
  color: string;
  iconUrl?: string;
  icon: React.ReactNode;
  run: () => void;
}

export interface LumaFolderLauncherProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  apps: AppItem[];
  onLaunchApp: (app: AppItem) => void;
  onOpenWindow: (win: string) => void;
  onOpenSettingsTab: (tab: string) => void;
  onOpenAI: () => void;
}

const ITEMS_PER_PAGE = 40; // 8 columns x 5 rows strictly matching reference!

export const LumaFolderLauncher: React.FC<LumaFolderLauncherProps> = ({
  open,
  onClose,
  isDark,
  apps,
  onLaunchApp,
  onOpenWindow,
  onOpenSettingsTab,
  onOpenAI,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<LauncherCategory>('all');
  const [page, setPage] = useState(0);
  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setPage(0);
    fetch('/api/kernel/apps/installed')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.apps)) setInstalledApps(d.apps);
      })
      .catch(() => {});
  }, [open]);

  const allEntries = useMemo<DrawerEntry[]>(() => {
    const sysApps: DrawerEntry[] = [
      { id: 'sys_explorer', name: 'Проводник', category: 'system', color: 'from-amber-400 to-yellow-500', icon: <FolderOpen className="w-7 h-7 text-white" />, run: () => onOpenWindow('explorer') },
      { id: 'sys_notes', name: 'Заметки', category: 'system', color: 'from-yellow-400 to-amber-500', icon: <StickyNote className="w-7 h-7 text-white" />, run: () => onOpenWindow('notes') },
      { id: 'sys_settings', name: 'Настройки', category: 'system', color: 'from-zinc-500 to-zinc-700', icon: <Settings className="w-7 h-7 text-white" />, run: () => onOpenWindow('settings') },
      { id: 'sys_ai', name: 'Luma AI 2.0', category: 'system', color: 'from-sky-400 via-indigo-500 to-fuchsia-500', icon: <Sparkles className="w-7 h-7 text-white" />, run: () => onOpenAI() },
      { id: 'sys_office', name: 'Luma Office', category: 'system', color: 'from-blue-500 to-indigo-600', icon: <FileText className="w-7 h-7 text-white" />, run: () => onOpenWindow('office') },
      { id: 'sys_photo', name: 'Photo Studio', category: 'system', color: 'from-pink-500 to-rose-600', icon: <ImageIcon className="w-7 h-7 text-white" />, run: () => onOpenWindow('photo_editor') },
      { id: 'sys_cut', name: 'Cut Studio', category: 'system', color: 'from-rose-500 to-orange-500', icon: <Film className="w-7 h-7 text-white" />, run: () => onOpenWindow('cut_studio') },
      { id: 'sys_code', name: 'Code Studio', category: 'system', color: 'from-indigo-500 to-cyan-500', icon: <Code2 className="w-7 h-7 text-white" />, run: () => onOpenWindow('code_studio') },
      { id: 'sys_term', name: 'Терминал', category: 'system', color: 'from-zinc-700 to-zinc-900', icon: <Terminal className="w-7 h-7 text-white" />, run: () => onOpenWindow('terminal') },
      { id: 'sys_taskmgr', name: 'Диспетчер', category: 'system', color: 'from-emerald-500 to-teal-600', icon: <Cpu className="w-7 h-7 text-white" />, run: () => onOpenWindow('taskmgr') },
      { id: 'sys_calc', name: 'Калькулятор', category: 'system', color: 'from-slate-600 to-slate-800', icon: <Calculator className="w-7 h-7 text-white" />, run: () => onOpenWindow('calculator') },
      { id: 'sys_cal', name: 'Календарь', category: 'system', color: 'from-sky-500 to-blue-600', icon: <Calendar className="w-7 h-7 text-white" />, run: () => onOpenWindow('calendar') },
      { id: 'sys_vpn', name: 'Luma VPN', category: 'system', color: 'from-emerald-500 to-cyan-600', icon: <Shield className="w-7 h-7 text-white" />, run: () => onOpenSettingsTab('vpn') },
      { id: 'sys_trash', name: 'Корзина', category: 'system', color: 'from-zinc-600 to-slate-700', icon: <Trash2 className="w-7 h-7 text-white" />, run: () => onOpenWindow('trash') },
      { id: 'sys_uninst', name: 'Удаление ПО', category: 'system', color: 'from-red-500 to-rose-600', icon: <HardDrive className="w-7 h-7 text-white" />, run: () => onOpenWindow('uninstaller') },
    ];

    const deviceEntries: DrawerEntry[] = [
      { id: 'dev_super', name: 'Суперустройство', category: 'devices', color: 'from-sky-500 to-indigo-600', icon: <Smartphone className="w-7 h-7 text-white" />, run: () => onOpenWindow('superdevice') },
      { id: 'dev_connect', name: 'Luma Connect', category: 'devices', color: 'from-violet-500 to-fuchsia-600', icon: <Smartphone className="w-7 h-7 text-white" />, run: () => onOpenWindow('superdevice') },
      { id: 'dev_monitors', name: 'Мониторы (2+)', category: 'devices', color: 'from-cyan-500 to-blue-600', icon: <Monitor className="w-7 h-7 text-white" />, run: () => onOpenSettingsTab('display') },
      { id: 'dev_gamepad', name: 'Геймпады', category: 'devices', color: 'from-purple-500 to-indigo-600', icon: <Gamepad2 className="w-7 h-7 text-white" />, run: () => onOpenWindow('gamepad') },
      { id: 'dev_network', name: 'Сеть и Wi-Fi', category: 'devices', color: 'from-blue-500 to-sky-500', icon: <Wifi className="w-7 h-7 text-white" />, run: () => onOpenSettingsTab('network') },
    ];

    const userApps: DrawerEntry[] = apps.map((a) => ({
      id: `app_${a.id}`,
      name: a.name,
      category: 'app',
      color: 'from-slate-700 to-slate-800',
      iconUrl: a.iconUrl,
      icon: <AppWindow className="w-7 h-7 text-sky-300" />,
      run: () => onLaunchApp(a),
    }));

    const seen = new Set(userApps.map((u) => u.name.toLowerCase()));
    const pcApps: DrawerEntry[] = installedApps
      .filter((a) => !seen.has(a.name.toLowerCase()))
      .slice(0, 60)
      .map((a) => ({
        id: `pc_${a.id}`,
        name: a.name,
        category: 'app',
        color: 'from-zinc-700 to-zinc-800',
        iconUrl: a.exec_path ? `/api/kernel/apps/icon?path=${encodeURIComponent(a.exec_path)}` : undefined,
        icon: <AppWindow className="w-7 h-7 text-zinc-200" />,
        run: () => {
          void fetch('/api/kernel/launch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: a.id, name: a.name, target: a.exec_path, type: 'native' }),
          }).catch(() => {});
        },
      }));

    return [...sysApps, ...deviceEntries, ...userApps, ...pcApps];
  }, [apps, installedApps, onLaunchApp, onOpenWindow, onOpenSettingsTab, onOpenAI]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (category === 'system' && e.category !== 'system') return false;
      if (category === 'devices' && e.category !== 'devices') return false;
      if (q && !e.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allEntries, category, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE);

  if (!open) return null;

  return (
    <div
      style={{ backdropFilter: 'blur(36px) saturate(160%)' }}
      className={`fixed inset-0 z-[520] flex flex-col items-center justify-between pt-12 pb-16 px-8 transition ${
        isDark ? 'bg-black/78 text-white' : 'bg-white/86 text-zinc-900'
      }`}
      onMouseDown={onClose}
    >
      {/* Top Search Bar + Category Filter Pills */}
      <div
        className="w-full max-w-3xl flex flex-col items-center gap-3.5"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="relative w-full max-w-md flex items-center">
          <Search className="w-4 h-4 absolute left-4 opacity-55" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Поиск"
            className={`w-full pl-11 pr-10 py-2.5 rounded-full text-sm outline-none border ${
              isDark
                ? 'bg-white/[0.09] border-white/[0.12] placeholder:text-zinc-400 focus:border-sky-400/50'
                : 'bg-black/[0.06] border-black/[0.08] placeholder:text-zinc-500 focus:border-sky-500/50'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filter Tabs: [ Все ] · [ Системные приложения ] · [ Устройства ] */}
        <div
          className={`inline-flex items-center p-1 rounded-full border ${
            isDark ? 'bg-white/[0.06] border-white/[0.10]' : 'bg-black/[0.05] border-black/[0.08]'
          }`}
        >
          {(
            [
              ['all', 'Все'],
              ['system', 'Системные приложения'],
              ['devices', 'Устройства'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setCategory(id);
                setPage(0);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                category === id
                  ? 'bg-sky-500 text-white shadow-sm'
                  : isDark
                  ? 'text-zinc-300 hover:text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Center 8x5 App Grid with Side Page Arrows */}
      <div
        className="w-full max-w-[1120px] flex-1 flex items-center justify-center relative my-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {totalPages > 1 && safePage > 0 && (
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="absolute -left-2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="w-full grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-x-5 gap-y-6 px-10">
          {pageItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onClose();
                item.run();
              }}
              className="flex flex-col items-center gap-2 group cursor-pointer"
            >
              <div
                className={`relative w-[62px] h-[62px] rounded-[18px] bg-gradient-to-br ${item.color} flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.45)] group-hover:scale-108 transition-transform overflow-hidden`}
              >
                <span>{item.icon}</span>
                {item.iconUrl && (
                  <img
                    src={item.iconUrl}
                    alt=""
                    className="absolute inset-0 m-auto w-9 h-9 object-contain"
                    onLoad={(e) => {
                      const prev = e.currentTarget.previousElementSibling as HTMLElement | null;
                      if (prev) prev.style.opacity = '0';
                    }}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                )}
              </div>
              <span className="text-[12px] font-medium truncate max-w-[96px] opacity-90 group-hover:opacity-100">
                {item.name}
              </span>
            </button>
          ))}
        </div>

        {totalPages > 1 && safePage < totalPages - 1 && (
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="absolute -right-2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Pagination Dots */}
      <div className="flex items-center gap-2" onMouseDown={(e) => e.stopPropagation()}>
        {Array.from({ length: totalPages }, (_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setPage(idx)}
            className={`h-2 rounded-full transition-all cursor-pointer ${
              idx === safePage ? 'w-5 bg-white' : 'w-2 bg-white/35 hover:bg-white/60'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
