import { rc, cell } from "./formulas.js";
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const rgb = (v) =>
  /^#[0-9a-f]{6}$/i.test(v) ? "FF" + v.slice(1).toUpperCase() : "FF222222";
const tag = (name, arr) =>
  "<" +
  name +
  ' count="' +
  arr.length +
  '">' +
  arr.join("") +
  "</" +
  name +
  ">";
const attr = (el, key) => el?.getAttribute(key);
const dateSerial = (date) => Math.round(Date.parse(date) / 86400000) + 25569;
const serialDate = (n) =>
  new Date((n - 25569) * 86400000).toISOString().slice(0, 10);
function numCode(s) {
  const dec = s.digits ?? (s.format === 3 ? 0 : 2),
    digits = dec ? "." + "0".repeat(dec) : "",
    amount = (s.group || [3, 5].includes(s.format) ? "#,##0" : "0") + digits;
  switch (s.format) {
    case 2:
    case 3:
      return amount;
    case 4:
      return amount + ' "' + (s.currency || "₽") + '"';
    case 5:
      return '"' + (s.currency || "₽") + '" ' + amount;
    case 10:
      return amount + "%";
    case 11:
      return amount + "E+00";
    default:
      return null;
  }
}
export function workbookStyles(ns) {
  const registry = new Map(),
    fonts = [],
    borders = [],
    xfs = [],
    fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
    ],
    formats = new Map();
  function index(s = {}) {
    const key = JSON.stringify(s, (k, v) =>
      ["scale", "validation", "note", "rule"].includes(k) ? undefined : v,
    );
    if (registry.has(key)) return registry.get(key);
    const id = xfs.length;
    registry.set(key, id);
    fonts.push(
      "<font>" +
        (s.bold ? "<b/>" : "") +
        (s.italic ? "<i/>" : "") +
        (s.underline ? "<u/>" : "") +
        '<sz val="' +
        (s.size || 11) +
        '"/><name val="' +
        esc(s.family || "Calibri") +
        '"/><color rgb="' +
        rgb(s.color) +
        '"/></font>',
    );
    const fill = s.fill || (s.shade ? "#c5f4df" : null);
    const f = fill
      ? fills.push(
          '<fill><patternFill patternType="solid"><fgColor rgb="' +
            rgb(fill) +
            '"/></patternFill></fill>',
        ) - 1
      : 0;
    borders.push(
      "<border>" +
        ["left", "right", "top", "bottom"]
          .map((k) =>
            s.edges?.[k]
              ? "<" +
                k +
                ' style="' +
                esc(s.edges[k]) +
                '"><color rgb="' +
                rgb(s.edgeColor) +
                '"/></' +
                k +
                ">"
              : "",
          )
          .join("") +
        "</border>",
    );
    const code = numCode(s);
    if (code && !formats.has(code)) formats.set(code, 164 + formats.size);
    const fmt = code ? formats.get(code) : s.format || 0;
    xfs.push(
      '<xf xfId="0" applyAlignment="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" fontId="' +
        id +
        '" fillId="' +
        f +
        '" borderId="' +
        id +
        '" numFmtId="' +
        fmt +
        '"><alignment horizontal="' +
        esc(s.align || "general") +
        '" vertical="' +
        esc(s.valign || "bottom") +
        '" wrapText="' +
        (s.wrap ? 1 : 0) +
        '" textRotation="' +
        (s.angle < 0 ? 90 - s.angle : s.angle || 0) +
        '" indent="' +
        (s.indent || 0) +
        '"/></xf>',
    );
    return id;
  }
  index();
  return {
    index,
    xml: () =>
      '<styleSheet xmlns="' +
      ns +
      '">' +
      tag(
        "numFmts",
        [...formats].map(
          ([code, n]) =>
            '<numFmt numFmtId="' + n + '" formatCode="' + esc(code) + '"/>',
        ),
      ) +
      tag("fonts", fonts) +
      tag("fills", fills) +
      tag("borders", borders) +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      tag("cellXfs", xfs) +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><fill><patternFill patternType="solid"><bgColor rgb="FFFFD1CD"/></patternFill></fill></dxf></dxfs></styleSheet>',
  };
}
export function parseStyles(doc, all) {
  if (!doc) return [];
  const arr = (t) => all(doc, t)[0]?.children || [],
    fonts = arr("fonts"),
    fills = arr("fills"),
    borders = arr("borders"),
    formats = new Map(
      [...arr("numFmts")].map((t) => [
        +attr(t, "numFmtId"),
        attr(t, "formatCode"),
      ]),
    );
  const field = (obj, t, k = "val") => obj && attr(all(obj, t)[0], k);
  const color = (c) =>
    /^[a-f0-9]{6,8}$/i.test(c) ? "#" + c.slice(-6) : undefined;
  return [...arr("cellXfs")].map((x) => {
    const font = fonts[+attr(x, "fontId")],
      fill = fills[+attr(x, "fillId")],
      border = borders[+attr(x, "borderId")],
      a = all(x, "alignment")[0],
      s = {};
    const name = field(font, "name");
    if (/^[\w -]{1,64}$/.test(name || "")) s.family = name;
    if (font) {
      s.bold = !!all(font, "b").length;
      s.italic = !!all(font, "i").length;
      s.underline = !!all(font, "u").length;
    }
    s.size = Math.min(+field(font, "sz") || 11, 300);
    s.color = color(field(font, "color", "rgb"));
    s.fill = color(field(fill, "fgColor", "rgb"));
    if (border)
      for (const edge of border.children) {
        if (
          ["left", "right", "top", "bottom"].includes(edge.localName) &&
          ["thin", "thick", "double", "medium"].includes(attr(edge, "style"))
        )
          (s.edges ??= {})[edge.localName] = attr(edge, "style");
      }
    s.edgeColor = color(field(border, "color", "rgb"));
    const n = +attr(x, "numFmtId"),
      code = formats.get(n);
    s.format = [2, 3, 4, 5, 10, 11, 12, 14, 15, 20, 49].includes(n) ? n : 0;
    if (code) {
      const currency = code.match(/"(MDL|₽|€|\$)"/)?.[1];
      if (currency) s.currency = currency;
      s.group = code.includes("#,##0");
      s.format = currency
        ? code.startsWith('"')
          ? 5
          : 4
        : code.includes("%")
          ? 10
          : code.includes("E+")
            ? 11
            : s.group
              ? 3
              : 2;
      s.digits = code.match(/\.(0+)/)?.[1].length || 0;
    }
    if (a) {
      s.align = attr(a, "horizontal");
      s.valign = attr(a, "vertical");
      s.wrap = !!+attr(a, "wrapText");
      s.indent = Math.min(15, +attr(a, "indent") || 0);
      const angle = +attr(a, "textRotation");
      s.angle = angle > 90 ? 90 - angle : angle;
    }
    return s;
  });
}
export function sheetParts(sh) {
  const rules = new Map(),
    checks = new Map();
  for (const [k, s] of Object.entries(sh.styles || {}))
    for (const [v, m] of [
      [s.validation, checks],
      [s.rule, rules],
    ])
      if (v) {
        const key = JSON.stringify(v);
        if (!m.has(key)) m.set(key, []);
        m.get(key).push(k);
      }
  const validations = [];
  for (const [key, ids] of checks) {
    const v = JSON.parse(key),
      list = v.kind === "list",
      date = v.kind === "date",
      type = list ? "list" : date ? "date" : "decimal";
    const expr = (x) => (date ? dateSerial(x) : +x);
    const op =
      list || (v.min && v.max)
        ? "between"
        : v.min
          ? "greaterThanOrEqual"
          : "lessThanOrEqual";
    validations.push(
      '<dataValidation type="' +
        type +
        '" operator="' +
        op +
        '" showErrorMessage="1" allowBlank="1" sqref="' +
        ids.join(" ") +
        '"><formula1>' +
        (list ? '"' + esc(v.items.join(",")) + '"' : expr(v.min || v.max)) +
        "</formula1>" +
        (!list && v.min && v.max
          ? "<formula2>" + expr(v.max) + "</formula2>"
          : "") +
        "</dataValidation>",
    );
  }
  let priority = 10000;
  const conditional = [...rules]
    .map(([key, ids]) => {
      const r = JSON.parse(key),
        op = r.op;
      const ref = ids.join(" "),
        start = ids[0];
      const type =
        {
          top: "top10",
          dup: "duplicateValues",
          bars: "dataBar",
          icons: "iconSet",
          text: "containsText",
        }[op] || "cellIs";
      const options =
        type === "cellIs"
          ? ' operator="' +
            {
              ">": "greaterThan",
              "<": "lessThan",
              "=": "equal",
              between: "between",
            }[op] +
            '"'
          : op === "text"
            ? ' operator="containsText" text="' + esc(r.a) + '"'
            : op === "top"
              ? ' rank="10"'
              : "";
      const inner =
        op === "bars"
          ? '<dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF80C6EF"/></dataBar>'
          : op === "icons"
            ? '<iconSet iconSet="3Arrows"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/></iconSet>'
            : op === "text"
              ? '<formula>NOT(ISERROR(SEARCH("' +
                esc(r.a.replaceAll('"', '""')) +
                '",' +
                start +
                ")))</formula>"
              : type === "cellIs"
                ? "<formula>" +
                  Number(r.a) +
                  "</formula>" +
                  (op === "between"
                    ? "<formula>" + Number(r.b) + "</formula>"
                    : "")
                : "";
      return (
        '<conditionalFormatting sqref="' +
        ref +
        '"><cfRule type="' +
        type +
        '" priority="' +
        priority++ +
        '"' +
        options +
        (!["bars", "icons"].includes(op) ? ' dxfId="0"' : "") +
        ">" +
        inner +
        "</cfRule></conditionalFormatting>"
      );
    })
    .join("");
  const merges = sh.merges || [];
  return {
    before:
      (sh.protected ? '<sheetProtection sheet="1"/>' : "") +
      (sh.autoFilter ? '<autoFilter ref="' + esc(sh.autoFilter) + '"/>' : "") +
      (merges.length
        ? tag(
            "mergeCells",
            merges.map((r) => '<mergeCell ref="' + esc(r) + '"/>'),
          )
        : ""),
    after:
      conditional +
      (validations.length ? tag("dataValidations", validations) : ""),
  };
}
export function readParts(sh, source, all) {
  const check = (ref) => {
    const keys = ref.split(":");
    if (keys.length > 2) return false;
    try {
      keys.forEach(rc);
      return true;
    } catch {
      return false;
    }
  };
  sh.merges = all(source, "mergeCell")
    .map((n) => attr(n, "ref"))
    .filter((x) => x && x.includes(":") && check(x));
  const filter = attr(all(source, "autoFilter")[0], "ref");
  if (filter && check(filter)) sh.autoFilter = filter;
  sh.protected = !!all(source, "sheetProtection").length;
  const tabRgb = attr(all(source, "tabColor")[0], "rgb");
  if (tabRgb && /^[0-9a-f]{6,8}$/i.test(tabRgb)) {
    sh.tabColor = "#" + tabRgb.slice(-6).toUpperCase();
  }
  let budget = 100000;
  function assign(refs, key, rule) {
    for (const ref of refs.split(/\s+/)) {
      if (!check(ref)) continue;
      const [first, last = first] = ref.split(":"),
        [a, b] = rc(first),
        [y, x] = rc(last);
      for (let i = a; i <= y; i++)
        for (let j = b; j <= x; j++) {
          if (--budget < 0) return;
          (sh.styles[cell(i, j)] ??= {})[key] = rule;
        }
    }
  }
  for (const n of all(source, "dataValidation")) {
    const kind = attr(n, "type"),
      a = all(n, "formula1")[0]?.textContent,
      b = all(n, "formula2")[0]?.textContent;
    if (!a) continue;
    let rule;
    if (kind === "list" && /^".*"$/.test(a))
      rule = { kind, items: a.slice(1, -1).split(",") };
    if (
      ["decimal", "whole", "date"].includes(kind) &&
      Number.isFinite(+a) &&
      (!b || Number.isFinite(+b))
    ) {
      const parse = (x) =>
        !x
          ? ""
          : kind === "date" && +x >= 0 && +x < 2958466
            ? serialDate(+x)
            : x;
      const upper = attr(n, "operator") === "lessThanOrEqual";
      rule = {
        kind: kind === "date" ? "date" : "number",
        min: upper ? "" : parse(a),
        max: upper ? parse(a) : parse(b),
      };
    }
    if (rule) assign(attr(n, "sqref") || "", "validation", rule);
  }
  for (const n of all(source, "conditionalFormatting"))
    for (const rule of all(n, "cfRule")) {
      const op =
        {
          dataBar: "bars",
          iconSet: "icons",
          containsText: "text",
          top10: "top",
          duplicateValues: "dup",
        }[attr(rule, "type")] ||
        { greaterThan: ">", lessThan: "<", equal: "=", between: "between" }[
          attr(rule, "operator")
        ];
      if (!op) continue;
      const [a, b] = all(rule, "formula").map((x) => x.textContent);
      assign(attr(n, "sqref") || "", "rule", {
        op,
        a: attr(rule, "text") || a,
        b,
      });
    }
}
export function printRanges(sheets, definedNames = {}) {
  const absolute = (id) =>
    id.replace(/^([A-Z]+)(\d+)$/, (_, col, r) => "$" + col + "$" + r);
  const names = sheets
    .map((sh, i) =>
      sh.printArea
        ? '<definedName name="_xlnm.Print_Area" localSheetId="' +
          i +
          "\">'" +
          esc(sh.name.replaceAll("'", "''")) +
          "'!" +
          sh.printArea.map(absolute).join(":") +
          "</definedName>"
        : "",
    )
    .join("");
  const userNames = Object.entries(definedNames || {})
    .filter(([k, v]) => k && v && !k.startsWith("_xlnm."))
    .map(
      ([k, v]) =>
        '<definedName name="' + esc(k) + '">' + esc(String(v).replace(/^=/, "")) + "</definedName>",
    )
    .join("");
  return names || userNames
    ? "<definedNames>" + names + userNames + "</definedNames>"
    : "";
}
export function writeNotes(files, n, sh, ns) {
  const notes = Object.entries(sh.styles || {}).filter(([, s]) => s.note);
  if (!notes.length) return "";
  const base = "http://schemas.openxmlformats.org/",
    rel = base + "officeDocument/2006/relationships",
    path = "xl/worksheets/_rels/sheet" + n + ".xml.rels";
  const root =
    files[path] ||
    '<Relationships xmlns="' +
      base +
      'package/2006/relationships"></Relationships>';
  files[path] = root.replace(
    "</Relationships>",
    '<Relationship Id="rId2" Type="' +
      rel +
      '/comments" Target="../comments' +
      n +
      '.xml"/><Relationship Id="rId3" Type="' +
      rel +
      '/vmlDrawing" Target="../drawings/notes' +
      n +
      '.vml"/></Relationships>',
  );
  files["xl/comments" + n + ".xml"] =
    '<comments xmlns="' +
    ns +
    '"><authors><author>Luma Office</author></authors><commentList>' +
    notes
      .map(
        ([k, s]) =>
          '<comment ref="' +
          k +
          '" authorId="0"><text><t xml:space="preserve">' +
          esc(s.note) +
          "</t></text></comment>",
      )
      .join("") +
    "</commentList></comments>";
  files["xl/drawings/notes" + n + ".vml"] =
    '<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:o="urn:schemas-microsoft-com:office:office"><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/></v:shapetype>' +
    notes
      .map(([k], i) => {
        const [r, c] = rc(k);
        return (
          '<v:shape id="_x0000_s' +
          (1025 + i) +
          '" type="#_x0000_t202" style="position:absolute;width:120pt;height:70pt;visibility:hidden" fillcolor="#ffffe1"><v:textbox/><x:ClientData ObjectType="Note"><x:Row>' +
          r +
          "</x:Row><x:Column>" +
          c +
          "</x:Column></x:ClientData></v:shape>"
        );
      })
      .join("") +
    "</xml>";
  return '<legacyDrawing xmlns:r="' + rel + '" r:id="rId3"/>';
}
export function noteTypes(files) {
  const comments = Object.keys(files).filter((k) =>
    /^xl\/comments\d+.xml$/.test(k),
  );
  if (!comments.length) return "";
  return (
    '<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>' +
    comments
      .map(
        (k) =>
          '<Override PartName="/' +
          k +
          '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>',
      )
      .join("")
  );
}
export function writeColsXML(sh) {
  const entries = Object.entries(sh.colWidths || {})
    .map(([k, v]) => [Number(k), Number(v)])
    .filter(([c, px]) => Number.isInteger(c) && c >= 0 && Number.isFinite(px) && px > 0)
    .sort((a, b) => a[0] - b[0]);
  if (!entries.length) return "";
  return (
    "<cols>" +
    entries
      .map(
        ([c, px]) =>
          '<col min="' +
          (c + 1) +
          '" max="' +
          (c + 1) +
          '" width="' +
          Math.max(4, (px - 5) / 7).toFixed(2) +
          '" customWidth="1"/>',
      )
      .join("") +
    "</cols>"
  );
}
export function readSheetDims(sh, source, all, maxRows = 1048576) {
  const colWidths = {};
  for (const colEl of all(source, "col")) {
    const min = Number(colEl.getAttribute("min"));
    const max = Number(colEl.getAttribute("max"));
    const w = Number(colEl.getAttribute("width"));
    if (min >= 1 && max >= min && Number.isFinite(w) && w > 0) {
      const px = Math.max(44, Math.min(480, Math.round(w * 7 + 5)));
      const upper = Math.min(max, 200);
      for (let c = min - 1; c <= upper - 1; c++) colWidths[c] = px;
    }
  }
  if (Object.keys(colWidths).length) sh.colWidths = colWidths;
  const rowHeights = {};
  for (const rowEl of all(source, "row")) {
    const r = Number(rowEl.getAttribute("r")) - 1;
    const ht = Number(rowEl.getAttribute("ht"));
    if (Number.isInteger(r) && r >= 0 && r < maxRows && Number.isFinite(ht) && ht > 0) {
      rowHeights[r] = Math.max(24, Math.min(320, Math.round(ht / 0.75)));
    }
  }
  if (Object.keys(rowHeights).length) sh.rowHeights = rowHeights;
}
