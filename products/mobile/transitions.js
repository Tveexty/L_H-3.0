// Shared 14-transition engine used identically by live Canvas preview
// (compositor.js), Android FFmpeg frame-sequence export (native-export.js),
// and Windows PC FFmpeg export (src/standalone/cut-bridge.ts).

export const TRANSITIONS = [
  { id: "none", label: "Без перехода", category: "Базовые", defaultDuration: 0 },
  { id: "dissolve", label: "Растворение", category: "Базовые", defaultDuration: 0.45 },
  { id: "dipBlack", label: "Через чёрный", category: "Кино", defaultDuration: 0.6 },
  { id: "flash", label: "Вспышка", category: "Энергия", defaultDuration: 0.35 },
  { id: "wipe", label: "Шторка влево", category: "Шторки", defaultDuration: 0.45 },
  { id: "wipeUp", label: "Шторка вверх", category: "Шторки", defaultDuration: 0.45 },
  { id: "slide", label: "Сдвиг", category: "Движение", defaultDuration: 0.45 },
  { id: "push", label: "Вытеснение", category: "Движение", defaultDuration: 0.45 },
  { id: "zoom", label: "Зум-вход", category: "Динамика", defaultDuration: 0.45 },
  { id: "zoomOut", label: "Зум-выход", category: "Динамика", defaultDuration: 0.45 },
  { id: "spin", label: "Вращение", category: "Динамика", defaultDuration: 0.5 },
  { id: "blur", label: "Размытие", category: "Кино", defaultDuration: 0.5 },
  { id: "iris", label: "Диафрагма (круг)", category: "Шторки", defaultDuration: 0.55 },
  { id: "split", label: "Разделение по центру", category: "Шторки", defaultDuration: 0.5 },
];

export const TRANSITION_IDS = new Set(TRANSITIONS.map((t) => t.id));

export function transitionMeta(id) {
  return TRANSITIONS.find((t) => t.id === id) || TRANSITIONS[0];
}

export function transitionEase(rawT) {
  const t = Math.max(0, Math.min(1, Number.isFinite(rawT) ? rawT : 0));
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

// Draws the outgoing transition layer on top of an already-rendered current frame.
// Returns opaque/alpha pixels identical to drawTransitionComposite when currFrame
// is already on ctx.canvas — ideal for FFmpeg RGBA PNG-sequence overlays!
export function drawTransitionOverlay(ctx, mode, prevFrame, rawProgress, w, h) {
  if (!mode || mode === "none" || !prevFrame) return;
  const p = transitionEase(rawProgress);
  if (p >= 1) return;
  ctx.save();
  switch (mode) {
    case "dissolve":
      ctx.globalAlpha = 1 - p;
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    case "dipBlack": {
      if (p < 0.5) {
        const k = p * 2;
        ctx.drawImage(prevFrame, 0, 0, w, h);
        ctx.fillStyle = "rgba(0,0,0," + k.toFixed(4) + ")";
        ctx.fillRect(0, 0, w, h);
      } else {
        const k = 1 - (p - 0.5) * 2;
        ctx.fillStyle = "rgba(0,0,0," + k.toFixed(4) + ")";
        ctx.fillRect(0, 0, w, h);
      }
      break;
    }
    case "flash": {
      if (p < 0.35) {
        ctx.drawImage(prevFrame, 0, 0, w, h);
        ctx.fillStyle = "rgba(255,255,255," + (p / 0.35).toFixed(4) + ")";
        ctx.fillRect(0, 0, w, h);
      } else {
        const k = Math.max(0, 1 - (p - 0.35) / 0.65);
        ctx.fillStyle = "rgba(255,255,255," + k.toFixed(4) + ")";
        ctx.fillRect(0, 0, w, h);
      }
      break;
    }
    case "wipe":
      ctx.beginPath();
      ctx.rect(w * p, 0, w * (1 - p), h);
      ctx.clip();
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    case "wipeUp":
      ctx.beginPath();
      ctx.rect(0, 0, w, h * (1 - p));
      ctx.clip();
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    case "slide":
      ctx.translate(-w * p, 0);
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    case "push":
      ctx.translate(-w * p, 0);
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    case "zoom": {
      const s = 1 + p * 0.65;
      ctx.globalAlpha = 1 - p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.drawImage(prevFrame, -w / 2, -h / 2, w, h);
      break;
    }
    case "zoomOut": {
      const s = Math.max(0.15, 1 - p * 0.72);
      ctx.globalAlpha = 1 - p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.drawImage(prevFrame, -w / 2, -h / 2, w, h);
      break;
    }
    case "spin": {
      const angle = p * Math.PI * 0.5;
      const s = Math.max(0.2, 1 - p * 0.65);
      ctx.globalAlpha = 1 - p;
      ctx.translate(w / 2, h / 2);
      ctx.rotate(angle);
      ctx.scale(s, s);
      ctx.drawImage(prevFrame, -w / 2, -h / 2, w, h);
      break;
    }
    case "blur": {
      const px = Math.round(p * 18);
      ctx.globalAlpha = 1 - p;
      if (px > 0 && "filter" in ctx) ctx.filter = `blur(${px}px)`;
      const s = 1 + p * 0.08;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.drawImage(prevFrame, -w / 2, -h / 2, w, h);
      break;
    }
    case "iris": {
      const maxR = Math.hypot(w, h) * 0.55;
      const r = maxR * p;
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2, true);
      ctx.clip("evenodd");
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    }
    case "split": {
      const gap = (w / 2) * p;
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, w / 2 - gap), h);
      ctx.rect(w / 2 + gap, 0, Math.max(0, w / 2 - gap), h);
      ctx.clip();
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
    }
    default:
      ctx.globalAlpha = 1 - p;
      ctx.drawImage(prevFrame, 0, 0, w, h);
      break;
  }
  ctx.restore();
}

