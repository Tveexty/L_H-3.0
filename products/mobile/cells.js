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
function aggBucket(bucket, op) {
  if (!bucket || !bucket.count) return 0;
  if (op === "count") return bucket.count;
  if (op === "average") return bucket.sum / bucket.count;
  if (op === "min") return bucket.min;
  if (op === "max") return bucket.max;
  return bucket.sum;
}
function addBucket(map, key, val) {
  if (!map.has(key))
    map.set(key, { sum: 0, count: 0, min: Infinity, max: -Infinity });
  const b = map.get(key);
  if (val !== "" && val !== null && val !== undefined) {
    const n = Number(val);
    if (Number.isFinite(n)) {
      b.sum += n;
      b.min = Math.min(b.min, n);
      b.max = Math.max(b.max, n);
      b.count++;
    } else {
      b.count++;
    }
  }
}
export function computePivotMatrix(records, spec = {}) {
  const rowCols = (spec.rowCols || (spec.key ? [spec.key] : [])).filter(Boolean);
  const colCol = spec.colCol || "";
  const values =
    spec.values && spec.values.length
      ? spec.values
      : [{ col: spec.value, op: spec.op || "sum", label: "" }];
  const filterCol = spec.filterCol || "";
  const slicerAllowed =
    spec.slicerSelected && spec.slicerSelected.length
      ? new Set(spec.slicerSelected.map(String))
      : null;
  const textFilter = (spec.filter || "").toLowerCase();
  const opNames = {
    sum: "Сумма",
    count: "Кол-во",
    average: "Среднее",
    min: "Мин",
    max: "Макс",
  };
  const allSlicerValues = new Set();
  for (const rec of records) {
    if (filterCol && rec[filterCol] != null && rec[filterCol] !== "")
      allSlicerValues.add(String(rec[filterCol]));
  }
  const rowKeys = new Map();
  const colKeys = new Set();
  const matrix = new Map();
  const colTotals = new Map();
  const rowTotals = new Map();
  const grandTotals = values.map(() => ({
    sum: 0,
    count: 0,
    min: Infinity,
    max: -Infinity,
  }));
  for (const rec of records) {
    if (filterCol && slicerAllowed && !slicerAllowed.has(String(rec[filterCol] ?? "")))
      continue;
    const rTuple = rowCols.map((c) => String(rec[c] ?? "").trim());
    if (rTuple.every((x) => !x)) continue;
    const rKey = rTuple.join(" / ");
    if (textFilter && !rKey.toLowerCase().includes(textFilter)) continue;
    const cKey = colCol ? String(rec[colCol] ?? "—").trim() || "—" : "__ALL__";
    rowKeys.set(rKey, rTuple);
    colKeys.add(cKey);
    values.forEach((vSpec, vi) => {
      const val = rec[vSpec.col];
      addBucket(matrix, `${rKey}\x00${cKey}\x00${vi}`, val);
      addBucket(colTotals, `${cKey}\x00${vi}`, val);
      addBucket(rowTotals, `${rKey}\x00${vi}`, val);
      const gt = grandTotals[vi];
      if (val !== "" && val !== null && val !== undefined) {
        const n = Number(val);
        if (Number.isFinite(n)) {
          gt.sum += n;
          gt.min = Math.min(gt.min, n);
          gt.max = Math.max(gt.max, n);
        }
        gt.count++;
      }
    });
  }
  const sortedCols = colCol ? [...colKeys].sort((a, b) => a.localeCompare(b, "ru")) : ["__ALL__"];
  const header = [...rowCols.map((c) => spec.headers?.[c] || c)];
  for (const cKey of sortedCols) {
    for (const vSpec of values) {
      const vLabel = vSpec.label || `${opNames[vSpec.op] || vSpec.op} (${spec.headers?.[vSpec.col] || vSpec.col})`;
      header.push(colCol ? `${cKey} · ${vLabel}` : vLabel);
    }
  }
  if (colCol) header.push("Итого");
  const hasPctShare = spec.calcField?.mode === "pctOfTotal";
  if (hasPctShare) header.push(spec.calcField.name || "% от итога");
  const grand0 = aggBucket(grandTotals[0], values[0]?.op || "sum") || 1;
  const rows = [];
  for (const [rKey, rTuple] of rowKeys) {
    const row = [...rTuple];
    for (const cKey of sortedCols) {
      values.forEach((vSpec, vi) => {
        row.push(aggBucket(matrix.get(`${rKey}\x00${cKey}\x00${vi}`), vSpec.op));
      });
    }
    if (colCol) row.push(aggBucket(rowTotals.get(`${rKey}\x000`), values[0].op));
    if (hasPctShare) {
      const v = aggBucket(rowTotals.get(`${rKey}\x000`), values[0].op);
      row.push(Math.round((v / grand0) * 10000) / 100);
    }
    rows.push(row);
  }
  const totalRow = rowCols.map((_, i) => (i === 0 ? "ИТОГО" : ""));
  for (const cKey of sortedCols) {
    values.forEach((vSpec, vi) => {
      totalRow.push(aggBucket(colTotals.get(`${cKey}\x00${vi}`), vSpec.op));
    });
  }
  if (colCol) totalRow.push(aggBucket(grandTotals[0], values[0].op));
  if (hasPctShare) totalRow.push(100);
  return {
    header,
    rows,
    totalRow,
    slicerValues: [...allSlicerValues].sort((a, b) => a.localeCompare(b, "ru")),
  };
}
export function decodeCSVText(bytes, encoding = "auto") {
  if (encoding === "windows-1251" || encoding === "cp1251")
    return new TextDecoder("windows-1251").decode(bytes);
  if (encoding === "utf-8") return new TextDecoder("utf-8").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1251").decode(bytes);
  }
}
export function csvRows(text) {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/)[0] || "";
  const sep = firstLine.includes(";")
    ? ";"
    : firstLine.includes("\t")
      ? "\t"
      : ",";
  const rows = [];
  let quoted = false,
    v = "",
    row = [];
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (quoted && clean[i + 1] === '"') {
        v += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === sep || ch === "\n")) {
      row.push(v);
      v = "";
      if (ch === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (ch !== "\r") v += ch;
  }
  if (quoted) throw Error("Проверьте кавычки в CSV");
  if (row.length || v) rows.push([...row, v]);
  return rows;
}

