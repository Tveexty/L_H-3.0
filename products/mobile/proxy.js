import { $, dialog, modal, click, native, toast } from "./common";
import { withDuration } from "./webm";

// Stable proxy cache keyed by media fingerprint so Undo/Redo structuredClone
// keeps proxies attached, backed by an optional separate IndexedDB store.
const idMap = new WeakMap();
let nextSeq = 1;

export function mediaKey(blob, clip) {
  if (!blob) return "";
  if (idMap.has(blob)) return idMap.get(blob);
  const key = [
    clip?.name || "media",
    blob.size,
    blob.type || "",
    Math.round((clip?.duration || 0) * 1000),
  ].join("|");
  const full = key || "b" + nextSeq++;
  idMap.set(blob, full);
  return full;
}

const proxyDb =
  typeof indexedDB === "undefined"
    ? null
    : new Promise((ok) => {
        try {
          const req = indexedDB.open("luma-proxies", 1);
          req.onupgradeneeded = () => req.result.createObjectStore("items");
          req.onsuccess = () => ok(req.result);
          req.onerror = () => ok(null);
        } catch {
          ok(null);
        }
      });

export async function loadProxy(key) {
  const db = await proxyDb;
  if (!db || !key) return null;
  return new Promise((ok) => {
    try {
      const tx = db.transaction("items", "readonly");
      const req = tx.objectStore("items").get(key);
      req.onsuccess = () => ok(req.result instanceof Blob ? req.result : null);
      req.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
}

async function saveProxy(key, blob) {
  const db = await proxyDb;
  if (!db || !key) return;
  try {
    const tx = db.transaction("items", "readwrite");
    tx.objectStore("items").put(blob, key);
  } catch {
    // Non-fatal: session Map still retains the proxy.
  }
}

async function removeProxy(key) {
  const db = await proxyDb;
  if (!db || !key) return;
  try {
    const tx = db.transaction("items", "readwrite");
    tx.objectStore("items").delete(key);
  } catch {
    // Ignore cleanup errors.
  }
}

export function createProxyCache() {
  const mem = new Map();
  return {
    has(blob, clip) {
      return mem.has(mediaKey(blob, clip));
    },
    get(blob, clip) {
      return mem.get(mediaKey(blob, clip));
    },
    set(blob, proxyBlob, clip) {
      const k = mediaKey(blob, clip);
      mem.set(k, proxyBlob);
      saveProxy(k, proxyBlob);
    },
    delete(blob, clip) {
      const k = mediaKey(blob, clip);
      removeProxy(k);
      return mem.delete(k);
    },
    async hydrate(blob, clip) {
      const k = mediaKey(blob, clip);
      if (mem.has(k)) return mem.get(k);
      const saved = await loadProxy(k);
      if (saved) mem.set(k, saved);
      return saved;
    },
  };
}

export function proxyControl(c, cache, reload, load, release, anchor) {
  const key = mediaKey(c.blob, c);
  const existing = document.getElementById("makeProxy");
  if (existing) existing.remove();
  const button = document.createElement("button");
  button.id = "makeProxy";
  button.textContent = cache.has(c.blob, c)
    ? "Вернуть оригинал"
    : "Прокси-просмотр · 480p";
  (anchor || $("#grading")).before(button);
  click("makeProxy", async () => {
    if (cache.delete(c.blob, c)) return reload();
    if (c.width && c.height && Math.min(c.width, c.height) <= 480) {
      cache.set(c.blob, c.blob, c);
      toast("Исходник уже ≤480p — перекодирование не требуется");
      return reload();
    }
    if (
      !window.MediaRecorder?.isTypeSupported("video/webm;codecs=vp8,opus") ||
      !HTMLCanvasElement.prototype.captureStream
    )
      throw Error("Нет поддержки WebM в этом WebView");
    dialog(
      '<h3>Прокси · 480p</h3><p>Просмотр создаётся в реальном времени. Оставьте окно открытым.</p><progress id="proxyProgress" max="1"></progress>',
    );
    const video = document.createElement("video"),
      canvas = document.createElement("canvas"),
      ctx = new AudioContext();
    video.playsInline = true;
    let stream,
      recorder,
      frame,
      aborted = false;
    function cancel() {
      aborted = true;
      video.pause();
      if (recorder?.state === "recording") recorder.stop();
    }
    modal.addEventListener("close", cancel, { once: true });
    native("awake");
    try {
      await ctx.resume();
      await load(video, c.blob);
      if (aborted) return;
      if (Math.min(video.videoWidth, video.videoHeight) <= 480) {
        cache.set(c.blob, c.blob, c);
        toast("Исходник уже ≤480p — перекодирование не требуется");
        if (!aborted && button.isConnected) await reload();
        return;
      }
      const ratio = Math.min(
        1,
        480 / Math.min(video.videoWidth, video.videoHeight),
      );
      canvas.width = Math.round((video.videoWidth * ratio) / 2) * 2;
      canvas.height = Math.round((video.videoHeight * ratio) / 2) * 2;
      const g = canvas.getContext("2d"),
        audio = ctx.createMediaStreamDestination();
      ctx.createMediaElementSource(video).connect(audio);
      stream = canvas.captureStream(24);
      const tracks = audio.stream.getAudioTracks();
      if (tracks[0]) stream.addTrack(tracks[0]);
      recorder = new MediaRecorder(stream, {
        mimeType: "video/webm;codecs=vp8,opus",
        videoBitsPerSecond: 1300000,
      });
      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      function draw() {
        if (aborted || video.ended) return;
        g.drawImage(video, 0, 0, canvas.width, canvas.height);
        if ($("#proxyProgress"))
          $("#proxyProgress").value = video.currentTime / video.duration;
        frame = requestAnimationFrame(draw);
      }
      await new Promise((ok, no) => {
        recorder.onstop = ok;
        recorder.onerror = () => no(Error("Ошибка кодирования прокси"));
        video.onended = () => {
          if (recorder.state === "recording") recorder.stop();
        };
        video.onerror = () => no(Error("Ошибка чтения видео"));
        draw();
        recorder.start(500);
        video.play().catch(no);
      });
      if (aborted || !chunks.length) return;
      const proxyBlob = await withDuration(
        new Blob(chunks, { type: "video/webm" }),
        video.duration,
      );
      cache.set(c.blob, proxyBlob, c);
      if (!aborted && button.isConnected) await reload();
    } finally {
      native("sleep");
      cancelAnimationFrame(frame);
      modal.removeEventListener("close", cancel);
      if (!aborted) modal.close();
      stream?.getTracks().forEach((t) => t.stop());
      release(video);
      await ctx.close();
    }
  });
}
