// A bounded expression grammar. Cell contents are data, never JavaScript.
export const cell = (r, c) => String.fromCharCode(65 + c) + (r + 1);
const aliases = {
  МЕДИАНА: "MEDIAN",
  ЦЕЛОЕ: "INT",
  ОСТАТ: "MOD",
  ЗНАК: "SIGN",
  И: "AND",
  ИЛИ: "OR",
  НЕ: "NOT",
  СУММ: "SUM",
  СРЗНАЧ: "AVERAGE",
  МИН: "MIN",
  МАКС: "MAX",
  СЧЁТ: "COUNT",
  ПРОИЗВЕД: "PRODUCT",
  КОРЕНЬ: "SQRT",
  ОКРУГЛ: "ROUND",
  ЕСЛИ: "IF",
  СТЕПЕНЬ: "POWER",
};
// Separate sheet qualifiers before changing cell references or translating function names.
const qualifier = /((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!)/gu;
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
export const normalize = (s) =>
  formulaParts(s, (part) =>
    part
      .toUpperCase()
      .replaceAll("; ", ",")
      .replaceAll(";", ",")
      .replace(/[А-ЯЁ]+/g, (k) => aliases[k] || k),
  );
const fail = (msg = "#ФОРМУЛА") => {
  throw new Error(msg);
};
const number = (x) => {
  if (!Number.isFinite(x)) fail("#ЧИСЛО");
  return x;
};
const ops = {
  SUM: (...xs) => xs.reduce((a, b) => a + b, 0),
  COUNT: (...xs) => xs.length,
  PRODUCT: (...xs) => xs.reduce((a, b) => a * b, 1),
  AVERAGE: (...xs) => (xs.length ? ops.SUM(...xs) / xs.length : fail("#ДЕЛ/0")),
  MIN: (...xs) => (xs.length ? Math.min(...xs) : 0),
  MAX: (...xs) => (xs.length ? Math.max(...xs) : 0),
  MEDIAN: (...xs) => {
    if (!xs.length) fail("#ЧИСЛО");
    xs.sort((a, b) => a - b);
    const i = Math.floor(xs.length / 2);
    return xs.length % 2 ? xs[i] : (xs[i - 1] + xs[i]) / 2;
  },
  MOD: (a, b) => (b ? a - b * Math.floor(a / b) : fail("#ДЕЛ/0")),
  INT: Math.floor,
  SIGN: Math.sign,
  SIN: Math.sin,
  COS: Math.cos,
  TAN: Math.tan,
  LN: Math.log,
  EXP: Math.exp,
  AND: (...xs) => +xs.every(Boolean),
  OR: (...xs) => +xs.some(Boolean),
  NOT: (a) => +!a,
  ABS: Math.abs,
  SQRT: Math.sqrt,
  POWER: Math.pow,
  ROUND: (x, n = 0) =>
    (Math.sign(x) * Math.round(Math.abs(x) * 10 ** n)) / 10 ** n,
  IF: (cond, yes, no) => (cond ? yes : no),
};
const precedence = {
  "=": 1,
  "<>": 1,
  "<": 1,
  ">": 1,
  ">=": 1,
  "<=": 1,
  "+": 2,
  "-": 2,
  "*": 3,
  "/": 3,
  "^": 4,
};
const binary = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => (b ? a / b : fail("#ДЕЛ/0")),
  "^": (a, b) => a ** b,
  "=": (a, b) => +(a === b),
  "<>": (a, b) => +(a !== b),
  ">": (a, b) => +(a > b),
  "<": (a, b) => +(a < b),
  ">=": (a, b) => +(a >= b),
  "<=": (a, b) => +(a <= b),
};
const ref = /^[A-Z][1-9]\d{0,2}$/;
function evaluate(raw, get) {
  if (raw.length > 1024) fail();
  const ts = normalize(raw.slice(1))
    .split(qualifier)
    .flatMap((part, i) =>
      i % 2
        ? [part]
        : part
            .replace(/\s+/g, "")
            .replace(/\$([A-Z])|\$(?=\d)/g, "$1")
            .match(/[A-Z]+\d*|\d*\.\d+|\d+|<>|>=|<=|./g) || [],
    );
  let i = 0;
  function take(token) {
    if (ts[i++] !== token) fail();
  }
  function atom() {
    const sheet = ts[i]?.endsWith("!") ? sheetKey(ts[i++]) : undefined;
    const t = ts[i++];
    if (sheet !== undefined && !ref.test(t)) fail("#ССЫЛКА");
    if (!t) fail();
    if (t === "(") {
      const x = expr();
      take(")");
      return x;
    }
    if (t === "-" || t === "+") return (t === "-" ? -1 : 1) * atom();
    if (ref.test(t)) {
      if (+t.slice(1) > 500) fail("#ССЫЛКА");
      const x = get(t, sheet);
      return x === "" ? 0 : number(+x);
    }
    if (!Object.hasOwn(ops, t)) return number(+t);
    take("(");
    const args = [];
    do {
      const qualified = ts[i]?.endsWith("!");
      if (ts[i + (qualified ? 2 : 1)] === ":") {
        const sheet = qualified ? sheetKey(ts[i++]) : undefined;
        const a = ts[i],
          b = ts[i + 2];
        if (
          !ref.test(a) ||
          !ref.test(b) ||
          a[0] > b[0] ||
          +a.slice(1) > +b.slice(1) ||
          +b.slice(1) > 500
        )
          fail("#ССЫЛКА");
        i += 3;
        for (let r = +a.slice(1); r <= +b.slice(1); r++)
          for (let col = a.charCodeAt(0); col <= b.charCodeAt(0); col++) {
            const x = get(String.fromCharCode(col) + r, sheet);
            if (x !== "" && Number.isFinite(+x)) args.push(+x);
          }
      } else args.push(expr());
      if (ts[i] !== ",") break;
      i++;
    } while (true);
    take(")");
    return number(ops[t](...args));
  }
  function expr(min = 1) {
    let a = atom();
    if (ts[i] === "%") {
      a /= 100;
      i++;
    }
    while (precedence[ts[i]] >= min) {
      const op = ts[i++];
      a = number(binary[op](a, expr(precedence[op] + 1)));
    }
    return a;
  }
  const result = expr();
  if (i !== ts.length) fail();
  return result;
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
      const x = evaluate(source, (ref, name) =>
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
      /(^|[^a-z0-9_$])(\$?)([a-z])(\$?)([1-9]\d*)(?![a-z0-9_])/gi,
      (_, prefix, lockCol, col, lockRow, row) => {
        const x = col.toUpperCase().charCodeAt(0) - 65 + (lockCol ? 0 : dc),
          y = +row + (lockRow ? 0 : dr);
        if (x < 0 || x >= 26 || y < 1 || y > 500)
          throw Error("Ссылка за границами листа");
        return prefix + lockCol + String.fromCharCode(x + 65) + lockRow + y;
      },
    ),
  );
}
export const functionNames = Object.keys(ops);
