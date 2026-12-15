import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// ==================== LUMACORE-RS 4.0 SESSION TOKEN FETCH INTERCEPTOR ====================
// Automatically attaches the cryptographic per-session X-Luma-Token (injected into index.html
// by LumaCore-RS / LumaKernel) to every same-origin /api/* request so external websites
// in the browser can NEVER invoke local OS endpoints.
(() => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const origFetch = window.fetch.bind(window);
  const resolveSessionToken = (): string => {
    const winAny = window as unknown as { __LUMA_TOKEN__?: string };
    if (winAny.__LUMA_TOKEN__) return winAny.__LUMA_TOKEN__;
    const meta = document.querySelector('meta[name="luma-session-token"]');
    const content = meta?.getAttribute('content')?.trim() || '';
    if (content) {
      winAny.__LUMA_TOKEN__ = content;
    }
    return content;
  };

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
          ? input.toString()
          : input?.url || '';
      const isSameOriginApi =
        urlStr.startsWith('/api/') ||
        urlStr.startsWith(`${window.location.origin}/api/`);

      if (isSameOriginApi) {
        const token = resolveSessionToken();
        if (token) {
          const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
          if (!headers.has('X-Luma-Token')) {
            headers.set('X-Luma-Token', token);
          }
          return origFetch(input, { ...init, headers });
        }
      }
    } catch {
      // fall through to native fetch
    }
    return origFetch(input, init);
  };
})();

interface RootErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class LumaRootErrorBoundary extends React.Component<{ children: React.ReactNode }, RootErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Непредвиденная ошибка интерфейса Luma OS',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[LumaOS RootErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'radial-gradient(circle at top, #101b38 0%, #070b14 75%)',
            color: '#f8fafc',
            fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '460px',
              width: '100%',
              borderRadius: '24px',
              padding: '24px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
            }}
          >
            <div style={{ fontSize: '18px', fontWeight: 800, marginBottom: '8px' }}>
              Защита Luma OS (LumaCore-RS 4.0) — Восстановление сессии
            </div>
            <div style={{ fontSize: '13px', opacity: 0.78, marginBottom: '14px', lineHeight: 1.5 }}>
              Произошёл сбой в одном из модулей интерфейса. Все данные сохранены — нажмите кнопку ниже для мгновенного восстановления.
            </div>
            <div
              style={{
                fontSize: '11px',
                fontFamily: 'monospace',
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'rgba(244, 63, 94, 0.12)',
                border: '1px solid rgba(244, 63, 94, 0.3)',
                color: '#fda4af',
                marginBottom: '16px',
                wordBreak: 'break-word',
              }}
            >
              {this.state.errorMessage}
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Продолжить работу
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Перезагрузить оболочку
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const LUMA_MAIN_STATE_KEY = 'luma_os_1_0_4_state';
const LUMA_LEGACY_STATE_KEYS = ['luma_os_1_0_3_state', 'luma_os_1_0_2_state', 'nothing_os_1_0_4_state'];
const LUMA_ISLAND_CFG_KEY = 'luma_dynamic_island_v2_cfg_h26122';

function isPersistedLumaKey(key: string): boolean {
  if (!key || key === LUMA_MAIN_STATE_KEY || key === '__updated_at') return false;
  return key.startsWith('luma_') || key.startsWith('nothing_os_');
}

