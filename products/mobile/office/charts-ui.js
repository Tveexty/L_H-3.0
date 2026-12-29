import { chartTypeLabels, normalizeChart } from "../charts";
import { $, dialog, modal, esc, toast } from "../common";
import { column, rc } from "../formulas";

const PALETTE = [
  "#217346",
  "#2B579A",
  "#D97706",
  "#DC2626",
  "#7C3AED",
  "#0891B2",
  "#DB2777",
];

function collectSeriesData(chart, sheet, calc) {
  const c = normalizeChart(chart);
  const labels = [];
  for (let r = c.start; r <= c.end; r++) {
    const lbl = c.catCol ? String(calc(c.catCol + r) ?? "") : String(r);
    labels.push(lbl || String(r));
  }
  const series = c.series.map((s, si) => {
    const values = [];
    for (let r = c.start; r <= c.end; r++) {
      const raw = calc(s.col + r);
      const n = raw === "" ? NaN : Number(raw);
      values.push(Number.isFinite(n) ? n : 0);
    }
    return {
      ...s,
      color: s.color || PALETTE[si % PALETTE.length],
      values,
    };
  });
  return { chart: c, labels, series };
}

function buildHistogramBins(values, maxBins = 8) {
  const nums = values.filter(Number.isFinite);
  if (!nums.length) return [];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (min === max) return [{ label: String(min), count: nums.length }];
  const bins = Math.min(maxBins, Math.max(3, Math.ceil(Math.sqrt(nums.length))));
  const step = (max - min) / bins;
  const counts = Array(bins).fill(0);
  for (const v of nums) {
    const idx = Math.min(bins - 1, Math.floor((v - min) / step));
    counts[idx]++;
  }
  return counts.map((count, i) => ({
    label: `${(min + i * step).toFixed(0)}–${(min + (i + 1) * step).toFixed(0)}`,
    count,
  }));
}

