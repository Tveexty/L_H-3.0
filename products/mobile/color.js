import { drawGrade } from "./grade-gpu.js";
// One scene-referred RGB transform, sampled by both preview and FFmpeg.
export const controls = {
  light: "Свет",
  contrast: "Контраст",
  exposure: "Экспозиция",
  brightness: "Яркость",
  highlights: "Света",
  shadows: "Тени",
  whites: "Белые",
  blacks: "Чёрные",
  saturation: "Насыщенность",
  vibrance: "Сочность",
  temperature: "Температура",
  tint: "Оттенок",
  sharpen: "Резкость",
  clarity: "Чёткость",
  vignette: "Виньетка",
  grain: "Зерно",
  fadeFilm: "Матовость",
  negative: "Инверсия",
  sepia: "Сепия",
  solarize: "Соляризация",
  posterize: "Постеризация",
};
export const presets = {
  Негатив: { negative: 100 },
  Медь: { sepia: 85, contrast: 22, grain: 14 },
  "Поп-арт": { posterize: 86, saturation: 58, contrast: 40 },
  Солярис: { solarize: 90, vibrance: 40 },
  "Синий час": { temperature: -42, shadows: 20, tint: 18, brightness: -9 },
  Закат: { temperature: 43, highlights: -21, shadows: 16, tint: 21 },
  Ретро: { fadeFilm: 26, sepia: 42, grain: 30, vignette: 26 },
  Север: { temperature: -23, saturation: -36, contrast: 31 },
  Неон: {
    tint: 40,
    temperature: -24,
    contrast: 35,
    saturation: 26,
    blacks: -18,
  },
  Газета: { saturation: -100, contrast: 80, posterize: 77, grain: 19 },
  Cinematic: {
    contrast: 24,
    highlights: -26,
    shadows: 18,
    saturation: -18,
    temperature: -12,
    vignette: 18,
  },
  "Warm Film": { temperature: 32, fadeFilm: 20, grain: 15, saturation: 9 },
  "Teal & Orange": {
    wheels: [
      [-22, 9, 16],
      [0, 0, 0],
      [22, 9, -13],
    ],
    contrast: 14,
    vibrance: 18,
  },
  Matte: { fadeFilm: 44, contrast: -12, saturation: -15 },
  "B&W High Contrast": { saturation: -100, contrast: 55 },
  Vivid: { vibrance: 40, contrast: 15, saturation: 12 },
  "HDR Look": {
    highlights: -45,
    shadows: 42,
    clarity: 28,
    vibrance: 16,
    whites: 14,
  },
};
export const bands = [0, 30, 60, 120, 180, 240, 275, 320];
export const secondaryCurveKeys = [
  "hueVsHue",
  "hueVsSat",
  "hueVsLum",
  "lumVsSat",
];
export const toneKeys = ["contrastPivot", "contrastMid", "contrastGuard"];
export const gradeKeys = [
  ...Object.keys(controls),
  ...toneKeys,
  "hsl",
  "curves",
  "wheels",
  ...secondaryCurveKeys,
  "lut",
  "lutStrength",
];
export const clamp = (x) => Math.max(0, Math.min(1, x));
const unit = (x) =>
  Number.isFinite(x) ? Math.max(-1, Math.min(1, x / 100)) : 0;

