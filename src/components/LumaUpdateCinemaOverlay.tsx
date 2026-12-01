import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, ShieldCheck, Sparkles, X } from 'lucide-react';

export interface UpdateProgressInfo {
  running: boolean;
  stage: string;
  percent: number;
  downloaded_bytes: number;
  total_bytes: number;
  speed_mbps: number;
  target_version: string;
  file_path?: string;
  sha256?: string;
  message: string;
  error?: string;
}

interface LumaUpdateCinemaOverlayProps {
  open: boolean;
  progress: UpdateProgressInfo | null;
  previewMode?: boolean;
  onClose?: () => void;
}

const STAGES = [
  { id: 'connecting', label: 'Канал TLS', minPct: 0 },
  { id: 'downloading', label: 'Загрузка', minPct: 12 },
  { id: 'verifying', label: 'SHA-256', minPct: 80 },
  { id: 'migrating', label: 'Профиль', minPct: 90 },
  { id: 'restarting', label: 'Запуск 2.0', minPct: 96 },
];

interface WaveRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  width: number;
  speed: number;
  hue: number;
}

interface SplashDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

/**
 * Luma OS 2.0 — Transparent 3D Liquid Glass Update Loading Screen.
 * Features real 60 FPS refractive falling 3D water/glass droplet physics that impacts
 * the center of the screen and sends luminous 3D concentric liquid glass waves across
 * the entire frosted transparent viewport.
 */
