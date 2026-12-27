// A bounded expression grammar. Cell contents are data, never JavaScript.
export const cell = (r, c) => String.fromCharCode(65 + c) + (r + 1);
const aliases = {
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
export const normalize = (s) =>
  s
    .toUpperCase()
    .replaceAll("; ", ",")
    .replaceAll(";", ",")
    .replace(/[А-ЯЁ]+/g, (k) => aliases[k] || k);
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
  const s = normalize(raw.slice(1))
    .replace(/\s+/g, "")
    .replace(/\$([A-Z])|\$(?=\d)/g, "$1");
  const ts = s.match(/[A-Z]+\d*|\d*\.\d+|\d+|<>|>=|<=|./g) || [];
  let i = 0;
  function take(token) {
    if (ts[i++] !== token) fail();
  }
  function atom() {
    const t = ts[i++];
    if (!t) fail();
    if (t === "(") {
      const x = expr();
      take(")");
      return x;
    }
    if (t === "-" || t === "+") return (t === "-" ? -1 : 1) * atom();
    if (ref.test(t)) {
      if (+t.slice(1) > 500) fail("#ССЫЛКА");
      const x = get(t);
      return x === "" ? 0 : number(+x);
    }
    if (!Object.hasOwn(ops, t)) return number(+t);
    take("(");
    const args = [];
    do {
      if (ts[i + 1] === ":") {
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
            const x = get(String.fromCharCode(col) + r);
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
export function calculator(cells) {
  const stack = new Set(),
    cache = new Map();
  let budget = 500000;
  function get(id) {
    if (--budget < 0) fail("#ЛИМИТ");
    if (stack.has(id)) fail("#ЦИКЛ");
    if (stack.size > 64) fail("#ГЛУБИНА");
    const source = cells[id] || "";
    if (!source.startsWith("=")) return source;
    if (cache.has(id)) return cache.get(id);
    stack.add(id);
    try {
      const x = evaluate(source, get);
      cache.set(id, x);
      return x;
    } finally {
      stack.delete(id);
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
