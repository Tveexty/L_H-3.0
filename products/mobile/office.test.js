import test from "node:test";
import assert from "node:assert/strict";
import { calculator } from "./formulas.js";
import { writeCharts, readCharts } from "./charts.js";
import { computePivotMatrix, decodeCSVText, csvRows } from "./cells.js";
import { diffHunks, applyHunkDecision } from "./revisions.js";
import { readParts, writeColsXML, readSheetDims } from "./workbook-xml.js";

// Lightweight XML helper compatible with readCharts(path, files, read, all, relations)
function parseMiniXml(xmlText) {
  const tokens = xmlText.match(/<\/?[a-zA-Z0-9:_-]+(?:\s+[^<>]*)?\/?>|[^<]+/g) || [];
  const root = { tag: "#doc", attrs: {}, children: [], text: "" };
  const stack = [root];
  for (const tok of tokens) {
    if (tok.startsWith("<?") || tok.startsWith("<!")) continue;
    if (tok.startsWith("</")) {
      stack.pop();
    } else if (tok.startsWith("<")) {
      const selfClose = tok.endsWith("/>");
      const inner = tok.slice(1, selfClose ? -2 : -1).trim();
      const sp = inner.search(/\s/);
      const tag = sp === -1 ? inner : inner.slice(0, sp);
      const attrStr = sp === -1 ? "" : inner.slice(sp + 1);
      const attrs = {};
      for (const m of attrStr.matchAll(/([a-zA-Z0-9:_-]+)="([^"]*)"/g)) {
        attrs[m[1]] = m[2]
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, "&");
      }
      const node = {
        tag,
        localName: tag.includes(":") ? tag.split(":")[1] : tag,
        attrs,
        children: [],
        text: "",
        getAttribute(k) {
          return this.attrs[k] ?? null;
        },
        get textContent() {
          return this.text + this.children.map((c) => c.textContent).join("");
        },
      };
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    } else {
      stack[stack.length - 1].text += tok
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&");
    }
  }
  return root;
}

function allByLocalName(node, name, out = []) {
  if (!node) return out;
  if (node.localName === name || node.tag === name) out.push(node);
  for (const c of node.children || []) allByLocalName(c, name, out);
  return out;
}

function makeRelationsReader(files) {
  return (path) => {
    const dir = path.replace(/[^/]+$/, "");
    const name = path.split("/").pop();
    const relPath = dir + "_rels/" + name + ".rels";
    const map = new Map();
    if (!files[relPath]) return map;
    const doc = parseMiniXml(files[relPath]);
    for (const r of allByLocalName(doc, "Relationship")) {
      const target = r.getAttribute("Target") || "";
      const parts = (dir + target).split("/");
      const norm = [];
      for (const p of parts) {
        if (p === "." || !p) continue;
        if (p === "..") norm.pop();
        else norm.push(p);
      }
      map.set(r.getAttribute("Id"), norm.join("/"));
    }
    return map;
  };
}

