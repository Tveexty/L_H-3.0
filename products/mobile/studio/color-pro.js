import { exportCube, evalSpline, secondaryCurveKeys, clamp } from "../color.js";
import { esc, toast } from "../common.js";

const PRESET_KEY = "luma_cut_presets_v1";

export function loadUserPresets() {
  try {
    return JSON.parse(localStorage.getItem(PRESET_KEY) || "{}");
  } catch {
    return {};
  }
}

export function saveUserPreset(name, grade) {
  const all = loadUserPresets();
  const copy = structuredClone(grade);
  delete copy.lut;
  all[name.trim().slice(0, 40)] = copy;
  localStorage.setItem(PRESET_KEY, JSON.stringify(all));
}

export function deleteUserPreset(name) {
  const all = loadUserPresets();
  delete all[name];
  localStorage.setItem(PRESET_KEY, JSON.stringify(all));
}

// Compute live scopes from a downsampled 160×90 buffer (fast on mobile & desktop).
export function drawScopes(srcCanvas, scopeCanvas, mode = "hist") {
  if (!srcCanvas || !scopeCanvas) return;
  const sw = 160,
    sh = 90;
  const tmp = drawScopes._tmp || (drawScopes._tmp = document.createElement("canvas"));
  if (tmp.width !== sw || tmp.height !== sh) {
    tmp.width = sw;
    tmp.height = sh;
  }
  const tg = tmp.getContext("2d", { willReadFrequently: true });
  tg.drawImage(srcCanvas, 0, 0, sw, sh);
  const data = tg.getImageData(0, 0, sw, sh).data;

  const g = scopeCanvas.getContext("2d");
  const W = scopeCanvas.width,
    H = scopeCanvas.height;
  g.fillStyle = "#0b0e17";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const gy = (H * i) / 4;
    g.beginPath();
    g.moveTo(0, gy);
    g.lineTo(W, gy);
    g.stroke();
  }

  if (mode === "hist") {
    const hr = new Uint32Array(256),
      hg = new Uint32Array(256),
      hb = new Uint32Array(256);
    for (let i = 0; i < data.length; i += 4) {
      hr[data[i]]++;
      hg[data[i + 1]]++;
      hb[data[i + 2]]++;
    }
    const maxV = Math.max(1, ...hr, ...hg, ...hb);
    g.globalCompositeOperation = "screen";
    [
      [hr, "rgba(248,113,113,0.75)"],
      [hg, "rgba(52,211,153,0.75)"],
      [hb, "rgba(96,165,250,0.75)"],
    ].forEach(([bins, col]) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x < 256; x++) {
        g.lineTo((x / 255) * W, H - (bins[x] / maxV) * (H - 4));
      }
      g.lineTo(W, H);
      g.closePath();
      g.fill();
    });
    g.globalCompositeOperation = "source-over";
  } else if (mode === "waveform") {
    g.fillStyle = "rgba(56,189,248,0.35)";
    for (let x = 0; x < sw; x++) {
      const ox = (x / sw) * W;
      for (let y = 0; y < sh; y += 2) {
        const i = (y * sw + x) * 4;
        const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        g.fillRect(ox, H - (luma / 255) * H, 2, 2);
      }
    }
  } else if (mode === "parade") {
    const chW = W / 3;
    const cols = ["rgba(248,113,113,0.4)", "rgba(52,211,153,0.4)", "rgba(96,165,250,0.4)"];
    for (let c = 0; c < 3; c++) {
      g.fillStyle = cols[c];
      for (let x = 0; x < sw; x += 2) {
        const ox = c * chW + (x / sw) * chW;
        for (let y = 0; y < sh; y += 2) {
          const v = data[(y * sw + x) * 4 + c];
          g.fillRect(ox, H - (v / 255) * H, 2, 2);
        }
      }
    }
  } else if (mode === "vector") {
    const cx = W / 2,
      cy = H / 2,
      rad = Math.min(W, H) * 0.44;
    g.strokeStyle = "rgba(255,255,255,0.2)";
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(196,167,255,0.4)";
    for (let i = 0; i < data.length; i += 8) {
      const r = data[i] / 255,
        gr = data[i + 1] / 255,
        b = data[i + 2] / 255;
      const cb = -0.1687 * r - 0.3313 * gr + 0.5 * b;
      const cr = 0.5 * r - 0.4187 * gr - 0.0813 * b;
      g.fillRect(cx + cb * rad * 1.9, cy - cr * rad * 1.9, 2, 2);
    }
  }
}