// Shared monotonic tone curve used identically by CPU preview, WebGL GPU LUT,
// and exported FFmpeg .cube 3D LUT. Reduces exactly to the 1.6.2 S-curve when
// pivot/mid/guard are neutral.
export function toneCurve(settings = {}) {
  const amount =
    unit(settings.contrast) + (settings.filter === "contrast" ? 0.24 : 0);
  const center = Math.max(0.2, Math.min(0.8, 0.5 + unit(settings.contrastPivot)));
  const mid = unit(settings.contrastMid);
  const guard = Math.max(0, unit(settings.contrastGuard));
  if (center === 0.5 && !mid && !guard) {
    return (x) => clamp(x + amount * (2 * x - 1) * x * (1 - x) * 0.75);
  }
  const shift = (x) => {
    const span = x > center ? 1 - center : center;
    const z = span > 0 ? (x - center) / span : 0;
    const weight = 1 - z * z;
    const power = 0.75 * amount + 0.74 * mid * weight * weight;
    return z * x * (1 - x) * power * (1 - guard * z * z);
  };
  let limit = 1;
  for (const span of [-center, 1 - center]) {
    const dx = span / 128;
    let previous = 0;
    for (let n = 1; n <= 128; n++) {
      const value = shift(center + n * dx);
      limit = Math.max(limit, (previous - value) / dx / 0.96);
      previous = value;
    }
  }
  return (x) => clamp(x + shift(x) / limit);
}

export function toneStats(source) {
  if (!source) return null;
  let pixels = null;
  if (source.data && source.width && source.height) {
    pixels = source.data;
  } else if (typeof document !== "undefined") {
    const isVideo =
      typeof HTMLVideoElement !== "undefined" &&
      source instanceof HTMLVideoElement;
    if (isVideo && (!source.videoWidth || source.readyState < 2)) return null;
    if (!isVideo && !(source.width > 0 && source.height > 0)) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 72;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    try {
      ctx.drawImage(source, 0, 0, 128, 72);
      pixels = ctx.getImageData(0, 0, 128, 72).data;
    } catch {
      return null;
    }
  } else {
    return null;
  }
  const hist = new Uint32Array(128);
  const totalPx = pixels.length / 4;
  for (let j = 0; j < pixels.length; j += 4) {
    const y = 0.2126 * pixels[j] + 0.7152 * pixels[j + 1] + 0.0722 * pixels[j + 2];
    hist[Math.min(127, Math.floor(y * 0.5))]++;
  }
  const percentile = (q) => {
    let n = 0;
    for (let j = 0; j < 128; j++) {
      if ((n += hist[j]) >= q * totalPx) return j / 127;
    }
    return 1;
  };
  return {
    hist,
    dark: percentile(0.035),
    gray: percentile(0.5),
    white: percentile(0.965),
  };
}

export function toneAuto(stats) {
  if (!stats) return null;
  const { dark, gray, white } = stats;
  const gap = white - dark;
  if (!Number.isFinite(gap) || gap < 0.03) return null;
  const bound = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  return [
    bound((0.79 - gap) * 155, -22, 78),
    bound((gray - 0.5) * 48, -16, 16),
    bound((0.8 - gap) * 83, 0, 36),
    bound(30 + Math.max(0, white - 0.88, 0.1 - dark) * 340, 30, 90),
  ];
}

function hasNonZero(v) {
  if (!v) return false;
  if (typeof v === "number") return v !== 0 && Number.isFinite(v);
  if (Array.isArray(v)) {
    if (!v.length) return false;
    // Spline curve points [[x,y], ...] are neutral when every y equals x.
    if (
      Array.isArray(v[0]) &&
      v[0].length === 2 &&
      typeof v[0][0] === "number"
    ) {
      return v.some(
        (pt) =>
          Array.isArray(pt) &&
          Number.isFinite(pt[0]) &&
          Number.isFinite(pt[1]) &&
          Math.abs(pt[1] - pt[0]) > 1e-4,
      );
    }
    return v.some(hasNonZero);
  }
  return true;
}

export function parseCube(text) {
  let size = 0;
  const values = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.split("#")[0].trim();
    if (!line || line.startsWith("TITLE")) continue;
    if (
      /^DOMAIN_(MIN 0(\.0+)? 0(\.0+)? 0(\.0+)?|MAX 1(\.0+)? 1(\.0+)? 1(\.0+)?)$/.test(
        line,
      )
    )
      continue;
    if (line.startsWith("LUT_3D_SIZE ")) {
      size = Number(line.slice(12));
      continue;
    }
    const row = line.split(/\s+/).map(Number);
    if (
      row.length !== 3 ||
      !row.every(Number.isFinite) ||
      values.length >= 65 ** 3 * 3
    )
      throw Error("Нужна RGB-таблица .cube, диапазон 0–1");
    values.push(...row);
  }
  if (
    !Number.isInteger(size) ||
    size < 2 ||
    size > 65 ||
    values.length !== 3 * size ** 3
  )
    throw Error("Неверный размер LUT (2–65)");
  return { size, values };
}

