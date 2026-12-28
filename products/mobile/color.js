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
export const gradeKeys = [
  ...Object.keys(controls),
  "hsl",
  "curves",
  "wheels",
  "lut",
];
export const clamp = (x) => Math.max(0, Math.min(1, x));
const unit = (x) =>
  Number.isFinite(x) ? Math.max(-1, Math.min(1, x / 100)) : 0;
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
function adjustHsl(rgb, bins) {
  const [r, g, b] = rgb,
    hi = Math.max(...rgb),
    lo = Math.min(...rgb),
    delta = hi - lo;
  if (!delta) return;
  let h =
      (60 *
        (hi === r
          ? (g - b) / delta
          : hi === g
            ? 2 + (b - r) / delta
            : 4 + (r - g) / delta) +
        360) %
      360,
    l = (hi + lo) / 2,
    s = delta / (1 - Math.abs(2 * l - 1));
  const i = bands.reduce((a, x, j) => (x <= h ? j : a), 0),
    j = (i + 1) % bands.length,
    t = (h - bands[i]) / ((bands[j] || 360) - bands[i]);
  const factor = (k) => unit(bins[i]?.[k]) * (1 - t) + unit(bins[j]?.[k]) * t;
  h += 60 * factor(0);
  l = clamp(l + 0.4 * factor(2));
  s = clamp(s * (1 + factor(1)));
  for (let c = 0; c < 3; c++) {
    const k = ([0, 8, 4][c] + h / 30 + 12) % 12;
    rgb[c] =
      l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  }
}
function curve(x, points) {
  if (!points) return x;
  const index = Math.min(3, Math.floor(x * 4)),
    t = x * 4 - index;
  return clamp(
    x + ((1 - t) * unit(points[index]) + t * unit(points[index + 1])) * 0.5,
  );
}
export function graded(c) {
  return (
    gradeKeys.some((k) => !!c[k]) ||
    ["warm", "cool", "contrast", "mono"].includes(c.filter)
  );
}
export function makeLut(c, size = 17) {
  const values = new Float32Array(size ** 3 * 3),
    q = Object.fromEntries(Object.keys(controls).map((k) => [k, unit(c[k])]));
  const temp =
    q.temperature +
    (c.filter === "warm" ? 0.4 : c.filter === "cool" ? -0.4 : 0);
  const boost = q.contrast + (c.filter === "contrast" ? 0.24 : 0),
    exp = (1 + q.light) * 2 ** (q.exposure * 3);
  const tint = [
    0.18 * temp + 0.08 * q.tint,
    -0.12 * q.tint,
    -0.18 * temp + 0.08 * q.tint,
  ];
  if (
    c.lut &&
    (!Number.isInteger(c.lut.size) ||
      c.lut.size < 2 ||
      c.lut.size > 65 ||
      c.lut.values?.length !== 3 * c.lut.size ** 3 ||
      !c.lut.values.every(Number.isFinite))
  )
    throw Error("Ошибка LUT");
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
          const balance = c.wheels?.length
            ? 0.32 *
              (unit(c.wheels[0]?.[i]) * shadow +
                unit(c.wheels[1]?.[i]) * mid +
                unit(c.wheels[2]?.[i]) * high)
            : 0;
          const x = clamp(rgb[i] * exp + gain + tint[i] + balance),
            v = x + boost * (2 * x - 1) * x * (1 - x) * 0.75;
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
          const [r, g, b] = rgb;
          const warm = [
            0.393 * r + 0.769 * g + 0.189 * b,
            0.349 * r + 0.686 * g + 0.168 * b,
            0.272 * r + 0.534 * g + 0.131 * b,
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
        if (c.hsl) adjustHsl(rgb, c.hsl);
        if (c.lut) sample(c.lut, ...rgb, rgb);
        for (const x of rgb) values[index++] = clamp(x);
      }
  return { size, values };
}
export function cubeBlob(lut) {
  let text = "LUT_3D_SIZE " + lut.size + "\n";
  for (let i = 0; i < lut.values.length; i++)
    text += lut.values[i].toFixed(7) + (i % 3 === 2 ? "\n" : " ");
  return new Blob([text]);
}
const cache = new WeakMap();
export function applyGrade(ctx, c) {
  if (!graded(c)) return;
  const key =
    JSON.stringify(gradeKeys.slice(0, -1).map((k) => c[k])) + c.filter;
  let entry = cache.get(c);
  if (!entry || entry.key !== key || entry.lut !== c.lut) {
    entry = { key, lut: c.lut, table: makeLut(c) };
    cache.set(c, entry);
  }
  if (
    drawGrade(
      ctx,
      entry.table,
      [c.sharpen, c.clarity, c.vignette, c.grain].map(unit),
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
          unit(c.grain) * (((x * 37 + y * 71 + x * y * 3) % 61) - 30);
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
export function gradeFilters(c, id, add) {
  if (!graded(c)) return [];
  add(cubeBlob(makeLut(c)), id, "cube");
  const filters = [
    "format=gbrp",
    "lut3d=file=" + id + ".cube:interp=trilinear",
  ];
  if (c.sharpen || c.clarity || c.vignette || c.grain) {
    const expr = (src) => {
      const term = (r) =>
        unit(r === 1 ? c.sharpen : c.clarity) +
        "*(" +
        src +
        "(X,Y)-(" +
        src +
        "(X-" +
        r +
        ",Y)+" +
        src +
        "(X+" +
        r +
        ",Y)+" +
        src +
        "(X,Y-" +
        r +
        ")+" +
        src +
        "(X,Y+" +
        r +
        "))/4)";
      let expression = src + "(X,Y)";
      if (c.sharpen) expression += "+" + term(1);
      if (c.clarity) expression += "+" + term(4);
      if (c.vignette)
        expression =
          "(" +
          expression +
          ")*(1-" +
          unit(c.vignette) * 0.4 +
          "*(pow(2*X/W-1,2)+pow(2*Y/H-1,2)))";
      if (c.grain)
        expression += "+" + unit(c.grain) + "*(mod(X*37+Y*71+X*Y*3,61)-30)";
      return "clip(" + expression + ",0,255)";
    };
    filters.push(
      "geq=" +
        ["r", "g", "b"].map((k) => k + "='" + expr(k) + "'").join(":") +
        ":interpolation=nearest",
    );
  }
  return filters;
}
