import { readNeuralStream } from '../utils/neural';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BatteryCharging,
  CheckCircle2,
  FileText,
  LayoutGrid,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Paperclip,
  Pin,
  PinOff,
  Scan,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface AI20ActionResult {
  kind: string;
  label: string;
  success: boolean;
  detail: string;
}

export interface AI20UICommand {
  type: string;
  target?: string;
  value?: unknown;
}

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachment?: string;
  time: string;
  actions?: AI20ActionResult[];
}

export interface LumaAI20DrawerProps {
  open: boolean;
  onClose: () => void;
  onModels: () => void;
  onWidget: (description: string) => void;
  isDark: boolean;
  onExecuteUICommand: (cmd: AI20UICommand) => void;
  onTriggerScreenCapture: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

const QUICK_SCENARIOS = [
  { label: 'Что такое закон Ома и формула?', prompt: 'Что такое закон Ома?' },
  { label: 'Какой видеокодек выбрать для 1080p 60 FPS?', prompt: 'Сравни видеокодеки H.264, HEVC, AV1 для стрима' },
  { label: 'Открыть Luma Broadcast Studio (запись)', prompt: 'Открой Broadcast Studio' },
  { label: 'Открыть Магазин приложений Luma', prompt: 'Открой Магазин приложений' },
  { label: 'Очистить ОЗУ и проверить систему', prompt: 'Очисти ОЗУ и покажи статус системы' },
];

export const LumaAI20Drawer: React.FC<LumaAI20DrawerProps> = ({
  open,
  onClose,
  onModels,
  onWidget,
  isDark,
  onExecuteUICommand,
  onTriggerScreenCapture,
  onPushToast,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [mode, setMode] = useState<'auto' | 'system' | 'vision' | 'code'>('auto');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [input, setInput] = useState('');
  const [incognito, setIncognito] = useState(false);
  const [engine, setEngine] = useState({ provider: '', model: '', private: false });
  const [partial, setPartial] = useState('');
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentImage, setAttachmentImage] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [knowledgeParams, setKnowledgeParams] = useState<number>(0);
  const voice=useRef({voice_enabled:true,voice_lang:'ru-RU',voice_auto_send:false,tts_enabled:false,tts_volume:1,tts_rate:1,tts_pitch:1});
  const draft=useRef(input);
  draft.current=input;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recogRef = useRef<any>(null);

  useEffect(() => {
    if (!open) {
      if (incognito) setMessages([]);
      return;
    }
    fetch('/api/kernel/ai2/knowledge')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.knowledge_params === 'number' && d.knowledge_params >= 0) {
          setKnowledgeParams(d.knowledge_params);
        }
      })
      .catch(() => {});
    const load = new AbortController();
    fetch('/api/kernel/ai2/config', { signal: load.signal })
      .then((r) => r.json())
      .then(({ config: c }) => {
        if(load.signal.aborted||!c)return;
        voice.current={...voice.current,...c};
        setEngine({ provider: c.provider, model: c.custom_model, private: c.incognito_mode });
        if (c.incognito_mode) setIncognito(true);
        if (incognito || c.incognito_mode) return null;
        return fetch('/api/kernel/ai2/history', { signal: load.signal });
      })
      .then((r) => (r?.ok ? r.json() : null))
      .then((d) => {
        if (!load.signal.aborted && !request.current && Array.isArray(d?.messages)) {
          setMessages(
            d.messages.map((m: any) => ({
              id: m.id || `m_${Math.random()}`,
              role: m.role === 'user' ? 'user' : 'assistant',
              content: String(m.content || ''),
              attachment: m.attachment,
              time: m.time || '',
              actions: Array.isArray(m.actions) ? m.actions : undefined,
            })),
          );
        }
      })
      .catch(() => {});
    return () => {
      if(recogRef.current){recogRef.current.onresult=null;recogRef.current.abort?.()}
      if(voice.current.tts_enabled)window.speechSynthesis?.cancel();
      load.abort();
      request.current?.abort();
    };
  }, [open, incognito]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy, partial]);

  const sendMessage = async (customText?: string) => {
    if (request.current) return;
    const text = (customText ?? input).trim();
    if (!text && !attachmentImage && !attachmentName) return;
    const now = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text || `Анализ вложения: ${attachmentName || 'Снимок экрана'}`,
      attachment: attachmentName || undefined,
      time: now,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    const imgToSend = attachmentImage;
    const attToSend = attachmentName;
    setAttachmentImage('');
    setAttachmentName('');
    setBusy(true);

    const controller = new AbortController();
    request.current = controller;
    try {
      const selectedMode = customText && /^(Открой|Очисти)/.test(customText) ? 'system' : mode;
      const stream = engine.provider === 'ollama' && selectedMode !== 'system';
      const history = messages.slice(-40).map(({ role, content }) => ({ role, content }));
      const r = await fetch('/api/kernel/ai2/' + (stream ? 'stream' : 'chat'), {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMsg.content,
          mode: selectedMode,
          incognito,
          history,
          image_data: imgToSend,
          attachment: attToSend,
        }),
      });
      if (!r.ok) throw new Error('Ошибка запроса AI · HTTP ' + r.status);
      {
        const d = stream ? { reply: await readNeuralStream(r, setPartial) } : await r.json();
        const replyText = String(d.reply || 'Готово.');
        const replyMsg: ChatItem = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: d.thinking ? `> _${d.thinking}_\n\n${replyText}` : replyText,
          time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
          actions: Array.isArray(d.actions_executed) ? d.actions_executed : undefined,
        };
        setMessages((prev) => [...prev, replyMsg]);
        const cfg=voice.current;
        if(cfg.tts_enabled&&window.speechSynthesis&&replyText){
          const utterance=new SpeechSynthesisUtterance(replyText);
          utterance.lang=cfg.voice_lang;utterance.rate=cfg.tts_rate;
          utterance.pitch=cfg.tts_pitch;utterance.volume=cfg.tts_volume;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utterance);
        }
        if (Array.isArray(d.ui_commands)) {
          for (const cmd of d.ui_commands) {
            onExecuteUICommand(cmd as AI20UICommand);
          }
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: controller.signal.aborted ? 'Генерация остановлена' : String(err),
          time: now,
        },
      ]);
    } finally {
      request.current = null;
      setPartial('');
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onPushToast('Голосовой ввод', 'Распознавание речи не поддерживается текущей средой WebView', 'info');
      return;
    }
    if (listening && recogRef.current) {
      recogRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      if(!voice.current.voice_enabled){onPushToast('Диктовка','Включите голосовой ввод в настройках Luma AI','info');return}
      rec.lang=voice.current.voice_lang||'ru-RU';
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if(!transcript)return;
        const text=[draft.current,transcript].filter(Boolean).join(' ');
        if(voice.current.voice_auto_send&&!request.current)void sendMessage(text);
        else setInput(text);
      };
      rec.onend = () => setListening(false);
      rec.onerror = () => setListening(false);
      recogRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const handleAttachFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      if (file.size > 64000 || !/\.(txt|md|csv|json|py|js|ts|go|rs|java|css|html)$/i.test(file.name)) {
        onPushToast('Luma AI', 'Выберите изображение или текстовый файл до 64 КБ', 'warning');
        return;
      }
      void file.text().then((text) => setInput((prev) => prev + '\n' + file.name + '\n' + text));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onPushToast('Luma AI', 'Изображение больше 8 МБ', 'warning');
      return;
    }
    setAttachmentName(file.name);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setAttachmentImage(String(reader.result || ''));
      reader.readAsDataURL(file);
    }
  };

  const handleClearHistory = async () => {
    setMessages([]);
    if (incognito) return;
    try {
      await fetch('/api/kernel/ai2/history', { method: 'DELETE' });
    } catch {
      /* ignore */
    }
  };

  if (!open) return null;

  return (
    <div
      style={{ backdropFilter: 'blur(34px) saturate(180%)' }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        const tgt = e.target as HTMLElement | null;
        if (tgt?.tagName === 'INPUT' || tgt?.tagName === 'TEXTAREA') return;
        e.preventDefault();
        e.stopPropagation();
        if (modeMenuOpen) setModeMenuOpen(false);
        else onClose();
      }}
      className={`fixed right-3 top-11 bottom-16 ${
        expanded ? 'left-3' : 'w-[395px] max-w-[calc(100vw-24px)]'
      } ${pinned ? 'z-[560]' : 'z-[480]'} rounded-[28px] border shadow-[0_24px_80px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden transition-all duration-300 ${
        isDark ? 'bg-[#0e1015]/94 border-white/[0.12] text-zinc-100' : 'bg-white/96 border-zinc-900/12 text-zinc-900'
      }`}
    >
      {/* Top Header */}
      <div
        className={`px-4 py-3.5 flex items-center justify-between border-b ${
          isDark ? 'border-white/[0.06]' : 'border-zinc-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Свернуть в боковую панель' : 'Развернуть на весь экран'}
            className={`p-1.5 rounded-xl transition cursor-pointer ${
              isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
            }`}
          >
            {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <span className="font-bold text-[15px] tracking-tight flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-sky-400 via-indigo-500 to-fuchsia-400 inline-flex items-center justify-center shadow-sm">
              <Sparkles className="w-3 h-3 text-white" />
            </span>
            Luma AI
          </span>
          <button title="Создать виджет по описанию (Alt + J)" type="button" onClick={() => onWidget(input)}
            className="text-[11px] px-2 py-1 rounded-lg bg-violet-500/15 text-violet-400 font-semibold">
            Виджет
          </button>
          <button
            type="button"
            disabled={busy || engine.private}
            onClick={() => {
              setMessages([]);
              setIncognito((v) => !v);
            }}
            title="Режим инкогнито (не сохранять диалог в историю)"
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${
              incognito
                ? 'bg-violet-500 text-white'
                : isDark
                  ? 'bg-white/[0.07] text-zinc-400 hover:text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
            }`}
          >
            {incognito ? 'Инкогнито' : mode.toUpperCase()}
          </button>
          <span
            title="Настроить модель"
            onClick={onModels}
            className="hidden sm:inline-flex cursor-pointer max-w-36 truncate items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
          >
            {engine.provider === 'luma_builtin' ? 'Справочник · '+knowledgeParams + ' ключей' : engine.model}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {!busy && messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearHistory()}
              title="Очистить диалог"
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                isDark ? 'hover:bg-white/10 text-zinc-400' : 'hover:bg-black/5 text-zinc-600'
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setPinned((v) => !v)}
            title={pinned ? 'Открепить панель' : 'Закрепить поверх всех окон'}
            className={`p-1.5 rounded-xl transition cursor-pointer ${
              pinned
                ? 'bg-sky-500/20 text-sky-400'
                : isDark
                  ? 'hover:bg-white/10 text-zinc-300'
                  : 'hover:bg-black/5 text-zinc-700'
            }`}
          >
            {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setModeMenuOpen((v) => !v)}
              title="Режим работы Luma AI 2.0"
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            {modeMenuOpen && (
              <div
                className={`absolute right-0 top-9 w-48 p-1.5 rounded-2xl border shadow-2xl z-30 ${
                  isDark ? 'bg-[#171a22] border-white/15' : 'bg-white border-zinc-200'
                }`}
              >
                {(
                  [
                    ['auto', 'Умный режим (Авто)'],
                    ['system', 'Команды Luma OS'],
                    ['vision', 'Анализ экрана (Vision)'],
                    ['code', 'Помощник по коду'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setMode(id);
                      setModeMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      mode === id
                        ? 'bg-sky-500 text-white'
                        : isDark
                          ? 'hover:bg-white/10 text-zinc-200'
                          : 'hover:bg-zinc-100 text-zinc-800'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Закрыть"
            className={`p-1.5 rounded-xl transition cursor-pointer ${
              isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Chat / Welcome Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
        {messages.length === 0 ? (
          <div className="pt-4 space-y-6">
            <h2 className="text-[26px] font-bold leading-snug tracking-tight">
              Спросите что-нибудь
              <br />у Luma AI
            </h2>

            <button
              type="button"
              className="rounded-2xl w-full p-4 bg-sky-500/10 text-left text-sm hover:bg-sky-500/20"
              onClick={onModels}
            >
              {engine.provider === 'luma_builtin'
                ? 'Сейчас работает справочник. Подключить нейросеть →'
                : 'Модель · ' + engine.model + ' →'}
            </button>
            <div
              className={`rounded-[22px] p-4 border space-y-2 ${
                isDark ? 'bg-white/[0.045] border-white/[0.08]' : 'bg-black/[0.035] border-black/[0.06]'
              }`}
            >
              <div className="text-xs font-bold flex items-center gap-2 pb-1 opacity-90">
                <BatteryCharging className="w-4 h-4 text-emerald-400" />
                Быстрые действия и сценарии Luma OS
              </div>
              <button onClick={() => onWidget(input)} className="w-full text-left px-3 py-2.5 rounded-xl bg-violet-500/10 text-sm font-semibold">
                Создать виджет по описанию · Alt + J
              </button>
              {QUICK_SCENARIOS.map((sc) => (
                <button
                  key={sc.label}
                  type="button"
                  onClick={() => void sendMessage(sc.prompt)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-[13px] transition cursor-pointer ${
                    isDark ? 'text-zinc-200 hover:bg-white/[0.08]' : 'text-zinc-800 hover:bg-black/[0.06]'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-sky-500 text-white rounded-br-md'
                    : isDark
                      ? 'bg-white/[0.06] border border-white/[0.08] text-zinc-100 rounded-bl-md'
                      : 'bg-black/[0.05] border border-black/[0.06] text-zinc-900 rounded-bl-md'
                }`}
              >
                {m.attachment && (
                  <div className="mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/20 text-[11px]">
                    <FileText className="w-3 h-3" />
                    {m.attachment}
                  </div>
                )}
                <div>{m.content}</div>
                {m.actions && m.actions.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                    {m.actions.map((act, idx) => (
                      <span
                        key={`${act.kind}_${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-[10.5px] font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {act.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {m.time && <span className="text-[10px] opacity-45 mt-1 px-1">{m.time}</span>}
            </div>
          ))
        )}
        {busy && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.06] text-xs opacity-80">
            <Sparkles className="w-3.5 h-3.5 text-sky-400 animate-spin" />
            <span className="whitespace-pre-wrap break-words">{partial || 'Генерация…'}</span>
            <button className="shrink-0 self-start text-rose-400" onClick={() => request.current?.abort()}>
              Стоп
            </button>
          </div>
        )}
      </div>

      {/* Bottom Input Container strictly matching reference */}
      <div className="p-3.5 pt-1">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleAttachFile(f);
            e.currentTarget.value = '';
          }}
        />

        {(attachmentName || attachmentImage) && (
          <div className="mb-2 px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-between text-xs">
            <span className="truncate">{attachmentName || 'Снимок экрана'}</span>
            <button
              type="button"
              onClick={() => {
                setAttachmentName('');
                setAttachmentImage('');
              }}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          className={`rounded-[22px] border p-3 flex flex-col gap-2.5 ${
            isDark
              ? 'bg-white/[0.055] border-white/[0.10] focus-within:border-sky-400/45'
              : 'bg-black/[0.04] border-black/[0.08] focus-within:border-sky-500/50'
          }`}
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder="Введите вопрос и нажмите Enter, чтобы отправить"
            className="w-full resize-none bg-transparent text-[13px] outline-none placeholder:opacity-50 leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2">
            {/* Left inside input: Screen capture & mode switcher */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTriggerScreenCapture}
                title="Захват и анализ области экрана"
                className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-white/[0.08] hover:bg-white/15 text-zinc-200'
                    : 'bg-black/[0.06] hover:bg-black/10 text-zinc-800'
                }`}
              >
                <Scan className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setMode((m) =>
                    m === 'auto' ? 'system' : m === 'system' ? 'vision' : m === 'vision' ? 'code' : 'auto',
                  )
                }
                title="Переключить режим / модель Luma AI 2.0"
                className={`px-2.5 h-8 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                  isDark
                    ? 'bg-white/[0.06] hover:bg-white/12 text-zinc-300'
                    : 'bg-black/[0.05] hover:bg-black/10 text-zinc-700'
                }`}
              >
                <Shield className="w-3 h-3 text-sky-400" />
                <span>
                  {mode === 'auto' ? 'Авто' : mode === 'system' ? 'ОС' : mode === 'vision' ? 'Vision' : 'Код'}
                </span>
              </button>
            </div>

            {/* Right inside input: Voice Mic, Paperclip, Send */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleVoice}
                title={listening ? 'Остановить голосовой ввод' : 'Голосовой ввод'}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                  listening
                    ? 'bg-rose-500 text-white animate-pulse'
                    : isDark
                      ? 'hover:bg-white/10 text-zinc-300'
                      : 'hover:bg-black/10 text-zinc-700'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Прикрепить файл или скриншот"
                className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                  isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/10 text-zinc-700'
                }`}
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={busy || (!input.trim() && !attachmentImage && !attachmentName)}
                title="Отправить"
                className="w-8 h-8 rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shadow-sm"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
