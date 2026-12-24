import React, { useEffect, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Cpu,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  Zap,
} from 'lucide-react';

interface AI20Config {
  active_model: string;
  provider: string;
  endpoint_url: string;
  ollama_base_url: string;
  api_key: string;
  custom_model: string;
  temperature: number;
  top_p: number;
  top_k: number;
  repeat_penalty: number;
  presence_penalty: number;
  frequency_penalty: number;
  max_tokens: number;
  context_window: number;
  seed: number;
  timeout_sec: number;
  persona: string;
  reasoning_depth: string;
  verbosity: string;
  response_format: string;
  tone: string;
  language: string;
  system_prompt: string;
  show_thinking: boolean;
  cite_actions: boolean;
  auto_context: boolean;
  memory_enabled: boolean;
  memory_facts: string[];
  history_limit: number;
  incognito_mode: boolean;
  confirm_destructive: boolean;
  voice_enabled: boolean;
  voice_lang: string;
  voice_auto_send: boolean;
  tts_enabled: boolean;
  tts_rate: number;
  tts_pitch: number;
  tts_volume: number;
  hotkey: string;
  permissions: {
    network_control: boolean;
    ethernet_control: boolean;
    bluetooth_control: boolean;
    vpn_control: boolean;
    power_display: boolean;
    power_actions: boolean;
    app_launch: boolean;
    system_cleanup: boolean;
    screen_analysis: boolean;
    private_desktop: boolean;
    calculator_fx: boolean;
    file_search: boolean;
  };
}

