import { boxes, layouts, animations, transitions } from "./slide-layout";
import { chartTypes, writeCharts, readCharts } from "./charts";
import {
  writeNotes,
  noteTypes,
  printRanges,
  workbookStyles,
  parseStyles,
  sheetParts,
  readParts,
  writeColsXML,
  readSheetDims,
} from "./workbook-xml";
import { legacyOffice } from "./office-extra";
import { photo } from "./common";
import { readWord, wordBlob } from "./word";
import { calculator, cell, normalize, rc, maxCols, maxRows } from "./formulas";
import { decodeCSVText, csvRows } from "./cells";
export { decodeCSVText, csvRows };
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
    chartTypes(files) +
    noteTypes(files) +
    "</Types>";
  for (const [path, s] of Object.entries(files))
    data[path] = strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s,
    );
  return new Blob([zipSync(data)], { type: mime("xlsx") });
}
export async function officeBlob(d) {
  if (
    d.source &&
    !d.edited &&
    d.source.name
      .toLowerCase()
      .endsWith(
        { doc: ".docx", sheet: ".xlsx", slides: ".pptx", pdf: ".pdf" }[d.type],
      )
  )
    return d.source;
  if (d.type === "doc") return wordBlob(d);
  if (d.type === "sheet") {
    const ns = prefix + "spreadsheetml/2006/main",
      files = {};
    const styles = workbookStyles(ns);
    const chartCounter = { n: 0 };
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
      "</sheets>" +
      printRanges(d.sheets, d.definedNames) +
      "</workbook>";
    d.sheets.forEach((sh, i) => {
      const calc = calculator(sh.cells, d.sheets, d.definedNames);
      let rows = "";
      const hidden = new Set(sh.hidden || []);
      const groupLevels = new Map();
      for (const grp of sh.rowGroups || []) {
        for (let r = grp.start; r <= grp.end; r++) {
          groupLevels.set(r, (groupLevels.get(r) || 0) + 1);
          if (grp.collapsed) hidden.add(r);
        }
      }
      const customRowHeights = new Map();
      for (const [rk, rv] of Object.entries(sh.rowHeights || {})) {
        const ri = Number(rk),
          px = Number(rv);
        if (Number.isInteger(ri) && ri >= 0 && Number.isFinite(px) && px > 0)
          customRowHeights.set(ri, px);
      }
      const used = new Map(
        [...new Set([...hidden, ...groupLevels.keys(), ...customRowHeights.keys()])].map((r) => [r, []]),
      );
      for (const id of new Set([
        ...Object.keys(sh.cells),
        ...Object.keys(sh.styles || {}),
      ])) {
        const [r, c] = rc(id);
        if (!used.has(r)) used.set(r, []);
        used.get(r).push(c);
      }
      for (const r of [...used.keys()].sort((a, b) => a - b)) {
        let row = "";
        for (const c of used.get(r).sort((a, b) => a - b)) {
          const id = cell(r, c),
            v = sh.cells[id] || "",
            st = sh.styles?.[id];
          if (!v && !st) continue;
          const n = calc(id),
            style = styles.index(st);
          row +=
            '<c r="' +
            id +
            '" s="' +
            style +
            '" ' +
            (v.startsWith("=")
              ? 't="' +
                (typeof n === "number"
                  ? "n"
                  : typeof n === "boolean"
                    ? "b"
                    : String(n).startsWith("#")
                      ? "e"
                      : "str") +
                '"><f>' +
                xml(normalize(v.slice(1))) +
                "</f><v>" +
                (typeof n === "boolean"
                  ? +n
                  : typeof n === "number"
                    ? n
                    : xml(String(n).startsWith("#") ? "#VALUE!" : n)) +
                "</v>"
              : st?.format !== 49 && /^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)
                ? 't="n"><v>' + v + "</v>"
                : 't="inlineStr"><is><t xml:space="preserve">' +
                  xml(v) +
                  "</t></is>") +
            "</c>";
        }
        const lvl = groupLevels.get(r) || 0;
        const rh = customRowHeights.get(r);
        if (row || hidden.has(r) || lvl || rh)
          rows +=
            '<row r="' +
            (r + 1) +
            '"' +
            (rh
              ? ' ht="' + Math.max(12, rh * 0.75).toFixed(2) + '" customHeight="1"'
              : "") +
            (hidden.has(r) ? ' hidden="1"' : "") +
            (lvl ? ' outlineLevel="' + Math.min(7, lvl) + '"' : "") +
            ">" +
            row +
            "</row>";
      }
      const scales = new Map();
      for (const [k, v] of Object.entries(sh.styles || {}))
        if (v.scale) {
          const key = JSON.stringify(v.scale);
          if (!scales.has(key)) scales.set(key, []);
          scales.get(key).push(k);
        }
      let conditional = "",
        priority = 1;
      for (const [range, ids] of scales) {
        const { min, max } = JSON.parse(range);
        conditional +=
          '<conditionalFormatting sqref="' +
          ids.join(" ") +
          '"><cfRule type="colorScale" priority="' +
          priority++ +
          '"><colorScale><cfvo type="num" val="' +
          min +
          '"/><cfvo type="num" val="' +
          max +
          '"/><color rgb="FFFFAFAF"/><color rgb="FFAEF4D1"/></colorScale></cfRule></conditionalFormatting>';
      }
      const parts = sheetParts(sh);
      const fr =
        sh.freeze && typeof sh.freeze === "object"
          ? { rows: sh.freeze.rows || 0, cols: sh.freeze.cols || 0 }
          : sh.freeze
            ? { rows: 1, cols: 1 }
            : null;
      const paneXML =
        fr && (fr.rows > 0 || fr.cols > 0)
          ? '<sheetViews><sheetView workbookViewId="0"><pane xSplit="' +
            fr.cols +
            '" ySplit="' +
            fr.rows +
            '" topLeftCell="' +
            cell(fr.rows, fr.cols) +
            '" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'
          : "";
      const chartsList = sh.charts?.length
        ? sh.charts
        : sh.chart
          ? [sh.chart]
          : [];
      const tabHex =
        typeof sh.tabColor === "string" &&
        /^#[0-9a-f]{6}$/i.test(sh.tabColor.trim())
          ? sh.tabColor.trim().slice(1).toUpperCase()
          : "";
      const sheetPrXML = tabHex
        ? '<sheetPr><tabColor rgb="FF' + tabHex + '"/></sheetPr>'
        : "";
      files["xl/worksheets/sheet" + (i + 1) + ".xml"] =
        '<worksheet xmlns="' +
        ns +
        '">' +
        sheetPrXML +
        paneXML +
        (sh.cellWidth
          ? '<sheetFormatPr defaultRowHeight="' +
            (sh.rowHeight || 42) * 0.75 +
            '" defaultColWidth="' +
            ((sh.cellWidth - 5) / 7).toFixed(2) +
            '"/>'
          : "") +
        writeColsXML(sh) +
        "<sheetData>" +
        rows +
        "</sheetData>" +
        parts.before +
        conditional +
        parts.after +
        writeCharts(files, i + 1, chartsList, sh, calc, chartCounter) +
        writeNotes(files, i + 1, sh, ns) +
        "</worksheet>";
    });
    files["xl/styles.xml"] = styles.xml();
    return pack(files, d.sheets.length);
  }
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  for (const s of d.slides) {
    const page = deck.addSlide();
    page.background = { color: s.color.slice(1) };
    if (s.notes) page.addNotes(s.notes);
    const [title, body, photo] = boxes(s);
    if (s.image) {
      const [px, py, pw, ph] = photo;
      const scale = Math.min(pw / s.image.width, ph / s.image.height);
      const w = s.image.width * scale,
        h = s.image.height * scale;
      page.addImage({
        data: s.image.src,
        x: px + (pw - w) / 2,
        y: py + (ph - h) / 2,
        w,
        h,
      });
    }
    for (const [key, [x, y, w, h]] of [
      ["title", title],
      ["body", body],
    ]) {
      page.addText(s[key], {
        x,
        y,
        w,
        h,
        margin: 0,
        objectName:
          key === "title"
            ? "Luma-title-" +
              (s.layout || "standard") +
              "-" +
              (s.animation || "none")
            : "Luma-body",
        fontSize: s[key + "Size"] || (key === "title" ? 34 : 23),
        fontFace: s.family || "Calibri",
        bold: s[key + "Bold"] ?? key === "title",
        italic: !!s[key + "Italic"],
        underline: s[key + "Underline"] ? { style: "sng" } : undefined,
        color: (s.ink || "#ffffff").slice(1),
        align: s.center ? "center" : "left",
        valign: key === "title" ? "middle" : "top",
        fit: "shrink",
      });
    }
    for (const o of s.objects || []) {
      const ox = (o.x * 40) / 3,
        oy = o.y * 7.5,
        ow = (o.w * 40) / 3,
        oh = o.h * 7.5;
      if (o.type === "table" && o.rows?.length) {
        const hdrBg = (o.color || "#b7472a").replace(/^#/, "");
        page.addTable(
          o.rows.map((row, ri) =>
            row.map((cellTxt) => ({
              text: String(cellTxt),
              options:
                ri === 0
                  ? { bold: true, fill: { color: hdrBg }, color: "FFFFFF" }
                  : { fill: { color: ri % 2 ? "FFFFFF" : "F4F4F5" }, color: "1E293B" },
            })),
          ),
          { x: ox, y: oy, w: ow, h: oh, fontSize: 13, border: { pt: 1, color: "CBD5E1" } },
        );
        continue;
      }
      if (o.type === "chart" && o.data?.length) {
        const cType =
          o.chartType === "pie"
            ? deck.ChartType.pie
            : o.chartType === "line"
              ? deck.ChartType.line
              : deck.ChartType.bar;
        page.addChart(
          cType,
          [
            {
              name: o.title || "Ряд 1",
              labels: o.data.map((pt) => String(pt.label)),
              values: o.data.map((pt) => Number(pt.value) || 0),
            },
          ],
          {
            x: ox,
            y: oy,
            w: ow,
            h: oh,
            showTitle: !!o.title,
            title: o.title || "",
          },
        );
        continue;
      }
      const shapeMap = {
        label: "rect",
        callout: "wedgeRoundRectCallout",
        star5: "star5",
        line: "line",
      };
      const options = {
        x: ox,
        y: oy,
        w: ow,
        h: oh,
        rotate: o.rotation || 0,
        transparency: 100 - (o.alpha ?? 1) * 100,
        objectName: "Luma-" + o.type,
      };
      page.addText(o.text || "", {
        ...options,
        shape: shapeMap[o.type] || o.type,
        fill:
          o.type === "label" || o.type === "line"
            ? { transparency: 100 }
            : { color: (o.color || "#38bd9a").replace(/^#/, "") },
        line:
          o.type === "line"
            ? { color: (o.color || "#38bd9a").replace(/^#/, ""), width: 3 }
            : undefined,
        color:
          o.type === "label"
            ? (o.color || "#ffffff").replace(/^#/, "")
            : "FFFFFF",
        align: "center",
        valign: "middle",
        fontSize: 19,
        fit: "shrink",
        margin: 0,
      });
    }
    if (d.master?.footer || d.master?.showNumbers) {
      const idx = d.slides.indexOf(s) + 1;
      const ft = [d.master.footer, d.master.showNumbers ? `${idx} / ${d.slides.length}` : ""]
        .filter(Boolean)
        .join("   ·   ");
      page.addText(ft, {
        x: 0.5,
        y: 7.05,
        w: 12.33,
        h: 0.35,
        fontSize: 10,
        color: (s.ink || "#ffffff").replace(/^#/, ""),
        align: "right",
        objectName: "Luma-footer",
      });
    }
    if (s.drawing)
      page.addImage({
        objectName: "Luma-ink",
        data: s.drawing.src,
        x: 0,
        y: 0,
        w: 40 / 3,
        h: 7.5,
      });
  }
  let bytes = new Uint8Array(
    await deck.write({ outputType: "arraybuffer", compression: true }),
  );
  // PptxGenJS does not expose slide transition timing.
  if (
    d.slides.some((s) => s.seconds || (s.transition && s.transition !== "none"))
  ) {
    const files = unzipSync(bytes);
    const kinds = {
      fade: "<p:fade/>",
      push: '<p:push dir="l"/>',
      wipe: '<p:wipe dir="r"/>',
      split: '<p:split orient="vert" dir="out"/>',
    };
    d.slides.forEach((s, i) => {
      const effect = kinds[s.transition] || "";
      const advance = s.seconds
        ? ' advTm="' + Math.round(1000 * s.seconds) + '"'
        : "";
      if (!advance && !effect) return;
      const path = "ppt/slides/slide" + (i + 1) + ".xml";
      files[path] = strToU8(
        strFromU8(files[path]).replace(
          "</p:sld>",
          '<p:transition spd="fast" advClick="1"' +
            advance +
            ">" +
            effect +
            "</p:transition></p:sld>",
        ),
      );
    });
    bytes = zipSync(files, { level: 3 });
  }
  return new Blob([bytes], { type: mime("pptx") });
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
export async function importOffice(file, options = {}) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (file.size > 64 * 1024 * 1024) throw Error("Лимит импорта — 64 МиБ");
  const d = ["ppt", "pptx"].includes(ext)
    ? blank.slides()
    : ["csv", "xls", "xlsx"].includes(ext)
      ? blank.sheet()
      : blank.doc();
  d.title = file.name.replace(/\.[^.]+$/, "");
  d.source = new File([await file.arrayBuffer()], file.name, {
    type: file.type,
  });
  file = d.source;
  if (ext === "pdf") return { ...d, type: "pdf" };
  if (["doc", "rtf", "odt", "xls", "ppt"].includes(ext))
    return legacyOffice(ext, new Uint8Array(await file.arrayBuffer()), d);
  let sheet = d;
  function set(r, c, v) {
    if (
      !Number.isInteger(r) ||
      !Number.isInteger(c) ||
      r < 0 ||
      c < 0 ||
      r >= maxRows ||
      c >= maxCols
    )
      throw Error("Адрес вне диапазона A1–XFD1048576");
    sheet.rows = Math.max(sheet.rows, r + 1);
    sheet.cols = Math.max(sheet.cols, c + 1);
    if (v) sheet.cells[cell(r, c)] = v;
  }
  if (ext === "csv") {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = decodeCSVText(bytes, options.encoding || "auto");
    csvRows(text).forEach((row, r) => row.forEach((v, c) => set(r, c, v)));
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
        !/^(word\/(?:(?:_rels\/)?document|comments|footnotes|(?:header|footer)\d+)|xl\/(sharedStrings|(?:comments\/)?comments\d+|styles|workbook|_rels\/workbook|worksheets\/(?:_rels\/)?sheet\d+|charts\/chart\d+|drawings\/(?:_rels\/)?drawing\d+)|ppt\/(?:slides\/(?:_rels\/)?slide\d+|notesSlides\/notesSlide\d+|(?:_rels\/)?presentation))\.xml(?:\.rels)?$/.test(
          entry.name,
        )
      )
        return false;
      total += entry.originalSize;
      if (total > 192 * 1024 * 1024) throw Error("Слишком большой документ");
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
    const rels = relationships(path);
    const links = new Map();
    const linkFile = "word/_rels/document.xml.rels";
    if (files[linkFile])
      for (const rel of all(read(linkFile), "Relationship")) {
        if (
          rel.getAttribute("Type")?.endsWith("/hyperlink") &&
          rel.getAttribute("TargetMode") === "External"
        )
          links.set(rel.getAttribute("Id"), rel.getAttribute("Target"));
      }
    const notes = new Map();
    if (files["word/footnotes.xml"])
      for (const n of all(read("word/footnotes.xml"), "footnote")) {
        const id = n.getAttributeNS(n.namespaceURI, "id");
        if (+id > 0) notes.set(id, (d.notes ??= []).push(text(n)));
      }
    if (files["word/comments.xml"]) {
      const anchors = new Map();
      for (const p of all(doc, "p"))
        for (const n of all(p, "commentRangeStart"))
          anchors.set(n.getAttributeNS(n.namespaceURI, "id"), text(p));
      d.comments = all(read("word/comments.xml"), "comment").map((n) => ({
        quote: anchors.get(n.getAttributeNS(n.namespaceURI, "id")) || "",
        text: text(n),
      }));
    }
    const inlinePictures = await pictures(doc, rels);
    d.rich = readWord(doc, all, inlinePictures, notes, false, links);
    if (all(doc, "ins").length || all(doc, "del").length)
      d.revision = readWord(doc, all, inlinePictures, notes, true, links);
    // Luma has one page style per document. Read the default section only.
    const section = all(doc, "sectPr").at(-1);
    if (section) {
      const ns = section.namespaceURI;
      for (const kind of ["header", "footer"]) {
        const ref = all(section, kind + "Reference").find(
          (el) => el.getAttributeNS(ns, "type") === "default",
        );
        if (!ref) continue;
        const part = rels.get(ref.getAttributeNS(relNamespace, "id"));
        if (!part || !files[part]) continue;
        const body = read(part);
        d[kind] = text(body).trimEnd();
        if (kind === "footer")
          d.pages =
            all(body, "instrText").some((el) =>
              /\bPAGE\b/i.test(el.textContent),
            ) ||
            all(body, "fldSimple").some((el) =>
              /\bPAGE\b/i.test(el.getAttributeNS(ns, "instr")),
            );
      }
      d.columns = Math.max(
        1,
        Math.min(3, +all(section, "cols")[0]?.getAttributeNS(ns, "num") || 1),
      );
      for (const kind of ["header", "footer"])
        for (const ref of all(section, kind + "Reference")) {
          const type = ref.getAttributeNS(ns, "type"),
            part = rels.get(ref.getAttributeNS(relNamespace, "id"));
          if (["first", "even"].includes(type) && files[part])
            d[type + (kind === "header" ? "Header" : "Footer")] = text(
              read(part),
            ).trimEnd();
        }
      const left = all(section, "pgMar")[0]?.getAttributeNS(ns, "left");
      const mm = Math.round((+left * 25.4) / 1440);
      if ([10, 20, 25, 30].includes(mm)) d.margin = mm;
      const line = all(doc, "spacing").find((el) =>
        el.hasAttributeNS(ns, "line"),
      );
      const spacing = Number(line?.getAttributeNS(ns, "line")) / 240;
      if ([1, 1.15, 1.5, 2].includes(spacing)) d.spacing = spacing;
    }
  }
  if (ext === "xlsx") {
    const shared = files["xl/sharedStrings.xml"]
      ? all(read("xl/sharedStrings.xml"), "si").map(text)
      : [];
    d.sheets = [];
    const fonts = files["xl/styles.xml"] ? read("xl/styles.xml") : null;
    const formats = parseStyles(fonts, all);
    const rels = all(read("xl/_rels/workbook.xml.rels"), "Relationship");
    const workbook = read("xl/workbook.xml");
    const userNames = {};
    for (const dn of all(workbook, "definedName")) {
      const nm = dn.getAttribute("name") || "";
      if (nm && !nm.startsWith("_xlnm.") && dn.textContent?.trim())
        userNames[nm] = dn.textContent.trim();
    }
    if (Object.keys(userNames).length) d.definedNames = userNames;
    for (const node of all(workbook, "sheet")) {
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
      const source = read(path);
      const width = +all(source, "sheetFormatPr")[0]?.getAttribute(
        "defaultColWidth",
      );
      if (width > 0)
        sheet.cellWidth = Math.max(
          78,
          Math.min(300, Math.round(width * 7 + 5)),
        );
      const scales = new Map();
      for (const rule of all(source, "conditionalFormatting")) {
        const scale = all(rule, "colorScale")[0];
        if (!scale) continue;
        const points = all(scale, "cfvo")
          .filter((n) => n.getAttribute("type") === "num")
          .map((n) => +n.getAttribute("val"));
        if (points.length === 2 && points.every(Number.isFinite))
          for (const key of rule.getAttribute("sqref").split(/\s+/))
            scales.set(key, { min: points[0], max: points[1] });
      }
      const frozenPane = all(source, "pane").find(
        (x) => x.getAttribute("state") === "frozen",
      );
      if (frozenPane) {
        const fr = Math.max(0, +frozenPane.getAttribute("ySplit") || 0);
        const fc = Math.max(0, +frozenPane.getAttribute("xSplit") || 0);
        sheet.freeze = fr === 1 && fc === 1 ? true : { rows: fr, cols: fc };
      } else {
        sheet.freeze = false;
      }
      for (const c of all(source, "c")) {
        const style = formats?.[c.getAttribute("s")];
        if (style)
          sheet.styles[c.getAttribute("r")] = {
            ...style,
            scale: scales.get(c.getAttribute("r")),
          };
        const [r, col] = rc(c.getAttribute("r"));
        const t = c.getAttribute("t"),
          v = all(c, "v")[0]?.textContent || "",
          formula = all(c, "f")[0]?.textContent;
        set(
          r,
          col,
          formula
            ? "=" + formula
            : t === "s"
              ? shared[+v]
              : t === "inlineStr"
                ? text(c)
                : v,
        );
      }
      const area = all(workbook, "definedName").find(
        (el) =>
          el.getAttribute("name") === "_xlnm.Print_Area" &&
          Number(el.getAttribute("localSheetId")) === d.sheets.length - 1,
      );
      if (area) {
        const coords = area.textContent
          .split("!")
          .at(-1)
          .replaceAll("$", "")
          .split(":");
        try {
          if (coords.length === 2) {
            coords.forEach(rc);
            sheet.printArea = coords;
          }
        } catch {}
      }
      for (const target of relationships(path).values()) {
        if (
          files[target] &&
          /^xl\/(?:comments\/)?comments\d+\.xml$/.test(target)
        )
          for (const note of all(read(target), "comment")) {
            const id = note.getAttribute("ref");
            rc(id);
            (sheet.styles[id] ??= {}).note = text(note);
          }
      }
      const ht = +all(source, "sheetFormatPr")[0]?.getAttribute(
        "defaultRowHeight",
      );
      if (ht > 0)
        sheet.rowHeight = Math.max(32, Math.min(200, Math.round(ht / 0.75)));
      readSheetDims(sheet, source, all, maxRows);
      sheet.hidden = all(source, "row")
        .filter((el) => el.getAttribute("hidden") === "1")
        .map((el) => Number(el.getAttribute("r")) - 1)
        .filter((r) => Number.isInteger(r) && r >= 0 && r < maxRows);
      const outlineRows = all(source, "row")
        .filter((el) => +el.getAttribute("outlineLevel") > 0)
        .map((el) => Number(el.getAttribute("r")) - 1)
        .filter((r) => Number.isInteger(r) && r >= 0 && r < maxRows)
        .sort((a, b) => a - b);
      if (outlineRows.length) {
        const groups = [];
        let s = outlineRows[0],
          e = outlineRows[0];
        for (let idx = 1; idx < outlineRows.length; idx++) {
          if (outlineRows[idx] === e + 1) e = outlineRows[idx];
          else {
            groups.push({ start: s, end: e, collapsed: false });
            s = e = outlineRows[idx];
          }
        }
        groups.push({ start: s, end: e, collapsed: false });
        sheet.rowGroups = groups;
      }
      readParts(sheet, source, all);
      const importedCharts = readCharts(path, files, read, all, relationships);
      if (importedCharts.length) {
        sheet.charts = importedCharts;
        sheet.chart = {
          col: importedCharts[0].series[0].col,
          start: importedCharts[0].start,
          end: importedCharts[0].end,
        };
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
      const objects = [];
      for (const frame of all(slide, "graphicFrame")) {
        const tbl = all(frame, "tbl")[0];
        if (!tbl) continue;
        const off = all(frame, "off")[0],
          extNode = all(frame, "ext")[0];
        const x = off ? Math.max(0, Math.min(0.95, +off.getAttribute("x") / 12192000)) : 0.12;
        const y = off ? Math.max(0, Math.min(0.95, +off.getAttribute("y") / 6858000)) : 0.34;
        const w = extNode ? Math.max(0.1, Math.min(1 - x, +extNode.getAttribute("cx") / 12192000)) : 0.76;
        const h = extNode ? Math.max(0.1, Math.min(1 - y, +extNode.getAttribute("cy") / 6858000)) : 0.42;
        const rows = all(tbl, "tr").map((tr) =>
          all(tr, "tc").map((tc) => text(tc)),
        );
        if (rows.length) {
          const firstFill = all(all(tbl, "tc")[0] || tbl, "srgbClr")[0]?.getAttribute("val");
          objects.push({
            type: "table",
            x,
            y,
            w,
            h,
            rows,
            color: /^[a-f0-9]{6}$/i.test(firstFill || "") ? "#" + firstFill : "#b7472a",
            text: "",
          });
        }
      }
      const shapes = all(slide, "sp")
        .filter((shape) => {
          const name = all(shape, "cNvPr")[0]?.getAttribute("name") || "";
          if (name === "Luma-footer") {
            const ft = text(shape).trim();
            if (ft && !d.master?.footer) {
              const cleaned = ft.replace(/\s*·\s*\d+\s*\/\s*\d+$/, "").trim();
              const hasNum = /\d+\s*\/\s*\d+$/.test(ft);
              d.master = {
                ...(d.master || {}),
                footer: cleaned === ft && hasNum ? "" : cleaned,
                showNumbers: hasNum || !!d.master?.showNumbers,
              };
            }
            return false;
          }
          const kind = name.match(
            /^Luma-(ellipse|rect|label|diamond|triangle|roundRect|rightArrow|star5|callout|line)$/,
          )?.[1];
          const off = all(shape, "off")[0],
            ext = all(shape, "ext")[0];
          if (!kind || !off || !ext) return true;
          const x = +off.getAttribute("x") / 12192000,
            y = +off.getAttribute("y") / 6858000,
            w = +ext.getAttribute("cx") / 12192000,
            h = +ext.getAttribute("cy") / 6858000;
          if (!(
            x >= 0 &&
            y >= 0 &&
            w > 0 &&
            h > 0 &&
            x + w <= 1.001 &&
            y + h <= 1.001
          ))
            return true;
          const rgb = all(shape, "srgbClr")[
            kind === "label" ? all(shape, "srgbClr").length - 1 : 0
          ]?.getAttribute("val");
          objects.push({
            type: kind,
            rotation:
              Number(all(shape, "xfrm")[0]?.getAttribute("rot")) / 60000 || 0,
            alpha: Math.min(
              1,
              Math.max(
                0,
                Number(all(shape, "alpha")[0]?.getAttribute("val") ?? 100000) /
                  100000,
              ),
            ),
            x,
            y,
            w,
            h,
            color: /^[a-f0-9]{6}$/i.test(rgb) ? "#" + rgb : "#4682ba",
            text: text(shape),
          });
          return false;
        })
        .map((shape) => all(shape, "p").map(text).join("\n"));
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
      let image, drawing;
      for (const pic of all(slide, "pic")) {
        if (all(pic, "cNvPr")[0]?.getAttribute("name") === "Luma-ink") {
          const file =
            files[
              rels.get(
                all(pic, "blip")[0]?.getAttributeNS(relNamespace, "embed"),
              )
            ];
          if (file) {
            const bitmap = await createImageBitmap(new Blob([file]));
            const layer = document.createElement("canvas");
            layer.width = 1440;
            layer.height = 810;
            layer.getContext("2d").drawImage(bitmap, 0, 0, 1440, 810);
            bitmap.close();
            drawing = { src: layer.toDataURL(), strokes: [], flat: true };
          }
        } else if (!image)
          image = (await pictures(pic, rels)).values().next().value;
      }
      const titleShape = all(slide, "sp")[0],
        ink = titleShape && all(titleShape, "srgbClr")[0]?.getAttribute("val");
      const center =
        titleShape && all(titleShape, "pPr")[0]?.getAttribute("algn") === "ctr";
      const [heading, content] = all(slide, "sp");
      const props = {};
      const kind =
        heading &&
        all(heading, "cNvPr")[0]
          ?.getAttribute("name")
          ?.match(/^Luma-title-(\w+)-(\w+)$/);
      if (kind) {
        if (Object.hasOwn(layouts, kind[1])) props.layout = kind[1];
        if (Object.hasOwn(animations, kind[2])) props.animation = kind[2];
      }
      for (const [key, node] of [
        ["title", heading],
        ["body", content],
      ]) {
        if (!node) continue;
        const fmt = all(node, "rPr")[0] || all(node, "endParaRPr")[0];
        if (!fmt) continue;
        const size = Number(fmt.getAttribute("sz")) / 100;
        if (size >= 8 && size <= 96) props[key + "Size"] = size;
        for (const [attr, suffix] of [
          ["b", "Bold"],
          ["i", "Italic"],
          ["u", "Underline"],
        ]) {
          if (fmt.hasAttribute(attr) || kind)
            props[key + suffix] = ["1", "true", "sng"].includes(
              fmt.getAttribute(attr),
            );
        }
        const family = all(fmt, "latin")[0]?.getAttribute("typeface");
        if (/^[\w -]{1,60}$/.test(family || "")) props.family = family;
      }
      const advance = all(slide, "transition")[0];
      if (advance) {
        const effect = advance.firstElementChild?.localName;
        if (Object.hasOwn(transitions, effect)) props.transition = effect;
        props.seconds = Math.max(
          0,
          Math.min(3600, Number(advance.getAttribute("advTm")) / 1000 || 0),
        );
      }
      d.slides.push({
        ...props,
        title: title || "",
        body: body.join("\n"),
        notes,
        objects,
        drawing,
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
