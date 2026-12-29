// Clean-room Luma HyperMotion composition schema inspired by the declarative
// frame-deterministic contract of HyperFrames (Apache-2.0). Never mounts HTML
// into the DOM or executes scripts.

export const ELEMENT_TYPES = new Set([
  "text",
  "shape",
  "svg",
  "chart",
  "caption",
  "code",
  "transition",
  "subcomp",
]);

export const EASE_MODES = [
  "linear",
  "smooth",
  "out",
  "inOut",
  "bounce",
  "spring",
];

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|transparent)$/i;
const PATH_RE = /^[Mm][\s\d.,AaCcEeHhLlMmQqSsTtVvZz+-]*$/;

export function isSafeColor(c) {
  return typeof c === "string" && COLOR_RE.test(c.trim());
}

export function evalEase(rawT, mode = "out") {
  const t = Math.max(0, Math.min(1, Number.isFinite(rawT) ? rawT : 0));
  switch (mode) {
    case "linear":
      return t;
    case "smooth":
      return t * t * (3 - 2 * t);
    case "inOut":
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case "bounce": {
      const n1 = 7.5625,
        d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t - 1.5 / d1) ** 2 + 0.75;
      if (t < 2.5 / d1) return n1 * (t - 2.25 / d1) ** 2 + 0.9375;
      return n1 * (t - 2.625 / d1) ** 2 + 0.984375;
    }
    case "spring": {
      if (t === 0 || t === 1) return t;
      const omega = 14,
        zeta = 0.62;
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      return (
        1 -
        Math.exp(-zeta * omega * t) *
          (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t))
      );
    }
    case "out":
    default:
      return 1 - (1 - t) ** 3;
  }
}

export function evalProperty(el, prop, localTime, fallback = 0) {
  const kf = el.keyframes?.[prop];
  if (!Array.isArray(kf) || !kf.length) {
    return Number.isFinite(el[prop]) ? el[prop] : fallback;
  }
  const sorted = kf
    .filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);
  if (!sorted.length) return Number.isFinite(el[prop]) ? el[prop] : fallback;
  if (localTime <= sorted[0].t) return sorted[0].v;
  if (localTime >= sorted.at(-1).t) return sorted.at(-1).v;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i],
      b = sorted[i + 1];
    if (localTime >= a.t && localTime <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const e = evalEase((localTime - a.t) / span, b.ease || el.ease || "out");
      return a.v + (b.v - a.v) * e;
    }
  }
  return sorted.at(-1).v;
}

export function resolveVars(text, vars = {}) {
  return String(text ?? "").replace(/\{\{([\w.-]+)\}\}/g, (_, k) =>
    Object.hasOwn(vars, k) ? String(vars[k]) : "{{" + k + "}}",
  );
}

export function normalizeComposition(raw) {
  const comp = raw && typeof raw === "object" ? structuredClone(raw) : {};
  return {
    id: String(comp.id || "scene_" + Math.random().toString(36).slice(2, 8)).slice(0, 64),
    name: String(comp.name || "Новая сцена").slice(0, 80),
    category: String(comp.category || "Титры").slice(0, 40),
    width: Math.max(160, Math.min(3840, Math.round(Number(comp.width) || 1280))),
    height: Math.max(160, Math.min(3840, Math.round(Number(comp.height) || 720))),
    fps: [24, 25, 30, 50, 60].includes(Number(comp.fps)) ? Number(comp.fps) : 30,
    duration: Math.max(0.2, Math.min(120, Number(comp.duration) || 4)),
    background: isSafeColor(comp.background) ? comp.background : "transparent",
    variables:
      comp.variables && typeof comp.variables === "object"
        ? Object.fromEntries(
            Object.entries(comp.variables)
              .slice(0, 32)
              .map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 400)]),
          )
        : {},
    camera: comp.camera && typeof comp.camera === "object" ? comp.camera : undefined,
    elements: Array.isArray(comp.elements) ? comp.elements.slice(0, 80) : [],
    subCompositions:
      comp.subCompositions && typeof comp.subCompositions === "object"
        ? comp.subCompositions
        : {},
  };
}

