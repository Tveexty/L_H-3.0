import { gradeFilters } from "./color.js";
// Only finite numeric settings and fixed filter names reach FFmpeg.
// Text and HyperMotion scenes are rasterised locally, never inserted into expressions or filenames.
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

function sanitizeKeys(keys) {
  if (!Array.isArray(keys) || !keys.length) return [];
  const out = [];
  for (const k of [...keys].sort((a, b) => a.at - b.at)) {
    if (!k || !Number.isFinite(k.at)) continue;
    if (!out.length || k.at - out.at(-1).at > 1e-4) out.push(k);
    else out[out.length - 1] = k;
  }
  return out;
}

function curve(c, prop) {
  const points = sanitizeKeys(c.keys),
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
      end = num((b.at - c.start) / speed),
      span = Math.max(0.0001, num(end - start));
    const t = "clip((t-(" + start + "))/" + span + ",0,1)";
    const f = c.bezier
      ? "(3*pow(1-" +
        t +
        ",2)*" +
        t +
        "*" +
        bounded(c.bezier[0], 0, 1) +
        "+3*(1-" +
        t +
        ")*pow(" +
        t +
        ",2)*" +
        bounded(c.bezier[1], 0, 1) +
        "+pow(" +
        t +
        ",3))"
      : c.smooth
        ? "(" + t + "*" + t + "*(3-2*" + t + "))"
        : t;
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

function atempoChain(speed) {
  const out = [];
  let rest = speed;
  while (rest < 0.5) {
    out.push("atempo=0.5");
    rest *= 2;
  }
  while (rest > 2) {
    out.push("atempo=2");
    rest /= 2;
  }
  out.push("atempo=" + num(rest));
  return out;
}

const EQ_BANDS = [60, 230, 910, 3600, 14000];

function maskExpr(l, wExpr = "W", hExpr = "H") {
  const mx = bounded(l.maskX ?? 0.5, 0, 1);
  const my = bounded(l.maskY ?? 0.5, 0, 1);
  const mw = Math.max(0.05, bounded(l.maskW ?? 0.9, 0.05, 2));
  const mh = Math.max(0.05, bounded(l.maskH ?? 0.9, 0.05, 2));
  const angle = bounded(((l.maskAngle ?? 0) * Math.PI) / 180, -Math.PI * 2, Math.PI * 2);
  const cx = "(" + wExpr + "*" + mx + ")";
  const cy = "(" + hExpr + "*" + my + ")";
  const cos = num(Math.cos(-angle));
  const sin = num(Math.sin(-angle));
  const dx = "(X-" + cx + ")";
  const dy = "(Y-" + cy + ")";
  const rx = angle ? "(" + dx + "*" + cos + "-" + dy + "*" + sin + ")" : dx;
  const ry = angle ? "(" + dx + "*" + sin + "+" + dy + "*" + cos + ")" : dy;
  if (l.mask === "circle") {
    const radX = "(" + wExpr + "*" + num(mw * 0.5) + ")";
    const radY = "(" + hExpr + "*" + num(mh * 0.5) + ")";
    return "1-hypot(" + rx + "/" + radX + "," + ry + "/" + radY + ")";
  }
  if (l.mask === "line") {
    return rx + "/(" + wExpr + "*0.5)";
  }
  const halfW = "(" + wExpr + "*" + num(mw * 0.5) + ")";
  const halfH = "(" + hExpr + "*" + num(mh * 0.5) + ")";
  return "1-max(abs(" + rx + "/" + halfW + "),abs(" + ry + "/" + halfH + "))";
}

function duckExpr(intervals, level) {
  if (!Array.isArray(intervals) || !intervals.length) return null;
  const parts = [];
  for (const pair of intervals.slice(0, 64)) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const s = num(Math.max(0, pair[0]));
    const e = num(Math.max(s + 0.01, pair[1]));
    parts.push("between(t," + s + "," + e + ")");
  }
  if (!parts.length) return null;
  const lvl = bounded(level ?? 0.25, 0, 1);
  return "volume=enable='" + parts.join("+") + "':volume=" + lvl;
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
  const mediaMap = new Map();
  const vConsumers = [];
  const aConsumers = [];

  function input(blob, type) {
    if (type !== "frames" && (!(blob instanceof Blob) || !blob.size))
      throw Error("Исходный файл недоступен");
    if (type !== "frames" && type !== "png" && mediaMap.has(blob)) {
      return mediaMap.get(blob);
    }
    const id = inputs.length;
    inputs.push(type);
    if (type !== "frames" && type !== "png") mediaMap.set(blob, id);
    vConsumers[id] = 0;
    aConsumers[id] = 0;
    add(blob, id, type);
    return id;
  }

  function refV(id) {
    const idx = vConsumers[id]++;
    return "__V_" + id + "_" + idx + "__";
  }
  function refA(id) {
    const idx = aConsumers[id]++;
    return "__A_" + id + "_" + idx + "__";
  }

  const soloActive = (d.tracks || []).some((t) => t.solo);
  let seconds = 0;
  let gradeSeq = 0;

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
    if (c.reverse && end - start > 10)
      throw Error("Сократите фрагмент для реверса до 10 секунд");
    if (c.freezeAt != null) {
      const at = num(Math.max(start, Math.min(end - 1 / fps, c.freezeAt)));
      base.splice(
        0,
        2,
        "trim=start=" + at,
        "trim=end_frame=1",
        "setpts=PTS-STARTPTS",
        "tpad=stop_mode=clone:stop_duration=" + len,
        "trim=duration=" + len,
      );
    } else if (c.reverse) base.splice(1, 0, "reverse");
    if (c.rotation === 90) base.push("transpose=clock");
    if (c.rotation === 270) base.push("transpose=cclock");
    if (c.rotation === 180) base.push("hflip", "vflip");
    if (c.filter === "mirror") base.push("hflip");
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
    filters.push(refV(id) + base.join(",") + "[src" + i + "]");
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
    const grade = (item, gid) => {
      const effects = gradeFilters(item, gid, add);
      if (effects.length)
        filters.push(
          "[layer" +
            i +
            "_" +
            layer +
            "]" +
            effects.join(",") +
            ",format=yuv420p[layer" +
            i +
            "_" +
            ++layer +
            "]",
        );
    };
    grade(c, gradeSeq++);
    if (c.inset) {
      const inset = input(c.inset.blob, "inset"),
        offset = num(c.inset.origin - start),
        size = num(c.insetSize ?? 0.35);
      filters.push(
        refV(inset) +
          "trim=start=" +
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
    const layerAudio = [];
    for (const [li, l] of (c.layers || []).entries()) {
      const x = bounded(l.x, 0, 1),
        y = bounded(l.y, 0, 1),
        size = bounded(l.size, 0.05, 1),
        alpha = bounded(l.alpha, 0, 1);
      const first = Math.max(0, num(start - l.origin)),
        delay = Math.max(0, num((l.origin - start) / speed));
      if (delay >= len || first >= l.duration) continue;
      const n = input(l.blob, "clip"),
        uid = i + "_" + li,
        tag = "extra" + uid;
      const blend = [
        "screen",
        "multiply",
        "softlight",
        "overlay",
        "addition",
      ].includes(l.blend)
        ? l.blend
        : null;
      const effects = [
        "trim=start=" + first,
        "setpts=(PTS-STARTPTS)/" + speed + "+" + delay + "/TB",
        "scale=" +
          Math.max(2, Math.round(w * size)) +
          ":" +
          Math.max(2, Math.round(h * size)) +
          ":force_original_aspect_ratio=decrease",
        "setsar=1",
        "format=rgba",
      ];
      if (l.keyColor) {
        if (!/^#[a-f\d]{6}$/i.test(l.keyColor))
          throw Error("Проверьте ключевой цвет");
        effects.push(
          "colorkey=0x" +
            l.keyColor.slice(1) +
            ":" +
            bounded(Math.max(0.01, l.threshold), 0.01, 1) +
            ":0",
        );
      }
      if (l.mask && l.mask !== "none") {
        const dist = maskExpr(l);
        effects.push(
          "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip(0.5" +
            (l.invert ? "-" : "+") +
            "(" +
            dist +
            ")/" +
            Math.max(0.0001, bounded(l.feather ?? 0, 0, 1)) +
            ",0,1)'",
        );
      }
      if (!blend) effects.push("colorchannelmixer=aa=" + alpha);
      filters.push(refV(n) + effects.join(",") + "[" + tag + "]");
      const xy = "x=(W-w)*" + x + ":y=(H-h)*" + y + ":eof_action=pass";
      if (!blend) over(tag, xy);
      else {
        const neutral =
          blend === "multiply"
            ? "white"
            : blend === "overlay" || blend === "softlight"
              ? "0x808080"
              : "black";
        filters.push(
          "color=c=" +
            neutral +
            ":s=" +
            w +
            "x" +
            h +
            ":r=" +
            fps +
            ":d=" +
            len +
            ",format=gbrp[neutral" +
            uid +
            "]",
        );
        filters.push(
          "[neutral" +
            uid +
            "][" +
            tag +
            "]overlay=" +
            xy +
            ":format=rgb,format=gbrp[pad" +
            uid +
            "]",
        );
        filters.push(
          "[layer" + i + "_" + layer + "]format=gbrp[under" + uid + "]",
        );
        filters.push(
          "[under" +
            uid +
            "][pad" +
            uid +
            "]blend=all_mode=" +
            blend +
            ":all_opacity=" +
            alpha +
            ",format=yuv420p[layer" +
            i +
            "_" +
            ++layer +
            "]",
        );
      }
      if (l.volume) {
        filters.push(
          refA(n) +
            "atrim=start=" +
            first +
            ",asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo," +
            atempoChain(speed).join(",") +
            ",volume=" +
            bounded(l.volume, 0, 1) +
            ",adelay=" +
            Math.round(delay * 1000) +
            ":all=1,atrim=duration=" +
            len +
            "[mix" +
            uid +
            "]",
        );
        layerAudio.push("[mix" + uid + "]");
      }
    }
    if (d.adjustment) grade(d.adjustment, gradeSeq++);
    if (graphics)
      for (const [gi, img] of (await graphics(c, i, w, h)).entries()) {
        if (img.global) continue;
        const from = num(Math.max(0, img.start)),
          to = num(Math.min(len, img.end));
        if (to <= from) continue;
        if (img.frames) {
          const n = input(img.frames, "frames");
          const label = "animation" + n;
          filters.push(
            refV(n) +
              "format=rgba,setpts=PTS-STARTPTS+" +
              from +
              "/TB[" +
              label +
              "]",
          );
          over(
            label,
            "eof_action=pass:enable='gte(t," + from + ")*lt(t," + to + ")'",
          );
          continue;
        }
        const png = input(img.blob, "png");
        let label = png + ":v",
          x = 0,
          y = 0;
        if (img.transition === "dissolve") {
          label = "transition" + i + "_" + gi;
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
        } else if (img.transition === "push" || img.transition === "slide") {
          label = "push" + i + "_" + gi;
          filters.push(
            "[" +
              png +
              ":v]format=rgba,tpad=stop_mode=clone:stop_duration=" +
              to +
              "[" +
              label +
              "]",
          );
          x = "-W*t/" + to;
        } else if (img.transition === "wipe") {
          label = "wipe" + i + "_" + gi;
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
        } else if (img.transition === "flash") {
          label = "flash" + i + "_" + gi;
          filters.push(
            "color=c=white:s=" +
              w +
              "x" +
              h +
              ":r=" +
              fps +
              ":d=" +
              to +
              ",format=rgba,fade=out:st=0:d=" +
              to +
              ":alpha=1[" +
              label +
              "]",
          );
        } else if (img.transition === "zoom") {
          label = "zoomtr" + i + "_" + gi;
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
        over(
          label,
          "x='" +
            x +
            "':y=" +
            y +
            ":enable='gte(t," +
            from +
            ")*lt(t," +
            to +
            ")'",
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

    // Fix: frozen clip emits silence instead of playing/reversing source audio.
    if (c.freezeAt != null) {
      filters.push(
        "anullsrc=r=48000:cl=stereo:d=" +
          len +
          ",aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration=" +
          len +
          "[a" +
          i +
          "]",
      );
    } else {
      const audio = [
        "atrim=" + trim,
        "asetpts=PTS-STARTPTS",
        "aformat=sample_rates=48000:channel_layouts=stereo",
      ];
      if (c.reverse) audio.splice(1, 0, "areverse");
      audio.push(
        ...atempoChain(speed),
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
      filters.push(refA(id) + audio.join(",") + "[a" + i + "]");
    }
    if (layerAudio.length)
      filters.push(
        "[a" +
          i +
          "]" +
          layerAudio.join("") +
          "amix=inputs=" +
          (layerAudio.length + 1) +
          ":duration=first:normalize=0[withLayers" +
          i +
          "]",
      );
    streams.push(
      "[v" + i + "][" + (layerAudio.length ? "withLayers" : "a") + i + "]",
    );
  }

  let videoTag = "concatv";
  filters.push(
    streams.join("") +
      "concat=n=" +
      streams.length +
      ":v=1:a=1[concatv][main]",
  );

  // Independent timeline-level video tracks (V2+)
  const extraAudioMix = [];
  for (const [ti, l] of (d.videoTracks || []).entries()) {
    if (l.hidden || l.mutedTrack) continue;
    const tStart = num(Math.max(0, l.start || 0));
    const tDur = bounded(l.duration || 0, 0.01, 86400);
    const tEnd = num(Math.min(seconds, tStart + tDur));
    if (tEnd <= tStart) continue;
    const srcOff = num(Math.max(0, l.sourceOffset || 0));
    const n = input(l.blob, "clip");
    const uid = "vt" + ti;
    const size = bounded(l.size ?? 0.5, 0.05, 2);
    const alpha = bounded(l.alpha ?? 1, 0, 1);
    const x = bounded(l.x ?? 0.5, 0, 1);
    const y = bounded(l.y ?? 0.5, 0, 1);
    const blend = [
      "screen",
      "multiply",
      "softlight",
      "overlay",
      "addition",
    ].includes(l.blend)
      ? l.blend
      : null;
    const eff = [
      "trim=start=" + srcOff + ":duration=" + num(tEnd - tStart),
      "setpts=PTS-STARTPTS+" + tStart + "/TB",
      "scale=" +
        Math.max(2, Math.round(w * size)) +
        ":" +
        Math.max(2, Math.round(h * size)) +
        ":force_original_aspect_ratio=decrease",
      "setsar=1",
      "format=rgba",
    ];
    if (l.keyColor && /^#[a-f\d]{6}$/i.test(l.keyColor)) {
      eff.push(
        "colorkey=0x" +
          l.keyColor.slice(1) +
          ":" +
          bounded(Math.max(0.01, l.threshold ?? 0.12), 0.01, 1) +
          ":0",
      );
    }
    if (l.mask && l.mask !== "none") {
      eff.push(
        "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip(0.5" +
          (l.invert ? "-" : "+") +
          "(" +
          maskExpr(l) +
          ")/" +
          Math.max(0.0001, bounded(l.feather ?? 0, 0, 1)) +
          ",0,1)'",
      );
    }
    if (!blend) eff.push("colorchannelmixer=aa=" + alpha);
    filters.push(refV(n) + eff.join(",") + "[" + uid + "]");
    const nextTag = "vtout" + ti;
    const xy =
      "x=(W-w)*" +
      x +
      ":y=(H-h)*" +
      y +
      ":eof_action=pass:enable='between(t," +
      tStart +
      "," +
      tEnd +
      ")'";
    if (!blend) {
      filters.push(
        "[" + videoTag + "][" + uid + "]overlay=" + xy + "[" + nextTag + "]",
      );
    } else {
      const neutral =
        blend === "multiply"
          ? "white"
          : blend === "overlay" || blend === "softlight"
            ? "0x808080"
            : "black";
      filters.push(
        "color=c=" +
          neutral +
          ":s=" +
          w +
          "x" +
          h +
          ":r=" +
          fps +
          ":d=" +
          num(seconds) +
          ",format=gbrp[vtn" +
          ti +
          "]",
      );
      filters.push(
        "[vtn" +
          ti +
          "][" +
          uid +
          "]overlay=" +
          xy +
          ":format=rgb,format=gbrp[vtp" +
          ti +
          "]",
      );
      filters.push("[" + videoTag + "]format=gbrp[vtu" + ti + "]");
      filters.push(
        "[vtu" +
          ti +
          "][vtp" +
          ti +
          "]blend=all_mode=" +
          blend +
          ":all_opacity=" +
          alpha +
          ":enable='between(t," +
          tStart +
          "," +
          tEnd +
          ")',format=yuv420p[" +
          nextTag +
          "]",
      );
    }
    videoTag = nextTag;
    if (!l.muted && l.volume > 0) {
      filters.push(
        refA(n) +
          "atrim=start=" +
          srcOff +
          ":duration=" +
          num(tEnd - tStart) +
          ",asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=" +
          bounded(l.volume, 0, 2) +
          ",adelay=" +
          Math.round(tStart * 1000) +
          ":all=1,atrim=duration=" +
          num(seconds) +
          "[vta" +
          ti +
          "]",
      );
      extraAudioMix.push("[vta" + ti + "]");
    }
  }

  // Time-ranged adjustment layers (ADJ)
  for (const [ai, adj] of (d.adjustments || []).entries()) {
    if (adj.hidden) continue;
    const effects = gradeFilters(adj, gradeSeq++, add);
    if (!effects.length) continue;
    const aStart = num(Math.max(0, adj.start || 0));
    const aEnd = num(Math.min(seconds, adj.end || seconds));
    if (aEnd <= aStart) continue;
    filters.push("[" + videoTag + "]split=2[adjsrc" + ai + "][adjdup" + ai + "]");
    filters.push(
      "[adjdup" +
        ai +
        "]" +
        effects.join(",") +
        ",format=yuv420p[adjgr" +
        ai +
        "]",
    );
    const nextTag = "adjout" + ai;
    filters.push(
      "[adjsrc" +
        ai +
        "][adjgr" +
        ai +
        "]overlay=enable='between(t," +
        aStart +
        "," +
        aEnd +
        ")'[" +
        nextTag +
        "]",
    );
    videoTag = nextTag;
  }

  // Global HyperMotion scenes rendered as PNG sequences strictly over [start, end]
  if (graphics) {
    const globalItems = (await graphics(null, -1, w, h)) || [];
    for (const [hi, img] of globalItems.entries()) {
      const from = num(Math.max(0, img.start)),
        to = num(Math.min(seconds, img.end));
      if (to <= from || !img.frames) continue;
      const n = input(img.frames, "frames");
      const label = "hyper" + n + "_" + hi;
      filters.push(
        refV(n) +
          "format=rgba,setpts=PTS-STARTPTS+" +
          from +
          "/TB[" +
          label +
          "]",
      );
      const nextTag = "hypout" + hi;
      filters.push(
        "[" +
          videoTag +
          "][" +
          label +
          "]overlay=eof_action=pass:enable='gte(t," +
          from +
          ")*lt(t," +
          to +
          ")'[" +
          nextTag +
          "]",
      );
      videoTag = nextTag;
    }
  }

  filters.push("[" + videoTag + "]fps=" + fps + ",format=yuv420p[video]");

  let mix = "[main]" + extraAudioMix.join("");
  let mixCount = 1 + extraAudioMix.length;
  const tracks = [...(d.tracks || [])];
  if (d.music)
    tracks.push({
      ...d.music,
      offset: d.musicOffset || 0,
      volume: d.musicVolume ?? 0.4,
    });
  for (const [ti, t] of tracks.entries()) {
    if (t.muted) continue;
    if (soloActive && !t.solo && t !== d.music) continue;
    const id = input(t.blob, "audio");
    const srcOff = bounded(t.sourceOffset || 0, 0, 86400);
    const hasDur = Number.isFinite(t.duration) && t.duration > 0;
    const trimExpr = hasDur
      ? "atrim=start=" + srcOff + ":duration=" + bounded(t.duration, 0.01, 86400)
      : srcOff > 0
        ? "atrim=start=" + srcOff
        : null;
    const audio = [
      ...(trimExpr ? [trimExpr] : []),
      "asetpts=PTS-STARTPTS",
      "aformat=sample_rates=48000:channel_layouts=stereo",
      "volume=" + num((t.volume ?? 1) * (t.gainDb ? 10 ** (t.gainDb / 20) : 1)),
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
    if (Array.isArray(t.eq)) {
      EQ_BANDS.forEach((freq, bi) => {
        const g = Number(t.eq[bi] || 0);
        if (Math.abs(g) > 0.05)
          audio.push(
            "equalizer=f=" +
              freq +
              ":t=q:w=1:g=" +
              bounded(g, -18, 18),
          );
      });
    } else if (t.bass) {
      audio.push("equalizer=f=120:t=q:w=1:g=" + bounded(t.bass, -18, 18));
    }
    const duck = duckExpr(t.duckIntervals, t.duckLevel);
    if (duck) audio.push(duck);
    audio.push(
      "adelay=" +
        Math.round(bounded(t.offset || 0, 0, 86400) * 1000) +
        ":all=1",
    );
    const outLabel = "music" + ti;
    filters.push(refA(id) + audio.join(",") + "[" + outLabel + "]");
    mix += "[" + outLabel + "]";
    mixCount++;
  }
  filters.push(
    mix +
      (mixCount > 1
        ? "amix=inputs=" + mixCount + ":duration=first:normalize=0"
        : "anull") +
      "[sound]",
  );

  // Resolve deduplicated input references into direct [id:v]/[id:a] or split/asplit nodes.
  let graph = filters.join(";\n");
  const splits = [];
  for (let id = 0; id < inputs.length; id++) {
    const vc = vConsumers[id] || 0;
    if (vc === 1) {
      graph = graph.replaceAll("__V_" + id + "_0__", "[" + id + ":v]");
    } else if (vc > 1) {
      const labels = Array.from({ length: vc }, (_, k) => "[" + id + "_v" + k + "]");
      splits.push("[" + id + ":v]split=" + vc + labels.join(""));
      for (let k = 0; k < vc; k++)
        graph = graph.replaceAll("__V_" + id + "_" + k + "__", labels[k]);
    }
    const ac = aConsumers[id] || 0;
    if (ac === 1) {
      graph = graph.replaceAll("__A_" + id + "_0__", "[" + id + ":a]");
    } else if (ac > 1) {
      const labels = Array.from({ length: ac }, (_, k) => "[" + id + "_a" + k + "]");
      splits.push("[" + id + ":a]asplit=" + ac + labels.join(""));
      for (let k = 0; k < ac; k++)
        graph = graph.replaceAll("__A_" + id + "_" + k + "__", labels[k]);
    }
  }
  if (splits.length) graph = splits.join(";\n") + ";\n" + graph;

  return {
    fps,
    graph,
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
