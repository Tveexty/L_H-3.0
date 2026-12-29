import { $, dialog, modal, click, toast, native } from "./common";
import { serial, transfer } from "./transfer";
import { makePlan } from "./render-plan";
import { duration } from "./compositor";
import { captions } from "./motion";
import { drawTransitionOverlay } from "./transitions.js";

let running = false;
let current = "";
let cancelHandler = () => native(JSON.stringify({ op: "cancelRender" }));

window.addEventListener("luma:render", ({ detail }) => {
  running = !detail.startsWith("done:");
  current = running ? detail : detail.slice(5);
  if ($("#renderProgress")) $("#renderProgress").textContent = current;
  if ($("#cancelRender")) $("#cancelRender").hidden = !running;
  if (!running) toast(current);
});

const png = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Недостаточно памяти для графики")),
      "image/png",
    ),
  );

async function draw(c, i, w, h, d, picture, lastFrame, hyperRenderer) {
  const list = [];
  if (i === -1 && c === null) {
    // Global timeline-level HyperMotion scenes with sourceOffset & V1 clamping.
    const fps = d.fps || 30;
    const totalDur = (d.clips || []).reduce((acc, cl) => acc + duration(cl), 0);
    for (const hs of d.hyperScenes || []) {
      if (hs.hidden || !hs.composition || !hyperRenderer) continue;
      const start = Math.max(0, Number(hs.start) || 0);
      const rawEnd = Number(hs.end) || start + (hs.composition.duration || 4);
      const end = totalDur > 0 ? Math.min(totalDur, rawEnd) : rawEnd;
      const srcOff = Math.max(0, Number(hs.sourceOffset) || 0);
      if (end <= start) continue;
      const count = Math.max(1, Math.ceil((end - start) * fps));
      list.push({
        global: true,
        start,
        end,
        frames: async function* () {
          const layer = document.createElement("canvas");
          layer.width = w;
          layer.height = h;
          const ctx = layer.getContext("2d");
          try {
            for (let frame = 0; frame < count; frame++) {
              ctx.clearRect(0, 0, w, h);
              hyperRenderer(hs.composition, srcOff + frame / fps, ctx, {
                beatMarkers: d.beatMarkers || [],
                width: w,
                height: h,
              });
              yield await png(layer);
            }
          } finally {
            layer.width = layer.height = 1;
          }
        },
      });
    }
    return list;
  }

  const len = duration(c);
  if (
    !(
      c.caption ||
      c.overlay ||
      c.drawing ||
      c.titles?.length ||
      (i && c.transition && c.transition !== "none")
    )
  )
    return list;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  async function push(start, end) {
    list.push({ start, end, blob: await png(canvas) });
    g.clearRect(0, 0, w, h);
  }
  if (c.overlay) {
    const img = await picture(c.overlay),
      k = Math.min(w / img.width, h / img.height) * (c.overlaySize || 0.3);
    g.drawImage(
      img,
      (w - img.width * k) * (c.overlayX ?? 0.95),
      (h - img.height * k) * (c.overlayY ?? 0.05),
      img.width * k,
      img.height * k,
    );
    await push(0, len);
  }
  if (c.caption) {
    const start = (c.inText ?? 0) * len;
    const end = (c.outText ?? 1) * len;
    const hasAnim = c.captionAnim && c.captionAnim !== "none";
    const presetObj = {
      from: start,
      to: Math.max(start + 0.05, end),
      text: c.caption,
      color: c.textColor || "#ffffff",
      size: c.textSize || 0.061,
      x: 0.5,
      y: c.textY ?? 0.83,
      box: c.captionStyle ? undefined : true,
      preset: c.captionStyle || undefined,
      fx: c.captionAnim || (c.captionStyle ? undefined : "none"),
      bg: "#000000",
      bgAlpha: c.captionStyle ? undefined : 0.72,
      bgRadius: c.captionStyle ? undefined : 0.18,
    };
    if (hasAnim || (c.captionStyle && c.captionStyle !== "meme")) {
      const fps = d.fps || 30;
      const count = Math.max(1, Math.ceil((end - start) * fps));
      list.push({
        start,
        end,
        frames: async function* () {
          const layer = document.createElement("canvas");
          layer.width = w;
          layer.height = h;
          const ctx = layer.getContext("2d");
          try {
            for (let frame = 0; frame < count; frame++) {
              ctx.clearRect(0, 0, w, h);
              captions(ctx, { titles: [presetObj] }, start + frame / fps);
              yield await png(layer);
            }
          } finally {
            layer.width = layer.height = 1;
          }
        },
      });
    } else {
      captions(g, { titles: [presetObj] }, start);
      await push(start, end);
    }
  }
  const visible = (c.titles || []).filter(
    (t) => t.to > c.start && t.from < c.end,
  );
  const animated = visible.filter((t) => (t.fx && t.fx !== "none") || t.preset);
  const staticTitles = visible.filter((t) => (!t.fx || t.fx === "none") && !t.preset);
  if (animated.length) {
    const fps = d.fps || 30,
      speed = c.speed || 1;
    const minFrom = Math.max(c.start, Math.min(...animated.map((t) => t.from)));
    const maxTo = Math.min(c.end, Math.max(...animated.map((t) => t.to)));
    const start = Math.max(0, Math.floor(((minFrom - c.start) * fps) / speed) / fps);
    const end = Math.min(len, (maxTo - c.start) / speed);
    if (end > start) {
      list.push({
        start,
        end,
        frames: async function* () {
          const layer = document.createElement("canvas");
          layer.width = w;
          layer.height = h;
          const ctx = layer.getContext("2d");
          try {
            const count = Math.max(1, Math.ceil((end - start) * fps));
            for (let frame = 0; frame < count; frame++) {
              ctx.clearRect(0, 0, w, h);
              captions(ctx, { titles: animated }, c.start + (start + frame / fps) * speed);
              yield await png(layer);
            }
          } finally {
            layer.width = layer.height = 1;
          }
        },
      });
    }
  }
  for (const title of staticTitles) {
    captions(g, { titles: [title] }, title.from);
    await push(
      Math.max(0, (title.from - c.start) / (c.speed || 1)),
      Math.min(len, (title.to - c.start) / (c.speed || 1)),
    );
  }
  if (c.drawing) {
    g.drawImage(await picture(c.drawing), 0, 0, w, h);
    await push((c.inkStart ?? 0) * len, (c.inkEnd ?? 1) * len);
  }
  if (i && c.transition && c.transition !== "none") {
    const prevCanvas = await lastFrame(d.clips[i - 1], canvas);
    const trEnd = Math.min(len, Math.max(0.1, c.transitionLength || 0.45));
    const fps = d.fps || 30;
    const count = Math.max(1, Math.ceil(trEnd * fps));
    const snapshot = document.createElement("canvas");
    snapshot.width = w;
    snapshot.height = h;
    snapshot.getContext("2d").drawImage(prevCanvas, 0, 0, w, h);
    list.push({
      start: 0,
      end: trEnd,
      frames: async function* () {
        const layer = document.createElement("canvas");
        layer.width = w;
        layer.height = h;
        const ctx = layer.getContext("2d");
        try {
          for (let frame = 0; frame < count; frame++) {
            ctx.clearRect(0, 0, w, h);
            const p = count <= 1 ? 1 : frame / Math.max(1, count - 1);
            drawTransitionOverlay(ctx, c.transition, snapshot, p, w, h);
            yield await png(layer);
          }
        } finally {
          layer.width = layer.height = 1;
          snapshot.width = snapshot.height = 1;
        }
      },
    });
  }
  canvas.width = canvas.height = 1;
  return list;
}

