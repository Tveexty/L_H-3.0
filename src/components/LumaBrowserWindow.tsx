import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Clock,
  Download,
  ExternalLink,
  EyeOff,
  Globe,
  History,
  Home,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';

export interface LumaBrowserBookmark {
  id: string;
  title: string;
  url: string;
  color?: string;
  added_at: number;
}

export interface LumaBrowserHistoryItem {
  id: string;
  title: string;
  url: string;
  visited_at: number;
}

export interface LumaBrowserSettings {
  home_url: string;
  search_engine: 'google' | 'yandex' | 'duckduckgo' | 'bing';
  ad_shield: boolean;
  block_trackers: boolean;
  prefer_native_chromium: boolean;
  default_for_links: boolean;
}

interface BrowserTab {
  id: string;
  title: string;
  url: string;
  incognito: boolean;
  history: string[];
  historyIdx: number;
  loading: boolean;
}

export interface LumaBrowserWindowProps {
  isDark: boolean;
  initialUrl?: string | null;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
  onOpenAutonomySettings?: () => void;
}

const DEFAULT_SETTINGS: LumaBrowserSettings = {
  home_url: 'luma://home',
  search_engine: 'duckduckgo',
  ad_shield: true,
  block_trackers: true,
  prefer_native_chromium: true,
  default_for_links: true,
};

