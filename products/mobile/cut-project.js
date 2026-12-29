import { validPaths } from "./sequence.js";
import { parseBlock } from "./markup.js";
// A length-prefixed JSON manifest followed by raw media. Blob.slice avoids
// decompressing videos into a second JS heap copy when a project is reopened.
const magic = "LUMACUT1";
const LUT_MIME = "application/x-luma-lut";
const SECRET_KEYS = new Set([
  "apiKey",
  "api_key",
  "cloudKey",
  "token",
  "secret",
  "aiConfig",
  "password",
]);

function encodeLut(lut) {
  const size = new Int32Array([lut.size]);
  const vals =
    lut.values instanceof Float32Array
      ? lut.values
      : new Float32Array(lut.values);
  return new Blob([size.buffer, vals.buffer], { type: LUT_MIME });
}

async function decodeLut(blob) {
  const buf = await blob.arrayBuffer();
  if (buf.byteLength < 4) throw Error("Повреждённый LUT");
  const size = new Int32Array(buf, 0, 1)[0];
  if (
    !Number.isInteger(size) ||
    size < 2 ||
    size > 65 ||
    buf.byteLength !== 4 + size ** 3 * 3 * 4
  )
    throw Error("Неверный размер LUT в проекте");
  const values = Array.from(new Float32Array(buf, 4));
  if (!values.every(Number.isFinite)) throw Error("Некорректные значения LUT");
  return { size, values };
}

function isLutObject(v) {
  return (
    v &&
    typeof v === "object" &&
    !(v instanceof Blob) &&
    Number.isInteger(v.size) &&
    v.size >= 2 &&
    v.size <= 65 &&
    (Array.isArray(v.values) || v.values instanceof Float32Array) &&
    v.values.length === 3 * v.size ** 3
  );
}

export function pack(d) {
  const { id, link, updated, ...doc } = d;
  const media = [],
    byBlob = new Map(),
    byLut = new Map();
  const text = JSON.stringify(doc, (key, v) => {
    if (SECRET_KEYS.has(key)) return undefined;
    if (key === "lut" && isLutObject(v)) {
      let cached = byLut.get(v);
      if (!cached) {
        const len = v.values.length;
        const hash =
          v.size +
          ":" +
          len +
          ":" +
          v.values[0] +
          ":" +
          v.values[Math.floor(len / 3)] +
          ":" +
          v.values[Math.floor(len / 2)] +
          ":" +
          v.values[Math.floor((len * 2) / 3)] +
          ":" +
          v.values[len - 1];
        let bucket = byLut.get(hash);
        if (!bucket) {
          bucket = [];
          byLut.set(hash, bucket);
        }
        cached = bucket.find(
          (entry) =>
            entry.size === v.size &&
            entry.values.length === len &&
            entry.values.every((val, i) => val === v.values[i]),
        );
        if (!cached) {
          const blob = encodeLut(v);
          const valsCopy =
            v.values instanceof Float32Array
              ? v.values
              : Float32Array.from(v.values);
          cached = {
            media: media.length,
            size: v.size,
            values: valsCopy,
          };
          media.push(blob);
          bucket.push(cached);
        }
        byLut.set(v, cached);
      }
      return { lutMedia: cached.media };
    }
    if (!(v instanceof Blob)) return v;
    if (!byBlob.has(v)) {
      byBlob.set(v, media.length);
      media.push(v);
    }
    return { media: byBlob.get(v) };
  });
  const json = new Blob([
    JSON.stringify({ text, media: media.map((b) => [b.size, b.type]) }),
  ]);
  if (json.size > 32 * 1024 * 1024)
    throw Error("Слишком много встроенной графики");
  return {
    name: d.title + ".lumacut",
    blob: new Blob(
      [magic, String(json.size).padStart(8, "0"), json, ...media],
      { type: "application/octet-stream" },
    ),
  };
}

const DATA_IMG_RE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=\s]+$/;

