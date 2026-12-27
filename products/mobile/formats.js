import { photo } from "./common";
import { readWord, wordBlob } from "./word";
import { calculator, cell, normalize } from "./formulas";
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
function pack(files, count) {
  const data = {},
    main = "xl/workbook.xml";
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
  files["_rels/.rels"] = rels([["officeDocument", main]]);
  const sheets = Array.from({ length: count }, (_, i) => [
    "worksheet",
    "worksheets/sheet" + (i + 1) + ".xml",
  ]);
  files["xl/_rels/workbook.xml.rels"] = rels([
    ...sheets,
    ["styles", "styles.xml"],
  ]);
  files["[Content_Types].xml"] =
    '<Types xmlns="' +
    prefix +
    'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/' +
    main +
    '" ContentType="' +
    mime("xlsx") +
    '.main+xml"/>' +
    [...sheets, ["styles", "styles.xml"]]
      .map(
        ([kind, target]) =>
          '<Override PartName="/xl/' +
          target +
          '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' +
          kind +
          '+xml"/>',
      )
      .join("") +
    "</Types>";
  for (const [path, s] of Object.entries(files))
    data[path] = strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s,
    );
  return new Blob([zipSync(data)], { type: mime("xlsx") });
}
export async function officeBlob(d) {
  if (d.type === "doc") return wordBlob(d);
  if (d.type === "sheet") {
    const ns = prefix + "spreadsheetml/2006/main",
      files = {};
    files["xl/styles.xml"] = `<styleSheet xmlns="${ns}">
     <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
     <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC5F4DF"/></patternFill></fill></fills>
     <borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
     <cellXfs count="4">${[0, 1, 2, 3].map((i) => '<xf numFmtId="0" fontId="' + (i % 2) + '" fillId="' + (i > 1 ? 2 : 0) + '" borderId="0" xfId="0" applyFont="1" applyFill="1"/>').join("")}</cellXfs>
     <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
   </styleSheet>`;
    files["xl/workbook.xml"] =
      '<workbook xmlns="' +
      ns +
      '" xmlns:r="' +
      prefix +
      'officeDocument/2006/relationships"><sheets>' +
      d.sheets
        .map(
          (sh, i) =>
            '<sheet name="' +
            xml(sh.name).replaceAll('"', "&quot;") +
            '" sheetId="' +
            (i + 1) +
            '" r:id="rId' +
            (i + 1) +
            '"/>',
        )
        .join("") +
      "</sheets></workbook>";
    d.sheets.forEach((sh, i) => {
      const calc = calculator(sh.cells);
      let rows = "";
      for (let r = 0; r < sh.rows; r++) {
        let row = "";
        for (let c = 0; c < sh.cols; c++) {
          const id = cell(r, c),
            v = sh.cells[id] || "",
            st = sh.styles?.[id];
          if (!v && !st) continue;
          const n = calc(id),
            style = (st?.bold ? 1 : 0) + (st?.shade ? 2 : 0);
          row +=
            '<c r="' +
            id +
            '" s="' +
            style +
            '" ' +
            (typeof n === "number"
              ? 't="n"><f>' +
                xml(normalize(v.slice(1))) +
                "</f><v>" +
                n +
                "</v>"
              : /^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)
                ? 't="n"><v>' + v + "</v>"
                : 't="inlineStr"><is><t xml:space="preserve">' +
                  xml(v) +
                  "</t></is>") +
            "</c>";
        }
        if (row) rows += '<row r="' + (r + 1) + '">' + row + "</row>";
      }
      files["xl/worksheets/sheet" + (i + 1) + ".xml"] =
        '<worksheet xmlns="' +
        ns +
        '"><sheetData>' +
        rows +
        "</sheetData></worksheet>";
    });
    return pack(files, d.sheets.length);
  }
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  for (const s of d.slides) {
    const page = deck.addSlide();
    page.background = { color: s.color.slice(1) };
    if (s.notes) page.addNotes(s.notes);
    if (s.image) {
      const scale = Math.min(5.6 / s.image.width, 4.5 / s.image.height);
      const w = s.image.width * scale,
        h = s.image.height * scale;
      page.addImage({
        data: s.image.src,
        x: 9.8 - w / 2,
        y: 4.5 - h / 2,
        w,
        h,
      });
    }
    const text = {
      color: (s.ink || "#ffffff").slice(1),
      align: s.center ? "center" : "left",
    };
    page.addText(s.title, {
      x: 0.8,
      y: 0.65,
      w: 11.7,
      h: 1.45,
      fontSize: 34,
      bold: true,
      ...text,
      fit: "shrink",
    });
    page.addText(s.body, {
      x: 0.8,
      y: 2.35,
      w: s.image ? 5.85 : 11.7,
      h: 4.45,
      fontSize: 23,
      ...text,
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
  let sheet = d;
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
    sheet.rows = Math.max(sheet.rows, r + 1);
    sheet.cols = Math.max(sheet.cols, c + 1);
    if (v) sheet.cells[cell(r, c)] = v;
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
        !/^(?:word|ppt)\/media\/[\w.-]+\.(?:png|jpe?g)$/i.test(entry.name) &&
        !/^(word\/(?:_rels\/)?document|xl\/(sharedStrings|styles|workbook|_rels\/workbook|worksheets\/sheet\d+)|ppt\/(?:slides\/(?:_rels\/)?slide\d+|notesSlides\/notesSlide\d+|(?:_rels\/)?presentation))\.xml(?:\.rels)?$/.test(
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
  const relNamespace = prefix + "officeDocument/2006/relationships";
  function relationships(path) {
    const split = path.lastIndexOf("/") + 1,
      rel = path.slice(0, split) + "_rels/" + path.slice(split) + ".rels";
    const map = new Map();
    if (files[rel])
      for (const r of all(read(rel), "Relationship")) {
        const dest = r.getAttribute("Target") || "";
        if (!dest || r.getAttribute("TargetMode") === "External") continue;
        const url = new URL(dest, "https://package.invalid/" + path);
        if (url.origin === "https://package.invalid")
          map.set(r.getAttribute("Id"), url.pathname.slice(1));
      }
    return map;
  }
  const photos = new Map();
  async function pictures(doc, rels) {
    const result = new Map();
    for (const node of all(doc, "blip")) {
      const key = rels.get(node.getAttributeNS(relNamespace, "embed"));
      if (!key || !files[key] || !key.includes("/media/")) continue;
      if (!photos.has(key)) {
        if (photos.size >= 40) throw Error("До 40 изображений при импорте");
        photos.set(key, await photo(new Blob([files[key]])));
      }
      result.set(node, photos.get(key));
    }
    return result;
  }
  if (ext === "docx") {
    const path = "word/document.xml",
      doc = read(path);
    d.rich = readWord(doc, all, await pictures(doc, relationships(path)));
  }
  if (ext === "xlsx") {
    const shared = files["xl/sharedStrings.xml"]
      ? all(read("xl/sharedStrings.xml"), "si").map(text)
      : [];
    d.sheets = [];
    const fonts = files["xl/styles.xml"] ? read("xl/styles.xml") : null;
    const formats = fonts ? all(fonts, "cellXfs")[0]?.children : [];
    const rels = all(read("xl/_rels/workbook.xml.rels"), "Relationship");
    for (const node of all(read("xl/workbook.xml"), "sheet")) {
      if (d.sheets.length >= 20) throw Error("Лимит книги — 20 листов");
      const rel = node.getAttributeNS(
        prefix + "officeDocument/2006/relationships",
        "id",
      );
      const target =
        rels
          .find((r) => r.getAttribute("Id") === rel)
          ?.getAttribute("Target") || "";
      const path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
      sheet = {
        name: node.getAttribute("name"),
        rows: 30,
        cols: 8,
        cells: {},
        styles: {},
      };
      d.sheets.push(sheet);
      for (const c of all(read(path), "c")) {
        const style = formats?.[c.getAttribute("s")];
        if (style) {
          const font = all(fonts, "font")[+style.getAttribute("fontId")];
          sheet.styles[c.getAttribute("r")] = {
            bold: !!font && !!all(font, "b").length,
            shade: +style.getAttribute("fillId") > 1,
          };
        }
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
    if (!d.sheets.length) throw Error("Нет листов");
  }
  if (ext === "pptx") {
    const root = "ppt/presentation.xml",
      links = relationships(root);
    const paths = all(read(root), "sldId").map((node) =>
      links.get(node.getAttributeNS(relNamespace, "id")),
    );
    d.slides = [];
    for (const path of paths) {
      const slide = read(path),
        rels = relationships(path);
      const shapes = all(slide, "sp").map((shape) =>
        all(shape, "p").map(text).join("\n"),
      );
      const [title, ...body] = shapes;
      const bg = all(slide, "bg")[0],
        rgb = bg && all(bg, "srgbClr")[0]?.getAttribute("val");
      const extras = [...rels.values()].find((x) =>
        x.startsWith("ppt/notesSlides/"),
      );
      let notes = "";
      if (extras && files[extras]) {
        const shape = all(read(extras), "sp").find(
          (node) => all(node, "ph")[0]?.getAttribute("type") === "body",
        );
        if (shape) notes = all(shape, "p").map(text).join("\n");
      }
      const image = (await pictures(slide, rels)).values().next().value;
      const titleShape = all(slide, "sp")[0],
        ink = titleShape && all(titleShape, "srgbClr")[0]?.getAttribute("val");
      const center =
        titleShape && all(titleShape, "pPr")[0]?.getAttribute("algn") === "ctr";
      d.slides.push({
        title: title || "",
        body: body.join("\n"),
        notes,
        image,
        center,
        ink: /^[a-f0-9]{6}$/i.test(ink) ? "#" + ink : "#ffffff",
        color: /^[a-f0-9]{6}$/i.test(rgb) ? "#" + rgb : "#4656ba",
      });
    }
    if (!d.slides.length) throw Error("Не найдено слайдов");
  }
  return d;
}
