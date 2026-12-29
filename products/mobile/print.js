import { jsPDF } from "jspdf";
import normal from "./fonts/LiberationSans-Regular.ttf";
import bold from "./fonts/LiberationSans-Bold.ttf";
import italic from "./fonts/LiberationSans-Italic.ttf";
import bolditalic from "./fonts/LiberationSans-BoldItalic.ttf";
import { calculator, cell, rc } from "./formulas";
function pdf(d) {
  const format = d.paper === "a3" ? "a3" : d.paper || "a4";
  const p = new jsPDF({
    unit: "pt",
    format,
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
  function drawWatermark() {
    if (!d.watermark) return;
    p.saveGraphicsState?.();
    p.setFont("Luma", "bold")
      .setFontSize(Math.min(w, h) * 0.11)
      .setTextColor("#dcdcdc");
    p.text(String(d.watermark), w / 2, h / 2, {
      align: "center",
      angle: 35,
    });
    p.restoreGraphicsState?.();
  }
  function next() {
    if (page) p.addPage();
    col = 0;
    y = m;
    page++;
    drawWatermark();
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
      const scale = Math.min(cw / (a.width || 300), (h - 2 * m) / (a.height || 200), 1),
        dh = (a.height || 200) * scale;
      room(dh);
      p.addImage(a.src, x(), y, (a.width || 300) * scale, dh);
      y += dh + 4;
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
          bg: cell.attrs?.bg || (style === "bold" ? "#e7efff" : "#ffffff"),
          lines: p.splitTextToSize(text(cell), Math.max(5, width - 8)),
        };
      });
      const max = Math.max(1, ...cells.map((c) => c.lines.length));
      const pageRows = Math.max(1, Math.floor((h - 2 * m - 8) / 13));
      for (let start = 0; start < max; start += pageRows) {
        const height = Math.min(pageRows, max - start) * 13 + 8;
        room(height);
        let px = x();
        for (const { width, style, bg, lines } of cells) {
          p.setFillColor(bg)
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
      if (a.border) p.setDrawColor("#555555").rect(tx, y, limit, height);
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
  if (d.notes?.length) {
    const fnHeight = d.notes.length * 14 + 24;
    const footerRuleY = Math.max(y + 16, h - m - fnHeight);
    if (footerRuleY + fnHeight > h - m + 8) next();
    const ry = Math.max(y + 16, h - m - fnHeight);
    p.setDrawColor("#888888").line(m, ry, m + Math.min(200, cw * 0.45), ry);
    y = ry + 12;
    p.setFont("Luma", "normal").setFontSize(9.5).setTextColor("#333333");
    for (const [i, text] of d.notes.entries()) {
      const lines = p.splitTextToSize("[" + (i + 1) + "] " + text, cw);
      room(lines.length * 12);
      p.text(lines, m, y);
      y += lines.length * 12;
    }
  }
  return p.output("blob");
}
export function sheetPDF(d, sheets, display) {
  const first = sheets[0] || {};
  const p = pdf({
    paper: first.paper || "a4",
    landscape: first.landscape ?? true,
  });
  const pw = p.internal.pageSize.width;
  const ph = p.internal.pageSize.height;
  const margin = 24;
  const availW = pw - margin * 2;
  const availH = ph - margin * 2 - 22;
  let pages = 0;
  for (const sh of sheets) {
    let r0 = 0,
      c0 = 0,
      r1 = 0,
      c1 = 0;
    if (sh.printArea) {
      [r0, c0] = rc(sh.printArea[0]);
      [r1, c1] = rc(sh.printArea[1]);
    } else {
      for (const k of Object.keys(sh.cells || {})) {
        const [r, c] = rc(k);
        r1 = Math.max(r, r1);
        c1 = Math.max(c, c1);
      }
    }
    const calc = calculator(sh.cells || {}, d.sheets, d.definedNames);
    const colCount = Math.max(1, c1 - c0 + 1);
    const rowCount = Math.max(1, r1 - r0 + 1);
    if (colCount * rowCount > 250000)
      throw Error("Выберите область печати до 300 страниц");
    // Measure proportional widths from real cell content
    p.setFont("Luma", "normal").setFontSize(9);
    const colWidths = [];
    for (let j = c0; j <= c1; j++) {
      let maxW = 48;
      for (let i = r0; i <= Math.min(r1, r0 + 80); i++) {
        const txt = String(display(calc(cell(i, j)), sh.styles?.[cell(i, j)] || {}) ?? "");
        const tw = Math.min(220, p.getTextWidth(txt) + 12);
        if (tw > maxW) maxW = tw;
      }
      colWidths.push(maxW);
    }
    const colSlices = [];
    if (sh.fitToWidth && colCount <= 20) {
      const sum = colWidths.reduce((a, b) => a + b, 0) || 1;
      const scale = Math.min(1, availW / sum);
      colSlices.push({
        from: c0,
        to: c1,
        widths: colWidths.map((w) => w * scale),
        fontSize: Math.max(6.5, Math.min(9.5, 9.5 * scale)),
      });
    } else {
      let cur = [],
        sum = 0,
        start = c0;
      for (let idx = 0; idx < colWidths.length; idx++) {
        const cw = Math.min(availW, colWidths[idx]);
        if (cur.length && sum + cw > availW) {
          colSlices.push({ from: start, to: c0 + idx - 1, widths: cur, fontSize: 9.5 });
          start = c0 + idx;
          cur = [];
          sum = 0;
        }
        cur.push(cw);
        sum += cw;
      }
      if (cur.length)
        colSlices.push({ from: start, to: c1, widths: cur, fontSize: 9.5 });
    }
    if (colSlices.length * Math.ceil(rowCount / 25) > 300)
      throw Error("Выберите область печати до 300 страниц");
    for (const slice of colSlices) {
      let r = r0;
      while (r <= r1) {
        if (pages++) p.addPage();
        p.setFont("Luma", "bold").setFontSize(11).setTextColor("#217346");
        p.text(sh.name + " · стр. " + pages, margin, margin + 10);
        let y = margin + 20;
        const fs = slice.fontSize;
        while (r <= r1) {
          p.setFont("Luma", "normal").setFontSize(fs);
          const wrapped = [];
          let rowH = Math.max(16, fs * 1.75);
          for (let j = slice.from; j <= slice.to; j++) {
            const k = cell(r, j);
            const st = sh.styles?.[k] || {};
            const txt = String(display(calc(k), st) ?? "");
            const cw = slice.widths[j - slice.from];
            p.setFont("Luma", st.bold ? "bold" : "normal").setFontSize(fs);
            const lines = p.splitTextToSize(txt, Math.max(8, cw - 6));
            wrapped.push({ k, st, cw, lines: lines.slice(0, 6) });
            rowH = Math.max(rowH, Math.min(6, lines.length) * (fs * 1.25) + 6);
          }
          if (y + rowH > margin + 20 + availH && y > margin + 20) break;
          let x = margin;
          for (const { st, cw, lines } of wrapped) {
            p.setDrawColor("#c0c6ce")
              .setFillColor(st.fill || "#ffffff")
              .rect(x, y, cw, rowH, "FD");
            p.setFont("Luma", st.bold ? "bold" : "normal")
              .setFontSize(fs)
              .setTextColor(st.color || "#161616");
            p.text(lines, x + 3, y + fs + 2, { lineHeightFactor: 1.2 });
            x += cw;
          }
          y += rowH;
          r++;
        }
        // Compact vector chart summary at the bottom of the last page if space permits
        if (r > r1 && sh.charts?.length && y + 84 < ph - margin) {
          const ch = sh.charts[0];
          const ser = ch.series?.[0] || { col: ch.col };
          if (ser?.col) {
            const bars = [];
            for (let ri = ch.start; ri <= Math.min(ch.end, ch.start + 16); ri++) {
              const v = Number(calc(ser.col + ri));
              if (Number.isFinite(v)) bars.push({ lbl: String(ri), v });
            }
            if (bars.length) {
              const maxV = Math.max(1, ...bars.map((b) => Math.abs(b.v)));
              p.setFont("Luma", "bold").setFontSize(9).setTextColor("#1e293b");
              p.text(ch.title || "Диаграмма", margin, y + 14);
              const bw = Math.min(34, (availW - 20) / bars.length);
              bars.forEach((b, idx) => {
                const bh = (Math.abs(b.v) / maxV) * 52;
                p.setFillColor("#217346").rect(margin + idx * bw, y + 72 - bh, Math.max(4, bw - 4), bh, "F");
              });
            }
          }
        }
        if (sh.signature) p.addImage(sh.signature.src, pw - 135, ph - 62, 110, 40);
      }
    }
  }
  return p.output("blob");
}
