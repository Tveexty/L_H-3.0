import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileJson,
  FolderArchive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';

export interface LumaFullSettingsBackupBundle {
  schema: 'luma_os_full_settings_v2' | 'luma_os_backup_v1';
  os_version: string;
  exported_at: string;
  categories?: Record<string, boolean>;
  local_storage: Record<string, string>;
  kernel_files: Record<string, unknown>;
  // Legacy v1 compatibility fields
  desktop_layout?: unknown;
  shell_config?: unknown;
}

type BackupCategoryId = 'appearance' | 'desktop' | 'system' | 'apps';

const BACKUP_CATEGORIES: { id: BackupCategoryId; title: string; desc: string }[] = [
  {
    id: 'appearance',
    title: 'Оформление, обои, Wallpaper Engine и часы в обоях',
    desc: 'Темы, акцент, шрифты, масштаб экрана, живые обои, Wallpaper Engine и встроенные часы',
  },
  {
    id: 'desktop',
    title: 'Рабочий стол, виджеты, папки, панель задач и погода',
    desc: 'Сетка иконок и виджетов, порядок элементов панели задач, город погоды и синхронизация Windows',
  },
  {
    id: 'system',
    title: 'Оболочка Windows, мониторы, горячие клавиши и жесты',
    desc: 'Настройки автозапуска, скрытия панели Windows, мультимониторности, хоткеев и производительности',
  },
  {
    id: 'apps',
    title: 'Приложения (Broadcast Studio, Магазин, ИИ, Заметки)',
    desc: 'Сцены и кодеки Luma Broadcast Studio, состояние Магазина, настройки Luma AI, VPN и заметок',
  },
];

function classifyStorageKey(key: string): BackupCategoryId {
  const low = key.toLowerCase();
  if (
    low.includes('wallpaper') ||
    low.includes('theme') ||
    low.includes('blur') ||
    low.includes('fluent') ||
    low.includes('monet') ||
    low.includes('depth') ||
    low.includes('clock') ||
    low.includes('aod')
  ) {
    return 'appearance';
  }
  if (
    low.includes('desktop') ||
    low.includes('taskbar') ||
    low.includes('weather') ||
    low.includes('widget') ||
    low.includes('island') ||
    low.includes('dock') ||
    low.includes('panel')
  ) {
    return 'desktop';
  }
  if (
    low.includes('broadcast') ||
    low.includes('store') ||
    low.includes('notes') ||
    low.includes('ai_') ||
    low.includes('connect') ||
    low.includes('office') ||
    low.includes('tracker') ||
    low.includes('scenario')
  ) {
    return 'apps';
  }
  return 'system';
}