test("Excel 365 formulas, dynamic arrays, spill collision, RU aliases, and definedNames", () => {
  const cells = {
    A1: "10",
    A2: "20",
    A3: "30",
    B1: "Яблоко",
    B2: "Груша",
    B3: "Яблоко",
    C1: "5",
    C2: "8",
    C3: "12",
    D1: '=XLOOKUP("Груша";B1:B3;C1:C3;0)',
    D2: '=ПРОСМОТРX("Яблоко";B1:B3;A1:A3;0)',
    D3: '=XMATCH("Груша";B1:B3)',
    D4: '=ПОИСКПОЗX("Яблоко";B1:B3)',
    D5: "=SEQUENCE(3;1;10;5)",
    E1: "=LET(x;5;y;x*2;y+Ставка)",
    E2: "=LAMBDA(a;b;a*10+b)(3;4)",
    E3: "=AGGREGATE(9;4;A1:A3)",
    F1: "=UNIQUE(B1:B3)",
    G1: "=УНИК(B1:B3)",
    H1: "=SORT(C1:C3)",
    I1: "=SORTBY(B1:B3;C1:C3;-1)",
    I2: "",
    J1: "=СОРТ_ПО(B1:B3;C1:C3;1)",
    K1: "=FILTER(C1:C3;C1:C3>6)",
    L1: "=ФИЛЬТР(A1:A3;A1:A3>=20)",
    // Collision test: M1 spills into M2 which is occupied
    M1: "=SEQUENCE(3;1;1;1)",
    M2: "999",
  };
  const sheets = [{ name: "Лист1", cells }];
  const definedNames = { Ставка: "7" };
  const calc = calculator(cells, sheets, definedNames);

  assert.equal(calc("D1"), 8);
  assert.equal(calc("D2"), 10);
  assert.equal(calc("D3"), 2);
  assert.equal(calc("D4"), 1);
  assert.equal(calc("D5"), 10);
  assert.equal(calc("D6"), 15);
  assert.equal(calc("D7"), 20);
  assert.equal(calc("E1"), 17);
  assert.equal(calc("E2"), 34);
  assert.equal(calc("E3"), 60);
  assert.equal(calc("F1"), "Яблоко");
  assert.equal(calc("F2"), "Груша");
  assert.equal(calc("G1"), "Яблоко");
  assert.equal(calc("H1"), 5);
  assert.equal(calc("H2"), 8);
  assert.equal(calc("H3"), 12);
  assert.equal(calc("I1"), "Яблоко");
  assert.equal(calc("I2"), "Груша");
  assert.equal(calc("J1"), "Яблоко");
  assert.equal(calc("K1"), 8);
  assert.equal(calc("K2"), 12);
  assert.equal(calc("L1"), 20);
  assert.equal(calc("L2"), 30);
  assert.equal(calc("M1"), "#ПЕРЕНОС!");
  assert.equal(calc("M2"), "999");
});

test("Multi-chart and multi-series OOXML round-trip for all 11 chart types", () => {
  const sheet = {
    name: "Отчёт",
    cells: {
      A1: "Месяц", B1: "План", C1: "Факт",
      A2: "Янв", B2: "10", C2: "12",
      A3: "Фев", B3: "20", C3: "25",
      A4: "Мар", B4: "30", C4: "28",
    },
  };
  const calc = calculator(sheet.cells, [sheet]);
  const types = [
    "column",
    "bar",
    "line",
    "area",
    "pie",
    "doughnut",
    "scatter",
    "combo",
    "radar",
    "histogram",
    "waterfall",
  ];
  const charts = types.map((type, i) => ({
    id: `c_${i}`,
    type,
    title: `График ${type}`,
    catCol: "A",
    series: [
      { col: "B", name: "План", color: "#217346" },
      { col: "C", name: "Факт", color: "#185ABD" },
    ],
    start: 2,
    end: 4,
    legend: true,
    dataLabels: true,
    x: 420 + i * 20,
    y: 60 + i * 20,
    w: 380,
    h: 250,
  }));

  const files = {};
  const drawingTag = writeCharts(files, 1, charts, sheet, calc, { n: 0 });
  assert.match(drawingTag, /<drawing /);
  const relations = makeRelationsReader(files);
  const parsed = readCharts(
    "xl/worksheets/sheet1.xml",
    files,
    (p) => parseMiniXml(files[p]),
    allByLocalName,
    relations,
  );
  assert.equal(parsed.length, types.length);
  types.forEach((t, i) => {
    assert.equal(parsed[i].type, t);
    assert.equal(parsed[i].title, `График ${t}`);
    assert.equal(parsed[i].catCol, "A");
    assert.ok(parsed[i].series.length >= 1);
    assert.equal(parsed[i].start, 2);
    assert.equal(parsed[i].end, 4);
    assert.equal(parsed[i].legend, true);
  });
});

test("Pivot matrix supports 2-level rows, cross-tab cols, slicer filter, pctOfTotal, and Grand Totals", () => {
  const records = [
    { A: "Юг", B: "Фрукты", C: "Q1", D: "Розница", E: 100 },
    { A: "Юг", B: "Фрукты", C: "Q2", D: "Розница", E: 150 },
    { A: "Юг", B: "Овощи", C: "Q1", D: "Опт", E: 50 },
    { A: "Север", B: "Фрукты", C: "Q1", D: "Розница", E: 250 },
  ];
  const res = computePivotMatrix(records, {
    rowCols: ["A", "B"],
    colCol: "C",
    values: [{ col: "E", op: "sum", label: "Сумма" }],
    filterCol: "D",
    slicerSelected: ["Розница"],
    calcField: { mode: "pctOfTotal", name: "% от итога" },
    headers: { A: "Регион", B: "Категория", C: "Квартал", D: "Канал", E: "Выручка" },
  });

  assert.deepEqual(res.header, [
    "Регион",
    "Категория",
    "Q1 · Сумма",
    "Q2 · Сумма",
    "Итого",
    "% от итога",
  ]);
  assert.equal(res.rows.length, 2);
  assert.deepEqual(res.rows[0], ["Юг", "Фрукты", 100, 150, 250, 50]);
  assert.deepEqual(res.rows[1], ["Север", "Фрукты", 250, 0, 250, 50]);
  assert.deepEqual(res.totalRow, ["ИТОГО", "", 350, 150, 500, 100]);
  assert.deepEqual(res.slicerValues, ["Опт", "Розница"]);
});