export const LumaUpdateCinemaOverlay: React.FC<LumaUpdateCinemaOverlayProps> = React.memo(
  ({ open, progress, previewMode = false, onClose }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const startTimeRef = useRef<number>(Date.now());
    const [impactPulse, setImpactPulse] = useState(0);

    useEffect(() => {
      if (open) startTimeRef.current = Date.now();
    }, [open]);

    // 60 FPS 3D Liquid Glass Falling Droplet + Full-Screen Refractive Wave Physics
    useEffect(() => {
      if (!open) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let raf = 0;
      let width = window.innerWidth;
      let height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      const resize = () => {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      window.addEventListener('resize', resize);

      const waves: WaveRing[] = [];
      const splashes: SplashDrop[] = [];
      let dropY = -60;
      let dropVy = 0;
      let dropState: 'falling' | 'cooldown' = 'falling';
      let cooldownFrames = 0;
      let tick = 0;

      const spawnImpact = (cx: number, cy: number) => {
        const diag = Math.hypot(width, height) * 0.72;
        setImpactPulse((p) => p + 1);
        for (let i = 0; i < 4; i++) {
          waves.push({
            x: cx,
            y: cy,
            r: 14 + i * 16,
            maxR: diag,
            alpha: 0.78 - i * 0.14,
            width: 5.5 - i * 1.0,
            speed: 5.4 - i * 0.55,
            hue: 196 + i * 14,
          });
        }
        for (let i = 0; i < 16; i++) {
          const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.28;
          const spd = 2.4 + Math.random() * 4.4;
          splashes.push({
            x: cx + Math.cos(ang) * 14,
            y: cy + Math.sin(ang) * 10,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 1.6,
            r: 2.2 + Math.random() * 4.5,
            alpha: 0.85,
          });
        }
      };

      const render = () => {
        tick++;
        ctx.clearRect(0, 0, width, height);

        const cx = width * 0.5;
        const cy = height * 0.5;

        // Subtle volumetric 3D liquid glass caustic glow at screen center
        const ambient = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(width, height) * 0.55);
        ambient.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
        ambient.addColorStop(0.45, 'rgba(99, 102, 241, 0.08)');
        ambient.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = ambient;
        ctx.fillRect(0, 0, width, height);

        // Update & draw 3D expanding liquid glass ripples across the ENTIRE screen
        for (let i = waves.length - 1; i >= 0; i--) {
          const w = waves[i];
          w.r += w.speed;
          w.speed *= 0.996;
          const progress = w.r / w.maxR;
          const fade = Math.max(0, 1 - progress);
          const a = w.alpha * fade * fade;

          if (a <= 0.008 || w.r > w.maxR) {
            waves.splice(i, 1);
            continue;
          }

          // 3D perspective ellipse (slight perspective tilt for depth)
          const ry = w.r * 0.92;

          // Outer refractive chromatic glass glow
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(w.x, w.y, w.r, ry, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `hsla(${w.hue}, 95%, 72%, ${(a * 0.55).toFixed(3)})`;
          ctx.lineWidth = w.width * 2.4;
          ctx.stroke();

          // Sharp white-glass top specular wave crest
          ctx.beginPath();
          ctx.ellipse(w.x, w.y - 2, w.r, ry, 0, Math.PI * 1.05, Math.PI * 1.95);
          ctx.strokeStyle = `rgba(255, 255, 255, ${(a * 0.95).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, w.width * 0.72);
          ctx.stroke();

          // Dark inner refraction trough for 3D glass thickness
          ctx.beginPath();
          ctx.ellipse(w.x, w.y + 3, Math.max(1, w.r - 4), Math.max(1, ry - 4), 0, Math.PI * 0.08, Math.PI * 0.92);
          ctx.strokeStyle = `rgba(15, 23, 42, ${(a * 0.36).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, w.width * 0.6);
          ctx.stroke();

          // Prismatic cyan-violet rim sheen
          ctx.beginPath();
          ctx.ellipse(w.x, w.y, w.r + 3, ry + 3, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(165, 243, 252, ${(a * 0.42).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.restore();
        }

        // Update & draw refractive micro-droplet splashes
        for (let i = splashes.length - 1; i >= 0; i--) {
          const s = splashes[i];
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.09;
          s.alpha *= 0.962;
          if (s.alpha < 0.03) {
            splashes.splice(i, 1);
            continue;
          }
          const g = ctx.createRadialGradient(s.x - s.r * 0.35, s.y - s.r * 0.35, 0.5, s.x, s.y, s.r);
          g.addColorStop(0, `rgba(255,255,255,${(s.alpha * 0.95).toFixed(3)})`);
          g.addColorStop(0.55, `rgba(125,211,252,${(s.alpha * 0.55).toFixed(3)})`);
          g.addColorStop(1, `rgba(56,189,248,0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Falling 3D Liquid Glass Droplet from Top -> Center Impact
        if (dropState === 'falling') {
          dropVy += 0.52;
          dropY += dropVy;
          const stretch = Math.min(2.15, 1 + dropVy * 0.042);
          const rx = 14 / Math.sqrt(stretch);
          const ry = 18 * stretch;

          ctx.save();
          ctx.translate(cx, dropY);

          // Teardrop silhouette
          ctx.beginPath();
          ctx.moveTo(0, -ry * 1.45);
          ctx.bezierCurveTo(rx * 1.15, -ry * 0.2, rx * 1.25, ry * 0.72, 0, ry);
          ctx.bezierCurveTo(-rx * 1.25, ry * 0.72, -rx * 1.15, -ry * 0.2, 0, -ry * 1.45);
          ctx.closePath();

          // 3D refractive liquid glass gradient fill
          const dg = ctx.createRadialGradient(-rx * 0.32, -ry * 0.15, 1, 0, ry * 0.1, ry * 1.3);
          dg.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
          dg.addColorStop(0.32, 'rgba(186, 230, 253, 0.72)');
          dg.addColorStop(0.75, 'rgba(56, 189, 248, 0.42)');
          dg.addColorStop(1, 'rgba(99, 102, 241, 0.22)');
          ctx.fillStyle = dg;
          ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
          ctx.shadowBlur = 24;
          ctx.fill();

          // Glossy glass rim border
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
          ctx.stroke();

          // Specular internal catchlight
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.ellipse(-rx * 0.34, ry * 0.12, rx * 0.24, ry * 0.34, -0.25, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.fill();
          ctx.restore();

          if (dropY >= cy) {
            spawnImpact(cx, cy);
            dropState = 'cooldown';
            cooldownFrames = 85;
          }
        } else {
          cooldownFrames--;
          if (cooldownFrames <= 0) {
            dropY = -50;
            dropVy = 2.2;
            dropState = 'falling';
          }
        }

        // Periodic subtle ambient wave shimmer even between drops
        if (tick === 2) {
          spawnImpact(cx, cy);
        }

        raf = window.requestAnimationFrame(render);
      };

      raf = window.requestAnimationFrame(render);
      return () => {
        window.cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
      };
    }, [open]);

    if (!open || !progress) return null;

    const pct = Math.max(0, Math.min(100, Math.round(progress.percent || 0)));
    const isDone = progress.stage === 'done' || progress.stage === 'restarting' || pct >= 100;
    const isErr = progress.stage === 'error';
    const dlMb = progress.downloaded_bytes > 0 ? (progress.downloaded_bytes / (1024 * 1024)).toFixed(1) : '0.0';
    const totMb = progress.total_bytes > 0 ? (progress.total_bytes / (1024 * 1024)).toFixed(1) : '42.0';
    const speedMbps = Number(progress.speed_mbps || 0);
    const targetVer = progress.target_version || '2.0';

    let etaLabel = 'Расчёт…';
    if (isDone) etaLabel = 'Готово';
    else if (isErr) etaLabel = 'Остановлено';
    else if (speedMbps > 0.05 && progress.total_bytes > progress.downloaded_bytes) {
      const remMb = (progress.total_bytes - progress.downloaded_bytes) / (1024 * 1024);
      const sec = Math.max(1, Math.round(remMb / speedMbps));
      etaLabel = sec >= 60 ? `${Math.floor(sec / 60)}м ${sec % 60}с` : `~${sec} сек`;
    } else if (pct > 5) {
      const elapsedSec = Math.max(1, (Date.now() - startTimeRef.current) / 1000);
      etaLabel = `~${Math.max(1, Math.round((elapsedSec * (100 - pct)) / pct))} сек`;
    }

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if ((previewMode || isDone || isErr) && onClose) onClose();
        }}
        className="fixed inset-0 z-[9995] flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden text-white"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(14, 165, 233, 0.18) 0%, rgba(7, 13, 28, 0.42) 55%, rgba(3, 7, 18, 0.62) 100%)',
          backdropFilter: 'blur(26px) saturate(190%)',
          WebkitBackdropFilter: 'blur(26px) saturate(190%)',
        }}
      >
        {/* Full-Viewport 60 FPS 3D Liquid Glass Droplet + Rippling Water Wave Canvas */}
        <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 w-full h-full z-0" />

        {/* Close Button (preview / done / error) */}
        {(previewMode || isDone || isErr) && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="fixed top-6 right-6 z-20 px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:scale-105"
            style={{
              background: 'rgba(255,255,255,0.14)',
              border: '1px solid rgba(255,255,255,0.32)',
              backdropFilter: 'blur(20px)',
              boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.5), 0 10px 30px rgba(0,0,0,0.35)',
            }}
          >
            <X className="w-3.5 h-3.5" />
            {previewMode ? 'Закрыть предпросмотр' : 'Свернуть'}
          </button>
        )}

        {/* Transparent 3D Liquid Glass Floating Card */}
        <div
          key={impactPulse > 0 ? 'live' : 'init'}
          className="relative z-10 w-full max-w-xl rounded-[36px] p-7 sm:p-8 flex flex-col items-center text-center gap-6 transition-transform duration-300"
          style={{
            background:
              'linear-gradient(155deg, rgba(255,255,255,0.16) 0%, rgba(186,230,253,0.08) 42%, rgba(15,23,42,0.32) 100%)',
            border: '1px solid rgba(255,255,255,0.34)',
            backdropFilter: 'blur(34px) saturate(210%)',
            WebkitBackdropFilter: 'blur(34px) saturate(210%)',
            boxShadow:
              '0 38px 90px -18px rgba(0,0,0,0.58), 0 0 60px rgba(56,189,248,0.18), inset 0 1.5px 2px rgba(255,255,255,0.62), inset 0 -2px 8px rgba(14,165,233,0.18)',
          }}
        >
          {/* Top Glass Pill Badges */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-mono font-bold tracking-wider uppercase text-sky-100"
              style={{
                background: 'rgba(56,189,248,0.20)',
                border: '1px solid rgba(186,230,253,0.42)',
                boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.45)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-200" />
              {previewMode ? `LIQUID GLASS · ПРЕДПРОСМОТР v${targetVer}` : `LUMA OS ${targetVer} · HORIZON OTA`}
            </span>
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-mono text-emerald-100"
              style={{
                background: 'rgba(16,185,129,0.18)',
                border: '1px solid rgba(110,231,183,0.38)',
              }}
            >
              <ShieldCheck className="w-3 h-3" /> LumaCore 3.0
            </span>
          </div>

          {/* 3D Glass Liquid Sphere Progress Indicator */}
          <div className="relative w-40 h-40 rounded-full flex items-center justify-center">
            <div
              className="absolute inset-0 rounded-full overflow-hidden"
              style={{
                background:
                  'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.36) 0%, rgba(56,189,248,0.14) 55%, rgba(15,23,42,0.38) 100%)',
                border: '1.5px solid rgba(255,255,255,0.46)',
                boxShadow:
                  '0 20px 50px rgba(14,165,233,0.35), inset 0 4px 12px rgba(255,255,255,0.55), inset 0 -10px 22px rgba(14,165,233,0.30)',
              }}
            >
              {/* Rising Translucent Liquid Fill inside 3D Glass Orb */}
              <div
                className="absolute inset-x-0 bottom-0 transition-all duration-500 ease-out"
                style={{
                  height: `${Math.max(8, pct)}%`,
                  background:
                    'linear-gradient(180deg, rgba(125,211,252,0.68) 0%, rgba(56,189,248,0.55) 45%, rgba(99,102,241,0.70) 100%)',
                  boxShadow: 'inset 0 2px 10px rgba(255,255,255,0.65)',
                }}
              />
              {/* Specular Top Curved Glass Highlight */}
              <div
                className="pointer-events-none absolute top-2 left-5 right-5 h-12 rounded-full"
                style={{
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.58) 0%, rgba(255,255,255,0) 100%)',
                }}
              />
            </div>

            <div className="relative z-10 flex flex-col items-center">
              {isDone ? (
                <CheckCircle2 className="w-10 h-10 text-emerald-200 drop-shadow-[0_4px_12px_rgba(16,185,129,0.7)]" />
              ) : (
                <span className="text-4xl font-black font-mono tabular-nums tracking-tight drop-shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
                  {pct}%
                </span>
              )}
              <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-sky-100/85 mt-0.5">
                {isDone ? 'ГОТОВО' : 'LIQUID GLASS'}
              </span>
            </div>
          </div>

          {/* Title & Live Status */}
          <div className="space-y-1.5 max-w-md">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight drop-shadow">
              {isErr
                ? 'Обновление приостановлено'
                : isDone
                ? `Luma OS ${targetVer} готова к запуску`
                : `Обновление Luma OS ${targetVer}`}
            </h2>
            <p className="text-xs sm:text-[13px] text-sky-100/85 leading-relaxed">
              {progress.error || progress.message || 'Загрузка и верификация системного образа LumaCore 3.0…'}
            </p>
          </div>

          {/* Translucent Glass Wave Progress Bar + Live Stats */}
          <div className="w-full space-y-2.5">
            <div
              className="h-3 w-full rounded-full overflow-hidden p-[2px]"
              style={{
                background: 'rgba(255,255,255,0.12)',
                border: '1px solid rgba(255,255,255,0.28)',
                boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.35)',
              }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(5, pct)}%`,
                  background: 'linear-gradient(90deg, #7dd3fc 0%, #38bdf8 45%, #818cf8 100%)',
                  boxShadow: '0 0 18px rgba(56,189,248,0.8), inset 0 1px 1px rgba(255,255,255,0.8)',
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-sky-100/80 px-1">
              <span className="inline-flex items-center gap-1">
                <Download className="w-3 h-3 text-sky-300" /> {dlMb} / {totMb} МБ
              </span>
              <span>{speedMbps > 0 ? `${speedMbps.toFixed(1)} МБ/с` : 'Luma OTA'}</span>
              <span>ETA: {etaLabel}</span>
            </div>
          </div>

          {/* 5 Liquid Glass Pipeline Pills */}
          <div className="grid grid-cols-5 gap-1.5 w-full">
            {STAGES.map((st) => {
              const reached = pct >= st.minPct || isDone;
              return (
                <div
                  key={st.id}
                  className="py-1.5 px-1 rounded-2xl text-[10px] font-mono font-bold truncate transition"
                  style={{
                    background: reached ? 'rgba(56,189,248,0.24)' : 'rgba(255,255,255,0.06)',
                    border: reached ? '1px solid rgba(186,230,253,0.5)' : '1px solid rgba(255,255,255,0.14)',
                    color: reached ? '#f0f9ff' : 'rgba(226,232,240,0.55)',
                    boxShadow: reached ? 'inset 0 1px 1px rgba(255,255,255,0.4)' : 'none',
                  }}
                >
                  {reached ? '✓ ' : ''}
                  {st.label}
                </div>
              );
            })}
          </div>

          {progress.sha256 && (
            <div className="text-[10px] font-mono text-sky-100/60 break-all max-w-full flex items-center gap-1.5">
              <Cpu className="w-3 h-3 shrink-0 text-sky-300" />
              <span className="truncate">SHA-256: {progress.sha256}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
);
