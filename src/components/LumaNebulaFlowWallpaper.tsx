import React, { useEffect, useRef } from 'react';

export type NebulaAccent = 'blue' | 'emerald' | 'indigo';

export interface LumaNebulaFlowWallpaperProps {
  accent?: NebulaAccent;
  paused?: boolean;
}

const ACCENT_PALETTES: Record<
  NebulaAccent,
  { core: string; mid: string; rim: string; glow: string; starTint: [number, number, number] }
> = {
  blue: {
    core: '#03122b',
    mid: '#0b3a82',
    rim: '#60c8ff',
    glow: 'rgba(56, 189, 248, 0.42)',
    starTint: [165, 224, 255],
  },
  emerald: {
    core: '#021b18',
    mid: '#0a5e4f',
    rim: '#34f5c5',
    glow: 'rgba(16, 185, 129, 0.40)',
    starTint: [167, 243, 208],
  },
  indigo: {
    core: '#0c0829',
    mid: '#2e1f85',
    rim: '#a78bfa',
    glow: 'rgba(129, 140, 248, 0.44)',
    starTint: [204, 198, 255],
  },
};

interface StarParticle {
  angle: number;
  radiusOffset: number;
  speed: number;
  size: number;
  alpha: number;
  twinklePhase: number;
  layer: number; // 0 = sphere stardust, 1 = orbital ring
}

/**
 * Luma OS 2.0 Wallpaper Type 2 — «Luma Nebula Flow»
 * GPU-accelerated interactive cosmic starfield & planetary horizon arc:
 * - Pure #000000 deep space at top 42% for maximum icon & status bar readability
 * - Drifting glowing star particles & atmospheric nebula rim
 * - Smooth cursor parallax
 * - Automatically pauses rendering when a window is maximized or tab hidden!
 */
export const LumaNebulaFlowWallpaper: React.FC<LumaNebulaFlowWallpaperProps> = React.memo(({
  accent = 'blue',
  paused = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<{ tx: number; ty: number; cx: number; cy: number }>({
    tx: 0,
    ty: 0,
    cx: 0,
    cy: 0,
  });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerRef.current.tx = nx;
      pointerRef.current.ty = ny;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const palette = ACCENT_PALETTES[accent] || ACCENT_PALETTES.blue;
    const particles: StarParticle[] = [];
    for (let i = 0; i < 160; i++) {
      const isRing = i < 95;
      particles.push({
        angle: -Math.PI * 0.92 + Math.random() * Math.PI * 0.84,
        radiusOffset: isRing
          ? 24 + Math.random() * 125
          : -Math.random() * 210,
        speed: (0.00018 + Math.random() * 0.00042) * (isRing ? 1 : 0.45),
        size: isRing ? 1.1 + Math.random() * 1.6 : 1.0 + Math.random() * 1.4,
        alpha: 0.25 + Math.random() * 0.75,
        twinklePhase: Math.random() * Math.PI * 2,
        layer: isRing ? 1 : 0,
      });
    }

    let width = 0;
    let height = 0;
    const resize = () => {
      // DPR=1 keeps VRAM minimal and prevents GPU contention with Telegram/ANGLE/games
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let t = 0;
    let lastDrawMs = 0;
    let winFocused = typeof document !== 'undefined' ? document.hasFocus() : true;

    const drawFrame = () => {
      const p = pointerRef.current;
      p.cx += (p.tx - p.cx) * 0.05;
      p.cy += (p.ty - p.cy) * 0.05;

      // 1. Pitch-black #000000 cosmic sky top so desktop icons & top status bar stay ultra-high contrast
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      const planetR = Math.max(width * 0.46, height * 0.62);
      const centerX = width * 0.5 + p.cx * 26;
      const centerY = height * 1.18 + p.cy * 16;

      // 2. Soft outer atmospheric nebula halo behind the planetary arc
      const haloGrad = ctx.createRadialGradient(
        centerX,
        centerY,
        planetR * 0.92,
        centerX,
        centerY,
        planetR * 1.38
      );
      haloGrad.addColorStop(0, palette.glow);
      haloGrad.addColorStop(0.45, 'rgba(14, 48, 120, 0.14)');
      haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = haloGrad;
      ctx.fillRect(0, 0, width, height);

      // 3. Drifting orbital stardust ring above horizon (fast fillRect — 10x faster than 420 arc paths)
      const [sr, sg, sb] = palette.starTint;
      for (let i = 0; i < particles.length; i++) {
        const st = particles[i];
        if (st.layer !== 1) continue;
        st.angle += st.speed;
        if (st.angle > -Math.PI * 0.06) st.angle = -Math.PI * 0.94;
        const r = planetR + st.radiusOffset;
        const px = centerX + Math.cos(st.angle) * r * 1.04 + p.cx * 14;
        const py = centerY + Math.sin(st.angle) * r * 0.96 + p.cy * 10;
        if (py < 0 || py > height || px < 0 || px > width) continue;
        const tw = 0.55 + 0.45 * Math.sin(t * 0.025 + st.twinklePhase);
        ctx.fillStyle = `rgba(${sr},${sg},${sb},${(st.alpha * tw).toFixed(2)})`;
        ctx.fillRect(px, py, st.size, st.size);
      }

      // 4. Planetary sphere body with deep cosmic gradient
      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, planetR, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(
        centerX,
        centerY - planetR * 0.96,
        planetR * 0.05,
        centerX,
        centerY,
        planetR * 1.05
      );
      bodyGrad.addColorStop(0, palette.rim);
      bodyGrad.addColorStop(0.16, palette.mid);
      bodyGrad.addColorStop(0.58, palette.core);
      bodyGrad.addColorStop(1, '#000000');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(0, 0, width, height);

      // Sparkling surface stardust inside sphere
      for (let i = 0; i < particles.length; i++) {
        const st = particles[i];
        if (st.layer !== 0) continue;
        st.angle += st.speed * 0.5;
        if (st.angle > -Math.PI * 0.05) st.angle = -Math.PI * 0.95;
        const r = Math.max(40, planetR + st.radiusOffset);
        const px = centerX + Math.cos(st.angle) * r;
        const py = centerY + Math.sin(st.angle) * r;
        const tw = 0.5 + 0.5 * Math.sin(t * 0.03 + st.twinklePhase);
        ctx.fillStyle = `rgba(255,255,255,${(st.alpha * tw * 0.72).toFixed(2)})`;
        ctx.fillRect(px, py, st.size, st.size);
      }
      ctx.restore();

      // 5. Crisp luminous atmospheric rim arc (zero-cost double stroke instead of CPU shadowBlur=24!)
      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, planetR, -Math.PI * 0.92, -Math.PI * 0.08);
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    };

    const tick = (ts: number) => {
      if (!paused && winFocused && !document.hidden) {
        if (document.documentElement.dataset.lumaDragging !== '1' && ts - lastDrawMs >= 40) {
          lastDrawMs = ts;
          t += 1;
          drawFrame();
        }
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // Always render at least 1 crisp static frame even when paused!
    drawFrame();
    if (!paused && winFocused) {
      rafId = window.requestAnimationFrame(tick);
    }

    const resumeIfReady = () => {
      if (!document.hidden && !paused && winFocused) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(tick);
      }
    };
    const onVis = () => resumeIfReady();
    const onFocus = () => {
      winFocused = true;
      resumeIfReady();
    };
    const onBlur = () => {
      winFocused = false;
      window.cancelAnimationFrame(rafId);
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, [accent, paused]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
});