export function renderChartSVG(rawChart, sheet, calc, w = 360, h = 210) {
  const { chart, labels, series } = collectSeriesData(rawChart, sheet, calc);
  const padL = 38,
    padR = 14,
    padT = chart.title ? 26 : 12,
    padB = chart.legend ? 42 : 24;
  const pw = Math.max(60, w - padL - padR);
  const ph = Math.max(50, h - padT - padB);
  const x0 = padL,
    y0 = padT;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="lumaChartSvg">`,
    `<rect width="${w}" height="${h}" fill="#ffffff" rx="4"/>`,
  ];
  if (chart.title) {
    parts.push(
      `<text x="${w / 2}" y="16" text-anchor="middle" font-size="11" font-weight="700" fill="#1e293b">${esc(chart.title)}</text>`,
    );
  }
  const allVals = series.flatMap((s) => s.values);
  const maxVal = Math.max(1, ...allVals.map((v) => Math.abs(v)));
  const minVal = Math.min(0, ...allVals);
  const range = Math.max(1e-9, maxVal - minVal);
  const yOf = (v) => y0 + ph - ((v - minVal) / range) * ph;
  const n = Math.max(1, labels.length);
  const drawGrid = () => {
    for (let i = 0; i <= 4; i++) {
      const yy = y0 + (ph * i) / 4;
      const val = maxVal - (range * i) / 4;
      parts.push(
        `<line x1="${x0}" y1="${yy}" x2="${x0 + pw}" y2="${yy}" stroke="#e2e8f0" stroke-width="1"/>`,
        `<text x="${x0 - 4}" y="${yy + 3}" text-anchor="end" font-size="8" fill="#64748b">${Math.abs(val) >= 1000 ? (val / 1000).toFixed(1) + "k" : val.toFixed(0)}</text>`,
      );
    }
  };
  if (chart.type === "pie" || chart.type === "doughnut") {
    const vals = series[0].values.map((v) => Math.max(0, v));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = w / 2,
      cy = y0 + ph / 2,
      rad = Math.min(pw, ph) * 0.44;
    let a = -Math.PI / 2;
    vals.forEach((v, i) => {
      if (v <= 0) return;
      const frac = v / total;
      const a2 = a + frac * Math.PI * 2;
      const x1 = cx + rad * Math.cos(a),
        y1 = cy + rad * Math.sin(a);
      const x2 = cx + rad * Math.cos(a2),
        y2 = cy + rad * Math.sin(a2);
      const large = frac > 0.5 ? 1 : 0;
      const color = PALETTE[i % PALETTE.length];
      if (frac >= 0.999) {
        parts.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${color}"/>`);
      } else {
        parts.push(
          `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${rad} ${rad} 0 ${large} 1 ${x2} ${y2} Z" fill="${color}" stroke="#fff" stroke-width="1"/>`,
        );
      }
      if (chart.dataLabels && frac > 0.06) {
        const mid = (a + a2) / 2;
        parts.push(
          `<text x="${cx + rad * 0.65 * Math.cos(mid)}" y="${cy + rad * 0.65 * Math.sin(mid)}" text-anchor="middle" font-size="8" font-weight="700" fill="#fff">${Math.round(frac * 100)}%</text>`,
        );
      }
      a = a2;
    });
    if (chart.type === "doughnut") {
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${rad * 0.5}" fill="#fff"/>`,
      );
    }
  } else if (chart.type === "radar") {
    const cx = w / 2,
      cy = y0 + ph / 2,
      rad = Math.min(pw, ph) * 0.42;
    for (let ring = 1; ring <= 3; ring++) {
      const rr = (rad * ring) / 3;
      const pts = labels.map((_, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
        return `${cx + rr * Math.cos(ang)},${cy + rr * Math.sin(ang)}`;
      });
      parts.push(
        `<polygon points="${pts.join(" ")}" fill="none" stroke="#cbd5e1" stroke-width="1"/>`,
      );
    }
    labels.forEach((lbl, i) => {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      const lx = cx + (rad + 10) * Math.cos(ang),
        ly = cy + (rad + 10) * Math.sin(ang);
      parts.push(
        `<line x1="${cx}" y1="${cy}" x2="${cx + rad * Math.cos(ang)}" y2="${cy + rad * Math.sin(ang)}" stroke="#e2e8f0"/>`,
        `<text x="${lx}" y="${ly + 3}" text-anchor="middle" font-size="7.5" fill="#475569">${esc(lbl.slice(0, 7))}</text>`,
      );
    });
    series.forEach((s) => {
      const pts = s.values.map((v, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
        const rr = (Math.max(0, v) / maxVal) * rad;
        return `${cx + rr * Math.cos(ang)},${cy + rr * Math.sin(ang)}`;
      });
      parts.push(
        `<polygon points="${pts.join(" ")}" fill="${s.color}33" stroke="${s.color}" stroke-width="2"/>`,
      );
    });
  } else if (chart.type === "histogram") {
    drawGrid();
    const bins = buildHistogramBins(series[0].values);
    const bMax = Math.max(1, ...bins.map((b) => b.count));
    const bw = pw / Math.max(1, bins.length);
    bins.forEach((b, i) => {
      const bh = (b.count / bMax) * ph;
      const bx = x0 + i * bw + 1,
        by = y0 + ph - bh;
      parts.push(
        `<rect x="${bx}" y="${by}" width="${Math.max(2, bw - 2)}" height="${bh}" fill="${series[0].color}" rx="1"/>`,
        `<text x="${bx + bw / 2}" y="${y0 + ph + 11}" text-anchor="middle" font-size="7.5" fill="#475569">${esc(b.label)}</text>`,
      );
      if (chart.dataLabels) {
        parts.push(
          `<text x="${bx + bw / 2}" y="${Math.max(y0 + 8, by - 2)}" text-anchor="middle" font-size="7.5" fill="#1e293b">${b.count}</text>`,
        );
      }
    });
  } else if (chart.type === "bar") {
    const stepY = ph / n;
    const bh = (stepY * 0.72) / Math.max(1, series.length);
    labels.forEach((lbl, i) => {
      const gy = y0 + i * stepY;
      parts.push(
        `<text x="${x0 - 4}" y="${gy + stepY / 2 + 3}" text-anchor="end" font-size="8" fill="#475569">${esc(lbl.slice(0, 8))}</text>`,
      );
      series.forEach((s, si) => {
        const v = Math.max(0, s.values[i]);
        const bw = (v / maxVal) * pw;
        const by = gy + stepY * 0.14 + si * bh;
        parts.push(
          `<rect x="${x0}" y="${by}" width="${bw}" height="${Math.max(2, bh - 1)}" fill="${s.color}" rx="1"/>`,
        );
      });
    });
  } else if (chart.type === "scatter") {
    drawGrid();
    const xs = labels.map((l, i) => {
      const num = Number(l);
      return Number.isFinite(num) ? num : i + 1;
    });
    const minX = Math.min(...xs),
      maxX = Math.max(...xs);
    const rx = Math.max(1e-9, maxX - minX);
    series.forEach((s) => {
      s.values.forEach((v, i) => {
        const px = x0 + ((xs[i] - minX) / rx) * pw;
        const py = yOf(v);
        parts.push(`<circle cx="${px}" cy="${py}" r="3.5" fill="${s.color}"/>`);
      });
    });
  } else if (chart.type === "line" || chart.type === "area") {
    drawGrid();
    series.forEach((s) => {
      const coords = s.values.map((v, i) => [
        x0 + (n > 1 ? (i / (n - 1)) * pw : pw / 2),
        yOf(v),
      ]);
      const d = coords
        .map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`)
        .join(" ");
      if (chart.type === "area") {
        parts.push(
          `<path d="${d} L ${coords.at(-1)[0]} ${yOf(0)} L ${coords[0][0]} ${yOf(0)} Z" fill="${s.color}2e"/>`,
        );
      }
      parts.push(
        `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linecap="round"/>`,
      );
      coords.forEach(([x, y], i) => {
        parts.push(`<circle cx="${x}" cy="${y}" r="2.8" fill="${s.color}"/>`);
        if (chart.dataLabels) {
          parts.push(
            `<text x="${x}" y="${Math.max(y0 + 8, y - 5)}" text-anchor="middle" font-size="7.5" fill="#1e293b">${s.values[i]}</text>`,
          );
        }
      });
    });
    labels.forEach((lbl, i) => {
      if (n <= 10 || i % Math.ceil(n / 8) === 0) {
        const x = x0 + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
        parts.push(
          `<text x="${x}" y="${y0 + ph + 11}" text-anchor="middle" font-size="7.5" fill="#475569">${esc(lbl.slice(0, 6))}</text>`,
        );
      }
    });
  } else {
    // column or combo
    drawGrid();
    const zeroY = yOf(0);
    const barSeries =
      chart.type === "combo" && series.length > 1 ? [series[0]] : series;
    const lineSeries =
      chart.type === "combo" && series.length > 1 ? series.slice(1) : [];
    const gw = pw / n;
    const bw = (gw * 0.72) / Math.max(1, barSeries.length);
    labels.forEach((lbl, i) => {
      const gx = x0 + i * gw;
      barSeries.forEach((s, si) => {
        const v = s.values[i];
        const vy = yOf(v);
        const bh = Math.abs(zeroY - vy);
        const bx = gx + gw * 0.14 + si * bw;
        parts.push(
          `<rect x="${bx}" y="${Math.min(vy, zeroY)}" width="${Math.max(2, bw - 1)}" height="${bh}" fill="${s.color}" rx="1"/>`,
        );
        if (chart.dataLabels) {
          parts.push(
            `<text x="${bx + bw / 2}" y="${Math.max(y0 + 8, vy - 2)}" text-anchor="middle" font-size="7" fill="#1e293b">${v}</text>`,
          );
        }
      });
      if (n <= 10 || i % Math.ceil(n / 8) === 0) {
        parts.push(
          `<text x="${gx + gw / 2}" y="${y0 + ph + 11}" text-anchor="middle" font-size="7.5" fill="#475569">${esc(lbl.slice(0, 6))}</text>`,
        );
      }
    });
    lineSeries.forEach((s) => {
      const coords = s.values.map((v, i) => [x0 + i * gw + gw / 2, yOf(v)]);
      const d = coords
        .map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`)
        .join(" ");
      parts.push(
        `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.2"/>`,
      );
      coords.forEach(([x, y]) =>
        parts.push(`<circle cx="${x}" cy="${y}" r="3" fill="${s.color}"/>`),
      );
    });
  }
  if (chart.legend) {
    const legItems =
      chart.type === "pie" || chart.type === "doughnut"
        ? labels.slice(0, 6).map((l, i) => [l, PALETTE[i % PALETTE.length]])
        : series.map((s) => [s.name || s.col, s.color]);
    let lx = 10;
    legItems.forEach(([name, clr]) => {
      if (lx > w - 50) return;
      parts.push(
        `<rect x="${lx}" y="${h - 14}" width="8" height="8" rx="1" fill="${clr}"/>`,
        `<text x="${lx + 11}" y="${h - 7}" font-size="8" fill="#334155">${esc(String(name).slice(0, 12))}</text>`,
      );
      lx += Math.min(90, 22 + String(name).slice(0, 12).length * 5.2);
    });
  }
  parts.push("</svg>");
  return parts.join("");
}