// Red is the fastest moving index in IRIDAS .cube.
export function sample({ size: n, values: v }, r, g, b, out) {
  r = clamp(r) * (n - 1);
  g = clamp(g) * (n - 1);
  b = clamp(b) * (n - 1);
  const i = Math.min(r | 0, n - 2),
    j = Math.min(g | 0, n - 2),
    k = Math.min(b | 0, n - 2);
  r -= i;
  g -= j;
  b -= k;
  const start = 3 * (i + n * (j + n * k)),
    row = n * 3,
    plane = n * row;
  for (let a = start; a < start + 3; a++) {
    const d = a + plane;
    out[a - start] =
      ((v[a] * (1 - r) + v[a + 3] * r) * (1 - g) +
        (v[a + row] * (1 - r) + v[a + row + 3] * r) * g) *
        (1 - b) +
      ((v[d] * (1 - r) + v[d + 3] * r) * (1 - g) +
        (v[d + row] * (1 - r) + v[d + row + 3] * r) * g) *
        b;
  }
  return out;
}

function rgbToHsl(r, g, b) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    delta = hi - lo,
    l = (hi + lo) / 2;
  if (!delta) return [0, 0, l];
  const h =
    (60 *
      (hi === r
        ? (g - b) / delta
        : hi === g
          ? 2 + (b - r) / delta
          : 4 + (r - g) / delta) +
      360) %
    360;
  const s = delta / (1 - Math.abs(2 * l - 1));
  return [h, s, l];
}

function hslToRgb(h, s, l, rgb) {
  for (let c = 0; c < 3; c++) {
    const k = ([0, 8, 4][c] + h / 30 + 12) % 12;
    rgb[c] = clamp(
      l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)),
    );
  }
}

function sampleCyclicCurve(x, arr) {
  if (!arr?.length) return 0;
  const n = arr.length;
  const p = (((x % 1) + 1) % 1) * n;
  const i = Math.floor(p) % n,
    j = (i + 1) % n,
    t = p - Math.floor(p);
  return unit(arr[i]) * (1 - t) + unit(arr[j]) * t;
}

function sampleLinearCurve(x, arr) {
  if (!arr?.length) return 0;
  if (arr.length === 1) return unit(arr[0]);
  const p = clamp(x) * (arr.length - 1);
  const i = Math.min(arr.length - 2, Math.floor(p)),
    t = p - i;
  return unit(arr[i]) * (1 - t) + unit(arr[i + 1]) * t;
}

