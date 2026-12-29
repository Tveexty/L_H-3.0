import { formulaPicker } from "./formula-picker";
import { sheetRibbon, showCell, summaries } from "./sheet-ribbon";
import { valid, displayNumber } from "./cells";
import { openChartEditor, renderFloatingCharts } from "./office/charts-ui";
import { renderPivotSlicerBar } from "./office/pivot-ui";
import {
  $,
  click,
  button,
  dialog,
  modal,
  icons,
  esc,
  historyFor,
  toast,
} from "./common";
import {
  calculator,
  column,
  rc,
  maxRows,
  maxCols,
  cell,
  shiftFormula,
  renameReferences,
} from "./formulas";
function freezeDims(sh) {
  if (!sh.freeze) return { rows: 0, cols: 0 };
  if (typeof sh.freeze === "object")
    return { rows: sh.freeze.rows || 0, cols: sh.freeze.cols || 0 };
  return { rows: 1, cols: 1 };
}
function extractFormulaRefs(formula) {
  if (!formula?.startsWith("=")) return [];
  const refs = [];
  const cleaned = formula.replace(/"(?:[^"]|"")*"/g, "");
  for (const m of cleaned.matchAll(
    /(?:(?:'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!)?\$?([A-Z]{1,3})\$?([1-9]\d*)(?::\$?([A-Z]{1,3})\$?([1-9]\d*))?/giu,
  )) {
    try {
      const [r1, c1] = rc(m[1].toUpperCase() + m[2]);
      const [r2, c2] = m[3] ? rc(m[3].toUpperCase() + m[4]) : [r1, c1];
      refs.push({
        r1: Math.min(r1, r2),
        r2: Math.max(r1, r2),
        c1: Math.min(c1, c2),
        c2: Math.max(c1, c2),
      });
    } catch {}
  }
  return refs;
}
export function workbook(d, change) {
  if (!d.sheets)
    d.sheets = [{ name: "Лист 1", cells: d.cells, rows: d.rows, cols: d.cols }];
  delete d.cells;
  d.definedNames ??= {};
  let index = 0,
    selected = "A1",
    sheet;
  const history = historyFor(
    () =>
      structuredClone({
        sheets: d.sheets,
        definedNames: d.definedNames,
        index,
        selected,
      }),
    (snapshot) => {
      d.sheets = snapshot.sheets;
      d.definedNames = snapshot.definedNames || {};
      index = snapshot.index;
      selected = snapshot.selected;
      grid();
      change();
    },
    20,
  );
  const work = $("#work");
  const clip = {};
  function grid() {
    for (const n of document.querySelectorAll(".quick #undo,.quick #redo"))
      n.remove();
    sheet = d.sheets[index];
    sheet.styles ??= {};
    if (sheet.chart && !sheet.charts?.length) {
      sheet.charts = [
        {
          id: "ch_legacy",
          type: "column",
          title: "Столбец " + sheet.chart.col,
          catCol: "",
          series: [{ col: sheet.chart.col, name: sheet.chart.col, color: "#217346" }],
          start: sheet.chart.start,
          end: sheet.chart.end,
          legend: true,
          dataLabels: false,
          x: 420,
          y: 60,
          w: 360,
          h: 240,
        },
      ];
    }
    const { cells, rows, cols } = sheet;
    work.innerHTML =
      '<nav class="ribbon">' +
      button("undo", "undo-2", "Отменить") +
      button("redo", "redo-2", "Повторить") +
      button("range", "pen-tool", "Выделять диапазон") +
      '<button id="dataTools">Данные</button><select aria-label="Формат чисел" id="numberFormat"><option value="0">Общий</option><option value="2">0,00</option><option value="10">Проценты</option><option value="3">Тысячи</option></select>' +
      '<button id="sum">ƒx Формулы</button>' +
      button("freeze", "layers", "Закрепить первую строку и столбец") +
      button("chart", "chart-column", "Диаграмма по столбцу") +
      button("bold", "bold", "Полужирный") +
      '<button id="shade">Заливка</button><button id="row">+ Строка</button><button id="col">+ Столбец</button><button id="rename">Управление листом</button></nav>' +
      '<div class="row formula"><b id="address"></b><button id="insertFn" aria-label="Вставить функцию">ƒx</button><input id="formula" aria-label="Строка формул" autocomplete="off"></div>' +
      '<div class="sheet"><div class="gridSurface"><table><colgroup></colgroup><thead><tr></tr></thead><tbody></tbody></table></div></div><nav class="tabs">' +
      button("addSheet", "plus", "Новый лист") +
      d.sheets
        .map(
          (s, i) =>
            '<button class="' +
            (index === i ? "active" : "") +
            '" id="sheet' +
            i +
            '"' +
            (s.tabColor
              ? ' style="border-bottom:3px solid ' + esc(s.tabColor) + '"'
              : "") +
            ">" +
            esc(s.name) +
            "</button>",
        )
        .join("") +
      '</nav><small id="sheetStatus" class="statusline"></small>';
    const table = $("tbody"),
      bar = $("#formula");
    let calc = calculator(cells, d.sheets, d.definedNames),
      range = [selected],
      rangeMode = false;
    let ui,
      summary = summaries(sheet, calc);
    function status() {
      const values = range.map(calc).filter((x) => x !== ""),
        numbers = values.filter((v) => Number.isFinite(+v)).map(Number),
        sum = numbers.reduce((a, b) => a + b, 0),
        min = numbers.length ? Math.min(...numbers) : null,
        max = numbers.length ? Math.max(...numbers) : null;
      $("#sheetStatus").textContent =
        "Среднее " +
        (numbers.length
          ? (sum / numbers.length).toLocaleString("ru-RU")
          : "—") +
        "　Мин " +
        (min != null ? min.toLocaleString("ru-RU") : "—") +
        "　Макс " +
        (max != null ? max.toLocaleString("ru-RU") : "—") +
        "　Количество " +
        values.length +
        "　Сумма " +
        sum.toLocaleString("ru-RU");
      if (!ui) return;
      const st = sheet.styles[selected] || {};
      $("#numberFormat").value = st.format || 0;
      $("#size").value = st.size || 11;
      $("#family").value = st.family || "Calibri";
      for (const k of ["bold", "italic", "underline", "wrap"])
        $("#" + k).classList.toggle("primary", !!st[k]);
    }
    function display(k) {
      return displayNumber(calc(k), sheet.styles[k]);
    }
    function drawRefHighlights() {
      table
        .querySelectorAll(".refColor0,.refColor1,.refColor2,.refColor3,.refColor4")
        .forEach((el) =>
          el.classList.remove(
            "refColor0",
            "refColor1",
            "refColor2",
            "refColor3",
            "refColor4",
          ),
        );
      if (document.activeElement !== bar || !bar.value.startsWith("=")) return;
      const refs = extractFormulaRefs(bar.value);
      refs.slice(0, 5).forEach((box, idx) => {
        for (const inp of table.querySelectorAll("input")) {
          const [r, c] = rc(inp.id);
          if (r >= box.r1 && r <= box.r2 && c >= box.c1 && c <= box.c2)
            inp.classList.add("refColor" + (idx % 5));
        }
      });
    }
    function placeFillHandle() {
      table.querySelectorAll(".fillHandle").forEach((el) => el.remove());
      if (sheet.protected) return;
      const anchor = range.at(-1) || selected;
      const inp = $("#" + anchor);
      if (!inp) return;
      const handle = document.createElement("div");
      handle.className = "fillHandle";
      handle.title = "Протяните для автозаполнения";
      inp.parentElement.append(handle);
      handle.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const [sr, sc] = rc(range[0] || selected);
        const startVal = cells[cell(sr, sc)] || "";
        const num = Number(startVal);
        const isNum =
          startVal !== "" &&
          !startVal.startsWith("=") &&
          Number.isFinite(num);
        let targetId = anchor;
        handle.setPointerCapture(e.pointerId);
        handle.onpointermove = (p) => {
          if (p.pointerId !== e.pointerId) return;
          const under = document.elementFromPoint(p.clientX, p.clientY);
          const cellInp = under?.closest("td")?.querySelector("input");
          if (cellInp?.id) {
            targetId = cellInp.id;
            extend(targetId);
          }
        };
        handle.onlostpointercapture = () => {
          handle.onpointermove = null;
          if (targetId === anchor) return;
          const [tr, tc] = rc(targetId);
          history.checkpoint();
          for (let r = Math.min(sr, tr); r <= Math.max(sr, tr); r++) {
            for (let c = Math.min(sc, tc); c <= Math.max(sc, tc); c++) {
              const dr = r - sr,
                dc = c - sc;
              if (dr === 0 && dc === 0) continue;
              const k = cell(r, c);
              cells[k] = isNum
                ? String(num + dr + dc)
                : startVal.startsWith("=")
                  ? shiftFormula(startVal, dr, dc)
                  : startVal;
              if (sheet.styles[cell(sr, sc)])
                sheet.styles[k] = structuredClone(sheet.styles[cell(sr, sc)]);
            }
          }
          sheet.rows = Math.max(sheet.rows, Math.max(sr, tr) + 1);
          sheet.cols = Math.max(sheet.cols, Math.max(sc, tc) + 1);
          change();
          refresh();
        };
      };
    }
    function refreshCharts() {
      renderFloatingCharts(stage, sheet, calc, {
        edit(idx) {
          openChartEditor(
            sheet,
            cells,
            calc,
            selected,
            idx,
            (draft, eIdx) => {
              history.checkpoint();
              sheet.charts ??= [];
              if (eIdx != null) sheet.charts[eIdx] = draft;
              else sheet.charts.push(draft);
              sheet.chart = {
                col: sheet.charts[0].series[0].col,
                start: sheet.charts[0].start,
                end: sheet.charts[0].end,
              };
              change();
              refreshCharts();
            },
            (dIdx) => {
              history.checkpoint();
              sheet.charts?.splice(dIdx, 1);
              if (sheet.charts?.length) {
                sheet.chart = {
                  col: sheet.charts[0].series[0].col,
                  start: sheet.charts[0].start,
                  end: sheet.charts[0].end,
                };
              } else delete sheet.chart;
              change();
              refreshCharts();
            },
          );
        },
        remove(idx) {
          history.checkpoint();
          sheet.charts?.splice(idx, 1);
          if (sheet.charts?.length) {
            sheet.chart = {
              col: sheet.charts[0].series[0].col,
              start: sheet.charts[0].start,
              end: sheet.charts[0].end,
            };
          } else delete sheet.chart;
          change();
          refreshCharts();
        },
        moved() {
          change();
        },
      });
    }
    function refresh() {
      calc = calculator(cells, d.sheets, d.definedNames);
      summary = summaries(sheet, calc);
      paint(true);
      bar.value = cells[selected] || "";
      status();
      refreshCharts();
    }
    const viewport = $(".sheet"),
      stage = $(".gridSurface"),
      pane = $(".gridSurface table");
    const defW = () => sheet.cellWidth || 108;
    const defH = () => sheet.rowHeight || 42;
    const colW = (c) =>
      Math.max(44, Math.min(480, Number(sheet.colWidths?.[c]) || defW()));
    const rowH = (r) =>
      Math.max(24, Math.min(320, Number(sheet.rowHeights?.[r]) || defH()));
    const colOffset = (c) => {
      const dw = defW();
      let off = c * dw;
      for (const [k, v] of Object.entries(sheet.colWidths || {})) {
        const ci = Number(k);
        if (Number.isInteger(ci) && ci >= 0 && ci < c && Number(v) > 0) {
          off += Math.max(44, Math.min(480, Number(v))) - dw;
        }
      }
      return off;
    };
    const rowOffset = (rLocal, pageStart) => {
      const dh = defH();
      let off = rLocal * dh;
      const limit = pageStart + rLocal;
      for (const [k, v] of Object.entries(sheet.rowHeights || {})) {
        const ri = Number(k);
        if (
          Number.isInteger(ri) &&
          ri >= pageStart &&
          ri < limit &&
          Number(v) > 0
        ) {
          off += Math.max(24, Math.min(320, Number(v))) - dh;
        }
      }
      return off;
    };
    const colAtX = (px) => {
      const custom = Object.entries(sheet.colWidths || {})
        .map(([k, v]) => [Number(k), Math.max(44, Math.min(480, Number(v) || defW()))])
        .filter(([k]) => Number.isInteger(k) && k >= 0)
        .sort((a, b) => a[0] - b[0]);
      if (!custom.length) return Math.max(0, Math.floor(px / defW()));
      const dw = defW();
      let curX = 0;
      let curC = 0;
      for (const [ci, cw] of custom) {
        const gap = ci - curC;
        if (gap > 0) {
          if (px < curX + gap * dw) return curC + Math.floor((px - curX) / dw);
          curX += gap * dw;
        }
        if (px < curX + cw) return ci;
        curX += cw;
        curC = ci + 1;
      }
      return curC + Math.floor((px - curX) / dw);
    };
    const rowAtY = (py, pageStart) => {
      const custom = Object.entries(sheet.rowHeights || {})
        .map(([k, v]) => [Number(k), Math.max(24, Math.min(320, Number(v) || defH()))])
        .filter(([k]) => Number.isInteger(k) && k >= pageStart)
        .sort((a, b) => a[0] - b[0]);
      if (!custom.length) return Math.max(0, Math.floor(py / defH()));
      const dh = defH();
      let curY = 0;
      let curR = 0;
      for (const [riAbs, rh] of custom) {
        const ri = riAbs - pageStart;
        const gap = ri - curR;
        if (gap > 0) {
          if (py < curY + gap * dh) return curR + Math.floor((py - curY) / dh);
          curY += gap * dh;
        }
        if (py < curY + rh) return ri;
        curY += rh;
        curR = ri + 1;
      }
      return curR + Math.floor((py - curY) / dh);
    };
    const totalColDelta = () => {
      const dw = defW();
      let dlt = 0;
      for (const [k, v] of Object.entries(sheet.colWidths || {})) {
        const ci = Number(k);
        if (Number.isInteger(ci) && ci >= 0 && ci < maxCols && Number(v) > 0) {
          dlt += Math.max(44, Math.min(480, Number(v))) - dw;
        }
      }
      return dlt;
    };
    const totalRowDelta = (pageStart, max) => {
      const dh = defH();
      let dlt = 0;
      for (const [k, v] of Object.entries(sheet.rowHeights || {})) {
        const ri = Number(k);
        if (
          Number.isInteger(ri) &&
          ri >= pageStart &&
          ri < pageStart + max &&
          Number(v) > 0
        ) {
          dlt += Math.max(24, Math.min(320, Number(v))) - dh;
        }
      }
      return dlt;
    };
    let last = "",
      filter = "",
      visibleRows = null;
    function paint(force = false) {
      const fr = freezeDims(sheet);
      const freeze = fr.rows > 0 || fr.cols > 0 ? 1 : 0;
      const width = defW(),
        height = defH();
      // Chromium limits an element's height. Page the workbook in 100k row windows.
      const pageStart = Math.floor(rc(selected)[0] / 100000) * 100000;
      const max = visibleRows?.length ?? Math.min(100000, maxRows - pageStart);
      const y = Math.max(0, rowAtY(viewport.scrollTop, pageStart) - 5),
        x = Math.max(0, colAtX(viewport.scrollLeft) - 5);
      const count = Math.ceil(viewport.clientHeight / Math.min(height, 36)) + 12,
        colsShown = Math.ceil(viewport.clientWidth / Math.min(width, 84)) + 12;
      const signature = [x, y, count, colsShown, fr.rows, fr.cols].join("/");
      stage.style.width =
        Math.max(100, maxCols * width + totalColDelta() + 64) + "px";
      stage.style.height =
        Math.max(
          100,
          max * height + (visibleRows ? 0 : totalRowDelta(pageStart, max)) + 44,
        ) + "px";
      // Resizing for the IME must not destroy the input receiving that IME.
      if (
        !force &&
        table.contains(document.activeElement) &&
        document.activeElement.matches("input")
      ) {
        const [r, c] = rc(document.activeElement.id);
        const row = visibleRows ? visibleRows.indexOf(r) : r - pageStart;
        if (row >= y && row < y + count && c >= x && c < x + colsShown) return;
      }
      pane.style.left = colOffset(x) + "px";
      pane.style.top = (visibleRows ? y * height : rowOffset(y, pageStart)) + "px";
      if (signature === last && !force) return;
      last = signature;
      if (table.contains(document.activeElement)) document.activeElement.blur();
      const columns = Array.from(
        { length: Math.min(colsShown, maxCols - x) },
        (_, i) => x + i,
      );
      if (fr.cols > 0) {
        for (let fc = fr.cols - 1; fc >= 0; fc--)
          if (!columns.includes(fc)) columns.unshift(fc);
      }
      pane.classList.toggle("frozen", !!freeze);
      let colgroup = pane.querySelector("colgroup");
      if (!colgroup) {
        colgroup = document.createElement("colgroup");
        pane.prepend(colgroup);
      }
      colgroup.innerHTML =
        '<col style="width:64px">' +
        columns
          .map((c) => '<col data-col="' + c + '" style="width:' + colW(c) + 'px">')
          .join("");
      const tr = $(".sheet thead tr");
      tr.innerHTML =
        "<th>№</th>" +
        columns
          .map(
            (c) =>
              '<th data-col="' +
              c +
              '" style="width:' +
              colW(c) +
              'px">' +
              column(c) +
              '<span class="colResize" data-col="' +
              c +
              '" aria-label="Ширина столбца ' +
              column(c) +
              '"></span></th>',
          )
          .join("");
      pane.style.width =
        64 + columns.reduce((acc, c) => acc + colW(c), 0) + "px";
      const ids = [];
      if (fr.rows > 0 && !visibleRows) {
        for (let frw = 0; frw < Math.min(fr.rows, y); frw++)
          ids.push(pageStart + frw);
      }
      for (let i = y; i < Math.min(max, y + count); i++)
        ids.push(visibleRows ? visibleRows[i] : pageStart + i);
      const collapsedHidden = new Set();
      const groupHeads = new Map();
      for (const [gi, grp] of (sheet.rowGroups || []).entries()) {
        groupHeads.set(grp.start, { gi, grp });
        if (grp.collapsed) {
          for (let rr = grp.start + 1; rr <= grp.end; rr++)
            collapsedHidden.add(rr);
        }
      }
      if (sheet.hidden?.length || collapsedHidden.size) {
        const hide = new Set([...(sheet.hidden || []), ...collapsedHidden]);
        for (let i = ids.length - 1; i >= 0; i--)
          if (hide.has(ids[i])) ids.splice(i, 1);
      }
      pane.style.setProperty("--row", height + "px");
      const selectedIds = new Set(range);
      table.innerHTML = ids
        .map((r) => {
          const grp = groupHeads.get(r);
          const gBtn = grp
            ? `<button type="button" class="rowGrpBtn" data-gi="${grp.gi}">${grp.grp.collapsed ? "+" : "−"}</button>`
            : "";
          const rh = rowH(r);
          return (
            '<tr data-row="' +
            r +
            '" style="--r-h:' +
            rh +
            "px;height:" +
            rh +
            'px"><th data-row="' +
            r +
            '" style="height:' +
            rh +
            'px">' +
            gBtn +
            (r + 1) +
            '<span class="rowResize" data-row="' +
            r +
            '" aria-label="Высота строки ' +
            (r + 1) +
            '"></span></th>' +
            columns
              .map((c) => {
                const key = cell(r, c);
                return (
                  '<td><input autocomplete="off" class="' +
                  (key === selected
                    ? "current"
                    : selectedIds.has(key)
                      ? "inRange"
                      : "") +
                  '" id="' +
                  key +
                  '" aria-label="' +
                  key +
                  '"></td>'
                );
              })
              .join("") +
            "</tr>"
          );
        })
        .join("");
      table.querySelectorAll(".rowGrpBtn").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const g = sheet.rowGroups?.[+btn.dataset.gi];
          if (!g) return;
          g.collapsed = !g.collapsed;
          paint(true);
          change();
        };
      });
      for (const input of table.querySelectorAll("input")) {
        input.value = display(input.id);
        style(input.id);
        input.classList.toggle("spillCell", !!(calc.isSpill?.(input.id)));
        const st = sheet.styles[input.id];
        if (st?.wrap) {
          const view = document.createElement("span");
          view.className = "cellWrap";
          view.textContent = input.value;
          view.style.cssText = input.style.cssText;
          input.after(view);
        }
      }
      for (const ref of sheet.merges || []) {
        const [first, end] = ref.split(":"),
          [r, c] = rc(first),
          [y, z] = rc(end);
        const input = $("#" + first);
        if (!input) continue;
        const holder = input.parentElement;
        holder.classList.add("merged");
        let mw = 0;
        for (let j = c; j <= z; j++) mw += colW(j);
        let mh = 0;
        for (let i = r; i <= y; i++) mh += rowH(i);
        input.style.width = mw - 2 + "px";
        input.style.height = mh - 2 + "px";
        input.style.backgroundColor = sheet.styles[first]?.fill || "#fff";
      }
      if (sheet.autoFilter) {
        const [a, end] = sheet.autoFilter.split(":"),
          [r, c] = rc(a),
          z = rc(end || a)[1];
        for (const j of columns.filter((j) => j >= c && j <= z)) {
          const key = cell(r, j),
            input = $("#" + key);
          if (!input) continue;
          const button = document.createElement("button");
          button.textContent = "▾";
          button.className = "headFilter";
          button.title = "Фильтр";
          button.onclick = () => {
            select(key);
            ui.filter();
          };
          input.after(button);
        }
      }
      placeFillHandle();
      drawRefHighlights();
    }
    pane.onpointerdown = (e) => {
      const handle = e.target.closest?.(".colResize, .rowResize");
      if (!handle) return;
      e.preventDefault();
      e.stopPropagation();
      const isCol = handle.classList.contains("colResize");
      const idx = Number(isCol ? handle.dataset.col : handle.dataset.row);
      const startPos = isCol ? e.clientX : e.clientY;
      const orig = isCol ? colW(idx) : rowH(idx);
      const pid = e.pointerId;
      handle.classList.add("resizing");
      try {
        handle.setPointerCapture(pid);
      } catch {}
      history.checkpoint();
      const onMove = (ev) => {
        if (ev.pointerId !== pid) return;
        const delta = (isCol ? ev.clientX : ev.clientY) - startPos;
        if (isCol) {
          const nextW = Math.max(44, Math.min(480, Math.round(orig + delta)));
          sheet.colWidths ??= {};
          sheet.colWidths[idx] = nextW;
          const colEl = pane.querySelector(`colgroup col[data-col="${idx}"]`);
          const thEl = pane.querySelector(`thead th[data-col="${idx}"]`);
          if (colEl) colEl.style.width = nextW + "px";
          if (thEl) thEl.style.width = nextW + "px";
          const allCols = [...pane.querySelectorAll("colgroup col[data-col]")];
          pane.style.width =
            64 +
            allCols.reduce((a, el) => a + (parseFloat(el.style.width) || defW()), 0) +
            "px";
        } else {
          const nextH = Math.max(24, Math.min(320, Math.round(orig + delta)));
          sheet.rowHeights ??= {};
          sheet.rowHeights[idx] = nextH;
          const trEl = pane.querySelector(`tbody tr[data-row="${idx}"]`);
          const thEl = pane.querySelector(`tbody th[data-row="${idx}"]`);
          if (trEl) {
            trEl.style.height = nextH + "px";
            trEl.style.setProperty("--r-h", nextH + "px");
          }
          if (thEl) thEl.style.height = nextH + "px";
        }
      };
      const onEnd = (ev) => {
        if (ev.pointerId !== pid) return;
        handle.classList.remove("resizing");
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onEnd);
        handle.removeEventListener("pointercancel", onEnd);
        try {
          handle.releasePointerCapture(pid);
        } catch {}
        paint(true);
        change();
      };
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onEnd);
      handle.addEventListener("pointercancel", onEnd);
    };
    pane.ondblclick = (e) => {
      const handle = e.target.closest?.(".colResize, .rowResize");
      if (!handle) return;
      e.preventDefault();
      e.stopPropagation();
      history.checkpoint();
      if (handle.classList.contains("colResize")) {
        const c = Number(handle.dataset.col);
        let w = 64;
        for (const k of Object.keys(cells)) {
          if (rc(k)[1] === c) {
            w = Math.max(w, Math.min(420, String(calc(k)).length * 9 + 24));
          }
        }
        sheet.colWidths ??= {};
        sheet.colWidths[c] = w;
      } else {
        const r = Number(handle.dataset.row);
        let maxLines = 1;
        for (const k of Object.keys(cells)) {
          if (rc(k)[0] === r) {
            const val = String(calc(k));
            let lines = val.split("\n").length;
            if (sheet.styles?.[k]?.wrap && val.length > 0) {
              const perLine = Math.max(8, Math.floor((colW(rc(k)[1]) - 14) / 7.5));
              lines = Math.max(lines, Math.ceil(val.length / perLine));
            }
            maxLines = Math.max(maxLines, lines);
          }
        }
        sheet.rowHeights ??= {};
        sheet.rowHeights[r] = Math.max(28, Math.min(280, maxLines * 20 + 16));
      }
      paint(true);
      change();
    };
    function go(k) {
      const [r, c] = rc(k);
      selected = k;
      visibleRows = null;
      paint(true);
      const pageStart = Math.floor(r / 100000) * 100000;
      viewport.scrollTop = Math.max(0, rowOffset(Math.max(0, r - pageStart - 2), pageStart));
      viewport.scrollLeft = Math.max(0, colOffset(Math.max(0, c - 1)));
      paint(true);
      select(k);
    }
    viewport.onscroll = () => paint();
    table.addEventListener("focusout", () =>
      requestAnimationFrame(() => {
        if (viewport.isConnected) paint();
      }),
    );
    const resize = new ResizeObserver(() => {
      if (viewport.isConnected) paint();
      else resize.disconnect();
    });
    resize.observe(viewport);
    go(selected);
    click("address", () => {
      dialog(
        '<h3>Перейти к ячейке</h3><input id="goToCell" placeholder="Например, AA50000"><button id="goNow" class="primary">Перейти</button>',
      );
      click("goNow", () => {
        const k = $("#goToCell").value.toUpperCase().trim();
        const [start, end] = k.split(":");
        rc(start);
        if (end) rc(end);
        modal.close();
        go(start);
        if (end) extend(end);
      });
    });
    click("freeze", () => {
      const [curR, curC] = rc(selected);
      dialog(
        '<h3>Закрепление областей</h3><div class="matches">' +
          '<button id="fzHere">Закрепить до ' + selected + "</button>" +
          '<button id="fzFirst">Первая строка и столбец</button>' +
          '<button id="fzRow">Только верхняя строка</button>' +
          '<button id="fzCol">Только первый столбец</button>' +
          '<button id="fzOff">Снять закрепление</button></div>',
      );
      const applyFreeze = (val) => {
        history.checkpoint();
        sheet.freeze = val;
        $("#freeze").classList.toggle("primary", !!val);
        modal.close();
        paint(true);
        change();
      };
      click("fzHere", () => applyFreeze({ rows: curR, cols: curC }));
      click("fzFirst", () => applyFreeze(true));
      click("fzRow", () => applyFreeze({ rows: 1, cols: 0 }));
      click("fzCol", () => applyFreeze({ rows: 0, cols: 1 }));
      click("fzOff", () => applyFreeze(false));
    });
    $("#freeze").classList.toggle("primary", !!sheet.freeze);
    function style(k) {
      const el = $("#" + k);
      if (!el) return;
      el.parentElement.querySelector("datalist")?.remove();
      delete el.parentElement.dataset.arrow;
      el.style.fontWeight = sheet.styles[k]?.bold ? "700" : "400";
      el.style.background = sheet.styles[k]?.shade ? "#c5f4df" : "";
      showCell(el, sheet.styles[k] || {}, sheet, calc(k), summary);
      const rule = sheet.styles[k]?.scale;
      if (rule && cells[k] && Number.isFinite(+calc(k))) {
        const amount = Math.min(
          1,
          Math.max(0, (+calc(k) - rule.min) / (rule.max - rule.min || 1)),
        );
        el.style.background = "hsl(" + Math.round(144 * amount) + " 70% 83%)";
      }
    }
    function select(k) {
      for (const id of range) $("#" + id)?.classList.remove("inRange");
      range = [k];
      $("#numberFormat").value = sheet.styles[k]?.format || 0;
      $("#" + selected)?.classList.remove("current");
      selected = k;
      $("#" + k)?.classList.add("current");
      $("#address").textContent = k;
      bar.value = cells[k] || "";
      status();
      placeFillHandle();
    }
    function recalc() {
      calc = calculator(cells, d.sheets, d.definedNames);
      summary = summaries(sheet, calc);
      status();
      for (const el of table.querySelectorAll("input"))
        if (el !== document.activeElement) {
          el.value = display(el.id);
          el.classList.toggle("spillCell", !!(calc.isSpill?.(el.id)));
          const wrap = el.parentElement.querySelector(".cellWrap");
          if (wrap) wrap.textContent = el.value;
          style(el.id);
        }
      refreshCharts();
    }
    let editing = false;
    function edit(value, confirmed = false) {
      if (sheet.protected || (!confirmed && sheet.styles[selected]?.validation))
        return;
      if (!editing) history.checkpoint();
      editing = true;
      const [r, c] = rc(selected);
      sheet.rows = Math.max(sheet.rows, r + 1);
      sheet.cols = Math.max(sheet.cols, c + 1);
      cells[selected] = value;
      change();
    }
    table.addEventListener("pointerdown", (e) => {
      if (
        document.activeElement === bar &&
        bar.value.startsWith("=") &&
        e.target.matches("input") &&
        /[=(;,+\-*/:&<>]$/.test(bar.value.slice(0, bar.selectionStart))
      ) {
        e.preventDefault();
        e.stopPropagation();
        const addr = e.target.id;
        const pos = bar.selectionStart;
        bar.setRangeText(addr, pos, bar.selectionEnd, "end");
        bar.dispatchEvent(new Event("input", { bubbles: true }));
        drawRefHighlights();
      }
    }, true);
    table.addEventListener("focusin", (e) => {
      if (!e.target.matches("input")) return;
      select(e.target.id);
      ui?.paintFormat();
      e.target.value =
        !bar.value && calc.isSpill?.(e.target.id)
          ? display(e.target.id)
          : bar.value;
      e.target.select();
    });
    table.onpaste = (e) => {
      const raw = e.clipboardData.getData("text/plain");
      if (!/[\t\n\r]/.test(raw)) return;
      e.preventDefault();
      if (raw.length > 1500000) return toast("Слишком большой диапазон");
      const matrix = raw
        .replace(/\r\n?/g, "\n")
        .replace(/\n$/, "")
        .split("\n")
        .map((row) => row.split("\t"));
      const [row, col] = rc(selected);
      const height = row + matrix.length,
        width = col + matrix.reduce((n, a) => Math.max(n, a.length), 0);
      if (width > maxCols || height > maxRows)
        return toast("Диапазон выходит за границы листа");
      if (
        sheet.protected ||
        matrix.some((items, r) =>
          items.some(
            (v, c) =>
              !valid(v, sheet.styles[cell(row + r, col + c)]?.validation),
          ),
        )
      )
        return toast("Проверьте ограничения листа");
      history.checkpoint();
      sheet.rows = Math.max(height, rows);
      sheet.cols = Math.max(width, cols);
      matrix.forEach((items, r) =>
        items.forEach((v, c) => (cells[cell(row + r, col + c)] = v)),
      );
      grid();
      change();
      $("#" + selected)?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    };
    table.oninput = (e) => {
      bar.value = e.target.value;
      edit(bar.value);
    };
    bar.onfocus = () => drawRefHighlights();
    bar.onblur = () => {
      const validation = sheet.styles[selected]?.validation;
      if (validation && bar.value !== (cells[selected] || "")) {
        if (valid(bar.value, validation)) edit(bar.value, true);
        else {
          bar.value = cells[selected] || "";
          toast("Значение не соответствует правилу");
        }
      }
      editing = false;
      recalc();
      drawRefHighlights();
    };
    table.addEventListener("focusout", bar.onblur);
    bar.oninput = () => {
      edit(bar.value);
      recalc();
      drawRefHighlights();
    };
    bar.onkeydown = table.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const [r, c] = rc(selected);
        if (r + 1 >= maxRows) return;
        const key = cell(r + 1, c);
        if (!$("#" + key)) go(key);
        const next = $("#" + key);
        if (next) next.focus();
        else e.target.blur();
      }
    };
    click("undo", history.undo);
    click("redo", history.redo);
    function format(attr, value) {
      if (sheet.protected) return toast("Лист защищён");
      history.checkpoint();
      for (const k of range) {
        (sheet.styles[k] ??= {})[attr] = value;
        style(k);
        if ($("#" + k)) $("#" + k).value = display(k);
      }
      change();
    }
    for (const attr of ["bold", "shade"])
      click(attr, () => format(attr, !sheet.styles[selected]?.[attr]));
    $("#numberFormat").onchange = (e) => format("format", +e.target.value);

    let drag;
    function extend(end) {
      const [a, b] = rc(selected),
        [y, x] = rc(end);
      if ((Math.abs(y - a) + 1) * (Math.abs(x - b) + 1) > 100000)
        return toast("До 100 000 ячеек за раз");
      for (const k of range) $("#" + k)?.classList.remove("inRange");
      range = [];
      for (let i = Math.min(a, y); i <= Math.max(a, y); i++)
        for (let j = Math.min(b, x); j <= Math.max(b, x); j++) {
          const k = cell(i, j);
          range.push(k);
          $("#" + k)?.classList.add("inRange");
        }
      $("#address").textContent =
        range.length > 1 ? range[0] + ":" + range.at(-1) : selected;
      status();
      placeFillHandle();
    }
    click("range", () => {
      rangeMode = !rangeMode;
      table.classList.toggle("selectRange", rangeMode);
      $("#range").classList.toggle("primary", rangeMode);
      if (rangeMode) toast("Проведите по ячейкам и откройте «Данные»");
    });
    let tapped;
    table.onpointerdown = (e) => {
      tapped =
        !rangeMode &&
        e.target.matches("input") &&
        document.activeElement !== e.target
          ? e.target
          : null;
      if (!rangeMode || !e.target.matches("input") || drag != null) return;
      e.preventDefault();
      document.activeElement.blur();
      if (!e.target.matches("input")) return;
      select(e.target.id);
      ui?.paintFormat();
      drag = e.pointerId;
      table.setPointerCapture(drag);
    };
    table.onpointermove = (e) => {
      if (e.pointerId !== drag) return;
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (target?.matches("td input") && table.contains(target))
        extend(target.id);
    };
    table.onlostpointercapture = () => (drag = null);
    table.addEventListener(
      "click",
      (e) => {
        if (rangeMode) e.preventDefault();
        else if (!sheet.protected && e.target.matches("input,td")) {
          const input = e.target.closest("td").querySelector("input");
          input.focus({ preventScroll: true });
          if (tapped === input || e.target !== input) input.select();
          tapped = null;
        }
      },
      true,
    );
    const apply = (updates) => {
      if (
        sheet.protected ||
        updates.some(([id, v]) => !valid(v, sheet.styles[id]?.validation))
      )
        throw Error("Проверьте ограничения листа");
      history.checkpoint();
      for (const [id, value, style] of updates) {
        if (value) cells[id] = value;
        else delete cells[id];
        if (style) sheet.styles[id] = { ...style };
        else delete sheet.styles[id];
      }
      modal.close();
      grid();
      change();
      $("#" + selected)?.scrollIntoView({
        inline: "nearest",
        block: "nearest",
      });
    };
    click("dataTools", () => {
      const ns = range
        .map(calc)
        .filter((v) => v !== "" && Number.isFinite(+v))
        .map(Number);
      dialog(`<h3>${$("#address").textContent}</h3>
        <small>Чисел — ${ns.length} · Сумма — ${ns.reduce((x, y) => x + y, 0).toLocaleString("ru-RU")}</small>
        <button id="scaleRule">Цветовая шкала для чисел</button><button id="resetScale">Снять шкалу</button>
        <label>Ширина ячеек, пиксели<input type="range" min="78" max="300" id="cellWidth" value="${sheet.cellWidth || 108}"></label>
        <button id="summaryTable">Сводка по двум столбцам</button>
        <button id="fillRange" class="primary">Заполнить из первой ячейки</button>
        <button id="clearRange">Очистить значения</button>
        <p>Сортировка диапазона по ${column(rc(selected)[1])}</p>
        <button id="asc">По возрастанию</button><button id="desc">По убыванию</button>
        <p>Фильтр столбца ${column(rc(selected)[1])}</p>
        <input id="filterRows" placeholder="Строка содержит"><button id="showRows">Применить фильтр</button><button id="resetRows">Показать все</button>`);
      $("#cellWidth").onchange = () => {
        history.checkpoint();
        sheet.cellWidth = +$("#cellWidth").value;
        go(selected);
        change();
      };
      click("scaleRule", () => {
        if (!ns.length) return toast("Выберите числа");
        format("scale", {
          min: ns.reduce((a, b) => Math.min(a, b)),
          max: ns.reduce((a, b) => Math.max(a, b)),
        });
        modal.close();
      });
      click("resetScale", () => {
        format("scale", null);
        modal.close();
      });
      click("summaryTable", () => {
        const columns = [
          ...new Set(Object.keys(cells).map((k) => k.replace(/\d+$/, ""))),
        ].sort((a, b) => rc(a + "1")[1] - rc(b + "1")[1]);
        if (columns.length < 2) throw Error("Заполните хотя бы два столбца");
        const options = columns
          .map(
            (col) =>
              '<option value="' +
              col +
              '">' +
              col +
              " · " +
              esc(cells[col + "1"] || "") +
              "</option>",
          )
          .join("");
        dialog(
          '<h3>Сводка на новом листе</h3><label>Группировать по<select id="groupCol">' +
            options +
            '</select></label><label>Значения<select id="valueCol">' +
            options +
            '</select></label><label><input id="skipHeading" type="checkbox" checked> Первая строка содержит заголовки</label><small>Результат сохранится как таблица значений.</small><button id="buildSummary">Рассчитать</button>',
        );
        $("#valueCol").selectedIndex = 1;
        click("buildSummary", () => {
          const key = $("#groupCol").value,
            col = $("#valueCol").value,
            groups = new Map();
          for (const id of Object.keys(cells)) {
            if (id.replace(/\d+$/, "") !== key) continue;
            const row = id.slice(key.length);
            if (row === "1" && $("#skipHeading").checked) continue;
            const label = String(calc(id)),
              val = calc(col + row);
            if (!label || val === "" || !Number.isFinite(+val)) continue;
            const bucket = groups.get(label) || { sum: 0, n: 0 };
            bucket.sum += +val;
            bucket.n++;
            groups.set(label, bucket);
          }
          if (!groups.size) throw Error("Нет числовых данных для сводки");
          const out = {
            A1: "Группа",
            B1: "Сумма",
            C1: "Количество",
            D1: "Среднее",
          };
          let row = 1;
          for (const [name, { sum, n }] of groups) {
            row++;
            out["A" + row] = name.startsWith("=") ? "'" + name : name;
            out["B" + row] = String(sum);
            out["C" + row] = String(n);
            out["D" + row] = String(sum / n);
          }
          let num = 1;
          while (d.sheets.some((s) => s.name === "Сводка " + num)) num++;
          history.checkpoint();
          index = d.sheets.length;
          d.sheets.push({
            name: "Сводка " + num,
            rows: Math.max(30, row),
            cols: 8,
            cells: out,
            styles: {},
            freeze: true,
          });
          selected = "A1";
          modal.close();
          grid();
          change();
        });
      });
      for (const id of ["asc", "desc", "fillRange"])
        $("#" + id).disabled = range.length === 1;
      click("fillRange", () => {
        const first = range[0],
          [y, x] = rc(first);
        apply(
          range.map((k) => {
            const [r, c] = rc(k);
            return [
              k,
              shiftFormula(cells[first], r - y, c - x),
              sheet.styles[first],
            ];
          }),
        );
      });
      click("clearRange", () =>
        apply(range.map((k) => [k, "", sheet.styles[k]])),
      );
      for (const id of ["asc", "desc"])
        click(id, () => {
          const start = rc(range[0])[0],
            order = [...new Set(range.map((k) => rc(k)[0]))];
          const value = (r) => String(calc(column(rc(selected)[1]) + (r + 1)));
          order.sort((a, b) => {
            const v = value(a),
              w = value(b);
            if (!v || !w) return +!v - +!w;
            const cmp =
              Number.isFinite(+v) && Number.isFinite(+w)
                ? +v - +w
                : v.localeCompare(w, "ru", { numeric: true });
            return id === "asc" ? cmp : -cmp;
          });
          apply(
            range.map((k) => {
              const [r, c] = rc(k),
                src = order[r - start],
                from = cell(src, c);
              return [
                k,
                shiftFormula(cells[from], r - src, 0),
                sheet.styles[from],
              ];
            }),
          );
        });
      for (const key of ["showRows", "resetRows"])
        click(key, () => {
          const q =
            key === "resetRows"
              ? ""
              : $("#filterRows").value.trim().toLowerCase();
          const col = column(rc(selected)[1]);
          visibleRows = q
            ? Object.keys(cells)
                .filter(
                  (k) =>
                    k.replace(/\d+$/, "") === col &&
                    String(calc(k)).toLowerCase().includes(q),
                )
                .map((k) => rc(k)[0])
                .sort((a, b) => a - b)
            : null;
          viewport.scrollTop = 0;
          paint(true);
          $("#dataTools").textContent = q
            ? "Фильтр · " + column(rc(selected)[1])
            : "Данные";
          modal.close();
        });
    });
    for (const [id, key, max] of [
      ["row", "rows", maxRows],
      ["col", "cols", maxCols],
    ])
      click(id, () => {
        if (sheet[key] >= max) return toast("Достигнут лимит листа");
        history.checkpoint();
        sheet[key]++;
        selected = id === "row" ? "A" + sheet.rows : cell(0, sheet.cols - 1);
        grid();
        change();
        $("#" + selected).focus();
      });
    click("addSheet", () => {
      history.checkpoint();
      let n = d.sheets.length + 1;
      while (d.sheets.some((s) => s.name.toLowerCase() === "лист " + n)) n++;
      index =
        d.sheets.push({ name: "Лист " + n, cells: {}, rows: 30, cols: 8 }) - 1;
      selected = "A1";
      grid();
      change();
    });
    click("rename", () => {
      dialog(
        '<input id="sheetName" maxlength="31" value="' +
          esc(sheet.name) +
          '"><label style="display:flex;align-items:center;gap:8px;margin:6px 0">Цвет ярлычка <input id="sheetColor" type="color" value="' +
          esc(sheet.tabColor || "#217346") +
          '"><button type="button" id="clearSheetColor">Сброс</button></label><button id="apply">Переименовать</button><button id="copySheet">Создать копию</button><button id="removeSheet">Удалить лист</button><small id="error"></small>',
      );
      let clearedColor = false;
      click("clearSheetColor", () => {
        clearedColor = true;
        delete sheet.tabColor;
        grid();
        change();
        modal.close();
      });

      $("#removeSheet").disabled = d.sheets.length < 2;
      click("copySheet", () => {
        history.checkpoint();
        const copy = structuredClone(sheet);
        let n = 1;
        do {
          copy.name = sheet.name.slice(0, 24) + " (" + ++n + ")";
        } while (
          d.sheets.some((s) => s.name.toLowerCase() === copy.name.toLowerCase())
        );
        d.sheets.splice(++index, 0, copy);
        modal.close();
        grid();
        change();
      });
      click("removeSheet", () => {
        dialog(
          "<p>Удалить лист «" +
            esc(sheet.name) +
            '»?</p><button id="confirm">Удалить</button>',
        );
        click("confirm", () => {
          history.checkpoint();
          renameReferences(d.sheets, sheet.name, null);
          d.sheets.splice(index, 1);
          index = Math.min(index, d.sheets.length - 1);
          selected = "A1";
          modal.close();
          grid();
          change();
        });
      });
      click("apply", () => {
        const v = $("#sheetName").value.trim();
        if (
          !v ||
          /[\\/?*:\[\]]/.test(v) ||
          d.sheets.some(
            (s) => s !== sheet && s.name.toLowerCase() === v.toLowerCase(),
          )
        )
          return ($("#error").textContent = "Выберите другое имя");
        history.checkpoint();
        renameReferences(d.sheets, sheet.name, v);
        sheet.name = v;
        if (!clearedColor && $("#sheetColor")?.value) {
          sheet.tabColor = $("#sheetColor").value;
        }
        modal.close();
        grid();
        change();
      });
    });
    d.sheets.forEach((s, i) =>
      click("sheet" + i, () => {
        index = i;
        selected = "A1";
        grid();
      }),
    );
    $("#sheet" + index).scrollIntoView({ inline: "nearest", block: "nearest" });
    const functions = formulaPicker(bar, table, () => selected);
    click("chart", () => {
      openChartEditor(
        sheet,
        cells,
        calc,
        selected,
        null,
        (draft, eIdx) => {
          history.checkpoint();
          sheet.charts ??= [];
          if (eIdx != null) sheet.charts[eIdx] = draft;
          else sheet.charts.push(draft);
          sheet.chart = {
            col: sheet.charts[0].series[0].col,
            start: sheet.charts[0].start,
            end: sheet.charts[0].end,
          };
          change();
          refreshCharts();
        },
        (dIdx) => {
          history.checkpoint();
          sheet.charts?.splice(dIdx, 1);
          if (sheet.charts?.length) {
            sheet.chart = {
              col: sheet.charts[0].series[0].col,
              start: sheet.charts[0].start,
              end: sheet.charts[0].end,
            };
          } else delete sheet.chart;
          change();
          refreshCharts();
        },
      );
    });
    ui = sheetRibbon({
      functions,
      d,
      sheet,
      cells,
      history,
      change,
      go,
      grid,
      paint,
      refresh,
      clip,
      calc: (k) => calc(k),
      async importCsv(encoding) {
        const { choose } = await import("./common");
        const { importOffice } = await import("./formats");
        choose(".csv,text/csv,text/plain", false, async ([file]) => {
          const imported = await importOffice(file, { encoding });
          history.checkpoint();
          const newSheet = {
            name: imported.title.slice(0, 28) || "CSV",
            rows: imported.rows || 30,
            cols: imported.cols || 8,
            cells: imported.cells || {},
            styles: {},
          };
          let nm = newSheet.name,
            n = 1;
          while (d.sheets.some((s) => s.name === nm)) nm = newSheet.name.slice(0, 24) + " " + ++n;
          newSheet.name = nm;
          d.sheets.push(newSheet);
          index = d.sheets.length - 1;
          selected = "A1";
          change();
          grid();
        });
      },
      get selected() {
        return selected;
      },
      get range() {
        return range;
      },
      switch(i) {
        index = i;
        selected = "A1";
      },
      filter(rows) {
        visibleRows = rows;
        viewport.scrollTop = 0;
        paint(true);
      },
    });
    renderPivotSlicerBar(viewport, d, sheet, {
      commit(fn, rebuild) {
        history.checkpoint();
        fn();
        change();
        if (rebuild) grid();
        else refresh();
      },
    });
    refreshCharts();
    status();
    icons();
  }
  grid();
}
