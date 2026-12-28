import { formulaPicker } from "./formula-picker";
import { sheetRibbon, showCell, summaries } from "./sheet-ribbon";
import { valid, displayNumber } from "./cells";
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
export function workbook(d, change) {
  if (!d.sheets)
    d.sheets = [{ name: "Лист 1", cells: d.cells, rows: d.rows, cols: d.cols }];
  delete d.cells;
  let index = 0,
    selected = "A1",
    sheet;
  const history = historyFor(
    () => structuredClone({ sheets: d.sheets, index, selected }),
    (snapshot) => {
      d.sheets = snapshot.sheets;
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
      '<div class="sheet"><div class="gridSurface"><table><thead><tr></tr></thead><tbody></tbody></table></div></div><nav class="tabs">' +
      button("addSheet", "plus", "Новый лист") +
      d.sheets
        .map(
          (s, i) =>
            '<button class="' +
            (index === i ? "active" : "") +
            '" id="sheet' +
            i +
            '">' +
            esc(s.name) +
            "</button>",
        )
        .join("") +
      '</nav><small id="sheetStatus" class="statusline"></small>';
    const table = $("tbody"),
      bar = $("#formula");
    let calc = calculator(cells, d.sheets),
      range = [selected],
      rangeMode = false;
    let ui,
      summary = summaries(sheet, calc);
    function status() {
      const values = range.map(calc).filter((x) => x !== ""),
        numbers = values.filter((v) => Number.isFinite(+v)).map(Number),
        sum = numbers.reduce((a, b) => a + b, 0);
      $("#sheetStatus").textContent =
        "Среднее " +
        (numbers.length
          ? (sum / numbers.length).toLocaleString("ru-RU")
          : "—") +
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
    function refresh() {
      calc = calculator(cells, d.sheets);
      summary = summaries(sheet, calc);
      paint(true);
      bar.value = cells[selected] || "";
      status();
    }
    const viewport = $(".sheet"),
      stage = $(".gridSurface"),
      pane = $(".gridSurface table");
    let last = "",
      filter = "",
      visibleRows = null;
    function paint(force = false) {
      const freeze = sheet.freeze ? 1 : 0;
      const width = sheet.cellWidth || 108,
        height = sheet.rowHeight || 42;
      const y = Math.max(0, Math.floor(viewport.scrollTop / height) - 5),
        x = Math.max(0, Math.floor(viewport.scrollLeft / width) - 5);
      const count = Math.ceil(viewport.clientHeight / height) + 12,
        colsShown = Math.ceil(viewport.clientWidth / width) + 12;
      const signature = [x, y, count, colsShown, freeze].join("/");
      stage.style.width = maxCols * width + 64 + "px";
      // Chromium limits an element's height. Page the workbook in 100k row windows.
      const pageStart = Math.floor(rc(selected)[0] / 100000) * 100000;
      const max = visibleRows?.length ?? Math.min(100000, maxRows - pageStart);
      stage.style.height = max * height + 44 + "px";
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
      pane.style.left = x * width + "px";
      pane.style.top = y * height + "px";
      if (signature === last && !force) return;
      last = signature;
      if (table.contains(document.activeElement)) document.activeElement.blur();
      const columns = Array.from(
        { length: Math.min(colsShown, maxCols - x) },
        (_, i) => x + i,
      );
      if (freeze && x > 0) columns.unshift(0);
      pane.classList.toggle("frozen", !!freeze);
      const tr = $(".sheet thead tr");
      tr.innerHTML =
        "<th>№</th>" +
        columns.map((c) => "<th>" + column(c) + "</th>").join("");
      pane.style.width = 64 + columns.length * width + "px";
      const ids = [];
      if (freeze && y > 0 && !visibleRows) ids.push(pageStart);
      for (let i = y; i < Math.min(max, y + count); i++)
        ids.push(visibleRows ? visibleRows[i] : pageStart + i);
      if (sheet.hidden?.length) {
        const hide = new Set(sheet.hidden);
        for (let i = ids.length - 1; i >= 0; i--)
          if (hide.has(ids[i])) ids.splice(i, 1);
      }
      pane.style.setProperty("--row", height + "px");
      const selectedIds = new Set(range);
      table.innerHTML = ids
        .map(
          (r) =>
            "<tr><th>" +
            (r + 1) +
            "</th>" +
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
            "</tr>",
        )
        .join("");
      for (const input of table.querySelectorAll("input")) {
        input.value = display(input.id);
        style(input.id);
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
        input.style.width = (z - c + 1) * width - 2 + "px";
        input.style.height = (y - r + 1) * height - 2 + "px";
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
    }
    function go(k) {
      const [r, c] = rc(k);
      selected = k;
      visibleRows = null;
      paint(true);
      viewport.scrollTop = Math.max(
        0,
        ((r % 100000) - 2) * (sheet.rowHeight || 42),
      );
      viewport.scrollLeft = Math.max(0, (c - 1) * (sheet.cellWidth || 108));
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
      history.checkpoint();
      sheet.freeze = !sheet.freeze;
      $("#freeze").classList.toggle("primary", sheet.freeze);
      paint(true);
      change();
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
    }
    function recalc() {
      calc = calculator(cells, d.sheets);
      summary = summaries(sheet, calc);
      status();
      for (const el of table.querySelectorAll("input"))
        if (el !== document.activeElement) {
          el.value = display(el.id);
          const wrap = el.parentElement.querySelector(".cellWrap");
          if (wrap) wrap.textContent = el.value;
          style(el.id);
        }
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
    table.addEventListener("focusin", (e) => {
      if (!e.target.matches("input")) return;
      select(e.target.id);
      ui?.paintFormat();
      e.target.value = bar.value;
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
    };
    table.addEventListener("focusout", bar.onblur);
    bar.oninput = () => {
      edit(bar.value);
      recalc();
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
          '"><button id="apply">Переименовать</button><button id="copySheet">Создать копию</button><button id="removeSheet">Удалить лист</button><small id="error"></small>',
      );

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
      const col = column(rc(selected)[1]),
        values = [];
      for (const r of Object.keys(cells)
        .filter((k) => k.replace(/\d+$/, "") === col)
        .map((k) => +k.slice(col.length))
        .sort((a, b) => a - b)) {
        const v = calc(col + r);
        if (v !== "" && Number.isFinite(+v)) values.push([col + r, +v]);
      }
      if (!values.length) return toast("Выберите столбец с числами");
      if (values.length > 1000)
        return toast("Выберите столбец до 1000 значений для диаграммы");
      const start = rc(values[0][0])[0] + 1,
        end = rc(values.at(-1)[0])[0] + 1;
      if (end - start >= 1000)
        return toast("Разброс значений больше 1000 строк");
      const max = Math.max(...values.map((x) => Math.abs(x[1]))) || 1;
      dialog(
        '<button id="saveChart">Сохранить диаграмму в XLSX</button>' +
          (sheet.chart
            ? '<button id="dropChart">Удалить диаграмму ' +
              sheet.chart.col +
              "</button>"
            : "") +
          "<h3>Столбец " +
          col +
          "</h3>" +
          values
            .map(
              ([id, n]) =>
                '<div class="row chart"><small>' +
                id +
                '</small><div class="grow"><div style="background:' +
                (n < 0 ? "#fe987e" : "#6ee1b2") +
                ";width:" +
                (Math.abs(n) * 100) / max +
                '%"></div></div>' +
                n +
                "</div>",
            )
            .join(""),
      );
      click("saveChart", () => {
        history.checkpoint();
        sheet.chart = { col, start, end };
        change();
        modal.close();
      });
      if (sheet.chart)
        click("dropChart", () => {
          history.checkpoint();
          delete sheet.chart;
          change();
          modal.close();
        });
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
    status();
    icons();
  }
  grid();
}
