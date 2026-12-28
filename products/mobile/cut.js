import { exactValue } from "./numeric-range";
import { copyClip, moveUnit, siblings, nest, dissolve } from "./sequence";
import css14 from "./cut14.css" with { type: "text" };
const cutStyle = document.createElement("style");
cutStyle.textContent = css14;
document.head.append(cutStyle);
import { proxyControl } from "./proxy";
import { layerTools } from "./video-layers";
import { scriptTools } from "./motion-tools";
import { gradeUI } from "./grade-controls";
import { renderer } from "./transfer";
import { exportDialog } from "./native-export";
import { audioLayers } from "./audio-layers";
import { pack, unpack, subtitles, exportSubs } from "./cut-project";
import { dialog, modal } from "./common";
import { withDuration } from "./webm";
import { tools, wireTools } from "./clip-tools";
import { envelope } from "./motion";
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
// Anchor the second video to the source timeline across splits and trims.
function insetTime(c, at) {
  return at - c.inset.origin;
}
async function positionInset(inset, c, at) {
  const t = Math.max(0, Math.min(insetTime(c, at), inset.duration - 0.01));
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
let dispose = () => {};
library({
  title: "Cut Studio",
  accent: "#c4a7ff",
  types: [
    ["Новый монтаж", "clapperboard", () => ({ title: "Мой фильм", clips: [] })],
  ],
  output: pack,
  parse: async (files) => {
    if (/\.lumacut$/i.test(files[0].name)) return unpack(files[0]);
    const title = files[0].name.replace(/\.[^.]+$/, "");
    if (files[0].type.startsWith("audio/"))
      return {
        title,
        music: { name: files[0].name, blob: files[0] },
        clips: [],
      };
    return { title, clips: await importClips(files) };
  },
  open: (create) =>
    choose("*/*", true, async (files) =>
      create(
        /\.lumacut$/i.test(files[0].name)
          ? await unpack(files[0])
          : {
              title: files[0].name.replace(/\.[^.]+$/, ""),
              clips: await importClips(files),
            },
      ),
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
    const inset = createInset();
    const proxies = new WeakMap();
    let playingBlob;
    let extras = [];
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
        index = i;
        change();
        return render();
      },
      15,
    );
    const multi = audioLayers(d, history, change, render);
    work.innerHTML =
      '<div class="cut"><section class="player"><nav>' +
      button("undo", "undo-2", "Отменить") +
      button("redo", "redo-2", "Повторить") +
      '<select id="fps" aria-label="Кадров в секунду"><option value="24">24 FPS</option><option value="25">25 FPS</option><option value="30">30 FPS</option><option value="50">50 FPS</option><option value="60">60 FPS</option></select>' +
      '<select id="ratio" aria-label="Пропорции"><option value="auto">Авто</option><option>16:9</option><option>9:16</option><option>1:1</option><option>4:5</option><option>21:9</option></select><select id="quality" aria-label="Качество экспорта"><option value="480">480p</option><option value="720">720p</option><option value="1080">1080p</option><option value="1440">1440p</option><option value="2160">4K</option></select></nav><video playsinline preload="auto"></video><canvas width="1280" height="720"></canvas><div class="row">' +
      button("play", "play", "Воспроизвести") +
      '<input type="range" aria-label="Позиция" id="seek" min="0" step="0.01" value="0"><small id="time"></small></div></section><section class="tracks"><div class="row">' +
      button("add", "plus", "Добавить видео", true) +
      button("sound", "music", "Звук", true) +
      '<small id="total"></small></div><div class="scrollx timeline"></div><div id="audioTrack"></div></section><div id="controls"></div></div>';
    const v = $("video"),
      canvas = $("canvas"),
      g = canvas.getContext("2d", { alpha: false }),
      seek = $("#seek");
    $(".player").append(
      Object.assign(document.createElement("div"), { id: "viewOptions" }),
    );
    $("#viewOptions").innerHTML =
      '<label>Просмотр <select id="previewQuality"><option value="0">Авто</option><option value="360">360p</option><option value="480">480p</option><option value="720">720p</option><option value="1080">1080p</option></select></label><label>Сетка <input id="viewGrid" type="number" min="0" max="16" value="0"></label>';
    let bypass = false,
      grid = 0,
      previewSize = 0,
      autoSize = 720,
      queued = 0;
    $("#previewQuality").onchange = (e) => {
      previewSize = +e.target.value;
      resize();
    };
    $("#viewGrid").oninput = (e) => {
      grid = Math.min(16, Math.max(0, Math.round(+e.target.value)));
      invalidate();
    };
    $("#viewGrid").onchange = (e) => (e.target.value = grid);
    function invalidate() {
      if (!queued && !mode)
        queued = requestAnimationFrame(() => {
          queued = 0;
          if (alive && !mode) paint();
        });
    }
    function paint() {
      const c = active;
      if (!c || v.readyState < 2) return;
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
      if (!mode) syncTools?.();
      seek.value = position();
      $("#time").textContent = time(position()) + " / " + time(total());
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
    function position() {
      return (
        d.clips.slice(0, index).reduce((a, x) => a + duration(x), 0) +
        (v.currentTime - active.start) / (active.speed || 1)
      );
    }
    function resize() {
      const cap = proxies.has(active?.blob) ? 480 : 1080;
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
      paint();
    }
    for (const key of ["quality", "ratio", "fps"]) {
      $("#" + key).onchange = (e) => {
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
      $("#audioTrack").innerHTML = d.music
        ? '<div class="row music"><span class="grow">' +
          esc(d.music.name) +
          "</span>" +
          button("noMusic", "trash-2", "Убрать звук") +
          "</div>" +
          '<div class="options"><label>Громкость дорожки<input type="range" id="musicVolume" min="0" max="1" step=".01"></label><label>Смещение, с<input type="number" id="musicOffset" min="0" step=".1"></label></div>'
        : "";
      multi.draw($("#audioTrack"));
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
        const el = $("#" + key);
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
      if (Math.abs(v.currentTime - t) < 0.002 && !v.seeking) return;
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
      const media = mode === "export" ? c.blob : proxies.get(c.blob) || c.blob;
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
      if (c.inset) {
        await positionInset(inset, c, v.currentTime);
        inset.onseeked = () => {
          if (alive && !mode) paint();
        };
      }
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
      for (const el of document.querySelectorAll("button,select,input")) {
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
      const expanded = Array.from(
        document.querySelectorAll("#grading details"),
        (d) => d.open,
      );
      syncTools = null;
      $("#fps").value = d.fps || 30;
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
            esc([...(x.groups || []).map((g) => g.name), x.name].join(" › ")) +
            "<small>" +
            time(duration(x)) +
            "</small></button>",
        )
        .join("");
      d.clips.forEach((x, n) => {
        if (x.poster) {
          const b = $("#clip" + n);
          b.style.backgroundImage =
            'linear-gradient(110deg, #121020ea, #1c11336b), url("' +
            x.poster +
            '")';
          b.style.backgroundSize = "cover";
          b.style.backgroundPosition = "center";
        }
        click("clip" + n, () => {
          index = n;
          return render();
        });
      });
      if (!c) {
        $("#time").textContent = "";
        seek.value = 0;
        seek.disabled = true;
        clearInset();
        clearExtras();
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
        tools() +
        '<button id="nested">Вложенные клипы</button>' +
        '<button id="replaceSource">Заменить исходник</button>' +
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
          $("#filter").value = c.filter;
          change();
        },
        paint: invalidate,
        compare: (val) => {
          bypass = val;
          invalidate();
        },
      };
      const highlight = gradeUI($("#grading"), c, d.clips, cfg);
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
      gradeUI($("#grading"), d.adjustment, [], cfg);
      $("#transition").value = c.transition || "none";
      $("#transition").closest("details").hidden = index === 0;
      $("#transition").onchange = async (e) => {
        history.checkpoint();
        c.transition = e.target.value;
        change();
        await render(c.start);
      };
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
        $("#layerName").textContent = c.inset.name;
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
        transitionLength: 0.4,
        audioIn: 0,
        audioOut: 0,
        inkStart: 0,
        inkEnd: 1,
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
      $("#up").disabled = root.at === 0;
      $("#down").disabled = root.at === root.units.length - 1;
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
      $("#filter").value = c.filter;
      $("#filter").onchange = (e) => {
        history.checkpoint();
        c.filter = e.target.value;
        highlight();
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
        $("#" + id).onchange = () => {
          change();
          $("#clip" + index + " small").textContent = time(duration(c));
        };
      }
      for (const range of document.querySelectorAll(
        ".cut label input[type=range]",
      )) {
        if (!range.closest("#grading")) exactValue(range);
      }
      document
        .querySelectorAll("#grading details")
        .forEach((d, i) => (d.open = !!expanded[i]));
      lock();
    }
    v.onseeked = () => {
      if (!alive || !active) return;
      if (!loading && !mode) syncExtras(false);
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
      // Never upscale a low-resolution source just for playback. The encoder
      // always uses the project dimensions and ignores this preview budget.
      const source = Math.min(v.videoHeight, v.videoWidth);
      const screen =
        Math.min(canvas.clientHeight, canvas.clientWidth) *
        window.devicePixelRatio;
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
              (d.quality === 1080 ? 8500000 : 4500000) *
              (d.fps === 60 ? 1.6 : 1),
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
            $("#total").textContent =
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
            // MediaRecorder often omits WebM duration, breaking subsequent import.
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
    click("export", () =>
      renderer
        ? exportDialog(d, change, picture, lastFrame, () => run(true))
        : run(true),
    );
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
      cancelAnimationFrame(queued);
      release(v);
      clearInset();
      clearExtras();
      release(track);
      multi.close();
      ctx?.close();
      document.removeEventListener("visibilitychange", pause);
    };
    render().catch(problem);
  },
});
