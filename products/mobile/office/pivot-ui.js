import { computePivotMatrix } from "../cells";
import { $, dialog, modal, esc, toast } from "../common";
import { calculator, cell, rc } from "../formulas";

function readSourceTable(src, sheets, definedNames) {
  const calc = calculator(src.cells, sheets, definedNames);
  const cols = [
    ...new Set(Object.keys(src.cells).map((k) => k.replace(/\d+$/, ""))),
  ].sort((a, b) => rc(a + "1")[1] - rc(b + "1")[1]);
  const headers = {};
  for (const c of cols) headers[c] = String(calc(c + "1") || c);
  const rowSet = new Set();
  for (const k of Object.keys(src.cells)) {
    const r = rc(k)[0];
    if (r > 0) rowSet.add(r);
  }
  const records = [...rowSet]
    .sort((a, b) => a - b)
    .map((r) => {
      const rec = {};
      for (const c of cols) rec[c] = calc(c + (r + 1));
      return rec;
    });
  return { cols, headers, records };
}

export function rebuildPivotSheet(target, d, spec) {
  const src = d.sheets.find((s) => s.name === spec.source);
  if (!src) return toast("Исходный лист переименован или удалён");
  const { headers, records } = readSourceTable(src, d.sheets, d.definedNames);
  const res = computePivotMatrix(records, { ...spec, headers });
  const out = {};
  const styles = {};
  res.header.forEach((h, c) => {
    const id = cell(0, c);
    out[id] = String(h).replace(/^=/, "'=");
    styles[id] = { bold: true, fill: "#217346", color: "#ffffff" };
  });
  res.rows.forEach((row, r) => {
    row.forEach((v, c) => {
      const id = cell(r + 1, c);
      out[id] = typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v).replace(/^=/, "'=");
    });
  });
  const totalR = res.rows.length + 1;
  res.totalRow.forEach((v, c) => {
    const id = cell(totalR, c);
    out[id] = typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v);
    styles[id] = { bold: true, fill: "#d4ebdd" };
  });
  target.cells = out;
  target.styles = styles;
  target.rows = Math.max(30, totalR + 2);
  target.cols = Math.max(8, res.header.length);
  target.pivot = { ...spec, slicerValues: res.slicerValues };
  return res;
}

export function openPivotBuilder(d, sh, { commit, switchSheet }) {
  const src = sh.pivot
    ? d.sheets.find((s) => s.name === sh.pivot.source)
    : sh;
  if (!src) return toast("Исходный лист переименован или удалён");
  const { cols, headers } = readSourceTable(src, d.sheets, d.definedNames);
  if (cols.length < 2) return toast("Нужно два столбца с данными");
  const spec = sh.pivot || {};
  const colOpts = (selected, emptyLabel) =>
    (emptyLabel ? `<option value="">${emptyLabel}</option>` : "") +
    cols
      .map(
        (c) =>
          `<option value="${c}" ${selected === c ? "selected" : ""}>${c} · ${esc(headers[c])}</option>`,
      )
      .join("");
  const defRow = spec.rowCols?.[0] || spec.key || cols[0];
  const defRow2 = spec.rowCols?.[1] || "";
  const defCol = spec.colCol || "";
  const defVal = spec.values?.[0]?.col || spec.value || cols[1];
  const defOp = spec.values?.[0]?.op || spec.op || "sum";
  const defFilter = spec.filterCol || "";
  dialog(
    `<h3>Конструктор сводной таблицы</h3>` +
      `<div class="pivotGrid">` +
      `<label>Строки (1-й уровень)<select id="pvRow1">${colOpts(defRow)}</select></label>` +
      `<label>Строки (2-й уровень)<select id="pvRow2">${colOpts(defRow2, "Нет")}</select></label>` +
      `<label>Столбцы (кросс-табл.)<select id="pvCol">${colOpts(defCol, "Нет")}</select></label>` +
      `<label>Значения<select id="pvVal">${colOpts(defVal)}</select></label>` +
      `<label>Операция<select id="pvOp">` +
      [
        ["sum", "Сумма"],
        ["count", "Количество"],
        ["average", "Среднее"],
        ["min", "Минимум"],
        ["max", "Максимум"],
      ]
        .map(([v, l]) => `<option value="${v}" ${defOp === v ? "selected" : ""}>${l}</option>`)
        .join("") +
      `</select></label>` +
      `<label>Срез / Фильтр<select id="pvFilter">${colOpts(defFilter, "Без среза")}</select></label>` +
      `<label>Поиск в группе<input id="pvText" value="${esc(spec.filter || "")}"></label>` +
      `<label class="inlineCheck"><input id="pvPct" type="checkbox" ${spec.calcField?.mode === "pctOfTotal" ? "checked" : ""}> Вычисляемое поле: % от итога</label>` +
      `<label class="inlineCheck"><input id="pvChart" type="checkbox"> Добавить сводную диаграмму</label>` +
      `</div>` +
      `<button id="pvApply" class="primary">Построить сводную таблицу</button>`,
  );
  $("#pvApply").onclick = () => {
    const rowCols = [$("#pvRow1").value, $("#pvRow2").value].filter(Boolean);
    const nextSpec = {
      source: src.name,
      rowCols: [...new Set(rowCols)],
      colCol: $("#pvCol").value,
      values: [{ col: $("#pvVal").value, op: $("#pvOp").value }],
      filterCol: $("#pvFilter").value,
      slicerSelected: [],
      filter: $("#pvText").value.trim(),
      calcField: $("#pvPct").checked
        ? { mode: "pctOfTotal", name: "% от итога" }
        : null,
    };
    const makeChart = $("#pvChart").checked;
    modal.close();
    commit(() => {
      let target = sh;
      if (!sh.pivot) {
        let n = 1;
        while (d.sheets.some((s) => s.name === "Итоги " + n)) n++;
        target = { name: "Итоги " + n, cols: 8, cells: {}, styles: {} };
        d.sheets.push(target);
        switchSheet(d.sheets.length - 1);
      }
      const res = rebuildPivotSheet(target, d, nextSpec);
      if (!res?.rows?.length) throw Error("Нет групп с таким фильтром");
      if (makeChart) {
        const valCol = String.fromCharCode(65 + nextSpec.rowCols.length);
        target.charts = [
          {
            id: "ch_pivot_" + Date.now(),
            type: "column",
            title: "Сводная диаграмма",
            catCol: "A",
            series: [{ col: valCol, name: res.header[nextSpec.rowCols.length] || valCol, color: "#217346" }],
            start: 2,
            end: res.rows.length + 1,
            legend: true,
            dataLabels: false,
            x: 380,
            y: 48,
            w: 360,
            h: 230,
          },
        ];
        target.chart = target.charts[0];
      }
    }, true);
  };
}

