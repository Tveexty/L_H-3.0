import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Cpu,
  Globe,
  HardDrive,
  RotateCcw,
  Sparkles,
  Terminal,
  Type,
  Wand2,
} from 'lucide-react';

interface FontInfo {
  name: string;
  file: string;
  format: string;
  size_kb: number;
}

interface AIModelEntry {
  id: string;
  name: string;
  size: string;
  status: string;
  capabilities: string[];
}

export interface LumaSystem20PanelProps {
  isDark: boolean;
  langLabel: string;
  regionLabel: string;
  onOpenLanguage: () => void;
  onOpenGestures: () => void;
  onOpenAI2Settings: () => void;
  onOpenBackup: () => void;
  onOpenDevMode: () => void;
  onResetSettings: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaSystem20Panel: React.FC<LumaSystem20PanelProps> = ({
  isDark,
  langLabel,
  regionLabel,
  onOpenLanguage,
  onOpenGestures,
  onOpenAI2Settings,
  onOpenBackup,
  onOpenDevMode,
  onResetSettings,
  onPushToast,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [subView, setSubView] = useState<'main' | 'fonts' | 'ai_models' | 'datetime'>('main');
  const [fonts, setFonts] = useState<FontInfo[]>([]);
  const [fontSearch, setFontSearch] = useState('');
  const [models, setModels] = useState<AIModelEntry[]>([]);
  const [smartTextEnabled, setSmartTextEnabled] = useState(true);
  const [use24h, setUse24h] = useState(true);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (subView === 'fonts') {
      fetch(`/api/kernel/system/fonts?q=${encodeURIComponent(fontSearch)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.fonts)) setFonts(d.fonts);
        })
        .catch(() => {});
    } else if (subView === 'ai_models') {
      fetch('/api/kernel/ai2/models')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.models)) setModels(d.models);
        })
        .catch(() => {});
    }
  }, [subView, fontSearch]);

  useEffect(() => {
    const onRmbBack = (e: Event) => {
      if (subView !== 'main') {
        e.preventDefault();
        setSubView('main');
      }
    };
    window.addEventListener('luma-window-rmb-back', onRmbBack);
    return () => window.removeEventListener('luma-window-rmb-back', onRmbBack);
  }, [subView]);

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';
  const softBtnCls = isDark
    ? 'bg-white/10 hover:bg-white/15 text-zinc-100'
    : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-900';
  const inputCls = isDark
    ? 'bg-white/[0.07] border-white/10 text-white placeholder:text-zinc-400'
    : 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-500';
  const rowDiv = isDark ? 'divide-white/[0.06]' : 'divide-zinc-200';

  if (subView === 'fonts') {
    return (
      <div className="space-y-4 text-xs pb-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${softBtnCls}`}
          >
            ← Назад в «Система»
          </button>
          <span className="font-bold text-sm">Менеджер шрифтов ({fonts.length})</span>
        </div>
        <input
          value={fontSearch}
          onChange={(e) => setFontSearch(e.target.value)}
          placeholder="Поиск установленных шрифтов..."
          className={`w-full px-3.5 py-2 rounded-xl border outline-none ${inputCls}`}
        />
        <div className={`rounded-2xl border divide-y max-h-[420px] overflow-y-auto ${rowDiv} ${cardCls}`}>
          {fonts.slice(0, 80).map((f) => (
            <div key={f.file} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold truncate">{f.name}</div>
                <div className="text-[10.5px] opacity-55">{f.file}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-lg font-mono text-[10px] ${softBtnCls}`}>
                {f.format} · {f.size_kb} КБ
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (subView === 'ai_models') {
    return (
      <div className="space-y-4 text-xs pb-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold cursor-pointer"
          >
            ← Назад в «Система»
          </button>
          <button
            type="button"
            onClick={onOpenAI2Settings}
            className="px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
          >
            Настройки Luma AI 2.0 →
          </button>
        </div>
        <div className="space-y-2.5">
          {models.map((m) => (
            <div key={m.id} className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${cardCls}`}>
              <div>
                <div className="font-bold text-sm">{m.name}</div>
                <div className="text-[11px] opacity-65 mt-0.5">{m.size}</div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {m.capabilities.map((c) => (
                    <span key={c} className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold text-[11px]">
                {m.status === 'ready' ? 'Готова' : 'Настраиваемая'}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (subView === 'datetime') {
    return (
      <div className="space-y-4 text-xs pb-6">
        <button
          type="button"
          onClick={() => setSubView('main')}
          className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold cursor-pointer"
        >
          ← Назад в «Система»
        </button>
        <div className={`p-5 rounded-2xl border space-y-4 ${cardCls}`}>
          <div className="text-3xl font-light tabular-nums">
            {now.toLocaleTimeString('ru-RU', { hour12: !use24h })}
          </div>
          <div className="text-xs opacity-70 capitalize">
            {now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {' · '}
            {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </div>
          <label className="flex items-center justify-between pt-2 border-t border-white/10 cursor-pointer">
            <span className="font-semibold">24-часовой формат времени</span>
            <input
              type="checkbox"
              checked={use24h}
              onChange={(e) => setUse24h(e.target.checked)}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
          <button
            type="button"
            onClick={() => onPushToast('Дата и время', 'Системное время синхронизировано с NTP', 'success')}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
          >
            Синхронизировать время сейчас
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs pb-6">
      {/* Top 2 Large Side-by-Side Cards strictly matching image_9.png */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenLanguage}
          className={`p-4 rounded-2xl border text-left space-y-3 hover:border-sky-400/50 transition cursor-pointer ${cardCls}`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
            <span className="font-bold text-[13.5px]">Язык и регион</span>
          </div>
          <div>
            <div className="font-semibold text-[13px]">{langLabel}</div>
            <div className="text-[11px] opacity-60 mt-0.5">Регион: {regionLabel}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubView('datetime')}
          className={`p-4 rounded-2xl border text-left space-y-3 hover:border-amber-400/50 transition cursor-pointer ${cardCls}`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <span className="font-bold text-[13.5px]">Дата и время</span>
          </div>
          <div>
            <div className="font-semibold text-[13px] tabular-nums">
              {now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
            </div>
            <div className="text-[11px] opacity-60 mt-0.5">
              {now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })}
            </div>
          </div>
        </button>
      </div>

      {/* System Tools Stack strictly matching image_9.png */}
      <button
        type="button"
        onClick={() => setSubView('fonts')}
        className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left hover:border-white/25 transition cursor-pointer ${cardCls}`}
      >
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <Type className="w-4 h-4 text-sky-400" /> Менеджер шрифтов
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">Просмотр и управление шрифтами системы и приложений</div>
        </div>
        <ChevronRight className="w-4 h-4 opacity-55" />
      </button>

      <button
        type="button"
        onClick={() => setSubView('ai_models')}
        className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left hover:border-white/25 transition cursor-pointer ${cardCls}`}
      >
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-400" /> Менеджер моделей ИИ
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">Управление локальными и системными моделями Luma AI 2.0</div>
        </div>
        <ChevronRight className="w-4 h-4 opacity-55" />
      </button>

      <div className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between ${cardCls}`}>
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-emerald-400" /> Умное выделение текста
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">Мгновенный перевод, копирование и поиск по выделенному тексту</div>
        </div>
        <button
          type="button"
          onClick={() => setSmartTextEnabled((v) => !v)}
          className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
            smartTextEnabled ? 'bg-blue-600' : 'bg-zinc-600'
          }`}
        >
          <div
            className={`w-5 h-5 rounded-full bg-white transition-transform ${
              smartTextEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenBackup}
        className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left hover:border-white/25 transition cursor-pointer ${cardCls}`}
      >
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-cyan-400" /> Резервное копирование и восстановление
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">Снимки конфигурации %AppData%\LumaOS\ и перенос настроек</div>
        </div>
        <ChevronRight className="w-4 h-4 opacity-55" />
      </button>

      <button
        type="button"
        onClick={onOpenGestures}
        className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left hover:border-white/25 transition cursor-pointer ${cardCls}`}
      >
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <Cpu className="w-4 h-4 text-amber-400" /> Жесты и быстрые действия
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">Жесты тачпада, мыши и быстрый вызов функций Luma OS</div>
        </div>
        <ChevronRight className="w-4 h-4 opacity-55" />
      </button>

      <button
        type="button"
        onClick={onResetSettings}
        className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left hover:border-rose-400/50 transition cursor-pointer ${cardCls}`}
      >
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2 text-rose-400">
            <RotateCcw className="w-4 h-4" /> Сброс настроек
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">Вернуть параметры оболочки и интерфейса к заводским</div>
        </div>
        <ChevronRight className="w-4 h-4 opacity-55" />
      </button>

      <button
        type="button"
        onClick={onOpenDevMode}
        className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left hover:border-white/25 transition cursor-pointer ${cardCls}`}
      >
        <div>
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <Terminal className="w-4 h-4 text-indigo-400" /> Для разработчиков
          </div>
          <div className="text-[11px] opacity-60 mt-0.5">LumaCore 3.0 HUD, телеметрия предзагрузки ОЗУ и SDK</div>
        </div>
        <ChevronRight className="w-4 h-4 opacity-55" />
      </button>
    </div>
  );
};