test("Word revisions diffHunks and applyHunkDecision accept/reject independently", () => {
  const before = [
    { type: "paragraph", content: [{ type: "text", text: "Привет мир" }] },
    { type: "paragraph", content: [{ type: "text", text: "Старая строка" }] },
  ];
  const after = [
    { type: "paragraph", content: [{ type: "text", text: "Привет прекрасный мир" }] },
    { type: "paragraph", content: [{ type: "text", text: "Новая строка" }] },
  ];
  const hunks = diffHunks(before, after, { author: "Редактор", date: "2026-12-29T00:00:00Z" });
  assert.equal(hunks.length, 2);
  assert.equal(hunks[0].inserted, "прекрасный ");
  assert.equal(hunks[0].author, "Редактор");

  const acceptedFirst = applyHunkDecision(before, after, hunks[0], "accept");
  assert.equal(acceptedFirst.before[0].content[0].text, "Привет прекрасный мир");
  assert.equal(acceptedFirst.before[1].content[0].text, "Старая строка");

  const rejectedSecond = applyHunkDecision(acceptedFirst.before, acceptedFirst.after, hunks[1], "reject");
  assert.equal(rejectedSecond.after[0].content[0].text, "Привет прекрасный мир");
  assert.equal(rejectedSecond.after[1].content[0].text, "Старая строка");
});

test("CSV Windows-1251 auto-decoding and semicolon splitting", () => {
  // "Привет;Мир\r\nТест;123" in Windows-1251
  const win1251 = new Uint8Array([
    0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2, 0x3b, 0xcc, 0xe8, 0xf0,
    0x0d, 0x0a,
    0xd2, 0xe5, 0xf1, 0xf2, 0x3b, 0x31, 0x32, 0x33,
  ]);
  const text = decodeCSVText(win1251, "auto");
  assert.equal(text, "Привет;Мир\r\nТест;123");
  const rows = csvRows(text);
  assert.deepEqual(rows, [
    ["Привет", "Мир"],
    ["Тест", "123"],
  ]);
});

test("XLSX sheet tabColor round-trip via readParts", () => {
  const xml =
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetPr><tabColor rgb="FF185ABD"/></sheetPr>' +
    "<sheetData/></worksheet>";
  const sh = { styles: {} };
  readParts(sh, parseMiniXml(xml), allByLocalName);
  assert.equal(sh.tabColor, "#185ABD");
});

test("XLSX per-column colWidths and per-row rowHeights round-trip", () => {
  const src = {
    colWidths: { 0: 210, 2: 148 },
    rowHeights: { 0: 48, 3: 84 },
  };
  const colsXml = writeColsXML(src);
  assert.match(colsXml, /<cols><col min="1" max="1" width="[\d.]+" customWidth="1"\/>/);
  assert.match(colsXml, /<col min="3" max="3" width="[\d.]+" customWidth="1"\/>/);
  const wsXml =
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    '<sheetData><row r="1" ht="' +
    (48 * 0.75).toFixed(2) +
    '" customHeight="1"/><row r="4" ht="' +
    (84 * 0.75).toFixed(2) +
    '" customHeight="1"/></sheetData></worksheet>';
  const parsed = {};
  readSheetDims(parsed, parseMiniXml(wsXml), allByLocalName);
  assert.ok(Math.abs(parsed.colWidths[0] - 210) <= 2);
  assert.ok(Math.abs(parsed.colWidths[2] - 148) <= 2);
  assert.ok(Math.abs(parsed.rowHeights[0] - 48) <= 2);
  assert.ok(Math.abs(parsed.rowHeights[3] - 84) <= 2);
});
