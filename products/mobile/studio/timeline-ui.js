import { duration } from "../compositor.js";
import { esc, toast } from "../common.js";

const waveformCache = new WeakMap();

async function decodePeaks(blob, bins = 96) {
  if (!blob || typeof OfflineAudioContext === "undefined") return null;
  if (waveformCache.has(blob)) return waveformCache.get(blob);
  const p = (async () => {
    try {
      const ctx = new OfflineAudioContext(1, 1, 16000);
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      const data = buf.getChannelData(0);
      const step = Math.max(1, Math.floor(data.length / bins));
      const peaks = new Float32Array(bins);
      for (let i = 0; i < bins; i++) {
        let max = 0;
        const end = Math.min(data.length, (i + 1) * step);
        for (let j = i * step; j < end; j += 4) {
          const v = Math.abs(data[j]);
          if (v > max) max = v;
        }
        peaks[i] = max;
      }
      return peaks;
    } catch {
      return null;
    }
  })();
  waveformCache.set(blob, p);
  return p;
}

function paintWaveCanvas(canvas, peaks) {
  if (!canvas || !peaks) return;
  const g = canvas.getContext("2d");
  if (!g) return;
  const w = canvas.width;
  const h = canvas.height;
  g.clearRect(0, 0, w, h);
  g.fillStyle = "rgba(121, 232, 212, 0.55)";
  const step = w / peaks.length;
  for (let i = 0; i < peaks.length; i++) {
    const bh = Math.max(2, peaks[i] * (h - 4));
    g.fillRect(i * step, (h - bh) / 2, Math.max(1, step - 1), bh);
  }
}

