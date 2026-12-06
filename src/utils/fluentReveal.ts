// Luma OS 2.0.3 — Ultra-Light GPU-Safe Glass Edge Reveal Tracker
// Only touches the single directly hovered `.luma-glass-edge` element (instead of 20+ nearby elements
// per mousemove), pauses automatically while dragging windows, and throttles updates cleanly for locked 60–120 FPS.

let activeStop: (() => void) | null = null;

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
  let hoveredEl: HTMLElement | null = null;
  let lastLitEl: HTMLElement | null = null;
  let rafId: number | null = null;
  let lastFrameAt = 0;

  const renderFrame = (now: number) => {
    rafId = null;
    if (document.hidden || root.dataset.lumaDragging === '1') return;
    if (now - lastFrameAt < 32) return;
    lastFrameAt = now;

    if (lastLitEl && lastLitEl !== hoveredEl) {
      if (lastLitEl.isConnected) {
        lastLitEl.style.setProperty('--reveal-alpha', '0');
      }
      lastLitEl = null;
    }

    if (hoveredEl && hoveredEl.isConnected) {
      const r = hoveredEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        hoveredEl.style.setProperty('--reveal-x', `${(pointerX - r.left).toFixed(0)}px`);
        hoveredEl.style.setProperty('--reveal-y', `${(pointerY - r.top).toFixed(0)}px`);
        hoveredEl.style.setProperty('--reveal-alpha', '0.75');
        lastLitEl = hoveredEl;
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (document.hidden || root.dataset.lumaDragging === '1') return;
    pointerX = e.clientX;
    pointerY = e.clientY;
    const target = e.target as HTMLElement | null;
    hoveredEl = target?.closest?.('.luma-glass-edge') as HTMLElement | null;
    if (rafId === null && (hoveredEl || lastLitEl)) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
  };

  const onPointerLeave = () => {
    hoveredEl = null;
    if (lastLitEl && lastLitEl.isConnected) {
      lastLitEl.style.setProperty('--reveal-alpha', '0');
    }
    lastLitEl = null;
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onPointerLeave, { passive: true });

  const stop = () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    if (lastLitEl && lastLitEl.isConnected) {
      lastLitEl.style.setProperty('--reveal-alpha', '0');
    }
    hoveredEl = null;
    lastLitEl = null;
  };

  activeStop = stop;
  return stop;
}