export function mountColorProControls(anchor, c, { before, commit, paint, sourceCanvas, saveFile }) {
  const wrap = document.createElement("details");
  wrap.className = "color-pro";
  wrap.innerHTML = `
    <summary>Кривые, Скопы и Баланс белого (Pro)</summary>
    <div class="row">
      <label class="grow">Интенсивность LUT<input id="cpLutStr" type="range" min="0" max="100" value="${c.lutStrength ?? 100}"></label>
      <button id="cpWbPick">Пипетка ББ</button>
    </div>
    <div class="cp-curve-tabs">
      <button data-ch="0" class="active">Luma</button>
      <button data-ch="1">R</button>
      <button data-ch="2">G</button>
      <button data-ch="3">B</button>
      <button id="cpCurveReset">Сброс кривой</button>
    </div>
    <canvas id="cpSpline" width="260" height="160" style="width:100%;touch-action:none;border-radius:10px;background:#0e1220"></canvas>
    <details>
      <summary>Вторичные кривые (Hue / Lum)</summary>
      <div id="cpSecCurves"></div>
    </details>
    <details>
      <summary>Видеоскопы (RGB / Waveform / Parade / Vectorscope)</summary>
      <div class="row">
        <select id="cpScopeMode">
          <option value="hist">Гистограмма RGB</option>
          <option value="waveform">Waveform</option>
          <option value="parade">RGB Parade</option>
          <option value="vector">Vectorscope</option>
        </select>
        <button id="cpScopeRefresh">Обновить</button>
      </div>
      <canvas id="cpScope" width="280" height="110" style="width:100%;border-radius:8px;background:#0b0e17"></canvas>
    </details>
    <div class="row">
      <input id="cpPresetName" placeholder="Имя пресета" maxlength="32">
      <button id="cpPresetSave">Сохранить</button>
      <button id="cpExportCube">Экспорт .cube</button>
    </div>
    <div id="cpUserPresets" class="row scrollx"></div>
  `;
  anchor.append(wrap);

  let activeCh = 0;
  const spline = wrap.querySelector("#cpSpline");
  const sg = spline.getContext("2d");

  const getPoints = (ch) => {
    const raw = c.curves?.[ch];
    if (Array.isArray(raw) && raw.length && Array.isArray(raw[0])) return raw;
    return [
      [0, 0],
      [0.25, 0.25],
      [0.5, 0.5],
      [0.75, 0.75],
      [1, 1],
    ];
  };

  function drawSpline() {
    const W = spline.width,
      H = spline.height;
    sg.fillStyle = "#0e1220";
    sg.fillRect(0, 0, W, H);
    sg.strokeStyle = "rgba(255,255,255,0.12)";
    sg.lineWidth = 1;
    sg.beginPath();
    for (let i = 1; i < 4; i++) {
      sg.moveTo((W * i) / 4, 0);
      sg.lineTo((W * i) / 4, H);
      sg.moveTo(0, (H * i) / 4);
      sg.lineTo(W, (H * i) / 4);
    }
    sg.stroke();
    sg.strokeStyle = "rgba(255,255,255,0.22)";
    sg.beginPath();
    sg.moveTo(0, H);
    sg.lineTo(W, 0);
    sg.stroke();

    const pts = getPoints(activeCh).sort((a, b) => a[0] - b[0]);
    const color = ["#e2e8f0", "#f87171", "#34d399", "#60a5fa"][activeCh];
    sg.strokeStyle = color;
    sg.lineWidth = 2.5;
    sg.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const y = evalSpline(x / W, pts);
      if (x === 0) sg.moveTo(x, (1 - y) * H);
      else sg.lineTo(x, (1 - y) * H);
    }
    sg.stroke();
    for (const [px, py] of pts) {
      sg.fillStyle = "#ffffff";
      sg.beginPath();
      sg.arc(px * W, (1 - py) * H, 5.5, 0, Math.PI * 2);
      sg.fill();
    }
  }
  drawSpline();

  let dragIdx = -1;
  spline.onpointerdown = (e) => {
    before();
    const rect = spline.getBoundingClientRect();
    const nx = clamp((e.clientX - rect.left) / rect.width);
    const ny = clamp(1 - (e.clientY - rect.top) / rect.height);
    const pts = getPoints(activeCh).map((p) => [...p]);
    dragIdx = pts.findIndex((p) => Math.hypot(p[0] - nx, p[1] - ny) < 0.08);
    if (dragIdx === -1 && pts.length < 9) {
      pts.push([nx, ny]);
      pts.sort((a, b) => a[0] - b[0]);
      dragIdx = pts.findIndex((p) => p[0] === nx && p[1] === ny);
    }
    (c.curves ??= [])[activeCh] = pts;
    spline.setPointerCapture(e.pointerId);
    drawSpline();
    paint();
  };
  spline.onpointermove = (e) => {
    if (dragIdx < 0 || !spline.hasPointerCapture(e.pointerId)) return;
    const rect = spline.getBoundingClientRect();
    const nx = clamp((e.clientX - rect.left) / rect.width);
    const ny = clamp(1 - (e.clientY - rect.top) / rect.height);
    const pts = c.curves[activeCh];
    if (dragIdx > 0 && dragIdx < pts.length - 1) {
      pts[dragIdx][0] = Math.max(pts[dragIdx - 1][0] + 0.02, Math.min(pts[dragIdx + 1][0] - 0.02, nx));
    }
    pts[dragIdx][1] = ny;
    drawSpline();
    paint();
  };
  spline.onlostpointercapture = () => {
    if (dragIdx >= 0) {
      dragIdx = -1;
      commit();
    }
  };

  wrap.querySelectorAll("[data-ch]").forEach((btn) => {
    btn.onclick = () => {
      activeCh = Number(btn.dataset.ch);
      wrap.querySelectorAll("[data-ch]").forEach((b) => b.classList.toggle("active", b === btn));
      drawSpline();
    };
  });
  wrap.querySelector("#cpCurveReset").onclick = () => {
    before();
    if (c.curves) delete c.curves[activeCh];
    drawSpline();
    paint();
    commit();
  };

  // LUT strength
  const lutStr = wrap.querySelector("#cpLutStr");
  lutStr.oninput = () => {
    c.lutStrength = Number(lutStr.value);
    paint();
  };
  lutStr.onchange = commit;

  // Secondary curves
  const secLabels = {
    hueVsHue: "Тон vs Тон",
    hueVsSat: "Тон vs Насыщ.",
    hueVsLum: "Тон vs Яркость",
    lumVsSat: "Яркость vs Насыщ.",
  };
  const secBox = wrap.querySelector("#cpSecCurves");
  for (const key of secondaryCurveKeys) {
    const row = document.createElement("div");
    row.innerHTML = `<small>${secLabels[key]}</small><div class="cp-sec-grid"></div>`;
    const grid = row.querySelector(".cp-sec-grid");
    const vals = Array.isArray(c[key]) ? c[key] : [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i++) {
      const sl = document.createElement("input");
      sl.type = "range";
      sl.min = -100;
      sl.max = 100;
      sl.value = vals[i] || 0;
      sl.oninput = () => {
        const arr = (c[key] ??= [0, 0, 0, 0, 0, 0]);
        arr[i] = Number(sl.value);
        paint();
      };
      sl.onchange = commit;
      grid.append(sl);
    }
    secBox.append(row);
  }

  // Video Scopes
  const scopeCanvas = wrap.querySelector("#cpScope");
  const scopeMode = wrap.querySelector("#cpScopeMode");
  const refreshScope = () => drawScopes(sourceCanvas, scopeCanvas, scopeMode.value);
  scopeMode.onchange = refreshScope;
  wrap.querySelector("#cpScopeRefresh").onclick = refreshScope;
  refreshScope();

  // White balance eyedropper
  wrap.querySelector("#cpWbPick").onclick = () => {
    if (!sourceCanvas) return;
    toast("Кликните по нейтральной точке на видео");
    const pick = (e) => {
      sourceCanvas.removeEventListener("click", pick, true);
      e.preventDefault();
      e.stopPropagation();
      const rect = sourceCanvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(sourceCanvas.width - 1, Math.round(((e.clientX - rect.left) / rect.width) * sourceCanvas.width)));
      const y = Math.max(0, Math.min(sourceCanvas.height - 1, Math.round(((e.clientY - rect.top) / rect.height) * sourceCanvas.height)));
      const px = sourceCanvas.getContext("2d").getImageData(x, y, 1, 1).data;
      const tempDelta = Math.round(((px[2] - px[0]) / 255) * 140);
      const tintDelta = Math.round(((px[1] - (px[0] + px[2]) / 2) / 255) * 120);
      before();
      c.temperature = Math.max(-100, Math.min(100, (c.temperature || 0) + tempDelta));
      c.tint = Math.max(-100, Math.min(100, (c.tint || 0) + tintDelta));
      paint();
      commit();
      toast(`Баланс белого: T=${c.temperature}, Tint=${c.tint}`);
    };
    sourceCanvas.addEventListener("click", pick, { capture: true, once: true });
  };

  // User presets & .cube export
  function renderPresets() {
    const box = wrap.querySelector("#cpUserPresets");
    box.replaceChildren();
    for (const [name, preset] of Object.entries(loadUserPresets())) {
      const b = document.createElement("button");
      b.textContent = name;
      b.onclick = () => {
        before();
        Object.assign(c, structuredClone(preset));
        drawSpline();
        paint();
        commit();
      };
      const del = document.createElement("button");
      del.textContent = "×";
      del.onclick = () => {
        deleteUserPreset(name);
        renderPresets();
      };
      box.append(b, del);
    }
  }
  renderPresets();

  wrap.querySelector("#cpPresetSave").onclick = () => {
    const name = wrap.querySelector("#cpPresetName").value.trim();
    if (!name) return toast("Введите название пресета");
    saveUserPreset(name, c);
    wrap.querySelector("#cpPresetName").value = "";
    renderPresets();
    toast("Пресет сохранён: " + name);
  };

  wrap.querySelector("#cpExportCube").onclick = () => {
    const blob = exportCube(c, "Luma Custom Grade", 17);
    if (saveFile) return saveFile("luma-grade.cube", blob);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "luma-grade.cube";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  return { refreshScope };
}
