import { jsPDF } from "jspdf";
import normal from "./fonts/LiberationSans-Regular.ttf";
import bold from "./fonts/LiberationSans-Bold.ttf";
import italic from "./fonts/LiberationSans-Italic.ttf";
import bolditalic from "./fonts/LiberationSans-BoldItalic.ttf";
import { calculator, cell, rc } from "./formulas";
function pdf(d) {
  const p = new jsPDF({
    unit: "pt",
    format: d.paper || "a4",
    orientation: d.landscape ? "l" : "p",
    compress: true,
    putOnlyUsedFonts: true,
  });
  for (const [style, bytes] of Object.entries({
    normal,
    bold,
    italic,
    bolditalic,
  })) {
    const name = style + ".ttf";
    p.addFileToVFS(name, bytes);
    p.addFont(name, "Luma", style);
  }
  return p.setFont("Luma", "normal");
}
export function wordPDF(d) {
  const p = pdf(d),
    w = p.internal.pageSize.width,
    h = p.internal.pageSize.height,
    m = ((d.margin || 20) * 72) / 25.4;
  const cols = d.columns || 1,
    cw = (w - 2 * m + 14) / cols - 14;
  let col = 0,
    y = m,
    page = 0;
  function next() {
    if (page) p.addPage();
    col = 0;
    y = m;
    page++;
    const variant = page === 1 ? "first" : page % 2 ? "odd" : "even";
    p.setFont("Luma", "normal").setFontSize(10).setTextColor("#404040");
    p.text(d[variant + "Header"] || d.header || "", m, m * 0.65);
    p.text(
      (d[variant + "Footer"] || d.footer || "") + (d.pages ? "   " + page : ""),
      m,
      h - m * 0.45,
    );
  }
  next();
  function room(height) {
    if (y + height > h - m) {
      if (++col >= cols) next();
      else y = m;
    }
  }
  const x = () => m + (cw + 14) * col;
  function block(n) {
    const a = n.attrs || {},
      nodes = n.content || [];
    if (n.type === "horizontalRule") return next();
    if (n.type === "image") {
      const scale = Math.min(cw / a.width, (h - 2 * m) / a.height, 1),
        dh = a.height * scale;
      room(dh);
      p.addImage(a.src, x(), y, a.width * scale, dh);
      y += dh;
      return;
    }
    if (n.type === "tableRow") {
      const text = (node) =>
        node.text ||
        node.content?.map(text).join(node.type === "tableCell" ? "\n" : "") ||
        "";
      const span = (cell) => cell.attrs?.colspan || 1;
      const columns = nodes.reduce((k, c) => k + span(c), 0);
      const cells = nodes.map((cell) => {
        const width = (cw * span(cell)) / columns;
        const style = cell.type === "tableHeader" ? "bold" : "normal";
        p.setFont("Luma", style).setFontSize(10);
        return {
          width,
          style,
          lines: p.splitTextToSize(text(cell), Math.max(5, width - 8)),
        };
      });
      const max = Math.max(1, ...cells.map((c) => c.lines.length));
      const pageRows = Math.max(1, Math.floor((h - 2 * m - 8) / 13));
      for (let start = 0; start < max; start += pageRows) {
        const height = Math.min(pageRows, max - start) * 13 + 8;
        room(height);
        let px = x();
        for (const { width, style, lines } of cells) {
          p.setFillColor(style === "bold" ? "#e7efff" : "#ffffff")
            .setDrawColor("#9faec2")
            .rect(px, y, width, height, "FD");
          p.setFont("Luma", style).setTextColor("#161616").setFontSize(10);
          p.text(lines.slice(start, start + pageRows), px + 4, y + 14, {
            lineHeightFactor: 1.3,
          });
          px += width;
        }
        y += height;
      }
      return;
    }
    if (!["paragraph", "heading", "codeBlock"].includes(n.type))
      return nodes.forEach(block);
    const left = +a.left || 0,
      limit = Math.max(20, cw - left - (+a.right || 0)),
      fontSize = n.type === "heading" ? 24 - a.level * 2 : 13;
    let runs = [],
      offset = +a.indent || 0,
      line = fontSize;
    y += a.before || 0;
    function flush() {
      const height = line * (a.line || d.spacing || 1.5);
      room(height);
      let tx =
        x() +
        left +
        (a.textAlign === "center"
          ? (limit - offset) / 2
          : a.textAlign === "right"
            ? limit - offset
            : 0);
      if (a.bg) p.setFillColor(a.bg).rect(tx, y, limit, height, "F");
      if (a.border) p.rect(tx, y, limit, height);
      for (const { style, size, text, width, pos, marks, ts } of runs) {
        const px = tx + pos,
          py =
            y +
            line +
            (ts.vertical === "super"
              ? -0.35
              : ts.vertical === "sub"
                ? 0.2
                : 0) *
              size;
        if (marks.highlight)
          p.setFillColor(marks.highlight.color || "#ffff00").rect(
            px,
            py - size,
            width,
            size * 1.2,
            "F",
          );
        p.setFont("Luma", style)
          .setFontSize(size)
          .setTextColor(ts.color || "#161616")
          .text(text, px, py);
        if (marks.link?.href && /^(https?:|mailto:)/i.test(marks.link.href)) {
          p.link(px, py - size, width, size * 1.2, { url: marks.link.href });
        }
        if (marks.underline || marks.link)
          p.line(px, py + 1, px + width, py + 1);
        if (marks.strike)
          p.line(px, py - 0.3 * size, px + width, py - 0.3 * size);
      }
      y += height;
      runs = [];
      offset = 0;
      line = fontSize;
    }
    for (const t of nodes) {
      if (t.type === "hardBreak") {
        flush();
        continue;
      }
      const marks = Object.fromEntries(
          (t.marks || []).map((m) => [m.type, m.attrs || {}]),
        ),
        ts = marks.textStyle || {},
        size = parseFloat(ts.fontSize) || fontSize,
        style =
          (n.type === "heading" || marks.bold ? "bold" : "") +
            (marks.italic ? "italic" : "") || "normal";
      for (const token of (t.text || "").split(/(\s+)/)) {
        if (!token) continue;
        p.setFont("Luma", style).setFontSize(size);
        const chunks =
          p.getTextWidth(token) > limit
            ? p.splitTextToSize(token, limit)
            : [token];
        for (const text of chunks) {
          const width = p.getTextWidth(text);
          if (offset + width > limit && runs.length) flush();
          runs.push({ style, size, text, width, pos: offset, marks, ts });
          line = Math.max(line, size);
          offset += width;
        }
      }
    }
    flush();
    y += a.after ?? 4;
  }
  block(d.rich);
  for (const [i, text] of (d.notes || []).entries())
    block({
      type: "paragraph",
      content: [{ text: "[" + (i + 1) + "] " + text }],
    });
  return p.output("blob");
}
export function sheetPDF(d, sheets, display) {
  const p = pdf({ landscape: true });
  let pages = 0;
  for (const sh of sheets) {
    let r0 = 0,
      c0 = 0,
      r1 = 0,
      c1 = 0;
    if (sh.printArea) {
      [r0, c0] = rc(sh.printArea[0]);
      [r1, c1] = rc(sh.printArea[1]);
    } else
      for (const k of Object.keys(sh.cells)) {
        const [r, c] = rc(k);
        r1 = Math.max(r, r1);
        c1 = Math.max(c, c1);
      }
    const calc = calculator(sh.cells, d.sheets);
    if (Math.ceil((r1 - r0 + 1) / 25) * Math.ceil((c1 - c0 + 1) / 8) > 300)
      throw Error("Выберите область печати до 300 страниц");
    for (let r = r0; r <= r1; r += 25)
      for (let c = c0; c <= c1; c += 8) {
        if (pages++) p.addPage();
        p.setFontSize(12).text(sh.name + " · " + pages, 25, 28);
        for (let i = r; i <= Math.min(r1, r + 24); i++)
          for (let j = c; j <= Math.min(c1, c + 7); j++) {
            const k = cell(i, j),
              st = sh.styles?.[k] || {},
              x = 25 + 99 * (j - c),
              y = 38 + 20 * (i - r);
            p.setDrawColor("#c0c6ce")
              .setFillColor(st.fill || "#ffffff")
              .rect(x, y, 99, 20, "FD");
            p.setFont("Luma", st.bold ? "bold" : "normal")
              .setFontSize(10)
              .setTextColor(st.color || "#161616");
            p.text(
              p.splitTextToSize(String(display(calc(k), st)), 92)[0] || "",
              x + 3,
              y + 14,
            );
          }
        if (sh.signature) p.addImage(sh.signature.src, 675, 542, 110, 40);
      }
  }
  return p.output("blob");
}
