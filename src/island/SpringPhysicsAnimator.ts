import { useEffect, useRef, useState } from 'react';
import type { IslandAnimPreset } from './types';

// ==================== LUMA OS BETA H26.12.4: ULTRA-SMOOTH 60-240 FPS SPRING PHYSICS ANIMATOR ====================
// Upgraded 4x sub-stepped velocity-preserving spring-damper ODE solver:
// - Zero velocity discontinuity on mid-flight retargeting
// - Integrated slideY & visibility channels (eliminates CSS transition vs rAF jitter!)
// - Tuned silky damping ratios across 60Hz / 120Hz / 144Hz / 240Hz monitors.

export interface SpringBoxTarget {
  width: number;
  height: number;
  radius: number;
  contentReveal: number; // 0 = compact, 1 = expanded
  bubbleSep: number; // 0 = merged inside capsule, 1 = detached satellite bubble on right
  visibleProgress?: number; // 0 = hidden (-68px), 1 = visible (0px)
}

export interface SpringBoxState {
  width: number;
  height: number;
  radius: number;
  contentReveal: number;
  bubbleSep: number;
  visibleProgress: number;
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
  const el = Math.max(0, Math.min(100, elasticityPct ?? 66)) / 100;

  if (preset === 'none') {
    return { stiffness: 12000, damping: 1200, mass: 1, mode: 'none', durationSec: 0 };
  }
  if (preset === 'smooth') {
    return { stiffness: 0, damping: 0, mass: 1, mode: 'smooth', durationSec: 0.36 * dur };
  }
  if (preset === 'fruit') {
    // Silky Apple-grade jelly spring with smooth micro-overshoot (no harsh ringing!)
    const stiffness = (285 + el * 115) / (dur * dur * 0.62 + 0.38);
    const critical = 2 * Math.sqrt(stiffness * 0.96);
    const zeta = Math.max(0.56, 0.84 - el * 0.25);
    return { stiffness, damping: critical * zeta, mass: 0.96, mode: 'fruit', durationSec: 0.44 * dur };
  }
  // Classic critically-damped / slightly lush spring
  const stiffness = (330 + el * 85) / (dur * dur * 0.62 + 0.38);
  const critical = 2 * Math.sqrt(stiffness * 1.0);
  const zeta = Math.max(0.76, 0.96 - el * 0.16);
  return { stiffness, damping: critical * zeta, mass: 1.0, mode: 'spring', durationSec: 0.38 * dur };
}

function easeOutQuinticSmooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 4.2);
}

type FullChannels = {
  width: number;
  height: number;
  radius: number;
  contentReveal: number;
  bubbleSep: number;
  visibleProgress: number;
};

const CHANNEL_KEYS: (keyof FullChannels)[] = [
  'width',
  'height',
  'radius',
  'contentReveal',
  'bubbleSep',
  'visibleProgress',
];

