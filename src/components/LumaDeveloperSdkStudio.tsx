import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileJson,
  Palette,
  Play,
  Plus,
  Puzzle,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { CustomThemeConfig, PluginItem } from '../data/launcherData';

interface LumaDeveloperSdkStudioProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  customThemes: CustomThemeConfig[];
  activeThemeKey: string;
  onRegisterTheme: (theme: CustomThemeConfig, applyNow?: boolean) => Promise<void>;
  onDeleteTheme: (id: string) => Promise<void>;
  onApplyTheme: (id: string) => void;
  plugins: PluginItem[];
  onRegisterPlugin: (plugin: PluginItem) => Promise<void>;
  onDeletePlugin: (id: string) => Promise<void>;
  onRunPlugin: (plugin: PluginItem) => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'warning') => void;
}

const API_PRESETS: { label: string; method: 'GET' | 'POST'; path: string; body?: string }[] = [
  { label: 'Статус ядра и CPU/RAM', method: 'GET', path: '/api/kernel/status' },
  { label: 'Список мониторов', method: 'GET', path: '/api/kernel/monitors/status' },
  { label: 'Открытые окна Windows', method: 'GET', path: '/api/kernel/windows' },
  { label: 'Аудиоустройства CoreAudio', method: 'GET', path: '/api/kernel/audio/devices' },
  { label: 'Кодеки Broadcast Studio (28)', method: 'GET', path: '/api/kernel/broadcast/codecs' },
  { label: 'Состояние Luma VPN', method: 'GET', path: '/api/kernel/vpn/status' },
  { label: 'Wallpaper Engine библиотека', method: 'GET', path: '/api/kernel/wallpaper-engine/status' },
  { label: 'Магазин приложений', method: 'GET', path: '/api/kernel/store/apps' },
  { label: 'Свои приложения (Code Studio)', method: 'GET', path: '/api/kernel/custom-apps' },
  { label: 'Бэкап конфигов ядра', method: 'GET', path: '/api/kernel/settings/backup' },
  { label: 'Справочник SDK v4.0', method: 'GET', path: '/api/v3/sdk' },
  { label: 'Поиск Luma AI', method: 'POST', path: '/api/kernel/ai2/chat', body: '{"message":"Что такое WebAssembly?"}' },
];

const SAMPLE_THEME_JSON = `{
  "id": "horizon_cyber_dev",
  "name": "Horizon Cyber Glass",
  "description": "Авторская тема разработчика SDK v4.0",
  "isDark": true,
  "bgGradient": "radial-gradient(circle at 20% 15%, rgba(56,189,248,0.28), transparent 45%), linear-gradient(155deg, #050816 0%, #0f1b38 55%, #070c1a 100%)",
  "surfaceRgba": "rgba(15, 22, 42, 0.90)",
  "cardHex": "#131c36",
  "accent": "sky",
  "accentHex": "#38bdf8"
}`;

const SAMPLE_PLUGIN_JSON = `{
  "id": "dev_quick_focus",
  "name": "Focus Pulse SDK v4",
  "version": "2.0.4",
  "apiVersion": "4.0",
  "author": "Community Dev",
  "category": "Продуктивность",
  "icon": "Zap",
  "description": "Плагин Luma SDK v4.0 с вызовом системного уведомления и живой телеметрии",
  "enabled": true,
  "file": "focus_pulse.luma.json",
  "hooks": ["onBoot", "onAction", "onThemeChange"],
  "permissions": ["notify", "telemetry.read", "theme.read"],
  "actionId": "custom_sdk_v3"
}`;

const SAMPLE_MANIFEST_APP = `{
  "id": "my_custom_module",
  "name": "My Luma Tool",
  "category": "Утилиты",
  "version": "1.0.0",
  "min_os_version": "2.0.4",
  "size_mb": 1.2,
  "icon": "Sparkles",
  "color": "from-sky-500 to-indigo-600",
  "author": "Your Name",
  "removable": true,
  "core": false,
  "summary": "Короткое описание модуля для Магазина приложений Luma",
  "description": "Подробное описание возможностей модуля.",
  "changelog": "v1.0.0: Первый релиз."
}`;

