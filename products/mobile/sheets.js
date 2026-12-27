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
  cell,
  shiftFormula,
  renameReferences,
  functionNames,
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
  function grid() {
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
      button("chart", "chart-column", "Диаграмма по столбцу") +
      button("bold", "bold", "Полужирный") +
      '<button id="shade">Заливка</button><button id="row">+ Строка</button><button id="col">+ Столбец</button><button id="rename">Управление листом</button></nav>' +
      '<div class="row formula"><b id="address"></b><em>ƒx</em><input id="formula" aria-label="Строка формул" autocomplete="off"></div>' +
      '<div class="sheet"><table><thead><tr><th></th>' +
      Array.from(
        { length: cols },
        (_, c) => "<th>" + cell(0, c)[0] + "</th>",
      ).join("") +
      '</tr></thead><tbody></tbody></table></div><nav class="tabs">' +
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
      "</nav>";
    const table = $("tbody"),
      bar = $("#formula");
    let calc = calculator(cells, d.sheets),
      range = [selected],
      rangeMode = false;
    function display(k) {
      const x = calc(k),
        fmt = sheet.styles[k]?.format;
      if (!fmt || x === "" || !Number.isFinite(+x)) return x;
      return (+x).toLocaleString("ru-RU", {
        style: fmt === 10 ? "percent" : "decimal",
        minimumFractionDigits: fmt === 3 ? 0 : 2,
        maximumFractionDigits: fmt === 3 ? 0 : 2,
      });
    }
    for (let r = 0; r < rows; r++) {
      const tr = table.insertRow();
      tr.innerHTML = "<th>" + (r + 1) + "</th>";
      for (let c = 0; c < cols; c++) {
        const key = cell(r, c),
          i = document.createElement("input");
        i.id = key;
        i.setAttribute("aria-label", key);
        i.value = display(key);
        i.autocomplete = "off";
        tr.insertCell().append(i);
        style(key);
      }
    }
    function style(k) {
      const el = $("#" + k);
      el.style.fontWeight = sheet.styles[k]?.bold ? "700" : "400";
      el.style.background = sheet.styles[k]?.shade ? "#c5f4df" : "";
    }
    function select(k) {
      for (const id of range) $("#" + id)?.classList.remove("inRange");
      range = [k];
      $("#numberFormat").value = sheet.styles[k]?.format || 0;
      $("#" + selected)?.classList.remove("current");
      selected = k;
      $("#" + k).classList.add("current");
      $("#address").textContent = k;
      bar.value = cells[k] || "";
    }
    function recalc() {
      calc = calculator(cells, d.sheets);
      for (const k in cells)
        if (cells[k].startsWith("=") || k === selected)
          $("#" + k).value = display(k);
    }
    let editing = false;
    function edit(value) {
      if (!editing) history.checkpoint();
      editing = true;
      cells[selected] = value;
      change();
    }
    table.addEventListener("focusin", (e) => {
      select(e.target.id);
      e.target.value = bar.value;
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
      const row = Number(selected.slice(1)) - 1,
        col = selected.charCodeAt(0) - 65;
      const height = row + matrix.length,
        width = col + matrix.reduce((n, a) => Math.max(n, a.length), 0);
      if (width > 26 || height > 500)
        return toast("Диапазон выходит за границы листа");
      history.checkpoint();
      sheet.rows = Math.max(height, rows);
      sheet.cols = Math.max(width, cols);
      matrix.forEach((items, r) =>
        items.forEach((v, c) => (cells[cell(row + r, col + c)] = v)),
      );
      grid();
      change();
      $("#" + selected).scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    table.oninput = (e) => {
      bar.value = e.target.value;
      edit(bar.value);
    };
    bar.onblur = () => {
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
        const next = $("#" + selected[0] + (+selected.slice(1) + 1));
        if (next) next.focus();
        else e.target.blur();
      }
    };
    select(selected);
    click("undo", history.undo);
    click("redo", history.redo);
    function format(attr, value) {
      history.checkpoint();
      for (const k of range) {
        (sheet.styles[k] ??= {})[attr] = value;
        style(k);
        $("#" + k).value = display(k);
      }
      change();
    }
    for (const attr of ["bold", "shade"])
      click(attr, () => format(attr, !sheet.styles[selected]?.[attr]));
    $("#numberFormat").onchange = (e) => format("format", +e.target.value);
    const rc = (k) => [+k.slice(1) - 1, k.charCodeAt(0) - 65];
    let drag;
    function extend(end) {
      const [a, b] = rc(selected),
        [y, x] = rc(end);
      for (const k of range) $("#" + k).classList.remove("inRange");
      range = [];
      for (let i = Math.min(a, y); i <= Math.max(a, y); i++)
        for (let j = Math.min(b, x); j <= Math.max(b, x); j++) {
          const k = cell(i, j);
          range.push(k);
          $("#" + k).classList.add("inRange");
        }
      $("#address").textContent =
        range.length > 1 ? range[0] + ":" + range.at(-1) : selected;
    }
    click("range", () => {
      rangeMode = !rangeMode;
      table.classList.toggle("selectRange", rangeMode);
      $("#range").classList.toggle("primary", rangeMode);
      if (rangeMode) toast("Проведите по ячейкам и откройте «Данные»");
    });
    table.onpointerdown = (e) => {
      if (!rangeMode || !e.target.matches("input") || drag != null) return;
      e.preventDefault();
      document.activeElement.blur();
      select(e.target.id);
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
      },
      true,
    );
    const apply = (updates) => {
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
      $("#" + selected).scrollIntoView({ inline: "nearest", block: "nearest" });
    };
    click("dataTools", () => {
      const ns = range
        .map(calc)
        .filter((v) => v !== "" && Number.isFinite(+v))
        .map(Number);
      dialog(`<h3>${$("#address").textContent}</h3>
        <small>Чисел — ${ns.length} · Сумма — ${ns.reduce((x, y) => x + y, 0).toLocaleString("ru-RU")}</small>
        <button id="fillRange" class="primary">Заполнить из первой ячейки</button>
        <button id="clearRange">Очистить значения</button>
        <p>Сортировка диапазона по ${selected[0]}</p>
        <button id="asc">По возрастанию</button><button id="desc">По убыванию</button>
        <p>Фильтр столбца ${selected[0]}</p>
        <input id="filterRows" placeholder="Строка содержит"><button id="showRows">Применить фильтр</button><button id="resetRows">Показать все</button>`);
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
          const value = (r) => String(calc(selected[0] + (r + 1)));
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
          Array.from(table.rows).forEach(
            (row, i) =>
              (row.hidden =
                !!q &&
                !String(calc(selected[0] + (i + 1)))
                  .toLowerCase()
                  .includes(q)),
          );
          $("#dataTools").textContent = q
            ? "Фильтр · " + selected[0]
            : "Данные";
          modal.close();
        });
    });
    for (const [id, key, max] of [
      ["row", "rows", 500],
      ["col", "cols", 26],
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
      if (d.sheets.length >= 20) return toast("Максимум 20 листов");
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
      $("#copySheet").disabled = d.sheets.length >= 20;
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
    click("sum", () => {
      const names = functionNames;
      dialog(
        "<p>Формула в " +
          selected +
          '</p><div class="functions">' +
          names
            .map((n) => '<button id="fn' + n + '">' + n + "</button>")
            .join("") +
          "</div><p>Примеры</p>=A1*B1+10<br>=СУММ(A1:A5)<br>=IF(B2>0,1,0)<br>=СУММ('Лист 1'!A1:A5)",
      );
      names.forEach((n) =>
        click("fn" + n, () => {
          modal.close();
          const col = selected[0],
            end = +selected.slice(1) - 1;
          const arg =
            end > 0 &&
            ["SUM", "AVERAGE", "MIN", "MAX", "COUNT", "PRODUCT"].includes(n)
              ? col + "1:" + col + end
              : "";
          bar.value = "=" + n + "(" + arg + ")";
          bar.focus();
          bar.setSelectionRange(n.length + 2, n.length + 2 + arg.length);
          bar.dispatchEvent(new Event("input"));
        }),
      );
    });
    click("chart", () => {
      const col = selected[0],
        values = [];
      for (let r = 1; r <= rows; r++) {
        const v = calc(col + r);
        if (v !== "" && Number.isFinite(+v)) values.push([col + r, +v]);
      }
      if (!values.length) return toast("Выберите столбец с числами");
      const max = Math.max(...values.map((x) => Math.abs(x[1]))) || 1;
      dialog(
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
    });
    icons();
  }
  grid();
}
