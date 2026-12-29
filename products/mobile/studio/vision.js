// Real computer-vision helpers:
// 1. Canvas NCC (Normalized Cross-Correlation) object tracker (100% offline, zero fakes)
// 2. Offline MediaPipe SelfieSegmentation probe (never pretends to run without WASM model)

export async function probeSegmentation(baseUrl = "/segment/") {
  try {
    const res = await fetch(baseUrl + "selfie_segmentation.js", { method: "HEAD" });
    if (res.ok) return { available: true, baseUrl, detail: "MediaPipe SelfieSegmentation готов" };
  } catch {
    // Offline or absent on Android APK.
  }
  return {
    available: false,
    baseUrl,
    detail:
      "Модель сегментации MediaPipe (/segment/) не установлена. На Windows она входит в сборку; на Android используйте хромакей или маску.",
  };
}

// Track a rectangular patch across video frames using grayscale Normalized Cross-Correlation.
export async function trackObject(video, clip, startX, startY, onProgress) {
  const w = 160,
    h = Math.max(90, Math.round((160 * (video.videoHeight || 9)) / (video.videoWidth || 16)));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });

  const sampleGray = () => {
    g.drawImage(video, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data;
    const out = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      out[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
    }
    return out;
  };

  const seekWait = (t) =>
    new Promise((resolve) => {
      const done = () => {
        video.removeEventListener("seeked", done);
        resolve();
      };
      video.addEventListener("seeked", done);
      video.currentTime = t;
    });

  const patchR = 8; // 17x17 patch
  const searchR = 16;
  const stepSec = 0.25;
  const keys = [];
  let cx = Math.max(patchR, Math.min(w - patchR - 1, Math.round(startX * w)));
  let cy = Math.max(patchR, Math.min(h - patchR - 1, Math.round(startY * h)));

  await seekWait(clip.start);
  let ref = sampleGray();
  const extractPatch = (img, px, py) => {
    const p = new Float32Array((patchR * 2 + 1) ** 2);
    let mean = 0;
    let idx = 0;
    for (let dy = -patchR; dy <= patchR; dy++) {
      for (let dx = -patchR; dx <= patchR; dx++) {
        const val = img[(py + dy) * w + (px + dx)];
        p[idx++] = val;
        mean += val;
      }
    }
    mean /= p.length;
    let norm = 0;
    for (let i = 0; i < p.length; i++) {
      p[i] -= mean;
      norm += p[i] * p[i];
    }
    return { p, norm: Math.sqrt(norm) || 1 };
  };

  let tpl = extractPatch(ref, cx, cy);
  const start = clip.start,
    end = Math.min(clip.end, start + 15);
  const totalSteps = Math.max(1, Math.floor((end - start) / stepSec));

  for (let s = 0; s <= totalSteps; s++) {
    const t = Math.min(end, start + s * stepSec);
    await seekWait(t);
    const frame = sampleGray();
    let bestScore = -1,
      bestX = cx,
      bestY = cy;
    const minX = Math.max(patchR, cx - searchR);
    const maxX = Math.min(w - patchR - 1, cx + searchR);
    const minY = Math.max(patchR, cy - searchR);
    const maxY = Math.min(h - patchR - 1, cy + searchR);
    for (let y = minY; y <= maxY; y += 2) {
      for (let x = minX; x <= maxX; x += 2) {
        const cand = extractPatch(frame, x, y);
        let dot = 0;
        for (let i = 0; i < tpl.p.length; i++) dot += tpl.p[i] * cand.p[i];
        const score = dot / (tpl.norm * cand.norm);
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestY = y;
        }
      }
    }
    cx = bestX;
    cy = bestY;
    keys.push({
      at: Number(t.toFixed(3)),
      x: Number((cx / w - 0.5).toFixed(3)),
      y: Number((cy / h - 0.5).toFixed(3)),
      zoom: 1,
      score: Number(bestScore.toFixed(3)),
    });
    if (bestScore > 0.72) tpl = extractPatch(frame, cx, cy);
    onProgress?.(s / totalSteps);
  }
  return keys;
}
