import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Boxes,
  Calculator,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Code2,
  Cpu,
  Download,
  FileText,
  Film,
  FolderOpen,
  Gamepad2,
  Github,
  Globe,
  Image,
  Info,
  Layers,
  Mic,
  PackageX,
  Play,
  Radio,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  StickyNote,
  Store,
  Terminal,
  Timer,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import type { CustomSystemAppSpec } from './LumaAppBuilderModal';

export interface StoreAppEntry {
  id: string;
  name: string;
  category: string;
  version: string;
  min_os_version: string;
  size_mb: number;
  icon: string;
  color: string;
  author: string;
  removable: boolean;
  core: boolean;
  standalone?: boolean;
  summary: string;
  description: string;
  changelog: string;
  module_url?: string;
  bundle_url?: string;
  bundle_mode?: string;
  installed: boolean;
  installed_version: string;
  remote_version: string;
  update_available: boolean;
  has_local_module: boolean;
  has_override_bundle?: boolean;
  override_version?: string;
  runtime_mode?: 'builtin' | 'standalone_override' | string;
  updated_at_ms?: number;
}

export interface LumaAppStoreWindowProps {
  isDark: boolean;
  osVersion?: string;
  onLaunchApp: (appId: string) => void;
  onUninstalledIdsChange?: (ids: string[]) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

const renderStoreIcon = (name: string) => {
  const cls = 'w-5 h-5 text-white';
  switch (name) {
    case 'Radio':
      return <Radio className={cls} />;
    case 'Globe':
      return <Globe className={cls} />;
    case 'Mic':
      return <Mic className={cls} />;
    case 'Smartphone':
      return <Smartphone className={cls} />;
    case 'Sparkles':
      return <Sparkles className={cls} />;
    case 'FolderOpen':
      return <FolderOpen className={cls} />;
    case 'Settings':
      return <Settings className={cls} />;
    case 'Store':
      return <Store className={cls} />;
    case 'FileText':
      return <FileText className={cls} />;
    case 'Image':
      return <Image className={cls} />;
    case 'Film':
      return <Film className={cls} />;
    case 'Code2':
      return <Code2 className={cls} />;
    case 'Terminal':
      return <Terminal className={cls} />;
    case 'Cpu':
      return <Cpu className={cls} />;
    case 'StickyNote':
      return <StickyNote className={cls} />;
    case 'Calendar':
      return <Calendar className={cls} />;
    case 'Calculator':
      return <Calculator className={cls} />;
    case 'Gamepad2':
      return <Gamepad2 className={cls} />;
    case 'Zap':
      return <Zap className={cls} />;
    case 'Timer':
      return <Timer className={cls} />;
    case 'Wrench':
      return <Wrench className={cls} />;
    case 'PackageX':
      return <PackageX className={cls} />;
    case 'Trash2':
      return <Trash2 className={cls} />;
    case 'Boxes':
      return <Boxes className={cls} />;
    case 'Shield':
    case 'ShieldCheck':
      return <Shield className={cls} />;
    case 'Rocket':
      return <Rocket className={cls} />;
    default:
      return <Store className={cls} />;
  }
};

export const LumaAppStoreWindow: React.FC<LumaAppStoreWindowProps> = ({
  isDark,
  osVersion = '2.1.2',
  onLaunchApp,
  onUninstalledIdsChange,
  onPushToast,
}) => {
  const [apps, setApps] = useState<StoreAppEntry[]>([]);
  const [customApps, setCustomApps] = useState<CustomSystemAppSpec[]>([]);
  const [selectedId, setSelectedId] = useState<string>('broadcast_studio');
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('Все');
  const [filterTab, setFilterTab] = useState<'all' | 'standalone' | 'installed' | 'updates' | 'removed' | 'custom'>('all');
  const [checking, setChecking] = useState(false);
  const [busyId, setBusyId] = useState<string>('');
  const [manifestUrl, setManifestUrl] = useState('');
  const [lastCheckMs, setLastCheckMs] = useState(0);

  const notifyModulesChanged = () => {
    window.dispatchEvent(new CustomEvent('luma-store-modules-changed'));
  };

  const syncCustomApps = useCallback(async () => {
    try {
      const r = await fetch('/api/kernel/custom-apps', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (Array.isArray(d?.apps)) setCustomApps(d.apps);
    } catch {
      /* ignore */
    }
  }, []);

  const syncApps = useCallback(async () => {
    try {
      const r = await fetch('/api/kernel/store/apps');
      if (!r.ok) return;
      const d = await r.json();
      if (Array.isArray(d?.apps)) {
        setApps(d.apps);
        if (Array.isArray(d?.uninstalled_ids)) {
          onUninstalledIdsChange?.(d.uninstalled_ids);
        }
        if (d?.manifest_url) setManifestUrl(String(d.manifest_url));
        if (d?.last_check_ms) setLastCheckMs(Number(d.last_check_ms));
      }
    } catch {
      /* offline */
    }
  }, [onUninstalledIdsChange]);

  useEffect(() => {
    void syncApps();
    void syncCustomApps();
    const onCustomChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (Array.isArray(detail?.apps)) setCustomApps(detail.apps);
      else void syncCustomApps();
    };
    window.addEventListener('luma-custom-apps-changed', onCustomChanged);
    return () => window.removeEventListener('luma-custom-apps-changed', onCustomChanged);
  }, [syncApps, syncCustomApps]);

  const toggleBatchSelect = (appId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  };

  const deleteCustomApp = async (app: CustomSystemAppSpec) => {
    const r = await fetch('/api/kernel/custom-apps/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: app.id }),
    }).catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      if (Array.isArray(d?.apps)) {
        setCustomApps(d.apps);
        window.dispatchEvent(new CustomEvent('luma-custom-apps-changed', { detail: { apps: d.apps } }));
      }
      onPushToast('Luma Store', `Пользовательское приложение «${app.name}» удалено`, 'info');
    }
  };

  const checkGitHubUpdates = async () => {
    setChecking(true);
    try {
      const r = await fetch('/api/kernel/store/check-updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const d = await r.json();
      if (Array.isArray(d?.apps)) {
        setApps(d.apps);
        setLastCheckMs(Date.now());
      }
      if (d?.ok) {
        onPushToast('Магазин приложений Luma', d.detail || 'Каталог GitHub синхронизирован без изменения ОС', 'success');
      } else {
        onPushToast('Магазин приложений Luma', d?.error || 'Нет связи с GitHub', 'warning');
      }
    } catch {
      onPushToast('Магазин приложений Luma', 'Не удалось проверить обновления', 'warning');
    } finally {
      setChecking(false);
    }
  };

  const applyStoreAction = async (app: StoreAppEntry, action: 'install' | 'uninstall' | 'update' | 'rollback') => {
    setBusyId(app.id);
    try {
      const r = await fetch(`/api/kernel/store/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: app.id }),
      });
      const d = await r.json();
      if (d?.ok) {
        if (Array.isArray(d?.apps)) {
          setApps(d.apps);
          onUninstalledIdsChange?.(
            d.apps.filter((a: StoreAppEntry) => !a.installed).map((a: StoreAppEntry) => a.id)
          );
        }
        notifyModulesChanged();
        if (action === 'uninstall') {
          onPushToast('Luma Store', `Дополнение «${app.name}» удалено (можно вернуть в любой момент)`, 'info');
        } else if (action === 'install') {
          onPushToast('Luma Store', `Дополнение «${app.name}» установлено и готово к запуску`, 'success');
        } else if (action === 'rollback') {
          onPushToast('Luma Store · Откат модуля', d?.detail || `Модуль «${app.name}» сброшен к встроенной версии`, 'info');
        } else {
          onPushToast(
            'Luma Store · Независимое обновление',
            d?.detail || `«${app.name}» обновлено до v${app.remote_version} (ОС осталась v${osVersion})`,
            'success'
          );
        }
      } else {
        onPushToast('Luma Store', d?.error || 'Операция не выполнена', 'warning');
      }
    } catch {
      onPushToast('Luma Store', 'Ошибка связи с ядром LumaCore', 'warning');
    } finally {
      setBusyId('');
    }
  };

  const runBatchUpdate = async (idsToUpdate: string[]) => {
    const unique = Array.from(new Set(idsToUpdate.filter(Boolean)));
    if (unique.length === 0) return;
    setBatchUpdating(true);
    try {
      const r = await fetch('/api/kernel/store/update-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: unique }),
      });
      const d = await r.json();
      if (Array.isArray(d?.apps)) {
        setApps(d.apps);
        onUninstalledIdsChange?.(
          d.apps.filter((a: StoreAppEntry) => !a.installed).map((a: StoreAppEntry) => a.id)
        );
      }
      setSelectedBatchIds([]);
      notifyModulesChanged();
      if (d?.ok) {
        onPushToast(
          'Пакетное обновление дополнений',
          `${d.detail || `Обновлено: ${unique.length}`} · Luma OS v${osVersion} без изменений`,
          'success'
        );
      } else {
        onPushToast('Пакетное обновление', d?.error || 'Часть модулей не удалось обновить', 'warning');
      }
    } catch {
      onPushToast('Пакетное обновление', 'Ошибка связи с LumaCore', 'warning');
    } finally {
      setBatchUpdating(false);
    }
  };

  const updateAllAvailable = async () => {
    const toUpd = apps.filter((a) => a.update_available).map((a) => a.id);
    if (toUpd.length === 0) {
      await checkGitHubUpdates();
      return;
    }
    await runBatchUpdate(toUpd);
  };

  const categories = useMemo(() => {
    const set = new Set<string>(['Все']);
    apps.forEach((a) => set.add(a.category));
    return Array.from(set);
  }, [apps]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((a) => {
      if (filterTab === 'standalone' && a.core) return false;
      if (filterTab === 'installed' && !a.installed) return false;
      if (filterTab === 'updates' && !a.update_available) return false;
      if (filterTab === 'removed' && a.installed) return false;
      if (category !== 'Все' && a.category !== category) return false;
      if (q && !`${a.name} ${a.summary} ${a.description} ${a.category} ${a.id}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [apps, filterTab, category, query]);

  const selected = useMemo(
    () => apps.find((a) => a.id === selectedId) || filtered[0] || apps[0] || null,
    [apps, filtered, selectedId]
  );

  const updatesCount = apps.filter((a) => a.update_available).length;
  const removedCount = apps.filter((a) => !a.installed).length;
  const standaloneCount = apps.filter((a) => !a.core).length;

  const bgMain = isDark ? 'bg-[#0b0e14] text-zinc-100' : 'bg-[#f6f7fb] text-zinc-900';
  const cardBg = isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white border-zinc-200/90';

  return (
    <div className={`h-full w-full flex flex-col overflow-hidden ${bgMain}`}>
      {/* Header Toolbar */}
      <div className={`px-4 py-3 border-b flex flex-wrap items-center gap-3 ${isDark ? 'border-white/10 bg-black/25' : 'border-zinc-200 bg-white/80'}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-500/20">
            <Store className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-black tracking-tight flex items-center gap-2 flex-wrap">
              Магазин приложений Luma
              <a className="px-2 py-1 rounded-lg bg-cyan-500/15 text-cyan-500 text-xs" href="https://github.com/Tveexty/L_H-3.0/tree/release/2.2/builds/2.2.0" target="_blank" rel="noreferrer">
                Luma Store и Browser · Windows, Android, TV ↗
              </a>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center gap-1">
                <Github className="w-3 h-3" /> Независимые дополнения
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400">
                ОС v{osVersion} (не меняется)
              </span>
            </div>
            <div className="text-[11px] opacity-65">
              {standaloneCount} автономных приложений отделены от ОС · выбирайте галочкой 1–3 модуля и обновляйте их отдельно через GitHub
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-[200px] max-w-sm relative ml-auto">
          <Search className="w-4 h-4 opacity-50 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск дополнений..."
            className={`w-full pl-9 pr-3 py-1.5 rounded-xl text-xs border outline-none ${
              isDark
                ? 'bg-white/[0.06] border-white/10 focus:border-sky-500 text-white'
                : 'bg-zinc-100 border-zinc-200 focus:border-sky-500 text-zinc-900'
            }`}
          />
        </div>

        <button
          type="button"
          onClick={() => {
            onLaunchApp('code_studio');
            window.setTimeout(() => window.dispatchEvent(new CustomEvent('luma-open-app-builder')), 120);
          }}
          className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          title="Создать своё системное приложение в Luma Code Studio"
        >
          <Rocket className="w-3.5 h-3.5" /> + Своё приложение
        </button>

        <button
          type="button"
          onClick={() => void checkGitHubUpdates()}
          disabled={checking}
          className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Проверка GitHub…' : 'Проверить обновления'}
        </button>

        {selectedBatchIds.length > 0 && (
          <button
            type="button"
            disabled={batchUpdating}
            onClick={() => void runBatchUpdate(selectedBatchIds)}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-500/20 disabled:opacity-60"
          >
            <Layers className="w-3.5 h-3.5" />
            {batchUpdating ? 'Обновление…' : `Обновить выбранные (${selectedBatchIds.length})`}
          </button>
        )}

        {updatesCount > 0 && selectedBatchIds.length === 0 && (
          <button
            type="button"
            disabled={batchUpdating}
            onClick={() => void updateAllAvailable()}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Обновить все ({updatesCount})
          </button>
        )}
      </div>

      {/* Independent Architecture & Multi-Select Info Strip */}
      <div className={`px-4 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] ${isDark ? 'border-white/[0.06] bg-emerald-950/20 text-emerald-200/90' : 'border-emerald-200/70 bg-emerald-50 text-emerald-900'}`}>
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>
            <b>Архитектура модульных дополнений:</b> все {standaloneCount} приложений обновляются независимо из <code className="font-mono">apps/&lt;id&gt;/</code> — версия Luma OS <b>v{osVersion}</b> остаётся прежней!
          </span>
        </div>
        <div className="flex items-center gap-2">
          {selectedBatchIds.length > 0 ? (
            <button
              type="button"
              onClick={() => setSelectedBatchIds([])}
              className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 font-bold cursor-pointer"
            >
              Снять выбор ({selectedBatchIds.length})
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                const updIds = apps.filter((a) => !a.core && a.update_available).map((a) => a.id);
                if (updIds.length > 0) setSelectedBatchIds(updIds);
                else setSelectedBatchIds(apps.filter((a) => !a.core && a.installed).slice(0, 3).map((a) => a.id));
              }}
              className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 font-bold cursor-pointer"
            >
              Выбрать для пакетного обновления
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs + Category Pills */}
      <div className={`px-4 py-2 border-b flex flex-wrap items-center gap-2 ${isDark ? 'border-white/[0.07]' : 'border-zinc-200/80'}`}>
        {(
          [
            { id: 'all', label: `Все (${apps.length + customApps.length})` },
            { id: 'standalone', label: `Дополнения ОС (${standaloneCount})` },
            { id: 'installed', label: `Установленные (${apps.length - removedCount})` },
            { id: 'updates', label: `Обновления (${updatesCount})` },
            { id: 'custom', label: `Мои из Code Studio (${customApps.length})` },
            { id: 'removed', label: `Удалённые (${removedCount})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilterTab(t.id)}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
              filterTab === t.id
                ? 'bg-sky-500 text-white'
                : isDark
                ? 'bg-white/[0.05] text-zinc-300 hover:bg-white/10'
                : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            {t.label}
          </button>
        ))}

        <div className="h-4 w-px bg-white/10 mx-1 hidden sm:block" />

        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                category === cat
                  ? isDark
                    ? 'bg-white/15 text-white'
                    : 'bg-zinc-900 text-white'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split View: Catalog Grid + App Details Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Catalog List */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-2 gap-3 content-start">
          {(filterTab === 'custom' || (filterTab === 'all' && category === 'Все')) &&
            customApps
              .filter((ca) => !query.trim() || `${ca.name} ${ca.description} ${ca.category}`.toLowerCase().includes(query.trim().toLowerCase()))
              .map((ca) => (
                <div
                  key={`custom_${ca.id}`}
                  className={`rounded-2xl border p-3.5 transition flex items-start gap-3 ${cardBg} border-fuchsia-500/35`}
                >
                  <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${ca.color || 'from-fuchsia-500 to-sky-500'} flex items-center justify-center shrink-0 shadow-md`}>
                    {renderStoreIcon(ca.icon || 'Rocket')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold truncate">{ca.name}</div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 shrink-0">
                        v{ca.version || '1.0.0'}
                      </span>
                    </div>
                    <div className="text-[10.5px] opacity-65 mt-0.5 flex items-center gap-2">
                      <span>{ca.category || 'Мои приложения'}</span>
                      <span>·</span>
                      <span className="text-fuchsia-400 font-semibold">Создано в Code Studio</span>
                    </div>
                    <div className="text-[11px] opacity-80 mt-1.5 line-clamp-2 leading-snug">
                      {ca.description || 'Пользовательское приложение Luma OS'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('luma-open-custom-app', { detail: { id: ca.id } }))}
                        className="px-2.5 py-1 rounded-lg bg-fuchsia-500 hover:bg-fuchsia-400 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Открыть
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteCustomApp(ca)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer ml-auto"
                      >
                        <Trash2 className="w-3 h-3" /> Удалить
                      </button>
                    </div>
                  </div>
                </div>
              ))}
          {filterTab !== 'custom' && filtered.map((app) => {
            const isSel = selected?.id === app.id;
            const isBusy = busyId === app.id;
            const isChecked = selectedBatchIds.includes(app.id);
            return (
              <div
                key={app.id}
                onClick={() => setSelectedId(app.id)}
                className={`rounded-2xl border p-3.5 transition cursor-pointer flex items-start gap-3 ${cardBg} ${
                  isChecked
                    ? 'ring-2 ring-emerald-500/80 border-emerald-500/60'
                    : isSel
                    ? 'ring-2 ring-sky-500/70 border-sky-500/60'
                    : 'hover:border-sky-500/40'
                } ${!app.installed ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-col items-center gap-2 shrink-0">
                  <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${app.color} flex items-center justify-center shadow-md`}>
                    {renderStoreIcon(app.icon)}
                  </div>
                  {!app.core && app.installed && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleBatchSelect(app.id);
                      }}
                      title="Выбрать для выборочного обновления без обновления ОС"
                      className={`p-1 rounded-lg transition cursor-pointer ${
                        isChecked
                          ? 'text-emerald-400 bg-emerald-500/15'
                          : 'opacity-50 hover:opacity-100 hover:bg-white/10'
                      }`}
                    >
                      {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                    </button>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold truncate">{app.name}</div>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 shrink-0">
                      v{app.installed_version}
                    </span>
                  </div>
                  <div className="text-[10.5px] opacity-65 mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>{app.category}</span>
                    <span>·</span>
                    <span>{app.size_mb.toFixed(1)} МБ</span>
                    {app.core ? (
                      <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 font-semibold text-[9.5px]">
                        Ядро оболочки
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 font-semibold text-[9.5px]">
                        Дополнение ОС
                      </span>
                    )}
                    {app.runtime_mode === 'standalone_override' && (
                      <span className="px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-semibold text-[9.5px]">
                        Hot-OTA
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] opacity-80 mt-1.5 line-clamp-2 leading-snug">{app.summary}</div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-3">
                    {app.installed ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLaunchApp(app.id);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" /> Открыть
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={(e) => {
                            e.stopPropagation();
                            void applyStoreAction(app, 'update');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                            app.update_available
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-white'
                              : isDark
                              ? 'bg-white/[0.07] hover:bg-white/12 text-zinc-200'
                              : 'bg-zinc-200/80 hover:bg-zinc-200 text-zinc-800'
                          }`}
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          {isBusy ? '…' : app.update_available ? `Обновить до ${app.remote_version}` : 'Синхр. модуль'}
                        </button>
                        {app.removable && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void applyStoreAction(app, 'uninstall');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer ml-auto"
                          >
                            <Trash2 className="w-3 h-3" /> Удалить
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          void applyStoreAction(app, 'install');
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" /> Установить обратно
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="col-span-full py-16 text-center opacity-60 text-sm">
              Приложения по заданному фильтру не найдены
            </div>
          )}
        </div>

        {/* Right Details Inspector */}
        {selected && (
          <div className={`w-80 xl:w-96 shrink-0 border-l overflow-y-auto p-4 space-y-4 ${isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-white/80'}`}>
            <div className="flex items-center gap-3">
              <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${selected.color} flex items-center justify-center shadow-lg shrink-0`}>
                {renderStoreIcon(selected.icon)}
              </div>
              <div className="min-w-0">
                <div className="text-base font-black leading-tight">{selected.name}</div>
                <div className="text-xs opacity-65 mt-0.5">{selected.author} · {selected.category}</div>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400 font-bold">
                    Локально v{selected.installed_version}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">
                    GitHub v{selected.remote_version}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              {selected.installed ? (
                <>
                  <button
                    type="button"
                    onClick={() => onLaunchApp(selected.id)}
                    className="flex-1 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" /> Запустить
                  </button>
                  <button
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => void applyStoreAction(selected, 'update')}
                    className="flex-1 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Обновить модуль
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => void applyStoreAction(selected, 'install')}
                  className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Установить приложение
                </button>
              )}
            </div>

            <div className={`rounded-xl border p-3 space-y-1.5 ${cardBg}`}>
              <div className="text-[11px] font-bold opacity-65 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-sky-400" /> Описание
              </div>
              <p className="text-xs leading-relaxed opacity-90">{selected.description}</p>
            </div>

            <div className={`rounded-xl border p-3 space-y-1.5 ${cardBg}`}>
              <div className="text-[11px] font-bold opacity-65 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Что нового в v{selected.remote_version}
              </div>
              <p className="text-xs leading-relaxed opacity-85">{selected.changelog}</p>
            </div>

            <div className={`rounded-xl border p-3 text-[11px] space-y-1.5 ${cardBg}`}>
              <div className="flex justify-between">
                <span className="opacity-60">Тип пакета</span>
                <span className={selected.core ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>
                  {selected.core ? 'Ядро оболочки' : 'Автономное дополнение'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">ID модуля</span>
                <span className="font-mono font-bold">{selected.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Режим запуска</span>
                <span className="font-mono text-sky-400 font-semibold">
                  {selected.runtime_mode === 'standalone_override' ? 'Hot-OTA Bundle' : 'Встроенный / Синхр.'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Размер</span>
                <span className="font-mono">{selected.size_mb.toFixed(1)} МБ</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Мин. версия Luma OS</span>
                <span className="font-mono">v{selected.min_os_version}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Обновление без смены ОС</span>
                <span className="text-emerald-400 font-semibold">Да (apps/{selected.id}/)</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Локальный пакет</span>
                <span className="text-sky-400 font-semibold flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> {selected.has_local_module ? 'Загружен' : 'Готов к OTA'}
                </span>
              </div>
            </div>

            {selected.has_local_module && !selected.core && selected.installed && (
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => void applyStoreAction(selected, 'rollback')}
                className="w-full py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Сбросить модуль к встроенной версии
              </button>
            )}

            {selected.removable && selected.installed && (
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => void applyStoreAction(selected, 'uninstall')}
                className="w-full py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Удалить дополнение «{selected.name}»
              </button>
            )}

            <div className="text-[10px] opacity-50 leading-relaxed pt-2 border-t border-white/10">
              Манифест дополнений: <span className="font-mono break-all">{manifestUrl || 'GitHub apps_manifest.json'}</span>
              {lastCheckMs > 0 && (
                <div className="mt-1">Последняя проверка: {new Date(lastCheckMs).toLocaleTimeString('ru-RU')}</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