function collectCurrentLocalStorageMirror(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !isPersistedLumaKey(k)) continue;
      const v = window.localStorage.getItem(k);
      if (typeof v === 'string' && v.length <= 1_500_000) {
        out[k] = v;
      }
    }
  } catch {
    // ignore storage access errors
  }
  return out;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), timeoutMs) : 0;
  try {
    const resp = await window.fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

// ==================== LUMA OS H26.12.6: PRE-RENDER ETERNAL SETTINGS HYDRATION ====================
// Restores ALL saved user settings (shell_state + 35+ individual luma_* keys + Dynamic Island 2.0)
// from %APPDATA%/LumaOS/luma_permanent_state.json BEFORE React renders <App />, completely
// eliminating the 200ms boot race condition and browser-profile resets across updates!
async function hydrateEternalSettingsBeforeRender(): Promise<void> {
  const winAny = window as unknown as {
    __LUMA_DISK_HYDRATED__?: boolean;
    __LUMA_RESTORED_FROM_DISK__?: boolean;
  };
  try {
    const [stateResp, islandResp] = await Promise.all([
      fetchJsonWithTimeout<{ ok?: boolean; state?: Record<string, unknown> }>('/api/kernel/state', 2500),
      fetchJsonWithTimeout<{ ok?: boolean; config?: Record<string, unknown> }>('/api/kernel/island/v2/config', 1800),
    ]);

    const diskState = stateResp?.state && typeof stateResp.state === 'object' ? stateResp.state : null;
    const diskShell =
      diskState?.shell_state && typeof diskState.shell_state === 'object'
        ? (diskState.shell_state as Record<string, unknown>)
        : null;
    const diskMirror =
      diskState?.local_storage_mirror && typeof diskState.local_storage_mirror === 'object'
        ? (diskState.local_storage_mirror as Record<string, unknown>)
        : null;

    // Migrate legacy storage key locally if main key doesn't exist yet
    let localRaw = window.localStorage.getItem(LUMA_MAIN_STATE_KEY);
    if (!localRaw) {
      for (const legacyKey of LUMA_LEGACY_STATE_KEYS) {
        const legacyVal = window.localStorage.getItem(legacyKey);
        if (legacyVal) {
          localRaw = legacyVal;
          try {
            window.localStorage.setItem(LUMA_MAIN_STATE_KEY, legacyVal);
          } catch {
            // ignore
          }
          break;
        }
      }
    }

    let localUpdatedAt = 0;
    if (localRaw) {
      try {
        const parsed = JSON.parse(localRaw) as { updated_at?: unknown };
        if (typeof parsed?.updated_at === 'number') localUpdatedAt = parsed.updated_at;
      } catch {
        // ignore parse errors
      }
    }

    const diskUpdatedAt = typeof diskShell?.updated_at === 'number' ? diskShell.updated_at : 0;
    const diskMirrorUpdatedAt =
      typeof diskMirror?.__updated_at === 'number' ? (diskMirror.__updated_at as number) : 0;

    let restoredAnything = false;

    // 1. Restore main shell_state whenever localStorage is empty (fresh profile / update) OR disk is newer!
    const shouldRestoreShell = Boolean(diskShell) && (!localRaw || (diskUpdatedAt > 0 && diskUpdatedAt > localUpdatedAt));
    if (shouldRestoreShell && diskShell) {
      try {
        window.localStorage.setItem(LUMA_MAIN_STATE_KEY, JSON.stringify(diskShell));
        restoredAnything = true;
      } catch {
        // ignore quota errors
      }
    }

    // 2. Restore ALL mirrored luma_* individual keys (Control Center, Wallpaper Clock, Weather, BT Pill, Widgets, etc.)
    if (diskMirror) {
      const preferDiskMirror = !localRaw || (diskMirrorUpdatedAt > 0 && diskMirrorUpdatedAt > localUpdatedAt);
      for (const [k, v] of Object.entries(diskMirror)) {
        if (!isPersistedLumaKey(k) || typeof v !== 'string') continue;
        try {
          const cur = window.localStorage.getItem(k);
          if (cur === null || preferDiskMirror) {
            window.localStorage.setItem(k, v);
            restoredAnything = true;
          }
        } catch {
          // ignore
        }
      }
    }

    // 3. Backfill standalone keys from shell_state if they haven't been mirrored yet
    if (diskShell) {
      const backfill = (key: string, val: unknown, rawString = false) => {
        if (val === undefined || val === null) return;
        try {
          if (window.localStorage.getItem(key) === null) {
            window.localStorage.setItem(key, rawString ? String(val) : JSON.stringify(val));
            restoredAnything = true;
          }
        } catch {
          // ignore
        }
      };
      backfill('luma_top_statusbar_mode_v1', diskShell.topStatusBarMode, true);
      if (typeof diskShell.showFloatingBluetoothOsd === 'boolean') {
        backfill('luma_floating_bt_osd_v1', diskShell.showFloatingBluetoothOsd ? '1' : '0', true);
      }
      if (diskShell.wallpaperClock && typeof diskShell.wallpaperClock === 'object') {
        backfill('luma_wallpaper_clock_v1', diskShell.wallpaperClock);
      }
      if (typeof diskShell.windowsDesktopSyncEnabled === 'boolean') {
        backfill('luma_windows_desktop_sync_v1', diskShell.windowsDesktopSyncEnabled ? '1' : '0', true);
      }
      if (diskShell.wallpaperEngineCfg && typeof diskShell.wallpaperEngineCfg === 'object') {
        backfill('luma_wallpaper_engine_v1', diskShell.wallpaperEngineCfg);
      }
      if (typeof diskShell.showTaskbarWeather === 'boolean') {
        backfill('luma_taskbar_weather_enabled_v1', diskShell.showTaskbarWeather ? '1' : '0', true);
      }
      if (Array.isArray(diskShell.pinnedWirelessNames)) {
        backfill('luma_pinned_wireless_v1', diskShell.pinnedWirelessNames);
      }
    }

    // 4. Restore Dynamic Island 2.0 config from kernel if missing locally
    if (islandResp?.config && typeof islandResp.config === 'object') {
      try {
        if (window.localStorage.getItem(LUMA_ISLAND_CFG_KEY) === null) {
          window.localStorage.setItem(LUMA_ISLAND_CFG_KEY, JSON.stringify(islandResp.config));
          restoredAnything = true;
        }
      } catch {
        // ignore
      }
    }

    // 5. Reverse-seed: if returning user already had localStorage keys not yet stored in disk local_storage_mirror,
    // immediately mirror them to disk so future upgrades never lose a single preference!
    const currentMirror = collectCurrentLocalStorageMirror();
    const missingOnDisk: Record<string, string | number> = {};
    let missingCount = 0;
    for (const [k, v] of Object.entries(currentMirror)) {
      if (!diskMirror || diskMirror[k] !== v) {
        missingOnDisk[k] = v;
        missingCount++;
      }
    }
    if (missingCount > 0) {
      missingOnDisk.__updated_at = Date.now();
      window
        .fetch('/api/kernel/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patch: { local_storage_mirror: missingOnDisk } }),
        })
        .catch(() => {});
    }

    winAny.__LUMA_RESTORED_FROM_DISK__ = restoredAnything;
  } catch {
    // offline / fallback mode
  } finally {
    winAny.__LUMA_DISK_HYDRATED__ = true;
  }
}

