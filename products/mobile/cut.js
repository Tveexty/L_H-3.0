import {
  $,
  library,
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
} from "./common";
function time(t) {
  return Math.floor(t / 60) + ":" + (t % 60).toFixed(1).padStart(4, "0");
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
  URL.revokeObjectURL(v.src);
  v.removeAttribute("src");
  v.load();
}
async function importClips(files) {
  const out = [];
  for (const file of files) {
    if (file.size > 160 * 1024 * 1024)
      throw Error("Лимит одного клипа — 160 МБ");
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    try {
      const blob = new Blob([await file.arrayBuffer()], {
        type: file.type || "video/mp4",
      });
      await load(v, blob);
      if (!Number.isFinite(v.duration) || v.duration < 0.2)
        throw Error("Нужен клип длительностью от 0,2 с");
      out.push({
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
let dispose = () => {};
library({
  title: "Cut Studio",
  accent: "#c4a7ff",
  types: [
    ["Новый монтаж", "clapperboard", () => ({ title: "Мой фильм", clips: [] })],
  ],
  open: (create) =>
    choose("video/*", true, async (files) =>
      create({
        title: files[0].name.replace(/\.[^.]+$/, ""),
        clips: await importClips(files),
      }),
    ),
  leave: () => dispose(),
  edit(d, change, back) {
    const work = $("#work");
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
    work.innerHTML =
      '<div class="cut"><video playsinline preload="auto"></video><canvas width="1280" height="720"></canvas><div class="row">' +
      button("play", "play", "Воспроизвести") +
      '<input type="range" aria-label="Позиция" id="seek" min="0" step="0.01" value="0"><small id="time"></small></div><div class="row">' +
      button("add", "plus", "Добавить видео", true) +
      '<small id="total"></small></div><div class="scrollx timeline"></div><div id="controls"></div></div>';
    const v = $("video"),
      canvas = $("canvas"),
      g = canvas.getContext("2d", { alpha: false }),
      seek = $("#seek");
    function paint() {
      const c = active;
      if (!c || v.readyState < 2) return;
      const w = canvas.width,
        h = canvas.height,
        k = Math.min(w / v.videoWidth, h / v.videoHeight),
        a = v.videoWidth * k,
        b = v.videoHeight * k;
      g.fillStyle = "black";
      g.fillRect(0, 0, w, h);
      g.save();
      if (c.filter === "mirror") {
        g.translate(w, 0);
        g.scale(-1, 1);
      }
      g.drawImage(v, (w - a) / 2, (h - b) / 2, a, b);
      g.restore();
      if (c.filter === "warm" || c.filter === "cool") {
        g.fillStyle = c.filter === "warm" ? "#ff8d2328" : "#0796fe29";
        g.fillRect(0, 0, w, h);
      }
      if (c.caption) {
        g.textAlign = "center";
        g.font = "bold " + Math.round(Math.min(w, h) * 0.061) + "px sans-serif";
        g.fillStyle = "#000a";
        g.fillRect(0, h * 0.78, w, h * 0.13);
        g.fillStyle = "white";
        g.fillText(c.caption, w / 2, h * 0.86, w * 0.94);
      }
      seek.value = v.currentTime;
      $("#time").textContent = time(v.currentTime);
    }
    async function seekTo(t) {
      if (Math.abs(v.currentTime - t) < 0.002 && !v.seeking) return;
      const done = ready(v, "seeked");
      v.currentTime = t;
      await done;
      paint();
    }
    async function select(i) {
      const c = d.clips[i];
      index = i;
      if (c !== active) {
        release(v);
        active = null;
        await load(v, c.blob);
        active = c;
      }
      if (gain) gain.gain.value = c.muted ? 0 : 1;
      else v.muted = c.muted;
      seek.min = c.start;
      seek.max = c.end;
      await seekTo(c.start);
      paint();
    }
    const total = () => d.clips.reduce((sum, c) => sum + c.end - c.start, 0);
    function refresh() {
      $("#total").textContent = "Итого " + time(total());
      if (!active) return;
      $("#limits").textContent = time(active.start) + " — " + time(active.end);
      seek.min = active.start;
      seek.max = active.end;
    }
    function lock() {
      for (const el of document.querySelectorAll("button,select,input"))
        el.disabled = loading || !!mode;
      $("#play").disabled = loading || !d.clips.length;
      $("#export").disabled = loading || !!mode || !d.clips.length;
      $("#play").innerHTML = icon(mode ? "pause" : "play");
      $("#play").setAttribute(
        "aria-label",
        mode ? "Остановить" : "Воспроизвести",
      );
      icons();
    }
    async function render() {
      if (!alive) return;
      const c = d.clips[index];
      $(".timeline").innerHTML = d.clips
        .map(
          (x, n) =>
            '<button class="' +
            (n === index ? "active" : "") +
            '" id="clip' +
            n +
            '">' +
            (n + 1) +
            " · " +
            esc(x.name) +
            "<small>" +
            time(x.end - x.start) +
            "</small></button>",
        )
        .join("");
      d.clips.forEach((x, n) =>
        click("clip" + n, () => {
          index = n;
          return render();
        }),
      );
      if (!c) {
        release(v);
        active = null;
        g.clearRect(0, 0, canvas.width, canvas.height);
        $("#controls").innerHTML =
          '<p class="empty">Добавьте видео, чтобы начать монтаж</p>';
        refresh();
        lock();
        return;
      }
      const first = d.clips[0],
        portrait = first.height > first.width;
      canvas.width = portrait ? 720 : 1280;
      canvas.height = portrait ? 1280 : 720;
      $("#controls").innerHTML =
        '<div class="row"><small class="grow" id="limits"></small>' +
        button("split", "scissors", "Разрезать") +
        button("up", "arrow-up", "Раньше") +
        button("down", "arrow-down", "Позже") +
        button("mute", c.muted ? "volume-x" : "volume-2", "Звук") +
        button("del", "trash-2", "Удалить клип") +
        '</div><label>Начало<input type="range" id="begin" step="0.01" min="0" max="' +
        c.duration +
        '" value="' +
        c.start +
        '"></label><label>Конец<input type="range" id="end" min="0" max="' +
        c.duration +
        '" step="0.01" value="' +
        c.end +
        '"></label><input aria-label="Титр" id="caption" maxlength="100" placeholder="Титр на клипе" value="' +
        esc(c.caption) +
        '"><div class="row"><select id="filter" aria-label="Эффект"><option value="none">Без эффекта</option><option value="warm">Теплее</option><option value="cool">Холоднее</option><option value="mirror">Отразить</option></select></div>';
      loading = true;
      lock();
      try {
        await select(index);
      } finally {
        loading = false;
        lock();
      }
      refresh();
      for (const [id, offset] of [
        ["up", -1],
        ["down", 1],
      ])
        click(id, () => {
          const n = index + offset;
          if (!d.clips[n]) return;
          d.clips.splice(index, 1);
          d.clips.splice(n, 0, c);
          index = n;
          change();
          return render();
        });
      click("split", () => {
        const pos = v.currentTime;
        if (pos < c.start + 0.15 || pos > c.end - 0.15)
          return toast("Выберите позицию внутри клипа");
        d.clips.splice(++index, 0, { ...c, start: pos });
        c.end = pos;
        change();
        return render();
      });
      click("del", () => {
        d.clips.splice(index, 1);
        index = Math.max(0, index - 1);
        change();
        return render();
      });
      click("mute", () => {
        c.muted = !c.muted;
        change();
        return render();
      });
      $("#filter").value = c.filter;
      $("#filter").onchange = (e) => {
        c.filter = e.target.value;
        paint();
        change();
      };
      $("#caption").oninput = (e) => {
        c.caption = e.target.value;
        paint();
        change();
      };
      for (const [id, k] of [
        ["begin", "start"],
        ["end", "end"],
      ]) {
        $("#" + id).oninput = (e) => {
          c[k] =
            k === "start"
              ? Math.min(+e.target.value, c.end - 0.15)
              : Math.max(+e.target.value, c.start + 0.15);
          e.target.value = c[k];
          v.currentTime = k === "start" ? c.start : c.end - 0.04;
          refresh();
        };
        $("#" + id).onchange = () => {
          change();
          $("#clip" + index + " small").textContent = time(c.end - c.start);
        };
      }
    }
    v.onseeked = paint;
    seek.oninput = () => (v.currentTime = +seek.value);
    click("add", () =>
      choose("video/*", true, async (files) => {
        const items = await importClips(files);
        if (!alive) return;
        index = d.clips.length;
        d.clips.push(...items);
        await change();
        await render();
      }),
    );
    function stop() {
      token++;
      v.pause();
    }
    async function run(record) {
      if (mode) {
        stop();
        return;
      }
      if (loading || !d.clips.length) return;
      const id = ++token;
      mode = record ? "export" : "preview";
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
        }
        await ctx.resume();
        v.muted = false;
        if (record) {
          if (!window.MediaRecorder || !canvas.captureStream)
            throw Error(
              "Этот WebView не поддерживает запись. Обновите Android System WebView.",
            );
          const mimeType = [
            "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
            "video/webm;codecs=vp8,opus",
            "video/webm",
          ].find((t) => MediaRecorder.isTypeSupported(t));
          if (!mimeType) throw Error("Нет поддерживаемого видеокодека");
          stream = canvas.captureStream(30);
          stream.addTrack(mix.stream.getAudioTracks()[0].clone());
          recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: 4500000,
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
          await select(n);
          if (token !== id) break;
          if (recorder) {
            if (recorder.state === "inactive") recorder.start(500);
            else recorder.resume();
          }
          await v.play();
          await new Promise((ok, no) => {
            const tick = () => {
              if (v.error) {
                no(Error(mediaError));
                return;
              }
              paint();
              $("#total").textContent =
                (record ? "Экспорт " : "Просмотр ") +
                (n + 1) +
                " / " +
                d.clips.length;
              if (token !== id || v.ended || v.currentTime >= active.end) {
                v.pause();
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
            await save(d.title + (mp4 ? ".mp4" : ".webm"), output);
          }
        }
      } finally {
        if (recorder && recorder.state !== "inactive") recorder.stop();
        stream?.getTracks().forEach((t) => t.stop());
        native("sleep");
        mode = "";
        if (alive) {
          lock();
          await render();
        }
      }
    }
    click("play", () => run(false));
    click("export", () => run(true));
    back(() => {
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
    document.addEventListener("visibilitychange", pause);
    dispose = () => {
      alive = false;
      stop();
      cancelAnimationFrame(frame);
      release(v);
      ctx?.close();
      document.removeEventListener("visibilitychange", pause);
    };
    render().catch(problem);
  },
});
