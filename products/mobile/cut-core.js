import { exactValue } from "./numeric-range";
import { copyClip, moveUnit, siblings, nest, dissolve } from "./sequence";
import { createProxyCache, proxyControl } from "./proxy";
import { layerTools } from "./video-layers";
import { scriptTools } from "./motion-tools";
import { gradeUI } from "./grade-controls";
import { renderer } from "./transfer";
import { exportDialog } from "./native-export";
import { audioLayers } from "./audio-layers";
import { pack, unpack, subtitles, exportSubs } from "./cut-project";
import { withDuration } from "./webm";
import { tools, wireTools } from "./clip-tools";
import { envelope } from "./motion";
import { applyGrade } from "./color";
import { duration, dimensions, compose, controls } from "./compositor";
import { seekComposition } from "./hypermotion/engine";
import { mountHyperMotionUI } from "./hypermotion/editor-ui";
import { createAIBridge, mountAIPanel } from "./studio/ai-bridge";
import { mountColorProControls } from "./studio/color-pro";
import { mountAudioProPanel } from "./studio/audio-pro";
import { renderMultitrackTimeline } from "./studio/timeline-ui";
import { mountCameraPathUI } from "./studio/camera-path";
import { attachTimelineGestures } from "./studio/gestures";
import {
  applyCutPrefs,
  openCutPrefsDialog,
  enterCutFullscreen,
} from "./studio/workspace-ui";
import { drawLayers } from "./layer-pixels.js";
import { probeSegmentation, trackObject } from "./studio/vision";
import {
  $,
  dialog,
  modal,
  icon,
  button,
  click,
  choose,
  icons,
  esc,
  save,
  toast,
  native,
  problem,
  historyFor,
  photo,
} from "./common";

function time(t) {
  const safe = Math.max(0, Number.isFinite(t) ? t : 0);
  return Math.floor(safe / 60) + ":" + (safe % 60).toFixed(1).padStart(4, "0");
}
const mediaError = "Не удалось прочитать видео. Попробуйте MP4 с H.264.";

function ready(v, event) {
  return new Promise((ok, no) => {
    const timeout = setTimeout(() => finish(false), 20000);
    const yes = () => finish(true),
      fail = () => finish(false);
    function finish(good) {
      clearTimeout(timeout);
      v.removeEventListener(event, yes);
      v.removeEventListener("error", fail);
      if (good) ok();
      else no(Error(mediaError));
    }
    v.addEventListener(event, yes);
    v.addEventListener("error", fail);
  });
}
async function load(v, blob) {
  const promise = ready(v, "loadeddata");
  v.src = URL.createObjectURL(blob);
  await promise;
}
function release(v) {
  v.pause();
  if (v.src) URL.revokeObjectURL(v.src);
  v.removeAttribute("src");
  v.load();
}
export async function importClips(files) {
  const out = [];
  for (const file of files) {
    if (file.size > 2048 * 1024 * 1024)
      throw Error("Лимит одного клипа — 2 ГиБ");
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    try {
      const blob = file.slice(0, file.size, file.type || "video/mp4");
      await load(v, blob);
      if (!Number.isFinite(v.duration) || v.duration < 0.2)
        throw Error("Нужен клип длительностью от 0,2 с");
      const poster = document.createElement("canvas");
      poster.width = 164;
      poster.height = 92;
      poster.getContext("2d").drawImage(v, 0, 0, poster.width, poster.height);
      out.push({
        poster: poster.toDataURL("image/jpeg", 0.76),
        blob,
        name: file.name,
        start: 0,
        end: v.duration,
        duration: v.duration,
        muted: false,
        caption: "",
        filter: "none",
        width: v.videoWidth,
        height: v.videoHeight,
      });
    } finally {
      release(v);
    }
  }
  return out;
}
async function picture(data) {
  if (!data) return null;
  const image = new Image();
  image.src = data.src;
  await image.decode();
  return image;
}
function createInset() {
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.muted = true;
  return video;
}
function insetTime(c, at) {
  return at - c.inset.origin;
}
async function positionInset(inset, c, at) {
  const t = Math.max(0, Math.min(insetTime(c, at), (inset.duration || 0) - 0.01));
  if (Math.abs(t - inset.currentTime) < 0.002 && !inset.seeking) return;
  const done = ready(inset, "seeked");
  inset.currentTime = t;
  await done;
}
async function lastFrame(clip, canvas) {
  const video = document.createElement("video");
  video.muted = true;
  const inset = clip.inset ? createInset() : null;
  try {
    await load(video, clip.blob);
    const done = ready(video, "seeked");
    video.currentTime = Math.max(clip.start, clip.end - 0.04);
    await done;
    if (inset) {
      await load(inset, clip.inset.blob);
      await positionInset(inset, clip, video.currentTime);
    }
    const still = document.createElement("canvas");
    still.width = canvas.width;
    still.height = canvas.height;
    compose(
      still.getContext("2d"),
      video,
      clip,
      await picture(clip.overlay),
      await picture(clip.drawing),
      null,
      inset,
    );
    return still;
  } finally {
    release(video);
    if (inset) release(inset);
  }
}