export function useIslandSpringGeometry(
  target: SpringBoxTarget,
  preset: IslandAnimPreset,
  durationMult: number,
  elasticityPct: number,
  shakeTriggerKey: number
): SpringBoxState {
  const visTarget = target.visibleProgress ?? 1;
  const fullTarget: FullChannels = {
    width: target.width,
    height: target.height,
    radius: target.radius,
    contentReveal: target.contentReveal,
    bubbleSep: target.bubbleSep,
    visibleProgress: visTarget,
  };

  const [box, setBox] = useState<SpringBoxState>({
    ...fullTarget,
    shakeX: 0,
    settling: false,
  });

  const curRef = useRef<FullChannels>({ ...fullTarget });
  const velRef = useRef<FullChannels>({
    width: 0,
    height: 0,
    radius: 0,
    contentReveal: 0,
    bubbleSep: 0,
    visibleProgress: 0,
  });
  const startRef = useRef<FullChannels>({ ...fullTarget });
  const targetRef = useRef<FullChannels>({ ...fullTarget });
  const smoothT0Ref = useRef<number>(performance.now());
  const shakeVelRef = useRef<number>(0);
  const shakePosRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const lastTsRef = useRef<number>(0);

  useEffect(() => {
    if (shakeTriggerKey > 0 && preset !== 'none') {
      shakeVelRef.current = 210;
      shakePosRef.current = 3.8;
    }
  }, [shakeTriggerKey, preset]);

  useEffect(() => {
    const prev = targetRef.current;
    const changed =
      Math.abs(prev.width - fullTarget.width) > 0.15 ||
      Math.abs(prev.height - fullTarget.height) > 0.15 ||
      Math.abs(prev.radius - fullTarget.radius) > 0.15 ||
      Math.abs(prev.contentReveal - fullTarget.contentReveal) > 0.003 ||
      Math.abs(prev.bubbleSep - fullTarget.bubbleSep) > 0.003 ||
      Math.abs(prev.visibleProgress - fullTarget.visibleProgress) > 0.003;

    targetRef.current = { ...fullTarget };
    if (changed) {
      startRef.current = { ...curRef.current };
      smoothT0Ref.current = performance.now();
    }

    const params = resolveSpringParams(preset, durationMult, elasticityPct);
    if (params.mode === 'none') {
      curRef.current = { ...fullTarget };
      velRef.current = { width: 0, height: 0, radius: 0, contentReveal: 0, bubbleSep: 0, visibleProgress: 0 };
      shakePosRef.current = 0;
      shakeVelRef.current = 0;
      setBox({ ...fullTarget, shakeX: 0, settling: false });
      return;
    }

    cancelAnimationFrame(rafRef.current);
    lastTsRef.current = performance.now();

    const step = (now: number) => {
      const rawDt = (now - lastTsRef.current) / 1000;
      const dt = Math.min(0.028, Math.max(0.001, rawDt));
      lastTsRef.current = now;

      let active = false;
      const tgt = targetRef.current;

      if (params.mode === 'smooth') {
        const elapsed = (now - smoothT0Ref.current) / 1000;
        const p = params.durationSec <= 0 ? 1 : Math.min(1, elapsed / params.durationSec);
        const e = easeOutQuinticSmooth(p);
        for (const k of CHANNEL_KEYS) {
          curRef.current[k] = startRef.current[k] + (tgt[k] - startRef.current[k]) * e;
        }
        if (p < 1) active = true;
      } else {
        // 4x sub-stepped Semi-Implicit Euler for silky stability across 60Hz–240Hz displays
        const subSteps = 4;
        const sdt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          for (const k of CHANNEL_KEYS) {
            // Content reveal & visibility shouldn't overshoot past [0,1] as aggressively as physical width/height
            const localDamp =
              k === 'contentReveal' || k === 'visibleProgress' ? params.damping * 1.18 : params.damping;
            const x = curRef.current[k];
            const v = velRef.current[k];
            const force = -params.stiffness * (x - tgt[k]) - localDamp * v;
            const nv = v + (force / params.mass) * sdt;
            const nx = x + nv * sdt;
            velRef.current[k] = nv;
            curRef.current[k] = nx;
          }
        }
        for (const k of CHANNEL_KEYS) {
          const eps =
            k === 'contentReveal' || k === 'bubbleSep' || k === 'visibleProgress' ? 0.0012 : 0.08;
          if (Math.abs(curRef.current[k] - tgt[k]) > eps || Math.abs(velRef.current[k]) > eps * 3) {
            active = true;
          } else {
            curRef.current[k] = tgt[k];
            velRef.current[k] = 0;
          }
        }
      }

      if (Math.abs(shakePosRef.current) > 0.05 || Math.abs(shakeVelRef.current) > 0.5) {
        const f = -540 * shakePosRef.current - 20 * shakeVelRef.current;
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
        bubbleSep: Math.max(0, Math.min(1.22, curRef.current.bubbleSep)),
        visibleProgress: Math.max(0, Math.min(1.06, curRef.current.visibleProgress)),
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
    fullTarget.width,
    fullTarget.height,
    fullTarget.radius,
    fullTarget.contentReveal,
    fullTarget.bubbleSep,
    fullTarget.visibleProgress,
    preset,
    durationMult,
    elasticityPct,
    shakeTriggerKey,
  ]);

  return box;
}
