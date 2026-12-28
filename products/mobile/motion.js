import { copyClip } from "./sequence.js";
import { drawBlock } from "./markup.js";
// Motion and subtitle positions use source seconds. Splitting and changing
// playback speed preserve the original placement of a keyframe.
export function motionAt(c, at) {
  const points = c.keys || [];
  if (!points.length)
    return { x: c.panX || 0, y: c.panY || 0, zoom: c.zoom || 1 };
  const right = points.findIndex((k) => k.at >= at);
  if (right === -1) return points.at(-1);
  if (!right) return points[0];
  const a = points[right - 1],
    b = points[right];
  let t = (at - a.at) / (b.at - a.at);
  if (c.bezier) {
    const [u, v] = c.bezier;
    t = 3 * (1 - t) ** 2 * t * u + 3 * (1 - t) * t * t * v + t ** 3;
  } else if (c.smooth) t = t * t * (3 - 2 * t);
  const tween = (key) => a[key] + (b[key] - a[key]) * t;
  return { x: tween("x"), y: tween("y"), zoom: tween("zoom") };
}

export function setMotion(c, at, patch) {
  const next = { ...motionAt(c, at), at, ...patch };
  c.keys = [
    ...(c.keys || []).filter((k) => Math.abs(k.at - at) > 0.015),
    next,
  ].sort((a, b) => a.at - b.at);
}

export function envelope(seconds, length, fadeIn, fadeOut) {
  return Math.max(
    0,
    Math.min(
      1,
      fadeIn ? seconds / fadeIn : 1,
      fadeOut ? (length - seconds) / fadeOut : 1,
    ),
  );
}

