import { $, toast, dialog } from "./common";
import { form, menu, big } from "./ribbon";
import {
  attachInteractiveRuler,
  attachMiniToolbar,
  attachPaperOverlays,
} from "./office/word-pro";

export function safeLink(text) {
  try {
    const url = new URL(text);
    return ["https:", "http:", "mailto:"].includes(url.protocol)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function wordTools(editor, selected, d, openComment) {
  const chain = () => editor.chain().focus();
  const page = $(".paper"),
    area = $("#paper");
  const stats = $("#stats");
  const controls = document.createElement("div");
  controls.className = "wordFooter";
  stats.before(controls);
  controls.append(stats);
  const ruler = document.createElement("div");
  ruler.id = "measure";
  ruler.hidden = true;
  area.prepend(ruler);
  attachInteractiveRuler(ruler, editor);
  const syncOverlays = d ? attachPaperOverlays(page, d) : () => {};
  const zoom = document.createElement("button");
  zoom.id = "zoomWord";
  let scale = 100;
  function setZoom(value) {
    scale = Math.min(250, Math.max(50, value));
    zoom.textContent = scale + "%";
    page.style.zoom = scale / 100;
    page.style.width = scale > 100 ? "100%" : "";
    page.style.minWidth =
      scale > 100
        ? Math.min(area.clientWidth, parseFloat(page.style.maxWidth)) + "px"
        : "";
    ruler.style.width = page.getBoundingClientRect().width + "px";
  }
  const observer = new ResizeObserver(() => setZoom(scale));
  observer.observe(area);
  editor.on("destroy", () => observer.disconnect());
  const adjust = () =>
    form(
      "Масштаб",
      [
        [
          "zoom",
          "Масштаб, %",
          scale,
          "number",
          { min: 50, max: 250, required: true },
        ],
      ],
      (v) => setZoom(v.zoom),
    );
  zoom.onclick = adjust;
  for (const [label, fn] of [
    ["−", () => setZoom(scale - 10)],
    ["%", adjust],
    ["+", () => setZoom(scale + 10)],
    ["По ширине", () => setZoom(100)],
  ]) {
    const btn = label === "%" ? zoom : document.createElement("button");
    btn.textContent = label;
    btn.onclick = fn;
    controls.append(btn);
  }
  setZoom(100);
  function statsDialog() {
    const summary = (t) =>
      [
        ["Слов", t.match(/\S+/gu)?.length || 0],
        ["Знаков", Array.from(t).length],
        ["Без пробелов", Array.from(t.replace(/\s/gu, "")).length],
        ["Абзацев", t.split("\n").filter(Boolean).length],
      ]
        .map(([name, n]) => "<p>" + name + " · " + n + "</p>")
        .join("");
    dialog(
      "<h3>Весь документ</h3>" +
        summary(editor.getText({ blockSeparator: "\n" })) +
        (selected() ? "<h3>Выделено</h3>" + summary(selected()) : ""),
    );
  }
  stats.onclick = statsDialog;
  function link() {
    const active = editor.getAttributes("link").href;
    if (active) editor.commands.extendMarkRange("link");
    const text = selected();
    form(
      "Гиперссылка",
      [
        [
          "url",
          "Адрес HTTPS, HTTP или mailto",
          active || "https://",
          "url",
          { required: true },
        ],
        ["text", "Текст", text, "text", { maxLength: 2000 }],
        ...(active ? [["remove", "Убрать ссылку", false, "checkbox"]] : []),
      ],
      (v) => {
        if (v.remove) return chain().unsetLink().run();
        const href = safeLink(v.url);
        if (!href) return toast("Допустимы только HTTPS, HTTP и mailto");
        if (text && text === v.text) return chain().setLink({ href }).run();
        const { tr, schema } = editor.state;
        editor.view.dispatch(
          tr
            .replaceSelectionWith(
              schema.text(v.text || href, [schema.marks.link.create({ href })]),
              false,
            )
            .removeStoredMark(schema.marks.link),
        );
        editor.commands.focus();
      },
    );
  }
  attachMiniToolbar(editor, link, openComment || (() => {}));
  function table() {
    form(
      "Вставить таблицу",
      [
        ["rows", "Строки", 3, "number", { min: 1, max: 100, required: true }],
        ["cols", "Столбцы", 3, "number", { min: 1, max: 20, required: true }],
        ["head", "Строка заголовка", true, "checkbox"],
      ],
      (v) =>
        chain()
          .insertTable({ rows: v.rows, cols: v.cols, withHeaderRow: v.head })
          .run(),
    );
  }
  function image() {
    if (!editor.isActive("image"))
      return toast("Коснитесь рисунка в документе");
    const { width, height, alt } = editor.getAttributes("image");
    form(
      "Параметры рисунка",
      [
        [
          "width",
          "Ширина, пикс.",
          width,
          "number",
          { min: 16, max: 4096, required: true },
        ],
        [
          "height",
          "Высота, пикс.",
          height,
          "number",
          { min: 16, max: 4096, required: true },
        ],
        ["lock", "Сохранить пропорции", true, "checkbox"],
        ["alt", "Описание", alt || ""],
      ],
      (v) => {
        if (v.lock && width && height) {
          if (v.width !== +width)
            v.height = Math.max(1, Math.round((v.width * height) / width));
          else v.width = Math.max(1, Math.round((v.height * width) / height));
        }
        chain()
          .updateAttributes("image", {
            width: v.width,
            height: v.height,
            alt: v.alt,
          })
          .run();
      },
    );
  }
  const text = (t) => chain().insertContent({ type: "text", text: t }).run();
  const presets = {
    Отчёт: ["Отчёт", "Цель", "Результаты", "Выводы"],
    Протокол: [
      "Протокол встречи",
      "Участники",
      "Обсуждение",
      "Решения и сроки",
    ],
    Резюме: [
      "Имя и фамилия",
      "Контакты",
      "Опыт работы",
      "Образование",
      "Навыки",
    ],
    Письмо: ["Тема письма", "Обращение", "Основная часть", "Подпись"],
  };
  return {
    syncOverlays,
    insert: [
      big("customTable", "Размер таблицы", "table", table),
      big("pictureSize", "Размер рисунка", "photo", image),
      big("hyperlink", "Ссылка", "links", link),
      big("insertDate", "Дата и время", "doc", () =>
        menu(
          "Формат даты",
          ["ru-RU", "en-GB"].flatMap((locale) =>
            [
              { dateStyle: "long" },
              { dateStyle: "short", timeStyle: "short" },
            ].map((options) => {
              const value = new Date().toLocaleString(locale, options);
              return [value, () => text(value)];
            }),
          ),
        ),
      ),
      big("symbol", "Символ", "Ω", () =>
        menu(
          "Символы",
          [
            "©",
            "®",
            "™",
            "§",
            "№",
            "°",
            "±",
            "×",
            "÷",
            "≤",
            "≥",
            "≠",
            "≈",
            "∞",
            "→",
            "←",
            "✓",
            "€",
            "₽",
            "…",
            "—",
            "«",
            "»",
          ].map((x) => [x, () => text(x)]),
        ),
      ),
    ],
    templates: big("templates", "Шаблон", "doc", () =>
      menu(
        "Вставить в текущую позицию",
        Object.entries(presets).map(([name, rows]) => [
          name,
          () =>
            chain()
              .insertContent(
                rows.flatMap((t, i) => [
                  {
                    type: "heading",
                    attrs: { level: i ? 2 : 1 },
                    content: [{ type: "text", text: t }],
                  },
                  { type: "paragraph" },
                ]),
              )
              .run(),
        ]),
      ),
    ),
    view: [
      big("wordScale", "Масштаб", "find", adjust),
      big("ruler", "Линейка", "grid", () => {
        ruler.hidden = !ruler.hidden;
        setZoom(scale);
      }),
      big("focusWord", "Без ленты", "book", () => $("#collapse").click()),
    ],
    stats: big("wordStats", "Статистика", "list", statsDialog),
  };
}