export function renderFloatingCharts(stage, sheet, calc, { edit, remove, moved }) {
  stage.querySelectorAll(".sheetChartCard").forEach((el) => el.remove());
  const list = sheet.charts || (sheet.chart ? [normalizeChart(sheet.chart, 0)] : []);
  if (!list.length) return;
  for (let idx = 0; idx < list.length; idx++) {
    const ch = normalizeChart(list[idx], idx);
    const card = document.createElement("div");
    card.className = "sheetChartCard";
    card.dataset.chartId = ch.id;
    Object.assign(card.style, {
      left: (ch.x ?? 420 + (idx % 2) * 30) + "px",
      top: (ch.y ?? 60 + idx * 24) + "px",
      width: (ch.w ?? 360) + "px",
      height: (ch.h ?? 240) + "px",
    });
    const head = document.createElement("div");
    head.className = "chartCardHead";
    const title = document.createElement("span");
    title.textContent = ch.title || "Диаграмма";
    const btns = document.createElement("div");
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "✎";
    editBtn.title = "Изменить диаграмму";
    editBtn.onclick = (e) => {
      e.stopPropagation();
      edit(idx);
    };
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "×";
    delBtn.title = "Удалить диаграмму";
    delBtn.onclick = (e) => {
      e.stopPropagation();
      remove(idx);
    };
    btns.append(editBtn, delBtn);
    head.append(title, btns);
    const body = document.createElement("div");
    body.className = "chartCardBody";
    body.innerHTML = renderChartSVG(
      ch,
      sheet,
      calc,
      Math.max(200, (ch.w ?? 360) - 8),
      Math.max(130, (ch.h ?? 240) - 32),
    );
    const resizer = document.createElement("div");
    resizer.className = "chartCardResize";
    card.append(head, body, resizer);
    stage.append(card);
    head.onpointerdown = (e) => {
      if (e.target.closest("button")) return;
      e.preventDefault();
      head.setPointerCapture(e.pointerId);
      const sx = e.clientX,
        sy = e.clientY,
        ox = ch.x ?? 420,
        oy = ch.y ?? 60;
      head.onpointermove = (p) => {
        if (p.pointerId !== e.pointerId) return;
        ch.x = Math.max(0, ox + p.clientX - sx);
        ch.y = Math.max(0, oy + p.clientY - sy);
        card.style.left = ch.x + "px";
        card.style.top = ch.y + "px";
      };
      head.onlostpointercapture = () => {
        head.onpointermove = null;
        moved(idx, ch);
      };
    };
    resizer.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      resizer.setPointerCapture(e.pointerId);
      const sx = e.clientX,
        sy = e.clientY,
        ow = ch.w ?? 360,
        oh = ch.h ?? 240;
      resizer.onpointermove = (p) => {
        if (p.pointerId !== e.pointerId) return;
        ch.w = Math.max(220, ow + p.clientX - sx);
        ch.h = Math.max(150, oh + p.clientY - sy);
        card.style.width = ch.w + "px";
        card.style.height = ch.h + "px";
        body.innerHTML = renderChartSVG(ch, sheet, calc, ch.w - 8, ch.h - 32);
      };
      resizer.onlostpointercapture = () => {
        resizer.onpointermove = null;
        moved(idx, ch);
      };
    };
  }
}

