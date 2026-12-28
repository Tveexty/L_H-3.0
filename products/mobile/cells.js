export const formats = [
  [0, "Общий"],
  [2, "Числовой"],
  [4, "Денежный"],
  [5, "Финансовый"],
  [14, "Краткая дата"],
  [15, "Длинная дата"],
  [20, "Время"],
  [10, "Процентный"],
  [12, "Дробный"],
  [11, "Экспоненциальный"],
  [49, "Текстовый"],
  [3, "С разделителями"],
];
export function displayNumber(v, s = {}) {
  const x = Number(v),
    f = s.format;
  if (v === "" || !Number.isFinite(x) || !f || f === 49) return v;
  const digits = Math.max(0, Math.min(12, s.digits ?? (f === 3 ? 0 : 2)));
  if (f === 11) return x.toExponential(digits);
  if (f === 12) {
    let a = 0,
      b = 1;
    for (let i = 1; i < 100; i++)
      if (Math.abs(x - Math.round(x * i) / i) < Math.abs(x - a / b)) {
        a = Math.round(x * i);
        b = i;
      }
    return b === 1 ? String(a) : a + "/" + b;
  }
  if ([14, 15, 20].includes(f)) {
    const date = new Date(Math.round((x - 25569) * 86400000));
    return Number.isNaN(date.getTime())
      ? "####"
      : date.toLocaleString("ru-RU", {
          timeZone: "UTC",
          ...(f === 20
            ? { timeStyle: "medium" }
            : { dateStyle: f === 15 ? "long" : "short" }),
        });
  }
  const number = x.toLocaleString("ru-RU", {
    style: f === 10 ? "percent" : "decimal",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: f === 3 || f === 5 || !!s.group,
  });
  if (f === 4) return number + " " + (s.currency || "₽");
  if (f === 5) return (s.currency || "₽") + "   " + (x === 0 ? "–" : number);
  return number;
}
export function valid(v, rule) {
  if (!rule || v === "") return true;
  if (rule.kind === "list") return rule.items.includes(String(v));
  const parse = (t) =>
    rule.kind === "date"
      ? /^\d{4}-\d{2}-\d{2}$/.test(t) &&
        Number.isFinite(Date.parse(t)) &&
        new Date(t).toISOString().slice(0, 10) === t
        ? Date.parse(t)
        : NaN
      : String(t).trim() === ""
        ? NaN
        : Number(t);
  const x = parse(v);
  return (
    Number.isFinite(x) &&
    (rule.min == null || rule.min === "" || x >= parse(rule.min)) &&
    (rule.max == null || rule.max === "" || x <= parse(rule.max))
  );
}
export function condition(rule, v, values) {
  if (v === "") return false;
  const { op, a, b } = rule;
  if (op === "text")
    return String(v).toLowerCase().includes(String(a).toLowerCase());
  if (op === "dup")
    return values.filter((t) => String(t) === String(v)).length > 1;
  if (!Number.isFinite(+v)) return false;
  switch (op) {
    case ">":
      return +v > +a;
    case "<":
      return +v < +a;
    case "=":
      return +v === +a;
    case "between":
      return +v >= +a && +v <= +b;
    case "top":
      return values.map(Number).filter((n) => n > +v).length < 10;
  }
  return false;
}
export function ruleSummary(values) {
  let min = Infinity,
    max = -Infinity;
  const counts = new Map(),
    top = [];
  for (const v of values) {
    counts.set(String(v), (counts.get(String(v)) || 0) + 1);
    if (v === "" || !Number.isFinite(+v)) continue;
    min = Math.min(min, +v);
    max = Math.max(max, +v);
    if (top.length < 10 || +v > top.at(-1)) {
      top.push(+v);
      top.sort((x, y) => y - x);
      if (top.length > 10) top.pop();
    }
  }
  return { min, max, counts, cutoff: top.at(-1) };
}
export function computePivot(rows, { op, filter }) {
  const groups = new Map();
  for (const [k, value] of rows) {
    if (
      !k ||
      (filter && !String(k).toLowerCase().includes(filter.toLowerCase()))
    )
      continue;
    if (!groups.has(k)) groups.set(k, { sum: 0, count: 0 });
    const g = groups.get(k);
    if (value !== "" && Number.isFinite(+value)) {
      g.sum += +value;
      g.count++;
    }
  }
  return [...groups].map(([k, { sum, count }]) => [
    k,
    op === "count" ? count : op === "average" ? (count ? sum / count : 0) : sum,
  ]);
}
