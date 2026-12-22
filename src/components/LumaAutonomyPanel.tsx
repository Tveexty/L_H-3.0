import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Store,
} from 'lucide-react';

interface DetectedBrowser {
  id: string;
  name: string;
  exec_path: string;
  installed: boolean;
  is_builtin: boolean;
  icon: string;
}

interface AutonomyConfig {
  default_browser_id: string;
  custom_browser_path: string;
  open_links_in_luma_browser: boolean;
  file_handlers: Record<string, string>;
}

interface AppsSummary {
  total: number;
  standalone: number;
  installed: number;
  removed: number;
}

export interface LumaAutonomyPanelProps {
  isDark: boolean;
  onOpenStore: () => void;
  onOpenBrowser: (url?: string) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

const HANDLER_ROWS: { key: string; label: string; desc: string; options: { id: string; label: string }[] }[] = [
  {
    key: 'web',
    label: 'Веб-ссылки (HTTP/HTTPS)',
    desc: 'Куда открывать ссылки из меню Пуск, CircleX и Luma Voice',
    options: [
      { id: 'luma_browser', label: 'Luma Browser' },
      { id: 'windows_default', label: 'Выбранный внешний браузер' },
    ],
  },
  {
    key: 'image',
    label: 'Изображения (PNG, JPG, WebP)',
    desc: 'Просмотр и редактирование графики',
    options: [
      { id: 'luma_photo', label: 'Luma Photo Studio' },
      { id: 'windows_default', label: 'Программа Windows' },
    ],
  },
  {
    key: 'video',
    label: 'Видеофайлы (MP4, MKV, MOV)',
    desc: 'Воспроизведение и монтаж видео',
    options: [
      { id: 'luma_cut', label: 'Luma Cut Studio' },
      { id: 'windows_default', label: 'Программа Windows' },
    ],
  },
  {
    key: 'code',
    label: 'Код и конфиги (TS, GO, RS, JSON)',
    desc: 'Открытие исходного кода',
    options: [
      { id: 'luma_code', label: 'Luma Code Studio' },
      { id: 'windows_default', label: 'Программа Windows' },
    ],
  },
  {
    key: 'document',
    label: 'Документы (DOCX, XLSX, PDF, TXT)',
    desc: 'Офисные файлы и отчёты',
    options: [
      { id: 'luma_office', label: 'Luma Office Suite' },
      { id: 'windows_default', label: 'Программа Windows' },
    ],
  },
  {
    key: 'folder',
    label: 'Папки и архивы',
    desc: 'Открытие директорий системы',
    options: [
      { id: 'luma_explorer', label: 'Проводник Luma' },
      { id: 'windows_default', label: 'Проводник Windows' },
    ],
  },
];

export const LumaAutonomyPanel: React.FC<LumaAutonomyPanelProps> = ({
  isDark,
  onOpenStore,
  onOpenBrowser,
  onPushToast,
}) => {
  const [browsers, setBrowsers] = useState<DetectedBrowser[]>([]);
  const [config, setConfig] = useState<AutonomyConfig>({
    default_browser_id: 'luma_browser',
    custom_browser_path: '',
    open_links_in_luma_browser: true,
    file_handlers: {},
  });
  const [summary, setSummary] = useState<AppsSummary>({ total: 0, standalone: 0, installed: 0, removed: 0 });
  const [loading, setLoading] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/kernel/autonomy/status', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (Array.isArray(d?.browsers)) setBrowsers(d.browsers);
      if (d?.config) setConfig(d.config);
      if (d?.apps_summary) setSummary(d.apps_summary);
    } catch {
      /* offline */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const saveConfig = async (next: AutonomyConfig, toastText?: string) => {
    setConfig(next);
    try {
      const r = await fetch('/api/kernel/autonomy/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.config) setConfig(d.config);
        onPushToast('Автономность Luma OS', toastText || 'Настройки сохранены', 'success');
      }
    } catch {
      onPushToast('Автономность Luma OS', 'Ошибка сохранения настроек', 'warning');
    }
  };

  const testOpenUrl = async () => {
    try {
      const r = await fetch('/api/kernel/autonomy/open-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://github.com/Tveexty/L_H-3.0' }),
      });
      const d = await r.json();
      if (d?.open_in_luma_browser) {
        onOpenBrowser('https://github.com/Tveexty/L_H-3.0');
      } else if (d?.ok) {
        onPushToast('Тест браузера', 'Ссылка открыта выбранным внешним браузером', 'success');
      }
    } catch {
      onPushToast('Тест браузера', 'Не удалось выполнить тест открытия', 'warning');
    }
  };

  const cardCls = isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white border-slate-200';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  return (
    <div className="space-y-4">
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div>
          <h3 className="text-base font-black flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
            Полная автономность Luma OS
          </h3>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            Свободно выбирайте браузер по умолчанию, обработчики файлов и состав модульных приложений (скачивание/удаление без обновления ОС).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const r = await fetch('/api/kernel/browser/standalone', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'launch' }),
                });
                const d = await r.json();
                if (d?.launched) {
                  onPushToast('Luma Browser 2.1.2', 'Запущен как отдельное приложение', 'success');
                } else {
                  onOpenBrowser();
                }
              } catch {
                onOpenBrowser();
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" /> Запустить отдельно
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const r = await fetch('/api/kernel/browser/standalone', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'import_chrome' }),
                });
                const d = await r.json();
                if (d?.launched) {
                  onPushToast('Импорт из Chrome', 'Открыт мастер импорта в отдельном Luma Browser', 'success');
                } else {
                  onOpenBrowser();
                }
              } catch {
                onOpenBrowser();
              }
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${cardCls}`}
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-400" /> Импорт из Chrome
          </button>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${cardCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Обновить
          </button>
          <button
            type="button"
            onClick={() => void testOpenUrl()}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Тест ссылки
          </button>
        </div>
      </div>

      {/* Section 1: Default Browser Picker */}
      <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-blue-400" /> Браузер по умолчанию
          </div>
          <button
            type="button"
            onClick={() => void fetch('/api/kernel/autonomy/windows-defaults', { method: 'POST' })}
            className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
          >
            Системные ассоциации Windows ↗
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {browsers.map((b) => {
            const active = config.default_browser_id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                disabled={!b.installed}
                onClick={() =>
                  void saveConfig(
                    { ...config, default_browser_id: b.id, open_links_in_luma_browser: b.id === 'luma_browser' },
                    `Браузер по умолчанию: ${b.name}`
                  )
                }
                className={`p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                  active
                    ? 'border-blue-400 bg-blue-500/15'
                    : b.installed
                    ? isDark
                      ? 'border-white/10 hover:bg-white/[0.06] cursor-pointer'
                      : 'border-slate-200 hover:bg-slate-50 cursor-pointer'
                    : 'border-white/5 opacity-45 cursor-not-allowed'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate flex items-center gap-1.5">
                    {b.name}
                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  <div className={`text-[10px] truncate ${mutedCls}`}>
                    {b.is_builtin
                      ? 'Встроенный · Chromium WebView2'
                      : b.installed
                      ? b.exec_path || 'Доступен в системе'
                      : 'Не установлен'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            value={config.custom_browser_path}
            onChange={(e) => setConfig({ ...config, custom_browser_path: e.target.value })}
            placeholder="Путь к своему браузеру (.exe), например C:\Apps\browser.exe"
            className={`flex-1 min-w-[220px] px-3 py-2 rounded-xl border text-xs bg-transparent ${
              isDark ? 'border-white/15' : 'border-slate-300'
            }`}
          />
          <button
            type="button"
            onClick={() =>
              void saveConfig(
                { ...config, default_browser_id: 'custom', open_links_in_luma_browser: false },
                'Назначен пользовательский браузер'
              )
            }
            className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
          >
            Использовать свой
          </button>
        </div>
      </div>

      {/* Section 2: File Handlers */}
      <div className={`p-4 rounded-2xl border space-y-2.5 ${cardCls}`}>
        <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
          <FolderOpen className="w-4 h-4 text-amber-400" /> Обработчики файлов и ссылок
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {HANDLER_ROWS.map((row) => (
            <div
              key={row.key}
              className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                isDark ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{row.label}</div>
                <div className={`text-[10px] truncate ${mutedCls}`}>{row.desc}</div>
              </div>
              <select
                value={config.file_handlers?.[row.key] || row.options[0].id}
                onChange={(e) =>
                  void saveConfig(
                    {
                      ...config,
                      file_handlers: {
                        ...(config.file_handlers || {}),
                        [row.key]: e.target.value,
                      },
                    },
                    `${row.label}: обновлено`
                  )
                }
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold bg-transparent shrink-0 ${
                  isDark ? 'border-white/15 bg-[#0f172a]' : 'border-slate-300 bg-white'
                }`}
              >
                {row.options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {/* Section 3: Modular Autonomous Apps Overview */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${cardCls}`}>
        <div className="space-y-1">
          <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-emerald-400" /> Автономные приложения системы
          </div>
          <p className={`text-xs ${mutedCls}`}>
            Всего модулей: <b className="text-white">{summary.total}</b> · Автономных:{' '}
            <b className="text-cyan-300">{summary.standalone}</b> · Установлено:{' '}
            <b className="text-emerald-300">{summary.installed}</b> · Удалено:{' '}
            <b className="text-amber-300">{summary.removed}</b>
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenStore}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-95 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
        >
          <Store className="w-4 h-4" /> Управлять приложениями в Магазине
        </button>
      </div>
    </div>
  );
};
