import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import PptxGenJS from "pptxgenjs";
const xml = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const prefix = "http://schemas.openxmlformats.org/";
const types = {
  docx: "wordprocessingml.document",
  xlsx: "spreadsheetml.sheet",
  pptx: "presentationml.presentation",
};
const mime = (ext) =>
  "application/vnd.openxmlformats-officedocument." + types[ext];
function pack(ext, files) {
  const data = {},
    sheet = ext === "xlsx",
    dir = sheet ? "xl" : "word",
    root = sheet ? "workbook" : "document";
  const rels = (items) =>
    '<Relationships xmlns="' +
    prefix +
    'package/2006/relationships">' +
    items
      .map(
        ([type, target], i) =>
          '<Relationship Id="rId' +
          (i + 1) +
          '" Type="' +
          prefix +
          "officeDocument/2006/relationships/" +
          type +
          '" Target="' +
          target +
          '"/>',
      )
      .join("") +
    "</Relationships>";
  const main = dir + "/" + root + ".xml";
  files["_rels/.rels"] = rels([["officeDocument", main]]);
  if (sheet)
    files["xl/_rels/workbook.xml.rels"] = rels([
      ["worksheet", "worksheets/sheet1.xml"],
    ]);
  files["[Content_Types].xml"] =
    '<Types xmlns="' +
    prefix +
    'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/' +
    main +
    '" ContentType="' +
    mime(ext) +
    '.main+xml"/>' +
    (sheet
      ? '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      : "") +
    "</Types>";
  for (const [path, s] of Object.entries(files))
    data[path] = strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s,
    );
  return new Blob([zipSync(data)], { type: mime(ext) });
}
export const cell = (r, c) => String.fromCharCode(65 + c) + (r + 1);
export function value(cells, key, seen = new Set(), cache = new Map()) {
  if (cache.has(key)) return cache.get(key);
  if (seen.size >= 80) return "#ГЛУБИНА";
  const result = compute(cells, key, seen, cache);
  cache.set(key, result);
  return result;
}
function compute(cells, key, seen, cache) {
  let v = cells[key] ?? "";
  if (!String(v).startsWith("=")) return v;
  if (seen.has(key)) return "#ЦИКЛ";
  const m = v
    .toUpperCase()
    .match(/^=(SUM|AVERAGE|MIN|MAX)\(([A-Z])(\d+):([A-Z])(\d+)\)$/);
  if (!m || +m[3] < 1 || +m[5] > 500 || +m[3] > +m[5] || m[2] > m[4])
    return "#ФОРМУЛА";
  const list = [];
  seen.add(key);
  for (let r = +m[3] - 1; r < +m[5]; r++)
    for (let c = m[2].charCodeAt(0) - 65; c <= m[4].charCodeAt(0) - 65; c++) {
      const id = cell(r, c);
      if (!cells[id]) continue;
      const n = value(cells, id, seen, cache);
      if (String(n).startsWith("#")) {
        seen.delete(key);
        return n;
      }
      if (Number.isFinite(+n)) list.push(+n);
    }
  seen.delete(key);
  const sum = list.reduce((a, b) => a + b, 0);
  return !list.length
    ? 0
    : m[1] === "SUM"
      ? sum
      : m[1] === "AVERAGE"
        ? sum / list.length
        : m[1] === "MIN"
          ? Math.min(...list)
          : Math.max(...list);
}
export async function officeBlob(d) {
  if (d.type === "doc")
    return pack("docx", {
      "word/document.xml":
        '<w:document xmlns:w="' +
        prefix +
        'wordprocessingml/2006/main"><w:body>' +
        d.text
          .split("\n")
          .map(
            (p) =>
              '<w:p><w:pPr><w:jc w:val="' +
              d.align +
              '"/></w:pPr><w:r><w:rPr><w:sz w:val="' +
              d.size * 2 +
              '"/>' +
              (d.bold ? "<w:b/>" : "") +
              (d.italic ? "<w:i/>" : "") +
              '</w:rPr><w:t xml:space="preserve">' +
              xml(p) +
              "</w:t></w:r></w:p>",
          )
          .join("") +
        "</w:body></w:document>",
    });
  if (d.type === "sheet") {
    const ns = prefix + "spreadsheetml/2006/main";
    let rows = "";
    for (let r = 0; r < d.rows; r++) {
      let row = "";
      for (let c = 0; c < d.cols; c++) {
        const id = cell(r, c),
          v = d.cells[id];
        if (!v) continue;
        const n = value(d.cells, id);
        row +=
          '<c r="' +
          id +
          '" ' +
          (typeof n === "number"
            ? 't="n"><f>' + xml(v.slice(1)) + "</f><v>" + n + "</v>"
            : /^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)
              ? 't="n"><v>' + v + "</v>"
              : 't="inlineStr"><is><t xml:space="preserve">' +
                xml(v) +
                "</t></is>") +
          "</c>";
      }
      if (row) rows += '<row r="' + (r + 1) + '">' + row + "</row>";
    }
    return pack("xlsx", {
      "xl/workbook.xml":
        '<workbook xmlns="' +
        ns +
        '" xmlns:r="' +
        prefix +
        'officeDocument/2006/relationships"><sheets><sheet name="Лист 1" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/worksheets/sheet1.xml":
        '<worksheet xmlns="' +
        ns +
        '"><sheetData>' +
        rows +
        "</sheetData></worksheet>",
    });
  }
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  for (const s of d.slides) {
    const page = deck.addSlide();
    page.background = { color: s.color.slice(1) };
    page.addText(s.title, {
      x: 0.8,
      y: 0.65,
      w: 11.7,
      h: 1.45,
      fontSize: 34,
      bold: true,
      color: "FFFFFF",
      fit: "shrink",
    });
    page.addText(s.body, {
      x: 0.8,
      y: 2.35,
      w: 11.7,
      h: 4.45,
      fontSize: 23,
      color: "FFFFFF",
      valign: "top",
      fit: "shrink",
    });
  }
  return new Blob(
    [await deck.write({ outputType: "arraybuffer", compression: true })],
    { type: mime("pptx") },
  );
}
export const blank = {
  doc: () => ({
    title: "Документ",
    icon: "file-text",
    type: "doc",
    text: "",
    align: "left",
    size: 13,
    bold: false,
    italic: false,
  }),
  sheet: () => ({
    title: "Таблица",
    icon: "table-2",
    type: "sheet",
    rows: 30,
    cols: 8,
    cells: {},
  }),
  slides: () => ({
    title: "Презентация",
    icon: "gallery-horizontal-end",
    type: "slides",
    slides: [{ title: "", body: "", color: "#4656ba" }],
  }),
};
function csvRows(text) {
  const sep = text.split(/\r?\n/)[0].includes(";") ? ";" : ",";
  const rows = [];
  let quoted = false,
    v = "",
    row = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        v += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === sep || ch === "\n")) {
      row.push(v);
      v = "";
      if (ch === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (ch !== "\r") v += ch;
  }
  if (quoted) throw Error("Проверьте кавычки в CSV");
  if (row.length || v) rows.push([...row, v]);
  return rows;
}
export async function importOffice(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (file.size > 12 * 1024 * 1024) throw Error("Лимит импорта — 12 МБ");
  const d =
    ext === "pptx"
      ? blank.slides()
      : ["csv", "xlsx"].includes(ext)
        ? blank.sheet()
        : blank.doc();
  d.title = file.name.replace(/\.[^.]+$/, "");
  function set(r, c, v) {
    if (
      !Number.isInteger(r) ||
      !Number.isInteger(c) ||
      r < 0 ||
      c < 0 ||
      r >= 500 ||
      c >= 26
    )
      throw Error("Лимит листа — 500 строк и 26 столбцов");
    d.rows = Math.max(d.rows, r + 1);
    d.cols = Math.max(d.cols, c + 1);
    if (v) d.cells[cell(r, c)] = v;
  }
  if (ext === "csv") {
    csvRows(await file.text()).forEach((row, r) =>
      row.forEach((v, c) => set(r, c, v)),
    );
    return d;
  }
  if (["txt", "md"].includes(ext)) {
    d.text = await file.text();
    return d;
  }
  if (!types[ext])
    throw Error("Поддерживаются TXT, MD, DOCX, CSV, XLSX и PPTX");
  let total = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      if (
        !/^(word\/document|xl\/(sharedStrings|worksheets\/sheet1)|ppt\/slides\/slide\d+)\.xml$/.test(
          entry.name,
        )
      )
        return false;
      total += entry.originalSize;
      if (total > 20000000) throw Error("Слишком большой документ");
      return true;
    },
  });
  function read(path) {
    if (!files[path]) throw Error("Документ повреждён или защищён");
    const str = strFromU8(files[path]);
    if (str.includes("<!DOCTYPE")) throw Error("Недопустимый XML");
    const doc = new DOMParser().parseFromString(str, "application/xml");
    if (doc.querySelector("parsererror")) throw Error("Ошибка чтения XML");
    return doc;
  }
  const all = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
  const text = (n) =>
    all(n, "t")
      .map((t) => t.textContent)
      .join("");
  if (ext === "docx")
    d.text = all(read("word/document.xml"), "p").map(text).join("\n");
  if (ext === "xlsx") {
    const shared = files["xl/sharedStrings.xml"]
      ? all(read("xl/sharedStrings.xml"), "si").map(text)
      : [];
    for (const c of all(read("xl/worksheets/sheet1.xml"), "c")) {
      const id = c.getAttribute("r")?.match(/^([A-Z])(\d+)$/);
      if (!id) throw Error("Поддерживаются столбцы A–Z");
      const t = c.getAttribute("t"),
        v = all(c, "v")[0]?.textContent || "",
        formula = all(c, "f")[0]?.textContent;
      set(
        +id[2] - 1,
        id[1].charCodeAt(0) - 65,
        formula
          ? "=" + formula
          : t === "s"
            ? shared[+v]
            : t === "inlineStr"
              ? text(c)
              : v,
      );
    }
  }
  if (ext === "pptx") {
    d.slides = Object.keys(files)
      .filter((k) => k.startsWith("ppt/"))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
      .map((k) => {
        const [title, ...body] = all(read(k), "p").map(text);
        return { title: title || "", body: body.join("\n"), color: "#4656ba" };
      });
    if (!d.slides.length) throw Error("Не найдено слайдов");
  }
  return d;
}
