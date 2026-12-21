import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react';

interface VoiceAction {
  type: string;
  value?: unknown;
  label?: string;
}

interface VoiceMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  intent?: string;
  actionLabel?: string;
}

export interface LumaVoiceAssistantProps {
  open: boolean;
  isDark: boolean;
  onClose: () => void;
  onOpenWindow: (winId: string) => void;
  onOpenUrl: (url: string) => void;
  onOpenCircleX: () => void;
  onSetVolume: (pct: number) => void;
  onStartTimer: (seconds: number) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_COMMANDS = [
  'Открой браузер',
  'Найди в интернете погоду',
  'Громкость 50',
  'Состояние ПК',
  'CircleX Search',
  'Восстанови панель задач',
];

export const LumaVoiceAssistant: React.FC<LumaVoiceAssistantProps> = ({
  open,
  isDark,
  onClose,
  onOpenWindow,
  onOpenUrl,
  onOpenCircleX,
  onSetVolume,
  onStartTimer,
  onPushToast,
}) => {
  const [listening, setListening] = useState(false);
  const [wakeWord, setWakeWord] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [inputText, setInputText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<VoiceMessage[]>([
    {
      id: 'init',
      role: 'assistant',
      text: 'Привет! Я Luma Voice. Нажмите на микрофон или Alt+V и скажите команду: «открой браузер», «громкость 50», «таймер 5 минут» или задайте любой вопрос.',
    },
  ]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    fetch('/api/kernel/voice/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) {
          setWakeWord(Boolean(d.config.wake_word_enabled));
          setTtsEnabled(d.config.tts_enabled !== false);
        }
      })
      .catch(() => {});
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  const startAudioMeter = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
    } catch {
      /* no microphone permission or headless device */
    }
  }, []);

  const speakReply = useCallback(
    (text: string) => {
      if (!ttsEnabled || !text.trim()) return;
      try {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text.slice(0, 320));
          utter.lang = 'ru-RU';
          utter.rate = 1.04;
          const voices = window.speechSynthesis.getVoices();
          const ru = voices.find((v) => v.lang.toLowerCase().startsWith('ru'));
          if (ru) utter.voice = ru;
          window.speechSynthesis.speak(utter);
          return;
        }
      } catch {
        /* fallback to backend SAPI5 */
      }
      void fetch('/api/kernel/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 320) }),
      }).catch(() => {});
    },
    [ttsEnabled]
  );

  const runVoiceCommand = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setBusy(true);
      setInputText('');
      setTranscript('');
      setMessages((prev) => [...prev.slice(-12), { id: `u_${Date.now()}`, role: 'user', text: clean }]);
      try {
        const r = await fetch('/api/kernel/voice/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean }),
        });
        const d = await r.json();
        const reply = String(d?.reply || 'Готово.');
        const action = (d?.action || {}) as VoiceAction;
        setMessages((prev) => [
          ...prev.slice(-12),
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: reply,
            intent: d?.intent,
            actionLabel: action.label,
          },
        ]);
        speakReply(reply);

        if (action.type === 'open_window' && typeof action.value === 'string') {
          onOpenWindow(action.value);
        } else if (action.type === 'open_url' && typeof action.value === 'string') {
          onOpenUrl(action.value);
        } else if (action.type === 'open_circlex') {
          onOpenCircleX();
        } else if (action.type === 'set_volume' && typeof action.value === 'number') {
          onSetVolume(action.value);
        } else if (action.type === 'start_timer' && typeof action.value === 'number') {
          onStartTimer(action.value);
        } else if (action.type === 'restore_taskbar') {
          onPushToast('Luma Voice', 'Панель задач Windows восстановлена', 'success');
        }
      } catch {
        setMessages((prev) => [
          ...prev.slice(-12),
          { id: `e_${Date.now()}`, role: 'assistant', text: 'Не удалось связаться с ядром Luma Voice.' },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [onOpenWindow, onOpenUrl, onOpenCircleX, onSetVolume, onStartTimer, onPushToast, speakReply]
  );

  const stopListening = useCallback(() => {
    setListening(false);
    try {
      recognitionRef.current?.stop();
    } catch {
      /* ignore */
    }
    recognitionRef.current = null;
    stopAudioMeter();
  }, [stopAudioMeter]);

  const startListening = useCallback(() => {
    const winAny = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = winAny.SpeechRecognition || winAny.webkitSpeechRecognition;
    if (!SR) {
      onPushToast('Luma Voice', 'Распознавание речи недоступно — введите команду текстом.', 'info');
      return;
    }
    try {
      const rec = new SR();
      rec.lang = 'ru-RU';
      rec.continuous = false;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        const lastIdx = ev.results.length - 1;
        if (lastIdx < 0) return;
        const phrase = ev.results[lastIdx]?.[0]?.transcript || '';
        setTranscript(phrase);
        const resObj = ev.results[lastIdx] as unknown as { isFinal?: boolean };
        if (resObj?.isFinal && phrase.trim()) {
          void runVoiceCommand(phrase);
        }
      };
      rec.onerror = () => {
        stopListening();
      };
      rec.onend = () => {
        setListening(false);
        stopAudioMeter();
      };
      recognitionRef.current = rec;
      setListening(true);
      void startAudioMeter();
      rec.start();
    } catch {
      stopListening();
    }
  }, [onPushToast, runVoiceCommand, startAudioMeter, stopListening]);

  // Animated 60 FPS voice orb/waveform
  useEffect(() => {
    if (!open) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      stopAudioMeter();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const bins = new Uint8Array(32);
    let t = 0;

    const render = () => {
      t += listening ? 0.14 : 0.04;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let energy = listening ? 0.35 : 0.08;
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < bins.length; i++) sum += bins[i];
        energy = Math.max(0.15, sum / (bins.length * 160));
      }

      const bars = 28;
      const gap = w / bars;
      for (let i = 0; i < bars; i++) {
        const bell = Math.sin((i / (bars - 1)) * Math.PI);
        const wave = Math.abs(Math.sin(t + i * 0.42)) * 0.7 + 0.3;
        const binBoost = analyserRef.current ? (bins[i % bins.length] || 0) / 255 : 0;
        const bh = Math.max(4, Math.min(h - 6, (energy * 0.65 + binBoost * 0.65) * wave * bell * h * 1.15));
        const x = i * gap + gap * 0.25;
        const y = (h - bh) / 2;
        const grad = ctx.createLinearGradient(0, y, 0, y + bh);
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(0.5, '#818cf8');
        grad.addColorStop(1, '#e879f9');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, Math.max(3, gap * 0.5), bh, 4);
        ctx.fill();
      }

      animRef.current = requestAnimationFrame(render);
    };
    animRef.current = requestAnimationFrame(render);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [open, listening, stopAudioMeter]);

  useEffect(() => {
    if (!open && listening) stopListening();
  }, [open, listening, stopListening]);

  const toggleConfig = async (patch: Partial<{ wake_word_enabled: boolean; tts_enabled: boolean }>) => {
    const nextWake = patch.wake_word_enabled ?? wakeWord;
    const nextTts = patch.tts_enabled ?? ttsEnabled;
    setWakeWord(nextWake);
    setTtsEnabled(nextTts);
    await fetch('/api/kernel/voice/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        wake_word_enabled: nextWake,
        wake_phrase: 'привет лума',
        language: 'ru-RU',
        tts_enabled: nextTts,
        tts_rate: 1.0,
        hotkey: 'Alt+V',
      }),
    }).catch(() => {});
  };

  if (!open) return null;

  return (
    <div
      className={`fixed bottom-16 right-4 z-[9995] w-[360px] max-w-[calc(100vw-2rem)] rounded-3xl border shadow-2xl overflow-hidden flex flex-col ${
        isDark
          ? 'bg-[#0b1120]/95 border-cyan-400/30 text-zinc-100'
          : 'bg-white/95 border-slate-300 text-slate-900'
      }`}
      style={{ backdropFilter: 'blur(24px) saturate(180%)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 via-indigo-500 to-fuchsia-500 flex items-center justify-center shadow-lg">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
          <div>
            <div className="text-xs font-black tracking-tight">Luma Voice</div>
            <div className="text-[10px] opacity-65">Alt+V · «Привет, Лума»</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void toggleConfig({ tts_enabled: !ttsEnabled })}
            className={`p-1.5 rounded-lg cursor-pointer ${ttsEnabled ? 'text-cyan-400 bg-cyan-500/15' : 'opacity-50'}`}
            title={ttsEnabled ? 'Озвучка ответов включена' : 'Озвучка выключена'}
          >
            {ttsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            title="Скрыть"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live 60 FPS Waveform */}
      <div className="px-4 pt-3 pb-2 flex items-center gap-3">
        <button
          type="button"
          onClick={() => (listening ? stopListening() : startListening())}
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition cursor-pointer shadow-lg ${
            listening
              ? 'bg-gradient-to-br from-rose-500 to-fuchsia-600 scale-105'
              : 'bg-gradient-to-br from-cyan-500 to-indigo-600 hover:scale-105'
          }`}
          title={listening ? 'Остановить запись' : 'Говорить'}
        >
          {listening ? <MicOff className="w-5 h-5 text-white" /> : <Mic className="w-5 h-5 text-white" />}
        </button>
        <div className="flex-1 min-w-0">
          <canvas ref={canvasRef} width={250} height={42} className="w-full h-[42px]" />
          {transcript && <div className="text-[11px] text-cyan-300 truncate">{transcript}</div>}
        </div>
      </div>

      {/* Wake Word Toggle */}
      <div className="px-4 pb-2 flex items-center justify-between text-[11px]">
        <label className="inline-flex items-center gap-1.5 cursor-pointer opacity-80">
          <input
            type="checkbox"
            checked={wakeWord}
            onChange={(e) => void toggleConfig({ wake_word_enabled: e.target.checked })}
          />
          <span>Фоновая фраза «Привет, Лума»</span>
        </label>
        <span className="text-[10px] font-mono opacity-60">{listening ? 'СЛУШАЮ...' : busy ? 'ДУМАЮ...' : 'ГОТОВ'}</span>
      </div>

      {/* Conversation History */}
      <div className="px-3 pb-2 max-h-52 overflow-y-auto space-y-2">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`px-3 py-2 rounded-2xl text-xs leading-relaxed ${
              m.role === 'user'
                ? 'ml-8 bg-blue-600 text-white'
                : isDark
                ? 'mr-4 bg-white/[0.07] text-zinc-100'
                : 'mr-4 bg-slate-100 text-slate-900'
            }`}
          >
            <div>{m.text}</div>
            {m.actionLabel && (
              <div className="mt-1 inline-flex px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                Выполнено: {m.actionLabel}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Quick Chips */}
      <div className="px-3 pb-2 flex flex-wrap gap-1.5">
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => void runVoiceCommand(cmd)}
            className={`px-2 py-1 rounded-full text-[10px] font-semibold border cursor-pointer ${
              isDark ? 'border-white/10 bg-white/[0.04] hover:bg-white/10' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Text Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runVoiceCommand(inputText);
        }}
        className="p-2.5 border-t border-white/10 flex items-center gap-2"
      >
        <input
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Команда или вопрос..."
          className={`flex-1 px-3 py-2 rounded-xl border text-xs bg-transparent outline-none ${
            isDark ? 'border-white/15 focus:border-cyan-400' : 'border-slate-300 focus:border-blue-500'
          }`}
        />
        <button
          type="submit"
          disabled={!inputText.trim() || busy}
          className="p-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black disabled:opacity-40 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
