import { aliases, names } from "./function-catalog.js";
// A bounded expression grammar. Cell contents are data, never JavaScript.
import * as excel from "@formulajs/formulajs";
export const maxRows = 1048576,
  maxCols = 16384;
export function column(c) {
  let s = "";
  for (c++; c > 0; c = Math.floor((c - 1) / 26))
    s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}
export const cell = (r, c) => column(c) + (r + 1);
export function rc(id) {
  const m = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(id);
  if (!m) fail("#ССЫЛКА");
  const c = [...m[1]].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0);
  if (c > maxCols || +m[2] > maxRows) fail("#ССЫЛКА");
  return [+m[2] - 1, c - 1];
}
// Separate sheet qualifiers before changing cell references or translating function names.
const qualifier = /("(?:[^"]|"")*"|(?:'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!)/gu;
const sheetKey = (q) =>
  (q.startsWith("'")
    ? q.slice(1, -2).replaceAll("''", "'")
    : q.slice(0, -1)
  ).toUpperCase();
function formulaParts(value, transform) {
  return value
    .split(qualifier)
    .map((part, i) => (i % 2 ? part : transform(part)))
    .join("");
}
export function renameReferences(sheets, previous, next) {
  const key = previous.toUpperCase();
  const replacement = next ? "'" + next.replaceAll("'", "''") + "'!" : "#REF!";
  for (const { cells } of sheets)
    for (const [id, value] of Object.entries(cells)) {
      if (value.startsWith("=") && value.includes("!"))
        cells[id] = value.replace(qualifier, (q) =>
          sheetKey(q) === key ? replacement : q,
        );
    }
}
export function normalize(s) {
  // Semicolon-delimited calls can use Russian decimal commas without
  // changing quoted strings, sheet names or ordinary XLSX argument lists.
  const decimalComma =
    s.includes(";") &&
    s.split(qualifier).some((x, i) => !(i % 2) && x.includes(";"));
  return formulaParts(s, (part) =>
    (decimalComma ? part.replace(/(\d),(?=\d)/g, "$1.") : part)
      .toUpperCase()
      .replaceAll("; ", ",")
      .replaceAll(";", ",")
      .replace(/[А-ЯЁ][А-ЯЁA-Z0-9.]*/g, (k) => aliases[k] || k),
  );
}
const fail = (msg = "#ФОРМУЛА") => {
  throw new Error(msg);
};
const number = (x) => {
  if (!Number.isFinite(x)) fail("#ЧИСЛО");
  return x;
};
const ops = {
  ...excel,
  // Limit iteration for non-converging cash flows.
  XIRR(flows, dates, guess = 0.1) {
    if (
      !Array.isArray(flows) ||
      flows.length !== dates?.length ||
      flows.length < 2
    )
      fail("#ЧИСЛО");
    const years = dates.map((d) => (d - dates[0]) / 365);
    let r = +guess;
    for (let n = 0; n < 80 && r > -1; n++) {
      let f = 0,
        df = 0;
      for (let i = 0; i < flows.length; i++) {
        const pv = flows[i] / (1 + r) ** years[i];
        f += pv;
        df -= (years[i] * pv) / (1 + r);
      }
      if (!df) break;
      const next = r - f / df;
      if (Math.abs(next - r) < 1e-9) return number(next);
      r = next;
    }
    fail("#ЧИСЛО");
  },
  LCM(...args) {
    return args.flat().reduce((x, v) => {
      const y = Math.trunc(+v);
      if (y < 0 || !Number.isSafeInteger(y)) fail("#ЧИСЛО");
      if (!x || !y) return 0;
      const result = (x / excel.GCD(x, y)) * y;
      if (!Number.isSafeInteger(result)) fail("#ЧИСЛО");
      return result;
    }, 1);
  },
  MODE: excel.MODE.SNGL,
  STDEV: excel.STDEV.S,
  VAR: excel.VAR.S,
  PERCENTILE: excel.PERCENTILE.INC,
  RANK: excel.RANK.EQ,
};
export const functionNames = names.map((n) => n.en);
const precedence = {
  "=": 1,
  "<>": 1,
  "<": 1,
  ">": 1,
  ">=": 1,
  "<=": 1,
  "&": 2,
  "+": 3,
  "-": 3,
  "*": 4,
  "/": 4,
  "^": 5,
};
function literal(x) {
  if (x === "") return null;
  if (
    typeof x === "string" &&
    /^[-+]?(?:\d+\.?\d*|\d*\.\d+)(?:e[+-]?\d+)?$/i.test(x)
  )
    return +x;
  return x;
}
function scalar(x) {
  return Array.isArray(x) ? x[0]?.[0] : x;
}
function binary(op, l, r) {
  const a = scalar(l),
    b = scalar(r);
  switch (op) {
    case "&":
      return String(a ?? "") + String(b ?? "");
    case "+":
      return number(+a + +b);
    case "-":
      return number(a - b);
    case "*":
      return number(a * b);
    case "/":
      return +b ? number(a / b) : fail("#ДЕЛ/0");
    case "^":
      return number(a ** b);
    case "=":
    case "<>":
      return (
        +(String(a ?? 0).toUpperCase() === String(b ?? 0).toUpperCase()) ^
        +(op === "<>")
      );
    case ">":
      return +(a > b);
    case "<":
      return +(a < b);
    case ">=":
      return +(a >= b);
    case "<=":
      return +(a <= b);
  }
  fail();
}
// Parse first and evaluate lazy branches only when selected. No cell text is executable.
function evaluate(raw, here, get) {
  if (raw.length > 8192) fail("#ЛИМИТ");
  const ts = normalize(raw.slice(1))
    .split(qualifier)
    .flatMap((part, i) =>
      i % 2
        ? [part]
        : part
            .replace(/\s+/g, "")
            .replaceAll("$", "")
            .match(
              /(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?|[A-Z_][A-Z_.0-9]*|<>|>=|<=|./g,
            ) || [],
    );
  let i = 0;
  function take(t) {
    if (ts[i++] !== t) fail();
  }
  function range(sheet, from, to) {
    const [y, x] = rc(from),
      [end, b] = rc(to || from);
    if (end < y || b < x) fail("#ССЫЛКА");
    const read = () => {
      if (!to) return literal(get(from, sheet));
      if ((end - y + 1) * (b - x + 1) > 300000) fail("#ЛИМИТ");
      return Array.from({ length: end - y + 1 }, (_, r) =>
        Array.from({ length: b - x + 1 }, (_, c) =>
          literal(get(cell(y + r, x + c), sheet)),
        ),
      );
    };
    return Object.assign(read, { sheet, x, y, end, b });
  }
  function atom() {
    const sheet = ts[i]?.endsWith("!") ? sheetKey(ts[i++]) : undefined;
    const t = ts[i++];
    if (!t) fail();
    if (t.startsWith('"')) return () => t.slice(1, -1).replaceAll('""', '"');
    if (t === "(") {
      const r = expr();
      take(")");
      return r;
    }
    if (t === "-" || t === "+") {
      const arg = atom();
      return () => number((t === "-" ? -1 : 1) * arg());
    }
    if (/^[A-Z]{1,3}\d+$/.test(t) && ts[i] !== "(") {
      let to;
      if (ts[i] === ":") {
        i++;
        to = ts[i++];
        if (!to) fail();
      }
      return range(sheet, t, to);
    }
    if (sheet !== undefined) fail("#ССЫЛКА");
    if (["TRUE", "FALSE"].includes(t) && ts[i] !== "(")
      return () => t === "TRUE";
    if (Number.isFinite(+t)) return () => +t;
    take("(");
    const args = [];
    if (ts[i] !== ")")
      for (;;) {
        args.push(ts[i] === "," || ts[i] === ")" ? () => undefined : expr());
        if (ts[i] !== ",") break;
        i++;
      }
    take(")");
    return () => invoke(t.replace(/^_XLFN\./, ""), args);
  }
  const flat = (x) => [x].flat(3);
  function invoke(name, args) {
    if (name === "IF") return args[0]() ? args[1]() : (args[2]?.() ?? false);
    if (name === "IFS") {
      for (let n = 0; n < args.length; n += 2)
        if (args[n]()) return args[n + 1]();
      fail("#Н/Д");
    }
    if (name === "CHOOSE") return args[+args[0]()]?.() ?? fail();
    if (name === "IFERROR" || name === "IFNA") {
      try {
        return args[0]();
      } catch (e) {
        if (name === "IFNA" && !/^#(Н\/Д|N\/A)/.test(e.message)) throw e;
        return args[1]();
      }
    }
    if (name === "ROW" || name === "COLUMN") {
      const [r, c] = rc(here);
      return (name === "ROW" ? (args[0]?.y ?? r) : (args[0]?.x ?? c)) + 1;
    }
    if (name === "INDIRECT") {
      const m =
        /^(?:('(?:[^']|'')+'|[\p{L}\d_.]+)!)?([A-Z]+\d+)(?::([A-Z]+\d+))?$/u.exec(
          String(args[0]()).toUpperCase().replaceAll("$", ""),
        );
      if (!m) fail("#ССЫЛКА");
      return range(m[1] ? sheetKey(m[1] + "!") : undefined, m[2], m[3])();
    }
    if (name === "OFFSET") {
      const base = args[0],
        y = base.y + +args[1](),
        x = base.x + +args[2]();
      const h = args[3]?.() ?? base.end - base.y + 1,
        w = args[4]?.() ?? base.b - base.x + 1;
      if (
        y < 0 ||
        x < 0 ||
        y + h > maxRows ||
        x + w > maxCols ||
        h <= 0 ||
        w <= 0 ||
        ![x, y, h, w].every(Number.isInteger)
      )
        fail("#ССЫЛКА");
      return range(
        base.sheet,
        cell(y, x),
        h === 1 && w === 1 ? null : cell(y + h - 1, x + w - 1),
      )();
    }
    if (["ISERROR", "ISERR", "ISNA"].includes(name)) {
      try {
        args[0]();
        return false;
      } catch (e) {
        const na = /^#(Н\/Д|N\/A)/.test(e.message);
        return name === "ISERROR" || (name === "ISNA" ? na : !na);
      }
    }
    if (name === "ROWS" || name === "COLUMNS") {
      const ref = args[0];
      if (ref?.y !== undefined)
        return name === "ROWS" ? ref.end - ref.y + 1 : ref.b - ref.x + 1;
    }
    const values = args.map((read) => read());
    if (name === "XLOOKUP") {
      const index = flat(values[1]).indexOf(values[0]);
      return index < 0 ? (values[3] ?? fail("#Н/Д")) : flat(values[2])[index];
    }
    if (name === "INDEX")
      return (
        values[0]?.[values[1] - 1]?.[(values[2] || 1) - 1] ?? fail("#ССЫЛКА")
      );
    if (
      !functionNames.includes(name) ||
      !Object.hasOwn(ops, name) ||
      typeof ops[name] !== "function"
    )
      fail("#ИМЯ");
    if (
      name === "REPT" &&
      Math.max(1, String(values[0]).length) * values[1] > 32767
    )
      fail("#ЛИМИТ");
    if (name === "BASE" && values[2] > 255) fail("#ЛИМИТ");
    if (name === "WORKDAY" && Math.abs(values[1]) > 100000) fail("#ЛИМИТ");
    if (name === "ROMAN" && (values[0] < 0 || values[0] > 3999)) fail("#ЧИСЛО");
    if (
      ["FACT", "FACTDOUBLE", "COMBIN", "COMBINA", "PERMUT"].includes(name) &&
      values.some((x) => +x > 10000)
    )
      fail("#ЛИМИТ");
    if (
      ["CUMIPMT", "CUMPRINC", "DB", "DDB"].includes(name) &&
      +values[name.startsWith("CUM") ? 4 : 3] > 100000
    )
      fail("#ЛИМИТ");
    const matrix = ["HLOOKUP", "VLOOKUP", "LOOKUP", "ROWS", "COLUMNS"].includes(
      name,
    );
    const args2 = values.map((v) =>
      Array.isArray(v) && !matrix ? v.flat() : v,
    );
    const val = ops[name](...args2);
    if (val instanceof Error) fail(val.message);
    if (val instanceof Date)
      return number(
        (val.getTime() - val.getTimezoneOffset() * 60000) / 86400000 + 25569,
      );
    if (typeof val === "number") return number(val);
    if (typeof val === "string" && val.length > 32767) fail("#ЛИМИТ");
    if (typeof val === "string" || typeof val === "boolean") return val;
    fail();
  }
  function expr(min = 1) {
    let left = atom();
    if (ts[i] === "%") {
      i++;
      const prior = left;
      left = () => prior() / 100;
    }
    while (precedence[ts[i]] >= min) {
      const op = ts[i++],
        right = expr(precedence[op] + 1),
        prior = left;
      left = () => binary(op, prior(), right());
    }
    return left;
  }
  const read = expr();
  if (i !== ts.length) fail();
  return scalar(read()) ?? 0;
}
export function calculator(cells, sheets = [{ name: "", cells }]) {
  const names = new Map(sheets.map((s, i) => [s.name.toUpperCase(), i]));
  const start = sheets.findIndex((s) => s.cells === cells);
  const stack = new Set(),
    cache = new Map();
  let budget = 500000;
  function get(id, index = start) {
    if (!sheets[index]) fail("#ССЫЛКА");
    const key = index + ":" + id;
    if (--budget < 0) fail("#ЛИМИТ");
    if (stack.has(key)) fail("#ЦИКЛ");
    if (stack.size > 64) fail("#ГЛУБИНА");
    const source = sheets[index].cells[id] || "";
    if (!source.startsWith("=")) return source;
    if (cache.has(key)) return cache.get(key);
    stack.add(key);
    try {
      const x = evaluate(source, id, (ref, name) =>
        get(ref, name === undefined ? index : (names.get(name) ?? -1)),
      );
      cache.set(key, x);
      return x;
    } finally {
      stack.delete(key);
    }
  }
  return (id) => {
    try {
      return get(id);
    } catch (e) {
      return e.message.startsWith("#") ? e.message : "#ФОРМУЛА";
    }
  };
}

// Move relative parts of cell references while preserving $A$1, A$1, $A1.
export function shiftFormula(value, dr, dc) {
  if (!value?.startsWith("=")) return value;
  return formulaParts(value, (part) =>
    part.replace(
      /(^|[^a-z0-9_$])(\$?)([a-z]{1,3})(\$?)([1-9]\d*)(?![a-z0-9_]|\s*\()/gi,
      (_, prefix, lockCol, col, lockRow, row) => {
        const x = rc(col.toUpperCase() + "1")[1] + (lockCol ? 0 : dc),
          y = +row + (lockRow ? 0 : dr);
        if (x < 0 || x >= maxCols || y < 1 || y > maxRows)
          throw Error("Ссылка за границами листа");
        return prefix + lockCol + column(x) + lockRow + y;
      },
    ),
  );
}
