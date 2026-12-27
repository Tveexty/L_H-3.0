import { read as xlsRead } from "@e965/xlsx";
import { read as container, find } from "cfb";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { jsPDF } from "jspdf";
import capture from "html2canvas";

export function legacyOffice(ext, bytes, d) {
  if (ext === "xls") {
    const book = xlsRead(bytes, { type: "array", cellFormula: true });
    d.sheets = book.SheetNames.map((name) => {
      const sheet = book.Sheets[name],
        cells = {};
      for (const [k, v] of Object.entries(sheet)) {
        if (/^[A-Z]{1,3}[1-9]\d*$/.test(k))
          cells[k] = v.f ? "=" + v.f : String(v.v ?? "");
      }
      return { name, cells, styles: {}, rows: 30, cols: 8 };
    });
    return d;
  }
  if (ext === "odt") {
    const xml = unzipSync(bytes, {
      filter: (e) =>
        e.name === "content.xml" && e.originalSize < 64 * 1024 * 1024,
    })["content.xml"];
    if (!xml) throw Error("Нет текста ODT");
    const input = strFromU8(xml);
    if (input.includes("<!DOCTYPE")) throw Error("Недопустимый XML");
    const doc = new DOMParser().parseFromString(input, "application/xml");
    d.text = [
      ...doc.getElementsByTagNameNS(
        "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
        "*",
      ),
    ]
      .filter((n) => ["p", "h"].includes(n.localName))
      .map((n) => n.textContent)
      .join("\n");
  } else if (ext === "rtf") {
    const raw = new TextDecoder("windows-1251").decode(bytes);
    d.text = raw
      .replace(
        /\{\\(?:fonttbl|colortbl|stylesheet|info|pict|\*)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g,
        "",
      )
      .replace(/\\u(-?\d+)\??/g, (_, n) =>
        String.fromCharCode(Number(n) & 65535),
      )
      .replace(/\\'([0-9a-f]{2})/gi, (_, hex) =>
        new TextDecoder("windows-1251").decode(
          Uint8Array.of(parseInt(hex, 16)),
        ),
      )
      .replace(/\\(?:par|line)\b ?/g, "\n")
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/(?<!\\)[{}]/g, "")
      .replace(/\\([{}\\])/g, "$1");
  } else {
    const cf = container(bytes, { type: "array" });
    const read = (key) => {
      const f = find(cf, key);
      if (!f) throw Error("Файл зашифрован или повреждён");
      return new Uint8Array(f.content);
    };
    const text = (b, wide) =>
      new TextDecoder(wide ? "utf-16le" : "windows-1251").decode(b);
    if (ext === "doc") {
      const word = read("WordDocument"),
        meta = new DataView(word.buffer);
      if (meta.getUint16(10, true) & 0x100) throw Error("Защищённый DOC");
      const table = read(meta.getUint16(10, true) & 512 ? "1Table" : "0Table"),
        v = new DataView(table.buffer);
      let at = meta.getUint32(0x1a2, true);
      while (table[at] === 1) at += 3 + v.getUint16(at + 1, true);
      if (table[at] !== 2) throw Error("Нужен DOC формата Word 97–2003");
      const count = (v.getUint32(at + 1, true) - 4) / 12;
      if (!Number.isInteger(count) || count > 100000)
        throw Error("Ошибка таблицы DOC");
      at += 5;
      d.text = "";
      for (let i = 0; i < count; i++) {
        const len =
          v.getUint32(at + 4 * i + 4, true) - v.getUint32(at + 4 * i, true);
        const offset = v.getUint32(at + 4 * (count + 1) + 8 * i + 2, true);
        const wide = !(offset & 0x40000000),
          start = (offset & 0x3fffffff) / (wide ? 1 : 2);
        if (len < 0 || len > 10000000 || d.text.length + len > 20000000)
          throw Error("Ошибка фрагмента DOC");
        d.text += text(
          word.subarray(start, start + len * (wide ? 2 : 1)),
          wide,
        );
      }
      d.text = d.text
        .slice(0, meta.getUint32(76, true))
        .replace(/\r/g, "\n")
        .replace(/[\x00-\x08]/g, "");
    } else {
      const b = read("PowerPoint Document"),
        v = new DataView(b.buffer),
        parts = [];
      function scan(at, end, depth) {
        if (depth > 40) return;
        while (at + 8 <= end) {
          const type = v.getUint16(at + 2, true),
            next = at + 8 + v.getUint32(at + 4, true);
          if (next > end) break;
          if ((v.getUint16(at, true) & 15) === 15)
            scan(at + 8, next, depth + 1);
          else if (type === 4000 || type === 4008)
            parts.push(text(b.subarray(at + 8, next), type === 4000));
          at = next;
        }
      }
      scan(0, b.length, 0);
      if (!parts.length) throw Error("Нет доступного текста PPT");
      d.slides = parts.map((body, i) => ({
        title: "Текст " + (i + 1),
        body,
        color: "#4656ba",
      }));
    }
  }
  return d;
}