export const LumaSettingsBackupPanel: React.FC<{
  isDark: boolean;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}> = ({ isDark, onPushToast }) => {
  const [cats, setCats] = useState<Record<BackupCategoryId, boolean>>({
    appearance: true,
    desktop: true,
    system: true,
    apps: true,
  });
  const [busyExport, setBusyExport] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    bundle: LumaFullSettingsBackupBundle;
    uiKeyCount: number;
    kernelFileCount: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const toggleCat = (id: BackupCategoryId) => setCats((prev) => ({ ...prev, [id]: !prev[id] }));

  const collectLocalStorage = (selectedCats: Record<BackupCategoryId, boolean>): Record<string, string> => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        // Skip ephemeral huge caches if any
        if (k.startsWith('luma_tmp_')) continue;
        const cat = classifyStorageKey(k);
        if (!selectedCats[cat]) continue;
        const val = localStorage.getItem(k);
        if (val !== null) out[k] = val;
      }
    } catch {
      /* ignore */
    }
    return out;
  };

  const buildBackupBundle = async (): Promise<LumaFullSettingsBackupBundle> => {
    const uiMap = collectLocalStorage(cats);
    let kernelFiles: Record<string, unknown> = {};
    try {
      const r = await fetch('/api/kernel/settings/backup', { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json();
        if (d?.kernel_files && typeof d.kernel_files === 'object') {
          kernelFiles = d.kernel_files as Record<string, unknown>;
        }
      }
    } catch {
      /* offline / browser preview */
    }
    return {
      schema: 'luma_os_full_settings_v2',
      os_version: '2.0.3',
      exported_at: new Date().toISOString(),
      categories: { ...cats },
      local_storage: uiMap,
      kernel_files: kernelFiles,
    };
  };

  const handleExportFile = async () => {
    setBusyExport(true);
    try {
      const bundle = await buildBackupBundle();
      const jsonText = JSON.stringify(bundle, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `LumaOS_Settings_2.0.3_${stamp}.json`;
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);

      const uiCount = Object.keys(bundle.local_storage).length;
      const kCount = Object.keys(bundle.kernel_files).length;
      onPushToast(
        'Настройки экспортированы',
        `Файл ${fileName} сохранён (${uiCount} параметров интерфейса + ${kCount} конфигов ядра)`,
        'success'
      );
    } catch {
      onPushToast('Экспорт настроек', 'Не удалось сформировать резервную копию', 'warning');
    } finally {
      setBusyExport(false);
    }
  };

  const handleCopyJson = async () => {
    setBusyExport(true);
    try {
      const bundle = await buildBackupBundle();
      await navigator.clipboard.writeText(JSON.stringify(bundle, null, 2));
      onPushToast('Скопировано', 'JSON со всеми настройками скопирован в буфер обмена', 'success');
    } catch {
      onPushToast('Буфер обмена', 'Используйте кнопку скачивания файла JSON', 'info');
    } finally {
      setBusyExport(false);
    }
  };

  const parseImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Partial<LumaFullSettingsBackupBundle>;
        if (!parsed || (parsed.schema !== 'luma_os_full_settings_v2' && parsed.schema !== 'luma_os_backup_v1')) {
          onPushToast('Импорт настроек', 'Файл не является резервной копией настроек Luma OS (.json)', 'warning');
          return;
        }
        const localMap: Record<string, string> = {};
        if (parsed.schema === 'luma_os_full_settings_v2' && parsed.local_storage && typeof parsed.local_storage === 'object') {
          for (const [k, v] of Object.entries(parsed.local_storage)) {
            if (typeof v === 'string') localMap[k] = v;
          }
        } else if (parsed.schema === 'luma_os_backup_v1') {
          if (parsed.desktop_layout) localMap['luma_desktop_permanent_v1'] = JSON.stringify(parsed.desktop_layout);
          if (parsed.shell_config) localMap['luma_os_permanent_shell_v1'] = JSON.stringify(parsed.shell_config);
        }

        const kFiles =
          parsed.kernel_files && typeof parsed.kernel_files === 'object'
            ? (parsed.kernel_files as Record<string, unknown>)
            : {};

        setPendingImport({
          fileName: file.name,
          bundle: {
            schema: parsed.schema,
            os_version: String(parsed.os_version || (parsed as { version?: string }).version || '2.0.x'),
            exported_at: String(parsed.exported_at || ''),
            local_storage: localMap,
            kernel_files: kFiles,
          },
          uiKeyCount: Object.keys(localMap).length,
          kernelFileCount: Object.keys(kFiles).length,
        });
      } catch {
        onPushToast('Импорт настроек', 'Не удалось прочитать JSON — проверьте целостность файла', 'warning');
      }
    };
    reader.readAsText(file);
  };

  const applyPendingImport = async () => {
    if (!pendingImport) return;
    setBusyImport(true);
    try {
      const { bundle } = pendingImport;
      let restoredUi = 0;
      const importedMirror: Record<string, string | number> = { __updated_at: Date.now() };
      let importedShellState: Record<string, unknown> | null = null;

      for (const [k, v] of Object.entries(bundle.local_storage)) {
        const cat = classifyStorageKey(k);
        if (!cats[cat]) continue;
        try {
          if (k === 'luma_os_1_0_4_state') {
            try {
              const parsed = JSON.parse(v) as Record<string, unknown>;
              parsed.updated_at = Date.now();
              const freshStr = JSON.stringify(parsed);
              localStorage.setItem(k, freshStr);
              importedShellState = parsed;
            } catch {
              localStorage.setItem(k, v);
            }
          } else {
            localStorage.setItem(k, v);
            if (k.startsWith('luma_') || k.startsWith('nothing_os_')) {
              importedMirror[k] = v;
            }
          }
          restoredUi++;
        } catch {
          /* quota */
        }
      }

      // Immediately persist imported UI settings into EternalStateStore on disk before reload!
      try {
        const statePatch: Record<string, unknown> = {
          force_reset: true,
          local_storage_mirror: importedMirror,
        };
        if (importedShellState) {
          statePatch.shell_state = importedShellState;
        }
        await fetch('/api/kernel/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patch: statePatch }),
        });
      } catch {
        /* offline */
      }

      let restoredKernel = 0;
      if (Object.keys(bundle.kernel_files).length > 0) {
        try {
          const r = await fetch('/api/kernel/settings/backup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kernel_files: bundle.kernel_files,
              categories: cats,
            }),
          });
          if (r.ok) {
            const d = await r.json();
            restoredKernel = Number(d?.restored_count || 0);
          }
        } catch {
          /* offline */
        }
      }

      onPushToast(
        'Настройки импортированы!',
        `Восстановлено ${restoredUi} параметров UI и ${restoredKernel} конфигов ядра. Применяем...`,
        'success'
      );
      setPendingImport(null);
      window.setTimeout(() => window.location.reload(), 650);
    } catch {
      onPushToast('Импорт настроек', 'Ошибка при применении настроек', 'warning');
    } finally {
      setBusyImport(false);
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.04] border-white/10 text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow shrink-0">
            <FolderArchive className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-extrabold flex flex-wrap items-center gap-2">
              Экспорт и импорт всех настроек Luma OS
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400">
                Полный перенос · 2.0.3
              </span>
            </div>
            <div className="text-xs opacity-65 mt-0.5">
              Сохраняет в один JSON-файл все темы, обои, Wallpaper Engine, часы, панель задач, рабочий стол, хоткеи, Broadcast Studio и конфиги ядра
            </div>
          </div>
        </div>
      </div>

      {/* Category Checkboxes */}
      <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
        <div className="flex items-center justify-between">
          <div className="text-xs font-extrabold uppercase tracking-wider opacity-70">
            Разделы для экспорта и импорта
          </div>
          <button
            type="button"
            onClick={() => setCats({ appearance: true, desktop: true, system: true, apps: true })}
            className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
          >
            Выбрать все
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {BACKUP_CATEGORIES.map((c) => {
            const checked = cats[c.id];
            return (
              <label
                key={c.id}
                className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition ${
                  checked
                    ? 'border-sky-500/50 bg-sky-500/10'
                    : isDark
                    ? 'border-white/10 bg-white/[0.02] opacity-65'
                    : 'border-zinc-200 bg-zinc-50 opacity-65'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCat(c.id)}
                  className="mt-0.5 accent-sky-500"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold">{c.title}</div>
                  <div className="text-[11px] opacity-65 mt-0.5 leading-snug">{c.desc}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Export + Import Action Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Export */}
        <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Download className="w-4 h-4 text-sky-400" />
            Экспорт настроек
          </div>
          <p className="text-xs opacity-70 leading-relaxed">
            Создаёт переносимую резервную копию <code className="font-mono">.json</code> со всеми выбранными параметрами интерфейса и файлами ядра LumaCore. Биометрические ключи Face ID и кэш браузера не включаются ради безопасности.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={busyExport}
              onClick={() => void handleExportFile()}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-extrabold flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
            >
              {busyExport ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Скачать файл настроек (.json)
            </button>
            <button
              type="button"
              disabled={busyExport}
              onClick={() => void handleCopyJson()}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                isDark ? 'border-white/15 bg-white/[0.06] hover:bg-white/12' : 'border-zinc-300 bg-zinc-100 hover:bg-zinc-200'
              }`}
            >
              <ClipboardCopy className="w-3.5 h-3.5" /> Копировать JSON
            </button>
          </div>
        </div>

        {/* Import */}
        <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Upload className="w-4 h-4 text-emerald-400" />
            Импорт настроек
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) parseImportFile(f);
              e.target.value = '';
            }}
          />
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) parseImportFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`p-4 rounded-xl border-2 border-dashed text-center cursor-pointer transition space-y-1.5 ${
              dragOver
                ? 'border-emerald-400 bg-emerald-500/15'
                : isDark
                ? 'border-white/15 hover:border-sky-400/60 bg-black/20'
                : 'border-zinc-300 hover:border-sky-500 bg-zinc-50'
            }`}
          >
            <FileJson className="w-7 h-7 mx-auto text-emerald-400 opacity-85" />
            <div className="text-xs font-bold">
              Перетащите файл <span className="font-mono">.json</span> сюда или нажмите для выбора
            </div>
            <div className="text-[11px] opacity-60">
              Перед перезаписью ядро автоматически создаст резервные <code className="font-mono">.bak</code> копии
            </div>
          </div>

          {pendingImport && (
            <div className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-extrabold truncate">{pendingImport.fileName}</div>
                    <div className="text-[11px] opacity-75">
                      Версия ОС: <b>{pendingImport.bundle.os_version}</b> · {pendingImport.uiKeyCount} параметров UI · {pendingImport.kernelFileCount} файлов ядра
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyImport}
                  onClick={() => void applyPendingImport()}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {busyImport ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                  Применить настройки
                </button>
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 font-bold cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={`p-3 rounded-xl border text-[11px] flex items-center gap-2 opacity-75 ${cardCls}`}>
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          Совместимо со всеми версиями Luma OS (включая старые файлы <code className="font-mono">luma_os_backup_v1</code> и новые полные пакеты <code className="font-mono">luma_os_full_settings_v2</code>).
        </span>
      </div>
    </div>
  );
};
