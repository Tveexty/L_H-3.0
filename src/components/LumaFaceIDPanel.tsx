import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { captureBiometricSequence, type FaceFrameAnalysis } from '../utils/faceBiometrics';

interface FaceIDStatus {
  enrolled: boolean;
  enrolled_at?: string;
  samples_count: number;
  algorithm_version?: number;
  strictness: 'standard' | 'high' | 'strict';
  auto_unlock_desktop: boolean;
  unlock_private_desktop: boolean;
  low_light_screen_boost: boolean;
  require_blink_and_motion: boolean;
  encryption_backend: string;
}

export interface LumaFaceIDPanelProps {
  isDark: boolean;
  onVerified?: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaFaceIDPanel: React.FC<LumaFaceIDPanelProps> = ({ isDark, onPushToast, onVerified }) => {
  const [status, setStatus] = useState<FaceIDStatus | null>(null);
  const [wizardMode, setWizardMode] = useState<'idle' | 'enroll' | 'verify'>('idle');
  const [progress, setProgress] = useState(0);
  const [stagePrompt, setStagePrompt] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [liveAnalysis, setLiveAnalysis] = useState<FaceFrameAnalysis | null>(null);
  const [lastVerifyResult, setLastVerifyResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const workCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const active = useRef<AbortController | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const loadStatus = async () => {
    try {
      const r = await fetch('/api/kernel/faceid/status');
      if (r.ok) {
        const d = await r.json();
        if (d?.faceid) setStatus(d.faceid);
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void loadStatus();
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((items) => setCameras(items.filter((d) => d.kind === 'videoinput')))
      .catch(() => {});
    return () => {
      active.current?.abort();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLiveAnalysis(null);
  };

  const runBiometricFlow = async (mode: 'enroll' | 'verify') => {
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setCameraError('');
    setLastVerifyResult(null);
    setLiveAnalysis(null);
    setWizardMode(mode);
    setProgress(6);
    setStagePrompt('Включение веб-камеры и автоэкспозиции…');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Веб-камера недоступна в текущей среде — подключите физическую камеру');
        setWizardMode('idle');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          ...(device ? { deviceId: { exact: device } } : { facingMode: 'user' }),
        },
        audio: false,
      });
      if (signal.aborted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      // Give camera sensor 450ms to stabilize exposure & white balance
      await new Promise((r) => window.setTimeout(r, 450));

      signal.throwIfAborted();
      if (!videoRef.current || !workCanvasRef.current) {
        setCameraError('Не удалось получить кадр с веб-камеры');
        stopCamera();
        setWizardMode('idle');
        return;
      }

      let payload;
      if (mode === 'verify' && status?.algorithm_version === 2) {
        const old = await captureBiometricSequence(videoRef.current, workCanvasRef.current, {
          mode,
          onStep: (p, msg, live) => {
            setProgress(p);
            setStagePrompt(msg);
            if (live) setLiveAnalysis(live);
          },
        });
        if (!old.ok) throw new Error(old.reason);
        payload = { embedding: old.bestEmbedding, liveness: old.liveness };
      } else {
        const { scanFace } = await import('../utils/neuralFace');
        const frames = await scanFace(videoRef.current, signal, (p, msg) => {
          setProgress(p);
          setStagePrompt(msg);
        });
        payload = mode === 'enroll' ? { version: 3, embeddings: frames } : { samples: frames };
      }
      signal.throwIfAborted();
      const r = await fetch('/api/kernel/faceid/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });
      const d = await r.json();
      if (!r.ok || !d.ok || (mode === 'verify' && !d.verified))
        throw new Error(d.error || d.reason || 'Проверка не пройдена');
      if (d.faceid) setStatus(d.faceid);
      setProgress(100);
      setLastVerifyResult({ ok: true, msg: mode === 'enroll' ? 'Шаблон v3 сохранён на ПК' : 'Лицо подтверждено' });
      if (mode === 'verify') onVerified?.();
    } catch (e) {
      if (!signal.aborted) setCameraError(e instanceof Error ? e.message : 'Не удалось проверить лицо');
    } finally {
      stopCamera();
      setWizardMode('idle');
      active.current = null;
    }
  };

  const updateCfg = async (patch: Record<string, unknown>) => {
    try {
      const r = await fetch('/api/kernel/faceid/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.faceid) setStatus(d.faceid);
      }
    } catch {
      /* ignore */
    }
  };

  const deleteFace = async () => {
    if (!window.confirm('Удалить локальный шаблон лица?')) return;
    const r = await fetch('/api/kernel/faceid/delete', { method: 'POST' });
    if (r.ok) {
      const d = await r.json();
      if (d?.faceid) setStatus(d.faceid);
      setLastVerifyResult(null);
      onPushToast('Luma Face ID', 'Биометрические данные удалены с устройства', 'info');
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';
  const rowDiv = isDark ? 'divide-white/[0.07]' : 'divide-zinc-200';
  const softPill = isDark ? 'bg-white/[0.05] border-white/[0.08]' : 'bg-zinc-100 border-zinc-200';

  return (
    <div className="space-y-4 text-xs pb-6">
      <canvas ref={workCanvasRef} className="hidden" />

      {cameras.length > 1 && (
        <select
          aria-label="Камера"
          className="rounded-xl bg-zinc-800 text-white p-2"
          disabled={wizardMode !== 'idle'}
          value={device}
          onChange={(e) => setDevice(e.target.value)}
        >
          <option value="">Камера по умолчанию</option>
          {cameras.map((c, i) => (
            <option key={i} value={c.deviceId}>
              {c.label || 'Камера ' + (i + 1)}
            </option>
          ))}
        </select>
      )}
      <div className={`rounded-[24px] border p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`w-16 h-16 rounded-full border-2 flex items-center justify-center relative ${
                status?.enrolled
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                  : 'border-sky-500/60 bg-sky-500/15 text-sky-500'
              }`}
            >
              <ScanFace className="w-8 h-8" />
            </div>
            <div>
              <div className="text-base font-extrabold flex items-center gap-2">
                <span>Luma Face ID · Neural</span>
                {status?.enrolled && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
              </div>
              <div className="text-xs opacity-75 mt-0.5">
                {status?.enrolled
                  ? `Настроено (${status.enrolled_at}) · v${status.algorithm_version}`
                  : 'Локальная нейросеть · Поверните голову по подсказке'}
              </div>
              <div className="text-[10.5px] text-emerald-500 font-semibold mt-1 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> {status?.encryption_backend || 'Windows DPAPI (локально на ПК)'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!onVerified && (
              <button
                type="button"
                disabled={wizardMode !== 'idle'}
                onClick={() => void runBiometricFlow('enroll')}
                className="px-4 py-2 rounded-xl bg-[var(--luma-accent)] hover:opacity-90 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {status?.enrolled ? 'Пересканировать лицо' : 'Настроить Face ID'}
              </button>
            )}
            {status?.enrolled && (
              <>
                <button
                  type="button"
                  disabled={wizardMode !== 'idle'}
                  onClick={() => void runBiometricFlow('verify')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  Проверить
                </button>
                {!onVerified && (
                  <button
                    disabled={wizardMode !== 'idle'}
                    type="button"
                    onClick={() => void deleteFace()}
                    title="Удалить шаблон лица"
                    className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Circular Scanning Wizard with Real Live Occlusion Status */}
        {wizardMode !== 'idle' && (
          <div
            style={status?.low_light_screen_boost ? { boxShadow: 'inset 0 0 0 16px white' } : {}}
            className="p-5 rounded-2xl bg-zinc-950/90 text-white border border-sky-400/40 flex flex-col items-center gap-3"
          >
            <div
              className={`relative w-44 h-44 rounded-full p-1.5 transition-colors ${
                liveAnalysis && !liveAnalysis.eyesVisible
                  ? 'bg-gradient-to-tr from-rose-500 via-amber-500 to-rose-500'
                  : 'bg-gradient-to-tr from-sky-500 via-cyan-400 to-emerald-400'
              }`}
            >
              <div className="w-full h-full rounded-full overflow-hidden bg-zinc-950 relative flex items-center justify-center">
                <video ref={videoRef} muted playsInline className="w-full h-full object-cover scale-x-[-1]" />
                <div
                  className="absolute inset-0 border-2 border-dashed border-sky-300/60 rounded-full animate-spin"
                  style={{ animationDuration: '9s' }}
                />
              </div>
            </div>
            <div className="w-full max-w-xs h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                style={{ width: `${progress}%` }}
                className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
              />
            </div>
            <div className="text-xs font-semibold text-sky-300 text-center" aria-live="polite">
              {stagePrompt}
            </div>
            <button
              type="button"
              className="rounded-xl bg-white/15 px-4 py-2 text-sm"
              onClick={() => {
                active.current?.abort();
                stopCamera();
              }}
            >
              Остановить камеру
            </button>
            {liveAnalysis && (
              <div className="flex flex-wrap justify-center gap-2 text-[10.5px] font-mono">
                <span
                  className={`px-2 py-0.5 rounded-full ${liveAnalysis.faceDetected ? 'bg-emerald-500/25 text-emerald-300' : 'bg-rose-500/25 text-rose-300'}`}
                >
                  Лицо: {liveAnalysis.faceDetected ? 'OK' : 'НЕТ'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full ${liveAnalysis.eyesVisible ? 'bg-emerald-500/25 text-emerald-300' : 'bg-rose-500/25 text-rose-300'}`}
                >
                  Глаза: {liveAnalysis.eyesVisible ? 'Видны' : 'Закрыты'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full ${liveAnalysis.occlusionScore <= 0.28 ? 'bg-sky-500/25 text-sky-300' : 'bg-rose-500/25 text-rose-300'}`}
                >
                  Перекрытие: {Math.round(liveAnalysis.occlusionScore * 100)}%
                </span>
              </div>
            )}
          </div>
        )}

        {cameraError && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-500 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {lastVerifyResult && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border font-semibold flex items-center gap-2 ${
              lastVerifyResult.ok
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-500'
            }`}
          >
            {lastVerifyResult.ok ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>{lastVerifyResult.msg}</span>
          </div>
        )}

        <p className="opacity-75">
          Кадры остаются на устройстве. Поворот головы помогает отличить статичный кадр, но обычная камера не заменяет
          Windows Hello. Пароль сейфа по-прежнему нужен, если он настроен.
        </p>
      </div>
      {!onVerified && (
        <div className={`rounded-2xl border divide-y ${rowDiv} ${cardCls}`}>
          <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold">Строгость распознавания</div>
              <div className="text-[11px] opacity-65">Для старого профиля v2 доступно повторное сканирование в v3</div>
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  ['standard', 'Стандарт'],
                  ['high', 'Высокая'],
                  ['strict', 'Строгая'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => void updateCfg({ strictness: id })}
                  className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition ${
                    status?.strictness === id
                      ? 'bg-[var(--luma-accent)] text-white'
                      : isDark
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-zinc-100 hover:bg-zinc-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {(
            [
              [
                'unlock_private_desktop',
                'Разблокировка Приватного рабочего стола по лицу',
                'Дополнительная проверка при открытии сейфа Luma',
              ],
              [
                'low_light_screen_boost',
                'Подсветка лица экраном в темноте',
                'Мягкое освещение для стабильной работы камеры вечером',
              ],
            ] as const
          ).map(([field, title, desc]) => {
            const val = Boolean(status?.[field]);
            return (
              <div key={field} className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-[var(--luma-accent)]" />
                    <span>{title}</span>
                  </div>
                  <div className="text-[11px] opacity-65 mt-0.5">{desc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void updateCfg({ [field]: !val })}
                  className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
                    val ? 'bg-[var(--luma-accent)]' : isDark ? 'bg-zinc-600' : 'bg-zinc-300'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${val ? 'translate-x-5' : ''}`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