export function textOutput(d, ext) {
  const lines = d.text.split("\n");
  if (ext === "rtf") {
    const body = d.text
      .replace(/[{}\\]/g, "\\$&")
      .replace(/\n/g, "\\par ")
      .replace(
        /[^\x00-\x7f]/g,
        (s) => "\\u" + ((s.charCodeAt(0) << 16) >> 16) + "?",
      );
    return new Blob(["{\\rtf1\\ansi\\uc1 ", body, "}"], {
      type: "application/rtf",
    });
  }
  if (ext === "odt") {
    const type = "application/vnd.oasis.opendocument.text";
    const xml = lines
      .map(
        (line) =>
          "<text:p>" +
          line
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;") +
          "</text:p>",
      )
      .join("");
    const output = zipSync({
      mimetype: [strToU8(type), { level: 0 }],
      "META-INF/manifest.xml": strToU8(
        `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="${type}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
      ),
      "content.xml": strToU8(
        `<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:text>${xml}</office:text></office:body></office:document-content>`,
      ),
    });
    return new Blob([output], { type });
  }
  const block = (n) => {
    const data = (n.content || []).map(block).join("");
    if (n.type === "text")
      return (n.marks || []).reduce(
        (a, m) =>
          m.type === "bold"
            ? "**" + a + "**"
            : m.type === "italic"
              ? "*" + a + "*"
              : a,
        n.text,
      );
    return n.type === "heading"
      ? "#".repeat(n.attrs.level) + " " + data + "\n\n"
      : n.type === "paragraph"
        ? data + "\n\n"
        : n.type === "listItem"
          ? "- " + data
          : data;
  };
  return new Blob([block(d.rich)], { type: "text/markdown" });
}
export async function raster(d, ext, slides) {
  if (slides && ext === "pdf") {
    const pdf = new jsPDF({ orientation: "landscape", format: [160, 90] });
    const current = slides.current;
    const work = document.querySelector("main");
    work.inert = true;
    try {
      for (let i = 0; i < d.slides.length; i++) {
        slides.select(i);
        const el = document.querySelector(".slide");
        await Promise.all(
          [...el.querySelectorAll("img[src]")].map((img) => img.decode()),
        );
        const canvas = await capture(el, {
          scale: 1600 / el.clientWidth,
          logging: false,
        });
        if (i) pdf.addPage();
        pdf.addImage(
          canvas.toDataURL("image/jpeg", 0.96),
          "JPEG",
          0,
          0,
          160,
          90,
        );
        canvas.width = canvas.height = 1;
      }
      return pdf.output("blob");
    } finally {
      work.inert = false;
      slides.select(current);
    }
  }
  const slide = d.type === "slides";
  const node = document.querySelector(slide ? ".slide" : ".paper");
  const scale = Math.min(3, 1600 / node.clientWidth);
  const shot = await capture(node, {
    scale,
    logging: false,
    backgroundColor: slide ? null : "#fff",
    height: node.scrollHeight,
    windowWidth: innerWidth,
  });
  if (ext !== "pdf")
    return new Promise((resolve, reject) =>
      shot.toBlob(
        (b) =>
          b ? resolve(b) : reject(Error("Не удалось создать изображение")),
        ext === "jpg" ? "image/jpeg" : "image/png",
        0.96,
      ),
    );
  const pdf = new jsPDF({
    orientation: slide || d.landscape ? "landscape" : "portrait",
    format: slide ? [160, 90] : d.paper || "a4",
  });
  const w = pdf.internal.pageSize.getWidth(),
    h = pdf.internal.pageSize.getHeight();
  const chunk = Math.floor((h * shot.width) / w);
  const page = document.createElement("canvas");
  page.width = shot.width;
  if (!chunk || !shot.height) throw Error("Не удалось создать страницу");
  for (let y = 0; y < shot.height; y += chunk) {
    if (y) pdf.addPage();
    page.height = Math.min(chunk, shot.height - y);
    page.getContext("2d").drawImage(shot, 0, -y);
    pdf.addImage(
      page.toDataURL("image/jpeg", 0.96),
      "JPEG",
      0,
      0,
      w,
      (page.height * w) / page.width,
    );
  }
  return pdf.output("blob");
}
