import { motionAt } from "../motion.js";
import { toast } from "../common.js";
import {
  CAMERA_PRESETS,
  buildCameraKeys,
  resampleCameraPath,
} from "./camera-math.js";

export { CAMERA_PRESETS, buildCameraKeys, resampleCameraPath };

const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function mountCameraPathUI(host, { clip, video, history, change, paint }) {
  if (!host || !clip) return;
  let selected = "Наезд";
  let customPath = null;
  let reverse = false;
  let record = false;
  let stroke = null;
  let rafId = 0;
  let lastTs = 0;
  let startTs = performance.now();

  host.innerHTML = `<div class="lc-camera-box">
    <canvas class="lc-cam-canvas" width="320" height="180" aria-label="Предпросмотр траектории камеры"></canvas>
    <div class="lc-cam-mode">
      <button type="button" id="camPathPen">Свой путь</button>
      <button type="button" id="camPathFlip">Обратить</button>
      <button type="button" id="camClear">Сбросить</button>
    </div>
    <p id="camPathHelp" aria-live="polite"></p>
    <div class="lb-presets">
      ${Object.keys(CAMERA_PRESETS)
        .map(
          (name) =>
            `<button type="button" data-cam-preset="${name}">${name}</button>`,
        )
        .join("")}
    </div>
    <div class="lc-gain">
      <label for="camStrength">Сила, %</label>
      <input type="range" id="camGain" min="5" max="180" value="100">
      <input type="number" id="camStrength" min="5" max="180" value="100" aria-label="Интенсивность, %">
    </div>
    <button type="button" id="camApply" class="primary">Применить траекторию</button>
  </div>`;

  const q = (s) => host.querySelector(s);
  const sample = q(".lc-cam-canvas");
  const ctx = sample.getContext("2d");
  const help = q("#camPathHelp");
  const penBtn = q("#camPathPen");
  const flipBtn = q("#camPathFlip");
  const applyBtn = q("#camApply");
  const gainRange = q("#camGain");
  const strengthNum = q("#camStrength");

  const getKeys = () => {
    const seq =
      selected === "custom" && customPath
        ? customPath
        : CAMERA_PRESETS[selected] || CAMERA_PRESETS["Наезд"];
    return buildCameraKeys(clip, seq, strengthNum.value, reverse);
  };

  function sync() {
    startTs = performance.now();
    host.querySelectorAll("[data-cam-preset]").forEach((btn) => {
      btn.setAttribute(
        "aria-pressed",
        String(!record && btn.dataset.camPreset === selected),
      );
    });
    penBtn.setAttribute("aria-pressed", String(record || selected === "custom"));
    flipBtn.setAttribute("aria-pressed", String(reverse));
    flipBtn.disabled = record;
    applyBtn.disabled = record;
    sample.classList.toggle("lc-record", record);
    help.textContent = record
      ? "Проведите по кадру пальцем или пером — камера повторит путь."
      : selected === "custom" && customPath
        ? `Свой путь · ${customPath.length} ключевых кадров`
        : selected;
  }

  function pushPoint(e) {
    const r = sample.getBoundingClientRect();
    stroke.points.push({
      x: clampVal((e.clientX - r.left) / Math.max(1, r.width), 0, 1),
      y: clampVal((e.clientY - r.top) / Math.max(1, r.height), 0, 1),
    });
  }

  sample.onpointerdown = (e) => {
    if (!record || e.button !== 0 || stroke || Math.min(e.width || 1, e.height || 1) > 35)
      return;
    e.preventDefault();
    sample.setPointerCapture(e.pointerId);
    stroke = { id: e.pointerId, points: [] };
    pushPoint(e);
  };
  sample.onpointermove = (e) => {
    if (stroke?.id === e.pointerId) pushPoint(e);
  };
  sample.onpointercancel = sample.onlostpointercapture = (e) => {
    if (stroke?.id === e.pointerId) stroke = null;
  };
  sample.onpointerup = (e) => {
    if (e.pointerId !== stroke?.id) return;
    pushPoint(e);
    const resampled = resampleCameraPath(stroke.points, clip.end - clip.start);
    stroke = null;
    if (!resampled) {
      help.textContent = "Нарисуйте линию подлиннее";
      return;
    }
    customPath = resampled;
    selected = "custom";
    record = false;
    reverse = false;
    sync();
  };

  penBtn.onclick = () => {
    record = !record;
    stroke = null;
    sync();
  };
  flipBtn.onclick = () => {
    reverse = !reverse;
    sync();
  };
  q("#camClear").onclick = () => {
    history.checkpoint();
    clip.keys = [];
    clip.zoom = 1;
    clip.panX = 0;
    clip.panY = 0;
    change();
    paint();
    toast("Траектория камеры сброшена");
  };
  gainRange.oninput = () => {
    strengthNum.value = gainRange.value;
  };
  strengthNum.oninput = () => {
    gainRange.value = clampVal(Number(strengthNum.value) || 100, 5, 180);
  };
  host.querySelectorAll("[data-cam-preset]").forEach((btn) => {
    btn.onclick = () => {
      selected = btn.dataset.camPreset;
      record = false;
      reverse = false;
      stroke = null;
      sync();
    };
  });
  applyBtn.onclick = () => {
    if (record) return;
    history.checkpoint();
    clip.keys = getKeys();
    clip.smooth = selected !== "custom";
    delete clip.bezier;
    clip.push = false;
    clip.cameraPath = { name: selected, strength: Number(strengthNum.value) || 100, reverse };
    change();
    paint();
    toast("Траектория камеры применена: " + (selected === "custom" ? "Свой путь" : selected));
  };

  function loop(ts) {
    if (!sample.isConnected) return;
    rafId = requestAnimationFrame(loop);
    if (ts - lastTs < 55 || document.hidden || sample.offsetParent === null) return;
    lastTs = ts;
    const frac = clampVal(((ts - startTs) % 2400) / 2000, 0, 1);
    const previewKeys = record ? [] : getKeys();
    const state = record
      ? { zoom: 1, x: 0, y: 0 }
      : motionAt(
          { keys: previewKeys, smooth: selected !== "custom" },
          clip.start + (clip.end - clip.start) * frac,
        );
    ctx.fillStyle = "#090f17";
    ctx.fillRect(0, 0, sample.width, sample.height);
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      const sc =
        Math.max(
          sample.width / video.videoWidth,
          sample.height / video.videoHeight,
        ) * state.zoom;
      const w = video.videoWidth * sc;
      const h = video.videoHeight * sc;
      ctx.drawImage(
        video,
        sample.width * (0.5 + state.x) - w / 2,
        sample.height * (0.5 + state.y) - h / 2,
        w,
        h,
      );
    }
    if (record && stroke?.points.length) {
      ctx.beginPath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffdf66";
      ctx.lineJoin = "round";
      for (const pt of stroke.points) {
        ctx.lineTo(pt.x * sample.width, pt.y * sample.height);
      }
      ctx.stroke();
    } else if (!record) {
      ctx.fillStyle = "#c4adff";
      ctx.fillRect(0, sample.height - 4, frac * sample.width, 4);
    }
  }

  sync();
  rafId = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(rafId);
}