export function renderPivotSlicerBar(host, d, sh, { commit }) {
  host.parentElement.querySelectorAll(".pivotSlicerBar").forEach((el) => el.remove());
  if (!sh.pivot) return;
  const bar = document.createElement("div");
  bar.className = "pivotSlicerBar";
  const label = document.createElement("b");
  label.textContent = "Сводная (" + sh.pivot.source + ")";
  bar.append(label);
  const vals = sh.pivot.slicerValues || [];
  if (sh.pivot.filterCol && vals.length) {
    const active = new Set(sh.pivot.slicerSelected || []);
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.textContent = "Все";
    allBtn.className = active.size === 0 ? "active" : "";
    allBtn.onclick = () =>
      commit(() => {
        sh.pivot.slicerSelected = [];
        rebuildPivotSheet(sh, d, sh.pivot);
      }, true);
    bar.append(allBtn);
    vals.slice(0, 12).forEach((v) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.textContent = v;
      chip.className = active.has(v) ? "active" : "";
      chip.onclick = () =>
        commit(() => {
          const next = new Set(sh.pivot.slicerSelected || []);
          if (next.has(v)) next.delete(v);
          else next.add(v);
          sh.pivot.slicerSelected = [...next];
          rebuildPivotSheet(sh, d, sh.pivot);
        }, true);
      bar.append(chip);
    });
  }
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "↻ Обновить";
  refresh.onclick = () =>
    commit(() => rebuildPivotSheet(sh, d, sh.pivot), true);
  const chartBtn = document.createElement("button");
  chartBtn.type = "button";
  chartBtn.textContent = "📊 Сводная диаграмма";
  chartBtn.onclick = () =>
    commit(() => {
      const nRows = sh.pivot.rowCols?.length || 1;
      const valCol = String.fromCharCode(65 + nRows);
      const lastData = Math.max(2, Object.keys(sh.cells).filter((k) => k.startsWith("A")).length - 1);
      sh.charts = [
        ...(sh.charts || []),
        {
          id: "ch_pivot_" + Date.now(),
          type: "column",
          title: "Сводная · " + sh.name,
          catCol: "A",
          series: [{ col: valCol, name: sh.cells[valCol + "1"] || valCol, color: "#217346" }],
          start: 2,
          end: lastData,
          legend: true,
          dataLabels: false,
          x: 380,
          y: 48,
          w: 360,
          h: 230,
        },
      ];
      sh.chart = sh.charts[0];
    }, true);
  bar.append(refresh, chartBtn);
  host.before(bar);
}
