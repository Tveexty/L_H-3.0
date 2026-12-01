// Luma OS 1.8.4 (Fluorine · F-9) — Zero-Reflow Luma Glass Reveal / Specular Glass Edge Tracker
// Caches bounding rects between frames (recomputed only on scroll/resize or every 650ms)
// and tracks lit elements in a Set so unlit nodes are never touched on pointermove.

let activeStop: (() => void) | null = null;

interface CachedGlassNode {
  el: HTMLElement;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function startFluentReveal(enabled: boolean): () => void {
  if (activeStop) {
    activeStop();
    activeStop = null;
  }

  const root = document.documentElement;
  root.setAttribute('data-fluent-reveal', enabled ? 'on' : 'off');
  if (!enabled) return () => {};

  let pointerX = -9999;
  let pointerY = -9999;
  let rafId: number | null = null;
  let cached: CachedGlassNode[] = [];
  let rectsDirty = true;
  let lastScanAt = 0;
  const activeLit = new Set<HTMLElement>();

  const rebuildCache = (now: number) => {
    if (!rectsDirty && now - lastScanAt < 650 && cached.length > 0) return;
    rectsDirty = false;
    lastScanAt = now;
    const nodes = document.querySelectorAll<HTMLElement>('.luma-glass-edge');
    const next: CachedGlassNode[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        next.push({ el, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
    cached = next;
  };

  const renderFrame = () => {
    rafId = null;
    if (document.hidden) return;
    rebuildCache(performance.now());

    const proximity = 220;
    const seenLit = new Set<HTMLElement>();

    for (let i = 0; i < cached.length; i++) {
      const item = cached[i];
      const el = item.el;
      if (!el.isConnected) continue;

      const nearX = pointerX >= item.left - proximity && pointerX <= item.right + proximity;
      const nearY = pointerY >= item.top - proximity && pointerY <= item.bottom + proximity;
      if (nearX && nearY) {
        const rx = pointerX - item.left;
        const ry = pointerY - item.top;
        const dx = pointerX < item.left ? item.left - pointerX : pointerX > item.right ? pointerX - item.right : 0;
        const dy = pointerY < item.top ? item.top - pointerY : pointerY > item.bottom ? pointerY - item.bottom : 0;
        const dist = Math.hypot(dx, dy);
        const alpha = dist <= 0 ? 1 : Math.max(0, 1 - dist / proximity);
        if (alpha > 0.01) {
          el.style.setProperty('--reveal-x', `${rx.toFixed(1)}px`);
          el.style.setProperty('--reveal-y', `${ry.toFixed(1)}px`);
          el.style.setProperty('--reveal-alpha', alpha.toFixed(2));
          activeLit.add(el);
          seenLit.add(el);
        }
      }
    }

    // Only clear elements that were previously lit and are no longer near cursor
    for (const el of activeLit) {
      if (!seenLit.has(el)) {
        if (el.isConnected) {
          el.style.setProperty('--reveal-alpha', '0');
        }
        activeLit.delete(el);
      }
    }
  };

  const schedule = () => {
    if (rafId === null && !document.hidden) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    pointerX = e.clientX;
    pointerY = e.clientY;
    schedule();
  };

  const onPointerLeave = () => {
    pointerX = -9999;
    pointerY = -9999;
    schedule();
  };

  const markDirty = () => {
    rectsDirty = true;
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('resize', markDirty, { passive: true });
  window.addEventListener('scroll', markDirty, { passive: true, capture: true });

  const stop = () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('resize', markDirty);
    window.removeEventListener('scroll', markDirty, true);
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    for (const el of activeLit) {
      if (el.isConnected) {
        el.style.setProperty('--reveal-alpha', '0');
      }
    }
    activeLit.clear();
    cached = [];
  };

  activeStop = stop;
  return stop;
}