export interface LumaAI20SettingsPanelProps {
  isDark: boolean;
  onOpenAI: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

type AITab = 'generation' | 'persona' | 'tools' | 'memory' | 'voice' | 'providers';

export const LumaAI20SettingsPanel: React.FC<LumaAI20SettingsPanelProps> = ({
  isDark,
  onOpenAI,
  onPushToast,
}) => {
  const [cfg, setCfg] = useState<AI20Config | null>(null);
  const [tab, setTab] = useState<AITab>('providers');
  const [saving, setSaving] = useState(false);
  const [newFact, setNewFact] = useState('');
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [installing,setInstalling]=useState('');
  const pull=React.useRef<AbortController|null>(null);
  useEffect(()=>()=>pull.current?.abort(),[]);
  const [scanningOllama, setScanningOllama] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const loadConfig = async () => {
    try {
      const r = await fetch('/api/kernel/ai2/config');
      if (r.ok) {
        const d = await r.json();
        if (d?.config) setCfg(d.config);
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void loadConfig();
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
        const d = await r.json();
        if (d?.config) setCfg(d.config);
        onPushToast('Luma AI 2.0', 'Все параметры ассистента сохранены', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  const install=async(model:string)=>{
    if(!cfg||pull.current)return;
    pull.current=new AbortController();
    setInstalling('Подключение к локальному Ollama…');
    try{
      const response=await fetch('/api/kernel/ai2/pull-stream?model='+encodeURIComponent(model),{method:'POST',signal:pull.current.signal});
      if(!response.ok||!response.body)throw new Error('Установите и запустите Ollama на ПК');
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf='';
      while(true){
        const {done,value}=await reader.read();
        if(done)throw new Error('Загрузка прервана');
        buf+=value;
        const lines=buf.split('\n');buf=lines.pop()!;
        for(const line of lines){
          const x=JSON.parse(line);
          if(x.Error)throw new Error(x.Error);
          if(x.Status==='success'){
            await save({...cfg,provider:'ollama',custom_model:model,ollama_base_url:'http://127.0.0.1:11434',timeout_sec:120});
            return;
          }
          setInstalling(x.Status+(x.Total?' · '+Math.floor(100*x.Completed/x.Total)+'%':''));
        }
      }
    }catch(e){onPushToast('Ollama',pull.current?.signal.aborted?'Загрузка остановлена':String(e),'warning')}
    finally{pull.current=null;setInstalling('')}
  };

  const resetDefaults = async () => {
    const r = await fetch('/api/kernel/ai2/reset', { method: 'POST' });
    if (r.ok) {
      const d = await r.json();
      if (d?.config) setCfg(d.config);
      onPushToast('Luma AI 2.0', 'Параметры сброшены к заводским', 'info');
    }
  };

  const scanOllama = async () => {
    setScanningOllama(true);
    try {
      const base = cfg?.ollama_base_url || 'http://127.0.0.1:11434';
      const r = await fetch(`/api/kernel/ai2/ollama/models?url=${encodeURIComponent(base)}`);
      const d = await r.json();
      if (d?.ok && Array.isArray(d.models)) {
        setOllamaModels(d.models);
        onPushToast('Ollama', `Найдено локальных моделей: ${d.models.length}`, 'success');
      } else {
        setOllamaModels([]);
        onPushToast('Ollama', d?.error || 'Ollama не найден на порту 11434', 'warning');
      }
    } catch {
      onPushToast('Ollama', 'Не удалось опросить локальный сервер Ollama', 'warning');
    } finally {
      setScanningOllama(false);
    }
  };

  const testConnection = async () => {
    setTestResult(null);
    if (cfg) await save(cfg);
    try {
      const r = await fetch('/api/kernel/ai2/test', { method: 'POST' });
      const d = await r.json();
      setTestResult({
        ok: Boolean(d?.ok),
        text: `${d?.detail || 'Проверка завершена'} (${d?.latency_ms ?? 0} мс)`,
      });
    } catch {
      setTestResult({ ok: false, text: 'Ошибка соединения с ядром LumaCore 3.0' });
    }
  };

  const applyPreset = (preset: 'precise' | 'balanced' | 'creative' | 'coder' | 'ultra_fast') => {
    if (!cfg) return;
    const map: Record<typeof preset, Partial<AI20Config>> = {
      precise: { temperature: 0.15, top_p: 0.75, top_k: 20, repeat_penalty: 1.12, reasoning_depth: 'deep', verbosity: 'normal', persona: 'analyst' },
      balanced: { temperature: 0.45, top_p: 0.90, top_k: 40, repeat_penalty: 1.10, reasoning_depth: 'balanced', verbosity: 'normal', persona: 'assistant' },
      creative: { temperature: 0.95, top_p: 0.96, top_k: 80, repeat_penalty: 1.15, reasoning_depth: 'balanced', verbosity: 'detailed', persona: 'creative' },
      coder: { temperature: 0.20, top_p: 0.85, top_k: 30, repeat_penalty: 1.08, reasoning_depth: 'chain_of_thought', response_format: 'code_first', persona: 'engineer' },
      ultra_fast: { temperature: 0.30, top_p: 0.85, max_tokens: 512, context_window: 6, reasoning_depth: 'fast', verbosity: 'brief', persona: 'concise' },
    };
    setCfg({ ...cfg, ...map[preset] });
    onPushToast('Пресет Luma AI 2.0', 'Профиль параметров применён — нажмите «Сохранить»', 'info');
  };

  if (!cfg) return <div className="p-4 text-xs opacity-60">Загрузка расширенных настроек Luma AI 2.0…</div>;

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';
  const inputCls = isDark
    ? 'bg-black/35 border-white/15 text-white placeholder:text-zinc-500'
    : 'bg-zinc-50 border-zinc-300 text-zinc-900 placeholder:text-zinc-400';
  const softBtnCls = isDark
    ? 'bg-white/10 hover:bg-white/20 text-zinc-200'
    : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-800';
  const rowDiv = isDark ? 'divide-white/[0.07]' : 'divide-zinc-200';

  const tabs: { id: AITab; label: string; icon: React.ReactNode }[] = [
    { id: 'generation', label: 'Генерация и LLM', icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'persona', label: 'Персона и стиль', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'tools', label: 'Инструменты (12)', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'memory', label: 'Память и приватность', icon: <Brain className="w-3.5 h-3.5" /> },
    { id: 'voice', label: 'Голос и TTS', icon: <Volume2 className="w-3.5 h-3.5" /> },
    { id: 'providers', label: 'Провайдеры / Ollama', icon: <Cpu className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4 text-xs pb-6">
      {/* Top Hero */}
      <div className={`p-5 rounded-[24px] border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-400 via-indigo-500 to-fuchsia-500 flex items-center justify-center text-white shadow-lg">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <div className="text-base font-extrabold">Luma AI 2.0 Pro · Полная студия параметров</div>
            <div className="text-[11px] opacity-70">
              35+ параметров: сэмплинг, рассуждения, персоны, системный промпт, память, TTS, Ollama и 12 прав ОС
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void resetDefaults()}
            className={`px-3 py-2 rounded-xl font-semibold inline-flex items-center gap-1.5 cursor-pointer ${softBtnCls}`}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Сброс
          </button>
          <button
            type="button"
            onClick={onOpenAI}
            className="px-4 py-2 rounded-xl bg-[var(--luma-accent)] hover:opacity-90 text-white font-bold cursor-pointer"
          >
            Открыть Luma AI
          </button>
        </div>
      </div>

      {/* Quick Presets Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold opacity-65 mr-1">Быстрые пресеты:</span>
        {(
          [
            ['precise', 'Точный (0.15)'],
            ['balanced', 'Баланс (0.45)'],
            ['creative', 'Творческий (0.95)'],
            ['coder', 'Инженер / Код'],
            ['ultra_fast', 'Ультра-быстрый'],
          ] as const
        ).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => applyPreset(id)}
            className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${softBtnCls}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              tab === t.id ? 'bg-[var(--luma-accent)] text-white shadow-sm' : softBtnCls
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: GENERATION & SAMPLING PARAMETERS */}
      {tab === 'generation' && (
        <div className={`p-4 rounded-2xl border space-y-4 ${cardCls}`}>
          <div className="font-bold text-[13px]">Параметры генерации и сэмплинга</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Temperature (Креативность)</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.temperature.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={cfg.temperature}
                onChange={(e) => setCfg({ ...cfg, temperature: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Top-P (Nucleus Sampling)</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.top_p.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={cfg.top_p}
                onChange={(e) => setCfg({ ...cfg, top_p: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Top-K (Окно кандидатов)</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.top_k}</span>
              </div>
              <input
                type="range"
                min={1}
                max={150}
                step={1}
                value={cfg.top_k}
                onChange={(e) => setCfg({ ...cfg, top_k: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Repeat Penalty (Анти-повтор)</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.repeat_penalty.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={1}
                max={2}
                step={0.02}
                value={cfg.repeat_penalty}
                onChange={(e) => setCfg({ ...cfg, repeat_penalty: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Presence Penalty</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.presence_penalty.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-2}
                max={2}
                step={0.1}
                value={cfg.presence_penalty}
                onChange={(e) => setCfg({ ...cfg, presence_penalty: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Frequency Penalty</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.frequency_penalty.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-2}
                max={2}
                step={0.1}
                value={cfg.frequency_penalty}
                onChange={(e) => setCfg({ ...cfg, frequency_penalty: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Максимум токенов ответа (Max Tokens)</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.max_tokens}</span>
              </div>
              <input
                type="range"
                min={128}
                max={8192}
                step={128}
                value={cfg.max_tokens}
                onChange={(e) => setCfg({ ...cfg, max_tokens: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold">Окно контекста (сообщений в промпте)</span>
                <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.context_window}</span>
              </div>
              <input
                type="range"
                min={2}
                max={40}
                step={2}
                value={cfg.context_window}
                onChange={(e) => setCfg({ ...cfg, context_window: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold block">Seed (−1 = случайный)</span>
              <input
                type="number"
                value={cfg.seed}
                onChange={(e) => setCfg({ ...cfg, seed: Number(e.target.value) })}
                className={`w-full px-3 py-1.5 rounded-xl border outline-none font-mono ${inputCls}`}
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold block">Таймаут ответа LLM (сек)</span>
              <input
                type="number"
                min={5}
                max={120}
                value={cfg.timeout_sec}
                onChange={(e) => setCfg({ ...cfg, timeout_sec: Math.max(5, Math.min(120, Number(e.target.value))) })}
                className={`w-full px-3 py-1.5 rounded-xl border outline-none font-mono ${inputCls}`}
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 2: PERSONA, REASONING & SYSTEM PROMPT */}
      {tab === 'persona' && (
        <div className={`p-4 rounded-2xl border space-y-4 ${cardCls}`}>
          <div className="space-y-2">
            <div className="font-bold text-[13px]">Роль / Персона Luma AI</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['assistant', 'Универсальный', 'Помощь с ОС и вопросами'],
                  ['engineer', 'Инженер / Код', 'Go, React, C++, Python'],
                  ['sysadmin', 'Сисадмин', 'Сети, Windows, отладка'],
                  ['concise', 'Краткий', 'Только факты без воды'],
                  ['creative', 'Креативный', 'Идеи, тексты, дизайн'],
                  ['teacher', 'Наставник', 'Пошаговые объяснения'],
                  ['analyst', 'Аналитик', 'Сравнения и таблицы'],
                ] as const
              ).map(([id, title, sub]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCfg({ ...cfg, persona: id })}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    cfg.persona === id
                      ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)]'
                      : isDark
                      ? 'border-white/10 bg-white/[0.03]'
                      : 'border-zinc-200 bg-zinc-50'
                  }`}
                >
                  <div className="font-bold">{title}</div>
                  <div className="text-[10px] opacity-65 mt-0.5">{sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="font-semibold">Глубина рассуждений · инструкция модели</div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['fast', 'Быстро'],
                    ['balanced', 'Баланс'],
                    ['deep', 'Глубоко'],
                    ['chain_of_thought', 'Цепочка мыслей'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCfg({ ...cfg, reasoning_depth: id })}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      cfg.reasoning_depth === id ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold">Формат вывода</div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['markdown', 'Markdown'],
                    ['plain', 'Простой текст'],
                    ['code_first', 'Сначала код'],
                    ['bullet_points', 'Списки'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCfg({ ...cfg, response_format: id })}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      cfg.response_format === id ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold">Тон общения</div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['friendly', 'Дружелюбный'],
                    ['professional', 'Деловой'],
                    ['technical', 'Технический'],
                    ['playful', 'Живой'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCfg({ ...cfg, tone: id })}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      cfg.tone === id ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold">Язык и подробность</div>
              <div className="flex flex-wrap gap-1.5">
                {(['ru', 'en', 'auto'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setCfg({ ...cfg, language: l })}
                    className={`px-2.5 py-1 rounded-lg font-bold uppercase cursor-pointer ${
                      cfg.language === l ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                    }`}
                  >
                    {l}
                  </button>
                ))}
                {(['brief', 'normal', 'detailed'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setCfg({ ...cfg, verbosity: v })}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      cfg.verbosity === v ? 'bg-emerald-600 text-white' : softBtnCls
                    }`}
                  >
                    {v === 'brief' ? 'Кратко' : v === 'normal' ? 'Обычно' : 'Подробно'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold">Пользовательский System Prompt (глобальная инструкция)</div>
            <textarea
              rows={3}
              value={cfg.system_prompt}
              onChange={(e) => setCfg({ ...cfg, system_prompt: e.target.value })}
              placeholder="Например: Всегда объясняй кратко, приводи команды PowerShell и проверяй риски..."
              className={`w-full px-3 py-2 rounded-xl border outline-none resize-y ${inputCls}`}
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.show_thinking}
                onChange={(e) => setCfg({ ...cfg, show_thinking: e.target.checked })}
                className="accent-[var(--luma-accent)] w-4 h-4"
              />
              <span>Показывать блок хода рассуждений (Thinking Trace)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.cite_actions}
                onChange={(e) => setCfg({ ...cfg, cite_actions: e.target.checked })}
                className="accent-[var(--luma-accent)] w-4 h-4"
              />
              <span>Показывать бейджи выполненных команд ОС</span>
            </label>
          </div>
        </div>
      )}

      {/* TAB 3: 12 GRANULAR SYSTEM TOOL PERMISSIONS */}
      {tab === 'tools' && (
        <div className={`rounded-2xl border divide-y ${rowDiv} ${cardCls}`}>
          <div className="px-4 py-3 font-bold text-[13px] inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" /> Разрешения на системные инструменты LumaCore 3.0
          </div>
          {(
            [
              ['network_control', 'Управление Wi-Fi (включение, выключение, сети)'],
              ['ethernet_control', 'Управление проводным интернетом (Ethernet, безопасно без Wi-Fi)'],
              ['bluetooth_control', 'Управление Bluetooth и беспроводными устройствами'],
              ['vpn_control', 'Управление Luma VPN и туннелями'],
              ['power_display', 'Аппаратная яркость дисплея (WMI/DDC-CI) и громкость'],
              ['power_actions', 'Действия питания (блокировка экрана, сон)'],
              ['app_launch', 'Запуск установленных программ Windows и окон Luma OS'],
              ['system_cleanup', 'Безопасная очистка ОЗУ и системных кэшей'],
              ['screen_analysis', 'Захват и анализ выделенной области экрана (Vision)'],
              ['private_desktop', 'Переключение на Приватный рабочий стол'],
              ['calculator_fx', 'Мгновенные расчёты, формулы и конвертация валют'],
              ['file_search', 'Поиск и открытие локальных файлов'],
            ] as const
          ).map(([k, lbl]) => (
            <label key={k} className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer">
              <span>{lbl}</span>
              <input
                type="checkbox"
                checked={Boolean(cfg.permissions[k])}
                onChange={(e) =>
                  setCfg({
                    ...cfg,
                    permissions: { ...cfg.permissions, [k]: e.target.checked },
                  })
                }
                className="accent-[var(--luma-accent)] w-4 h-4 shrink-0"
              />
            </label>
          ))}
        </div>
      )}

      {/* TAB 4: MEMORY & PRIVACY */}
      {tab === 'memory' && (
        <div className={`p-4 rounded-2xl border space-y-4 ${cardCls}`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                ['auto_context', 'Передавать живую телеметрию ПК (CPU / RAM / GPU / Батарея)'],
                ['memory_enabled', 'Использовать долговременную память фактов о пользователе'],
                ['incognito_mode', 'Режим инкогнито (не сохранять историю переписки на диск)'],
                ['confirm_destructive', 'Блокировать автоматический сон/перезапуск по тексту без подтверждения'],
              ] as const
            ).map(([k, lbl]) => (
              <label key={k} className="flex items-center justify-between gap-2 p-3 rounded-xl border border-current/10 cursor-pointer">
                <span>{lbl}</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg[k])}
                  onChange={(e) => setCfg({ ...cfg, [k]: e.target.checked })}
                  className="accent-[var(--luma-accent)] w-4 h-4 shrink-0"
                />
              </label>
            ))}
          </div>

          <label className="space-y-1.5 block">
            <div className="flex justify-between">
              <span className="font-semibold">Лимит сохранённых сообщений в истории</span>
              <span className="font-mono font-bold text-[var(--luma-accent)]">{cfg.history_limit}</span>
            </div>
            <input
              type="range"
              min={20}
              max={500}
              step={20}
              value={cfg.history_limit}
              onChange={(e) => setCfg({ ...cfg, history_limit: Number(e.target.value) })}
              className="w-full accent-[var(--luma-accent)]"
            />
          </label>

          {/* Persistent Memory Facts Editor */}
          <div className="space-y-2 pt-1">
            <div className="font-bold">Долговременная память Luma AI ({cfg.memory_facts.length})</div>
            <div className="flex gap-2">
              <input
                value={newFact}
                onChange={(e) => setNewFact(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newFact.trim()) {
                    setCfg({ ...cfg, memory_facts: [...cfg.memory_facts, newFact.trim()] });
                    setNewFact('');
                  }
                }}
                placeholder="Добавить факт (например: «Пишу на Go и TypeScript», «Мой город — Москва»)…"
                className={`flex-1 px-3 py-2 rounded-xl border outline-none ${inputCls}`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!newFact.trim()) return;
                  setCfg({ ...cfg, memory_facts: [...cfg.memory_facts, newFact.trim()] });
                  setNewFact('');
                }}
                className="px-3.5 py-2 rounded-xl bg-[var(--luma-accent)] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Добавить
              </button>
            </div>
            {cfg.memory_facts.length === 0 ? (
              <div className="text-[11px] opacity-60">Память пуста — можно также писать в чате «Запомни …»</div>
            ) : (
              <div className="space-y-1.5">
                {cfg.memory_facts.map((f, idx) => (
                  <div
                    key={`${f}_${idx}`}
                    className="px-3 py-2 rounded-xl border border-current/10 flex items-center justify-between gap-2"
                  >
                    <span>{f}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCfg({
                          ...cfg,
                          memory_facts: cfg.memory_facts.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: VOICE & TTS */}
      {tab === 'voice' && (
        <div className={`p-4 rounded-2xl border space-y-4 ${cardCls}`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between p-3 rounded-xl border border-current/10 cursor-pointer">
              <span className="inline-flex items-center gap-2 font-semibold">
                <Mic className="w-4 h-4 text-sky-500" /> Голосовой ввод (микрофон)
              </span>
              <input
                type="checkbox"
                checked={cfg.voice_enabled}
                onChange={(e) => setCfg({ ...cfg, voice_enabled: e.target.checked })}
                className="accent-[var(--luma-accent)] w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-xl border border-current/10 cursor-pointer">
              <span className="font-semibold">Автоотправка после диктовки</span>
              <input
                type="checkbox"
                checked={cfg.voice_auto_send}
                onChange={(e) => setCfg({ ...cfg, voice_auto_send: e.target.checked })}
                className="accent-[var(--luma-accent)] w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-xl border border-current/10 cursor-pointer">
              <span className="inline-flex items-center gap-2 font-semibold">
                <Volume2 className="w-4 h-4 text-emerald-500" /> Озвучка ответов AI (TTS)
              </span>
              <input
                type="checkbox"
                checked={cfg.tts_enabled}
                onChange={(e) => setCfg({ ...cfg, tts_enabled: e.target.checked })}
                className="accent-[var(--luma-accent)] w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-xl border border-current/10">
              <span className="font-semibold">Язык речи</span>
              <select
                value={cfg.voice_lang}
                onChange={(e) => setCfg({ ...cfg, voice_lang: e.target.value })}
                className={`px-2.5 py-1 rounded-lg border outline-none ${inputCls}`}
              >
                <option value="ru-RU">Русский (ru-RU)</option>
                <option value="en-US">English (en-US)</option>
                <option value="uk-UA">Українська (uk-UA)</option>
                <option value="de-DE">Deutsch (de-DE)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Скорость речи</span>
                <span className="font-mono font-bold">{cfg.tts_rate.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={cfg.tts_rate}
                onChange={(e) => setCfg({ ...cfg, tts_rate: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Тон голоса</span>
                <span className="font-mono font-bold">{cfg.tts_pitch.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={cfg.tts_pitch}
                onChange={(e) => setCfg({ ...cfg, tts_pitch: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Громкость TTS</span>
                <span className="font-mono font-bold">{Math.round(cfg.tts_volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={cfg.tts_volume}
                onChange={(e) => setCfg({ ...cfg, tts_volume: Number(e.target.value) })}
                className="w-full accent-[var(--luma-accent)]"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 6: PROVIDERS & OLLAMA DISCOVERY */}
      {tab === 'providers' && (
        <div className={`p-4 rounded-2xl border space-y-4 ${cardCls}`}>
          <div className="font-bold text-[13px]">Движок нейросети и внешние провайдеры</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                ['luma_builtin', 'Встроенный Luma AI 2.0', 'Мгновенный (< 10 мс), 100% оффлайн'],
                ['ollama', 'Локальный Ollama', 'Приватные LLM и Vision прямо на ПК'],
                ['openai_compat', 'Облачный OpenAI API', 'Любой совместимый эндпоинт + ключ'],
              ] as const
            ).map(([id, title, sub]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCfg({ ...cfg, provider: id })}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  cfg.provider === id
                    ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)]'
                    : isDark
                    ? 'border-white/10 bg-white/[0.03]'
                    : 'border-zinc-200 bg-zinc-50'
                }`}
              >
                <div className="font-bold">{title}</div>
                <div className="text-[10.5px] opacity-65 mt-0.5">{sub}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="font-semibold opacity-75">{cfg.provider==='ollama'?'Базовый URL Ollama':'Endpoint URL (/v1)'}</span>
              <input
                value={cfg.provider==='ollama'?cfg.ollama_base_url:cfg.endpoint_url}
                onChange={(e) => setCfg({ ...cfg, [cfg.provider==='ollama'?'ollama_base_url':'endpoint_url']: e.target.value })}
                placeholder="http://127.0.0.1:11434/v1"
                className={`w-full px-3 py-2 rounded-xl border outline-none ${inputCls}`}
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold opacity-75">Имя модели (например, qwen2.5:7b)</span>
              <input
                value={cfg.custom_model}
                onChange={(e) => setCfg({ ...cfg, custom_model: e.target.value })}
                placeholder="qwen2.5:7b"
                className={`w-full px-3 py-2 rounded-xl border outline-none ${inputCls}`}
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-semibold opacity-75">API-ключ (для облачных провайдеров)</span>
              <input
                type="password"
                value={cfg.api_key}
                onChange={(e) => setCfg({ ...cfg, api_key: e.target.value })}
                placeholder="sk-… (опционально для локального Ollama)"
                className={`w-full px-3 py-2 rounded-xl border outline-none ${inputCls}`}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={scanningOllama}
              onClick={() => void scanOllama()}
              className={`px-3.5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer ${softBtnCls}`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningOllama ? 'animate-spin' : ''}`} />
              Найти локальные модели Ollama
            </button>
            <button
              type="button"
              onClick={() => void testConnection()}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" /> Проверить соединение
            </button>
          </div>

          <section className="p-4 border border-sky-500/30 bg-sky-500/5 rounded-2xl space-y-3">
            <h4 className="font-bold">Локальная нейросеть</h4>
            <p className="text-xs leading-relaxed">Запустите Ollama на этом ПК. Выбранная модель скачается из каталога Ollama и станет активной. После загрузки интернет не нужен.</p>
            {installing?<div role="status">{installing} <button className="ml-2 text-rose-500" onClick={()=>pull.current?.abort()}>Стоп</button></div>:
              <div className="flex flex-wrap gap-2">
                {[['qwen2.5:1.5b','Чат · ~1 ГБ'],['qwen2.5:7b','Код · ~5 ГБ'],['gemma3:4b','Текст и фото · ~3 ГБ']].map(([m,label])=>
                  <button key={m} className="rounded-xl px-3 py-2 bg-sky-600 text-white" onClick={()=>void install(m)}>Скачать {m} · {label}</button>)}
              </div>}
          </section>
          {ollamaModels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {ollamaModels.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCfg({ ...cfg, provider: 'ollama', custom_model: m })}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold cursor-pointer ${
                    cfg.custom_model === m ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          {testResult && (
            <div
              className={`px-3 py-2 rounded-xl border font-semibold inline-flex items-center gap-2 ${
                testResult.ok
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
                  : 'bg-rose-500/15 border-rose-500/35 text-rose-500'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{testResult.text}</span>
            </div>
          )}
        </div>
      )}

      {/* Save Action Footer */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(cfg)}
          className="px-5 py-2.5 rounded-xl bg-[var(--luma-accent)] hover:opacity-90 disabled:opacity-50 text-white font-bold inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Сохранение…' : 'Сохранить все параметры Luma AI 2.0'}
        </button>
      </div>
    </div>
  );
};
