import { validPaths } from "./sequence.js";
import { parseBlock } from "./markup.js";
// A length-prefixed JSON manifest followed by raw media. Blob.slice avoids
// decompressing videos into a second JS heap copy when a project is reopened.
const magic = "LUMACUT1";
export function pack(d) {
  const { id, link, updated, ...doc } = d;
  const media = [],
    byBlob = new Map();
  const text = JSON.stringify(doc, (_, v) => {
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
  const blobs = media.map(([size, type]) => {
    check(Number.isSafeInteger(size) && size > 0 && typeof type === "string");
    return file.slice(pos, (pos += size), type);
  });
  check(pos === file.size);
  const project = JSON.parse(text, (key, value) => {
    if (
      [
        "__proto__",
        "constructor",
        "prototype",
        "link",
        "id",
        "handle",
      ].includes(key)
    )
      return;
    if (value && typeof value === "object" && Object.hasOwn(value, "media")) {
      check(blobs[value.media] instanceof Blob);
      return blobs[value.media];
    }
    return value;
  });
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
      check(!image || /^data:image\/(png|webp|jpeg);base64,/.test(image));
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
  for (const t of [...(project.tracks || []), project.music].filter(Boolean))
    check(t.blob instanceof Blob);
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
