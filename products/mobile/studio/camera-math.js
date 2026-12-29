// Pure camera trajectory math with zero DOM dependencies (safe in Node ESM tests).
export const CAMERA_PRESETS = {
  "Наезд": [[0, 1], [1, 1.24]],
  "Отъезд": [[0, 1.25], [1, 1]],
  "Вправо": [[0, 1.28, 0.13], [1, 1.28, -0.13]],
  "Влево": [[0, 1.28, -0.13], [1, 1.28, 0.13]],
  "Подъём": [[0, 1.25, 0, -0.11], [1, 1.25, 0, 0.11]],
  "Диагональ": [[0, 1.35, 0.14, 0.14], [1, 1.35, -0.14, -0.14]],
  "Акцент": [[0, 1], [0.38, 1], [0.52, 1.32], [0.68, 1.08], [1, 1.05]],
  "Пульсация": [[0, 1], [0.25, 1.12], [0.5, 1], [0.75, 1.12], [1, 1]],
  "Дуга": [[0, 1.35, -0.14, 0.12], [0.5, 1.35, 0, -0.12], [1, 1.35, 0.14, 0.12]],
  "Взлёт": [[0, 1.46, 0, 0.2], [0.5, 1.22, 0, 0.02], [1, 1]],
  "Орбита": Array.from({ length: 9 }, (_, i) => [
    i / 8,
    1.29,
    0.125 * Math.cos((i * Math.PI) / 4),
    0.105 * Math.sin((i * Math.PI) / 4),
  ]),
  "Маятник": [[0, 1.23, 0], [0.25, 1.23, -0.1], [0.75, 1.23, 0.1], [1, 1.23, 0]],
  "Двойной удар": [[0, 1], [0.24, 1], [0.32, 1.21], [0.41, 1.04], [0.49, 1.33], [0.62, 1.07], [1, 1]],
  "Пружина": [[0, 1.44], [0.34, 1.02], [0.53, 1.17], [0.69, 1.06], [0.86, 1.12], [1, 1.1]],
  "Волна": [[0, 1.3, 0.14, 0], [0.25, 1.3, 0.07, 0.11], [0.5, 1.3, 0, 0], [0.75, 1.3, -0.07, -0.11], [1, 1.3, -0.14, 0]],
  "Вспышка зума": [[0, 1], [0.42, 1], [0.5, 1.56], [0.6, 1.03], [1, 1]],
};

const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function buildCameraKeys(clip, seq, strengthPct = 100, reverse = false) {
  const gain = clampVal(Number(strengthPct) || 100, 5, 180) / 100;
  const span = Math.max(0.05, clip.end - clip.start);
  const pts = seq.map(([at, z, x = 0, y = 0]) => ({
    at: Number((clip.start + (reverse ? 1 - at : at) * span).toFixed(4)),
    zoom: Number((1 + (z - 1) * gain).toFixed(4)),
    x: Number((x * gain).toFixed(4)),
    y: Number((y * gain).toFixed(4)),
  }));
  return reverse ? pts.reverse() : pts;
}

// Uniform distance resampling capped at 9 keyframes so FFmpeg filtergraph stays fast & bounded.
export function resampleCameraPath(points, clipDuration = 3) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const dist = [0];
  for (let j = 1; j < points.length; j++) {
    dist.push(
      dist[j - 1] +
        Math.hypot(points[j].x - points[j - 1].x, points[j].y - points[j - 1].y),
    );
  }
  const total = dist.at(-1);
  if (total < 0.025) return null;
  const n = Math.max(2, Math.min(9, Math.floor(clipDuration * 12)));
  const result = [];
  let k = 1;
  for (let j = 0; j < n; j++) {
    const at = j / (n - 1);
    const len = total * at;
    while (k < points.length - 1 && dist[k] < len) k++;
    const segLen = Math.max(1e-8, dist[k] - dist[k - 1]);
    const t = (len - dist[k - 1]) / segLen;
    const a = points[k - 1];
    const c = points[k];
    result.push([
      at,
      1.46,
      (0.5 - a.x - (c.x - a.x) * t) * 0.44,
      (0.5 - a.y - (c.y - a.y) * t) * 0.44,
    ]);
  }
  return result;
}
