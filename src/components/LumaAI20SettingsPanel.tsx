import React, { useEffect, useState } from 'react';
import { Mic, Save, ShieldCheck, Sparkles } from 'lucide-react';

interface AI20Config {
  active_model: string;
  provider: string;
  endpoint_url: string;
  api_key: string;
  custom_model: string;
  voice_enabled: boolean;
  voice_lang: string;
  hotkey: string;
  auto_context: boolean;
  permissions: {
    network_control: boolean;
    power_display: boolean;
    app_launch: boolean;
    system_cleanup: boolean;
    screen_analysis: boolean;
    private_desktop: boolean;
  };
}

export interface LumaAI20SettingsPanelProps {
  isDark: boolean;
  onOpenAI: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaAI20SettingsPanel: React.FC<LumaAI20SettingsPanelProps> = ({
  isDark,
  onOpenAI,
  onPushToast,
}) => {
  const [cfg, setCfg] = useState<AI20Config | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/kernel/ai2/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) setCfg(d.config);
      })
      .catch(() => {});
  }, []);

  const save = async (next: AI20Config) => {
    setCfg(next);
    setSaving(true);
    try {
      const r = await fetch('/api/kernel/ai2/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (r.ok) {
        onPushToast('Luma AI 2.0', 'Параметры и разрешения ассистента сохранены', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!cfg) return <div className="p-4 text-xs opacity-60">Загрузка настроек Luma AI 2.0…</div>;

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  return (
    <div className="space-y-4 text-xs pb-6">
      <div className={`p-5 rounded-[24px] border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-400 via-indigo-500 to-fuchsia-500 flex items-center justify-center text-white shadow-lg">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <div className="text-base font-extrabold">Luma AI 2.0 (LumaCore 3.0)</div>
            <div className="text-[11px] opacity-65">Новый системный ИИ-ассистент с правами управления Luma OS и анализом экрана</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAI}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
        >
          Открыть панель Luma AI
        </button>
      </div>

      {/* Model & Provider */}
      <div className={`p-4 rounded-2xl border space-y-3 ${cardCls}`}>
        <div className="font-bold text-[13px]">Модель и движок рассуждений</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              ['luma_builtin', 'Встроенный Luma AI 2.0', 'Мгновенный (< 10 мс), команды ОС'],
              ['ollama', 'Локальный Ollama', 'Приватные LLM и Vision на ПК'],
              ['openai_compat', 'Облачный API', 'Любой OpenAI-совместимый URL'],
            ] as const
          ).map(([id, title, sub]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCfg({ ...cfg, provider: id })}
              className={`p-3 rounded-xl border text-left cursor-pointer ${
                cfg.provider === id ? 'border-blue-500 bg-blue-500/15' : 'border-white/10 bg-white/[0.03]'
              }`}
            >
              <div className="font-bold">{title}</div>
              <div className="text-[10.5px] opacity-60 mt-0.5">{sub}</div>
            </button>
          ))}
        </div>

        {cfg.provider !== 'luma_builtin' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <input
              value={cfg.endpoint_url}
              onChange={(e) => setCfg({ ...cfg, endpoint_url: e.target.value })}
              placeholder="URL (например, http://127.0.0.1:11434/v1)"
              className="px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
            />
            <input
              value={cfg.custom_model}
              onChange={(e) => setCfg({ ...cfg, custom_model: e.target.value })}
              placeholder="Имя модели (например, qwen2.5:7b)"
              className="px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
            />
            <input
              type="password"
              value={cfg.api_key}
              onChange={(e) => setCfg({ ...cfg, api_key: e.target.value })}
              placeholder="API-ключ (опционально)"
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Mic className="w-4 h-4 text-sky-400" /> Голосовой ввод (микрофон)
          </span>
          <input
            type="checkbox"
            checked={cfg.voice_enabled}
            onChange={(e) => setCfg({ ...cfg, voice_enabled: e.target.checked })}
            className="accent-blue-500 w-4 h-4"
          />
        </div>
      </div>

      {/* System Permissions */}
      <div className={`rounded-2xl border divide-y divide-white/[0.07] ${cardCls}`}>
        <div className="px-4 py-3 font-bold text-[13px] inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" /> Системные разрешения Luma AI 2.0
        </div>
        {(
          [
            ['network_control', 'Управление сетью (Wi-Fi, Bluetooth, Luma VPN)'],
            ['power_display', 'Управление яркостью, громкостью и питанием'],
            ['app_launch', 'Запуск установленных программ и окон Luma OS'],
            ['system_cleanup', 'Очистка ОЗУ и системных кэшей'],
            ['screen_analysis', 'Захват и анализ выделенной области экрана'],
            ['private_desktop', 'Открытие Приватного рабочего стола'],
          ] as const
        ).map(([k, lbl]) => (
          <label key={k} className="px-4 py-3 flex items-center justify-between cursor-pointer">
            <span>{lbl}</span>
            <input
              type="checkbox"
              checked={cfg.permissions[k]}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  permissions: { ...cfg.permissions, [k]: e.target.checked },
                })
              }
              className="accent-blue-500 w-4 h-4"
            />
          </label>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(cfg)}
          className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-4 h-4" /> Сохранить настройки Luma AI 2.0
        </button>
      </div>
    </div>
  );
};
