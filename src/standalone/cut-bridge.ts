// Windows desktop bridge connecting the shared Luma Cut Studio + HyperMotion
// core (products/mobile/cut.js) to /api/kernel/cut/render/* and /api/kernel/ai2/studio/*.
import { makePlan } from "../../products/mobile/render-plan.js";
import { duration } from "../../products/mobile/compositor.js";
import { captions } from "../../products/mobile/motion.js";
import { drawTransitionOverlay } from "../../products/mobile/transitions.js";

export function ensureCutHostElements() {
  if (!document.getElementById("modal")) {
    const dlg = document.createElement("dialog");
    dlg.id = "modal";
    document.body.append(dlg);
  }
  if (!document.getElementById("status")) {
    const bar = document.createElement("div");
    bar.id = "status";
    bar.setAttribute("role", "status");
    bar.hidden = true;
    document.body.append(bar);
  }
}

const canvasToPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("Недостаточно памяти для PNG-кадра"))),
      "image/png",
    ),
  );

export function createWindowsCutPlatform(
  onNotify?: (title: string, msg: string, kind?: "info" | "success" | "warn") => void,
) {
  return {
    name: "windows",
    windowsBackend: true,
    segmentUrl: "/segment/",
    async exportMP4(
      d: any,
      picture: (x: any) => Promise<any>,
      lastFrame: (c: any, cv: HTMLCanvasElement) => Promise<HTMLCanvasElement>,
      hyperRenderer: any,
      realtimeFallback: () => Promise<void>,
    ) {
      if (!d.clips?.length) {
        onNotify?.("Luma Cut Studio", "Сначала добавьте видеоклип", "warn");
        return;
      }
      const openRes = await fetch("/api/kernel/cut/render/open", { method: "POST" });
      const opened = await openRes.json().catch(() => null);
      if (!openRes.ok || !opened?.ok) {
        onNotify?.(
          "Luma Cut Studio",
          opened?.error || "FFmpeg недоступен — запуск записи предпросмотра",
          "warn",
        );
        return realtimeFallback();
      }
      const run: string = opened.run;
      const assets: [string, Blob | (() => AsyncGenerator<Blob>)][] = [];

      const draw = async (c: any, i: number, w: number, h: number) => {
        const list: any[] = [];
        if (i === -1 && c === null) {
          const fps = d.fps || 30;
          const totalDur = (d.clips || []).reduce((acc: number, cl: any) => acc + duration(cl), 0);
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
                const ctx = layer.getContext("2d")!;
                try {
                  for (let frame = 0; frame < count; frame++) {
                    ctx.clearRect(0, 0, w, h);
                    hyperRenderer(hs.composition, srcOff + frame / fps, ctx, {
                      beatMarkers: d.beatMarkers || [],
                      width: w,
                      height: h,
                    });
                    yield await canvasToPng(layer);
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
        const fps = d.fps || 30;
        if (c.caption) {
          const start = (c.inText ?? 0) * len;
          const end = (c.outText ?? 1) * len;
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
          const count = Math.max(1, Math.ceil((end - start) * fps));
          list.push({
            start,
            end,
            frames: async function* () {
              const layer = document.createElement("canvas");
              layer.width = w;
              layer.height = h;
              const ctx = layer.getContext("2d")!;
              try {
                for (let frame = 0; frame < count; frame++) {
                  ctx.clearRect(0, 0, w, h);
                  captions(ctx, { titles: [presetObj] }, start + frame / fps);
                  yield await canvasToPng(layer);
                }
              } finally {
                layer.width = layer.height = 1;
              }
            },
          });
        }
        const visible = (c.titles || []).filter(
          (t: any) => t.to > c.start && t.from < c.end,
        );
        if (visible.length) {
          const speed = c.speed || 1;
          const minFrom = Math.max(c.start, Math.min(...visible.map((t: any) => t.from)));
          const maxTo = Math.min(c.end, Math.max(...visible.map((t: any) => t.to)));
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
                const ctx = layer.getContext("2d")!;
                for (let frame = 0; frame < Math.ceil((end - start) * fps); frame++) {
                  ctx.clearRect(0, 0, w, h);
                  captions(ctx, { titles: visible }, c.start + (start + frame / fps) * speed);
                  yield await canvasToPng(layer);
                }
              },
            });
          }
        }
        if (c.overlay) {
          const cv = document.createElement("canvas");
          cv.width = w;
          cv.height = h;
          const img = await picture(c.overlay);
          const k = Math.min(w / img.width, h / img.height) * (c.overlaySize || 0.3);
          cv.getContext("2d")!.drawImage(
            img,
            (w - img.width * k) * (c.overlayX ?? 0.95),
            (h - img.height * k) * (c.overlayY ?? 0.05),
            img.width * k,
            img.height * k,
          );
          list.push({ start: 0, end: len, blob: await canvasToPng(cv) });
        }
        if (c.drawing) {
          const cv = document.createElement("canvas");
          cv.width = w;
          cv.height = h;
          const img = await picture(c.drawing);
          cv.getContext("2d")!.drawImage(img, 0, 0, w, h);
          list.push({
            start: (c.inkStart ?? 0) * len,
            end: (c.inkEnd ?? 1) * len,
            blob: await canvasToPng(cv),
          });
        }
        if (i && c.transition && c.transition !== "none") {
          const cv = document.createElement("canvas");
          cv.width = w;
          cv.height = h;
          const prevCanvas = await lastFrame(d.clips[i - 1], cv);
          const snapshot = document.createElement("canvas");
          snapshot.width = w;
          snapshot.height = h;
          snapshot.getContext("2d")!.drawImage(prevCanvas, 0, 0, w, h);
          const trEnd = Math.min(len, Math.max(0.1, c.transitionLength || 0.45));
          const count = Math.max(1, Math.ceil(trEnd * fps));
          list.push({
            start: 0,
            end: trEnd,
            frames: async function* () {
              const layer = document.createElement("canvas");
              layer.width = w;
              layer.height = h;
              const ctx = layer.getContext("2d")!;
              try {
                for (let frame = 0; frame < count; frame++) {
                  ctx.clearRect(0, 0, w, h);
                  const p = count <= 1 ? 1 : frame / Math.max(1, count - 1);
                  drawTransitionOverlay(ctx, c.transition, snapshot, p, w, h);
                  yield await canvasToPng(layer);
                }
              } finally {
                layer.width = layer.height = 1;
                snapshot.width = snapshot.height = 1;
              }
            },
          });
        }
        return list;
      };

      onNotify?.("Luma Cut Studio", "Подготовка файлов и HyperMotion-слоёв…", "info");
      const plan = await makePlan(
        d,
        (blob: any, id: number, type: string) => {
          if (type === "frames") assets.push([String(id), blob]);
          else
            assets.push([
              `${id}.${type === "png" ? "png" : type === "cube" ? "cube" : "bin"}`,
              blob,
            ]);
        },
        draw,
      );

      for (const [name, item] of assets) {
        if (typeof item === "function") {
          let frameIdx = 0;
          for await (const frameBlob of item()) {
            const fname = `${name}_${String(frameIdx++).padStart(6, "0")}.png`;
            const up = await fetch(
              `/api/kernel/cut/render/asset?run=${encodeURIComponent(run)}&name=${encodeURIComponent(fname)}`,
              { method: "POST", body: frameBlob },
            );
            if (!up.ok) throw Error("Ошибка загрузки кадра " + fname);
          }
        } else {
          const up = await fetch(
            `/api/kernel/cut/render/asset?run=${encodeURIComponent(run)}&name=${encodeURIComponent(name)}`,
            { method: "POST", body: item },
          );
          if (!up.ok) throw Error("Ошибка загрузки файла " + name);
        }
      }

      const startRes = await fetch("/api/kernel/cut/render/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ run, plan }),
      });
      const started = await startRes.json();
      if (!startRes.ok || !started.ok) {
        throw Error(started.error || "Не удалось запустить рендер");
      }

      onNotify?.("Luma Cut Studio", `Экспорт MP4 (${started.codec})…`, "info");
      while (true) {
        await new Promise((r) => setTimeout(r, 400));
        const stRes = await fetch(
          `/api/kernel/cut/render/status?run=${encodeURIComponent(run)}`,
        );
        const st = await stRes.json();
        if (st.state === "done") break;
        if (st.state === "error" || st.state === "cancelled") {
          throw Error(st.error || st.message || "Экспорт прерван");
        }
      }
      const dlRes = await fetch(
        `/api/kernel/cut/render/download?run=${encodeURIComponent(run)}`,
      );
      if (!dlRes.ok) throw Error("Не удалось скачать готовый MP4");
      const mp4 = await dlRes.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(mp4);
      a.download = (d.title || "luma-cut") + ".mp4";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      await fetch(`/api/kernel/cut/render/cancel?run=${encodeURIComponent(run)}`, {
        method: "POST",
      }).catch(() => {});
      onNotify?.("Luma Cut Studio", "MP4 успешно сохранён", "success");
    },
  };
}
