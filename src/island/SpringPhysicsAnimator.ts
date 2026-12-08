import { useEffect, useRef, useState } from 'react';
import type { IslandAnimPreset } from './types';

// ==================== LUMA OS BETA H26.12.2: SPRING PHYSICS ANIMATOR (60-120 FPS) ====================
// True spring-damper ODE solver running in requestAnimationFrame with 4 selectable presets:
// 1. "fruit"  («Как Фрукт»)   — lively jelly spring with subtle signature overshoot
// 2. "spring" («Пружина»)     — crisp classic spring without strong oscillation
// 3. "smooth" («Плавно»)      — silky cubic-bezier ease-out curve
// 4. "none"   («Без анимации») — instantaneous snap
// Also drives synchronized "Liquid Reveal" (scale + opacity + blur) and micro-shake impulses.

export interface SpringBoxTarget {
  width: number;
  height: number;
  radius: number;
  contentReveal: number; // 0 = compact, 1 = expanded (drives liquid scale + blur)
  bubbleSep: number; // 0 = merged inside capsule, 1 = detached satellite bubble on right
}

export interface SpringBoxState extends SpringBoxTarget {
  shakeX: number;
  settling: boolean;
}

interface SpringParams {
  stiffness: number;
  damping: number;
  mass: number;
  mode: IslandAnimPreset;
  durationSec: number;
}

export function resolveSpringParams(
  preset: IslandAnimPreset,
  durationMult: number,
  elasticityPct: number
): SpringParams {
  const dur = Math.max(0.4, Math.min(2.2, durationMult || 1.0));
  const el = Math.max(0, Math.min(100, elasticityPct ?? 68)) / 100;

  if (preset === 'none') {
    return { stiffness: 10000, damping: 1000, mass: 1, mode: 'none', durationSec: 0 };
  }
  if (preset === 'smooth') {
    return { stiffness: 0, damping: 0, mass: 1, mode: 'smooth', durationSec: 0.34 * dur };
  }
  if (preset === 'fruit') {
    // Jelly overshoot spring modulated by duration & elasticity sliders
    const stiffness = (310 + el * 130) / (dur * dur * 0.65 + 0.35);
    const damping = Math.max(11, 26 - el * 12.5) / Math.sqrt(dur);
    return { stiffness, damping, mass: 0.94, mode: 'fruit', durationSec: 0.42 * dur };
  }
  // Classic crisp "spring" preset (critically/slightly under-damped)
  const stiffness = (360 + el * 90) / (dur * dur * 0.65 + 0.35);
  const damping = Math.max(22, 34 - el * 8.5) / Math.sqrt(dur);
  return { stiffness, damping, mass: 1.0, mode: 'spring', durationSec: 0.36 * dur };
}

function easeOutExpoish(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3.6);
}

export function useIslandSpringGeometry(
  target: SpringBoxTarget,
  preset: IslandAnimPreset,
  durationMult: number,
  elasticityPct: number,
  shakeTriggerKey: number
): SpringBoxState {
  const [box, setBox] = useState<SpringBoxState>({
    ...target,
    shakeX: 0,
    settling: false,
  });

  const curRef = useRef<SpringBoxTarget>({ ...target });
  const velRef = useRef<SpringBoxTarget>({ width: 0, height: 0, radius: 0, contentReveal: 0, bubbleSep: 0 });
  const startRef = useRef<SpringBoxTarget>({ ...target });
  const targetRef = useRef<SpringBoxTarget>({ ...target });
  const smoothT0Ref = useRef<number>(performance.now());
  const shakeVelRef = useRef<number>(0);
  const shakePosRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const lastTsRef = useRef<number>(0);

  // Trigger horizontal jelly micro-shake on new Event Toast or urgent pulse!
  useEffect(() => {
    if (shakeTriggerKey > 0 && preset !== 'none') {
      shakeVelRef.current = 240;
      shakePosRef.current = 4.5;
    }
  }, [shakeTriggerKey, preset]);

  useEffect(() => {
    const prev = targetRef.current;
    const changed =
      Math.abs(prev.width - target.width) > 0.2 ||
      Math.abs(prev.height - target.height) > 0.2 ||
      Math.abs(prev.radius - target.radius) > 0.2 ||
      Math.abs(prev.contentReveal - target.contentReveal) > 0.005 ||
      Math.abs(prev.bubbleSep - target.bubbleSep) > 0.005;

    targetRef.current = { ...target };
    if (changed) {
      startRef.current = { ...curRef.current };
      smoothT0Ref.current = performance.now();
    }

    const params = resolveSpringParams(preset, durationMult, elasticityPct);
    if (params.mode === 'none') {
      curRef.current = { ...target };
      velRef.current = { width: 0, height: 0, radius: 0, contentReveal: 0, bubbleSep: 0 };
      shakePosRef.current = 0;
      shakeVelRef.current = 0;
      setBox({ ...target, shakeX: 0, settling: false });
      return;
    }

    cancelAnimationFrame(rafRef.current);
    lastTsRef.current = performance.now();

    const keys: (keyof SpringBoxTarget)[] = ['width', 'height', 'radius', 'contentReveal', 'bubbleSep'];

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;

      let active = false;
      const tgt = targetRef.current;

      if (params.mode === 'smooth') {
        const elapsed = (now - smoothT0Ref.current) / 1000;
        const p = params.durationSec <= 0 ? 1 : Math.min(1, elapsed / params.durationSec);
        const e = easeOutExpoish(p);
        for (const k of keys) {
          curRef.current[k] = startRef.current[k] + (tgt[k] - startRef.current[k]) * e;
        }
        if (p < 1) active = true;
      } else {
        // Sub-stepped symplectic Euler for rock-solid spring stability even on 60Hz/120Hz/144Hz
        const subSteps = 2;
        const sdt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          for (const k of keys) {
            const x = curRef.current[k];
            const v = velRef.current[k];
            const force = -params.stiffness * (x - tgt[k]) - params.damping * v;
            const nv = v + (force / params.mass) * sdt;
            const nx = x + nv * sdt;
            velRef.current[k] = nv;
            curRef.current[k] = nx;
          }
        }
        for (const k of keys) {
          const eps = k === 'contentReveal' || k === 'bubbleSep' ? 0.002 : 0.15;
          if (Math.abs(curRef.current[k] - tgt[k]) > eps || Math.abs(velRef.current[k]) > eps * 4) {
            active = true;
          } else {
            curRef.current[k] = tgt[k];
            velRef.current[k] = 0;
          }
        }
      }

      // Micro-shake spring decay
      if (Math.abs(shakePosRef.current) > 0.08 || Math.abs(shakeVelRef.current) > 0.8) {
        const f = -620 * shakePosRef.current - 18 * shakeVelRef.current;
        shakeVelRef.current += f * dt;
        shakePosRef.current += shakeVelRef.current * dt;
        active = true;
      } else {
        shakePosRef.current = 0;
        shakeVelRef.current = 0;
      }

      setBox({
        width: Math.max(60, curRef.current.width),
        height: Math.max(22, curRef.current.height),
        radius: Math.max(0, curRef.current.radius),
        contentReveal: Math.max(0, Math.min(1, curRef.current.contentReveal)),
        bubbleSep: Math.max(0, Math.min(1.25, curRef.current.bubbleSep)),
        shakeX: shakePosRef.current,
        settling: active,
      });

      if (active) {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    target.width,
    target.height,
    target.radius,
    target.contentReveal,
    target.bubbleSep,
    preset,
    durationMult,
    elasticityPct,
    shakeTriggerKey,
  ]);

  return box;
}