export function openChartEditor(sheet, cells, calc, selected, editIdx, onSave, onDelete) {
  const existing =
    editIdx != null && sheet.charts?.[editIdx]
      ? normalizeChart(sheet.charts[editIdx], editIdx)
      : null;
  const selCol = column(rc(selected)[1]);
  const usedCols = [
    ...new Set(Object.keys(cells).map((k) => k.replace(/\d+$/, ""))),
  ].sort((a, b) => rc(a + "1")[1] - rc(b + "1")[1]);
  const numericCols = usedCols.filter((c) =>
    Object.keys(cells).some(
      (k) => k.replace(/\d+$/, "") === c && cells[k] !== "" && Number.isFinite(+calc(k)),
    ),
  );
  if (!numericCols.length && !existing) {
    return toast("Выберите столбец с числами");
  }
  const activeCol = numericCols.includes(selCol) ? selCol : numericCols[0] || selCol;
  const rowNums = Object.keys(cells)
    .filter((k) => k.replace(/\d+$/, "") === activeCol)
    .map((k) => +k.slice(activeCol.length))
    .filter((r) => Number.isFinite(+calc(activeCol + r)))
    .sort((a, b) => a - b);
  if (!existing && (!rowNums.length || rowNums.at(-1) - rowNums[0] >= 1000)) {
    return toast(
      rowNums.length
        ? "Разброс значений больше 1000 строк"
        : "Выберите столбец с числами",
    );
  }
  const draft = existing
    ? structuredClone(existing)
    : {
        id: "ch_" + Date.now(),
        type: "column",
        title: "Диаграмма · столбец " + activeCol,
        catCol: usedCols.find((c) => c !== activeCol) || "",
        series: [
          {
            col: activeCol,
            name: String(calc(activeCol + "1") || activeCol),
            color: PALETTE[0],
          },
        ],
        start: rowNums[0],
        end: rowNums.at(-1),
        legend: true,
        dataLabels: false,
        x: 480 + ((sheet.charts?.length || 0) % 2) * 370,
        y: 44 + Math.floor((sheet.charts?.length || 0) / 2) * 260,
        w: 360,
        h: 240,
      };
  const seriesOptions = (numericCols.length ? numericCols : [activeCol])
    .map((c, i) => {
      const checked = draft.series.some((s) => s.col === c);
      return `<label class="inlineCheck"><input type="checkbox" class="chSer" value="${c}" data-idx="${i}" ${checked ? "checked" : ""}> ${c}${cells[c + "1"] ? " · " + esc(cells[c + "1"]) : ""}</label>`;
    })
    .join("");
  dialog(
    `<h3>${existing ? "Редактор диаграммы" : "Новая диаграмма"}</h3>` +
      `<div id="chartPreview"></div>` +
      `<div class="chartFormGrid">` +
      `<label>Тип<select id="chartType">${chartTypeLabels.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>` +
      `<label>Заголовок<input id="chartTitle" value="${esc(draft.title)}"></label>` +
      `<label>Категории (ось X)<select id="chartCat"><option value="">Номера строк</option>${usedCols.map((c) => `<option value="${c}">${c}</option>`).join("")}</select></label>` +
      `<label>Строки<span class="row"><input id="chartStart" type="number" min="1" value="${draft.start}" style="width:72px">–<input id="chartEnd" type="number" min="1" value="${draft.end}" style="width:72px"></span></label>` +
      `</div>` +
      `<div class="chartSeriesPick"><b>Ряды данных</b>${seriesOptions}</div>` +
      `<div class="row"><label class="inlineCheck"><input id="chartLegend" type="checkbox" ${draft.legend ? "checked" : ""}> Легенда</label><label class="inlineCheck"><input id="chartLabels" type="checkbox" ${draft.dataLabels ? "checked" : ""}> Подписи</label></div>` +
      `<button id="saveChart" class="primary">Сохранить диаграмму в XLSX</button>` +
      (existing || sheet.chart
        ? `<button id="dropChart">Удалить диаграмму ${esc(draft.series[0]?.col || "")}</button>`
        : ""),
  );
  $("#chartType").value = draft.type;
  $("#chartCat").value = draft.catCol || "";
  function readDraft() {
    draft.type = $("#chartType").value;
    draft.title = $("#chartTitle").value.trim();
    draft.catCol = $("#chartCat").value;
    draft.start = Math.max(1, parseInt($("#chartStart").value, 10) || 1);
    draft.end = Math.max(draft.start, parseInt($("#chartEnd").value, 10) || draft.start);
    draft.legend = $("#chartLegend").checked;
    draft.dataLabels = $("#chartLabels").checked;
    const picked = [...modal.querySelectorAll(".chSer:checked")].map((el) => el.value);
    draft.series = (picked.length ? picked : [activeCol]).map((col, i) => ({
      col,
      name: String(calc(col + "1") && !Number.isFinite(+calc(col + "1")) ? calc(col + "1") : col),
      color: PALETTE[i % PALETTE.length],
    }));
    draft.col = draft.series[0].col;
    $("#chartPreview").innerHTML = renderChartSVG(draft, sheet, calc, 360, 180);
  }
  modal.querySelectorAll("#chartType,#chartTitle,#chartCat,#chartStart,#chartEnd,#chartLegend,#chartLabels,.chSer").forEach((el) => {
    el.oninput = el.onchange = readDraft;
  });
  readDraft();
  $("#saveChart").onclick = () => {
    readDraft();
    if (draft.end - draft.start >= 1000)
      return toast("Разброс значений больше 1000 строк");
    onSave(draft, editIdx);
    modal.close();
  };
  const drop = $("#dropChart");
  if (drop) {
    drop.onclick = () => {
      onDelete(editIdx ?? 0);
      modal.close();
    };
  }
}
