import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AppWindow,
  Bluetooth,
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
  Layers,
  Monitor,
  Network,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Wifi,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { AppItem, InstalledAppInfo } from '../data/launcherData';

type LauncherCategory = 'all' | 'system' | 'devices';

interface DrawerEntry {
  id: string;
  addon?: string;
  name: string;
  subtitle?: string;
  category: 'system' | 'devices' | 'app';
  color: string;
  iconUrl?: string;
  icon: React.ReactNode;
  run: () => void;
}

export interface LumaFolderLauncherProps {
  missingApps: string[];
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  apps: AppItem[];
  onLaunchApp: (app: AppItem) => void;
  onOpenWindow: (win: string) => void;
  onOpenSettingsTab: (tab: string) => void;
  onOpenAI: () => void;
}

const ITEMS_PER_PAGE = 40; // 8 columns x 5 rows

export const LumaFolderLauncher: React.FC<LumaFolderLauncherProps> = ({
  missingApps,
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
  const [loadingApps, setLoadingApps] = useState(false);
  const [liveDevices, setLiveDevices] = useState<
    { id: string; name: string; subtitle: string; kind: 'monitor' | 'disk' | 'wifi' | 'ethernet' | 'bt' | 'phone' | 'hw'; targetTab: string; targetWin?: string }[]
  >([]);

  const loadAllInventory = async (force = false) => {
    setLoadingApps(true);
    try {
      const [appsRes, monRes, sysRes, btRes, ethRes, sdRes] = await Promise.allSettled([
        fetch(`/api/kernel/installed-apps${force ? '?refresh=1' : ''}`).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/kernel/monitors/status').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/kernel/system').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/kernel/bluetooth/devices').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/kernel/ethernet/status').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/kernel/superdevice/status').then((r) => (r.ok ? r.json() : null)),
      ]);

      if (appsRes.status === 'fulfilled' && appsRes.value) {
        const list = Array.isArray(appsRes.value.apps)
          ? appsRes.value.apps
          : Array.isArray(appsRes.value.items)
          ? appsRes.value.items
          : [];
        setInstalledApps(list);
      }

      const devs: typeof liveDevices = [];
      const seenDev = new Set<string>();
      const pushDev = (item: (typeof liveDevices)[number]) => {
        const key = item.name.toLowerCase();
        if (seenDev.has(key)) return;
        seenDev.add(key);
        devs.push(item);
      };

      if (monRes.status === 'fulfilled' && Array.isArray(monRes.value?.monitors)) {
        for (const m of monRes.value.monitors) {
          pushDev({
            id: `mon_${m.index}`,
            name: m.name || `Экран ${m.index}`,
            subtitle: `${m.width}×${m.height} · ${m.refresh_hz || 60} Гц`,
            kind: 'monitor',
            targetTab: 'display_brightness',
          });
        }
      }
      if (sysRes.status === 'fulfilled' && Array.isArray(sysRes.value?.disks)) {
        for (const dk of sysRes.value.disks) {
          pushDev({
            id: `disk_${dk.mount || dk.name}`,
            name: `Диск ${dk.mount || dk.name}`,
            subtitle: `${Math.round(dk.free_gb || 0)} ГБ своб.`,
            kind: 'disk',
            targetTab: 'storage',
            targetWin: 'explorer',
          });
        }
      }
      if (ethRes.status === 'fulfilled' && Array.isArray(ethRes.value?.adapters)) {
        for (const ad of ethRes.value.adapters) {
          pushDev({
            id: `eth_${ad.name}`,
            name: ad.name,
            subtitle: ad.connected ? ad.link_speed || 'Ethernet подключён' : ad.enabled ? 'Кабель не подключён' : 'Отключён',
            kind: 'ethernet',
            targetTab: 'network',
          });
        }
      }
      if (btRes.status === 'fulfilled' && Array.isArray(btRes.value?.devices)) {
        for (const b of btRes.value.devices.slice(0, 12)) {
          pushDev({
            id: `bt_${b.address || b.name}`,
            name: b.name || 'Bluetooth',
            subtitle: b.connected ? 'Подключено (BT)' : 'Сопряжено (BT)',
            kind: 'bt',
            targetTab: 'bluetooth',
          });
        }
      }
      if (sdRes.status === 'fulfilled' && Array.isArray(sdRes.value?.nodes)) {
        for (const n of sdRes.value.nodes) {
          if (n.kind === 'phone' || n.kind === 'wireless') {
            pushDev({
              id: `sd_${n.id}`,
              name: n.name,
              subtitle: n.subtitle || 'Суперустройство',
              kind: 'phone',
              targetTab: 'superdevice',
              targetWin: 'superdevice',
            });
          }
        }
      }
      setLiveDevices(devs);
    } finally {
      setLoadingApps(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setPage(0);
    void loadAllInventory(false);
  }, [open]);

  const allEntries = useMemo<DrawerEntry[]>(() => {
    const sysApps: DrawerEntry[] = [
      { id: 'sys_explorer', name: 'Проводник', subtitle: 'Файлы и диски', category: 'system', color: 'from-amber-400 to-yellow-500', icon: <FolderOpen className="w-7 h-7 text-white" />, run: () => onOpenWindow('explorer') },
      { id: 'sys_notes', addon: 'notes', name: 'Заметки', subtitle: 'Luma Notes & Canvas', category: 'system', color: 'from-yellow-400 to-amber-500', icon: <StickyNote className="w-7 h-7 text-white" />, run: () => onOpenWindow('notes') },
      { id: 'sys_settings', name: 'Настройки', subtitle: 'Параметры ОС', category: 'system', color: 'from-zinc-500 to-zinc-700', icon: <Settings className="w-7 h-7 text-white" />, run: () => onOpenWindow('settings') },
      { id: 'sys_ai', name: 'Luma AI', subtitle: 'ИИ 2 100+ параметров', category: 'system', color: 'from-sky-400 via-indigo-500 to-fuchsia-500', icon: <Sparkles className="w-7 h-7 text-white" />, run: () => onOpenAI() },
      { id: 'sys_broadcast', addon: 'broadcast_studio', name: 'Broadcast Studio', subtitle: 'Запись и стрим (все кодеки)', category: 'system', color: 'from-rose-600 to-purple-700', icon: <Film className="w-7 h-7 text-white" />, run: () => onOpenWindow('broadcast_studio') },
      { id: 'sys_store', name: 'Luma Store', subtitle: 'Установка и обновления', category: 'system', color: 'from-blue-500 to-cyan-500', icon: <Layers className="w-7 h-7 text-white" />, run: () => onOpenWindow('app_store') },
      { id: 'sys_office', addon: 'office', name: 'Luma Office', subtitle: 'Документы и таблицы', category: 'system', color: 'from-blue-500 to-indigo-600', icon: <FileText className="w-7 h-7 text-white" />, run: () => onOpenWindow('office') },
      { id: 'sys_photo', addon: 'photo_editor', name: 'Photo Studio', subtitle: 'Редактор фото', category: 'system', color: 'from-pink-500 to-rose-600', icon: <ImageIcon className="w-7 h-7 text-white" />, run: () => onOpenWindow('photo_editor') },
      { id: 'sys_cut', addon: 'cut_studio', name: 'Cut Studio', subtitle: 'Видеомонтаж', category: 'system', color: 'from-rose-500 to-orange-500', icon: <Film className="w-7 h-7 text-white" />, run: () => onOpenWindow('cut_studio') },
      { id: 'sys_code', addon: 'code_studio', name: 'Code Studio', subtitle: 'IDE и скрипты', category: 'system', color: 'from-indigo-500 to-cyan-500', icon: <Code2 className="w-7 h-7 text-white" />, run: () => onOpenWindow('code_studio') },
      { id: 'sys_sdk', addon: 'sdk_studio', name: 'Developer SDK Studio', category: 'system', color: 'from-purple-600 to-blue-600', icon: <Terminal className="w-7 h-7 text-white" />, run: () => onOpenWindow('sdk_studio') },
      { id: 'sys_term', name: 'Терминал', subtitle: 'Консоль ОС', category: 'system', color: 'from-zinc-700 to-zinc-900', icon: <Terminal className="w-7 h-7 text-white" />, run: () => onOpenWindow('terminal') },
      { id: 'sys_taskmgr', name: 'Диспетчер задач', subtitle: 'Процессы и GPU', category: 'system', color: 'from-emerald-500 to-teal-600', icon: <Cpu className="w-7 h-7 text-white" />, run: () => onOpenWindow('taskmgr') },
      { id: 'sys_utils', name: 'Утилиты ОС', subtitle: 'Диагностика и очистка', category: 'system', color: 'from-cyan-500 to-teal-600', icon: <Wrench className="w-7 h-7 text-white" />, run: () => onOpenWindow('utilities') },
      { id: 'sys_tracker', addon: 'tracker', name: 'Трекер времени', subtitle: 'Экранное время', category: 'system', color: 'from-violet-500 to-purple-600', icon: <Activity className="w-7 h-7 text-white" />, run: () => onOpenWindow('tracker') },
      { id: 'sys_scenarios', addon: 'scenarios', name: 'Сценарии', subtitle: 'Автоматизация', category: 'system', color: 'from-amber-500 to-orange-600', icon: <Zap className="w-7 h-7 text-white" />, run: () => onOpenWindow('scenarios') },
      { id: 'sys_calc', addon: 'calculator', name: 'Калькулятор', subtitle: 'Инженерный', category: 'system', color: 'from-slate-600 to-slate-800', icon: <Calculator className="w-7 h-7 text-white" />, run: () => onOpenWindow('calculator') },
      { id: 'sys_cal', addon: 'calendar', name: 'Календарь', subtitle: 'События и даты', category: 'system', color: 'from-sky-500 to-blue-600', icon: <Calendar className="w-7 h-7 text-white" />, run: () => onOpenWindow('calendar') },
      { id: 'sys_vpn', addon: 'vpn', name: 'Luma VPN', subtitle: 'Защищённый канал', category: 'system', color: 'from-emerald-500 to-cyan-600', icon: <Shield className="w-7 h-7 text-white" />, run: () => onOpenWindow('luma_vpn') },
      { id: 'sys_apps', name: 'Все программы', subtitle: 'Каталог приложений', category: 'system', color: 'from-blue-600 to-sky-500', icon: <Layers className="w-7 h-7 text-white" />, run: () => onOpenWindow('apps') },
      { id: 'sys_trash', name: 'Корзина', subtitle: 'Удалённые файлы', category: 'system', color: 'from-zinc-600 to-slate-700', icon: <Trash2 className="w-7 h-7 text-white" />, run: () => onOpenWindow('trash') },
      { id: 'sys_uninst', name: 'Удаление ПО', subtitle: 'Деинсталлятор', category: 'system', color: 'from-red-500 to-rose-600', icon: <HardDrive className="w-7 h-7 text-white" />, run: () => onOpenWindow('uninstaller') },
    ];

    const baseDevices: DrawerEntry[] = [
      { id: 'dev_connect', addon: 'connect20', name: 'Luma Connect', subtitle: 'Смартфон, QR и экран', category: 'devices', color: 'from-sky-500 to-indigo-600', icon: <Smartphone className="w-7 h-7 text-white" />, run: () => onOpenWindow('connect20') },
      { id: 'dev_monitors', name: 'Дисплеи и яркость', subtitle: 'Мониторы и DDC/CI', category: 'devices', color: 'from-cyan-500 to-blue-600', icon: <Monitor className="w-7 h-7 text-white" />, run: () => onOpenSettingsTab('display_brightness') },
      { id: 'dev_gamepad', addon: 'gamepad', name: 'Геймпады', subtitle: 'Контроллеры', category: 'devices', color: 'from-purple-500 to-indigo-600', icon: <Gamepad2 className="w-7 h-7 text-white" />, run: () => onOpenWindow('gamepad') },
      { id: 'dev_wifi', name: 'Wi-Fi и Сеть', subtitle: 'Беспроводная сеть', category: 'devices', color: 'from-blue-500 to-sky-500', icon: <Wifi className="w-7 h-7 text-white" />, run: () => onOpenSettingsTab('network') },
      { id: 'dev_bt', name: 'Bluetooth и 2.4 ГГц', subtitle: 'Периферия', category: 'devices', color: 'from-indigo-500 to-blue-600', icon: <Bluetooth className="w-7 h-7 text-white" />, run: () => onOpenSettingsTab('bluetooth') },
    ];

    const discoveredDevices: DrawerEntry[] = liveDevices.map((d) => ({
      id: `live_${d.id}`,
      name: d.name,
      subtitle: d.subtitle,
      category: 'devices',
      color:
        d.kind === 'monitor'
          ? 'from-sky-500 to-cyan-600'
          : d.kind === 'disk'
          ? 'from-amber-500 to-orange-600'
          : d.kind === 'ethernet'
          ? 'from-emerald-500 to-teal-600'
          : d.kind === 'bt'
          ? 'from-blue-600 to-indigo-600'
          : 'from-violet-500 to-fuchsia-600',
      icon:
        d.kind === 'monitor' ? (
          <Monitor className="w-7 h-7 text-white" />
        ) : d.kind === 'disk' ? (
          <HardDrive className="w-7 h-7 text-white" />
        ) : d.kind === 'ethernet' ? (
          <Network className="w-7 h-7 text-white" />
        ) : d.kind === 'bt' ? (
          <Bluetooth className="w-7 h-7 text-white" />
        ) : (
          <Smartphone className="w-7 h-7 text-white" />
        ),
      run: () => (d.targetWin ? onOpenWindow(d.targetWin) : onOpenSettingsTab(d.targetTab)),
    }));

    const seenNames = new Set<string>();
    const userApps: DrawerEntry[] = [];
    for (const a of apps) {
      const k = a.name.toLowerCase();
      if (seenNames.has(k)) continue;
      seenNames.add(k);
      userApps.push({
        id: `app_${a.id}`,
        name: a.name,
        subtitle: a.category || 'Приложение',
        category: 'app',
        color: isDark ? 'from-slate-700 to-slate-800' : 'from-slate-200 to-slate-300',
        iconUrl: a.iconUrl,
        icon: <AppWindow className={`w-7 h-7 ${isDark ? 'text-sky-300' : 'text-sky-700'}`} />,
        run: () => onLaunchApp(a),
      });
    }

    const pcApps: DrawerEntry[] = [];
    for (const a of installedApps) {
      const k = (a.name || '').toLowerCase().trim();
      if (!k || seenNames.has(k)) continue;
      seenNames.add(k);
      pcApps.push({
        id: `pc_${a.id}`,
        name: a.name,
        subtitle: a.category || a.publisher || 'Windows',
        category: 'app',
        color: isDark ? 'from-zinc-700 to-zinc-800' : 'from-zinc-200 to-zinc-300',
        iconUrl: a.icon_url || (a.exec_path ? `/api/kernel/app-icon?path=${encodeURIComponent(a.exec_path)}` : undefined),
        icon: <AppWindow className={`w-7 h-7 ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`} />,
        run: () => {
          void fetch('/api/kernel/launch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: a.id, name: a.name, target: a.exec_path, path: a.exec_path, type: 'native' }),
          }).catch(() => {});
        },
      });
    }

    return [...sysApps, ...baseDevices, ...discoveredDevices, ...userApps, ...pcApps].filter(a => !a.addon || !missingApps.includes(a.addon));
  }, [missingApps, apps, installedApps, liveDevices, isDark, onLaunchApp, onOpenWindow, onOpenSettingsTab, onOpenAI]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (category === 'system' && e.category !== 'system') return false;
      if (category === 'devices' && e.category !== 'devices') return false;
      if (q && !e.name.toLowerCase().includes(q) && !(e.subtitle || '').toLowerCase().includes(q)) return false;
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
        isDark ? 'bg-black/82 text-white' : 'bg-white/90 text-zinc-900'
      }`}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (category !== 'all') {
          setCategory('all');
          setPage(0);
        } else {
          onClose();
        }
      }}
    >
      {/* Top Search Bar + Category Filter Pills + Close & Refresh */}
      <div
        className="w-full max-w-4xl flex flex-col items-center gap-3.5"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="relative w-full max-w-md flex items-center gap-2">
          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 absolute left-4 opacity-55" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Поиск среди всех приложений, системных модулей и устройств…"
              className={`w-full pl-11 pr-10 py-2.5 rounded-full text-sm outline-none border ${
                isDark
                  ? 'bg-white/[0.09] border-white/[0.14] text-white placeholder:text-zinc-400 focus:border-[var(--luma-accent)]'
                  : 'bg-black/[0.06] border-black/[0.12] text-zinc-900 placeholder:text-zinc-500 focus:border-[var(--luma-accent)]'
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
          <button
            type="button"
            onClick={() => void loadAllInventory(true)}
            title="Обновить список установленных приложений и устройств"
            className={`p-2.5 rounded-full border transition cursor-pointer ${
              isDark ? 'bg-white/[0.08] border-white/12 hover:bg-white/15' : 'bg-black/[0.05] border-black/10 hover:bg-black/10'
            }`}
          >
            <RefreshCw className={`w-4 h-4 ${loadingApps ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Закрыть (Esc / ПКМ)"
            className={`p-2.5 rounded-full border transition cursor-pointer ${
              isDark ? 'bg-white/[0.08] border-white/12 hover:bg-white/15' : 'bg-black/[0.05] border-black/10 hover:bg-black/10'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div
          className={`inline-flex items-center p-1 rounded-full border ${
            isDark ? 'bg-white/[0.06] border-white/[0.12]' : 'bg-black/[0.05] border-black/[0.10]'
          }`}
        >
          {(
            [
              ['all', `Все (${allEntries.length})`],
              ['system', `Системные (${allEntries.filter((x) => x.category === 'system').length})`],
              ['devices', `Устройства (${allEntries.filter((x) => x.category === 'devices').length})`],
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
                  ? 'bg-[var(--luma-accent)] text-white shadow-sm'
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
        className="w-full max-w-[1140px] flex-1 flex items-center justify-center relative my-4 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {totalPages > 1 && safePage > 0 && (
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className={`absolute left-0 z-10 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition ${
              isDark ? 'bg-white/12 hover:bg-white/25 text-white' : 'bg-black/10 hover:bg-black/20 text-zinc-900'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {pageItems.length === 0 ? (
          <div className="text-sm opacity-65">По запросу «{query}» ничего не найдено</div>
        ) : (
          <div className="w-full grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-x-5 gap-y-5 px-12 py-2">
            {pageItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onClose();
                  item.run();
                }}
                title={item.subtitle ? `${item.name} — ${item.subtitle}` : item.name}
                className="flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <div
                  className={`relative w-[62px] h-[62px] rounded-[18px] bg-gradient-to-br ${item.color} flex items-center justify-center shadow-[0_10px_26px_rgba(0,0,0,0.32)] group-hover:scale-108 transition-transform overflow-hidden`}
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
                <span className="text-[12px] font-medium truncate max-w-[100px] opacity-90 group-hover:opacity-100">
                  {item.name}
                </span>
                {item.subtitle && (
                  <span className="text-[9.5px] truncate max-w-[100px] opacity-50 leading-none">
                    {item.subtitle}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {totalPages > 1 && safePage < totalPages - 1 && (
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className={`absolute right-0 z-10 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition ${
              isDark ? 'bg-white/12 hover:bg-white/25 text-white' : 'bg-black/10 hover:bg-black/20 text-zinc-900'
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Pagination Dots */}
      <div
        className="flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {Array.from({ length: totalPages }, (_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setPage(idx)}
            className={`h-2 rounded-full transition-all cursor-pointer ${
              idx === safePage
                ? 'w-5 bg-[var(--luma-accent)]'
                : isDark
                ? 'w-2 bg-white/35 hover:bg-white/60'
                : 'w-2 bg-black/25 hover:bg-black/45'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
