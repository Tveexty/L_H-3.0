import { $, dialog, modal, click } from "./common";
import { withDuration } from "./webm";
// A session-only copy for decoding on mobile. The source Blob stays untouched.
export function proxyControl(c, cache, reload, load, release) {
  const button = document.createElement("button");
  button.id = "makeProxy";
  button.textContent = cache.has(c.blob)
    ? "Вернуть оригинал"
    : "Прокси-просмотр · 480p";
  $("#grading").before(button);
  click("makeProxy", async () => {
    if (cache.delete(c.blob)) return reload();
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
    try {
      await ctx.resume();
      await load(video, c.blob);
      if (aborted) return;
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
      stream.addTrack(audio.stream.getAudioTracks()[0]);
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
      cache.set(
        c.blob,
        await withDuration(
          new Blob(chunks, { type: "video/webm" }),
          video.duration,
        ),
      );
      if (!aborted && button.isConnected) await reload();
    } finally {
      cancelAnimationFrame(frame);
      modal.removeEventListener("close", cancel);
      if (!aborted) modal.close();
      stream?.getTracks().forEach((t) => t.stop());
      release(video);
      await ctx.close();
    }
  });
}
