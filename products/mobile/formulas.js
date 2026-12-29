import { aliases, extraAliases, extraNames, names } from "./function-catalog.js";
// A bounded expression grammar. Cell contents are data, never JavaScript.
import * as excel from "@formulajs/formulajs";
export const maxRows = 1048576,
  maxCols = 16384;
const allAliases = { ...aliases, ...extraAliases };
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
      .replace(/[А-ЯЁ][А-ЯЁA-Z0-9._]*/g, (k, off, str) => {
        if (k === "ИСТИНА" || k === "ЛОЖЬ") return allAliases[k] || k;
        const rest = str.slice(off + k.length).trimStart();
        return rest.startsWith("(") ? allAliases[k] || k : k;
      }),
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
export const functionNames = [
  ...names.map((n) => n.en),
  ...extraNames.map((n) => n.en),
];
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
  return Array.isArray(x) ? scalar(x[0]?.[0]) : x;
}
function to2D(x) {
  if (!Array.isArray(x)) return [[x]];
  if (!x.length) return [[]];
  return Array.isArray(x[0]) ? x : [x];
}
function cmpScalar(a, b) {
  const na = a === null || a === undefined || a === "" ? NaN : Number(a);
  const nb = b === null || b === undefined || b === "" ? NaN : Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a ?? "").localeCompare(String(b ?? ""), "ru", {
    numeric: true,
    sensitivity: "accent",
  });
}
function wildcardToRegex(pat) {
  const s = String(pat ?? "");
  let re = "^";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "~" && i + 1 < s.length) {
      re += s[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else if (ch === "*") re += ".*";
    else if (ch === "?") re += ".";
    else re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(re + "$", "i");
}
function matchIndex(needle, arr, matchMode = 0, searchMode = 1) {
  const list = arr.flat(3);
  const len = list.length;
  if (!len) return -1;
  const mm = matchMode === undefined || matchMode === null ? 0 : +matchMode;
  const sm = searchMode === undefined || searchMode === null ? 1 : +searchMode;
  const order = [];
  if (sm === -1) for (let i = len - 1; i >= 0; i--) order.push(i);
  else for (let i = 0; i < len; i++) order.push(i);
  if (mm === 0) {
    const target = String(needle ?? "").toUpperCase();
    for (const i of order) {
      const v = list[i];
      if (v === null || v === undefined) {
        if (needle === "" || needle === null) return i;
        continue;
      }
      if (
        (typeof needle === "number" && Number(v) === needle) ||
        String(v).toUpperCase() === target
      )
        return i;
    }
    return -1;
  }
  if (mm === 2) {
    const re = wildcardToRegex(needle);
    for (const i of order) if (re.test(String(list[i] ?? ""))) return i;
    return -1;
  }
  // Exact first, then next smaller (-1) or next larger (1)
  let best = -1;
  for (const i of order) {
    const v = list[i];
    if (v === null || v === undefined || v === "") continue;
    const d = cmpScalar(v, needle);
    if (d === 0) return i;
    if (mm === -1 && d < 0) {
      if (best < 0 || cmpScalar(v, list[best]) > 0) best = i;
    } else if (mm === 1 && d > 0) {
      if (best < 0 || cmpScalar(v, list[best]) < 0) best = i;
    }
  }
  return best;
}
function binaryScalar(op, a, b) {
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
      return +(cmpScalar(a, b) > 0);
    case "<":
      return +(cmpScalar(a, b) < 0);
    case ">=":
      return +(cmpScalar(a, b) >= 0);
    case "<=":
      return +(cmpScalar(a, b) <= 0);
  }
  fail();
}
function binary(op, l, r) {
  if (Array.isArray(l) || Array.isArray(r)) {
    const la = to2D(l),
      ra = to2D(r);
    const h = Math.max(la.length, ra.length);
    const w = Math.max(la[0]?.length || 1, ra[0]?.length || 1);
    return Array.from({ length: h }, (_, i) =>
      Array.from({ length: w }, (_, j) => {
        const a = la[la.length === 1 ? 0 : i]?.[la[0]?.length === 1 ? 0 : j];
        const b = ra[ra.length === 1 ? 0 : i]?.[ra[0]?.length === 1 ? 0 : j];
        return binaryScalar(op, a, b);
      }),
    );
  }
  return binaryScalar(op, l, r);
}
const AGG_MAP = {
  1: "AVERAGE",
  2: "COUNT",
  3: "COUNTA",
  4: "MAX",
  5: "MIN",
  6: "PRODUCT",
  7: "STDEV.S",
  8: "STDEV.P",
  9: "SUM",
  10: "VAR.S",
  11: "VAR.P",
  12: "MEDIAN",
  13: "MODE.SNGL",
  14: "LARGE",
  15: "SMALL",
  16: "PERCENTILE.INC",
  17: "QUARTILE.INC",
  18: "PERCENTILE.EXC",
  19: "QUARTILE.EXC",
};
function lookupOp(fnPath) {
  return fnPath.split(".").reduce((obj, k) => obj?.[k], ops);
}
// Parse first and evaluate lazy branches only when selected. No cell text is executable.
function evaluate(raw, here, get, definedNames = {}, returnArray = false) {
  if (raw.length > 8192) fail("#ЛИМИТ");
  const normNames = new Map(
    Object.entries(definedNames || {}).map(([k, v]) => [
      k.trim().toUpperCase().replaceAll("Ё", "Е"),
      String(v ?? ""),
    ]),
  );
  const ts = normalize(raw.slice(1))
    .split(qualifier)
    .flatMap((part, i) =>
      i % 2
        ? [part]
        : part
            .replace(/\s+/g, "")
            .replaceAll("$", "")
            .match(
              /(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?|[A-ZА-ЯЁ_][A-ZА-ЯЁ_.0-9]*|<>|>=|<=|./g,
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
  function resolveRefString(str) {
    const m =
      /^(?:('(?:[^']|'')+'|[\p{L}\d_. ]+)!)?([A-Z]+\d+)(?::([A-Z]+\d+))?$/u.exec(
        String(str).trim().toUpperCase().replaceAll("$", ""),
      );
    if (!m) return null;
    return range(m[1] ? sheetKey(m[1] + "!") : undefined, m[2], m[3]);
  }
  function atom() {
    const sheet = ts[i]?.endsWith("!") ? sheetKey(ts[i++]) : undefined;
    const t = ts[i++];
    if (!t) fail();
    if (t.startsWith('"')) return () => t.slice(1, -1).replaceAll('""', '"');
    if (t === "(") {
      const r = expr(1);
      take(")");
      return r;
    }
    if (t === "-" || t === "+") {
      const arg = atom();
      return (curEnv) => {
        const v = arg(curEnv);
        const mul = t === "-" ? -1 : 1;
        if (Array.isArray(v))
          return to2D(v).map((row) => row.map((x) => number(mul * +x)));
        return number(mul * +v);
      };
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
    // Identifier not followed by '(' -> lexical LET/LAMBDA var or definedName
    if (ts[i] !== "(") {
      const key = t.replaceAll("Ё", "Е");
      return (curEnv) => {
        if (curEnv?.has(key)) return curEnv.get(key);
        if (normNames.has(key)) {
          const def = normNames.get(key);
          const ref = resolveRefString(def);
          if (ref) return ref();
          return evaluate(
            def.startsWith("=") ? def : "=" + def,
            here,
            get,
            definedNames,
            true,
          );
        }
        fail("#ИМЯ");
      };
    }
    // Special lexical forms: LET & LAMBDA parse raw identifier tokens
    const fnName = t.replace(/^_XLFN\./, "");
    if (fnName === "LET") {
      take("(");
      const pairs = [];
      for (;;) {
        const ahead = i;
        if (
          /^[A-ZА-ЯЁ_][A-ZА-ЯЁ_.0-9]*$/.test(ts[i] || "") &&
          ts[i + 1] === ","
        ) {
          const nameTok = ts[i].replaceAll("Ё", "Е");
          i += 2;
          const valFn = expr(1);
          pairs.push([nameTok, valFn]);
          if (ts[i] === ",") {
            i++;
            continue;
          }
          fail();
        }
        i = ahead;
        const body = expr(1);
        take(")");
        return (curEnv) => {
          const scoped = new Map(curEnv);
          for (const [k, vFn] of pairs) scoped.set(k, vFn(scoped));
          return body(scoped);
        };
      }
    }
    if (fnName === "LAMBDA") {
      take("(");
      const params = [];
      let body;
      for (;;) {
        if (
          /^[A-ZА-ЯЁ_][A-ZА-ЯЁ_.0-9]*$/.test(ts[i] || "") &&
          ts[i + 1] === ","
        ) {
          params.push(ts[i].replaceAll("Ё", "Е"));
          i += 2;
          continue;
        }
        body = expr(1);
        take(")");
        break;
      }
      const makeClosure = (curEnv) => {
        const fn = (...callArgs) => {
          if (callArgs.length !== params.length) fail("#ЗНАЧ");
          const scoped = new Map(curEnv);
          params.forEach((p, idx) => scoped.set(p, callArgs[idx]));
          return body(scoped);
        };
        fn.__lambda = true;
        return fn;
      };
      if (ts[i] === "(") {
        take("(");
        const callArgs = [];
        if (ts[i] !== ")")
          for (;;) {
            callArgs.push(expr(1));
            if (ts[i] !== ",") break;
            i++;
          }
        take(")");
        return (curEnv) =>
          makeClosure(curEnv)(...callArgs.map((a) => a(curEnv)));
      }
      return (curEnv) => makeClosure(curEnv);
    }
    take("(");
    const args = [];
    if (ts[i] !== ")")
      for (;;) {
        args.push(ts[i] === "," || ts[i] === ")" ? () => undefined : expr(1));
        if (ts[i] !== ",") break;
        i++;
      }
    take(")");
    const key = fnName.replaceAll("Ё", "Е");
    return (curEnv) => {
      if (curEnv?.has(key)) {
        const fn = curEnv.get(key);
        if (typeof fn === "function" && fn.__lambda)
          return fn(...args.map((a) => a(curEnv)));
      }
      if (normNames.has(key)) {
        const def = normNames.get(key);
        const fn = evaluate(
          def.startsWith("=") ? def : "=" + def,
          here,
          get,
          definedNames,
          true,
        );
        if (typeof fn === "function" && fn.__lambda)
          return fn(...args.map((a) => a(curEnv)));
      }
      return invoke(fnName, args, curEnv);
    };
  }
  const flat = (x) => [x].flat(3);
  function invoke(name, args, env) {
    const evalArg = (idx) => args[idx]?.(env);
    if (name === "IF")
      return evalArg(0) ? evalArg(1) : (evalArg(2) ?? false);
    if (name === "IFS") {
      for (let n = 0; n < args.length; n += 2)
        if (evalArg(n)) return evalArg(n + 1);
      fail("#Н/Д");
    }
    if (name === "CHOOSE") return evalArg(+evalArg(0)) ?? fail();
    if (name === "IFERROR" || name === "IFNA") {
      try {
        return evalArg(0);
      } catch (e) {
        if (name === "IFNA" && !/^#(Н\/Д|N\/A)/.test(e.message)) throw e;
        return evalArg(1);
      }
    }
    if (name === "ROW" || name === "COLUMN") {
      const [r, c] = rc(here);
      return (name === "ROW" ? (args[0]?.y ?? r) : (args[0]?.x ?? c)) + 1;
    }
    if (name === "INDIRECT") {
      const ref = resolveRefString(evalArg(0));
      if (!ref) fail("#ССЫЛКА");
      return ref();
    }
    if (name === "OFFSET") {
      const base = args[0];
      if (!base || base.y === undefined) fail("#ССЫЛКА");
      const y = base.y + +evalArg(1),
        x = base.x + +evalArg(2);
      const h = evalArg(3) ?? base.end - base.y + 1,
        w = evalArg(4) ?? base.b - base.x + 1;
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
        evalArg(0);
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
      const v = to2D(evalArg(0));
      return name === "ROWS" ? v.length : v[0]?.length || 0;
    }
    if (name === "AGGREGATE") {
      const fnNum = Math.trunc(+evalArg(0));
      const opts = Math.trunc(+evalArg(1));
      const fnKey = AGG_MAP[fnNum];
      if (!fnKey) fail("#ЗНАЧ");
      const ignoreErrors = [2, 3, 6, 7].includes(opts);
      const vals = [];
      for (let idx = 2; idx < args.length; idx++) {
        try {
          const v = evalArg(idx);
          for (const item of flat(v)) {
            if (ignoreErrors && typeof item === "string" && item.startsWith("#"))
              continue;
            if (item !== null && item !== undefined && item !== "")
              vals.push(item);
          }
        } catch (e) {
          if (!ignoreErrors) throw e;
        }
      }
      const target = lookupOp(fnKey);
      if (typeof target !== "function") fail("#ЗНАЧ");
      if (fnNum >= 14 && fnNum <= 19) {
        const k = +vals.pop();
        return number(target(vals, k));
      }
      const out = target(vals);
      if (out instanceof Error) fail(out.message);
      return typeof out === "number" ? number(out) : out;
    }
    const values = args.map((read) => read(env));
    if (name === "XLOOKUP") {
      const lookupArr = values[1];
      const returnArr = values[2];
      const idx = matchIndex(values[0], lookupArr, values[4], values[5]);
      if (idx < 0) return values[3] ?? fail("#Н/Д");
      const ret2D = to2D(returnArr);
      const look2D = to2D(lookupArr);
      if (look2D.length === 1 && ret2D.length > 1)
        return ret2D.map((r) => [r[idx]]);
      if (look2D[0]?.length === 1 && ret2D[0]?.length > 1) return [ret2D[idx]];
      return flat(returnArr)[idx];
    }
    if (name === "XMATCH") {
      const idx = matchIndex(values[0], values[1], values[2], values[3]);
      return idx < 0 ? fail("#Н/Д") : idx + 1;
    }
    if (name === "SEQUENCE") {
      const rows = Math.trunc(+values[0]);
      const cols = values[1] === undefined ? 1 : Math.trunc(+values[1]);
      const start = values[2] === undefined ? 1 : +values[2];
      const step = values[3] === undefined ? 1 : +values[3];
      if (rows < 1 || cols < 1 || rows * cols > 10000) fail("#ЛИМИТ");
      return Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) =>
          number(start + (r * cols + c) * step),
        ),
      );
    }
    if (name === "UNIQUE") {
      const mat = to2D(values[0]);
      const byCol = !!values[1];
      const exactlyOnce = !!values[2];
      const lines = byCol
        ? Array.from({ length: mat[0]?.length || 0 }, (_, c) =>
            mat.map((r) => r[c]),
          )
        : mat;
      const counts = new Map();
      const keys = lines.map((line) => {
        const k = JSON.stringify(line);
        counts.set(k, (counts.get(k) || 0) + 1);
        return k;
      });
      const seen = new Set();
      const kept = lines.filter((_, i) => {
        const k = keys[i];
        if (exactlyOnce) return counts.get(k) === 1;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (!kept.length) fail("#КАЛЬК");
      if (byCol)
        return Array.from({ length: kept[0].length }, (_, r) =>
          kept.map((c) => c[r]),
        );
      return kept;
    }
    if (name === "SORT") {
      const mat = to2D(values[0]);
      const sortIdx = (values[1] === undefined ? 1 : Math.trunc(+values[1])) - 1;
      const order = values[2] === undefined ? 1 : +values[2];
      const byCol = !!values[3];
      const lines = byCol
        ? Array.from({ length: mat[0]?.length || 0 }, (_, c) =>
            mat.map((r) => r[c]),
          )
        : mat.map((r) => [...r]);
      if (sortIdx < 0 || sortIdx >= (lines[0]?.length || 0)) fail("#ЗНАЧ");
      lines.sort((a, b) => order * cmpScalar(a[sortIdx], b[sortIdx]));
      if (byCol)
        return Array.from({ length: lines[0].length }, (_, r) =>
          lines.map((c) => c[r]),
        );
      return lines;
    }
    if (name === "SORTBY") {
      const mat = to2D(values[0]);
      const pairs = [];
      for (let k = 1; k < values.length; k += 2) {
        const byArr = flat(values[k]);
        if (byArr.length !== mat.length) fail("#ЗНАЧ");
        pairs.push([byArr, values[k + 1] === undefined ? 1 : +values[k + 1]]);
      }
      const idxs = mat.map((_, idx) => idx);
      idxs.sort((a, b) => {
        for (const [arr, dir] of pairs) {
          const d = dir * cmpScalar(arr[a], arr[b]);
          if (d !== 0) return d;
        }
        return 0;
      });
      return idxs.map((idx) => [...mat[idx]]);
    }
    if (name === "FILTER") {
      const mat = to2D(values[0]);
      const inc = to2D(values[1]);
      if (inc.length === mat.length && (inc[0]?.length || 0) === 1) {
        const kept = mat.filter((_, r) => {
          const f = inc[r][0];
          return f === true || (+f !== 0 && f !== "" && f !== null && !Number.isNaN(+f));
        });
        if (!kept.length) return values[2] ?? fail("#КАЛЬК");
        return kept;
      }
      if (inc.length === 1 && inc[0]?.length === (mat[0]?.length || 0)) {
        const cols = inc[0]
          .map((f, c) =>
            f === true || (+f !== 0 && f !== "" && f !== null && !Number.isNaN(+f))
              ? c
              : -1,
          )
          .filter((c) => c >= 0);
        if (!cols.length) return values[2] ?? fail("#КАЛЬК");
        return mat.map((r) => cols.map((c) => r[c]));
      }
      fail("#ЗНАЧ");
    }
    if (name === "INDEX") {
      const mat = to2D(values[0]);
      const r = values[1] - 1;
      const c = (values[2] || 1) - 1;
      return mat?.[r]?.[c] ?? fail("#ССЫЛКА");
    }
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
  function expr(min = 1, env) {
    let left = atom(env);
    if (ts[i] === "%") {
      i++;
      const prior = left;
      left = (curEnv) => prior(curEnv) / 100;
    }
    while (precedence[ts[i]] >= min) {
      const op = ts[i++],
        right = expr(precedence[op] + 1, env),
        prior = left;
      const comb = (curEnv) => binary(op, prior(curEnv), right(curEnv));
      left = comb;
    }
    return left;
  }
  const read = expr(1, new Map());
  if (i !== ts.length) fail();
  const out = read(new Map());
  if (returnArray) return out;
  return scalar(out) ?? 0;
}
const SPILL_HINT =
  /SEQUENCE|FILTER|UNIQUE|SORT|SORTBY|ПОСЛЕДОВ|ФИЛЬТР|УНИК|СОРТ/i;
export function calculator(
  cells,
  sheets = [{ name: "", cells }],
  definedNames = {},
) {
  const namesMap = new Map(sheets.map((s, i) => [s.name.toUpperCase(), i]));
  const start = sheets.findIndex((s) => s.cells === cells);
  const stack = new Set(),
    cache = new Map(),
    spills = new Map(),
    spillTargets = new Map(),
    scanned = new Set();
  let budget = 500000;
  function ensureSpills(index) {
    if (scanned.has(index) || !sheets[index]) return;
    scanned.add(index);
    const sh = sheets[index];
    for (const [id, src] of Object.entries(sh.cells || {})) {
      if (src?.startsWith("=") && (SPILL_HINT.test(src) || Object.keys(definedNames || {}).length)) {
        try {
          get(id, index);
        } catch {}
      }
    }
  }
  function get(id, index = start) {
    if (!sheets[index]) fail("#ССЫЛКА");
    const key = index + ":" + id;
    if (--budget < 0) fail("#ЛИМИТ");
    if (stack.has(key)) fail("#ЦИКЛ");
    if (stack.size > 64) fail("#ГЛУБИНА");
    const source = sheets[index].cells[id] || "";
    if (!source.startsWith("=")) {
      if (source === "") {
        ensureSpills(index);
        if (spillTargets.has(key)) return spillTargets.get(key).val;
      }
      return source;
    }
    if (cache.has(key)) return cache.get(key);
    stack.add(key);
    try {
      const rawOut = evaluate(
        source,
        id,
        (ref, name) =>
          get(ref, name === undefined ? index : (namesMap.get(name) ?? -1)),
        definedNames,
        true,
      );
      if (Array.isArray(rawOut)) {
        const mat = to2D(rawOut);
        const h = mat.length,
          w = mat[0]?.length || 0;
        const [r0, c0] = rc(id);
        if (h > 1 || w > 1) {
          if (r0 + h > maxRows || c0 + w > maxCols) fail("#ПЕРЕНОС!");
          for (let dr = 0; dr < h; dr++)
            for (let dc = 0; dc < w; dc++) {
              if (dr === 0 && dc === 0) continue;
              const tid = cell(r0 + dr, c0 + dc);
              const tKey = index + ":" + tid;
              if (
                (sheets[index].cells[tid] || "") !== "" ||
                (spillTargets.has(tKey) && spillTargets.get(tKey).origin !== key)
              ) {
                cache.set(key, "#ПЕРЕНОС!");
                return "#ПЕРЕНОС!";
              }
            }
          spills.set(key, { origin: id, rows: mat, r: r0, c: c0, h, w });
          for (let dr = 0; dr < h; dr++)
            for (let dc = 0; dc < w; dc++) {
              if (dr === 0 && dc === 0) continue;
              spillTargets.set(index + ":" + cell(r0 + dr, c0 + dc), {
                origin: key,
                val: mat[dr][dc] ?? "",
              });
            }
        }
        const topLeft = mat[0]?.[0] ?? "";
        cache.set(key, topLeft);
        return topLeft;
      }
      const x = typeof rawOut === "function" ? "#КАЛЬК" : (rawOut ?? 0);
      cache.set(key, x);
      return x;
    } finally {
      stack.delete(key);
    }
  }
  const fn = (id) => {
    try {
      return get(id);
    } catch (e) {
      return e.message.startsWith("#") ? e.message : "#ФОРМУЛА";
    }
  };
  fn.spillInfo = (id) => {
    ensureSpills(start);
    return spills.get(start + ":" + id) || null;
  };
  fn.isSpill = (id) => {
    ensureSpills(start);
    return spillTargets.has(start + ":" + id);
  };
  fn.spills = () => {
    ensureSpills(start);
    return [...spills.entries()]
      .filter(([k]) => k.startsWith(start + ":"))
      .map(([, v]) => v);
  };
  return fn;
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