// Shared mount entrypoint usable from Android library() AND Windows LumaCutStudioWindow.tsx.
export function mountCutStudio(work, d, change, back, platform = {}) {
  const aiBridge = createAIBridge(platform);
  let index = 0,
    mode = "",
    token = 0,
    alive = true,
    ctx,
    mix,
    gain,
    frame,
    active,
    loading = false;
  let timelineZoom = 68,
    editMode = "ripple",
    dockTab = "edit",
    leftTab = "hyper",
    mtExpanded = false,
    fsExit = null;
  const trackState = { v1: {}, v2: {}, m1: {} };
  const inset = createInset();
  const proxies = createProxyCache();
  let playingBlob;
  let extras = [];
  let v2Pool = [];
  let hmDispose = () => {};
  let camDispose = () => {};
  let gestureDispose = () => {};
  let colorProRef = null;

  function clearV2Pool() {
    for (const item of v2Pool) {
      item.video.onseeked = null;
      release(item.video);
    }
    v2Pool = [];
  }
  function syncV2Pool(play, timelineT) {
    const wanted = d.videoTracks || [];
    if (v2Pool.length !== wanted.length || v2Pool.some((p, i) => p.blob !== wanted[i].blob)) {
      clearV2Pool();
      for (const vt of wanted) {
        if (!vt?.blob) continue;
        const video = createInset();
        const item = { video, blob: vt.blob, layer: vt, ready: false };
        v2Pool.push(item);
        load(video, vt.blob)
          .then(() => {
            item.ready = true;
            if (!mode && alive) paint();
          })
          .catch(() => {});
        video.onseeked = () => {
          if (!mode && alive) paint();
        };
      }
    }
    for (let i = 0; i < v2Pool.length; i++) {
      const item = v2Pool[i];
      const vt = wanted[i];
      if (!vt || !item.ready) continue;
      item.layer = vt;
      const start = Number(vt.start) || 0;
      const dur = Math.max(0.05, Number(vt.duration) || 1);
      const srcOff = Math.max(0, Number(vt.sourceOffset) || 0);
      if (vt.hidden || timelineT < start || timelineT >= start + dur) {
        item.video.pause();
        continue;
      }
      const target = Math.max(
        0,
        Math.min((item.video.duration || dur) - 0.01, srcOff + (timelineT - start)),
      );
      if (!item.video.seeking && Math.abs(item.video.currentTime - target) > (play ? 0.14 : 0.01)) {
        item.video.currentTime = target;
      }
      item.video.muted = !!vt.muted || (vt.volume ?? 0) <= 0;
      if (play && item.video.paused && !item.video.ended) {
        item.video.play().catch(() => {});
      } else if (!play) {
        item.video.pause();
      }
    }
  }

  // Migrate legacy d.music transparently into d.tracks if not already migrated.
  if (d.music && !d.tracks?.some((tr) => tr.blob === d.music.blob)) {
    (d.tracks ??= []).push({
      blob: d.music.blob,
      name: d.music.name || "Музыка",
      volume: d.musicVolume ?? 0.4,
      offset: d.musicOffset || 0,
      sourceOffset: 0,
    });
    delete d.music;
  }

  function clearExtras() {
    for (const { video, source, vol } of extras) {
      video.onseeked = null;
      source?.disconnect();
      vol?.disconnect();
      release(video);
    }
    extras = [];
  }
  function syncExtras(play) {
    for (const { video, layer } of extras) {
      const delta = v.currentTime - layer.origin;
      if (delta < 0 || delta >= video.duration || v.paused) video.pause();
      if (delta < 0 || delta >= video.duration) continue;
      if (
        !video.seeking &&
        Math.abs(delta - video.currentTime) > (play ? 0.12 : 0.005)
      )
        video.currentTime = delta;
      if (play && video.paused && !video.ended) video.play().catch(problem);
    }
  }
  let insetBlob;
  function clearInset() {
    inset.onseeked = null;
    if (inset.src) release(inset);
    insetBlob = null;
  }
  const track = new Audio();
  track.preload = "auto";
  let overlay = null,
    drawing,
    previous,
    syncTools,
    trackGain,
    trackBlob;

  const history = historyFor(
    () => structuredClone({ ...d, index }),
    (snap) => {
      const { index: i, link, ...project } = snap;
      for (const key of Object.keys(d))
        if (!["title", "id", "link"].includes(key)) delete d[key];
      const title = d.title;
      Object.assign(
        d,
        {
          music: null,
          ratio: "auto",
          quality: 720,
          fps: 30,
          musicVolume: 0.4,
          musicOffset: 0,
        },
        project,
        { title },
      );
      index = Math.min(i, Math.max(0, d.clips.length - 1));
      change();
      return render();
    },
    18,
  );
  const multi = audioLayers(d, history, change, render);

  work.innerHTML = `
    <div class="cut cut-pro">
      <nav class="cut-top-nav">
        ${button("undo", "undo-2", "Отменить")}
        ${button("redo", "redo-2", "Повторить")}
        <select id="fps" aria-label="Кадров в секунду">
          <option value="24">24 FPS</option><option value="25">25 FPS</option>
          <option value="30">30 FPS</option><option value="50">50 FPS</option><option value="60">60 FPS</option>
        </select>
        <select id="ratio" aria-label="Пропорции">
          <option value="auto">Авто</option><option>16:9</option><option>9:16</option>
          <option>1:1</option><option>4:5</option><option>21:9</option>
        </select>
        <select id="quality" aria-label="Качество экспорта">
          <option value="480">480p</option><option value="720">720p</option>
          <option value="1080">1080p</option><option value="1440">1440p</option><option value="2160">4K</option>
        </select>
        ${button("add", "plus", "Добавить видео", true)}
        ${button("sound", "music", "Звук", true)}
        <button id="prefsBtn" type="button" aria-label="Настройки рабочего места" title="Настройки">⚙</button>
        <button id="fsBtn" type="button" aria-label="На весь экран" title="На весь экран">⛶</button>
        <small id="total" style="margin-left:auto;white-space:nowrap"></small>
      </nav>
      <div class="cut-studio-grid">
        <aside class="cut-left-pane">
          <div class="row" style="margin-bottom:6px">
            <button id="ltHyper" class="active">HyperMotion</button>
            <button id="ltAI">AI</button>
          </div>
          <div id="leftHyper"></div>
          <div id="leftAI" hidden></div>
        </aside>
        <section class="player" id="cutPlayer">
          <div class="cut-stage" id="cutStage">
            <video playsinline preload="auto"></video>
            <canvas width="1280" height="720"></canvas>
          </div>
          <div class="transport">
            ${button("play", "play", "Воспроизвести")}
            <input type="range" aria-label="Позиция" id="seek" min="0" step="0.01" value="0" class="grow">
            <small id="time"></small>
          </div>
          <div class="fs-transport" id="fsTransport" hidden>
            <button type="button" data-fs-step="-5">−5с</button>
            <button type="button" data-fs-frame="-1">−1к</button>
            <button type="button" id="fsPlay" class="primary">▶</button>
            <button type="button" data-fs-frame="1">+1к</button>
            <button type="button" data-fs-step="5">+5с</button>
            <button type="button" id="fsClose">✕ Выход</button>
          </div>
          <div id="viewOptions">
            <label>Просмотр <select id="previewQuality"><option value="0">Авто</option><option value="360">360p</option><option value="480">480p</option><option value="720">720p</option><option value="1080">1080p</option></select></label>
            <label>Сетка <input id="viewGrid" type="number" min="0" max="16" value="0"></label>
          </div>
        </section>
        <div class="cut-dock" role="tablist">
          <button data-dock="edit" class="active">Монтаж</button>
          <button data-dock="hyper">HyperMotion</button>
          <button data-dock="audio">Звук Pro</button>
          <button data-dock="vision">Трекинг</button>
          <button data-dock="ai">AI</button>
        </div>
        <div class="cut-inspector">
          <div id="panelEdit" class="cut-panel-section">
            <div id="controls"></div>
            <div id="audioTrack"></div>
          </div>
          <div id="panelHyper" class="cut-panel-section" data-mobile-hidden="1"></div>
          <div id="panelAudio" class="cut-panel-section" data-mobile-hidden="1"></div>
          <div id="panelVision" class="cut-panel-section" data-mobile-hidden="1"></div>
          <div id="panelAI" class="cut-panel-section" data-mobile-hidden="1"></div>
        </div>
      </div>
      <section class="mt-wrap" id="mtWrap"></section>
    </div>
  `;

  const cutRoot = work.querySelector(".cut-pro");
  applyCutPrefs(cutRoot);

  const stage = work.querySelector("#cutStage"),
    v = work.querySelector("video"),
    canvas = work.querySelector("canvas"),
    g = canvas.getContext("2d", { alpha: false }),
    seek = work.querySelector("#seek");

  const fitCanvasToStage = () => {
    if (!stage || !canvas) return;
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (sw <= 0 || sh <= 0) return;
    const ar = (canvas.width || 1280) / Math.max(1, canvas.height || 720);
    let dw = sw;
    let dh = dw / ar;
    if (dh > sh) {
      dh = sh;
      dw = dh * ar;
    }
    canvas.style.width = Math.max(1, Math.round(dw)) + "px";
    canvas.style.height = Math.max(1, Math.round(dh)) + "px";
  };
  const stageObserver =
    typeof ResizeObserver === "function" && stage
      ? new ResizeObserver(() => fitCanvasToStage())
      : null;
  stageObserver?.observe(stage);

  work.querySelector("#prefsBtn").onclick = () => openCutPrefsDialog(cutRoot);
  const toggleFs = () => {
    const playerEl = work.querySelector("#cutPlayer");
    const fsBar = work.querySelector("#fsTransport");
    if (fsExit) {
      fsExit();
      fsExit = null;
      if (fsBar) fsBar.hidden = true;
      requestAnimationFrame(fitCanvasToStage);
      return;
    }
    if (fsBar) fsBar.hidden = false;
    fsExit = enterCutFullscreen(playerEl, () => {
      fsExit = null;
      if (fsBar) fsBar.hidden = true;
      requestAnimationFrame(fitCanvasToStage);
    });
    requestAnimationFrame(fitCanvasToStage);
  };
  work.querySelector("#fsBtn").onclick = toggleFs;
  work.querySelector("#fsClose").onclick = () => fsExit?.();
  work.querySelector("#fsPlay").onclick = () => run(false);
  work.querySelectorAll("[data-fs-step]").forEach((btn) => {
    btn.onclick = () => {
      if (!active) return;
      const step = Number(btn.dataset.fsStep);
      seekTo(Math.max(active.start, Math.min(active.end - 0.01, v.currentTime + step))).catch(problem);
    };
  });
  work.querySelectorAll("[data-fs-frame]").forEach((btn) => {
    btn.onclick = () => {
      if (!active) return;
      const f = Number(btn.dataset.fsFrame) / (d.fps || 30);
      seekTo(Math.max(active.start, Math.min(active.end - 0.01, v.currentTime + f))).catch(problem);
    };
  });

  gestureDispose = attachTimelineGestures(work.querySelector("#mtWrap"), {
    getZoom: () => timelineZoom,
    setZoom: (z) => {
      timelineZoom = z;
      drawTimeline();
    },
    getDuration: () => total(),
    onSeek: (sec) => {
      seek.value = sec;
      seek.oninput?.();
    },
    isBusy: () => !!mode,
  });

  let bypass = false,
    grid = 0,
    previewSize = 0,
    autoSize = 720,
    queued = 0;

  function applyDockUI() {
    work.querySelectorAll(".cut-dock button").forEach((b) => {
      b.classList.toggle("active", b.dataset.dock === dockTab);
    });
    const map = {
      edit: "panelEdit",
      hyper: "panelHyper",
      audio: "panelAudio",
      vision: "panelVision",
      ai: "panelAI",
    };
    for (const [k, id] of Object.entries(map)) {
      const el = work.querySelector("#" + id);
      if (el) el.dataset.mobileHidden = dockTab === k ? "0" : "1";
    }
  }
  work.querySelectorAll(".cut-dock button").forEach((btn) => {
    btn.onclick = () => {
      dockTab = btn.dataset.dock;
      applyDockUI();
      if (dockTab === "hyper") mountHyper();
      if (dockTab === "audio") mountAudio();
      if (dockTab === "vision") mountVision();
      if (dockTab === "ai") mountAI();
    };
  });

  const ltHyper = work.querySelector("#ltHyper");
  const ltAI = work.querySelector("#ltAI");
  const syncLeft = () => {
    ltHyper.classList.toggle("active", leftTab === "hyper");
    ltAI.classList.toggle("active", leftTab === "ai");
    work.querySelector("#leftHyper").hidden = leftTab !== "hyper";
    work.querySelector("#leftAI").hidden = leftTab !== "ai";
    if (leftTab === "hyper") mountHyper();
    if (leftTab === "ai") mountAI();
  };
  ltHyper.onclick = () => {
    leftTab = "hyper";
    syncLeft();
  };
  ltAI.onclick = () => {
    leftTab = "ai";
    syncLeft();
  };

  function mountHyper() {
    hmDispose();
    const target =
      window.innerWidth >= 900
        ? work.querySelector("#leftHyper")
        : work.querySelector("#panelHyper");
    if (!target) return;
    const h = mountHyperMotionUI(target, {
      d,
      history,
      change,
      render: () => {
        paint();
        drawTimeline();
      },
      getTime: () => position(),
      aiBridge,
      isBusy: () => !!mode,
    });
    hmDispose = h.destroy;
  }

  function mountAI() {
    const target =
      window.innerWidth >= 900
        ? work.querySelector("#leftAI")
        : work.querySelector("#panelAI");
    if (!target) return;
    mountAIPanel(target, {
      bridge: aiBridge,
      d,
      history,
      change,
      render,
      getActiveClip: () => d.clips[index],
    });
  }

  function mountAudio() {
    const target = work.querySelector("#panelAudio");
    if (!target) return;
    mountAudioProPanel(target, {
      d,
      history,
      change,
      render,
      getActiveClip: () => d.clips[index],
      getIndex: () => index,
    });
  }

  async function mountVision() {
    const target = work.querySelector("#panelVision");
    if (!target) return;
    target.innerHTML = `<div class="ai-panel">
      <strong>Трекинг и сегментация</strong>
      <div id="visSegStatus"><small>Проверка MediaPipe…</small></div>
      <div class="row">
        <button id="visTrackBtn" class="primary">Трекинг объекта (NCC)</button>
      </div>
      <small>Кликните «Трекинг объекта», чтобы отследить центр кадра (или выделенную точку) и создать реальные ключевые кадры движения.</small>
      <div id="visTrackOut" class="ai-output"></div>
    </div>`;
    const seg = await probeSegmentation(platform.segmentUrl || "/segment/");
    if (target.querySelector("#visSegStatus"))
      target.querySelector("#visSegStatus").textContent = seg.detail;
    const tb = target.querySelector("#visTrackBtn");
    if (tb) {
      tb.onclick = async () => {
        const c = d.clips[index];
        if (!c || v.readyState < 2) return toast("Сначала загрузите клип");
        tb.disabled = true;
        try {
          const keys = await trackObject(v, c, 0.5, 0.5, (p) => {
            target.querySelector("#visTrackOut").textContent =
              "Анализ: " + Math.round(p * 100) + "%";
          });
          history.checkpoint();
          c.keys = keys;
          change();
          paint();
          target.querySelector("#visTrackOut").textContent =
            "Создано ключевых кадров: " + keys.length;
          toast("Трекинг завершён · " + keys.length + " ключей");
        } catch (err) {
          target.querySelector("#visTrackOut").textContent = err.message;
        } finally {
          tb.disabled = false;
        }
      };
    }
  }

  work.querySelector("#previewQuality").onchange = (e) => {
    previewSize = +e.target.value;
    resize();
  };
  work.querySelector("#viewGrid").oninput = (e) => {
    grid = Math.min(16, Math.max(0, Math.round(+e.target.value)));
    invalidate();
  };
  work.querySelector("#viewGrid").onchange = (e) => (e.target.value = grid);

  function invalidate() {
    if (!queued && !mode)
      queued = requestAnimationFrame(() => {
        queued = 0;
        if (alive && !mode) paint();
      });
  }

  function position() {
    if (!active || !d.clips.length) return 0;
    return (
      d.clips.slice(0, index).reduce((a, x) => a + duration(x), 0) +
      Math.max(0, v.currentTime - active.start) / (active.speed || 1)
    );
  }
  const total = () => d.clips.reduce((sum, c) => sum + duration(c), 0);

  function paint() {
    const c = active;
    if (!c || v.readyState < 2) return;
    const timelineT = position();

    compose(
      g,
      v,
      c,
      overlay,
      drawing,
      previous,
      inset,
      bypass,
      d.adjustment,
      extras,
    );
    // Non-stale live indicator when Freeze-Frame export mode is active.
    if (c.freezeAt != null && mode !== "export") {
      g.save();
      g.fillStyle = "rgba(15, 23, 42, 0.82)";
      g.strokeStyle = "#38bdf8";
      g.lineWidth = 2;
      const pw = Math.max(108, Math.round(canvas.width * 0.14));
      const ph = 28;
      g.fillRect(14, 14, pw, ph);
      g.strokeRect(14, 14, pw, ph);
      g.fillStyle = "#e0f2fe";
      g.font = "bold 13px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("СТОП-КАДР", 14 + pw / 2, 14 + ph / 2);
      g.restore();
    }

    // Live independent video overlays (V2+)
    if (!trackState.v2?.hide && v2Pool.length) {
      const activeV2 = v2Pool
        .filter(
          (item) =>
            item.ready &&
            item.layer &&
            !item.layer.hidden &&
            timelineT >= (Number(item.layer.start) || 0) &&
            timelineT <
              (Number(item.layer.start) || 0) +
                Math.max(0.05, Number(item.layer.duration) || 1),
        )
        .map((item) => ({
          video: item.video,
          layer: {
            ...item.layer,
            origin: (Number(item.layer.start) || 0) - (Number(item.layer.sourceOffset) || 0),
          },
        }));
      if (activeV2.length) drawLayers(g, activeV2, timelineT);
    }

    // Time-ranged adjustment layers (ADJ)
    if (!bypass && d.adjustments?.length) {
      for (const adj of d.adjustments) {
        if (!adj.hidden && timelineT >= adj.start && timelineT <= adj.end) {
          applyGrade(g, adj, timelineT);
        }
      }
    }

    // Live HyperMotion scenes overlay (M1+) with sourceOffset and V1 end clamping
    const v1Total = total();
    if (!trackState.m1?.hide && d.hyperScenes?.length) {
      for (const hs of d.hyperScenes) {
        const hsStart = Math.max(0, Number(hs.start) || 0);
        const hsEnd =
          v1Total > 0 ? Math.min(v1Total, Number(hs.end) || 0) : Number(hs.end) || 0;
        const srcOff = Math.max(0, Number(hs.sourceOffset) || 0);
        if (
          !hs.hidden &&
          hs.composition &&
          timelineT >= hsStart &&
          timelineT < hsEnd
        ) {
          seekComposition(hs.composition, srcOff + (timelineT - hsStart), g, {
            width: canvas.width,
            height: canvas.height,
            beatMarkers: c.beats || d.beatMarkers || [],
          });
        }
      }
    }

    if (grid > 1 && mode !== "export") {
      g.save();
      g.strokeStyle = "rgba(255,255,255,.66)";
      g.lineWidth = 1.5;
      g.beginPath();
      for (let i = 1; i < grid; i++) {
        const x = (canvas.width * i) / grid,
          y = (canvas.height * i) / grid;
        g.moveTo(x, 0);
        g.lineTo(x, canvas.height);
        g.moveTo(0, y);
        g.lineTo(canvas.width, y);
      }
      g.stroke();
      g.restore();
    }
    if (!mode) {
      syncTools?.();
      colorProRef?.refreshScope?.();
    }
    seek.value = timelineT;
    work.querySelector("#time").textContent = time(timelineT) + " / " + time(total());
    const ph = work.querySelector("#mtPlayhead");
    if (ph) ph.style.left = Math.round(timelineT * timelineZoom) + "px";
    if (gain)
      gain.gain.value = c.muted
        ? 0
        : (c.volume ?? 1) *
          envelope(
            (v.currentTime - c.start) / (c.speed || 1),
            duration(c),
            c.audioIn,
            c.audioOut,
          );
  }

  function resize() {
    const cap = proxies.has(active?.blob, active) ? 480 : 1080;
    const [w, h] = dimensions(
      mode === "export"
        ? d
        : {
            ...d,
            quality: Math.min(
              cap,
              previewSize ||
                Math.min(mode ? autoSize : 1080, d.quality || 720),
            ),
          },
    );
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.aspectRatio = canvas.width + "/" + canvas.height;
    fitCanvasToStage();
    paint();
  }

  for (const key of ["quality", "ratio", "fps"]) {
    work.querySelector("#" + key).onchange = (e) => {
      history.checkpoint();
      d[key] = key === "ratio" ? e.target.value : +e.target.value;
      resize();
      change();
    };
  }
  click("undo", history.undo);
  click("redo", history.redo);
  click("sound", () =>
    choose("audio/*", false, async ([file]) => {
      if (file.size > 48000000) throw Error("Лимит звука — 48 МБ");
      const blob = new Blob([await file.arrayBuffer()], { type: file.type });
      const test = new Audio();
      try {
        await load(test, blob);
      } finally {
        release(test);
      }
      if (!alive) return;
      history.checkpoint();
      d.music = { name: file.name, blob };
      d.musicOffset = 0;
      change();
      await render();
    }),
  );

  function audioTrack() {
    if (d.music?.blob !== trackBlob) {
      release(track);
      trackBlob = null;
    }
    const host = work.querySelector("#audioTrack");
    host.innerHTML = d.music
      ? '<div class="row music"><span class="grow">' +
        esc(d.music.name) +
        "</span>" +
        button("noMusic", "trash-2", "Убрать звук") +
        "</div>" +
        '<div class="options"><label>Громкость дорожки<input type="range" id="musicVolume" min="0" max="1" step=".01"></label><label>Смещение, с<input type="number" id="musicOffset" min="0" step=".1"></label></div>'
      : "";
    multi.draw(host);
    click("subtitles", () => {
      dialog(
        '<h3>Субтитры</h3><button id="importSubs">Добавить SRT или VTT на текущий клип</button><button id="srt">Все слои в SRT</button><button id="vtt">Все слои в VTT</button>',
      );
      click("importSubs", () =>
        choose("*/*", false, async ([file]) => {
          if (file.size > 1024 * 1024) throw Error("Файл больше 1 МиБ");
          const clip = d.clips[index];
          if (!clip) throw Error("Сначала добавьте клип");
          const items = subtitles(await file.text(), clip);
          history.checkpoint();
          clip.titles = [...(clip.titles || []), ...items];
          change();
          modal.close();
          return render();
        }),
      );
      for (const ext of ["srt", "vtt"])
        click(ext, () => {
          const text = exportSubs(d.clips, ext === "vtt");
          modal.close();
          return save(
            d.title + "." + ext,
            new Blob([text], { type: "text/plain" }),
          );
        });
    });
    if (!d.music) return;
    click("noMusic", () => {
      history.checkpoint();
      d.music = null;
      change();
      audioTrack();
    });
    for (const [key, val] of [
      ["musicOffset", 0],
      ["musicVolume", 0.4],
    ]) {
      const el = work.querySelector("#" + key);
      el.value = d[key] ?? val;
      el.onchange = () => {
        history.checkpoint();
        d[key] = Math.max(0, +el.value);
        if (key === "musicVolume" && trackGain) trackGain.gain.value = d[key];
        el.value = d[key];
        change();
      };
    }
  }

  async function startMusic() {
    if (!d.music) return;
    if (trackBlob !== d.music.blob) {
      await load(track, d.music.blob);
      trackBlob = d.music.blob;
    }
    trackGain.gain.value = d.musicVolume ?? 0.4;
    const at = position() - (d.musicOffset || 0);
    track.currentTime = Math.max(0, Math.min(track.duration, at));
    if (at >= 0 && at < track.duration) await track.play();
  }
  async function seekTo(t) {
    if (Math.abs(v.currentTime - t) < 0.002 && !v.seeking) {
      paint();
      return;
    }
    const done = ready(v, "seeked");
    v.currentTime = t;
    await done;
    paint();
  }
  async function select(i, at) {
    const c = d.clips[i];
    index = i;
    previous = null;
    if (
      insetBlob !== c.inset?.blob ||
      (i && c.transition && c.transition !== "none")
    )
      clearInset();
    await proxies.hydrate(c.blob, c);
    const media = mode === "export" ? c.blob : proxies.get(c.blob, c) || c.blob;
    if (c !== active || playingBlob !== media) {
      release(v);
      active = null;
      await load(v, media);
      playingBlob = media;
      active = c;
    }
    [overlay, drawing, previous] = await Promise.all([
      picture(c.overlay),
      picture(c.drawing),
      i > 0 && c.transition && c.transition !== "none"
        ? lastFrame(d.clips[i - 1], canvas)
        : null,
    ]);
    if (c.inset && insetBlob !== c.inset.blob) {
      await load(inset, c.inset.blob);
      insetBlob = c.inset.blob;
    }
    clearExtras();
    for (const layer of c.layers || []) {
      const video = createInset(),
        item = { video, layer };
      extras.push(item);
      await load(video, layer.blob);
      video.playbackRate = c.speed || 1;
      if (ctx && layer.volume) {
        item.vol = ctx.createGain();
        item.vol.gain.value = layer.volume;
        item.source = ctx.createMediaElementSource(video);
        item.source.connect(item.vol);
        item.vol.connect(ctx.destination);
        item.vol.connect(mix);
        video.muted = false;
      }
      video.onseeked = () => {
        if (!mode && alive) paint();
      };
    }
    v.playbackRate = c.speed || 1;
    inset.playbackRate = v.playbackRate;
    if (gain)
      gain.gain.value = c.muted
        ? 0
        : (c.volume ?? 1) *
          envelope(
            (v.currentTime - c.start) / (c.speed || 1),
            duration(c),
            c.audioIn,
            c.audioOut,
          );
    else v.muted = c.muted;
    seek.min = 0;
    seek.max = total();
    await seekTo(at ?? c.start);
    syncExtras(false);
    syncV2Pool(false, position());
    if (c.inset) {
      await positionInset(inset, c, v.currentTime);
      inset.onseeked = () => {
        if (alive && !mode) paint();
      };
    }
    work.querySelectorAll(".timeline button").forEach((b, k) =>
      b.classList.toggle("active", index === k),
    );
    work.querySelector("#clip" + index)?.scrollIntoView({
      inline: "nearest",
      block: "nearest",
    });
    paint();
  }

  function refresh() {
    work.querySelector("#total").textContent = "Итого " + time(total());
    if (!active) return;
    if (work.querySelector("#limits"))
      work.querySelector("#limits").textContent =
        time(active.start) + " — " + time(active.end);
    seek.min = 0;
    seek.max = total();
    const sm = work.querySelector("#clip" + index + " small");
    if (sm) sm.textContent = time(duration(active));
  }

  function drawTimeline() {
    renderMultitrackTimeline(work.querySelector("#mtWrap"), {
      d,
      index,
      totalDuration: total(),
      zoom: timelineZoom,
      playhead: position(),
      editMode,
      trackState,
      expanded: mtExpanded,
      onToggleExpand: () => {
        mtExpanded = !mtExpanded;
        drawTimeline();
      },
      onMoveToV2: () => {
        const c = d.clips[index];
        if (!c) return;
        history.checkpoint();
        const at = position();
        (d.videoTracks ??= []).push({
          blob: c.blob,
          name: c.name || "Слой V2",
          start: at,
          duration: Math.max(0.5, duration(c)),
          sourceOffset: c.start || 0,
          size: 0.45,
          alpha: 1,
          x: 0.5,
          y: 0.5,
          volume: c.muted ? 0 : c.volume ?? 1,
        });
        change();
        syncV2Pool(false, at);
        drawTimeline();
        paint();
        toast("Клип скопирован на дорожку V2");
      },
      onZoom: (z) => {
        timelineZoom = z;
        drawTimeline();
      },
      onSeek: (sec) => {
        seek.value = sec;
        seek.oninput?.();
      },
      onSelectClip: (ci) => {
        index = ci;
        return render();
      },
      onAddMarker: () => {
        history.checkpoint();
        (d.markers ??= []).push({ at: position(), label: "Метка " + time(position()) });
        change();
        drawTimeline();
      },
      onModeChange: (m) => {
        editMode = m;
        drawTimeline();
      },
      onSnapToggle: () => {
        d.snap = !d.snap;
        change();
        drawTimeline();
      },
      onTrackFlag: (tr, fl) => {
        trackState[tr] = { ...(trackState[tr] || {}), [fl]: !trackState[tr]?.[fl] };
        drawTimeline();
        paint();
      },
      onTrimClip: (ci, side, dt, done) => {
        const c = d.clips[ci];
        if (!c) return;
        const delta = dt * (c.speed || 1);
        if (editMode === "slip") {
          const span = c.end - c.start;
          const nextStart = Math.max(0, Math.min(c.duration - span, c.start + delta * 0.25));
          const shift = nextStart - c.start;
          c.start = nextStart;
          c.end = nextStart + span;
          if (done) {
            for (const t of c.titles || []) {
              t.from += shift;
              t.to += shift;
            }
            for (const k of c.keys || []) k.at += shift;
          }
        } else if (editMode === "roll" && side === "end" && d.clips[ci + 1]) {
          const nxt = d.clips[ci + 1];
          const maxGrow = Math.min(c.duration - c.end, nxt.end - nxt.start - 0.15);
          const maxShrink = Math.min(c.end - c.start - 0.15, nxt.start);
          const applied = Math.max(-maxShrink, Math.min(maxGrow, delta * 0.25));
          c.end += applied;
          nxt.start -= applied;
        } else if (editMode === "roll" && side === "start" && d.clips[ci - 1]) {
          const prev = d.clips[ci - 1];
          const maxGrow = Math.min(c.start, prev.end - prev.start - 0.15);
          const maxShrink = Math.min(c.end - c.start - 0.15, prev.duration - prev.end);
          const applied = Math.max(-maxGrow, Math.min(maxShrink, delta * 0.25));
          c.start += applied;
          prev.end -= applied;
        } else if (side === "start") {
          c.start = Math.max(0, Math.min(c.end - 0.15, c.start + delta * 0.25));
        } else {
          c.end = Math.min(c.duration, Math.max(c.start + 0.15, c.end + delta * 0.25));
        }
        if (done) {
          history.checkpoint();
          change();
          render();
        } else {
          refresh();
        }
      },
      onMoveClip: (from, to) => {
        history.checkpoint();
        const [moved] = d.clips.splice(from, 1);
        d.clips.splice(to, 0, moved);
        index = to;
        change();
        render();
      },
      onAddAdj: () => {
        history.checkpoint();
        const at = position();
        (d.adjustments ??= []).push({
          start: at,
          end: Math.max(at + 2, Math.min(total() || 4, at + 4)),
          contrast: 18,
          vibrance: 14,
        });
        change();
        drawTimeline();
        paint();
        toast("Добавлен корректирующий слой ADJ");
      },
    });
  }

  function lock() {
    for (const el of work.querySelectorAll("button,select,input")) {
      const live =
        mode === "preview" &&
        el.closest(
          "#grading,#viewOptions,#filter,#volume,#volume-number,#musicVolume,#musicVolume-number,#caption,#textColor,#textY,#textSize,#textY-number,#textSize-number,#insetAlpha,#insetAlpha-number",
        );
      if (loading || (mode && !live)) {
        if (!el.disabled) {
          el.dataset.playbackLock = "1";
          el.disabled = true;
        }
      } else if (el.dataset.playbackLock) {
        delete el.dataset.playbackLock;
        el.disabled = false;
      }
    }
    seek.disabled = loading || !!mode || !d.clips.length;
    work.querySelector("#play").disabled = loading || !d.clips.length;
    if ($("#export")) $("#export").disabled = loading || !!mode || !d.clips.length;
    work.querySelector("#play").innerHTML = icon(mode ? "pause" : "play");
    work.querySelector("#play").setAttribute(
      "aria-label",
      mode ? "Остановить" : "Воспроизвести",
    );
    icons();
  }

  async function render(at) {
    if (!alive) return;
    const expanded = Array.from(
      work.querySelectorAll("#grading details"),
      (el) => el.open,
    );
    syncTools = null;
    work.querySelector("#fps").value = d.fps || 30;
    work.querySelector("#ratio").value = d.ratio || "auto";
    work.querySelector("#quality").value = d.quality || 720;
    audioTrack();
    drawTimeline();
    const c = d.clips[index];
    if (!c) {
      work.querySelector("#time").textContent = "";
      seek.value = 0;
      seek.disabled = true;
      clearInset();
      clearExtras();
      release(v);
      active = null;
      g.clearRect(0, 0, canvas.width, canvas.height);
      work.querySelector("#controls").innerHTML =
        '<p class="empty">Добавьте видео, чтобы начать монтаж</p>';
      refresh();
      lock();
      if (window.innerWidth >= 900) syncLeft();
      return;
    }
    resize();
    work.querySelector("#controls").innerHTML =
      tools() +
      '<div class="cut-action-pair">' +
      '<button id="nested">Вложенные клипы</button>' +
      '<button id="replaceSource">Заменить исходник</button>' +
      '</div>' +
      '<div class="cut-clip-bar">' +
      '<div class="cut-clip-meta"><small id="limits"></small></div>' +
      '<div class="row cut-clip-btns">' +
      button("split", "scissors", "Разрезать") +
      button("up", "arrow-up", "Раньше") +
      button("down", "arrow-down", "Позже") +
      button("mute", c.muted ? "volume-x" : "volume-2", "Звук") +
      button("copy", "copy", "Дублировать") +
      button("del", "trash-2", "Удалить клип") +
      '</div></div>' +
      '<label class="cut-range-row"><span>Начало</span><input type="range" id="begin" step="0.01" min="0" max="' +
      c.duration +
      '" value="' +
      c.start +
      '"></label><label class="cut-range-row"><span>Конец</span><input type="range" id="end" min="0" max="' +
      c.duration +
      '" step="0.01" value="' +
      c.end +
      '"></label><input aria-label="Титр" id="caption" class="cut-text-input" maxlength="100" placeholder="Титр на клипе" value="' +
      esc(c.caption) +
      '"><label class="cut-range-row"><span>Громкость клипа</span><input type="range" id="volume" min="0" max="2" step=".01"></label>' +
      controls(c);

    click("replaceSource", () =>
      choose("video/*", false, async (files) => {
        const [next] = await importClips(files);
        if (next.duration < c.end - 0.001)
          throw Error("Новый файл короче выбранного фрагмента");
        history.checkpoint();
        d.clips[index] = {
          ...c,
          blob: next.blob,
          name: next.name,
          duration: next.duration,
          poster: next.poster,
          width: next.width,
          height: next.height,
        };
        change();
        return render();
      }),
    );

    loading = true;
    lock();
    try {
      await select(index, at);
    } finally {
      loading = false;
      lock();
    }
    refresh();
    syncTools = wireTools({
      clip: c,
      canvas,
      v,
      overlay,
      inset,
      fps: () => d.fps || 30,
      history,
      change,
      paint,
      render,
      seekTo,
      locked: () => !!mode || loading || !alive,
    });
    bypass = false;
    const cfg = {
      before: () => history.checkpoint(),
      commit: () => {
        const flt = work.querySelector("#filter");
        if (flt) flt.value = c.filter;
        change();
      },
      paint: invalidate,
      compare: (val) => {
        bypass = val;
        invalidate();
      },
      getFrameSource: () => (v.readyState >= 2 ? v : canvas),
    };
    const highlight = gradeUI(work.querySelector("#grading"), c, d.clips, cfg);
    colorProRef = mountColorProControls(work.querySelector("#grading"), c, {
      ...cfg,
      sourceCanvas: canvas,
      saveFile: (name, blob) => save(name, blob),
    });
    camDispose();
    const camHost = work.querySelector("#cameraPanelHost");
    if (camHost) {
      camDispose =
        mountCameraPathUI(camHost, {
          clip: c,
          video: v,
          history,
          change,
          paint: invalidate,
        }) || (() => {});
    }
    scriptTools({
      c,
      d,
      index,
      history,
      change,
      render,
      at: () => v.currentTime,
    });
    layerTools({
      c,
      d,
      history,
      change,
      render,
      position,
      importClips,
      at: () => v.currentTime,
    });
    proxyControl(c, proxies, () => render(v.currentTime), load, release);
    d.adjustment ??= {};
    gradeUI(work.querySelector("#grading"), d.adjustment, [], cfg);
    const trSelect = work.querySelector("#transition");
    trSelect.value = c.transition || "none";
    trSelect.closest("details").hidden = index === 0;
    const syncTrChips = () => {
      work.querySelectorAll("#trGrid .tr-chip").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip.dataset.tr === trSelect.value));
      });
    };
    syncTrChips();
    trSelect.onchange = async (e) => {
      history.checkpoint();
      c.transition = e.target.value;
      syncTrChips();
      change();
      await render(c.start);
    };
    work.querySelectorAll("#trGrid .tr-chip").forEach((chip) => {
      chip.onclick = async () => {
        history.checkpoint();
        c.transition = chip.dataset.tr;
        trSelect.value = c.transition;
        syncTrChips();
        change();
        await render(c.start);
      };
    });
    click("copy", () => {
      history.checkpoint();
      d.clips.splice(++index, 0, copyClip(c));
      change();
      return render();
    });
    click("rotate", () => {
      history.checkpoint();
      c.rotation = ((c.rotation || 0) + 90) % 360;
      paint();
      change();
    });
    click("fill", () => {
      history.checkpoint();
      c.fill = !c.fill;
      work.querySelector("#fill").textContent = c.fill ? "Вписать" : "Заполнить";
      paint();
      change();
    });
    click("overlay", () =>
      choose("image/*", false, async ([file]) => {
        const img = await photo(file);
        if (!alive || c !== active) return;
        history.checkpoint();
        c.overlay = img;
        active = null;
        change();
        await render();
      }),
    );
    if (c.overlay)
      click("dropOverlay", () => {
        history.checkpoint();
        delete c.overlay;
        overlay = null;
        change();
        return render();
      });
    click("videoLayer", () =>
      choose("video/*", false, async (files) => {
        const [clip] = await importClips(files);
        if (!alive || active !== c) return;
        history.checkpoint();
        c.inset = { name: clip.name, blob: clip.blob, origin: c.start };
        change();
        await render(c.start);
      }),
    );
    if (c.inset) {
      work.querySelector("#layerName").textContent = c.inset.name;
      click("layerStart", () => {
        history.checkpoint();
        c.inset = { ...c.inset, origin: v.currentTime };
        change();
        return render(v.currentTime);
      });
      click("layerRemove", () => {
        history.checkpoint();
        delete c.inset;
        change();
        return render(v.currentTime);
      });
    }
    const defaults = {
      insetX: 0.95,
      insetY: 0.05,
      insetSize: 0.35,
      insetAlpha: 1,
      volume: 1,
      smooth: false,
      transitionLength: 0.45,
      audioIn: 0,
      audioOut: 0,
      inkStart: 0,
      inkEnd: 1,
      speed: 1,
      fade: false,
      push: false,
      captionStyle: "",
      captionAnim: "",
      textColor: "#ffffff",
      textY: 0.83,
      textSize: 0.061,
      inText: 0,
      outText: 1,
      overlayX: 0.95,
      overlayY: 0.05,
      overlaySize: 0.3,
    };
    for (const [key, initial] of Object.entries(defaults)) {
      const el = work.querySelector("#" + key);
      if (!el) continue;
      const bool = typeof initial === "boolean";
      if (
        key === "speed" &&
        c.speed &&
        ![...el.options].some((o) => +o.value === c.speed)
      )
        el.add(new Option(c.speed + "×", c.speed));
      if (bool) el.checked = c[key] ?? initial;
      else el.value = c[key] ?? initial;
      let changed = false;
      el.oninput = () => {
        if (!changed) history.checkpoint();
        changed = true;
        c[key] = bool
          ? el.checked
          : typeof initial === "number"
            ? +el.value
            : el.value;
        if (key === "inkStart")
          el.value = c[key] = Math.min(c[key], (c.inkEnd ?? 1) - 0.01);
        if (key === "inkEnd")
          el.value = c[key] = Math.max(c[key], (c.inkStart ?? 0) + 0.01);
        if (key === "inText")
          el.value = c[key] = Math.min(c[key], (c.outText ?? 1) - 0.01);
        if (key === "outText")
          el.value = c[key] = Math.max(c[key], (c.inText ?? 0) + 0.01);
        if (!mode) refresh();
        invalidate();
      };
      el.onchange = () => {
        changed = false;
        if (el.type === "number")
          el.value = c[key] = Math.max(+el.min, Math.min(+el.max, c[key]));
        change();
      };
    }
    function move(depth, step) {
      history.checkpoint();
      index = moveUnit(d.clips, index, depth, step);
      modal.close();
      change();
      return render();
    }
    click("nested", () => {
      const path = c.groups || [];
      dialog(
        '<h3>Вложенные клипы</h3><label>Что переместить или объединить<select id="level14">' +
          [...path.map((g) => g.name), c.name]
            .map(
              (name, i) =>
                '<option value="' +
                i +
                '">' +
                (i + 1) +
                " · " +
                esc(name) +
                "</option>",
            )
            .join("") +
          '</select></label><div class="row"><button id="moveBack">Раньше</button><button id="moveForward">Позже</button><button id="dissolve">Разгруппировать</button></div><section id="createGroup"><label>Включить следующие фрагменты вплоть до<select id="groupEnd"></select></label><label>Имя группы<input id="groupName" maxlength="64" value="Сцена"></label><button id="doNest" class="primary">Объединить</button></section><p id="nestInfo"></p>',
      );
      const level = $("#level14");
      level.onchange = () => {
        const depth = +level.value,
          { units, at } = siblings(d.clips, index, depth);
        $("#moveBack").disabled = at === 0;
        $("#moveForward").disabled = at + 1 === units.length;
        $("#dissolve").hidden = !units[at].group;
        $("#createGroup").hidden = at + 1 === units.length;
        $("#nestInfo").textContent =
          at + 1 === units.length
            ? "Чтобы объединить фрагменты, начните с более раннего клипа."
            : "Каждый клип в группе можно править отдельно.";
        $("#groupEnd").replaceChildren(
          ...units
            .slice(at + 1)
            .map(
              ({ group, start, end }, i) =>
                new Option(
                  end + " · " + (group?.name || d.clips[start].name),
                  i + 2,
                ),
            ),
        );
      };
      level.onchange();
      click("moveBack", () => move(+level.value, -1));
      click("moveForward", () => move(+level.value, 1));
      click("dissolve", () => {
        history.checkpoint();
        dissolve(d.clips, index, +level.value);
        modal.close();
        change();
        return render();
      });
      click("doNest", () => {
        if (!$("#groupName").value.trim()) return $("#groupName").focus();
        history.checkpoint();
        nest(
          d.clips,
          index,
          +level.value,
          +$("#groupEnd").value,
          $("#groupName").value,
        );
        modal.close();
        change();
        return render();
      });
    });
    const root = siblings(d.clips, index, 0);
    work.querySelector("#up").disabled = root.at === 0;
    work.querySelector("#down").disabled = root.at === root.units.length - 1;
    for (const [id, offset] of [
      ["up", -1],
      ["down", 1],
    ])
      click(id, () => move(0, offset));
    click("split", () => {
      const pos = v.currentTime;
      if (pos < c.start + 0.15 || pos > c.end - 0.15)
        return toast("Выберите позицию внутри клипа");
      history.checkpoint();
      d.clips.splice(++index, 0, {
        ...copyClip(c),
        start: pos,
        transition: "none",
      });
      c.end = pos;
      change();
      return render();
    });
    click("del", () => {
      history.checkpoint();
      d.clips.splice(index, 1);
      index = Math.max(0, index - 1);
      change();
      return render();
    });
    click("mute", () => {
      history.checkpoint();
      c.muted = !c.muted;
      change();
      return render();
    });
    work.querySelector("#filter").value = c.filter;
    work.querySelector("#filter").onchange = (e) => {
      history.checkpoint();
      c.filter = e.target.value;
      highlight();
      paint();
      change();
    };
    work.querySelector("#caption").onfocus = () => history.checkpoint();
    work.querySelector("#caption").oninput = (e) => {
      c.caption = e.target.value;
      paint();
      change();
    };
    for (const [id, k] of [
      ["begin", "start"],
      ["end", "end"],
    ]) {
      const input = work.querySelector("#" + id);
      input.onpointerdown = () => history.checkpoint();
      input.oninput = (e) => {
        c[k] =
          k === "start"
            ? Math.min(+e.target.value, c.end - 0.15)
            : Math.max(+e.target.value, c.start + 0.15);
        if (d.snap) {
          const candidates = [
            ...(c.keys || []).map((k) => k.at),
            ...(c.titles || []).flatMap((t) => [t.from, t.to]),
            ...(c.beats || []),
          ];
          const nearest = candidates
            .filter(
              (x) =>
                x >= 0 &&
                x <= c.duration &&
                (k === "start" ? x <= c.end - 0.15 : x >= c.start + 0.15),
            )
            .sort((a, b) => Math.abs(a - c[k]) - Math.abs(b - c[k]))[0];
          if (Math.abs(nearest - c[k]) < 0.1) c[k] = nearest;
        }
        e.target.value = c[k];
        v.currentTime = k === "start" ? c.start : c.end - 0.04;
        refresh();
      };
      input.onchange = () => {
        change();
        drawTimeline();
      };
    }
    for (const range of work.querySelectorAll(
      ".cut label input[type=range]",
    )) {
      if (!range.closest("#grading") && range.id !== "mtZoom") exactValue(range);
    }
    work
      .querySelectorAll("#grading details")
      .forEach((el, i) => (el.open = !!expanded[i]));
    lock();
    if (window.innerWidth >= 900) syncLeft();
  }

  v.onseeked = () => {
    if (!alive || !active) return;
    if (!loading && !mode) {
      syncExtras(false);
      syncV2Pool(false, position());
    }
    if (!loading && !mode && active.inset && insetBlob === active.inset.blob)
      positionInset(inset, active, v.currentTime).catch(problem);
    paint();
  };

  let requested = null,
    scrubbing = false;
  seek.oninput = async () => {
    requested = +seek.value;
    if (scrubbing || mode || !active) return;
    scrubbing = true;
    try {
      while (requested !== null && alive) {
        let t = requested,
          n = 0;
        requested = null;
        while (n < d.clips.length - 1 && t >= duration(d.clips[n])) {
          t -= duration(d.clips[n]);
          n++;
        }
        const c = d.clips[n],
          at = Math.min(c.end - 0.01, c.start + t * (c.speed || 1));
        if (n === index) v.currentTime = at;
        else {
          index = n;
          await render(at);
        }
      }
    } catch (e) {
      problem(e);
    } finally {
      scrubbing = false;
    }
  };

  click("add", () =>
    choose("video/*", true, async (files) => {
      const items = await importClips(files);
      if (!alive) return;
      history.checkpoint();
      index = d.clips.length;
      d.clips.push(...items);
      await change();
      await render();
    }),
  );

  function stop() {
    token++;
    v.pause();
    syncExtras(false);
    inset.pause();
    track.pause();
  }

  async function run(record) {
    if (mode) {
      stop();
      return;
    }
    if (loading || !d.clips.length) return;
    const id = ++token;
    mode = record ? "export" : "preview";
    const source = Math.min(v.videoHeight, v.videoWidth);
    const screen =
      Math.min(
        stage?.clientHeight || canvas.clientHeight,
        stage?.clientWidth || canvas.clientWidth,
      ) * window.devicePixelRatio;
    const shortSide = Math.min(source || 720, screen || 720);
    autoSize = shortSide <= 360 ? 360 : shortSide <= 480 ? 480 : 720;
    lock();
    let recorder,
      finished,
      stream,
      parts = [],
      error;
    try {
      if (!ctx) {
        ctx = new AudioContext();
        mix = ctx.createMediaStreamDestination();
        gain = ctx.createGain();
        ctx.createMediaElementSource(v).connect(gain);
        gain.connect(ctx.destination);
        gain.connect(mix);
        trackGain = ctx.createGain();
        ctx.createMediaElementSource(track).connect(trackGain);
        trackGain.connect(mix);
        trackGain.connect(ctx.destination);
      }
      await ctx.resume();
      multi.start(ctx, mix);
      resize();
      v.muted = false;
      if (record) {
        if (!window.MediaRecorder || !canvas.captureStream)
          throw Error(
            "Этот WebView не поддерживает запись. Обновите Android System WebView.",
          );
        const mimeType = [
          d.fps === 60
            ? "video/mp4;codecs=avc1.42E02A,mp4a.40.2"
            : "video/mp4;codecs=avc1.42E028,mp4a.40.2",
          "video/webm;codecs=vp8,opus",
          "video/webm",
        ].find((t) => MediaRecorder.isTypeSupported(t));
        if (!mimeType) throw Error("Нет поддерживаемого видеокодека");
        stream = canvas.captureStream(d.fps || 30);
        stream.addTrack(mix.stream.getAudioTracks()[0].clone());
        recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond:
            (d.quality === 1080 ? 8500000 : 4500000) * (d.fps === 60 ? 1.6 : 1),
        });
        recorder.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        finished = new Promise((ok) => (recorder.onstop = ok));
        recorder.onerror = () => {
          error = Error("Устройство прервало запись");
          stop();
        };
        native("awake");
      }
      for (
        let n = record ? 0 : index;
        n < d.clips.length && token === id;
        n++
      ) {
        if (recorder?.state === "recording") recorder.pause();
        const from =
          !record && n === index && v.currentTime < active.end - 0.04
            ? v.currentTime
            : undefined;
        if (!record && n !== index) {
          index = n;
          await render(from);
        } else await select(n, from);
        await startMusic();
        if (token !== id) break;
        if (recorder) {
          if (recorder.state === "inactive") recorder.start(500);
          else recorder.resume();
        }
        await v.play();
        await new Promise((ok, no) => {
          let lastFrame = -1,
            lastTime = -1,
            measured = 0,
            slow = 0;
          work.querySelector("#total").textContent =
            (record ? "Экспорт " : "Просмотр ") +
            (n + 1) +
            " / " +
            d.clips.length;
          const tick = () => {
            if (v.error) {
              no(Error(mediaError));
              return;
            }
            if (active.inset && token === id) {
              if (inset.error) return no(Error(mediaError));
              const at = insetTime(active, v.currentTime);
              if (at >= 0 && at < inset.duration) {
                if (!inset.seeking && Math.abs(inset.currentTime - at) > 0.12)
                  inset.currentTime = at;
                if (inset.paused && !inset.ended) inset.play().catch(no);
              }
            }
            const count = v.getVideoPlaybackQuality?.().totalVideoFrames;
            const now = performance.now();
            if (
              record ||
              count !== lastFrame ||
              now - lastTime > 1000 / (d.fps || 30) + 12
            ) {
              const skipped = lastFrame >= 0 && count - lastFrame > 1;
              paint();
              lastFrame = count;
              lastTime = now;
              if (!record && !previewSize && autoSize > 360) {
                if (skipped || performance.now() - now > 30) slow++;
                if (++measured >= 8) {
                  if (slow >= 4) {
                    autoSize = autoSize > 480 ? 480 : 360;
                    resize();
                  }
                  measured = slow = 0;
                }
              }
            }
            syncExtras(true);
            syncV2Pool(true, position());
            multi.sync(position());
            if (
              d.music &&
              track.paused &&
              !track.ended &&
              position() >= (d.musicOffset || 0) &&
              token === id
            ) {
              track.play().catch(no);
            }
            if (token !== id || v.ended || v.currentTime >= active.end) {
              v.pause();
              inset.pause();
              track.pause();
              syncV2Pool(false, position());
              ok();
              return;
            }
            frame = requestAnimationFrame(tick);
          };
          tick();
        });
      }
      if (error) throw error;
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
        await finished;
        if (token === id) {
          const mp4 = recorder.mimeType.startsWith("video/mp4");
          const output = new Blob(parts, {
            type: mp4 ? "video/mp4" : "video/webm",
          });
          if (output.size < 1024) throw Error("Видео не записано");
          const movie = mp4 ? output : await withDuration(output, total());
          await save(d.title + (mp4 ? ".mp4" : ".webm"), movie);
        }
      }
    } finally {
      if (recorder && recorder.state !== "inactive") recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
      v.pause();
      inset.pause();
      track.pause();
      syncV2Pool(false, position());
      multi.close();
      native("sleep");
      mode = "";
      if (alive) {
        lock();
        await render(!record && token !== id ? v.currentTime : undefined);
      }
    }
  }

  click("play", () => run(false));
  if ($("#export")) {
    click("export", () => {
      if (platform.exportMP4) return platform.exportMP4(d, picture, lastFrame, seekComposition, () => run(true));
      return renderer
        ? exportDialog(d, change, picture, lastFrame, () => run(true), seekComposition)
        : run(true);
    });
  }

  // Keyboard shortcuts (desktop, Samsung DeX, external Android keyboard)
  const onKeyDown = (e) => {
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable)
      return;
    if (modal?.open) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.code === "Space" || e.key === "k" || e.key === "K") {
      e.preventDefault();
      run(false);
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      toggleFs();
    } else if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? history.redo() : history.undo();
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      history.redo();
    } else if (mod && e.key.toLowerCase() === "b") {
      e.preventDefault();
      work.querySelector("#split")?.click();
    } else if (e.key === "ArrowLeft" && active) {
      e.preventDefault();
      const delta = e.shiftKey ? 5 : 1 / (d.fps || 30);
      seekTo(Math.max(active.start, v.currentTime - delta)).catch(problem);
    } else if (e.key === "ArrowRight" && active) {
      e.preventDefault();
      const delta = e.shiftKey ? 5 : 1 / (d.fps || 30);
      seekTo(Math.min(active.end - 0.01, v.currentTime + delta)).catch(problem);
    } else if (e.key.toLowerCase() === "j" && active) {
      seekTo(Math.max(active.start, v.currentTime - 1)).catch(problem);
    } else if (e.key.toLowerCase() === "l" && active) {
      seekTo(Math.min(active.end - 0.01, v.currentTime + 1)).catch(problem);
    } else if (e.key.toLowerCase() === "m") {
      history.checkpoint();
      (d.markers ??= []).push({ at: position(), label: "Метка " + time(position()) });
      change();
      drawTimeline();
    } else if (e.key.toLowerCase() === "i" && active) {
      history.checkpoint();
      active.start = Math.min(active.end - 0.15, v.currentTime);
      change();
      render(active.start);
    } else if (e.key.toLowerCase() === "o" && active) {
      history.checkpoint();
      active.end = Math.max(active.start + 0.15, v.currentTime);
      change();
      render(active.end - 0.04);
    }
  };
  document.addEventListener("keydown", onKeyDown);

  back?.(() => {
    if (fsExit) {
      fsExit();
      fsExit = null;
      return true;
    }
    if (mode) {
      stop();
      return true;
    }
    return loading;
  });

  const pause = () => {
    if (document.hidden && mode && !v.paused) {
      stop();
      toast("Воспроизведение остановлено");
    }
  };
  const onViewportResize = () => {
    if (
      window.innerWidth >= 900 &&
      !work.querySelector("#leftHyper")?.children.length
    ) {
      syncLeft();
    }
  };
  window.addEventListener("resize", onViewportResize);
  document.addEventListener("visibilitychange", pause);

  const cleanup = () => {
    alive = false;
    stop();
    fsExit?.();
    hmDispose();
    camDispose();
    gestureDispose();
    stageObserver?.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(queued);
    release(v);
    clearInset();
    clearExtras();
    clearV2Pool();
    release(track);
    multi.close();
    ctx?.close();
    window.removeEventListener("resize", onViewportResize);
    document.removeEventListener("visibilitychange", pause);
    document.removeEventListener("keydown", onKeyDown);
  };
  if (window.innerWidth >= 900) syncLeft();
  render().catch(problem);
  return { dispose: cleanup, render, exportVideo: () => run(true) };
}

