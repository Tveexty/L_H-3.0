// Multi-touch pinch-to-zoom, ruler scrubbing, and stylus palm rejection
// attached to the stationary timeline wrapper so rebuilds never drop gestures.
export function attachTimelineGestures(
  container,
  { getZoom, setZoom, getDuration, onSeek, isBusy },
) {
  if (!container) return () => {};
  const fingers = new Map();
  let pinch = null;
  let scrub = null;
  let latestPen = -Infinity;
  let rafId = 0;

  const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function getScroller() {
    return container.querySelector(".mt-scroll");
  }
  function getRuler() {
    return container.querySelector("#mtRuler");
  }
  function getPlayhead() {
    return container.querySelector(".mt-playhead");
  }

  function midpoint() {
    const scroller = getScroller();
    const left = scroller ? scroller.getBoundingClientRect().left : 0;
    const [a, b] = fingers.values();
    return {
      center: (a.x + b.x) / 2 - left - 60,
      span: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  function paintZoom() {
    rafId = 0;
    if (!pinch || fingers.size !== 2 || isBusy?.()) return;
    const { span } = midpoint();
    const nextZoom = clampVal(Math.round((pinch.scale * span) / pinch.span), 24, 240);
    if (Math.abs(nextZoom - getZoom()) >= 2) {
      setZoom(nextZoom);
    }
  }

  function previewAt(clientX) {
    const ruler = getRuler();
    if (!ruler || !scrub) return;
    const rect = ruler.getBoundingClientRect();
    const total = Math.max(0.1, getDuration());
    const sec = clampVal((clientX - rect.left) / Math.max(1, getZoom()), 0, total);
    scrub.t = sec;
    const head = getPlayhead();
    if (head) head.style.left = sec * getZoom() + "px";
  }

  const onDown = (evt) => {
    if (isBusy?.() || evt.button !== 0) return;
    if (!evt.target.closest(".mt-scroll")) return;
    if (evt.target.closest(".mt-handle")) return;
    const id = evt.pointerId;
    if (evt.pointerType === "pen") latestPen = performance.now();
    if (evt.pointerType === "touch") {
      if (
        fingers.size >= 2 ||
        Math.min(evt.width || 1, evt.height || 1) > 36 ||
        performance.now() - latestPen < 450
      ) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        return;
      }
      fingers.set(id, { x: evt.clientX, y: evt.clientY });
      if (fingers.size === 2) {
        evt.preventDefault();
        evt.stopImmediatePropagation();
        for (const key of fingers.keys()) {
          try {
            container.setPointerCapture(key);
          } catch {}
        }
        scrub = null;
        const { span } = midpoint();
        pinch = { scale: getZoom(), span };
        return;
      }
    }
    if (evt.target.closest("#mtRuler")) {
      evt.preventDefault();
      try {
        container.setPointerCapture(id);
      } catch {}
      scrub = { id, t: 0 };
      previewAt(evt.clientX);
    }
  };

  const onMove = (evt) => {
    if (evt.pointerType === "pen") latestPen = performance.now();
    if (fingers.has(evt.pointerId)) {
      fingers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
    }
    if (pinch) {
      evt.stopImmediatePropagation();
      if (!rafId) rafId = requestAnimationFrame(paintZoom);
    } else if (scrub?.id === evt.pointerId) {
      previewAt(evt.clientX);
    }
  };

  const finish = (evt) => {
    if (evt.pointerType === "pen") latestPen = performance.now();
    if (pinch && fingers.has(evt.pointerId)) {
      evt.stopImmediatePropagation();
      if (rafId) {
        cancelAnimationFrame(rafId);
        paintZoom();
      }
      pinch = null;
    }
    fingers.delete(evt.pointerId);
    if (scrub?.id === evt.pointerId) {
      if (evt.type === "pointerup") previewAt(evt.clientX);
      const target = scrub.t;
      scrub = null;
      if (evt.type === "pointerup" && Number.isFinite(target)) {
        onSeek?.(target);
      }
    }
  };

  container.addEventListener("pointerdown", onDown, true);
  container.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointercancel", finish, true);

  return () => {
    cancelAnimationFrame(rafId);
    container.removeEventListener("pointerdown", onDown, true);
    container.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", finish, true);
    window.removeEventListener("pointercancel", finish, true);
  };
}