export function validateComposition(comp, depth = 0) {
  if (depth > 4) return { ok: false, error: "Слишком глубокая вложенность subcomp (макс. 4)" };
  if (!comp || typeof comp !== "object") return { ok: false, error: "Композиция не является объектом" };
  if (!Array.isArray(comp.elements)) return { ok: false, error: "Отсутствует массив elements" };
  if (comp.elements.length > 80) return { ok: false, error: "Превышен лимит 80 элементов на сцену" };
  const dur = Number(comp.duration);
  if (!Number.isFinite(dur) || dur < 0.2 || dur > 120)
    return { ok: false, error: "Длительность должна быть от 0.2 до 120 с" };
  for (const el of comp.elements) {
    if (!el || !ELEMENT_TYPES.has(el.type))
      return { ok: false, error: "Неизвестный тип элемента: " + String(el?.type) };
    if (el.color && !isSafeColor(el.color))
      return { ok: false, error: "Небезопасный цвет элемента: " + el.id };
    if (el.bg && !isSafeColor(el.bg))
      return { ok: false, error: "Небезопасный фон элемента: " + el.id };
    if (el.type === "svg" && el.path && (el.path.length > 8192 || !PATH_RE.test(el.path)))
      return { ok: false, error: "Недопустимый SVG path в " + (el.id || "svg") };
    if (el.type === "subcomp" && el.refId) {
      const sub = comp.subCompositions?.[el.refId];
      if (!sub) return { ok: false, error: "Не найдена подкомпозиция: " + el.refId };
      const res = validateComposition(sub, depth + 1);
      if (!res.ok) return res;
    }
  }
  return { ok: true };
}

export function lintComposition(comp) {
  const issues = [];
  const val = validateComposition(comp);
  if (!val.ok) {
    issues.push({ level: "error", message: val.error });
    return issues;
  }
  if (!comp.elements.length) {
    issues.push({ level: "warn", message: "Сцена пуста — добавьте хотя бы один слой" });
  }
  const seenIds = new Set();
  for (const el of comp.elements) {
    if (!el.id) {
      issues.push({ level: "warn", message: "Элемент без id (" + el.type + ")" });
    } else if (seenIds.has(el.id)) {
      issues.push({ level: "error", message: "Повторяющийся id: " + el.id, elementId: el.id });
    } else {
      seenIds.add(el.id);
    }
    const start = Number(el.start ?? 0);
    const dur = Number(el.duration ?? comp.duration);
    if (start >= comp.duration) {
      issues.push({
        level: "warn",
        message: `Слой «${el.name || el.id}» начинается после окончания сцены`,
        elementId: el.id,
      });
    }
    if (dur <= 0) {
      issues.push({
        level: "error",
        message: `Нулевая длительность слоя «${el.name || el.id}»`,
        elementId: el.id,
      });
    }
    if (el.type === "chart" && (!Array.isArray(el.values) || !el.values.length)) {
      issues.push({
        level: "warn",
        message: `График «${el.name || el.id}» без данных values`,
        elementId: el.id,
      });
    }
    if (el.type === "svg" && !el.path) {
      issues.push({
        level: "warn",
        message: `SVG «${el.name || el.id}» без атрибута path`,
        elementId: el.id,
      });
    }
    if (el.type === "text" && el.x != null && (el.x < -0.2 || el.x > 1.2)) {
      issues.push({
        level: "warn",
        message: `Текст «${el.name || el.id}» может выйти за кадр`,
        elementId: el.id,
      });
    }
  }
  return issues;
}

function escapeXml(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c],
  );
}

export function toHyperHTML(comp) {
  const c = normalizeComposition(comp);
  const vars = Object.entries(c.variables)
    .map(([k, v]) => ` data-var-${escapeXml(k)}="${escapeXml(v)}"`)
    .join("");
  const items = c.elements
    .map((el) => {
      const attrs = [
        `class="clip"`,
        `id="${escapeXml(el.id || "el")}"`,
        `data-type="${escapeXml(el.type)}"`,
        `data-start="${Number(el.start ?? 0).toFixed(2)}"`,
        `data-duration="${Number(el.duration ?? c.duration).toFixed(2)}"`,
        `data-track-index="${Number(el.track ?? 0)}"`,
        `data-x="${Number(el.x ?? 0.5).toFixed(3)}"`,
        `data-y="${Number(el.y ?? 0.5).toFixed(3)}"`,
        el.color ? `data-color="${escapeXml(el.color)}"` : "",
        el.bg ? `data-bg="${escapeXml(el.bg)}"` : "",
        el.accent ? `data-accent="${escapeXml(el.accent)}"` : "",
        el.anim ? `data-motion="${escapeXml(el.anim)}"` : "",
        el.ease ? `data-ease="${escapeXml(el.ease)}"` : "",
        el.chartKind ? `data-chart="${escapeXml(el.chartKind)}"` : "",
        el.values ? `data-values="${escapeXml(el.values.join(","))}"` : "",
        el.labels ? `data-labels="${escapeXml(el.labels.join(","))}"` : "",
        el.shape ? `data-shape="${escapeXml(el.shape)}"` : "",
        el.size != null ? `data-size="${Number(el.size).toFixed(3)}"` : "",
        el.w != null ? `data-w="${Number(el.w).toFixed(3)}"` : "",
        el.h != null ? `data-h="${Number(el.h).toFixed(3)}"` : "",
        el.beatSync ? `data-beat-sync="1"` : "",
      ]
        .filter(Boolean)
        .join(" ");
      if (el.type === "svg") {
        return `  <div ${attrs}><svg viewBox="0 0 100 100"><path d="${escapeXml(el.path || "")}" /></svg></div>`;
      }
      return `  <div ${attrs}>${escapeXml(el.text || el.code || el.name || "")}</div>`;
    })
    .join("\n");
  return `<div data-composition-id="${escapeXml(c.id)}" data-name="${escapeXml(c.name)}" data-width="${c.width}" data-height="${c.height}" data-fps="${c.fps}" data-duration="${c.duration}" data-background="${escapeXml(c.background)}"${vars}>\n${items}\n</div>`;
}