export const LumaDeveloperSdkStudio: React.FC<LumaDeveloperSdkStudioProps> = React.memo(
  ({
    isDark,
    surfaceCls,
    btnCls,
    mutedCls,
    customThemes,
    activeThemeKey,
    onRegisterTheme,
    onDeleteTheme,
    onApplyTheme,
    plugins,
    onRegisterPlugin,
    onDeletePlugin,
    onRunPlugin,
    onNotify,
  }) => {
    const [tab, setTab] = useState<'playground' | 'monitor' | 'themes' | 'plugins' | 'manifest' | 'docs'>('playground');

    // API Playground State
    const [apiMethod, setApiMethod] = useState<'GET' | 'POST'>('GET');
    const [apiPath, setApiPath] = useState('/api/kernel/status');
    const [apiBody, setApiBody] = useState('{}');
    const [apiResp, setApiResp] = useState<string>('');
    const [apiMeta, setApiMeta] = useState<{ status: number; ms: number; bytes: number } | null>(null);
    const [apiBusy, setApiBusy] = useState(false);

    // Live Perf & Event Bus Monitor State
    const [liveFps, setLiveFps] = useState(60);
    const [domCount, setDomCount] = useState(0);
    const [heapMB, setHeapMB] = useState<number | null>(null);
    const [eventLogs, setEventLogs] = useState<{ ts: string; name: string; detail: string }[]>([]);
    const [customEvtName, setCustomEvtName] = useState('luma-custom-apps-changed');

    // Theme & Plugin & Manifest Studio State
    const [themeName, setThemeName] = useState('Horizon Aurora');
    const [themeDesc, setThemeDesc] = useState('Авторская тема Luma OS 2.0.4');
    const [themeIsDark, setThemeIsDark] = useState(true);
    const [themeBg1, setThemeBg1] = useState('#060b18');
    const [themeBg2, setThemeBg2] = useState('#141f3d');
    const [themeAccent, setThemeAccent] = useState('#38bdf8');
    const [themeJson, setThemeJson] = useState(SAMPLE_THEME_JSON);
    const [pluginJson, setPluginJson] = useState(SAMPLE_PLUGIN_JSON);
    const [manifestJson, setManifestJson] = useState(SAMPLE_MANIFEST_APP);
    const [manifestValidation, setManifestValidation] = useState<{ ok: boolean; msg: string } | null>(null);
    const [copied, setCopied] = useState<string>('');

    const runApiRequest = async (override?: { method: 'GET' | 'POST'; path: string; body?: string }) => {
      const m = override?.method || apiMethod;
      const p = override?.path || apiPath;
      const b = override?.body !== undefined ? override.body : apiBody;
      setApiBusy(true);
      const t0 = performance.now();
      try {
        const res = await fetch(p, {
          method: m,
          headers: m === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
          body: m === 'POST' ? b : undefined,
          cache: 'no-store',
        });
        const txt = await res.text();
        const ms = Math.round(performance.now() - t0);
        setApiMeta({ status: res.status, ms, bytes: txt.length });
        try {
          setApiResp(JSON.stringify(JSON.parse(txt), null, 2));
        } catch {
          setApiResp(txt.slice(0, 8000));
        }
      } catch (err) {
        setApiMeta({ status: 0, ms: Math.round(performance.now() - t0), bytes: 0 });
        setApiResp(`Network Error: ${String(err)}`);
      } finally {
        setApiBusy(false);
      }
    };

    // Live FPS, DOM node count & Event Bus watcher while Monitor tab is open
    useEffect(() => {
      if (tab !== 'monitor') return;
      let raf = 0;
      let frames = 0;
      let last = performance.now();
      const tick = (now: number) => {
        frames++;
        if (now - last >= 1000) {
          setLiveFps(Math.round((frames * 1000) / (now - last)));
          setDomCount(document.querySelectorAll('*').length);
          const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
          if (mem?.usedJSHeapSize) {
            setHeapMB(Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10);
          }
          frames = 0;
          last = now;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      const watched = [
        'luma-media-playing',
        'luma-custom-apps-changed',
        'luma-open-custom-app',
        'luma-snap-restore-rect',
        'luma-window-rmb-back',
      ];
      const handlers = watched.map((name) => {
        const fn = (e: Event) => {
          const detail = (e as CustomEvent)?.detail;
          setEventLogs((prev) => [
            { ts: new Date().toLocaleTimeString('ru-RU'), name, detail: JSON.stringify(detail ?? {}) },
            ...prev.slice(0, 39),
          ]);
        };
        window.addEventListener(name, fn);
        return { name, fn };
      });

      return () => {
        cancelAnimationFrame(raf);
        handlers.forEach((h) => window.removeEventListener(h.name, h.fn));
      };
    }, [tab]);

    const copySnippet = (key: string, text: string) => {
      navigator.clipboard?.writeText(text).catch(() => {});
      setCopied(key);
      window.setTimeout(() => setCopied(''), 1500);
      onNotify?.('Luma SDK v4.0', 'Код скопирован в буфер обмена', 'info');
    };

    const handleBuildAndSaveTheme = async () => {
      const name = themeName.trim() || 'Custom Theme';
      const id = `dev_${name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '_')}_${Date.now().toString().slice(-4)}`;
      const theme: CustomThemeConfig = {
        id,
        name,
        description: themeDesc.trim() || 'Создано в Theme Studio SDK v4.0',
        isDark: themeIsDark,
        bgGradient: `radial-gradient(circle at 18% 14%, ${themeAccent}38, transparent 48%), linear-gradient(155deg, ${themeBg1} 0%, ${themeBg2} 55%, ${themeBg1} 100%)`,
        surfaceRgba: themeIsDark ? 'rgba(15, 20, 36, 0.90)' : 'rgba(235, 240, 248, 0.92)',
        cardHex: themeIsDark ? '#13192c' : '#e6ebf4',
        accent: 'custom',
        accentHex: themeAccent,
        accentHoverHex: themeAccent,
        custom: true,
      };
      await onRegisterTheme(theme, true);
    };

    const handleImportThemeJson = async () => {
      try {
        const parsed = JSON.parse(themeJson);
        if (!parsed?.name || !parsed?.accentHex) {
          onNotify?.('Ошибка JSON темы', 'Укажите поля name и accentHex', 'warning');
          return;
        }
        await onRegisterTheme(
          {
            id: parsed.id || `dev_json_${Date.now()}`,
            name: String(parsed.name),
            description: String(parsed.description || 'Импортированная тема SDK v4.0'),
            isDark: parsed.isDark !== false,
            bgGradient:
              parsed.bgGradient ||
              `radial-gradient(circle at 18% 14%, ${parsed.accentHex}33, transparent 48%), linear-gradient(155deg, #070b18 0%, #121a30 100%)`,
            surfaceRgba: parsed.surfaceRgba || (parsed.isDark === false ? 'rgba(236,240,247,0.92)' : 'rgba(16,20,34,0.90)'),
            cardHex: parsed.cardHex || (parsed.isDark === false ? '#e6ebf3' : '#151b2d'),
            accent: parsed.accent || 'custom',
            accentHex: String(parsed.accentHex),
            custom: true,
          },
          true
        );
      } catch (err) {
        onNotify?.('Ошибка JSON темы', String(err), 'warning');
      }
    };

    const handleImportPluginJson = async () => {
      try {
        const parsed = JSON.parse(pluginJson);
        if (!parsed?.name) {
          onNotify?.('Ошибка JSON плагина', 'Укажите обязательное поле name', 'warning');
          return;
        }
        const pl: PluginItem = {
          id: parsed.id || `dev_plug_${Date.now()}`,
          name: String(parsed.name),
          version: String(parsed.version || '1.0.0'),
          apiVersion: '4.0',
          author: String(parsed.author || 'Developer'),
          category: String(parsed.category || 'Developer'),
          icon: String(parsed.icon || 'Puzzle'),
          description: String(parsed.description || 'Плагин разработчика SDK v4.0'),
          enabled: parsed.enabled !== false,
          file: String(parsed.file || 'custom_plugin.luma.json'),
          hooks: Array.isArray(parsed.hooks) ? parsed.hooks : ['onBoot', 'onAction'],
          permissions: Array.isArray(parsed.permissions) ? parsed.permissions : ['notify'],
          actionId: String(parsed.actionId || 'custom_sdk_v3'),
        };
        await onRegisterPlugin(pl);
      } catch (err) {
        onNotify?.('Ошибка JSON плагина', String(err), 'warning');
      }
    };

    const validateManifestJson = () => {
      try {
        const obj = JSON.parse(manifestJson);
        const required = ['id', 'name', 'version', 'category', 'summary'];
        const missing = required.filter((k) => !obj[k]);
        if (missing.length > 0) {
          setManifestValidation({ ok: false, msg: `Отсутствуют обязательные поля: ${missing.join(', ')}` });
          return;
        }
        setManifestValidation({
          ok: true,
          msg: `Манифест «${obj.name}» v${obj.version} полностью валиден для Luma Store OTA!`,
        });
      } catch (err) {
        setManifestValidation({ ok: false, msg: `Ошибка синтаксиса JSON: ${String(err)}` });
      }
    };

    const handleFileUpload = (kind: 'theme' | 'plugin', file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const txt = String(reader.result || '');
        if (kind === 'theme') setThemeJson(txt);
        else setPluginJson(txt);
      };
      reader.readAsText(file);
    };

    const exportJsonFile = (filename: string, obj: unknown) => {
      const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    };

    const sdkBrowserCode = `// === Luma OS 2.0.4 · SDK v4.0 & Custom Apps API ===
// 1. Внутри пользовательского приложения (созданного в Luma Code Studio):
const status = await window.LumaAppAPI.getSystemStatus(); // CPU %, RAM, GPU, OS
window.LumaAppAPI.notify('Моё приложение', 'CPU: ' + status.cpu_percent + '%', 'success');
window.LumaAppAPI.storage.set('counter', 42);
const saved = window.LumaAppAPI.storage.get('counter', 0);

// 2. Регистрация своей темы из консоли или расширения:
window.LumaSDK.registerTheme({
  id: "my_horizon_glass",
  name: "Horizon Neon",
  isDark: true,
  accentHex: "#38bdf8",
  bgGradient: "linear-gradient(150deg, #04091a 0%, #0d1b3d 100%)",
  cardHex: "#0f172a",
  surfaceRgba: "rgba(15, 23, 42, 0.9)"
}, true);

// 3. Сохранение нового системного приложения через REST API ядра:
await fetch('/api/kernel/custom-apps/save', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    id: 'my_widget_app',
    name: 'Мой монитор',
    version: '1.0.0',
    html: '<h1>Привет, Luma OS 2.0.4!</h1>',
    css: 'body { padding: 20px; }',
    js: 'window.LumaAppAPI.notify("Готово", "Запущено!", "success");'
  })
});`;

    return (
      <div className="space-y-4 text-xs">
        {/* SDK v4.0 Banner */}
        <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${surfaceCls}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-fuchsia-600 to-sky-500 text-white flex items-center justify-center shadow">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold flex flex-wrap items-center gap-2">
                <span>Luma Developer SDK Studio 2.0.4</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono">
                  SDK v4.0 · LumaCore 3.0
                </span>
              </div>
              <div className={`text-[11px] font-mono ${mutedCls}`}>
                REST-песочница ядра · Инспектор FPS/Event Bus · Студия тем и плагинов · Валидатор Luma Store OTA
              </div>
            </div>
          </div>

          <div className={`flex flex-wrap items-center gap-1 p-1 rounded-xl border ${btnCls}`}>
            {(
              [
                ['playground', 'API Песочница', Terminal],
                ['monitor', 'FPS и События', Activity],
                ['themes', 'Темы', Palette],
                ['plugins', 'Плагины', Puzzle],
                ['manifest', 'Манифест OTA', FileJson],
                ['docs', 'SDK v4.0 Доки', Code2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === id ? 'bg-[var(--luma-accent)] text-white' : ''
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: LIVE KERNEL REST API PLAYGROUND */}
        {tab === 'playground' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className={`lg:col-span-4 p-3.5 rounded-2xl border space-y-2 ${surfaceCls}`}>
              <div className="font-bold text-xs uppercase tracking-wider opacity-70">Эндпоинты ядра LumaCore 3.0</div>
              <div className="space-y-1 max-h-96 overflow-y-auto pr-1">
                {API_PRESETS.map((pr) => (
                  <button
                    key={pr.path}
                    type="button"
                    onClick={() => {
                      setApiMethod(pr.method);
                      setApiPath(pr.path);
                      setApiBody(pr.body || '{}');
                      void runApiRequest(pr);
                    }}
                    className={`w-full text-left p-2 rounded-xl border transition cursor-pointer ${
                      apiPath === pr.path ? 'border-sky-500 bg-sky-500/15' : 'border-white/10 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">{pr.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold ${
                          pr.method === 'POST' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {pr.method}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] opacity-60 truncate mt-0.5">{pr.path}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className={`lg:col-span-8 p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
              <div className="flex flex-wrap gap-2">
                <select
                  value={apiMethod}
                  onChange={(e) => setApiMethod(e.target.value as 'GET' | 'POST')}
                  className="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-white/15 text-white font-mono font-bold"
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
                <input
                  value={apiPath}
                  onChange={(e) => setApiPath(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-black/30 border border-white/15 font-mono text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={apiBusy}
                  onClick={() => void runApiRequest()}
                  className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Выполнить
                </button>
              </div>

              {apiMethod === 'POST' && (
                <textarea
                  rows={3}
                  value={apiBody}
                  onChange={(e) => setApiBody(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-black/35 border border-white/15 font-mono text-[11px] outline-none resize-none"
                />
              )}

              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="opacity-70">Ответ ядра:</span>
                {apiMeta && (
                  <div className="flex items-center gap-3">
                    <span className={apiMeta.status >= 200 && apiMeta.status < 300 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      HTTP {apiMeta.status}
                    </span>
                    <span>{apiMeta.ms} мс</span>
                    <span>{(apiMeta.bytes / 1024).toFixed(1)} КБ</span>
                    <button
                      type="button"
                      onClick={() => copySnippet('api_resp', apiResp)}
                      className="text-sky-400 hover:underline cursor-pointer"
                    >
                      Копировать
                    </button>
                  </div>
                )}
              </div>

              <pre className="p-3 rounded-xl bg-black/45 border border-white/10 font-mono text-[11px] text-emerald-200 max-h-80 overflow-auto whitespace-pre-wrap">
                {apiResp || '// Выберите эндпоинт слева или нажмите «Выполнить» для живого запроса к ядру LumaCore 3.0'}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 2: LIVE FPS, DOM, HEAP & EVENT BUS MONITOR */}
        {tab === 'monitor' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className={`p-4 rounded-2xl border ${surfaceCls}`}>
                <div className="text-[11px] opacity-65">Живой FPS интерфейса</div>
                <div className={`text-3xl font-black font-mono mt-1 ${liveFps >= 50 ? 'text-emerald-400' : liveFps >= 30 ? 'text-amber-400' : 'text-rose-400'}`}>
                  {liveFps} FPS
                </div>
              </div>
              <div className={`p-4 rounded-2xl border ${surfaceCls}`}>
                <div className="text-[11px] opacity-65">Узлов DOM в документе</div>
                <div className="text-3xl font-black font-mono mt-1 text-sky-400">{domCount}</div>
              </div>
              <div className={`p-4 rounded-2xl border ${surfaceCls}`}>
                <div className="text-[11px] opacity-65">JS Heap память</div>
                <div className="text-3xl font-black font-mono mt-1 text-violet-400">
                  {heapMB !== null ? `${heapMB} МБ` : 'N/A'}
                </div>
              </div>
            </div>

            <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">Шина событий Luma Event Bus (Live)</div>
                <div className="flex items-center gap-2">
                  <input
                    value={customEvtName}
                    onChange={(e) => setCustomEvtName(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-black/30 border border-white/15 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent(customEvtName, { detail: { from: 'sdk_studio', ts: Date.now() } }));
                      onNotify?.('Event Bus', `Отправлено событие ${customEvtName}`, 'info');
                    }}
                    className="px-3 py-1 rounded-lg bg-sky-500 text-white font-bold cursor-pointer"
                  >
                    Отправить событие
                  </button>
                </div>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1 font-mono text-[11px]">
                {eventLogs.length === 0 ? (
                  <div className="p-4 text-center opacity-55">
                    Ожидание системных событий Luma OS... Нажмите «Отправить событие» или откройте приложение.
                  </div>
                ) : (
                  eventLogs.map((ev, idx) => (
                    <div key={idx} className="p-2 rounded-lg bg-black/30 border border-white/10 flex items-center justify-between gap-2">
                      <span className="text-sky-400 font-bold">{ev.name}</span>
                      <span className="opacity-70 truncate flex-1">{ev.detail}</span>
                      <span className="opacity-50 shrink-0">{ev.ts}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: THEME STUDIO */}
        {tab === 'themes' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
              <div className="font-bold text-sm flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--luma-accent)]" />
                Визуальный конструктор темы
              </div>
              <div
                className="h-24 rounded-xl border border-white/15 p-3 flex flex-col justify-between shadow-inner"
                style={{
                  background: `radial-gradient(circle at 18% 14%, ${themeAccent}44, transparent 50%), linear-gradient(155deg, ${themeBg1} 0%, ${themeBg2} 100%)`,
                  color: themeIsDark ? '#f4f4f5' : '#18181b',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">{themeName || 'Новая тема'}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono text-white" style={{ backgroundColor: themeAccent }}>
                    Акцент
                  </span>
                </div>
                <div className="text-[10px] opacity-80 truncate">{themeDesc}</div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input value={themeName} onChange={(e) => setThemeName(e.target.value)} placeholder="Название темы" className={`px-2.5 py-1.5 rounded-xl border outline-none ${btnCls}`} />
                <button onClick={() => setThemeIsDark((v) => !v)} className={`px-2.5 py-1.5 rounded-xl border font-semibold cursor-pointer ${btnCls}`}>
                  База: {themeIsDark ? 'Тёмная' : 'Светлая'}
                </button>
              </div>
              <input value={themeDesc} onChange={(e) => setThemeDesc(e.target.value)} placeholder="Описание темы" className={`w-full px-2.5 py-1.5 rounded-xl border outline-none ${btnCls}`} />

              <div className="grid grid-cols-3 gap-2">
                <label className={`p-2 rounded-xl border flex items-center justify-between cursor-pointer ${btnCls}`}>
                  <span>Фон 1</span>
                  <input type="color" value={themeBg1} onChange={(e) => setThemeBg1(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                </label>
                <label className={`p-2 rounded-xl border flex items-center justify-between cursor-pointer ${btnCls}`}>
                  <span>Фон 2</span>
                  <input type="color" value={themeBg2} onChange={(e) => setThemeBg2(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                </label>
                <label className={`p-2 rounded-xl border flex items-center justify-between cursor-pointer ${btnCls}`}>
                  <span>Акцент</span>
                  <input type="color" value={themeAccent} onChange={(e) => setThemeAccent(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                </label>
              </div>

              <button onClick={() => void handleBuildAndSaveTheme()} className="w-full py-2 rounded-xl bg-[var(--luma-accent)] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Plus className="w-4 h-4" /> Создать и применить тему (SDK v4.0)
              </button>
            </div>

            <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">Импорт JSON-темы (.luma-theme.json)</span>
                <label className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}>
                  <Upload className="w-3 h-3" /> Файл
                  <input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileUpload('theme', f); }} />
                </label>
              </div>
              <textarea value={themeJson} onChange={(e) => setThemeJson(e.target.value)} rows={7} className={`w-full p-2.5 rounded-xl border font-mono text-[11px] outline-none resize-none ${btnCls}`} />
              <button onClick={() => void handleImportThemeJson()} className="w-full py-2 rounded-xl bg-[var(--luma-accent)] text-white font-bold cursor-pointer">
                Установить тему из JSON
              </button>

              {customThemes.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>
                    Установленные темы разработчиков ({customThemes.length})
                  </div>
                  {customThemes.map((th) => (
                    <div key={th.id} className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${btnCls}`}>
                      <button onClick={() => onApplyTheme(th.id)} className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer">
                        <span className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: th.accentHex }} />
                        <span className="font-bold truncate">{th.name}</span>
                        {activeThemeKey === th.id && <span className="px-1.5 py-0.5 rounded bg-[var(--luma-accent)] text-white text-[9px] font-mono">Активна</span>}
                      </button>
                      <button onClick={() => exportJsonFile(`${th.id}.luma-theme.json`, th)} title="Экспорт .luma-theme.json" className="p-1 rounded-lg hover:bg-white/10 cursor-pointer">
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => void onDeleteTheme(th.id)} title="Удалить тему" className="p-1 rounded-lg hover:text-rose-400 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: PLUGIN STUDIO */}
        {tab === 'plugins' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">Установить плагин из манифеста JSON (SDK v4.0)</span>
                <label className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}>
                  <Upload className="w-3 h-3" /> Файл
                  <input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileUpload('plugin', f); }} />
                </label>
              </div>
              <textarea value={pluginJson} onChange={(e) => setPluginJson(e.target.value)} rows={12} className={`w-full p-2.5 rounded-xl border font-mono text-[11px] outline-none resize-none ${btnCls}`} />
              <button onClick={() => void handleImportPluginJson()} className="w-full py-2 rounded-xl bg-[var(--luma-accent)] text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Plus className="w-4 h-4" /> Зарегистрировать плагин в LumaCore 3.0
              </button>
            </div>

            <div className={`p-4 rounded-2xl border space-y-2.5 ${surfaceCls}`}>
              <div className="font-bold text-sm">Установленные плагины ({plugins.length})</div>
              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-0.5">
                {plugins.map((pl) => (
                  <div key={pl.id} className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${isDark ? 'bg-black/25 border-white/10' : 'bg-black/[0.03] border-zinc-900/10'}`}>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold truncate flex items-center gap-1.5">
                        <span>{pl.name}</span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--luma-accent)]/20 text-[var(--luma-accent)]">
                          API {pl.apiVersion || '4.0'}
                        </span>
                      </div>
                      <div className={`text-[10px] truncate ${mutedCls}`}>
                        v{pl.version} · {pl.author || 'Luma'} · {pl.hooks.join(', ')}
                      </div>
                    </div>
                    <button onClick={() => onRunPlugin(pl)} className="px-2 py-1 rounded-lg bg-[var(--luma-accent)] text-white font-semibold inline-flex items-center gap-1 cursor-pointer">
                      <Play className="w-3 h-3" /> Тест
                    </button>
                    <button onClick={() => exportJsonFile(`${pl.id}.luma-plugin.json`, pl)} title="Экспорт JSON" className={`p-1.5 rounded-lg border cursor-pointer ${btnCls}`}>
                      <Download className="w-3 h-3" />
                    </button>
                    <button onClick={() => void onDeletePlugin(pl.id)} title="Удалить плагин" className={`p-1.5 rounded-lg border hover:text-rose-400 cursor-pointer ${btnCls}`}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: MANIFEST VALIDATOR FOR LUMA STORE OTA */}
        {tab === 'manifest' && (
          <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm">Валидатор карточки приложения для Магазина Luma (apps_manifest.json)</div>
              <div className="flex gap-2">
                <button type="button" onClick={validateManifestJson} className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">
                  Проверить валидность
                </button>
                <button type="button" onClick={() => copySnippet('mf', manifestJson)} className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${btnCls}`}>
                  Копировать JSON
                </button>
              </div>
            </div>
            <textarea
              rows={13}
              value={manifestJson}
              onChange={(e) => setManifestJson(e.target.value)}
              className="w-full p-3 rounded-xl bg-black/35 border border-white/15 font-mono text-[11px] outline-none resize-none"
            />
            {manifestValidation && (
              <div
                className={`p-3 rounded-xl border flex items-center gap-2 font-bold ${
                  manifestValidation.ok
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {manifestValidation.msg}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: API v4.0 DOCS */}
        {tab === 'docs' && (
          <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm">Открытый JavaScript & REST API v4.0 (window.LumaSDK + window.LumaAppAPI)</div>
              <button
                onClick={() => copySnippet('sdk', sdkBrowserCode)}
                className={`px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}
              >
                {copied === 'sdk' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                Копировать пример
              </button>
            </div>
            <pre className={`p-3 rounded-xl border font-mono text-[11px] overflow-x-auto leading-relaxed ${isDark ? 'bg-black/40 border-white/10 text-indigo-200' : 'bg-zinc-900 text-indigo-200 border-zinc-800'}`}>
              {sdkBrowserCode}
            </pre>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px]">
              <div className={`p-2.5 rounded-xl border ${btnCls}`}>
                <div className="font-bold text-[var(--luma-accent)]">GET/POST /api/kernel/custom-apps</div>
                <div className={`mt-0.5 ${mutedCls}`}>Создание, запуск и удаление своих приложений ОС</div>
              </div>
              <div className={`p-2.5 rounded-xl border ${btnCls}`}>
                <div className="font-bold text-[var(--luma-accent)]">GET/POST /api/kernel/settings/backup</div>
                <div className={`mt-0.5 ${mutedCls}`}>Полный бэкап и перенос всех конфигов ядра</div>
              </div>
              <div className={`p-2.5 rounded-xl border ${btnCls}`}>
                <div className="font-bold text-[var(--luma-accent)]">GET /api/kernel/status</div>
                <div className={`mt-0.5 ${mutedCls}`}>Живая телеметрия CPU / RAM / GPU / Сеть</div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
