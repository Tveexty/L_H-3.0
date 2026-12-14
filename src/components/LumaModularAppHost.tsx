import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, RotateCcw, Package } from 'lucide-react';

interface StoreModuleRuntimeInfo {
  id: string;
  name: string;
  installed_version: string;
  runtime_mode?: 'builtin' | 'standalone_override' | string;
  has_override_bundle?: boolean;
  has_custom_bundle?: boolean;
  override_version?: string;
  standalone?: boolean;
}

// Shared lightweight module runtime cache across all open app windows
let cachedModulesMap: Record<string, StoreModuleRuntimeInfo> | null = null;
let inflightModulesPromise: Promise<Record<string, StoreModuleRuntimeInfo>> | null = null;

async function fetchStoreModuleRuntimeMap(force = false): Promise<Record<string, StoreModuleRuntimeInfo>> {
  if (!force && cachedModulesMap) {
    return cachedModulesMap;
  }
  if (!force && inflightModulesPromise) {
    return inflightModulesPromise;
  }
  inflightModulesPromise = (async () => {
    try {
      const res = await fetch('/api/kernel/store/apps');
      const data = await res.json();
      const map: Record<string, StoreModuleRuntimeInfo> = {};
      if (Array.isArray(data?.apps)) {
        for (const a of data.apps) {
          if (a?.id) {
            const hasCustomBundle =
              typeof a.has_custom_bundle === 'boolean'
                ? a.has_custom_bundle
                : Boolean(a.has_override_bundle);
            map[a.id] = {
              id: a.id,
              name: a.name || a.id,
              installed_version: a.installed_version || a.version || '2.0.5',
              runtime_mode: a.runtime_mode || 'builtin',
              has_override_bundle: Boolean(a.has_override_bundle),
              has_custom_bundle: hasCustomBundle,
              override_version: a.override_version || '',
              standalone: Boolean(a.standalone),
            };
          }
        }
      }
      cachedModulesMap = map;
      return map;
    } catch {
      return cachedModulesMap || {};
    } finally {
      inflightModulesPromise = null;
    }
  })();
  return inflightModulesPromise;
}

interface LumaModularAppHostProps {
  appId: string;
  children: React.ReactNode;
}

/**
 * LumaModularAppHost — decoupled standalone app runtime container.
 * Renders the built-in component by default, and seamlessly hot-swaps to
 * `/api/kernel/store/module-run/<appId>` whenever a standalone external bundle.html
 * override package is installed via Luma App Store — isolated in an opaque-origin sandbox.
 */
export const LumaModularAppHost: React.FC<LumaModularAppHostProps> = ({ appId, children }) => {
  const [modInfo, setModInfo] = useState<StoreModuleRuntimeInfo | null>(() => cachedModulesMap?.[appId] || null);
  const [forceBuiltinSession, setForceBuiltinSession] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const postToModuleFrame = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(payload, '*');
    } catch {
      /* ignore cross-origin post errors */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const sync = async (force = false) => {
      const map = await fetchStoreModuleRuntimeMap(force);
      if (alive) {
        setModInfo(map[appId] || null);
      }
    };
    void sync(false);

    const onStoreChanged = () => {
      cachedModulesMap = null;
      setForceBuiltinSession(false);
      setReloadNonce((n) => n + 1);
      void sync(true);
    };

    const onMessage = (ev: MessageEvent) => {
      const targetWin = iframeRef.current?.contentWindow;
      if (!targetWin || ev.source !== targetWin) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      const msgType = typeof (msg as { type?: unknown }).type === 'string' ? (msg as { type: string }).type : '';

      if (msgType === 'luma-module-fallback') {
        const msgAppId = (msg as { appId?: unknown }).appId;
        if (!msgAppId || msgAppId === appId) {
          setForceBuiltinSession(true);
        }
        return;
      }

      if (msgType === 'luma-module-ready' || msgType === 'luma-module-ping') {
        postToModuleFrame({
          type: 'luma-host-init',
          appId,
          version: modInfo?.override_version || modInfo?.installed_version || '2.0.5',
        });
        return;
      }

      if (msgType === 'luma-module-get-status') {
        const reqId = (msg as { reqId?: unknown }).reqId;
        void fetch('/api/kernel/status')
          .then((r) => (r.ok ? r.json() : null))
          .then((status) => {
            if (alive && ev.source === iframeRef.current?.contentWindow) {
              postToModuleFrame({ type: 'luma-host-status', reqId, status });
            }
          })
          .catch(() => {
            if (alive && ev.source === iframeRef.current?.contentWindow) {
              postToModuleFrame({ type: 'luma-host-status', reqId, status: null });
            }
          });
        return;
      }

      if (msgType === 'luma-module-notify') {
        const title = String((msg as { title?: unknown }).title || modInfo?.name || appId).slice(0, 80);
        const body = String((msg as { message?: unknown }).message || '').slice(0, 240);
        if (body) {
          window.dispatchEvent(
            new CustomEvent('luma-module-toast', {
              detail: { appId, title, message: body },
            })
          );
        }
      }
    };

    window.addEventListener('luma-store-modules-changed', onStoreChanged);
    window.addEventListener('message', onMessage);
    return () => {
      alive = false;
      window.removeEventListener('luma-store-modules-changed', onStoreChanged);
      window.removeEventListener('message', onMessage);
    };
  }, [appId, modInfo?.installed_version, modInfo?.name, modInfo?.override_version, postToModuleFrame]);

  const useStandaloneOverride =
    !forceBuiltinSession &&
    modInfo !== null &&
    modInfo.runtime_mode === 'standalone_override' &&
    modInfo.has_custom_bundle !== false &&
    Boolean(modInfo.has_custom_bundle || modInfo.has_override_bundle);

  if (!useStandaloneOverride) {
    return <>{children}</>;
  }

  return (
    <div className="flex flex-col w-full h-full bg-[#090d16]">
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 bg-gradient-to-r from-emerald-950/70 via-slate-900/90 to-indigo-950/70 border-b border-emerald-500/25 text-[11px]">
        <div className="flex items-center gap-2 min-w-0 text-emerald-300 font-semibold truncate">
          <Package className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            Автономный модуль: {modInfo?.name || appId} v{modInfo?.override_version || modInfo?.installed_version}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[10px] shrink-0">
            Hot-OTA
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-white/80 flex items-center gap-1 transition-colors"
            title="Перезагрузить автономный модуль"
          >
            <RefreshCw className="w-3 h-3" /> Обновить
          </button>
          <button
            type="button"
            onClick={() => setForceBuiltinSession(true)}
            className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-amber-200 flex items-center gap-1 transition-colors"
            title="Временно переключить на встроенную версию"
          >
            <RotateCcw className="w-3 h-3" /> Встроенная
          </button>
        </div>
      </div>
      <iframe
        ref={iframeRef}
        key={`${appId}-${reloadNonce}`}
        src={`/api/kernel/store/module-run/${encodeURIComponent(appId)}?v=${reloadNonce}`}
        title={modInfo?.name || appId}
        onLoad={() =>
          postToModuleFrame({
            type: 'luma-host-init',
            appId,
            name: modInfo?.name || appId,
            version: modInfo?.override_version || modInfo?.installed_version || '2.0.5',
          })
        }
        className="w-full flex-1 border-0 bg-[#090d16]"
        sandbox="allow-scripts allow-forms"
      />
    </div>
  );
};

export default LumaModularAppHost;
