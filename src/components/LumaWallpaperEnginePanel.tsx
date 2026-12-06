import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Film,
  FolderSearch,
  Globe,
  Layers,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';

export interface ActiveWallpaperEngineConfig {
  enabled: boolean;
  mode: 'asset' | 'live_bridge'; // asset = native video/web/preview from Steam Workshop; live_bridge = real-time WorkerW GPU mirror
  id: string;
  title: string;
  type: 'video' | 'web' | 'scene' | 'application';
  assetUrl: string;
  previewUrl: string;
  muted: boolean;
  paused: boolean;
  liveFps: number; // 4 | 8 | 15 for WorkerW scene mirror
}

export interface WallpaperEngineCatalogItem {
  id: string;
  title: string;
  type: 'video' | 'web' | 'scene' | 'application';
  file: string;
  preview: string;
  dir: string;
  source: string;
  is_active: boolean;
  preview_url?: string;
  asset_url?: string;
  description?: string;
}

interface WEStatusResp {
  ok: boolean;
  installed: boolean;
  running: boolean;
  exe_path: string;
  custom_path?: string;
  library_dirs: string[];
  active_wallpaper_id?: string;
  count: number;
  wallpapers: WallpaperEngineCatalogItem[];
}

export const LumaWallpaperEnginePanel: React.FC<{
  activeConfig: ActiveWallpaperEngineConfig | null;
  onChangeActive: (next: ActiveWallpaperEngineConfig | null) => void;
  isDark: boolean;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}> = ({ activeConfig, onChangeActive, isDark, onPushToast }) => {
  const [status, setStatus] = useState<WEStatusResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'video' | 'web' | 'scene'>('all');
  const [customPathInput, setCustomPathInput] = useState('');
  const [showCustomPath, setShowCustomPath] = useState(false);

  const scanLibrary = useCallback(async (saveCustom?: string) => {
    setLoading(true);
    try {
      const r = await fetch(
        '/api/kernel/wallpaper-engine/status',
        saveCustom !== undefined
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ custom_path: saveCustom }),
            }
          : undefined
      );
      if (r.ok) {
        const d = (await r.json()) as WEStatusResp;
        setStatus(d);
        if (d.custom_path) setCustomPathInput(d.custom_path);
      }
    } catch {
      /* offline */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void scanLibrary();
  }, [scanLibrary]);

  const sendControl = async (action: string, id = '') => {
    try {
      const r = await fetch('/api/kernel/wallpaper-engine/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id }),
      });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };

  const applyWallpaper = async (item: WallpaperEngineCatalogItem) => {
    const isNativeStream = item.type === 'video' || item.type === 'web';
    const next: ActiveWallpaperEngineConfig = {
      enabled: true,
      mode: isNativeStream ? 'asset' : 'live_bridge',
      id: item.id,
      title: item.title,
      type: item.type,
      assetUrl:
        item.type === 'web'
          ? `/api/kernel/wallpaper-engine/web/${encodeURIComponent(item.id)}/${encodeURI(item.file)}`
          : item.asset_url || '',
      previewUrl: item.preview_url || '',
      muted: activeConfig?.muted ?? true,
      paused: false,
      liveFps: activeConfig?.liveFps ?? 10,
    };
    onChangeActive(next);
    await sendControl('open', item.id);
    onPushToast(
      'Wallpaper Engine',
      item.type === 'video'
        ? `Видео-обои «${item.title}» запущены нативно (60 FPS)`
        : item.type === 'web'
        ? `Web-обои «${item.title}» запущены в Luma OS`
        : `3D-сцена «${item.title}» подключена через живой мост WorkerW`,
      'success'
    );
  };

  const syncCurrentActiveWE = async () => {
    await scanLibrary();
    const activeItem = status?.wallpapers?.find((w) => w.is_active) || status?.wallpapers?.[0];
    if (activeItem) {
      await applyWallpaper(activeItem);
      return;
    }
    onChangeActive({
      enabled: true,
      mode: 'live_bridge',
      id: 'live_workerw',
      title: 'Живой мост Wallpaper Engine (WorkerW)',
      type: 'scene',
      assetUrl: '',
      previewUrl: '',
      muted: true,
      paused: false,
      liveFps: 10,
    });
    onPushToast('Wallpaper Engine', 'Включён прямой живой мост с текущими обоями Windows / Wallpaper Engine', 'success');
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (status?.wallpapers || []).filter((w) => {
      if (typeFilter !== 'all' && w.type !== typeFilter) return false;
      if (q && !`${w.title} ${w.type} ${w.id}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [status, query, typeFilter]);

  const cardCls = isDark
    ? 'bg-zinc-900/70 border-white/10 text-zinc-100'
    : 'bg-white/90 border-zinc-200 text-zinc-900';

  return (
    <div className={`rounded-2xl border p-4 space-y-3.5 ${cardCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-fuchsia-600 to-sky-500 text-white flex items-center justify-center shadow">
            <Sparkles className="w-4 h-4" />
          </span>
          <div>
            <div className="text-sm font-extrabold flex flex-wrap items-center gap-2">
              Интеграция Wallpaper Engine (Steam Workshop)
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  status?.installed
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                {status?.running
                  ? `Активен · ${status.count} обоев`
                  : status?.installed
                  ? `Найден · ${status.count} обоев`
                  : 'Автопоиск Steam'}
              </span>
            </div>
            <div className="text-[11px] opacity-65">
              Видео (60 FPS) и Web-обои из вашей библиотеки Steam запускаются нативно в Luma OS; 3D-сцены транслируются через живой мост WorkerW
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void syncCurrentActiveWE()}
            className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5" /> Синхронизировать активные
          </button>
          <button
            type="button"
            onClick={() => void scanLibrary()}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1 cursor-pointer"
            title="Пересканировать диски и Steam Workshop"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowCustomPath((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1 cursor-pointer"
            title="Указать папку Wallpaper Engine или Workshop вручную"
          >
            <FolderSearch className="w-3.5 h-3.5" /> Путь
          </button>
        </div>
      </div>

      {/* Active Wallpaper Engine Playback Control Bar */}
      {activeConfig?.enabled && (
        <div className="p-3 rounded-xl border border-sky-500/40 bg-sky-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold truncate">Активно: {activeConfig.title}</div>
              <div className="text-[10.5px] opacity-70">
                Режим: {activeConfig.mode === 'live_bridge' ? `Живой мост WorkerW (${activeConfig.liveFps} FPS)` : activeConfig.type === 'video' ? 'Нативное видео 60 FPS' : 'Нативный WebGL / HTML5'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const nextPaused = !activeConfig.paused;
                onChangeActive({ ...activeConfig, paused: nextPaused });
                void sendControl(nextPaused ? 'pause' : 'play');
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-bold flex items-center gap-1 cursor-pointer"
            >
              {activeConfig.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {activeConfig.paused ? 'Плей' : 'Пауза'}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextMuted = !activeConfig.muted;
                onChangeActive({ ...activeConfig, muted: nextMuted });
                void sendControl(nextMuted ? 'mute' : 'unmute');
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-bold flex items-center gap-1 cursor-pointer"
            >
              {activeConfig.muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
              {activeConfig.muted ? 'Без звука' : 'Звук'}
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeActive(null);
                onPushToast('Wallpaper Engine', 'Возвращены стандартные обои Luma OS', 'info');
              }}
              className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 font-bold flex items-center gap-1 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" /> Отключить
            </button>
          </div>
        </div>
      )}

      {/* Optional Manual Path Override */}
      {showCustomPath && (
        <div className="flex gap-2">
          <input
            type="text"
            value={customPathInput}
            onChange={(e) => setCustomPathInput(e.target.value)}
            placeholder="Например: D:\SteamLibrary\steamapps\workshop\content\431960"
            className={`flex-1 px-3 py-1.5 rounded-xl text-xs border outline-none font-mono ${
              isDark ? 'bg-black/35 border-white/15 text-white' : 'bg-zinc-100 border-zinc-300 text-zinc-900'
            }`}
          />
          <button
            type="button"
            onClick={() => {
              void scanLibrary(customPathInput);
              onPushToast('Wallpaper Engine', 'Путь библиотеки сохранён и пересканирован', 'success');
            }}
            className="px-3.5 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-bold cursor-pointer"
          >
            Сохранить
          </button>
        </div>
      )}

      {/* Search & Filter Row */}
      {(status?.wallpapers?.length || 0) > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 opacity-55 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск обоев в библиотеке..."
                className={`w-full pl-8 pr-3 py-1.5 rounded-xl text-xs border outline-none ${
                  isDark ? 'bg-white/[0.05] border-white/10 text-white' : 'bg-zinc-100 border-zinc-200 text-zinc-900'
                }`}
              />
            </div>
            {(
              [
                ['all', 'Все'],
                ['video', 'Видео 60 FPS'],
                ['web', 'WebGL'],
                ['scene', '3D Сцены'],
              ] as const
            ).map(([fid, flbl]) => (
              <button
                key={fid}
                type="button"
                onClick={() => setTypeFilter(fid)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  typeFilter === fid ? 'bg-sky-500 text-white' : 'bg-white/[0.06] opacity-75 hover:opacity-100'
                }`}
              >
                {flbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {filtered.slice(0, 48).map((item) => {
              const isAct = activeConfig?.enabled && activeConfig.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void applyWallpaper(item)}
                  className={`group relative rounded-xl overflow-hidden border text-left transition cursor-pointer ${
                    isAct ? 'border-sky-500 ring-2 ring-sky-500/60' : 'border-white/10 hover:border-sky-400/60'
                  }`}
                >
                  <div className="aspect-video bg-zinc-950 relative overflow-hidden">
                    {item.preview_url ? (
                      <img
                        src={item.preview_url}
                        alt={item.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center opacity-40">
                        <Layers className="w-6 h-6" />
                      </div>
                    )}
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-mono font-bold text-white flex items-center gap-1 uppercase">
                      {item.type === 'video' ? <Film className="w-2.5 h-2.5 text-sky-400" /> : item.type === 'web' ? <Globe className="w-2.5 h-2.5 text-emerald-400" /> : <Sparkles className="w-2.5 h-2.5 text-fuchsia-400" />}
                      {item.type}
                    </span>
                  </div>
                  <div className="p-2 bg-black/40">
                    <div className="text-[11px] font-bold truncate">{item.title}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className={`rounded-xl border p-3.5 text-xs space-y-2 ${isDark ? 'bg-black/25 border-white/10' : 'bg-zinc-100 border-zinc-200'}`}>
          <div className="font-bold">Библиотека Wallpaper Engine готова к подключению</div>
          <div className="opacity-70 leading-relaxed">
            На Windows Luma OS автоматически находит установленный в Steam <b>Wallpaper Engine</b> и все ваши подписки Workshop (<code>steamapps/workshop/content/431960</code>).
            Вы также можете указать папку вручную кнопкой <b>«Путь»</b> выше или сразу включить <b>«Синхронизировать активные»</b>, чтобы транслировать текущие живые обои Wallpaper Engine на рабочий стол Luma OS.
          </div>
        </div>
      )}
    </div>
  );
};

// Native Luma OS Desktop background layer rendering Wallpaper Engine video/web/WorkerW live scenes
export const LumaWallpaperEngineSurface: React.FC<{
  config: ActiveWallpaperEngineConfig;
}> = ({ config }) => {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [liveSrc, setLiveSrc] = useState<string>(config.previewUrl || '');
  const [docHidden, setDocHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false
  );

  useEffect(() => {
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Control native HTML5 video play/pause/mute reliably
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = config.muted;
    if (config.paused || docHidden) {
      vid.pause();
    } else {
      void vid.play().catch(() => {});
    }
  }, [config.paused, config.muted, config.assetUrl, docHidden]);

  // Smooth double-buffered WorkerW live bridge poller for 3D .pkg Scene wallpapers
  useEffect(() => {
    if (config.mode !== 'live_bridge' && config.type !== 'scene') return;
    setLiveSrc(config.previewUrl || '');
    if (config.paused || docHidden) return;

    let cancelled = false;
    let inFlight = false;
    let lastObjUrl = '';
    const fps = Math.max(2, Math.min(15, config.liveFps || 8));
    const intervalMs = Math.round(1000 / fps);

    const pullFrame = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/kernel/wallpaper-engine/live-frame?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!cancelled && res.status === 200) {
          const blob = await res.blob();
          if (blob.size > 512 && !cancelled) {
            const nextUrl = URL.createObjectURL(blob);
            setLiveSrc(nextUrl);
            if (lastObjUrl) URL.revokeObjectURL(lastObjUrl);
            lastObjUrl = nextUrl;
          }
        }
      } catch {
        /* fallback gracefully to previewUrl */
      } finally {
        inFlight = false;
      }
    };

    void pullFrame();
    const timer = window.setInterval(() => {
      void pullFrame();
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (lastObjUrl) URL.revokeObjectURL(lastObjUrl);
    };
  }, [config.mode, config.type, config.paused, config.liveFps, config.previewUrl, docHidden]);

  if (!config.enabled) return null;

  return (
    <div
      className="absolute inset-0 overflow-hidden pointer-events-none select-none"
      style={{ zIndex: 1 }}
      aria-hidden="true"
    >
      {config.mode === 'asset' && config.type === 'video' && config.assetUrl ? (
        <video
          ref={videoRef}
          key={config.assetUrl}
          src={config.assetUrl}
          poster={config.previewUrl || undefined}
          autoPlay={!config.paused}
          loop
          muted={config.muted}
          playsInline
          className="w-full h-full object-cover"
        />
      ) : config.mode === 'asset' && config.type === 'web' && config.assetUrl ? (
        <iframe
          key={config.assetUrl}
          src={config.assetUrl}
          title={config.title}
          sandbox="allow-scripts allow-same-origin"
          className="w-full h-full border-0 pointer-events-none"
        />
      ) : liveSrc ? (
        <img
          src={liveSrc}
          alt={config.title}
          className="w-full h-full object-cover"
          draggable={false}
        />
      ) : null}
    </div>
  );
};