function attrMap(tagAttrs) {
  const map = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tagAttrs))) {
    map[m[1]] = m[2] ?? m[3] ?? "";
  }
  return map;
}

function unescXml(s) {
  return String(s ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// Safe regex-free/DOMParser-independent parser that works identically in Node.js
// unit tests and WebViews without ever touching document DOM or executing JS.
export function parseHyperHTML(source) {
  if (typeof source !== "string" || source.length > 65536)
    throw Error("Разметка HyperMotion превышает 64 КиБ");
  if (/<\s*script|<!|on\w+\s*=|javascript:/i.test(source))
    throw Error("Запрещённые теги или скрипты в HyperMotion-разметке");
  const rootMatch = source.match(/<div\b([^>]*data-composition-id=[^>]*)>([\s\S]*)<\/div>\s*$/i);
  if (!rootMatch) throw Error("Ожидается корневой <div data-composition-id=\"...\">");
  const ra = attrMap(rootMatch[1]);
  const variables = {};
  for (const [k, v] of Object.entries(ra)) {
    if (k.startsWith("data-var-")) variables[k.slice(9)] = unescXml(v);
  }
  const body = rootMatch[2];
  const elements = [];
  const itemRe = /<div\b([^>]*)>([\s\S]*?)<\/div>/gi;
  let m;
  let idx = 0;
  while ((m = itemRe.exec(body)) && elements.length < 80) {
    const a = attrMap(m[1]);
    const inner = m[2];
    const type = ELEMENT_TYPES.has(a["data-type"]) ? a["data-type"] : "text";
    const el = {
      id: a.id || "el_" + ++idx,
      name: a["data-name"] || a.id || "Слой " + idx,
      type,
      start: Number(a["data-start"]) || 0,
      duration: Number(a["data-duration"]) || Number(ra["data-duration"]) || 4,
      track: Number(a["data-track-index"]) || 0,
      x: a["data-x"] != null ? Number(a["data-x"]) : 0.5,
      y: a["data-y"] != null ? Number(a["data-y"]) : 0.5,
      color: isSafeColor(a["data-color"]) ? a["data-color"] : "#ffffff",
      bg: isSafeColor(a["data-bg"]) ? a["data-bg"] : undefined,
      accent: isSafeColor(a["data-accent"]) ? a["data-accent"] : "#38bdf8",
      anim: a["data-motion"] || "rise",
      ease: EASE_MODES.includes(a["data-ease"]) ? a["data-ease"] : "out",
      beatSync: a["data-beat-sync"] === "1",
    };
    if (a["data-size"] != null) el.size = Number(a["data-size"]);
    if (a["data-w"] != null) el.w = Number(a["data-w"]);
    if (a["data-h"] != null) el.h = Number(a["data-h"]);
    if (type === "svg") {
      const pm = inner.match(/<path\b([^>]*)\/?\s*>/i);
      const pa = pm ? attrMap(pm[1]) : {};
      el.path = unescXml(pa.d || "M50 5 L95 95 L5 95 Z");
    } else if (type === "chart") {
      el.chartKind = a["data-chart"] || "bar";
      el.values = (a["data-values"] || "25,60,42,88")
        .split(",")
        .map(Number)
        .filter(Number.isFinite);
      el.labels = (a["data-labels"] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      el.text = unescXml(inner.replace(/<[^>]*>/g, "").trim());
    } else if (type === "shape") {
      el.shape = a["data-shape"] || "rect";
      el.text = unescXml(inner.replace(/<[^>]*>/g, "").trim());
    } else if (type === "code") {
      el.code = unescXml(inner.replace(/<[^>]*>/g, ""));
    } else {
      el.text = unescXml(inner.replace(/<[^>]*>/g, "").trim());
    }
    elements.push(el);
  }
  const comp = normalizeComposition({
    id: unescXml(ra["data-composition-id"]),
    name: unescXml(ra["data-name"] || ra["data-composition-id"]),
    width: Number(ra["data-width"]) || 1280,
    height: Number(ra["data-height"]) || 720,
    fps: Number(ra["data-fps"]) || 30,
    duration: Number(ra["data-duration"]) || 4,
    background: ra["data-background"] || "transparent",
    variables,
    elements,
  });
  const check = validateComposition(comp);
  if (!check.ok) throw Error(check.error);
  return comp;
}