// Independent multitrack timeline UI (V2+, V1, M1+, ADJ, A1+)
// Preserves #clip0, #clip1... buttons inside .timeline for test compatibility.
export function renderMultitrackTimeline(container, opts) {
  const {
    d,
    index,
    totalDuration,
    zoom,
    playhead,
    editMode,
    trackState,
    expanded = false,
    onZoom,
    onSeek,
    onSelectClip,
    onAddMarker,
    onModeChange,
    onSnapToggle,
    onTrackFlag,
    onTrimClip,
    onMoveClip,
    onAddAdj,
    onMoveToV2,
    onToggleExpand,
  } = opts;

  const pxPerSec = Math.max(24, Math.min(240, zoom || 68));
  const lenSec = Math.max(6, totalDuration + 2);
  const trackW = Math.round(lenSec * pxPerSec);

  const rulerTicks = [];
  const step = pxPerSec >= 120 ? 0.5 : pxPerSec >= 55 ? 1 : 2;
  for (let t = 0; t <= lenSec; t += step) {
    rulerTicks.push(
      `<span class="mt-tick" style="left:${Math.round(t * pxPerSec)}px">${t.toFixed(step < 1 ? 1 : 0)}с</span>`,
    );
  }

  let clipPos = 0;
  let cursorPx = 0;
  const v1Blocks = d.clips.map((c, i) => {
    const dur = duration(c);
    const left = Math.max(Math.round(clipPos * pxPerSec), cursorPx);
    const width = Math.max(54, Math.round(dur * pxPerSec));
    clipPos += dur;
    cursorPx = left + width + 2;
    return { c, i, dur, left, width };
  });
  const stageW = Math.max(trackW, cursorPx + 60);

  const markersHtml = (d.markers || [])
    .map(
      (m, mi) =>
        `<span class="mt-marker" data-mi="${mi}" style="left:${Math.round(m.at * pxPerSec)}px" title="${esc(m.label)}">▼</span>`,
    )
    .join("");

  const v2Items = (d.videoTracks || [])
    .map(
      (vt, vi) =>
        `<div class="mt-item mt-v2" style="left:${Math.round(vt.start * pxPerSec)}px;width:${Math.max(44, Math.round(vt.duration * pxPerSec))}px" data-vti="${vi}">${esc(vt.name)}</div>`,
    )
    .join("");

  const hmItems = (d.hyperScenes || [])
    .map(
      (hs, hi) =>
        `<div class="mt-item mt-hm${hs.hidden ? " is-hidden" : ""}" style="left:${Math.round(hs.start * pxPerSec)}px;width:${Math.max(44, Math.round((hs.end - hs.start) * pxPerSec))}px" data-hmi="${hi}">✦ ${esc(hs.composition?.name || "Сцена")}</div>`,
    )
    .join("");

  const adjItems = (d.adjustments || [])
    .map(
      (adj, ai) =>
        `<div class="mt-item mt-adj" style="left:${Math.round(adj.start * pxPerSec)}px;width:${Math.max(44, Math.round((adj.end - adj.start) * pxPerSec))}px" data-adji="${ai}">◐ Коррекция</div>`,
    )
    .join("");

  const a1Items = (d.tracks || [])
    .map((t, ti) => {
      const wPx = Math.max(
        60,
        Math.round(Math.min(lenSec, t.duration || 4) * pxPerSec),
      );
      return `<div class="mt-item mt-aud${t.muted ? " is-muted" : ""}" style="left:${Math.round((t.offset || 0) * pxPerSec)}px;width:${wPx}px"><canvas class="mt-wave" data-wave-ti="${ti}" width="${Math.min(360, wPx)}" height="24"></canvas><span>♪ ${esc(t.name)}</span></div>`;
    })
    .join("");

  container.classList.toggle("mt-expanded", !!expanded);
  container.innerHTML = `
    <div class="mt-toolbar">
      <button id="mtModeSelect" class="${editMode === "ripple" ? "active" : ""}" title="Ripple Edit">Ripple</button>
      <button id="mtModeRoll" class="${editMode === "roll" ? "active" : ""}" title="Roll Edit">Roll</button>
      <button id="mtModeSlip" class="${editMode === "slip" ? "active" : ""}" title="Slip Edit">Slip</button>
      <button id="mtSnap" class="${d.snap ? "active" : ""}" title="Магнитная привязка">🧲 Привязка</button>
      <button id="mtAddMarker">+ Маркер</button>
      <button id="mtAddAdj">+ Корр. слой</button>
      ${onMoveToV2 ? `<button id="mtToV2" title="Перенести активный клип на V2">V1→V2</button>` : ""}
      ${onToggleExpand ? `<button id="mtExpand" title="Увеличить высоту дорожек">${expanded ? "▾" : "▴"}</button>` : ""}
      <label class="mt-zoom-wrap">Масштаб<input id="mtZoom" type="range" min="24" max="240" value="${pxPerSec}"></label>
    </div>
    <div class="mt-body">
      <div class="mt-headers">
        <div class="mt-hdr-spacer"></div>
        <div class="mt-hdr"><span>V2</span><button data-flag="v2:lock">${trackState.v2?.lock ? "🔒" : "🔓"}</button></div>
        <div class="mt-hdr"><span>M1</span><button data-flag="m1:hide">${trackState.m1?.hide ? "🙈" : "👁"}</button></div>
        <div class="mt-hdr"><span>ADJ</span></div>
        <div class="mt-hdr"><span>V1</span><button data-flag="v1:lock">${trackState.v1?.lock ? "🔒" : "🔓"}</button></div>
        <div class="mt-hdr"><span>A1</span></div>
      </div>
      <div class="mt-scroll scrollx">
        <div class="mt-stage" style="width:${stageW}px">
          <div class="mt-ruler" id="mtRuler">${rulerTicks.join("")}${markersHtml}</div>
          <div class="mt-lane">${v2Items}</div>
          <div class="mt-lane">${hmItems}</div>
          <div class="mt-lane">${adjItems}</div>
          <div class="mt-lane timeline">
            ${v1Blocks
              .map(
                ({ c, i, dur, left, width }) => `
              <button
                id="clip${i}"
                class="mt-clip${i === index ? " active" : ""}"
                style="left:${left}px;width:${width}px;${c.poster ? `background-image:linear-gradient(110deg,#121020e6,#1c113370),url('${c.poster}');background-size:cover;background-position:center;` : ""}"
                draggable="true"
                data-ci="${i}"
              >
                <span class="mt-handle left" data-trim="${i}:start"></span>
                <span class="mt-label">${i + 1} · ${esc([...(c.groups || []).map((g) => g.name), c.name].join(" › "))}</span>
                <small>${Math.floor(dur / 60)}:${(dur % 60).toFixed(1).padStart(4, "0")}</small>
                <span class="mt-handle right" data-trim="${i}:end"></span>
              </button>`,
              )
              .join("")}
          </div>
          <div class="mt-lane">${a1Items}</div>
          <div class="mt-playhead" id="mtPlayhead" style="left:${Math.round(playhead * pxPerSec)}px"></div>
        </div>
      </div>
    </div>
  `;

  // Populate waveform peaks asynchronously from cached OfflineAudioContext decodes.
  container.querySelectorAll(".mt-wave").forEach((cv) => {
    const ti = Number(cv.dataset.waveTi);
    const tr = d.tracks?.[ti];
    if (!tr?.blob) return;
    decodePeaks(tr.blob).then((peaks) => {
      if (peaks && cv.isConnected) paintWaveCanvas(cv, peaks);
    });
  });

  container.querySelector("#mtModeSelect").onclick = () => onModeChange("ripple");
  container.querySelector("#mtModeRoll").onclick = () => onModeChange("roll");
  container.querySelector("#mtModeSlip").onclick = () => onModeChange("slip");
  container.querySelector("#mtSnap").onclick = onSnapToggle;
  container.querySelector("#mtAddMarker").onclick = onAddMarker;
  container.querySelector("#mtAddAdj").onclick = onAddAdj;
  const toV2Btn = container.querySelector("#mtToV2");
  if (toV2Btn) toV2Btn.onclick = () => onMoveToV2?.();
  const expBtn = container.querySelector("#mtExpand");
  if (expBtn) expBtn.onclick = () => onToggleExpand?.();

  const zoomInput = container.querySelector("#mtZoom");
  zoomInput.oninput = () => onZoom(Number(zoomInput.value));

  const scrollBox = container.querySelector(".mt-scroll");
  scrollBox.onwheel = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      onZoom(Math.max(24, Math.min(240, pxPerSec - Math.sign(e.deltaY) * 16)));
    }
  };

  container.querySelector("#mtRuler").onclick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sec = Math.max(0, Math.min(totalDuration, (e.clientX - rect.left) / pxPerSec));
    onSeek(sec);
  };

  container.querySelectorAll("[data-flag]").forEach((btn) => {
    btn.onclick = () => {
      const [track, flag] = btn.dataset.flag.split(":");
      onTrackFlag(track, flag);
    };
  });

  container.querySelectorAll(".mt-clip").forEach((el) => {
    const ci = Number(el.dataset.ci);
    el.onclick = (e) => {
      if (e.target.classList.contains("mt-handle")) return;
      onSelectClip(ci);
    };
    el.ondragstart = (e) => {
      if (trackState.v1?.lock) {
        e.preventDefault();
        toast("Дорожка V1 заблокирована");
        return;
      }
      e.dataTransfer.setData("text/plain", String(ci));
    };
    el.ondragover = (e) => e.preventDefault();
    el.ondrop = (e) => {
      e.preventDefault();
      const from = Number(e.dataTransfer.getData("text/plain"));
      if (Number.isInteger(from) && from !== ci) onMoveClip(from, ci);
    };
  });

  container.querySelectorAll(".mt-handle").forEach((handle) => {
    handle.onpointerdown = (e) => {
      if (trackState.v1?.lock) return toast("Дорожка V1 заблокирована");
      e.stopPropagation();
      const [ci, side] = handle.dataset.trim.split(":");
      const startX = e.clientX;
      const precision =
        e.pointerType === "pen" &&
        container.closest("[data-pen-precision='1']")
          ? 0.25
          : 1;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (ev) => {
        const dt = ((ev.clientX - startX) / pxPerSec) * precision;
        onTrimClip(Number(ci), side, dt, false);
      };
      handle.onlostpointercapture = (ev) => {
        const dt = ((ev.clientX - startX) / pxPerSec) * precision;
        onTrimClip(Number(ci), side, dt, true);
        handle.onpointermove = null;
      };
    };
  });
}
