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
  pop: "Упругий поп",
  glow: "Неоновое свечение",
  wave: "Волна символов",
  blurReveal: "Из размытия",
  glitchText: "Глитч-эффект",
  splitWord: "Раздвижка слов",
  neonPulse: "Пульс неона",
  rise: "Плавный подъём",
};

export const TEXT_FONTS = [
  { id: "system-ui, sans-serif", label: "Системный Sans" },
  { id: "'Montserrat', 'Trebuchet MS', sans-serif", label: "Геометрический" },
  { id: "Georgia, 'Times New Roman', serif", label: "Кино Serif" },
  { id: "ui-monospace, 'Cascadia Mono', monospace", label: "Моноширинный" },
  { id: "'Arial Black', Impact, sans-serif", label: "Плакатный Bold" },
  { id: "'Segoe Script', 'Comic Sans MS', cursive", label: "Рукописный" },
];

export const TEXT_PRESETS = [
  {
    id: "cinema",
    name: "Кино титр",
    style: {
      font: "Georgia, 'Times New Roman', serif",
      color: "#f8fafc",
      accent: "#e2e8f0",
      bg: "#000000",
      bgAlpha: 0,
      bgRadius: 0,
      box: false,
      shadow: true,
      shadowColor: "rgba(0,0,0,0.85)",
      shadowBlur: 0.25,
      outline: false,
      letterSpacing: 0.14,
      uppercase: true,
      fx: "rise",
      ease: "smooth",
    },
  },
  {
    id: "neon",
    name: "Неон Кибер",
    style: {
      font: "'Montserrat', 'Trebuchet MS', sans-serif",
      color: "#e0f2fe",
      accent: "#38bdf8",
      bg: "#090d1f",
      bgAlpha: 0.72,
      bgRadius: 0.35,
      box: true,
      shadow: true,
      shadowColor: "#ec4899",
      shadowBlur: 0.55,
      outline: true,
      strokeColor: "#0ea5e9",
      strokeWidth: 0.04,
      letterSpacing: 0.06,
      uppercase: true,
      fx: "neonPulse",
      ease: "out",
    },
  },
  {
    id: "youtube",
    name: "YouTube Болд",
    style: {
      font: "'Arial Black', Impact, sans-serif",
      color: "#facc15",
      accent: "#ffffff",
      bg: "#000000",
      bgAlpha: 0,
      bgRadius: 0,
      box: false,
      shadow: true,
      shadowColor: "rgba(0,0,0,0.95)",
      shadowBlur: 0.22,
      outline: true,
      strokeColor: "#000000",
      strokeWidth: 0.14,
      letterSpacing: 0.02,
      uppercase: true,
      fx: "pop",
      ease: "out",
    },
  },
  {
    id: "glass",
    name: "Стекло Минимал",
    style: {
      font: "system-ui, sans-serif",
      color: "#ffffff",
      accent: "#79e8d4",
      bg: "#1e293b",
      bgAlpha: 0.58,
      bgRadius: 0.42,
      box: true,
      shadow: true,
      shadowColor: "rgba(0,0,0,0.35)",
      shadowBlur: 0.2,
      outline: false,
      letterSpacing: 0.02,
      uppercase: false,
      fx: "blurReveal",
      ease: "smooth",
    },
  },
  {
    id: "magazine",
    name: "Журнал",
    style: {
      font: "Georgia, 'Times New Roman', serif",
      color: "#fefce8",
      accent: "#f59e0b",
      bg: "#0f172a",
      bgAlpha: 0.42,
      bgRadius: 0.08,
      box: true,
      shadow: false,
      outline: false,
      letterSpacing: 0.05,
      uppercase: false,
      fx: "lower",
      ease: "out",
    },
  },
  {
    id: "news",
    name: "Новость / Плашка",
    style: {
      font: "system-ui, sans-serif",
      color: "#ffffff",
      accent: "#ef4444",
      bg: "#b91c1c",
      bgAlpha: 0.94,
      bgRadius: 0.14,
      box: true,
      shadow: true,
      shadowColor: "rgba(0,0,0,0.45)",
      shadowBlur: 0.14,
      outline: false,
      letterSpacing: 0.04,
      uppercase: true,
      fx: "slide",
      ease: "out",
    },
  },
  {
    id: "meme",
    name: "Мем / Контур",
    style: {
      font: "'Arial Black', Impact, sans-serif",
      color: "#ffffff",
      accent: "#ffffff",
      bg: "#000000",
      bgAlpha: 0,
      bgRadius: 0,
      box: false,
      shadow: false,
      outline: true,
      strokeColor: "#000000",
      strokeWidth: 0.16,
      letterSpacing: 0.03,
      uppercase: true,
      fx: "none",
      ease: "out",
    },
  },
  {
    id: "cinemaSub",
    name: "Субтитры Кино",
    style: {
      font: "system-ui, sans-serif",
      color: "#f8fafc",
      accent: "#75e2cf",
      bg: "#020617",
      bgAlpha: 0.78,
      bgRadius: 0.24,
      box: true,
      shadow: false,
      outline: false,
      letterSpacing: 0.01,
      uppercase: false,
      fx: "karaoke",
      ease: "smooth",
    },
  },
  {
    id: "comic",
    name: "Комикс",
    style: {
      font: "'Segoe Script', 'Comic Sans MS', cursive",
      color: "#111827",
      accent: "#f97316",
      bg: "#fde047",
      bgAlpha: 1,
      bgRadius: 0.28,
      box: true,
      shadow: true,
      shadowColor: "#000000",
      shadowBlur: 0,
      outline: true,
      strokeColor: "#ffffff",
      strokeWidth: 0.04,
      letterSpacing: 0.02,
      uppercase: true,
      fx: "wave",
      ease: "out",
    },
  },
  {
    id: "gold",
    name: "Золотой градиент",
    style: {
      font: "Georgia, 'Times New Roman', serif",
      color: "#fde68a",
      accent: "#f59e0b",
      gradient: ["#fef3c7", "#f59e0b", "#b45309"],
      bg: "#000000",
      bgAlpha: 0,
      bgRadius: 0,
      box: false,
      shadow: true,
      shadowColor: "rgba(0,0,0,0.8)",
      shadowBlur: 0.25,
      outline: true,
      strokeColor: "#451a03",
      strokeWidth: 0.08,
      letterSpacing: 0.09,
      uppercase: true,
      fx: "glow",
      ease: "smooth",
    },
  },
];