function adjustHsl(rgb, bins, grade) {
  let [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const hasHsl = bins && hasNonZero(bins);
  const hvh = grade?.hueVsHue,
    hvs = grade?.hueVsSat,
    hvl = grade?.hueVsLum,
    lvs = grade?.lumVsSat;
  const hasSec =
    hasNonZero(hvh) || hasNonZero(hvs) || hasNonZero(hvl) || hasNonZero(lvs);
  if (!hasHsl && !hasSec) return;
  if (s === 0 && !hasNonZero(lvs)) return;
  if (hasHsl && s > 0) {
    const i = bands.reduce((a, x, j) => (x <= h ? j : a), 0),
      j = (i + 1) % bands.length,
      t = (h - bands[i]) / ((bands[j] || 360) - bands[i]);
    const factor = (k) => unit(bins[i]?.[k]) * (1 - t) + unit(bins[j]?.[k]) * t;
    h += 60 * factor(0);
    l = clamp(l + 0.4 * factor(2));
    s = clamp(s * (1 + factor(1)));
  }
  if (hasSec) {
    const hn = (((h % 360) + 360) % 360) / 360;
    if (hasNonZero(hvh) && s > 0) h += 60 * sampleCyclicCurve(hn, hvh);
    if (hasNonZero(hvs) && s > 0) s = clamp(s * (1 + sampleCyclicCurve(hn, hvs)));
    if (hasNonZero(hvl) && s > 0) l = clamp(l + 0.35 * sampleCyclicCurve(hn, hvl));
    if (hasNonZero(lvs)) s = clamp(s * (1 + sampleLinearCurve(l, lvs)));
  }
  hslToRgb(h, s, l, rgb);
}

// Monotone cubic Hermite spline (Fritsch-Carlson) for draggable [[x,y], ...] curves.
export function evalSpline(x, pts) {
  const n = pts.length;
  if (n < 2) return x;
  if (x <= pts[0][0]) return clamp(pts[0][1]);
  if (x >= pts[n - 1][0]) return clamp(pts[n - 1][1]);
  const dx = [],
    dy = [],
    m = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(Math.max(1e-5, pts[i + 1][0] - pts[i][0]));
    dy.push(pts[i + 1][1] - pts[i][1]);
    m.push(dy[i] / dx[i]);
  }
  const tang = new Array(n);
  tang[0] = m[0];
  tang[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    tang[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) * 0.5;
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tang[i] = tang[i + 1] = 0;
    } else {
      const a = tang[i] / m[i],
        b = tang[i + 1] / m[i],
        s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        tang[i] = tau * a * m[i];
        tang[i + 1] = tau * b * m[i];
      }
    }
  }
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (x >= pts[i][0] && x <= pts[i + 1][0]) {
      idx = i;
      break;
    }
  }
  const h = dx[idx],
    t = (x - pts[idx][0]) / h,
    t2 = t * t,
    t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1,
    h10 = t3 - 2 * t2 + t,
    h01 = -2 * t3 + 3 * t2,
    h11 = t3 - t2;
  return clamp(
    h00 * pts[idx][1] +
      h10 * h * tang[idx] +
      h01 * pts[idx + 1][1] +
      h11 * h * tang[idx + 1],
  );
}

function curve(x, points) {
  if (!points || !points.length) return x;
  if (Array.isArray(points[0])) {
    const clean = points
      .filter(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1]),
      )
      .map((p) => [clamp(p[0]), clamp(p[1])])
      .sort((a, b) => a[0] - b[0]);
    if (clean.length < 2) return x;
    return evalSpline(x, clean);
  }
  const index = Math.min(3, Math.floor(x * 4)),
    t = x * 4 - index;
  return clamp(
    x + ((1 - t) * unit(points[index]) + t * unit(points[index + 1])) * 0.5,
  );
}

export function graded(c) {
  if (!c) return false;
  if (["warm", "cool", "contrast", "mono"].includes(c.filter)) return true;
  if (c.lut && (c.lutStrength ?? 100) !== 0) return true;
  for (const k of gradeKeys) {
    if (k === "lut" || k === "lutStrength") continue;
    if (hasNonZero(c[k])) return true;
  }
  return false;
}