// Automatically mirrors EVERY luma_* / nothing_os_* localStorage write/delete to %APPDATA%/LumaOS/luma_permanent_state.json
function installEternalLocalStorageMirror(): void {
  if (typeof window === 'undefined' || typeof Storage === 'undefined') return;
  const pending: Record<string, string | null> = {};
  let flushTimer: number | null = null;

  const flush = (keepalive = false) => {
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    const keys = Object.keys(pending);
    if (keys.length === 0) return;
    const payload: Record<string, string | number | null> = { __updated_at: Date.now() };
    for (const k of keys) {
      payload[k] = pending[k];
      delete pending[k];
    }
    window
      .fetch('/api/kernel/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: { local_storage_mirror: payload } }),
        keepalive,
      })
      .catch(() => {});
  };

  const scheduleFlush = () => {
    if (flushTimer !== null) window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(() => flush(false), 650);
  };

  const origSetItem = Storage.prototype.setItem;
  const origRemoveItem = Storage.prototype.removeItem;

  Storage.prototype.setItem = function (key: string, value: string) {
    origSetItem.call(this, key, value);
    if (this === window.localStorage && isPersistedLumaKey(key) && typeof value === 'string' && value.length <= 1_500_000) {
      pending[key] = value;
      scheduleFlush();
    }
  };

  Storage.prototype.removeItem = function (key: string) {
    origRemoveItem.call(this, key);
    if (this === window.localStorage && isPersistedLumaKey(key)) {
      pending[key] = null;
      scheduleFlush();
    }
  };

  window.addEventListener('beforeunload', () => flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
  });
}

async function bootLumaShell(): Promise<void> {
  await hydrateEternalSettingsBeforeRender();
  installEternalLocalStorageMirror();
  createRoot(document.getElementById('root')!).render(
    <LumaRootErrorBoundary>
      <App />
    </LumaRootErrorBoundary>
  );
}

void bootLumaShell();