export async function unpack(file) {
  const check = (v) => {
    if (!v) throw Error("Повреждён или не поддерживается проект Cut");
  };
  const header = await file.slice(0, 16).text(),
    length = Number(header.slice(8));
  check(
    header.startsWith(magic) &&
      Number.isInteger(length) &&
      length > 0 &&
      length <= 32 * 1024 * 1024,
  );
  let pos = 16 + length;
  const { text, media } = JSON.parse(await file.slice(16, pos).text());
  check(Array.isArray(media));
  const blobs = media.map(([size, type]) => {
    check(Number.isSafeInteger(size) && size > 0 && typeof type === "string");
    return file.slice(pos, (pos += size), type);
  });
  check(pos === file.size);
  const lutCache = new Map();
  const pendingLuts = [];
  const project = JSON.parse(text, (key, value) => {
    if (
      [
        "__proto__",
        "constructor",
        "prototype",
        ...SECRET_KEYS,
      ].includes(key)
    )
      return;
    if (value && typeof value === "object" && Object.hasOwn(value, "media")) {
      check(blobs[value.media] instanceof Blob);
      return blobs[value.media];
    }
    if (value && typeof value === "object" && Object.hasOwn(value, "lutMedia")) {
      check(
        blobs[value.lutMedia] instanceof Blob &&
          blobs[value.lutMedia].type === LUT_MIME,
      );
      const token = { __lutIdx: value.lutMedia };
      pendingLuts.push(token);
      return token;
    }
    return value;
  });
  if (project && typeof project === "object") {
    delete project.id;
    delete project.link;
    delete project.handle;
  }
  if (pendingLuts.length) {
    const restore = async (obj) => {
      if (!obj || typeof obj !== "object" || obj instanceof Blob) return;
      for (const k of Object.keys(obj)) {
        const val = obj[k];
        if (val && typeof val === "object" && Object.hasOwn(val, "__lutIdx")) {
          const idx = val.__lutIdx;
          if (!lutCache.has(idx)) lutCache.set(idx, await decodeLut(blobs[idx]));
          obj[k] = lutCache.get(idx);
        } else if (val && typeof val === "object") {
          await restore(val);
        }
      }
    };
    await restore(project);
  }
  check(typeof project.title === "string" && Array.isArray(project.clips));
  check(
    [480, 720, 1080, 1440, 2160].includes(project.quality ?? 720) &&
      [24, 25, 30, 50, 60].includes(project.fps ?? 30),
  );
  check(validPaths(project.clips));
  for (const c of project.clips) {
    check(
      c.blob instanceof Blob &&
        [c.duration, c.start, c.end].every(Number.isFinite) &&
        c.start >= 0 &&
        c.end > c.start &&
        c.end <= c.duration + 0.001,
    );
    check(Number.isFinite(c.speed ?? 1) && (c.speed ?? 1) > 0);
    if (Array.isArray(c.keys)) {
      const seen = [];
      for (const k of [...c.keys].sort((a, b) => a.at - b.at)) {
        check(
          k &&
            Number.isFinite(k.at) &&
            Number.isFinite(k.x ?? 0) &&
            Number.isFinite(k.y ?? 0) &&
            Number.isFinite(k.zoom ?? 1),
        );
        if (!seen.length || k.at - seen.at(-1).at > 1e-4) seen.push(k);
        else seen[seen.length - 1] = k;
      }
      c.keys = seen;
    }
    check(!c.layers || Array.isArray(c.layers));
    for (const l of c.layers || [])
      check(
        l.blob instanceof Blob &&
          typeof l.name === "string" &&
          [l.duration, l.origin, l.alpha, l.size, l.x, l.y, l.volume].every(
            Number.isFinite,
          ) &&
          (!l.keyColor || /^#[0-9a-f]{6}$/i.test(l.keyColor)),
      );
    for (const image of [c.drawing?.src, c.poster, c.overlay?.src])
      check(!image || DATA_IMG_RE.test(image));
    for (const layer of c.titles || [])
      if (layer.fx === "markup") parseBlock(layer.markup);
    for (const layer of c.titles || [])
      check(
        /^#[a-f\d]{6}$/i.test(layer.color) &&
          [layer.from, layer.to, layer.size, layer.x, layer.y].every(
            Number.isFinite,
          ) &&
          typeof layer.text === "string" &&
          (!layer.path ||
            (typeof layer.path === "string" && layer.path.length <= 4096)) &&
          (!layer.values ||
            (Array.isArray(layer.values) &&
              layer.values.length <= 64 &&
              layer.values.every(Number.isFinite))),
      );
  }
  const clampSec = (v, fallback = 0) =>
    Number.isFinite(v) ? Math.max(0, Math.min(86400, Number(v))) : fallback;
  if (project.tracks) {
    check(Array.isArray(project.tracks));
    for (const t of project.tracks) {
      check(t && t.blob instanceof Blob);
      t.offset = clampSec(t.offset, 0);
      t.sourceOffset = clampSec(t.sourceOffset, 0);
      if (t.duration != null) t.duration = clampSec(t.duration, 0);
      if (t.sourceLength != null) t.sourceLength = clampSec(t.sourceLength, 0);
      if (t.volume != null)
        t.volume = Number.isFinite(t.volume)
          ? Math.max(0, Math.min(2, Number(t.volume)))
          : 1;
      if (t.gainDb != null)
        t.gainDb = Number.isFinite(t.gainDb)
          ? Math.max(-24, Math.min(24, Number(t.gainDb)))
          : 0;
    }
  }
  if (project.music) check(project.music.blob instanceof Blob);
  if (project.videoTracks) {
    check(Array.isArray(project.videoTracks));
    for (const vt of project.videoTracks) {
      check(
        vt &&
          vt.blob instanceof Blob &&
          typeof vt.name === "string" &&
          [vt.start, vt.duration].every(Number.isFinite) &&
          vt.start >= 0 &&
          vt.duration > 0 &&
          (!vt.keyColor || /^#[0-9a-f]{6}$/i.test(vt.keyColor)),
      );
      vt.start = clampSec(vt.start, 0);
      vt.duration = Math.max(0.05, clampSec(vt.duration, 1));
      vt.sourceOffset = clampSec(vt.sourceOffset, 0);
      if (vt.sourceLength != null)
        vt.sourceLength = clampSec(vt.sourceLength, 0);
    }
  }
  if (project.adjustments) {
    check(Array.isArray(project.adjustments));
    for (const adj of project.adjustments) {
      check(
        adj &&
          typeof adj === "object" &&
          [adj.start, adj.end].every(Number.isFinite) &&
          adj.start >= 0 &&
          adj.end > adj.start,
      );
      adj.start = clampSec(adj.start, 0);
      adj.end = Math.max(adj.start + 0.05, clampSec(adj.end, adj.start + 1));
    }
  }
  if (project.markers) {
    check(Array.isArray(project.markers));
    for (const m of project.markers) {
      check(m && Number.isFinite(m.at) && typeof m.label === "string");
      m.at = clampSec(m.at, 0);
    }
  }
  if (project.hyperScenes) {
    check(Array.isArray(project.hyperScenes));
    for (const hs of project.hyperScenes) {
      check(
        hs &&
          typeof hs.id === "string" &&
          Number.isFinite(hs.start) &&
          Number.isFinite(hs.end) &&
          hs.end > hs.start &&
          hs.composition &&
          typeof hs.composition === "object" &&
          Array.isArray(hs.composition.elements),
      );
      hs.start = clampSec(hs.start, 0);
      hs.end = Math.max(hs.start + 0.05, clampSec(hs.end, hs.start + 1));
      hs.sourceOffset = clampSec(hs.sourceOffset, 0);
    }
  }
  return project;
}

function time(s) {
  const fields = s.replace(",", ".").split(":");
  return fields.reduce((v, field) => v * 60 + Number(field), 0);
}
export function subtitles(text, clip) {
  const out = [];
  for (const block of text
    .trim()
    .replace(/\r/g, "")
    .split(/\n\s*\n/)) {
    const lines = block.split("\n"),
      i = lines.findIndex((x) => x.includes("-->"));
    if (i < 0) continue;
    const match = lines[i].match(/^([\d:.,]+)\s*-->\s*([\d:.,]+)/);
    if (!match) continue;
    const from = clip.start + time(match[1]) * (clip.speed || 1);
    const to = Math.min(
      clip.end,
      clip.start + time(match[2]) * (clip.speed || 1),
    );
    const body = lines
      .slice(i + 1)
      .join("\n")
      .trim();
    if (body && from < to)
      out.push({
        text: body,
        from,
        to,
        size: 0.055,
        x: 0.5,
        y: 0.84,
        color: "#ffffff",
        box: true,
      });
  }
  if (!out.length) throw Error("Нет субтитров в пределах клипа");
  return out;
}
export function exportSubs(clips, vtt = false) {
  const pad = (n) => String(n).padStart(2, "0");
  function stamp(t) {
    const n = Math.round(t * 1000);
    return (
      [
        pad(Math.floor(n / 3600000)),
        pad(Math.floor(n / 60000) % 60),
        pad(Math.floor(n / 1000) % 60),
      ].join(":") +
      (vtt ? "." : ",") +
      String(n % 1000).padStart(3, "0")
    );
  }
  let offset = 0;
  const lines = [];
  for (const c of clips) {
    for (const t of c.titles || []) {
      const start = Math.max(c.start, t.from),
        end = Math.min(c.end, t.to);
      if (end <= start) continue;
      const at = (x) => offset + (x - c.start) / (c.speed || 1);
      lines.push({ start: at(start), end: at(end), text: t.text });
    }
    offset += (c.end - c.start) / (c.speed || 1);
  }
  if (!lines.length) throw Error("Добавьте текстовые слои");
  return (
    (vtt ? "WEBVTT\n\n" : "") +
    lines
      .sort((a, b) => a.start - b.start)
      .map(
        (t, i) =>
          i +
          1 +
          "\n" +
          stamp(t.start) +
          " --> " +
          stamp(t.end) +
          "\n" +
          t.text +
          "\n",
      )
      .join("\n")
  );
}