export function makeLut(c, size = 17) {
  const values = new Float32Array(size ** 3 * 3),
    q = Object.fromEntries(Object.keys(controls).map((k) => [k, unit(c[k])]));
  const temp =
    q.temperature +
    (c.filter === "warm" ? 0.4 : c.filter === "cool" ? -0.4 : 0);
  const contrastFn = toneCurve(c),
    exp = (1 + q.light) * 2 ** (q.exposure * 3);
  const tint = [
    0.18 * temp + 0.08 * q.tint,
    -0.12 * q.tint,
    -0.18 * temp + 0.08 * q.tint,
  ];
  const lutStrength =
    c.lutStrength == null
      ? 1
      : Math.max(0, Math.min(1, Number(c.lutStrength) / 100));
  if (
    c.lut &&
    (!Number.isInteger(c.lut.size) ||
      c.lut.size < 2 ||
      c.lut.size > 65 ||
      c.lut.values?.length !== 3 * c.lut.size ** 3 ||
      !Array.from(c.lut.values).every(Number.isFinite))
  )
    throw Error("Ошибка LUT");
  const hasWheels = c.wheels && hasNonZero(c.wheels);
  const hasHslOrSec =
    hasNonZero(c.hsl) || secondaryCurveKeys.some((k) => hasNonZero(c[k]));
  const tmpLut = [0, 0, 0];
  let index = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const rgb = [r, g, b].map((x) => x / (size - 1)),
          y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        const shadow = (1 - y) ** 2,
          high = y * y,
          mid = 2 * y * (1 - y),
          gain =
            0.22 *
              (q.shadows * shadow +
                q.highlights * high +
                q.whites * high ** 3 +
                q.blacks * shadow ** 3) +
            0.3 * q.brightness;
        const skin = r > g && g > b && g - b < (r - b) * 0.8 ? 0.25 : 1;
        for (let i = 0; i < 3; i++) {
          const balance = hasWheels
            ? 0.32 *
              (unit(c.wheels[0]?.[i]) * shadow +
                unit(c.wheels[1]?.[i]) * mid +
                unit(c.wheels[2]?.[i]) * high)
            : 0;
          const x = clamp(rgb[i] * exp + gain + tint[i] + balance),
            v = contrastFn(x);
          rgb[i] = curve(curve(v, c.curves?.[0]), c.curves?.[i + 1]);
        }
        const mean = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        const sat =
          c.filter === "mono"
            ? 0
            : (1 + q.saturation) *
              (c.filter === "contrast" ? 1.28 : 1) *
              (1 +
                skin * q.vibrance * (1 - Math.max(...rgb) + Math.min(...rgb)));
        for (let i = 0; i < 3; i++)
          rgb[i] = clamp(
            (mean + sat * (rgb[i] - mean)) * (1 - 0.45 * q.fadeFilm) +
              0.22 * q.fadeFilm,
          );
        if (q.sepia) {
          const [rr, gg, bb] = rgb;
          const warm = [
            0.393 * rr + 0.769 * gg + 0.189 * bb,
            0.349 * rr + 0.686 * gg + 0.168 * bb,
            0.272 * rr + 0.534 * gg + 0.131 * bb,
          ];
          for (let i = 0; i < 3; i++)
            rgb[i] += q.sepia * (clamp(warm[i]) - rgb[i]);
        }
        if (q.negative || q.solarize || q.posterize)
          for (let i = 0; i < 3; i++) {
            let x = rgb[i];
            x += q.negative * (1 - 2 * x);
            x += q.solarize * (1 - Math.abs(2 * x - 1) - x);
            if (q.posterize) {
              const n = Math.max(1, Math.round(16 - 15 * q.posterize));
              x = Math.round(x * n) / n;
            }
            rgb[i] = x;
          }
        if (hasHslOrSec) adjustHsl(rgb, c.hsl, c);
        if (c.lut && lutStrength > 0) {
          sample(c.lut, rgb[0], rgb[1], rgb[2], tmpLut);
          for (let i = 0; i < 3; i++)
            rgb[i] += (tmpLut[i] - rgb[i]) * lutStrength;
        }
        for (const x of rgb) values[index++] = clamp(x);
      }
  return { size, values };
}

