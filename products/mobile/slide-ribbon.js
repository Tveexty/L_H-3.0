import {
  ribbon,
  group,
  big,
  form,
  menu,
  select,
  fontControls,
  stack,
  button,
} from "./ribbon";
import { $, toast } from "./common";
import { layouts, transitions, animations } from "./slide-layout";

export function slideRibbon(
  d,
  s,
  { modify, draw, start, shape, preview, playing, openTable, openChart, openMaster, openTimeline, groupSel, ungroupSel },
) {
  const command = (id, title, face, fn) => big(id, title, face, fn);
  const old = (id) => $("#" + id);
  const buttonFor = (id, label, face, fn) =>
    button(id, label, face, fn, "labelled");
  const target = () =>
    document.activeElement?.id === "body" ? "body" : "title";
  let section = target();
  for (const [id, part] of [
    ["caption", "title"],
    ["body", "body"],
  ])
    old(id).addEventListener("focus", () => {
      section = part;
      refresh();
    });
  const fontKey = () => section + "Size";
  function refresh() {
    pick.value = section;
    font[0].value = s.family || "Calibri";
    font[1].value = s[fontKey()] || (section === "title" ? 34 : 23);
    bold.classList.toggle(
      "primary",
      s[section + "Bold"] ?? section === "title",
    );
    italic.classList.toggle("primary", !!s[section + "Italic"]);
    underline.classList.toggle("primary", !!s[section + "Underline"]);
  }
  const format = (fn) => {
    modify(fn, false);
    draw();
    refresh();
  };
  const pick = select(
    "part",
    "Фрагмент",
    [
      ["title", "Заголовок"],
      ["body", "Содержание"],
    ],
    section,
    (v) => {
      section = v;
      refresh();
    },
  );
  const font = fontControls(
    (k, v) =>
      format(() => {
        if (k === "size") s[fontKey()] = Math.max(8, Math.min(96, v));
        else s.family = v;
      }),
    () => ({ family: s.family || "Calibri", size: s[fontKey()] || 34 }),
  );
  const toggle = (id, label, text, key, initial = false) =>
    button(id, label, text, () =>
      format(
        () =>
          (s[section + key] = !(
            s[section + key] ??
            (initial && section === "title")
          )),
      ),
    );
  const bold = toggle("bold", "Полужирный", "Ж", "Bold", true),
    italic = toggle("italic", "Курсив", "К", "Italic"),
    underline = toggle("underline", "Подчёркивание", "Ч", "Underline");
  const layout = () =>
    menu(
      "Макет слайда",
      Object.entries(layouts).map(([k, name]) => [
        name,
        () =>
          modify(() => {
            s.layout = k;
            s.center = k === "cover";
          }),
      ]),
    );
  const animate = (key, list) =>
    select(
      key,
      key === "transition" ? "Переход" : "Анимация",
      Object.entries(list),
      s[key] || "none",
      (v) => {
        modify(() => (s[key] = v), false);
        preview();
      },
    );
  const all = (key) => () =>
    modify(() => d.slides.forEach((other) => (other[key] = s[key])));
  function timings() {
    form(
      "Смена слайдов",
      [
        [
          "seconds",
          "Переход через, с · 0 вручную",
          s.seconds || 0,
          "number",
          { min: 0, max: 3600, required: true },
        ],
        ["all", "Для всей презентации", false, "checkbox"],
      ],
      (v) =>
        modify(() => {
          for (const slide of v.all ? d.slides : [s])
            slide.seconds = +v.seconds;
        }),
    );
  }
  function bullets() {
    const rows = s.body.split("\n"),
      clear = rows.every((r) => !r || r.startsWith("• "));
    format(() => {
      s.body = rows
        .map((t) => (clear ? t.replace(/^• /, "") : t ? "• " + t : t))
        .join("\n");
      old("body").value = s.body;
    });
  }
  const play = (id, fromStart) =>
    command(id, fromStart ? "С начала" : "С текущего", "present", () =>
      start(fromStart),
    );
  const theme = old("theme");
  const focus = (id) => () => {
    old(id).focus();
    old(id).scrollIntoView({ block: "nearest" });
  };
  const status = () =>
    menu(
      "Перейти к слайду",
      d.slides.map((slide, n) => [
        n + 1 + " · " + (slide.title || "Без заголовка"),
        () => old("s" + n).click(),
      ]),
    );
  const PDF = (id) =>
    command(id, "Все слайды в PDF", "pdf", () => {
      old("export").click();
      queueMicrotask(() => $("#exportpdf")?.click());
    });
  ribbon(
    d,
    {
      Главная: [
        group("Слайды", [
          old("add"),
          stack(
            [buttonFor("layout", "Макет", "grid", layout), old("duplicate")],
            [old("prev"), old("next"), old("delete")],
          ),
        ]),
        group("Шрифт", [stack(font, [pick, bold, italic, underline])]),
        group("Абзац", [
          command("bulletSlide", "Список", "list", bullets),
          command("middle", "Центр", "align-center", () =>
            old("center").click(),
          ),
        ]),
        group("Вставить", [old("shapes"), old("attach")]),
        group("Объекты", [
          stack(
            [
              buttonFor("groupObjs", "Группа", "layers", () => groupSel?.()),
              buttonFor("ungroupObjs", "Разгруп.", "clear", () =>
                ungroupSel?.(),
              ),
            ],
          ),
        ]),
        group("Показ", [old("show"), play("playHere", false)]),
      ],
      Вставка: [
        group("Объекты", [
          command("textBox", "Надпись", "doc", () => shape(null, "label")),
          command("geometry", "Фигуры", "grid", () => shape()),
          command("slideTable", "Таблица", "table", () => openTable?.()),
          command("slideChart", "Диаграмма", "chart", () => openChart?.()),
          command("slidePhoto", "Фотография", "photo", () =>
            old("attach").click(),
          ),
          command("inkOnSlide", "Рисунок", "sketch", () =>
            old("sketch").click(),
          ),
        ]),
      ],
      Дизайн: [
        group("Оформление", [
          theme,
          command("chooseLayout", "Макеты", "grid", layout),
          command("applyLayout", "Макет для всех", "copy", all("layout")),
          command("background", "Фон", "shade", () => old("color").click()),
          command("slideMaster", "Образец", "layers", () => openMaster?.()),
        ]),
      ],
      Переходы: [
        group("Переход между слайдами", [
          animate("transition", transitions),
          command("seeTransition", "Просмотр", "present", preview),
          command("allTransitions", "Для всех", "copy", all("transition")),
          command("autoAdvance", "Таймер", "spacing", timings),
        ]),
      ],
      Анимация: [
        group("Объекты при показе в Luma", [
          animate("animation", animations),
          command("animTimeline", "Таймлайн", "spacing", () =>
            openTimeline?.(),
          ),
          command("previewAnimation", "Просмотр", "present", preview),
          command("forAll", "Для всех", "copy", all("animation")),
        ]),
      ],
      "Слайд-шоу": [
        group("Показ", [
          play("fromStart", true),
          play("fromCurrent", false),
          command("timings", "Таймер", "spacing", timings),
          command("goTo", "К слайду", "list", status),
        ]),
      ],
      Рецензирование: [
        group("Текст", [
          command(
            "speakerNotes",
            "Заметки докладчика",
            "comment",
            focus("notes"),
          ),
          command("checkSlides", "Проверка заполнения", "find", () => {
            const missing = d.slides
              .map((x, i) => (!x.title.trim() ? i + 1 : null))
              .filter(Boolean);
            toast(
              missing.length
                ? "Без заголовка · " + missing.join(", ")
                : "Заголовки есть у всех слайдов",
            );
          }),
        ]),
      ],
      Вид: [
        group("Область редактирования", [
          command(
            "hideThumbs",
            "Миниатюры",
            "grid",
            () => ($(".thumbs").hidden = !$(".thumbs").hidden),
          ),
          command(
            "hideTools",
            "Поля текста",
            "doc",
            () => ($(".slideTools").hidden = !$(".slideTools").hidden),
          ),
          command("masterView", "Образец слайдов", "layers", () =>
            openMaster?.(),
          ),
          command("allSlides", "Навигация", "list", status),
        ]),
      ],
      Рисование: [
        group("Перо", [
          old("sketch"),
          command("removeDrawing", "Очистить рисунок", "clear", () => {
            if (s.drawing) modify(() => delete s.drawing);
          }),
        ]),
      ],
      "Luma PDF": [group("Экспорт", [PDF("slidesPDF")])],
    },
    {
      KeyD: () => old("duplicate").click(),
      KeyM: () => old("add").click(),
      KeyF: status,
      KeyH: null,
    },
  );
  refresh();
  if (!playing)
    for (const [query, key] of [
      ["strong", "caption"],
      ["span", "body"],
    ])
      $(".slide " + query).onclick = () => {
        $(".slideTools").hidden = false;
        focus(key)();
      };
}