function isLikelyUrl(input: string): boolean {
  const s = input.trim();
  if (/^https?:\/\//i.test(s) || /^luma:\/\//i.test(s)) return true;
  if (!/\s/.test(s) && /\.[a-z]{2,12}(\/|$|\?)/i.test(s)) return true;
  return false;
}

function resolveInputToUrl(input: string, engine: LumaBrowserSettings['search_engine']): string {
  const trimmed = input.trim();
  if (!trimmed || trimmed === 'luma://home') return 'luma://home';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (isLikelyUrl(trimmed)) return `https://${trimmed}`;
  const q = encodeURIComponent(trimmed);
  switch (engine) {
    case 'google':
      return `https://www.google.com/search?q=${q}`;
    case 'yandex':
      return `https://yandex.ru/search/?text=${q}`;
    case 'bing':
      return `https://www.bing.com/search?q=${q}`;
    default:
      return `https://html.duckduckgo.com/html/?q=${q}`;
  }
}

function titleFromUrl(urlStr: string): string {
  if (!urlStr || urlStr === 'luma://home') return 'Новая вкладка';
  try {
    const u = new URL(urlStr);
    return u.hostname.replace(/^www\./, '') || urlStr;
  } catch {
    return urlStr.slice(0, 28);
  }
}

function buildEmbedUrl(targetUrl: string): string {
  return `/api/kernel/circlex/proxy?url=${encodeURIComponent(targetUrl)}`;
}

export const LumaBrowserWindow: React.FC<LumaBrowserWindowProps> = ({
  isDark,
  initialUrl,
  onPushToast,
  onOpenAutonomySettings,
}) => {
  const makeTab = (url = 'luma://home', incognito = false): BrowserTab => ({
    id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: incognito && url === 'luma://home' ? 'Инкогнито' : titleFromUrl(url),
    url,
    incognito,
    history: [url],
    historyIdx: 0,
    loading: url !== 'luma://home',
  });

  const [tabs, setTabs] = useState<BrowserTab[]>(() => [makeTab(initialUrl || 'luma://home')]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [addressInput, setAddressInput] = useState<string>(initialUrl && initialUrl !== 'luma://home' ? initialUrl : '');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [drawer, setDrawer] = useState<'none' | 'bookmarks' | 'history' | 'settings'>('none');
  const [settings, setSettings] = useState<LumaBrowserSettings>(DEFAULT_SETTINGS);
  const [bookmarks, setBookmarks] = useState<LumaBrowserBookmark[]>([]);
  const [history, setHistory] = useState<LumaBrowserHistoryItem[]>([]);
  const [nativeSupported, setNativeSupported] = useState(false);
  const [nativeOpen, setNativeOpen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [standaloneStatus, setStandaloneStatus] = useState<{
    version?: string;
    installed: boolean;
    supported: boolean;
    downloading: boolean;
    progress_pct: number;
    error: string;
    path: string;
  }>({ installed: false, supported: false, downloading: false, progress_pct: 0, error: '', path: '' });
  const [chromeModalOpen, setChromeModalOpen] = useState(false);
  const [chromeProfiles, setChromeProfiles] = useState<
    { id: string; name: string; path: string; browser_name: string; has_bookmarks: boolean; has_history: boolean; has_sessions?: boolean; has_autofill?: boolean; has_logins?: boolean }[]
  >([]);
  const [chromeSelectedPath, setChromeSelectedPath] = useState('');
  const [chromeImporting, setChromeImporting] = useState(false);
  const [chromeSummary, setChromeSummary] = useState('');
  const suggestTimerRef = useRef<number | null>(null);
  const addressRef = useRef<HTMLInputElement | null>(null);
  const wasDownloadingRef = useRef(false);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  useEffect(() => {
    if (!activeTabId && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  useEffect(() => {
    if (!activeTab) return;
    setAddressInput(activeTab.url === 'luma://home' ? '' : activeTab.url);
  }, [activeTab?.id, activeTab?.url]);

  const loadBrowserState = useCallback(async () => {
    try {
      const r = await fetch('/api/kernel/browser/state', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (d?.state) {
        if (d.state.settings) setSettings({ ...DEFAULT_SETTINGS, ...d.state.settings });
        if (Array.isArray(d.state.bookmarks)) setBookmarks(d.state.bookmarks);
        if (Array.isArray(d.state.history)) setHistory(d.state.history);
      }
      setNativeSupported(Boolean(d?.native_supported));
    } catch {
      /* offline */
    }
  }, []);

  const refreshStandaloneStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/kernel/browser/standalone', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      setStandaloneStatus({
        version: String(d.version || ""),
        installed: Boolean(d.installed),
        supported: Boolean(d.supported),
        downloading: Boolean(d.downloading),
        progress_pct: Number(d.progress_pct || 0),
        error: String(d.error || ''),
        path: String(d.path || ''),
      });
      if (wasDownloadingRef.current && !d.downloading && !d.error && d.installed && d.supported) {
        wasDownloadingRef.current = false;
        void fetch('/api/kernel/browser/standalone', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'launch' }),
        });
        onPushToast('Luma Browser', 'Скачивание завершено — запускаем отдельное приложение!', 'success');
      }
      if (d.downloading) wasDownloadingRef.current = true;
    } catch {
      /* offline */
    }
  }, [onPushToast]);

  useEffect(() => {
    void loadBrowserState();
    void refreshStandaloneStatus();
    fetch('/api/kernel/browser/native', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setNativeSupported(Boolean(d.supported));
          setNativeOpen(Boolean(d.open));
        }
      })
      .catch(() => {});
  }, [loadBrowserState, refreshStandaloneStatus]);

  useEffect(() => {
    if (!standaloneStatus.downloading) return;
    const t = window.setInterval(() => {
      void refreshStandaloneStatus();
    }, 900);
    return () => window.clearInterval(t);
  }, [standaloneStatus.downloading, refreshStandaloneStatus]);

  const launchStandaloneApp = async (targetUrl?: string, openImport = false) => {
    try {
      const r = await fetch('/api/kernel/browser/standalone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: openImport ? 'import_chrome' : 'launch',
          url: targetUrl && targetUrl !== 'luma://home' ? targetUrl : '',
        }),
      });
      const d = await r.json();
      if (d?.launched) {
        onPushToast('Luma Browser', openImport ? 'Открыт мастер импорта (Chrome / Яндекс)' : 'Запущен как отдельное приложение Windows', 'success');
      } else {
        onPushToast('Luma Browser', d?.error || 'Отдельное окно LumaBrowser.exe доступно на Windows', 'info');
      }
    } catch {
      onPushToast('Luma Browser', 'Не удалось запустить LumaBrowser.exe', 'warning');
    }
  };

  const installStandaloneApp = async () => {
    try {
      wasDownloadingRef.current = true;
      setStandaloneStatus((s) => ({ ...s, downloading: true, progress_pct: 1, error: '' }));
      await fetch('/api/kernel/browser/standalone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'install' }),
      });
      onPushToast('Luma Browser', 'Начато скачивание отдельного приложения (55 МБ)...', 'info');
    } catch {
      wasDownloadingRef.current = false;
      onPushToast('Luma Browser', 'Ошибка запуска скачивания', 'warning');
    }
  };

  const openChromeImportModal = async () => {
    setChromeModalOpen(true);
    setChromeSummary('');
    try {
      const r = await fetch('/api/kernel/browser/chrome-profiles', { cache: 'no-store' });
      const d = await r.json();
      const list = Array.isArray(d?.profiles) ? d.profiles : [];
      setChromeProfiles(list);
      if (list[0]?.path) setChromeSelectedPath(list[0].path);
    } catch {
      setChromeProfiles([]);
    }
  };

  const runQuickChromeImport = async () => {
    if (!chromeSelectedPath) return;
    setChromeImporting(true);
    setChromeSummary('');
    try {
      const r = await fetch('/api/kernel/browser/import-chrome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_path: chromeSelectedPath, bookmarks: true, tabs: true, search_engine: true }),
      });
      const d = await r.json();
      if (d?.ok) {
        if (Array.isArray(d.bookmarks)) setBookmarks(d.bookmarks);
        if (d.settings) setSettings({ ...DEFAULT_SETTINGS, ...d.settings });
        let tabsAdded = 0;
        if (Array.isArray(d.imported_tabs) && d.imported_tabs.length > 0) {
          setTabs((prev) => {
            const seen = new Set(prev.map((t) => t.url.toLowerCase()));
            const extra: BrowserTab[] = [];
            for (const it of d.imported_tabs as { title: string; url: string }[]) {
              if (!it?.url || seen.has(it.url.toLowerCase()) || extra.length >= 12) continue;
              seen.add(it.url.toLowerCase());
              const t = makeTab(it.url, false);
              t.title = it.title || titleFromUrl(it.url);
              extra.push(t);
            }
            tabsAdded = extra.length;
            return extra.length ? [...prev, ...extra] : prev;
          });
        }
        setChromeSummary(`Импортировано: вкладок +${tabsAdded || d.tabs_found || 0}, закладок +${d.bookmarks_added || 0}${d.detected_engine ? ` · Поисковик: ${d.detected_engine}` : ''}`);
        onPushToast('Импорт (Chrome / Яндекс)', `Закладки +${d.bookmarks_added || 0}, вкладки +${tabsAdded || d.tabs_found || 0}`, 'success');
      } else {
        setChromeSummary(d?.error || 'Не удалось выполнить импорт');
      }
    } catch {
      setChromeSummary('Ошибка связи с ядром');
    } finally {
      setChromeImporting(false);
    }
  };

  const recordHistory = useCallback(
    (urlStr: string, titleStr: string, incognito: boolean) => {
      if (incognito || !urlStr || urlStr === 'luma://home') return;
      fetch('/api/kernel/browser/history/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlStr, title: titleStr }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.history)) setHistory(d.history);
        })
        .catch(() => {});
    },
    []
  );

  const openInNativeChromium = useCallback(
    async (targetUrl: string) => {
      const clean = targetUrl && targetUrl !== 'luma://home' ? targetUrl : 'https://www.google.com/';
      try {
        const r = await fetch('/api/kernel/browser/native', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'open', url: clean, ad_shield: settings.ad_shield }),
        });
        const d = await r.json();
        if (d?.ok) {
          setNativeOpen(true);
          onPushToast('Luma Browser (Chromium)', `Открыто в нативном движке WebView2: ${titleFromUrl(clean)}`, 'success');
        } else {
          onPushToast(
            'Luma Browser',
            d?.detail || 'Нативный Chromium WebView2 доступен только на Windows — открыто во вкладке.',
            'info'
          );
        }
      } catch {
        onPushToast('Luma Browser', 'Не удалось запустить нативный движок WebView2', 'warning');
      }
    },
    [settings.ad_shield, onPushToast]
  );

  const navigateActiveTab = useCallback(
    (rawInput: string, inNewTab = false) => {
      const resolved = resolveInputToUrl(rawInput, settings.search_engine);
      setShowSuggest(false);
      setSuggestions([]);
      if (inNewTab) {
        const nt = makeTab(resolved, false);
        setTabs((prev) => [...prev, nt]);
        setActiveTabId(nt.id);
        recordHistory(resolved, titleFromUrl(resolved), false);
        return;
      }
      if (!activeTab) return;
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab.id) return t;
          const nextHist = [...t.history.slice(0, t.historyIdx + 1), resolved];
          return {
            ...t,
            url: resolved,
            title: t.incognito && resolved === 'luma://home' ? 'Инкогнито' : titleFromUrl(resolved),
            history: nextHist,
            historyIdx: nextHist.length - 1,
            loading: resolved !== 'luma://home',
          };
        })
      );
      recordHistory(resolved, titleFromUrl(resolved), activeTab.incognito);
    },
    [activeTab, settings.search_engine, recordHistory]
  );

  // External handoff from CircleX Search, Luma Voice, Start Menu, or LaunchTarget
  useEffect(() => {
    const onOpenUrl = (ev: Event) => {
      const detail = (ev as CustomEvent<{ url?: string; newTab?: boolean }>)?.detail;
      if (!detail?.url) return;
      navigateActiveTab(detail.url, detail.newTab !== false);
    };
    window.addEventListener('luma-browser-open-url', onOpenUrl);
    return () => window.removeEventListener('luma-browser-open-url', onOpenUrl);
  }, [navigateActiveTab]);

  // Listen to iframe navigation messages from /api/kernel/circlex/proxy
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const data = ev.data as { type?: string; url?: string; title?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'circlex-nav' && data.url) {
        navigateActiveTab(data.url, false);
      } else if (data.type === 'circlex-loaded') {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTab?.id
              ? {
                  ...t,
                  loading: false,
                  title: data.title ? data.title.slice(0, 32) : t.title,
                  url: data.url || t.url,
                }
              : t
          )
        );
      } else if (data.type === 'circlex-open-luma-browser' && data.url) {
        if (nativeSupported) {
          void openInNativeChromium(data.url);
        } else {
          navigateActiveTab(data.url, false);
        }
      } else if (data.type === 'circlex-open-external' && data.url) {
        void fetch('/api/kernel/launch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: `lb_ext_${Date.now()}`,
            name: 'Браузер',
            url: data.url,
            target: data.url,
            type: 'external_system',
          }),
        }).catch(() => {});
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [activeTab?.id, navigateActiveTab, nativeSupported, openInNativeChromium]);

  const handleAddressChange = (val: string) => {
    setAddressInput(val);
    if (suggestTimerRef.current) window.clearTimeout(suggestTimerRef.current);
    const trimmed = val.trim();
    if (!trimmed || isLikelyUrl(trimmed)) {
      setSuggestions([]);
      setShowSuggest(false);
      return;
    }
    suggestTimerRef.current = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/kernel/browser/suggest?q=${encodeURIComponent(trimmed)}`);
        if (!r.ok) return;
        const d = await r.json();
        if (Array.isArray(d?.suggestions) && d.suggestions.length > 0) {
          setSuggestions(d.suggestions);
          setShowSuggest(true);
        } else {
          setShowSuggest(false);
        }
      } catch {
        setShowSuggest(false);
      }
    }, 220);
  };

  const closeTab = (id: string) => {
    setTabs((prev) => {
      if (prev.length === 1) {
        const fresh = makeTab('luma://home', false);
        setActiveTabId(fresh.id);
        return [fresh];
      }
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id && next[0]) {
        setActiveTabId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const goBack = () => {
    if (!activeTab || activeTab.historyIdx <= 0) return;
    const nextIdx = activeTab.historyIdx - 1;
    const urlStr = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, historyIdx: nextIdx, url: urlStr, title: titleFromUrl(urlStr), loading: urlStr !== 'luma://home' }
          : t
      )
    );
  };

  const goForward = () => {
    if (!activeTab || activeTab.historyIdx >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIdx + 1;
    const urlStr = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, historyIdx: nextIdx, url: urlStr, title: titleFromUrl(urlStr), loading: urlStr !== 'luma://home' }
          : t
      )
    );
  };

  const isCurrentBookmarked = useMemo(() => {
    if (!activeTab || activeTab.url === 'luma://home') return false;
    const norm = activeTab.url.replace(/\/+$/, '').toLowerCase();
    return bookmarks.some((b) => b.url.replace(/\/+$/, '').toLowerCase() === norm);
  }, [activeTab, bookmarks]);

  const toggleBookmark = async () => {
    if (!activeTab || activeTab.url === 'luma://home') return;
    const r = await fetch('/api/kernel/browser/bookmarks/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: activeTab.url, title: activeTab.title || titleFromUrl(activeTab.url) }),
    }).catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      if (Array.isArray(d?.bookmarks)) setBookmarks(d.bookmarks);
      onPushToast('Luma Browser', d?.bookmarked ? 'Страница добавлена в закладки' : 'Закладка удалена', 'success');
    }
  };

  const saveSettings = async (next: LumaBrowserSettings) => {
    setSettings(next);
    await fetch('/api/kernel/browser/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: next }),
    }).catch(() => {});
    if (nativeOpen) {
      await fetch('/api/kernel/browser/native', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_ad_shield', ad_shield: next.ad_shield }),
      }).catch(() => {});
    }
  };

  const makeDefaultBrowser = async () => {
    const cur = await fetch('/api/kernel/autonomy/config').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const nextCfg = {
      ...(cur?.config || {}),
      default_browser_id: 'luma_browser',
      open_links_in_luma_browser: true,
    };
    const res = await fetch('/api/kernel/autonomy/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextCfg),
    }).catch(() => null);
    if (res?.ok) {
      onPushToast('Автономность Luma OS', 'Luma Browser назначен браузером по умолчанию!', 'success');
    }
  };

  const shellBg = isDark ? 'bg-[#090d16] text-zinc-100' : 'bg-slate-50 text-slate-900';
  const barBg = isDark ? 'bg-[#0f1624] border-white/10' : 'bg-white border-slate-200';
  const cardBg = isDark ? 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08]' : 'bg-white border-slate-200 hover:bg-slate-100';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  return (
    <div className={`relative w-full h-full flex flex-col overflow-hidden ${shellBg}`}>
      {/* Standalone Luma Browser Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b text-[11px] ${
          isDark
            ? 'bg-gradient-to-r from-cyan-950/60 via-slate-900/90 to-indigo-950/60 border-cyan-500/20'
            : 'bg-gradient-to-r from-cyan-50 via-white to-indigo-50 border-cyan-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              standaloneStatus.installed ? 'bg-emerald-400' : standaloneStatus.downloading ? 'bg-sky-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <span className="font-bold truncate">
            {standaloneStatus.installed
              ? `Luma Browser${standaloneStatus.version ? ' ' + standaloneStatus.version : ''} — отдельное приложение готово к запуску`
              : standaloneStatus.downloading
              ? `Скачивание LumaBrowser.exe… ${standaloneStatus.progress_pct}%`
              : 'Luma Browser — скачайте отдельное окно Windows (.exe)'}
          </span>
          {standaloneStatus.error && <span className="text-rose-400 truncate">({standaloneStatus.error})</span>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {standaloneStatus.downloading && (
            <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all" style={{ width: `${Math.max(4, standaloneStatus.progress_pct)}%` }} />
            </div>
          )}
          {standaloneStatus.installed ? (
            <button
              type="button"
              onClick={() => void launchStandaloneApp(activeTab?.url, false)}
              className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" /> Открыть отдельно
            </button>
          ) : (
            <button
              type="button"
              disabled={standaloneStatus.downloading}
              onClick={() => void installStandaloneApp()}
              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" /> {standaloneStatus.downloading ? 'Загрузка…' : 'Скачать и запустить'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void openChromeImportModal()}
            className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer ${
              isDark ? 'border-white/15 bg-white/5 hover:bg-white/10' : 'border-slate-300 bg-white hover:bg-slate-100'
            }`}
          >
            <Download className="w-3 h-3 text-sky-400" /> Импорт из Chrome
          </button>
        </div>
      </div>

      {/* Tab Strip */}
      <div className={`flex items-center gap-1 px-2 pt-2 pb-1 border-b overflow-x-auto ${barBg}`}>
        {tabs.map((tab) => {
          const active = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-t-xl text-xs max-w-[200px] min-w-[110px] cursor-pointer transition border-b-2 ${
                active
                  ? isDark
                    ? 'bg-white/10 border-blue-400 text-white font-semibold'
                    : 'bg-slate-100 border-blue-600 text-slate-900 font-semibold'
                  : isDark
                  ? 'border-transparent text-zinc-400 hover:bg-white/5'
                  : 'border-transparent text-slate-500 hover:bg-slate-100'
              }`}
            >
              {tab.incognito ? (
                <EyeOff className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
              ) : (
                <Globe className={`w-3.5 h-3.5 shrink-0 ${tab.loading ? 'animate-spin text-blue-400' : 'text-sky-400'}`} />
              )}
              <span className="truncate flex-1">{tab.title}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                className="p-0.5 rounded hover:bg-white/15 opacity-60 group-hover:opacity-100 cursor-pointer"
                title="Закрыть вкладку"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => {
            const nt = makeTab('luma://home', false);
            setTabs((prev) => [...prev, nt]);
            setActiveTabId(nt.id);
          }}
          className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
          title="Новая вкладка"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const nt = makeTab('luma://home', true);
            setTabs((prev) => [...prev, nt]);
            setActiveTabId(nt.id);
          }}
          className="p-1.5 rounded-lg hover:bg-fuchsia-500/20 text-fuchsia-400 cursor-pointer shrink-0"
          title="Новая вкладка инкогнито"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Navigation + Omnibox Toolbar */}
      <div className={`relative flex items-center gap-1.5 px-2.5 py-2 border-b ${barBg}`}>
        <button
          type="button"
          onClick={goBack}
          disabled={!activeTab || activeTab.historyIdx <= 0}
          className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer"
          title="Назад"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={goForward}
          disabled={!activeTab || activeTab.historyIdx >= activeTab.history.length - 1}
          className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer"
          title="Вперёд"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          title="Обновить"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => navigateActiveTab('luma://home', false)}
          className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          title="Домой (Speed Dial)"
        >
          <Home className="w-3.5 h-3.5" />
        </button>

        {/* Omnibox */}
        <form
          className="relative flex-1 min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            navigateActiveTab(addressInput || 'luma://home', false);
          }}
        >
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${
              isDark ? 'bg-black/35 border-white/15 focus-within:border-blue-400/70' : 'bg-slate-100 border-slate-300 focus-within:border-blue-500'
            }`}
          >
            {activeTab?.url.startsWith('https://') ? (
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <Search className={`w-3.5 h-3.5 shrink-0 ${mutedCls}`} />
            )}
            <input
              ref={addressRef}
              value={addressInput}
              onChange={(e) => handleAddressChange(e.target.value)}
              onFocus={() => suggestions.length > 0 && setShowSuggest(true)}
              onBlur={() => window.setTimeout(() => setShowSuggest(false), 160)}
              placeholder={`Поиск (${settings.search_engine}) или адрес сайта...`}
              className="flex-1 min-w-0 bg-transparent outline-none text-xs"
            />
            {activeTab && activeTab.url !== 'luma://home' && (
              <button
                type="button"
                onClick={() => void toggleBookmark()}
                className="p-0.5 rounded hover:bg-white/10 cursor-pointer"
                title={isCurrentBookmarked ? 'Удалить из закладок' : 'В закладки'}
              >
                <Star className={`w-3.5 h-3.5 ${isCurrentBookmarked ? 'fill-amber-400 text-amber-400' : mutedCls}`} />
              </button>
            )}
          </div>

          {showSuggest && suggestions.length > 0 && (
            <div
              className={`absolute left-0 right-0 top-full mt-1 rounded-2xl border shadow-2xl z-30 overflow-hidden ${
                isDark ? 'bg-[#111827] border-white/15' : 'bg-white border-slate-200'
              }`}
            >
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setAddressInput(s);
                    navigateActiveTab(s, false);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 cursor-pointer ${
                    isDark ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                  }`}
                >
                  <Search className={`w-3 h-3 shrink-0 ${mutedCls}`} />
                  <span className="truncate">{s}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Shield Toggle */}
        <button
          type="button"
          onClick={() => void saveSettings({ ...settings, ad_shield: !settings.ad_shield })}
          className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
            settings.ad_shield
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
              : 'border-white/10 opacity-60'
          }`}
          title="Luma Shield — скрытие рекламы и трекеров"
        >
          {settings.ad_shield ? <ShieldCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
          <span className="hidden lg:inline">Shield</span>
        </button>

        {/* Native Chromium WebView2 launch */}
        <button
          type="button"
          onClick={() => void openInNativeChromium(activeTab?.url || 'https://www.google.com/')}
          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
          title={
            nativeSupported
              ? 'Открыть сайт в настоящем окне Chromium WebView2 (без блокировок iframe/CORS)'
              : 'Нативный движок Chromium WebView2 (активно на Windows)'
          }
        >
          <AppWindow className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Chromium</span>
        </button>

        <button
          type="button"
          onClick={() => setDrawer((d) => (d === 'bookmarks' ? 'none' : 'bookmarks'))}
          className={`p-1.5 rounded-lg cursor-pointer ${drawer === 'bookmarks' ? 'bg-blue-500/20 text-blue-400' : 'hover:bg-white/10'}`}
          title="Закладки"
        >
          <Bookmark className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setDrawer((d) => (d === 'history' ? 'none' : 'history'))}
          className={`p-1.5 rounded-lg cursor-pointer ${drawer === 'history' ? 'bg-blue-500/20 text-blue-400' : 'hover:bg-white/10'}`}
          title="История"
        >
          <History className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setDrawer((d) => (d === 'settings' ? 'none' : 'settings'))}
          className={`p-1.5 rounded-lg cursor-pointer ${drawer === 'settings' ? 'bg-blue-500/20 text-blue-400' : 'hover:bg-white/10'}`}
          title="Настройки Luma Browser"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Viewport + Optional Side Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 relative overflow-hidden">
          {!activeTab || activeTab.url === 'luma://home' ? (
            <div className="w-full h-full overflow-y-auto p-6 md:p-10 flex flex-col items-center justify-center">
              <div className="max-w-2xl w-full space-y-6">
                <div className="text-center space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 text-[11px] font-bold">
                    <Globe className="w-3.5 h-3.5" />
                    {activeTab?.incognito ? 'Режим Инкогнито · История не сохраняется' : 'Luma Browser 2.1.0 · Chromium WebView2 Engine'}
                  </div>
                  <h2 className="text-2xl md:text-3xl font-black tracking-tight">Свободный веб внутри Luma OS</h2>
                  <p className={`text-xs ${mutedCls}`}>
                    Вкладки, Luma Shield, подсказки поиска и нативный Chromium для сайтов с защитой от iframe.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (addressInput.trim()) navigateActiveTab(addressInput, false);
                  }}
                  className={`flex items-center gap-2 px-4 py-3 rounded-2xl border shadow-xl ${
                    isDark ? 'bg-[#111827]/90 border-white/15' : 'bg-white border-slate-200'
                  }`}
                >
                  <Search className="w-4 h-4 text-sky-400 shrink-0" />
                  <input
                    value={addressInput}
                    onChange={(e) => handleAddressChange(e.target.value)}
                    placeholder="Введите адрес сайта или поисковый запрос..."
                    className="flex-1 bg-transparent outline-none text-sm"
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Найти
                  </button>
                </form>

                {/* Speed Dial Bookmarks Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                  {bookmarks.slice(0, 12).map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => navigateActiveTab(bm.url, false)}
                      className={`p-3 rounded-2xl border flex flex-col items-center gap-2 transition cursor-pointer ${cardBg}`}
                    >
                      <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${bm.color || 'from-blue-500 to-indigo-600'} flex items-center justify-center text-white font-black text-sm shadow-md`}>
                        {(bm.title || 'W').slice(0, 1).toUpperCase()}
                      </div>
                      <span className="text-[11px] font-semibold truncate w-full text-center">{bm.title}</span>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void makeDefaultBrowser()}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600/20 border border-indigo-400/40 text-indigo-200 hover:bg-indigo-600/30 text-xs font-bold cursor-pointer"
                  >
                    Сделать браузером по умолчанию в Luma OS
                  </button>
                  {onOpenAutonomySettings && (
                    <button
                      type="button"
                      onClick={onOpenAutonomySettings}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${cardBg}`}
                    >
                      Сменить браузер в Центре автономности
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col">
              <iframe
                key={`${activeTab.id}_${reloadNonce}_${activeTab.url}`}
                src={buildEmbedUrl(activeTab.url)}
                title={activeTab.title}
                onLoad={() =>
                  setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, loading: false } : t)))
                }
                className="w-full h-full border-0 bg-white"
                sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
              />
            </div>
          )}
        </div>

        {/* Right Side Drawer */}
        {drawer !== 'none' && (
          <aside className={`w-72 shrink-0 border-l flex flex-col overflow-hidden ${barBg}`}>
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-white/10">
              <span className="text-xs font-bold flex items-center gap-1.5">
                {drawer === 'bookmarks' && <><Bookmark className="w-3.5 h-3.5 text-amber-400" /> Закладки</>}
                {drawer === 'history' && <><Clock className="w-3.5 h-3.5 text-sky-400" /> История</>}
                {drawer === 'settings' && <><Settings className="w-3.5 h-3.5 text-blue-400" /> Настройки браузера</>}
              </span>
              <button
                type="button"
                onClick={() => setDrawer('none')}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
              {drawer === 'bookmarks' &&
                (bookmarks.length === 0 ? (
                  <p className={mutedCls}>Закладок пока нет.</p>
                ) : (
                  bookmarks.map((bm) => (
                    <div key={bm.id} className={`p-2 rounded-xl border flex items-center gap-2 ${cardBg}`}>
                      <button
                        type="button"
                        onClick={() => navigateActiveTab(bm.url, false)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="font-bold truncate">{bm.title}</div>
                        <div className={`text-[10px] truncate ${mutedCls}`}>{bm.url}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void fetch('/api/kernel/browser/bookmarks/toggle', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ url: bm.url, title: bm.title }),
                          })
                            .then((r) => r.json())
                            .then((d) => Array.isArray(d?.bookmarks) && setBookmarks(d.bookmarks))
                        }
                        className="p-1 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                ))}

              {drawer === 'history' && (
                <>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void fetch('/api/kernel/browser/history/clear', { method: 'POST' })
                          .then(() => setHistory([]))
                          .then(() => onPushToast('Luma Browser', 'История очищена', 'info'))
                      }
                      className="w-full py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-300 font-bold text-[11px] cursor-pointer"
                    >
                      Очистить историю
                    </button>
                  )}
                  {history.length === 0 ? (
                    <p className={mutedCls}>История пуста.</p>
                  ) : (
                    history.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => navigateActiveTab(h.url, false)}
                        className={`w-full p-2 rounded-xl border text-left cursor-pointer ${cardBg}`}
                      >
                        <div className="font-semibold truncate">{h.title}</div>
                        <div className={`text-[10px] truncate ${mutedCls}`}>{h.url}</div>
                      </button>
                    ))
                  )}
                </>
              )}

              {drawer === 'settings' && (
                <div className="space-y-3">
                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${mutedCls}`}>Поисковая система</label>
                    <select
                      value={settings.search_engine}
                      onChange={(e) =>
                        void saveSettings({
                          ...settings,
                          search_engine: e.target.value as LumaBrowserSettings['search_engine'],
                        })
                      }
                      className={`w-full px-2.5 py-2 rounded-xl border bg-transparent text-xs ${
                        isDark ? 'border-white/15 bg-[#0b1120]' : 'border-slate-300 bg-white'
                      }`}
                    >
                      <option value="duckduckgo">DuckDuckGo</option>
                      <option value="google">Google</option>
                      <option value="yandex">Яндекс</option>
                      <option value="bing">Bing</option>
                    </select>
                  </div>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${cardBg}`}>
                    <span>Luma Shield (скрытие рекламы)</span>
                    <input
                      type="checkbox"
                      checked={settings.ad_shield}
                      onChange={(e) => void saveSettings({ ...settings, ad_shield: e.target.checked })}
                    />
                  </label>

                  <label className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${cardBg}`}>
                    <span>Блокировка трекеров</span>
                    <input
                      type="checkbox"
                      checked={settings.block_trackers}
                      onChange={(e) => void saveSettings({ ...settings, block_trackers: e.target.checked })}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => void makeDefaultBrowser()}
                    className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                  >
                    Сделать браузером по умолчанию
                  </button>

                  {activeTab && activeTab.url !== 'luma://home' && (
                    <button
                      type="button"
                      onClick={() =>
                        void fetch('/api/kernel/launch', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            id: `lb_open_${Date.now()}`,
                            name: 'Браузер',
                            url: activeTab.url,
                            target: activeTab.url,
                            type: 'external_system',
                          }),
                        })
                      }
                      className={`w-full py-2 rounded-xl border font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${cardBg}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Открыть во внешнем браузере
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Chrome & Yandex Browser Data Import Modal */}
      {chromeModalOpen && (
        <div className="absolute inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4 ${
              isDark ? 'bg-[#0f172a] border-white/15 text-zinc-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-black flex items-center gap-2">
                <Download className="w-4 h-4 text-sky-400" /> Импорт из Chrome и Яндекс Браузера
              </div>
              <button
                type="button"
                onClick={() => setChromeModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {chromeProfiles.length > 0 ? (
              <div className="space-y-3 text-xs">
                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>Найденный профиль браузера</label>
                  <select
                    value={chromeSelectedPath}
                    onChange={(e) => setChromeSelectedPath(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs ${
                      isDark ? 'bg-slate-900 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    {chromeProfiles.map((pr) => {
                      const tags = [
                        pr.has_sessions ? 'вкладки' : '',
                        pr.has_bookmarks ? 'закладки' : '',
                        pr.has_history ? 'история' : '',
                        pr.has_autofill ? 'автозап.' : '',
                        pr.has_logins ? 'аккаунты' : '',
                      ]
                        .filter(Boolean)
                        .join(', ');
                      return (
                        <option key={pr.id} value={pr.path}>
                          {pr.browser_name} · {pr.name}{tags ? ` (${tags})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <p className={`text-[11px] leading-relaxed ${mutedCls}`}>
                  Быстрый импорт перенесёт открытые вкладки (SNSS), закладки и поисковую систему в Companion и профиль Luma Browser. Для полного переноса истории, автозаполнения, сайтов аккаунтов и CSV-паролей (DPAPI-хранилище) откройте мастер в отдельном окне <b>LumaBrowser.exe</b>.
                </p>
                {chromeSummary && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
                    {chromeSummary}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={chromeImporting}
                    onClick={() => void runQuickChromeImport()}
                    className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                  >
                    {chromeImporting ? 'Импортируем…' : 'Импортировать вкладки и данные'}
                  </button>
                  {standaloneStatus.installed && (
                    <button
                      type="button"
                      onClick={() => {
                        setChromeModalOpen(false);
                        void launchStandaloneApp('', true);
                      }}
                      className="flex-1 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Полный импорт
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <p className={mutedCls}>
                  Профили Google Chrome и Яндекс Браузера не обнаружены на этом компьютере. Вы также можете запустить мастер импорта и хранилище паролей (CSV/DPAPI) напрямую в отдельном приложении Luma Browser.
                </p>
                {standaloneStatus.installed && (
                  <button
                    type="button"
                    onClick={() => {
                      setChromeModalOpen(false);
                      void launchStandaloneApp('', true);
                    }}
                    className="w-full py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer"
                  >
                    Открыть мастер импорта в LumaBrowser.exe
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