export function textPresetById(id) {
  return TEXT_PRESETS.find((p) => p.id === id) || null;
}

function roundRectPath(g, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function hexWithAlpha(color, alpha) {
  if (!color || alpha == null) return color || "rgba(8,9,19,0.78)";
  if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }
  return color;
}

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
    const presetStyle = l.preset ? textPresetById(l.preset)?.style : null;
    const style = presetStyle ? { ...presetStyle, ...l } : l;
    const s = Math.round(Math.min(width, height) * (style.size || 0.065)),
      fx = style.fx || "none",
      p = Math.max(0, Math.min(1, (at - l.from) / Math.max(0.01, l.to - l.from)));
    const progress = ease(p, style.ease),
      enter = ease(Math.min(1, p * 4), style.ease),
      exit = ease(Math.min(1, (1 - p) * 6), style.ease);
    const span = width * Math.min(style.x ?? 0.5, 1 - (style.x ?? 0.5)) * 1.9;
    const accent = style.accent || "#75e2cf",
      ink = style.color || "#ffffff",
      bgRaw = style.bg || "#080913",
      bg = style.bgAlpha != null ? hexWithAlpha(bgRaw, style.bgAlpha) : style.bg || "#080913c9";
    const fontFamily = style.font || "sans-serif";
    const rawText = String(l.text ?? "");
    const displayText = style.uppercase ? rawText.toUpperCase() : rawText;

    g.save();
    g.translate((style.x ?? 0.5) * width, (style.y ?? 0.5) * height);
    g.globalAlpha = [
      "none",
      "karaoke",
      "bounce",
      "typewriter",
      "progress",
      "chart",
      "wave",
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
    if (fx === "rise") {
      g.translate(0, (1 - enter) * s * 0.9);
    }
    if (fx === "blurReveal" && "filter" in g) {
      const blurPx = Math.round((1 - Math.min(enter, exit)) * 12);
      if (blurPx > 0) g.filter = `blur(${blurPx}px)`;
    }
    if (["kinetic", "logo", "pop"].includes(fx)) {
      const overshoot =
        fx === "pop"
          ? 0.25 + 0.75 * enter + 0.28 * Math.sin(Math.PI * enter)
          : 0.45 + 0.55 * enter + 0.18 * Math.sin(Math.PI * enter);
      g.scale(overshoot, overshoot);
      if (fx === "logo") g.rotate((enter - 1) * 0.5);
    }
    if (fx === "glitchText") {
      const burst = Math.sin(p * 62) > 0.78 ? 1 : 0;
      if (burst) g.translate(Math.sin(p * 190) * s * 0.12, 0);
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold " + s + "px " + fontFamily;
    if ("letterSpacing" in g && style.letterSpacing) {
      g.letterSpacing = (style.letterSpacing * s).toFixed(1) + "px";
    }
    const lines = displayText.split("\n"),
      allWords = displayText.trim().split(/\s+/).filter(Boolean).length || 1;
    let wordIndex = 0,
      remaining = Math.ceil(progress * displayText.length);
    for (const [i, text] of lines.entries()) {
      const y = (i - (lines.length - 1) / 2) * s * 1.28;
      const measured = g.measureText(text).width,
        w = Math.min(span, measured) + s * 0.72,
        bh = s * 1.36;
      const showBox =
        (style.box && (style.bgAlpha ?? 1) > 0) ||
        fx === "lower" ||
        fx === "social";
      if (showBox) {
        g.fillStyle = bg;
        const radius = (style.bgRadius ?? 0.18) * s;
        if (radius > 0) {
          roundRectPath(g, -w / 2, y - bh / 2, w, bh, radius);
          g.fill();
        } else {
          g.fillRect(-w / 2, y - bh / 2, w, bh);
        }
      }
      g.fillStyle = accent;
      g.strokeStyle = accent;
      g.lineWidth = s * (style.strokeWidth ?? 0.085);
      if (fx === "lower") g.fillRect(-w / 2, y - bh / 2, s * 0.16, bh);
      if (fx === "social")
        g.fillRect(-w / 2, y + bh / 2, w * enter, s * 0.09);
      if (fx === "progress") {
        g.fillStyle = "#ffffff55";
        g.fillRect(-w / 2, y + s * 0.74, w, s * 0.18);
        g.fillStyle = accent;
        g.fillRect(-w / 2, y + s * 0.74, w * progress, s * 0.18);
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
      if (style.shadow || fx === "glow" || fx === "neonPulse") {
        const pulse =
          fx === "neonPulse"
            ? 0.65 + 0.55 * (0.5 + 0.5 * Math.sin(p * Math.PI * 6))
            : 1;
        g.shadowColor =
          fx === "glow" || fx === "neonPulse"
            ? style.shadowColor || accent
            : style.shadowColor || "#000000";
        g.shadowBlur = (style.shadowBlur ?? (fx === "glow" ? 0.45 : 0.15)) * s * pulse;
        g.shadowOffsetY = fx === "glow" || fx === "neonPulse" ? 0 : 0.07 * s;
        if (style.shadowBlur === 0) g.shadowOffsetX = 0.07 * s;
      }
      g.lineJoin = "round";
      g.strokeStyle = style.strokeColor || "#101010";
      g.lineWidth = s * (style.strokeWidth ?? 0.09);

      const fillForText = (baseColor) => {
        if (Array.isArray(style.gradient) && style.gradient.length >= 2) {
          const grad = g.createLinearGradient(0, y - s * 0.6, 0, y + s * 0.6);
          style.gradient.forEach((col, gi) =>
            grad.addColorStop(gi / (style.gradient.length - 1), col),
          );
          return grad;
        }
        return baseColor;
      };

      const draw = (t, x, yy, color, max) => {
        if (fx === "glitchText" && Math.sin(p * 62) > 0.72) {
          g.fillStyle = "rgba(0,255,255,0.75)";
          g.fillText(t, x - s * 0.08, yy, max);
          g.fillStyle = "rgba(255,0,128,0.75)";
          g.fillText(t, x + s * 0.08, yy, max);
        }
        g.fillStyle = fillForText(color);
        if (style.outline) g.strokeText(t, x, yy, max);
        g.fillText(t, x, yy, max);
      };

      if (fx === "karaoke" || fx === "bounce" || fx === "splitWord") {
        g.scale(Math.min(1, span / (measured || 1)), 1);
        g.textAlign = "left";
        let x = -measured / 2;
        const spread = fx === "splitWord" ? (1 - enter) * s * 0.75 : 0;
        const parts = text.split(/(\s+)/);
        const midIdx = parts.length / 2;
        for (const [pi, part] of parts.entries()) {
          const hot = part.trim() && wordIndex++ === Math.floor(p * allWords);
          const dx = fx === "splitWord" ? (pi - midIdx) * spread * 0.25 : 0;
          draw(
            part,
            x + dx,
            y -
              (hot && fx === "bounce"
                ? Math.sin(Math.PI * ((p * allWords) % 1)) * s * 0.3
                : 0),
            hot ? accent : ink,
            measured || 1,
          );
          x += g.measureText(part).width;
        }
      } else if (fx === "wave") {
        g.scale(Math.min(1, span / (measured || 1)), 1);
        g.textAlign = "left";
        let x = -measured / 2;
        for (let ci = 0; ci < text.length; ci++) {
          const ch = text[ci];
          const dy = Math.sin(p * Math.PI * 6 + ci * 0.65) * s * 0.16;
          draw(ch, x, y + dy, ink, measured || 1);
          x += g.measureText(ch).width;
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
