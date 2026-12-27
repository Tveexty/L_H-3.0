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
import { calculator, cell } from "./formulas";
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
    let calc = calculator(cells);
    for (let r = 0; r < rows; r++) {
      const tr = table.insertRow();
      tr.innerHTML = "<th>" + (r + 1) + "</th>";
      for (let c = 0; c < cols; c++) {
        const key = cell(r, c),
          i = document.createElement("input");
        i.id = key;
        i.setAttribute("aria-label", key);
        i.value = calc(key);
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
      $("#" + selected)?.classList.remove("current");
      selected = k;
      $("#" + k).classList.add("current");
      $("#address").textContent = k;
      bar.value = cells[k] || "";
    }
    function recalc() {
      calc = calculator(cells);
      for (const k in cells)
        if (cells[k].startsWith("=") || k === selected)
          $("#" + k).value = calc(k);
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
    for (const attr of ["bold", "shade"])
      click(attr, () => {
        history.checkpoint();
        const s = (sheet.styles[selected] ??= {});
        s[attr] = !s[attr];
        style(selected);
        change();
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
      const names = [
        "SUM",
        "AVERAGE",
        "COUNT",
        "MIN",
        "MAX",
        "ROUND",
        "IF",
        "ABS",
        "SQRT",
        "PRODUCT",
        "POWER",
      ];
      dialog(
        "<p>Формула в " +
          selected +
          '</p><div class="functions">' +
          names
            .map((n) => '<button id="fn' + n + '">' + n + "</button>")
            .join("") +
          "</div><p>Примеры</p>=A1*B1+10<br>=СУММ(A1:A5)<br>=IF(B2>0,1,0)",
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
