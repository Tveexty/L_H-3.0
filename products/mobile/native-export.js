import { $, dialog, modal, click, toast, native } from "./common";
import { serial, transfer } from "./transfer";
import { makePlan } from "./render-plan";
import { duration } from "./compositor";
import { captions } from "./motion";
let running = false;
let current = "";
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
async function draw(c, i, w, h, d, picture, lastFrame) {
  const list = [],
    len = duration(c);
  if (!(
    c.caption ||
    c.overlay ||
    c.drawing ||
    c.titles?.length ||
    (i && c.transition && c.transition !== "none")
  ))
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
    captions(
      g,
      {
        titles: [
          {
            from: 0,
            to: 1,
            text: c.caption,
            color: c.textColor || "white",
            size: c.textSize || 0.061,
            x: 0.5,
            y: c.textY ?? 0.83,
            box: true,
          },
        ],
      },
      0,
    );
    await push((c.inText ?? 0) * len, (c.outText ?? 1) * len);
  }
  const animated = (c.titles || []).filter(
    (t) => t.fx && t.fx !== "none" && t.to > c.start && t.from < c.end,
  );
  if (animated.length) {
    const fps = d.fps || 30,
      speed = c.speed || 1;
    const start = Math.max(
      0,
      Math.floor(
        ((Math.min(...c.titles.map((t) => t.from)) - c.start) * fps) / speed,
      ) / fps,
    );
    const end = Math.min(
      len,
      (Math.max(...c.titles.map((t) => t.to)) - c.start) / speed,
    );
    list.push({
      start,
      end,
      frames: async function* () {
        const layer = document.createElement("canvas");
        layer.width = w;
        layer.height = h;
        const ctx = layer.getContext("2d");
        try {
          for (let frame = 0; frame < Math.ceil((end - start) * fps); frame++) {
            ctx.clearRect(0, 0, w, h);
            captions(ctx, c, c.start + (start + frame / fps) * speed);
            yield await png(layer);
          }
        } finally {
          layer.width = layer.height = 1;
        }
      },
    });
  }
  for (const title of animated.length ? [] : c.titles || []) {
    if (title.to <= c.start || title.from >= c.end) continue;
    captions(g, { titles: [title] }, title.from);
    await push(
      (title.from - c.start) / (c.speed || 1),
      (title.to - c.start) / (c.speed || 1),
    );
  }
  if (c.drawing) {
    g.drawImage(await picture(c.drawing), 0, 0, w, h);
    await push((c.inkStart ?? 0) * len, (c.inkEnd ?? 1) * len);
  }
  if (i && c.transition && c.transition !== "none") {
    const prev = await lastFrame(d.clips[i - 1], canvas);
    list.push({
      start: 0,
      end: c.transitionLength || 0.4,
      blob: await png(prev),
      transition: c.transition,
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
  click("cancelRender", () => native(JSON.stringify({ op: "cancelRender" })));
}
export function exportDialog(d, change, picture, lastFrame, realtime) {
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
    status();
    let cancelled = false;
    click("cancelRender", () => {
      cancelled = true;
    });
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
        (...args) => draw(...args, d, picture, lastFrame),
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
        if ($("#cancelRender"))
          click("cancelRender", () =>
            native(JSON.stringify({ op: "cancelRender" })),
          );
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
      if ($("#renderProgress")) modal.close();
      throw e;
    }
  });
}
