import { categories } from "./function-catalog";
import { $, toast, save, dialog, modal } from "./common";
import {
  button as b,
  big,
  menu,
  form,
  group as g,
  stack,
  fontControls,
  color,
  select,
  ribbon,
} from "./ribbon";
import {
  formats,
  displayNumber,
  condition,
  valid,
  computePivot,
  ruleSummary,
} from "./cells";
import {
  rc,
  column,
  cell,
  shiftFormula,
  maxCols,
  maxRows,
  calculator,
} from "./formulas";
import { sheetPDF } from "./print";
import { drawInk } from "./ink";
import { openPivotBuilder } from "./office/pivot-ui";

export function showCell(el, s, sh, value, summary) {
  el.readOnly = !!sh.protected;
  el.style.fontFamily = s.family || "Calibri, sans-serif";
  el.style.fontSize = (s.size || 11) + "pt";
  el.style.fontStyle = s.italic ? "italic" : "normal";
  el.style.textDecoration = s.underline ? "underline" : "none";
  el.style.color = s.color || "#161616";
  el.style.textAlign = s.align || "";
  el.style.paddingLeft = 3 + 10 * (s.indent || 0) + "px";
  const height = sh.rowHeight || 42;
  el.style.height = height - 2 + "px";
  el.style.paddingTop =
    s.valign === "bottom"
      ? Math.max(2, height - 26) + "px"
      : s.valign === "top" || s.wrap
        ? "2px"
        : Math.max(2, (height - 24) / 2) + "px";
  el.style.transform = s.angle ? "rotate(" + -s.angle + "deg)" : "";
  if (s.fill) el.style.background = s.fill;
  for (const edge of ["left", "right", "top", "bottom"]) {
    const type = s.edges?.[edge];
    el.style.setProperty(
      "border-" + edge,
      type
        ? (type === "thin" ? "1px" : "3px") +
            " " +
            (type === "double" ? "double" : "solid") +
            " " +
            (s.edgeColor || "#222")
        : "",
    );
  }
  const rule = s.rule;
  if (rule && value !== "") {
    const { counts, min, max, cutoff } =
      summary.get(JSON.stringify(rule)) || {};
    const ratio = (+value - min) / (max - min || 1);
    if (rule.op === "bars" && Number.isFinite(ratio))
      el.style.background =
        "linear-gradient(to right,#97c9f6 " +
        100 * ratio +
        "%,white " +
        100 * ratio +
        "%)";
    else if (rule.op === "icons" && Number.isFinite(ratio)) {
      el.style.color =
        ratio > 0.66 ? "#00883e" : ratio < 0.33 ? "#b02037" : "#bb7800";
      el.parentElement.dataset.arrow =
        ratio > 0.66 ? "↑" : ratio < 0.33 ? "↓" : "→";
      el.style.paddingLeft = "18px";
    } else if (
      rule.op === "dup"
        ? counts?.get(String(value)) > 1
        : rule.op === "top"
          ? +value >= cutoff
          : condition(rule, value, [])
    )
      el.style.background = "#ffd1cd";
  }
  el.title = s.note || "";
  el.parentElement.classList.toggle("hasNote", !!s.note);
  if (s.validation?.kind === "list") {
    const list = document.createElement("datalist");
    list.id = "values" + el.id;
    el.setAttribute("list", list.id);
    for (const v of s.validation.items) list.append(new Option(v, v));
    el.parentElement.append(list);
  }
}
export function summaries(sh, calc) {
  const values = new Map();
  for (const [k, s] of Object.entries(sh.styles)) {
    if (!s.rule) continue;
    const key = JSON.stringify(s.rule);
    if (!values.has(key)) values.set(key, []);
    values.get(key).push(calc(k));
  }
  return new Map([...values].map(([k, v]) => [k, ruleSummary(v)]));
}
export function sheetRibbon(ctx) {
  const {
    d,
    sheet: sh,
    cells,
    change,
    history,
    go,
    grid,
    paint,
    calc,
    refresh,
    clip,
  } = ctx;
  const old = Object.fromEntries(
    [...document.querySelectorAll(".ribbon [id]")].map((n) => [n.id, n]),
  );
  const style = (k = ctx.selected) => sh.styles[k] || {};
  const bounds = () => [...rc(ctx.range[0]), ...rc(ctx.range.at(-1))];
  const address = () => ctx.range[0] + ":" + ctx.range.at(-1);
  function commit(fn, rebuild = false) {
    if (sh.protected) throw Error("Снимите защиту листа");
    history.checkpoint();
    fn();
    change();
    if (rebuild) grid();
    else refresh();
  }
  const patch = (fn) =>
    commit(() => {
      for (const k of ctx.range)
        Object.assign(
          (sh.styles[k] ??= {}),
          typeof fn === "function" ? fn(k) : fn,
        );
    });
  const toggle = (k) => () => patch({ [k]: !style()[k] });
  const choice = (title, values, fn) => () =>
    menu(
      title,
      values.map((v, i) => [v, () => fn(i, v)]),
    );
  const small = (id, name, icon, action) =>
    b(id, name, icon, action, "labelled");
  const get = () => ({
    family: style().family || "Calibri",
    size: style().size || 11,
  });
  const fonts = fontControls((k, v) => patch({ [k]: v }), get);
  function check(key, v) {
    const check = style(key).validation;
    if (!valid(v, check))
      throw Error("Значение не соответствует правилу · " + key);
  }
  function update(items) {
    for (const [k, v] of items) {
      rc(k);
      if (v != null) check(k, v);
    }
    commit(() => {
      for (const [k, v, s] of items) {
        const [r, c] = rc(k);
        sh.rows = Math.max(sh.rows, r + 1);
        sh.cols = Math.max(sh.cols, c + 1);
        if (v != null) {
          if (v === "") delete cells[k];
          else cells[k] = String(v);
        }
        if (s) sh.styles[k] = { ...s };
      }
    });
  }
  function copy(cut) {
    const [r, c] = bounds();
    clip.data = ctx.range.map((k) => {
      const [i, j] = rc(k);
      return {
        r: i - r,
        c: j - c,
        i,
        j,
        v: cells[k] || "",
        n: calc(k),
        s: style(k),
      };
    });
    clip.text = clip.data
      .map(({ c, v }, i) => (i ? (c ? "\t" : "\n") : "") + v)
      .join("");
    navigator.clipboard
      ?.writeText(clip.text)
      .catch(() => toast("Копия в буфере книги"));
    if (cut)
      commit(() => {
        for (const k of ctx.range) {
          delete cells[k];
          delete sh.styles[k];
        }
      });
  }
  async function paste(mode) {
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {}
    let data = clip.data;
    if (text && text !== clip.text) {
      if (text.length > 1500000) throw Error("Слишком большой диапазон");
      data = text
        .trimEnd()
        .split(/\r?\n/)
        .flatMap((line, r) =>
          line.split("\t").map((v, c) => ({ r, c, v, n: v })),
        );
    }
    if (!data)
      return toast("Скопируйте ячейки или вставьте текст через клавиатуру");
    const [y, x] = rc(ctx.selected);
    update(
      data.map(({ i, j, r, c, v, n, s }) => {
        const a = y + (mode === 4 ? c : r),
          z = x + (mode === 4 ? r : c);
        const value =
          mode === 3
            ? null
            : mode === 1
              ? String(n)
              : i == null
                ? v
                : shiftFormula(v, a - i, z - j);
        return [cell(a, z), value, [1, 2].includes(mode) ? null : s];
      }),
    );
  }
  const clipboard = g("Буфер обмена", [
    big(
      "paste",
      "Вставить",
      "paste",
      choice(
        "Вставить",
        ["Всё", "Значения", "Формулы", "Форматы", "Транспонировать"],
        paste,
      ),
    ),
    stack(
      [small("cut", "Вырезать", "cut", () => copy(true))],
      [small("copy", "Копировать", "copy", () => copy(false))],
      [
        small("painter", "Формат по образцу", "painter", () => {
          clip.paint = { ...style() };
          toast("Выберите ячейку");
        }),
      ],
    ),
  ]);
  function edges(i) {
    if (i === 5)
      return form(
        "Границы",
        [["edgeColor", "Цвет", style().edgeColor || "#000000", "color"]],
        patch,
      );
    const [a, b, y, x] = bounds();
    patch((k) => {
      const [r, c] = rc(k),
        edges = {};
      if (i === 3) edges.bottom = "double";
      else if (i !== 4)
        for (const [side, on] of Object.entries({
          top: r === a,
          bottom: r === y,
          left: c === b,
          right: c === x,
        }))
          if (i !== 1 || on) edges[side] = i === 2 ? "thick" : "thin";
      return { edges };
    });
  }
  const font = g("Шрифт", [
    stack(fonts, [
      b("bold", "Полужирный", "Ж", toggle("bold")),
      b("italic", "Курсив", "К", toggle("italic")),
      b("underline", "Подчёркивание", "Ч", toggle("underline")),
      b(
        "border",
        "Границы",
        "grid",
        choice(
          "Границы",
          ["Все", "Внешние", "Толстые", "Двойная нижняя", "Нет", "Цвет"],
          edges,
        ),
      ),
      color("shade", "Заливка", "#fff2ab", (fill) => patch({ fill })),
      color("ink", "Цвет текста", "#333333", (color) => patch({ color })),
    ]),
  ]);
  function merge(i) {
    const [a, b, y, x] = bounds(),
      ref = address(),
      next = (sh.merges || []).filter((str) => {
        const [s, e] = str.split(":"),
          [r, c] = rc(s),
          [rr, cc] = rc(e);
        return rr < a || cc < b || r > y || c > x;
      });
    if (i !== 3) {
      if (ctx.range.length === 1) return toast("Выберите диапазон");
      if (
        ctx.range.some(
          (k) => cells[k] && (i === 1 ? rc(k)[1] !== b : k !== ctx.range[0]),
        )
      )
        throw Error(
          "В других ячейках есть данные. Перенесите их перед объединением",
        );
      if (i === 1) {
        for (let r = a; r <= y; r++) next.push(cell(r, b) + ":" + cell(r, x));
      } else next.push(ref);
    }
    commit(() => {
      sh.merges = next;
      if (i === 0) (sh.styles[ctx.range[0]] ??= {}).align = "center";
    });
  }
  const alignment = g("Выравнивание", [
    stack(
      [
        ...["top", "center", "bottom"].map((valign, i) =>
          b(
            "v" + i,
            ["Сверху", "Посередине", "Снизу"][i],
            ["⤒", "↕", "⤓"][i],
            () => patch({ valign }),
          ),
        ),
        b(
          "orient",
          "Ориентация",
          "ab⤴",
          choice("Угол", ["0°", "45°", "−45°", "90°", "−90°"], (i) =>
            patch({ angle: [0, 45, -45, 90, -90][i] }),
          ),
        ),
        b("wrap", "Перенос текста", "wrap", toggle("wrap")),
      ],
      [
        ...["left", "center", "right"].map((align, i) =>
          b(
            "align-" + align,
            ["Слева", "По центру", "Справа"][i],
            "align-" + align,
            () => patch({ align }),
          ),
        ),
        ...[-1, 1].map((n) =>
          b(
            n < 0 ? "less" : "more",
            n < 0 ? "Уменьшить отступ" : "Увеличить отступ",
            n < 0 ? "less" : "more",
            () =>
              patch((k) => ({
                indent: Math.min(15, Math.max(0, (style(k).indent || 0) + n)),
              })),
          ),
        ),
        b(
          "merge",
          "Объединить и поместить в центре",
          "merge",
          choice(
            "Объединение",
            ["По центру", "По строкам", "Объединить", "Отменить объединение"],
            merge,
          ),
        ),
      ],
    ),
  ]);
  const numbers = g("Число", [
    stack(
      [
        select(
          "numberFormat",
          "Формат чисел",
          formats,
          style().format || 0,
          (v) => patch({ format: +v }),
        ),
      ],
      [
        b(
          "currency",
          "Валюта",
          "₽▾",
          choice("Валюта", ["₽", "$", "€", "MDL"], (_, currency) =>
            patch({ currency, format: 4 }),
          ),
        ),
        b("percent", "Проценты", "%", () => patch({ format: 10 })),
        b("thousands", "Разделитель разрядов", "000", () =>
          patch({ format: 3, group: true }),
        ),
        ...[1, -1].map((n) =>
          b(
            "digits" + n,
            n > 0 ? "Увеличить разрядность" : "Уменьшить разрядность",
            n > 0 ? "→.00" : ".0←",
            () =>
              patch((k) => ({
                format: style(k).format || 2,
                digits: Math.min(12, Math.max(0, (style(k).digits ?? 2) + n)),
              })),
          ),
        ),
      ],
    ),
  ]);
  function conditional() {
    const ops = [
      [">", "Больше"],
      ["<", "Меньше"],
      ["=", "Равно"],
      ["between", "Между"],
      ["text", "Содержит"],
      ["dup", "Дубликаты"],
      ["top", "Топ-10"],
      ["bars", "Гистограммы"],
      ["icons", "Значки"],
      ["clear", "Очистить"],
    ];
    form(
      "Условное форматирование",
      [
        ["op", "Правило", ">", ops],
        ["a", "Значение", "0"],
        ["b", "До", "100"],
      ],
      (r) => {
        if (
          [">", "<", "=", "between"].includes(r.op) &&
          (!Number.isFinite(+r.a) || !Number.isFinite(+r.b))
        )
          throw Error("Введите числа");
        patch({ rule: r.op === "clear" ? null : r, scale: null });
      },
    );
  }
  function table(i) {
    const [a] = bounds();
    commit(() => {
      sh.autoFilter = address();
      for (const k of ctx.range) {
        const r = rc(k)[0];
        Object.assign((sh.styles[k] ??= {}), {
          fill:
            r === a
              ? ["#217346", "#2b579a", "#783e92"][i]
              : (r - a) % 2
                ? ["#dbf3e8", "#e5efff", "#f2e0fb"][i]
                : "#ffffff",
          bold: r === a,
          color: r === a ? "#ffffff" : "#222222",
        });
      }
    });
  }
  const styles = g("Стили", [
    big("conditional", "Условное форматирование", "conditional", conditional),
    big(
      "tableStyle",
      "Форматировать как таблицу",
      "tableStyle",
      choice(
        "Стиль таблицы",
        ["🟩 Зелёный", "🟦 Синий", "🟪 Фиолетовый"],
        table,
      ),
    ),
    big(
      "cellStyle",
      "Стили ячеек",
      "cellStyle",
      choice(
        "Стиль",
        [
          "Обычный",
          "Хороший",
          "Плохой",
          "Нейтральный",
          "Заголовок 1",
          "Заголовок 2",
          "Заголовок 3",
          "Заголовок 4",
          "Итог",
        ],
        (i) =>
          patch({
            bold: i >= 4,
            size: i >= 4 && i < 8 ? 28 - i * 2 : 11,
            fill: ["#ffffff", "#c6efce", "#ffc7ce", "#ffeb9c"][i] || "#ffffff",
            color: i >= 4 ? "#215088" : "#222222",
            edges: i === 8 ? { top: "double" } : {},
          }),
      ),
    ),
  ]);
  function shift(i, dir) {
    if (i === 3) return dir > 0 ? $("#addSheet").click() : old.rename.click();
    if (sh.merges?.length) throw Error("Сначала отмените объединение ячеек");
    const [r, c] = rc(ctx.selected),
      axis = i === 2 ? 1 : 0;
    const move = (obj) => {
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        const p = rc(k),
          delta = p[axis] - (axis ? c : r);
        if (delta >= 0 && (i !== 0 || p[1] === c)) {
          if (!delta && dir < 0) continue;
          p[axis] += dir;
          if (p[0] >= maxRows || p[1] >= maxCols)
            throw Error("Выход за границы листа");
        }
        out[cell(...p)] = v;
      }
      return out;
    };
    const next = move(cells),
      st = move(sh.styles);
    commit(() => {
      sh.cells = next;
      sh.styles = st;
    }, true);
  }
  const protect = () => {
    history.checkpoint();
    sh.protected = !sh.protected;
    change();
    grid();
    toast(sh.protected ? "Лист защищён от правок" : "Защита снята");
  };
  const size = () => {
    const selRows = [...new Set(ctx.range.map((k) => rc(k)[0]))];
    const selCols = [...new Set(ctx.range.map((k) => rc(k)[1]))];
    const curRowH =
      Number(sh.rowHeights?.[selRows[0]]) || sh.rowHeight || 42;
    const curColW =
      Number(sh.colWidths?.[selCols[0]]) || sh.cellWidth || 108;
    form(
      "Размеры ячеек",
      [
        [
          "rowHeight",
          "Высота строки, px",
          curRowH,
          "number",
          { min: 24, max: 320 },
        ],
        [
          "cellWidth",
          "Ширина столбца, px",
          curColW,
          "number",
          { min: 44, max: 480 },
        ],
        ["applyAll", "Применить ко всему листу", false, "checkbox"],
      ],
      (v) =>
        commit(() => {
          const h = Math.max(24, Math.min(320, Math.round(Number(v.rowHeight) || 42)));
          const w = Math.max(44, Math.min(480, Math.round(Number(v.cellWidth) || 108)));
          if (v.applyAll) {
            sh.rowHeight = h;
            sh.cellWidth = w;
            sh.rowHeights = {};
            sh.colWidths = {};
          } else {
            sh.rowHeights ??= {};
            sh.colWidths ??= {};
            for (const r of selRows) sh.rowHeights[r] = h;
            for (const c of selCols) sh.colWidths[c] = w;
          }
        }, true),
    );
  };
  const structure = g("Ячейки", [
    stack(
      ...["Вставить", "Удалить"].map((name, i) => [
        small(
          "structure" + i,
          name,
          i ? "clear" : "table",
          choice(
            name,
            ["Ячейку со сдвигом", "Строку", "Столбец", "Лист"],
            (n) => shift(n, i ? -1 : 1),
          ),
        ),
      ]),
      [
        small("format", "Формат", "grid", () =>
          menu("Ячейки", [
            ["Размеры", size],
            [
              "Автоподбор ширины",
              () =>
                commit(() => {
                  const selCols = [...new Set(ctx.range.map((k) => rc(k)[1]))];
                  sh.colWidths ??= {};
                  for (const c of selCols) {
                    let w = 64;
                    for (const k of Object.keys(cells)) {
                      if (rc(k)[1] === c) {
                        w = Math.max(
                          w,
                          Math.min(420, String(calc(k)).length * 9 + 24),
                        );
                      }
                    }
                    sh.colWidths[c] = w;
                  }
                }, true),
            ],
            [
              "Сбросить размеры",
              () =>
                commit(() => {
                  sh.colWidths = {};
                  sh.rowHeights = {};
                  delete sh.cellWidth;
                  delete sh.rowHeight;
                }, true),
            ],
            [
              "Скрыть строки",
              () =>
                commit(
                  () =>
                    (sh.hidden = [
                      ...new Set([
                        ...(sh.hidden || []),
                        ...ctx.range.map((k) => rc(k)[0]),
                      ]),
                    ]),
                ),
            ],
            ["Показать строки", () => commit(() => (sh.hidden = []))],
            ["Переименовать лист", () => old.rename.click()],
            [sh.protected ? "Снять защиту" : "Защитить лист", protect],
          ]),
        ),
      ],
    ),
  ]);
  function auto(i) {
    if (i === 5) return old.sum.click();
    const [a, z, y] = bounds(),
      multiple = ctx.range.length > 1;
    if (!multiple && !a)
      return toast("Выберите диапазон или ячейку ниже данных");
    const dst = multiple ? cell(y + 1, z) : ctx.selected,
      ref = multiple ? address() : cell(0, z) + ":" + cell(a - 1, z);
    if (cells[dst]) throw Error("Ячейка результата занята · " + dst);
    update([
      [
        dst,
        "=" + ["SUM", "AVERAGE", "COUNT", "MAX", "MIN"][i] + "(" + ref + ")",
      ],
    ]);
    go(dst);
  }
  function fill(i) {
    if (i === 4)
      return form(
        "Прогрессия",
        [
          [
            "start",
            "Начало",
            +cells[ctx.range[0]] || 0,
            "number",
            { step: "any" },
          ],
          ["step", "Шаг", 1, "number", { step: "any" }],
        ],
        (v) =>
          update(ctx.range.map((k, j) => [k, String(v.start + j * v.step)])),
      );
    const [a, b, y, x] = bounds();
    update(
      ctx.range.map((k) => {
        const [r, c] = rc(k),
          s = cell(
            i === 0 ? a : i === 2 ? y : r,
            i === 1 ? b : i === 3 ? x : c,
          ),
          [sr, sc] = rc(s);
        return [k, shiftFormula(cells[s] || "", r - sr, c - sc), style(s)];
      }),
    );
  }
  function clear(i) {
    commit(() => {
      for (const k of ctx.range) {
        if (i === 0 || i === 2) delete cells[k];
        if (i === 0) delete sh.styles[k];
        if (i === 1)
          sh.styles[k] = {
            validation: style(k).validation,
            note: style(k).note,
          };
        if (i === 3 && sh.styles[k]) delete sh.styles[k].note;
      }
    });
  }
  const actions = g("Редактирование", [
    stack(
      [
        b(
          "auto",
          "Автосумма",
          "Σ▾",
          choice(
            "Автосумма",
            ["СУММ", "СРЗНАЧ", "СЧЁТ", "МАКС", "МИН", "Функции"],
            auto,
          ),
          "compact",
        ),
      ],
      [
        b(
          "fill",
          "Заполнить",
          "↓▾",
          choice(
            "Заполнить",
            ["Вниз", "Вправо", "Вверх", "Влево", "Прогрессия"],
            fill,
          ),
          "compact",
        ),
      ],
      [
        b(
          "clear",
          "Очистить",
          "clear",
          choice(
            "Очистить",
            ["Всё", "Форматы", "Содержимое", "Примечания"],
            clear,
          ),
          "compact",
        ),
      ],
    ),
    big("sort", "Сортировка и фильтр", "sort", () =>
      menu("Данные", [
        ["Многоуровневая сортировка", sort],
        ["По значениям", filter],
        ["Снять фильтр", () => ctx.filter(null)],
      ]),
    ),
    big("find", "Найти и выделить", "find", find),
  ]);
  function sort() {
    const [a, b, y, x] = bounds(),
      cols = Array.from({ length: x - b + 1 }, (_, i) => column(b + i));
    form(
      "Сортировка",
      [
        ["one", "Сначала", cols[0], cols],
        ["two", "Затем", cols[1] || cols[0], cols],
        ["desc", "По убыванию", false, "checkbox"],
        ["header", "Заголовки", true, "checkbox"],
      ],
      (v) => {
        const first = a + Number(v.header),
          rows = Array.from({ length: y - first + 1 }, (_, i) => i + first);
        const cmp = (k, l, r) =>
          String(calc(k + (l + 1))).localeCompare(
            String(calc(k + (r + 1))),
            "ru",
            { numeric: true },
          );
        rows.sort(
          (l, r) => (v.desc ? -1 : 1) * (cmp(v.one, l, r) || cmp(v.two, l, r)),
        );
        update(
          rows.flatMap((r, i) =>
            cols.map((col) => {
              const k = col + (r + 1);
              return [
                col + (first + i + 1),
                shiftFormula(cells[k] || "", first + i - r, 0),
                style(k),
              ];
            }),
          ),
        );
      },
    );
  }
  function filter() {
    const col = column(rc(ctx.selected)[1]),
      rows = Object.keys(cells)
        .filter((k) => k.replace(/\d+$/, "") === col)
        .sort((a, b) => rc(a)[0] - rc(b)[0]);
    if (!rows.length) return toast("Выберите столбец с данными");
    const keys = [...new Set(rows.map((k) => String(calc(k))))];
    if (keys.length > 500)
      return toast("Для больших выборок используйте поиск в «Данных»");
    form(
      "Фильтр · " + col,
      keys.map((text, i) => [i, text, true, "checkbox"]),
      (v) => {
        const include = new Set(keys.filter((_, i) => v[i]));
        ctx.filter(
          rows.filter((k) => include.has(String(calc(k)))).map((k) => rc(k)[0]),
        );
      },
    );
  }
  function find() {
    form(
      "Найти и выделить",
      [
        ["q", "Текст", "", "text", { required: true }],
        ["sub", "Заменить на", ""],
        ["all", "Заменить все", false, "checkbox"],
      ],
      (v) => {
        const keys = Object.keys(cells).filter((k) => cells[k].includes(v.q));
        if (!keys.length) return toast("Нет совпадений");
        if (v.all)
          return update(
            keys.map((k) => [k, cells[k].replaceAll(v.q, () => v.sub)]),
          );
        menu(
          "Результаты",
          keys.map((k) => [k + " · " + cells[k].slice(0, 50), () => go(k)]),
        );
      },
    );
  }
  function validation() {
    form(
      "Проверка данных",
      [
        [
          "kind",
          "Тип",
          "list",
          [
            ["list", "Список"],
            ["number", "Число"],
            ["date", "Дата"],
            ["off", "Нет"],
          ],
        ],
        ["items", "Список через запятую", "Да,Нет"],
        ["min", "От · число или ГГГГ-ММ-ДД", ""],
        ["max", "До", ""],
      ],
      (v) => {
        if (v.kind === "off") return patch({ validation: null });
        if (v.kind === "list") {
          if (v.items.length > 255 || v.items.includes('"'))
            throw Error("Не более 255 знаков без кавычек");
          v.items = v.items
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (!v.items.length) throw Error("Задайте варианты");
        } else if (
          !(v.min || v.max) ||
          !valid(v.min || v.max, v) ||
          !valid(v.max || v.min, v)
        )
          throw Error("Проверьте диапазон");
        patch({ validation: v });
      },
    );
  }
  const pdf = (suffix = "") =>
    g("Luma PDF", [
      big("pdf" + suffix, "Create PDF", "pdf", () =>
        menu("Экспорт", [
          [
            "Лист",
            () => save(sh.name + ".pdf", sheetPDF(d, [sh], displayNumber)),
          ],
          [
            "Книга",
            () => save(d.title + ".pdf", sheetPDF(d, d.sheets, displayNumber)),
          ],
        ]),
      ),
      big("sign" + suffix, "Sign", "sign", () =>
        drawInk({
          title: "Подпись для PDF",
          apply: (img) => {
            if (img) commit(() => (sh.signature = img));
          },
        }),
      ),
    ]);
  function pivot() {
    openPivotBuilder(d, sh, {
      commit,
      switchSheet(i) {
        ctx.switch(i);
      },
    });
  }
  function nameManager() {
    const names = (d.definedNames ??= {});
    const entries = Object.entries(names);
    dialog(
      `<h3>Диспетчер имён</h3>` +
        `<div id="dnList">${entries.length ? entries.map(([k, v], i) => `<div class="row"><b>${k}</b><span class="grow">${v}</span><button type="button" data-del="${i}">×</button></div>`).join("") : "<small>Нет именованных диапазонов</small>"}</div>` +
        `<form id="dnForm" class="stack"><input id="dnName" placeholder="Имя (например, Ставка или Продажи)" required><input id="dnRef" placeholder="Диапазон или формула (например, A1:A5 или 0.2)" required><button class="primary">Добавить имя</button></form>`,
    );
    modal.querySelectorAll("[data-del]").forEach((btn) => {
      btn.onclick = () => {
        const key = entries[+btn.dataset.del][0];
        history.checkpoint();
        delete names[key];
        change();
        refresh();
        nameManager();
      };
    });
    $("#dnForm").onsubmit = (e) => {
      e.preventDefault();
      const k = $("#dnName").value.trim();
      const v = $("#dnRef").value.trim();
      if (!/^[A-ZА-ЯЁ_][A-ZА-ЯЁ_0-9.]*$/i.test(k))
        return toast("Некорректное имя");
      history.checkpoint();
      names[k] = v;
      change();
      refresh();
      nameManager();
    };
  }
  function groupRows() {
    const rows = [...new Set(ctx.range.map((k) => rc(k)[0]))].sort((a, b) => a - b);
    if (rows.length < 2) return toast("Выделите не менее двух строк");
    commit(() => {
      (sh.rowGroups ??= []).push({
        start: rows[0],
        end: rows.at(-1),
        collapsed: false,
      });
    }, true);
  }
  function ungroupRows() {
    const rows = new Set(ctx.range.map((k) => rc(k)[0]));
    commit(() => {
      sh.rowGroups = (sh.rowGroups || []).filter(
        (g) => !rows.has(g.start) && !rows.has(g.end),
      );
    }, true);
  }
  function removeDups() {
    const [r1, c1, r2, c2] = bounds();
    if (r2 <= r1) return toast("Выделите диапазон из нескольких строк");
    const seen = new Set();
    let removed = 0;
    commit(() => {
      for (let r = r1 + 1; r <= r2; r++) {
        const sig = [];
        for (let c = c1; c <= c2; c++) sig.push(String(calc(cell(r, c)) ?? ""));
        const key = sig.join("\0").toLowerCase();
        if (sig.every((x) => !x)) continue;
        if (seen.has(key)) {
          removed++;
          for (let c = c1; c <= c2; c++) delete cells[cell(r, c)];
        } else seen.add(key);
      }
    });
    toast(removed ? "Удалено дубликатов · " + removed : "Дубликаты не найдены");
  }
  async function printPreview() {
    const { showPDF } = await import("./pdf");
    dialog('<div class="pdfReader pagePreview"></div>');
    const host = $(".pagePreview"),
      close = await showPDF(sheetPDF(d, [sh], displayNumber), host);
    if (!host.isConnected || !modal.open) close();
    else modal.addEventListener("close", close, { once: true });
  }
  function pageSetupSheet() {
    form(
      "Параметры страницы",
      [
        [
          "paper",
          "Формат бумаги",
          sh.paper || "a4",
          [
            ["a4", "A4"],
            ["a3", "A3"],
            ["letter", "Letter"],
          ],
        ],
        ["landscape", "Альбомная ориентация", sh.landscape ?? true, "checkbox"],
        ["fitToWidth", "Вписать по ширине на 1 страницу", !!sh.fitToWidth, "checkbox"],
      ],
      (v) =>
        commit(() => {
          sh.paper = v.paper;
          sh.landscape = v.landscape;
          sh.fitToWidth = v.fitToWidth;
        }),
    );
  }
  function importCsvEncoded() {
    menu("Импорт CSV", [
      ["Автоопределение (UTF-8 / Windows-1251)", () => ctx.importCsv("auto")],
      ["UTF-8", () => ctx.importCsv("utf-8")],
      ["Windows-1251 (Кириллица / 1С)", () => ctx.importCsv("windows-1251")],
    ]);
  }
  const tools = (...els) => [g("Лист", els)];
  const note = () =>
    form(
      ctx.selected,
      [["note", "Примечание", style().note || "", "textarea"]],
      patch,
    );

  const keys = {
    KeyH: find,
    KeyC: () => copy(false),
    KeyX: () => copy(true),
    KeyV: () => paste(0),
  };
  ribbon(
    d,
    {
      Главная: [
        clipboard,
        font,
        alignment,
        numbers,
        styles,
        structure,
        actions,
        pdf(),
      ],
      "Luma PDF": [pdf("Tab")],
      Вставка: tools(
        old.chart,
        big("pivot", "Сводная таблица", "table", pivot),
        old.row,
        old.col,
      ),
      "Разметка страницы": tools(
        big("sheetSetup", "Параметры", "pageSetup", pageSetupSheet),
        big("sheetPrintPreview", "Предпросмотр", "book", printPreview),
        big("area", "Область печати", "grid", () =>
          commit(() => (sh.printArea = [ctx.range[0], ctx.range.at(-1)])),
        ),
        big("noArea", "Весь лист", "doc", () =>
          commit(() => delete sh.printArea),
        ),
      ),
      Формулы: tools(
        old.sum,
        big("nameManager", "Имена", "book", nameManager),
        ...categories.map((name, i) =>
          big("fnCat" + i, name, "table", () => ctx.functions(name)),
        ),
      ),
      Данные: tools(
        old.dataTools,
        big("validate", "Проверка данных", "table", validation),
        big("filter", "Фильтр", "filter", filter),
        big("removeDups", "Дубликаты", "clear", removeDups),
        big("groupRows", "Группировать", "list", groupRows),
        big("ungroupRows", "Разгруппировать", "multi", ungroupRows),
        big("importCsvEnc", "CSV (кодировка)", "doc", importCsvEncoded),
        big("textToCols", "По столбцам", "columns", () => {
          if (sh.protected) return toast("Лист защищён");
          form(
            "Текст по столбцам",
            [
              [
                "delim",
                "Разделитель",
                ",",
                "select",
                {
                  options: [
                    [",", "Запятая (,)"],
                    [";", "Точка с запятой (;)"],
                    ["\t", "Табуляция"],
                    [" ", "Пробел"],
                  ],
                },
              ],
            ],
            (v) => {
              const delim = v.delim === "\\t" ? "\t" : v.delim;
              const sel = ctx.range?.length ? ctx.range : [ctx.selected];
              const [, col0] = rc(sel[0]);
              const rows = new Set(sel.map((k) => rc(k)[0]));
              history.checkpoint();
              let count = 0;
              for (const r of rows) {
                const k = cell(r, col0);
                const raw = cells[k];
                if (!raw || typeof raw !== "string" || !raw.includes(delim))
                  continue;
                const parts = raw.split(delim).map((p) => p.trim());
                parts.forEach((p, idx) => {
                  const target = cell(r, Math.min(maxCols - 1, col0 + idx));
                  cells[target] = p;
                });
                sh.cols = Math.max(sh.cols || 8, Math.min(maxCols, col0 + parts.length));
                count++;
              }
              change();
              grid();
              toast("Разделено строк: " + count);
            },
          );
        }),
        big("refreshPivot", "Сводная таблица", "table", pivot),
      ),
      Рецензирование: tools(
        big("comment", "Примечание", "comment", note),
        big(
          "protect",
          sh.protected ? "Снять защиту" : "Защитить лист",
          "grid",
          protect,
        ),
      ),
      Вид: tools(old.freeze, old.rename, old.range),
    },
    keys,
  );
  $("#address").after(
    b("range14", "Выделить диапазон", "grid", () => old.range.click()),
  );
  $("#formula").readOnly = !!sh.protected;
  return {
    filter,
    paintFormat() {
      if (clip.paint) {
        const a = clip.paint;
        clip.paint = null;
        patch(a);
      }
    },
  };
}