function status() {
  dialog(
    '<h3>Экспорт MP4</h3><p id="renderProgress"></p><button id="cancelRender">Отменить экспорт</button>',
  );
  $("#renderProgress").textContent = current;
  $("#cancelRender").hidden = !running;
  click("cancelRender", () => cancelHandler());
}

export function exportDialog(d, change, picture, lastFrame, realtime, hyperRenderer) {
  if (running) return status();
  dialog(`<h3>Экспорт видео</h3><label>MP4 · видеокодек<select id="codec"><option value="h264_mediacodec">H.264 · MediaCodec</option><option value="hevc_mediacodec">HEVC · MediaCodec</option><option value="mpeg4">MPEG-4 · CPU</option></select></label>
 <label>Битрейт, кбит/с<input type="number" min="250" max="200000" placeholder="Автоматически" id="bitrate"></label>
 <small>SDR · звук AAC · подготовку файлов оставьте на экране. После выбора папки рендер идёт в фоне. Возможности кодека зависят от устройства.</small>
 <button id="permission">Разрешить уведомления</button>
 <button id="goMP4" class="primary">Экспорт MP4</button>
 <button id="recordPreview">Записать предпросмотр в реальном времени</button>`);
  $("#codec").value = d.codec || "h264_mediacodec";
  $("#bitrate").value = d.bitrate || "";
  click("permission", () => native(JSON.stringify({ op: "notify" })));
  click("recordPreview", () => {
    modal.close();
    return realtime();
  });
  click("goMP4", async () => {
    d.codec = $("#codec").value;
    d.bitrate = Number($("#bitrate").value);
    if (!(await change())) return;
    const run = crypto.randomUUID(),
      media = [];
    running = true;
    current = "Подготовка слоёв…";
    let cancelled = false;
    cancelHandler = () => {
      cancelled = true;
      current = "Отмена экспорта…";
      if ($("#renderProgress")) $("#renderProgress").textContent = current;
    };
    status();
    try {
      const plan = await makePlan(
        d,
        (blob, id, type) =>
          type === "frames"
            ? media.push([id, blob])
            : media.push([
                id +
                  (type === "png"
                    ? ".png"
                    : type === "cube"
                      ? ".cube"
                      : ".bin"),
                blob,
              ]),
        (...args) => draw(...args, d, picture, lastFrame, hyperRenderer),
      );
      await serial(async () => {
        for (const [n, [name, blob]] of media.entries()) {
          if (cancelled) throw Error("Экспорт отменён");
          current =
            "Копирование исходников · " + (n + 1) + " / " + media.length;
          if ($("#renderProgress")) $("#renderProgress").textContent = current;
          if (typeof blob === "function") {
            let i = 0;
            for await (const frame of blob()) {
              if (cancelled) throw Error("Экспорт отменён");
              if ($("#renderProgress"))
                $("#renderProgress").textContent = "Анимация · кадр " + (i + 1);
              await transfer(
                name + "_" + String(i++).padStart(6, "0") + ".png",
                frame,
                { op: "asset", run },
              );
            }
          } else await transfer(name, blob, { op: "asset", run });
        }
        if (cancelled) throw Error("Экспорт отменён");
        cancelHandler = () => native(JSON.stringify({ op: "cancelRender" }));
        await transfer(
          d.title + ".mp4",
          new Blob([JSON.stringify(plan)], { type: "video/mp4" }),
          { op: "render", run },
        );
      });
      if (running) {
        current = "Подготовка видео…";
        if ($("#renderProgress")) $("#renderProgress").textContent = current;
      }
    } catch (e) {
      native(JSON.stringify({ op: "clean", run }));
      running = false;
      cancelHandler = () => native(JSON.stringify({ op: "cancelRender" }));
      if ($("#renderProgress")) modal.close();
      throw e;
    }
  });
}