// Full dual-frame transition renderer used by live preview and export
// when both outgoing (prevFrame) and incoming (currFrame) frames are available.
export function drawTransitionComposite(
  ctx,
  mode,
  prevFrame,
  currFrame,
  rawProgress,
  w,
  h,
) {
  if (!mode || mode === "none" || !prevFrame) {
    if (currFrame) ctx.drawImage(currFrame, 0, 0, w, h);
    return;
  }
  const p = transitionEase(rawProgress);
  if (p >= 1) {
    if (currFrame) ctx.drawImage(currFrame, 0, 0, w, h);
    return;
  }
  if (mode === "push" && currFrame) {
    ctx.save();
    ctx.drawImage(prevFrame, -w * p, 0, w, h);
    ctx.drawImage(currFrame, w * (1 - p), 0, w, h);
    ctx.restore();
    return;
  }
  if (mode === "blur" && currFrame) {
    ctx.save();
    if ("filter" in ctx) {
      const inBlur = Math.round((1 - p) * 14);
      ctx.filter = inBlur > 0 ? `blur(${inBlur}px)` : "none";
    }
    ctx.drawImage(currFrame, 0, 0, w, h);
    ctx.restore();
    drawTransitionOverlay(ctx, "blur", prevFrame, rawProgress, w, h);
    return;
  }
  if (currFrame) ctx.drawImage(currFrame, 0, 0, w, h);
  drawTransitionOverlay(ctx, mode, prevFrame, rawProgress, w, h);
}

// Generates deterministic RGBA overlay PNG frames for FFmpeg `frames` input.
export async function renderTransitionFrames(
  mode,
  prevFrame,
  durationSec,
  fps,
  w,
  h,
  toBlobFn,
) {
  const count = Math.max(1, Math.ceil(Math.max(0.05, durationSec) * fps));
  const layer = document.createElement("canvas");
  layer.width = w;
  layer.height = h;
  const ctx = layer.getContext("2d");
  const out = [];
  try {
    for (let f = 0; f < count; f++) {
      ctx.clearRect(0, 0, w, h);
      const progress = count <= 1 ? 1 : f / Math.max(1, count - 1);
      drawTransitionOverlay(ctx, mode, prevFrame, progress, w, h);
      out.push(await toBlobFn(layer));
    }
  } finally {
    layer.width = layer.height = 1;
  }
  return out;
}
