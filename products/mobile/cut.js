import { duration, dimensions, compose, controls } from "./compositor";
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
  historyFor,
  photo,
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
    const track = new Audio();
    track.preload = "auto";
    let overlay = null,
      trackGain,
      trackBlob;
    const history = historyFor(
      () => ({ ...d, clips: d.clips.map((c) => ({ ...c })), index }),
      (snap) => {
        const { index: i, ...project } = snap;
        const title = d.title;
        Object.assign(
          d,
          {
            music: null,
            ratio: "auto",
            quality: 720,
            musicVolume: 0.4,
            musicOffset: 0,
          },
          project,
          { title },
        );
        index = i;
        change();
        return render();
      },
      15,
    );
    work.innerHTML =
      '<div class="cut"><section class="player"><nav>' +
      button("undo", "undo-2", "Отменить") +
      button("redo", "redo-2", "Повторить") +
      '<select id="ratio" aria-label="Пропорции"><option value="auto">Авто</option><option>16:9</option><option>9:16</option><option>1:1</option></select><select id="quality" aria-label="Качество"><option value="720">720p</option><option value="1080">1080p</option></select></nav><video playsinline preload="auto"></video><canvas width="1280" height="720"></canvas><div class="row">' +
      button("play", "play", "Воспроизвести") +
      '<input type="range" aria-label="Позиция" id="seek" min="0" step="0.01" value="0"><small id="time"></small></div></section><section class="tracks"><div class="row">' +
      button("add", "plus", "Добавить видео", true) +
      button("sound", "music", "Звук", true) +
      '<small id="total"></small></div><div class="scrollx timeline"></div><div id="audioTrack"></div></section><div id="controls"></div></div>';
    const v = $("video"),
      canvas = $("canvas"),
      g = canvas.getContext("2d", { alpha: false }),
      seek = $("#seek");
    function paint() {
      const c = active;
      if (!c || v.readyState < 2) return;
      compose(g, v, c, overlay);
      seek.value = position();
      $("#time").textContent = time(position()) + " / " + time(total());
      if (gain) gain.gain.value = c.muted ? 0 : (c.volume ?? 1);
    }
    function position() {
      return (
        d.clips.slice(0, index).reduce((a, x) => a + duration(x), 0) +
        (v.currentTime - active.start) / (active.speed || 1)
      );
    }
    function resize() {
      [canvas.width, canvas.height] = dimensions(d);
      canvas.style.aspectRatio = canvas.width + "/" + canvas.height;
      paint();
    }
    for (const key of ["quality", "ratio"]) {
      $("#" + key).onchange = (e) => {
        history.checkpoint();
        d[key] = key === "quality" ? +e.target.value : e.target.value;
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
      $("#audioTrack").innerHTML = d.music
        ? '<div class="row music"><span class="grow">' +
          esc(d.music.name) +
          "</span>" +
          button("noMusic", "trash-2", "Убрать звук") +
          "</div>" +
          '<div class="options"><label>Громкость дорожки<input type="range" id="musicVolume" min="0" max="1" step=".01"></label><label>Смещение, с<input type="number" id="musicOffset" min="0" step=".1"></label></div>'
        : "";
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
        const el = $("#" + key);
        el.value = d[key] ?? val;
        el.onchange = () => {
          history.checkpoint();
          d[key] = Math.max(0, +el.value);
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
      if (Math.abs(v.currentTime - t) < 0.002 && !v.seeking) return;
      const done = ready(v, "seeked");
      v.currentTime = t;
      await done;
      paint();
    }
    async function select(i, at) {
      const c = d.clips[i];
      index = i;
      if (c !== active) {
        release(v);
        active = null;
        await load(v, c.blob);
        overlay = null;
        if (c.overlay) {
          overlay = new Image();
          overlay.src = c.overlay.src;
          await overlay.decode();
        }
        active = c;
      }
      v.playbackRate = c.speed || 1;
      if (gain) gain.gain.value = c.muted ? 0 : (c.volume ?? 1);
      else v.muted = c.muted;
      seek.min = 0;
      seek.max = total();
      await seekTo(at ?? c.start);
      document
        .querySelectorAll(".timeline button")
        .forEach((b, i) => b.classList.toggle("active", index === i));
      $("#clip" + index).scrollIntoView({
        inline: "nearest",
        block: "nearest",
      });
      paint();
    }
    const total = () => d.clips.reduce((sum, c) => sum + duration(c), 0);
    function refresh() {
      $("#total").textContent = "Итого " + time(total());
      if (!active) return;
      $("#limits").textContent = time(active.start) + " — " + time(active.end);
      seek.min = 0;
      seek.max = total();
      $("#clip" + index + " small").textContent = time(duration(active));
      $("#clip" + index).style.width =
        Math.min(260, 100 + duration(active) * 10) + "px";
    }
    function lock() {
      for (const el of document.querySelectorAll("button,select,input"))
        el.disabled = loading || !!mode;
      seek.disabled = loading || !!mode || !d.clips.length;
      $("#play").disabled = loading || !d.clips.length;
      $("#export").disabled = loading || !!mode || !d.clips.length;
      $("#play").innerHTML = icon(mode ? "pause" : "play");
      $("#play").setAttribute(
        "aria-label",
        mode ? "Остановить" : "Воспроизвести",
      );
      icons();
    }
    async function render(at) {
      if (!alive) return;
      $("#ratio").value = d.ratio || "auto";
      $("#quality").value = d.quality || 720;
      audioTrack();
      const c = d.clips[index];
      $(".timeline").innerHTML = d.clips
        .map(
          (x, n) =>
            '<button style="width:' +
            Math.min(260, 100 + duration(x) * 10) +
            'px" class="' +
            (n === index ? "active" : "") +
            '" id="clip' +
            n +
            '">' +
            (n + 1) +
            " · " +
            esc(x.name) +
            "<small>" +
            time(duration(x)) +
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
        $("#time").textContent = "";
        seek.value = 0;
        seek.disabled = true;
        release(v);
        active = null;
        g.clearRect(0, 0, canvas.width, canvas.height);
        $("#controls").innerHTML =
          '<p class="empty">Добавьте видео, чтобы начать монтаж</p>';
        refresh();
        lock();
        return;
      }
      resize();
      $("#controls").innerHTML =
        '<div class="row"><small class="grow" id="limits"></small>' +
        button("split", "scissors", "Разрезать") +
        button("up", "arrow-up", "Раньше") +
        button("down", "arrow-down", "Позже") +
        button("mute", c.muted ? "volume-x" : "volume-2", "Звук") +
        button("copy", "copy", "Дублировать") +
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
        '"><label>Громкость клипа<input type="range" id="volume" min="0" max="2" step=".01"></label>' +
        controls(c);
      loading = true;
      lock();
      try {
        await select(index, at);
      } finally {
        loading = false;
        lock();
      }
      refresh();
      click("copy", () => {
        history.checkpoint();
        d.clips.splice(++index, 0, { ...c });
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
        $("#fill").textContent = c.fill ? "Вписать" : "Заполнить";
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
      const defaults = {
        volume: 1,
        zoom: 1,
        speed: 1,
        fade: false,
        push: false,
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
        const el = $("#" + key);
        if (!el) continue;
        const bool = typeof initial === "boolean";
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
          if (key === "inText")
            el.value = c[key] = Math.min(c[key], (c.outText ?? 1) - 0.01);
          if (key === "outText")
            el.value = c[key] = Math.max(c[key], (c.inText ?? 0) + 0.01);
          refresh();
          paint();
        };
        el.onchange = () => {
          changed = false;
          change();
        };
      }
      for (const [id, offset] of [
        ["up", -1],
        ["down", 1],
      ])
        click(id, () => {
          const n = index + offset;
          if (!d.clips[n]) return;
          history.checkpoint();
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
        history.checkpoint();
        d.clips.splice(++index, 0, { ...c, start: pos });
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
      $("#filter").value = c.filter;
      $("#filter").onchange = (e) => {
        history.checkpoint();
        c.filter = e.target.value;
        paint();
        change();
      };
      $("#caption").onfocus = () => history.checkpoint();
      $("#caption").oninput = (e) => {
        c.caption = e.target.value;
        paint();
        change();
      };
      for (const [id, k] of [
        ["begin", "start"],
        ["end", "end"],
      ]) {
        $("#" + id).onpointerdown = () => history.checkpoint();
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
          $("#clip" + index + " small").textContent = time(duration(c));
        };
      }
    }
    v.onseeked = paint;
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
        v.muted = false;
        if (record) {
          if (!window.MediaRecorder || !canvas.captureStream)
            throw Error(
              "Этот WebView не поддерживает запись. Обновите Android System WebView.",
            );
          const mimeType = [
            "video/mp4;codecs=avc1.42E028,mp4a.40.2",
            "video/webm;codecs=vp8,opus",
            "video/webm",
          ].find((t) => MediaRecorder.isTypeSupported(t));
          if (!mimeType) throw Error("Нет поддерживаемого видеокодека");
          stream = canvas.captureStream(30);
          stream.addTrack(mix.stream.getAudioTracks()[0].clone());
          recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: d.quality === 1080 ? 8500000 : 4500000,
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
          await select(n, from);
          await startMusic();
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
              if (
                d.music &&
                track.paused &&
                !track.ended &&
                position() >= (d.musicOffset || 0) &&
                token === id
              ) {
                track.play().catch(no);
              }
              $("#total").textContent =
                (record ? "Экспорт " : "Просмотр ") +
                (n + 1) +
                " / " +
                d.clips.length;
              if (token !== id || v.ended || v.currentTime >= active.end) {
                v.pause();
                track.pause();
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
        v.pause();
        track.pause();
        native("sleep");
        mode = "";
        if (alive) {
          lock();
          await render(!record && token !== id ? v.currentTime : undefined);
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
      release(track);
      ctx?.close();
      document.removeEventListener("visibilitychange", pause);
    };
    render().catch(problem);
  },
});
