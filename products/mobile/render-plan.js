// Only finite numeric settings and fixed filter names reach FFmpeg.
// Text is rasterised locally, never inserted into an expression or filename.
import { duration, dimensions } from "./compositor.js";
function num(x) {
  if (!Number.isFinite(x)) throw Error("Проверьте параметры монтажа");
  return Number(x.toFixed(6));
}
function bounded(value, min, max) {
  const x = num(value);
  if (x < min || x > max) throw Error("Недопустимое значение в проекте");
  return x;
}
function curve(c, prop) {
  const points = c.keys || [],
    speed = c.speed || 1;
  if (!points.length)
    return num(
      { x: c.panX, y: c.panY, zoom: c.zoom }[prop] ?? (prop === "zoom" ? 1 : 0),
    );
  let result = num(points.at(-1)[prop]);
  for (let i = points.length - 2; i >= 0; i--) {
    const a = points[i],
      b = points[i + 1],
      start = num((a.at - c.start) / speed),
      end = num((b.at - c.start) / speed);
    const t = "clip((t-(" + start + "))/" + num(end - start) + ",0,1)";
    const f = c.smooth ? "(" + t + "*" + t + "*(3-2*" + t + "))" : t;
    result =
      "if(lt(t," +
      end +
      ")," +
      num(a[prop]) +
      "+(" +
      num(b[prop] - a[prop]) +
      ")*" +
      f +
      "," +
      result +
      ")";
  }
  return result;
}
export async function makePlan(d, add, graphics) {
  const [w, h] = dimensions(d),
    fps = d.fps || 30;
  if (
    ![24, 25, 30, 50, 60].includes(fps) ||
    !d.clips.length ||
    Math.max(w, h) > 5400
  )
    throw Error("Проверьте настройки видео");
  const inputs = [],
    filters = [],
    streams = [];
  function input(blob, type) {
    if (!(blob instanceof Blob) || !blob.size)
      throw Error("Исходный файл недоступен");
    const id = inputs.length;
    inputs.push(type);
    add(blob, id, type);
    return id;
  }
  let seconds = 0;
  for (const [i, c] of d.clips.entries()) {
    const id = input(c.blob, "clip"),
      len = bounded(duration(c), 0.001, 86400),
      speed = bounded(c.speed || 1, 0.1, 100);
    const start = num(c.start),
      end = num(c.end);
    seconds += len;
    const trim = "start=" + start + ":end=" + end;
    const base = [
      "trim=" + trim,
      "setpts=(PTS-STARTPTS)/" + speed,
      "fps=" + fps,
      "setsar=1",
    ];
    if (c.rotation === 90) base.push("transpose=clock");
    if (c.rotation === 270) base.push("transpose=cclock");
    if (c.rotation === 180) base.push("hflip", "vflip");
    if (c.filter === "mirror") base.push("hflip");
    const sat =
      c.filter === "mono"
        ? 0
        : (c.filter === "contrast" ? 1.28 : 1) *
          (1 + (c.saturation || 0) / 100);
    if (sat !== 1) base.push("hue=s=" + num(sat));
    if (c.light || c.contrast || c.filter === "contrast") {
      const brightness = 1 + (c.light || 0) / 100,
        contrast =
          (1 + (c.contrast || 0) / 100) * (c.filter === "contrast" ? 1.24 : 1);
      const luma = (x) =>
        num(Math.max(0, Math.min(1, (x * brightness - 0.5) * contrast + 0.5)));
      base.push(
        "curves=all='0/" +
          luma(0) +
          " 0.5/" +
          luma(0.5) +
          " 1/" +
          luma(1) +
          "'",
      );
    }
    if (c.filter === "warm") base.push("colorchannelmixer=rr=1.1:bb=0.86");
    if (c.filter === "cool") base.push("colorchannelmixer=bb=1.1:rr=0.85");
    const zoom =
      "(" + curve(c, "zoom") + ")" + (c.push ? "*(1+0.18*t/" + len + ")" : "");
    const factor =
      (c.fill ? "max" : "min") + "(" + w + "/iw," + h + "/ih)*" + zoom;
    base.push(
      "scale=w='max(2,trunc(iw*" +
        factor +
        "/2)*2)':h='max(2,trunc(ih*" +
        factor +
        "/2)*2)':eval=frame",
      "setsar=1",
      "format=yuv420p",
    );
    filters.push("[" + id + ":v]" + base.join(",") + "[src" + i + "]");
    filters.push(
      "color=c=black:s=" +
        w +
        "x" +
        h +
        ":r=" +
        fps +
        ":d=" +
        len +
        "[bg" +
        i +
        "]",
    );
    let layer = 0;
    const over = (label, options) => {
      const prev = layer === 0 ? "bg" + i : "layer" + i + "_" + layer;
      layer++;
      filters.push(
        "[" +
          prev +
          "][" +
          label +
          "]overlay=" +
          options +
          "[layer" +
          i +
          "_" +
          layer +
          "]",
      );
    };
    over(
      "src" + i,
      "x='(W-w)/2+W*(" +
        curve(c, "x") +
        ")':y='(H-h)/2+H*(" +
        curve(c, "y") +
        ")'",
    );
    if (c.inset) {
      const inset = input(c.inset.blob, "inset"),
        offset = num(c.inset.origin - start),
        size = num(c.insetSize ?? 0.35);
      filters.push(
        "[" +
          inset +
          ":v]trim=start=" +
          Math.max(0, -offset) +
          ",setpts=(PTS-STARTPTS+" +
          Math.max(0, offset) +
          "/TB)/" +
          speed +
          ",scale=" +
          Math.round(w * size) +
          ":" +
          Math.round(h * size) +
          ":force_original_aspect_ratio=decrease,format=rgba,colorchannelmixer=aa=" +
          num(c.insetAlpha ?? 1) +
          "[pip" +
          i +
          "]",
      );
      over(
        "pip" + i,
        "x=(W-w)*" +
          num(c.insetX ?? 0.95) +
          ":y=(H-h)*" +
          num(c.insetY ?? 0.05) +
          ":eof_action=pass",
      );
    }
    if (graphics)
      for (const img of await graphics(c, i, w, h)) {
        const from = num(Math.max(0, img.start)),
          to = num(Math.min(len, img.end));
        if (to <= from) continue;
        const png = input(img.blob, "png");
        let label = png + ":v",
          x = 0;
        if (img.transition === "dissolve") {
          label = "transition" + i;
          filters.push(
            "[" +
              png +
              ":v]format=rgba,tpad=stop_mode=clone:stop_duration=" +
              to +
              ",fade=out:st=0:d=" +
              to +
              ":alpha=1[" +
              label +
              "]",
          );
        }
        if (img.transition === "slide") x = "-W*t/" + to;
        if (img.transition === "wipe") {
          label = "wipe" + i;
          filters.push(
            "[" +
              png +
              ":v]format=rgba,tpad=stop_mode=clone:stop_duration=" +
              to +
              ",geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gte(X,W*T/" +
              to +
              "),255,0)'[" +
              label +
              "]",
          );
        }
        over(
          label,
          "x='" + x + "':y=0:enable='gte(t," + from + ")*lt(t," + to + ")'",
        );
      }
    let fades = "";
    if (c.fade)
      fades =
        "fade=in:st=0:d=0.4,fade=out:st=" +
        num(Math.max(0, len - 0.4)) +
        ":d=0.4,";
    filters.push(
      "[layer" +
        i +
        "_" +
        layer +
        "]" +
        fades +
        "format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v" +
        i +
        "]",
    );
    const audio = [
      "atrim=" + trim,
      "asetpts=PTS-STARTPTS",
      "aformat=sample_rates=48000:channel_layouts=stereo",
    ];
    let tempo = speed;
    while (tempo < 0.5) {
      audio.push("atempo=0.5");
      tempo *= 2;
    }
    while (tempo > 2) {
      audio.push("atempo=2");
      tempo /= 2;
    }
    audio.push(
      "atempo=" + num(tempo),
      "volume=" + (c.muted ? 0 : num(c.volume ?? 1)),
      "apad",
      "atrim=duration=" + len,
    );
    if (c.audioIn) audio.push("afade=in:st=0:d=" + num(c.audioIn));
    if (c.audioOut)
      audio.push(
        "afade=out:st=" +
          num(Math.max(0, len - c.audioOut)) +
          ":d=" +
          num(c.audioOut),
      );
    filters.push("[" + id + ":a]" + audio.join(",") + "[a" + i + "]");
    streams.push("[v" + i + "][a" + i + "]");
  }
  filters.push(
    streams.join("") +
      "concat=n=" +
      streams.length +
      ":v=1:a=1[concatv][main];[concatv]fps=" +
      fps +
      "[video]",
  );
  let mix = "[main]";
  const tracks = [...(d.tracks || [])];
  if (d.music)
    tracks.push({
      ...d.music,
      offset: d.musicOffset || 0,
      volume: d.musicVolume ?? 0.4,
    });
  for (const t of tracks) {
    const id = input(t.blob, "audio");
    const audio = [
      "asetpts=PTS-STARTPTS",
      "aformat=sample_rates=48000:channel_layouts=stereo",
      "volume=" + num(t.volume ?? 1),
    ];
    if (t.pan)
      audio.push(
        "pan=stereo|c0=" +
          num(1 - Math.max(0, t.pan)) +
          "*c0|c1=" +
          num(1 + Math.min(0, t.pan)) +
          "*c1",
      );
    if (t.noise) audio.push("afftdn");
    if (t.compress) audio.push("acompressor");
    if (t.bass) audio.push("equalizer=f=120:t=q:w=1:g=" + num(t.bass));
    audio.push(
      "adelay=" +
        Math.round(bounded(t.offset || 0, 0, 86400) * 1000) +
        ":all=1",
    );
    filters.push("[" + id + ":a]" + audio.join(",") + "[music" + id + "]");
    mix += "[music" + id + "]";
  }
  filters.push(
    mix +
      (tracks.length
        ? "amix=inputs=" + (tracks.length + 1) + ":duration=first:normalize=0"
        : "anull") +
      "[sound]",
  );
  return {
    graph: filters.join(";\n"),
    inputs,
    codec: d.codec || "h264_mediacodec",
    duration: num(seconds),
    bitrate: bounded(
      d.bitrate || Math.round((w * h * fps) / 8000),
      250,
      200000,
    ),
  };
}