export const effects = {
  none: "Без анимации",
  markup: "HTML / CSS / SVG",
  kinetic: "Кинетический заголовок",
  lower: "Нижняя треть",
  callout: "Выноска",
  progress: "Прогресс",
  chart: "График",
  logo: "Логотип",
  social: "Социальная плашка",
  karaoke: "Караоке",
  bounce: "По словам",
  typewriter: "Печать",
  slide: "Сдвиг",
  fade: "Появление",
};
export function ease(t, mode) {
  t = Math.max(0, Math.min(t, 1));
  return mode === "smooth"
    ? t * t * (3 - 2 * t)
    : mode === "out"
      ? 1 - (1 - t) ** 3
      : t;
}
export function captions(g, c, at) {
  const { width, height } = g.canvas;
  for (const l of c.titles || []) {
    if (at < l.from || at >= l.to) continue;
    const s = Math.round(Math.min(width, height) * l.size),
      fx = l.fx || "none",
      p = (at - l.from) / (l.to - l.from);
    const progress = ease(p, l.ease),
      enter = ease(p * 4, l.ease),
      exit = ease((1 - p) * 6, l.ease);
    const span = width * Math.min(l.x, 1 - l.x) * 1.9;
    const accent = l.accent || "#75e2cf",
      ink = l.color || "#ffffff",
      bg = l.bg || "#080913c9";
    g.save();
    g.translate(l.x * width, l.y * height);
    g.globalAlpha = [
      "none",
      "karaoke",
      "bounce",
      "typewriter",
      "progress",
      "chart",
    ].includes(fx)
      ? 1
      : Math.min(enter, exit);
    if (fx === "markup") {
      drawBlock(g, l, s, span, enter, progress);
      g.restore();
      continue;
    }
    if (["lower", "slide", "social"].includes(fx))
      g.translate((enter - 1) * span * 0.6, 0);
    if (["kinetic", "logo"].includes(fx)) {
      const f = 0.45 + 0.55 * enter + 0.18 * Math.sin(Math.PI * enter);
      g.scale(f, f);
      if (fx === "logo") g.rotate((enter - 1) * 0.5);
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold " + s + "px " + (l.font || "sans-serif");
    const lines = l.text.split("\n"),
      allWords = l.text.trim().split(/\s+/).length;
    let wordIndex = 0,
      remaining = Math.ceil(progress * l.text.length);
    for (const [i, text] of lines.entries()) {
      const y = (i - (lines.length - 1) / 2) * s * 1.25;
      const measured = g.measureText(text).width,
        w = Math.min(span, measured) + s * 0.6;
      if (l.box || fx === "lower" || fx === "social") {
        g.fillStyle = bg;
        g.fillRect(-w / 2, y - s * 0.64, w, s * 1.28);
      }
      g.fillStyle = accent;
      g.strokeStyle = accent;
      g.lineWidth = s * 0.085;
      if (fx === "lower") g.fillRect(-w / 2, y - s * 0.64, s * 0.16, s * 1.28);
      if (fx === "social")
        g.fillRect(-w / 2, y + s * 0.64, w * enter, s * 0.08);
      if (fx === "progress") {
        g.fillStyle = "#ffffff55";
        g.fillRect(-w / 2, y + s * 0.7, w, s * 0.18);
        g.fillStyle = accent;
        g.fillRect(-w / 2, y + s * 0.7, w * progress, s * 0.18);
      }
      if (fx === "callout") {
        g.beginPath();
        g.moveTo(-w / 2, y + s * 0.55);
        g.lineTo(-w / 2 - s * enter, y + s * 1.6 * enter);
        g.stroke();
      }
      if (fx === "chart") {
        const values = l.values || [2, 4, 3, 6],
          max = Math.max(1, ...values),
          step = w / values.length;
        values.forEach((v, k) =>
          g.fillRect(
            -w / 2 + step * k,
            y - s * 0.75,
            step * 0.76,
            ((-3 * s * v) / max) * enter,
          ),
        );
      }
      if (fx === "logo" && l.path) {
        g.save();
        g.translate(-s, y - 2.8 * s);
        g.scale(s * 0.02, s * 0.02);
        g.fill(new Path2D(l.path));
        g.restore();
      }
      g.save();
      if (l.shadow) {
        g.shadowColor = "#000";
        g.shadowBlur = 0.15 * s;
        g.shadowOffsetY = 0.07 * s;
      }
      g.lineJoin = "round";
      g.strokeStyle = "#101010";
      function draw(t, x, y, color, max) {
        g.fillStyle = color;
        if (l.outline) g.strokeText(t, x, y, max);
        g.fillText(t, x, y, max);
      }
      if (fx === "karaoke" || fx === "bounce") {
        g.scale(Math.min(1, span / (measured || 1)), 1);
        g.textAlign = "left";
        let x = -measured / 2;
        for (const part of text.split(/(\s+)/)) {
          const hot = part.trim() && wordIndex++ === Math.floor(p * allWords);
          draw(
            part,
            x,
            y -
              (hot && fx === "bounce"
                ? Math.sin(Math.PI * ((p * allWords) % 1)) * s * 0.3
                : 0),
            hot ? accent : ink,
            measured || 1,
          );
          x += g.measureText(part).width;
        }
      } else {
        draw(
          fx === "typewriter" ? text.slice(0, Math.max(0, remaining)) : text,
          0,
          y,
          ink,
          span,
        );
        remaining -= text.length + 1;
      }
      g.restore();
    }
    g.restore();
  }
}
// Keep source times so the new clips still refer to the original media.
export function transcriptCut(clip, rows) {
  if (!rows.length) throw Error("Оставьте хотя бы одну фразу");
  return rows.map(({ from, to, text }) => {
    const start = Math.max(clip.start, from),
      end = Math.min(clip.end, to);
    if (!text.trim() || !(start < end))
      throw Error("Проверьте текст и границы фразы");
    return {
      ...copyClip(clip),
      start,
      end,
      titles: [
        {
          ...clip.titles.find((t) => t.from === from && t.to === to),
          text,
          from: start,
          to: end,
        },
      ],
      transition: "none",
    };
  });
}