export function cubeBlob(lut, title = "") {
  let text =
    (title ? 'TITLE "' + title.replace(/["\r\n]/g, "") + '"\n' : "") +
    "LUT_3D_SIZE " +
    lut.size +
    "\n";
  for (let i = 0; i < lut.values.length; i++)
    text += lut.values[i].toFixed(7) + (i % 3 === 2 ? "\n" : " ");
  return new Blob([text], { type: "text/plain" });
}

export function exportCube(c, title = "Luma Grade", size = 17) {
  return cubeBlob(makeLut(c, size), title);
}

const cache = new WeakMap();
export function applyGrade(ctx, c, timeSec = 0) {
  if (!graded(c)) return;
  const key =
    JSON.stringify(
      gradeKeys.filter((k) => k !== "lut").map((k) => c[k]),
    ) +
    "|" +
    c.filter;
  let entry = cache.get(c);
  if (!entry || entry.key !== key || entry.lut !== c.lut) {
    entry = { key, lut: c.lut, table: makeLut(c) };
    cache.set(c, entry);
  }
  const seed = Number.isFinite(timeSec)
    ? ((Math.sin(timeSec * 12.9898) * 43758.5453) % 100 + 100) % 100
    : 0;
  if (
    drawGrade(
      ctx,
      entry.table,
      [c.sharpen, c.clarity, c.vignette, c.grain].map(unit),
      seed,
    )
  )
    return;
  const w = ctx.canvas.width,
    h = ctx.canvas.height,
    frame = ctx.getImageData(0, 0, w, h),
    v = frame.data,
    out = [0, 0, 0];
  for (let i = 0; i < v.length; i += 4) {
    sample(entry.table, v[i] / 255, v[i + 1] / 255, v[i + 2] / 255, out);
    for (let k = 0; k < 3; k++) v[i + k] = out[k] * 255;
  }
  const source = c.sharpen || c.clarity ? v.slice() : null;
  const seedOff = Math.floor(seed * 97);
  if (source || c.vignette || c.grain)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const amount =
          1 -
          unit(c.vignette) *
            0.4 *
            (((2 * x) / w - 1) ** 2 + ((2 * y) / h - 1) ** 2);
        const noise =
          unit(c.grain) *
          ((((x + seedOff) * 37 + (y + seedOff) * 71 + x * y * 3) % 61) - 30);
        for (let a = i; a < i + 3; a++) {
          let value = v[a];
          if (source)
            for (const r of [1, 4]) {
              const power = unit(r === 1 ? c.sharpen : c.clarity);
              if (!power) continue;
              const avg =
                (source[a - 4 * Math.min(r, x)] +
                  source[a + 4 * Math.min(r, w - 1 - x)] +
                  source[a - 4 * w * Math.min(r, y)] +
                  source[a + 4 * w * Math.min(r, h - 1 - y)]) /
                4;
              value += power * (source[a] - avg);
            }
          v[a] = value * amount + noise;
        }
      }
  ctx.putImageData(frame, 0, 0);
}

// Uses native compiled FFmpeg filters (lut3d, unsharp, vignette, noise) instead
// of slow per-pixel geq expressions for 20-40× faster export on mobile and desktop.
export function gradeFilters(c, id, add) {
  if (!graded(c)) return [];
  add(cubeBlob(makeLut(c)), id, "cube");
  const filters = [
    "format=gbrp",
    "lut3d=file=" + id + ".cube:interp=trilinear",
    "format=yuv420p",
  ];
  const sh = unit(c.sharpen);
  if (Math.abs(sh) > 1e-4)
    filters.push(
      "unsharp=lx=3:ly=3:la=" + (sh * 1.5).toFixed(4) + ":cx=3:cy=3:ca=0",
    );
  const cl = unit(c.clarity);
  if (Math.abs(cl) > 1e-4)
    filters.push(
      "unsharp=lx=9:ly=9:la=" + (cl * 1.2).toFixed(4) + ":cx=9:cy=9:ca=0",
    );
  const vig = unit(c.vignette);
  if (Math.abs(vig) > 1e-4) {
    const angle = (Math.PI / 5 + Math.abs(vig) * (Math.PI / 3.8)).toFixed(4);
    filters.push(
      "vignette=angle=" + angle + ":mode=" + (vig >= 0 ? "forward" : "backward"),
    );
  }
  const gr = Math.abs(unit(c.grain));
  if (gr > 1e-4) {
    const strength = Math.max(1, Math.min(100, Math.round(gr * 35)));
    filters.push("noise=alls=" + strength + ":allf=t+u");
  }
  return filters;
}
