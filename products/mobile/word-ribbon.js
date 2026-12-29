import { wordTools } from "./word-tools";
import { showPDF } from "./pdf";
import { dialog, modal } from "./common";
import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  WORD_EQUATIONS,
  WORD_ART_PRESETS,
  WORD_SHAPE_KINDS,
  shapeToPng,
  openRevisionReview,
  openCommentsPanel,
} from "./office/word-pro";
import { diffHunks } from "./revisions";
import {
  button as b,
  big,
  menu,
  form,
  group as g,
  stack,
  fontControls,
  color,
  ribbon,
} from "./ribbon";
import { $, choose, toast, save } from "./common";
import { importOffice } from "./formats";
import { wordPDF } from "./print";
const overlaySyncers = new WeakMap();
export function syncWordOverlays(doc) {
  overlaySyncers.get(doc)?.();
}
const rules = {
  indent: "text-indent",
  left: "margin-left",
  right: "margin-right",
  before: "margin-top",
  after: "margin-bottom",
  line: "line-height",
  bg: "background-color",
  border: "border",
  vertical: "vertical-align",
  effect: "text-shadow",
  decoration: "text-decoration-style",
};
function attrs(keys) {
  return Object.fromEntries(
    keys.split(" ").map((key) => [
      key,
      {
        default: null,
        renderHTML: (a) => {
          if (key === "widow")
            return {
              style:
                "widows:" + (a.widow ? 2 : 1) + ";orphans:" + (a.widow ? 2 : 1),
            };
          if (!a[key]) return {};
          const value =
            typeof a[key] === "number" && key !== "line"
              ? a[key] + "pt"
              : a[key];
          return { style: rules[key] + ":" + value };
        },
      },
    ]),
  );
}
export const Layout = Extension.create({
  name: "layout",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: attrs(
          "indent left right before after line bg border widow",
        ),
      },
      {
        types: ["tableCell", "tableHeader"],
        attributes: {
          bg: {
            default: null,
            renderHTML: (a) =>
              a.bg ? { style: "background-color:" + a.bg } : {},
          },
          border: {
            default: null,
            renderHTML: (a) =>
              a.border ? { style: "border:1px solid #94a3b8" } : {},
          },
        },
      },
      { types: ["textStyle"], attributes: attrs("vertical effect") },
      { types: ["underline"], attributes: attrs("decoration") },
      {
        types: ["horizontalRule"],
        attributes: {
          section: {
            default: false,
            renderHTML: (a) => ({ "data-section": a.section }),
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(state) {
            if (!document.querySelector(".showMarks")) return null;
            const marks = [];
            state.doc.descendants((n, i) => {
              if (n.isText)
                for (const m of n.text.matchAll(/[ \t]/g))
                  marks.push(
                    Decoration.inline(i + m.index, i + m.index + 1, {
                      class: "whitespace",
                      "data-show": m[0] === " " ? "·" : "→",
                    }),
                  );
              if (n.type.name === "hardBreak")
                marks.push(
                  Decoration.widget(i, () => document.createTextNode("↵")),
                );
            });
            return DecorationSet.create(state.doc, marks);
          },
        },
      }),
    ];
  },
});
export function wordRibbon(editor, d, change, pageStyle) {
  const old = Object.fromEntries(
    [...document.querySelectorAll(".ribbon [id]")].map((x) => [x.id, x]),
  );
  const run = () => editor.chain().focus(),
    attr = (k) => editor.getAttributes(k),
    style = () => attr("textStyle"),
    set = (a) => run().setMark("textStyle", a).run();
  const para = () => (editor.isActive("heading") ? "heading" : "paragraph"),
    format = (a) => run().updateAttributes(para(), a).run();
  const label = (k, name, fn) => b(k, name, k, fn, "labelled");
  const get = () => ({
    family: style().fontFamily || "Times New Roman",
    size: parseFloat(style().fontSize) || 13,
  });
  const fonts = fontControls(
    (k, v) => set(k === "size" ? { fontSize: v + "pt" } : { fontFamily: v }),
    get,
  );
  const selected = () => {
    const { doc, selection: s } = editor.state;
    return doc.textBetween(s.from, s.to, "\n");
  };
  let clip,
    plain,
    paint,
    locked = false;
  function copy(cut) {
    if (editor.state.selection.empty) return toast("Выделите фрагмент");
    clip = editor.state.selection.content();
    plain = selected();
    navigator.clipboard
      ?.writeText(plain)
      .catch(() => toast("Копия в буфере документа"));
    if (cut) run().deleteSelection().run();
  }
  function insert(text) {
    const lines = text.split(/\r?\n/);
    const chain = run();
    for (const [i, s] of lines.entries()) {
      if (i) chain.splitBlock();
      if (s) chain.insertContent({ type: "text", text: s });
    }
    chain.run();
  }
  async function paste(raw) {
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {}
    if (clip && !raw && (text == null || text === plain)) {
      editor.view.dispatch(editor.state.tr.replaceSelection(clip));
      return;
    }
    if (text || plain) return insert(text || plain);
    form("Вставить из Android", [["text", "Текст", "", "textarea"]], (v) =>
      insert(v.text),
    );
  }
  function painter() {
    if (paint && !locked) {
      locked = true;
      return toast("Формат закреплён. Коснитесь ещё раз для отмены");
    }
    if (locked) {
      paint = null;
      locked = false;
      return;
    }
    paint = editor.state.selection.$from.marks();
    toast("Выделите текст для применения");
  }
  editor.on("selectionUpdate", () => {
    const { selection: s, tr } = editor.state;
    if (!paint || s.empty) return;
    tr.removeMark(s.from, s.to);
    for (const mark of paint) tr.addMark(s.from, s.to, mark);
    if (!locked) paint = null;
    editor.view.dispatch(tr);
  });
  const clipboard = g("Буфер обмена", [
    big("paste", "Вставить", "paste", () =>
      menu("Вставить", [
        ["С форматированием", () => paste(false)],
        ["Только текст", () => paste(true)],
        [
          "Исходное",
          () =>
            clip
              ? editor.view.dispatch(editor.state.tr.replaceSelection(clip))
              : paste(false),
        ],
      ]),
    ),
    stack(
      [label("cut", "Вырезать", () => copy(true))],
      [label("copy", "Копировать", () => copy(false))],
      [label("painter", "Формат по образцу", painter)],
    ),
  ]);
  const changeCase = () =>
    menu(
      "Регистр",
      [
        ["ПРОПИСНЫЕ", (t) => t.toUpperCase()],
        ["строчные", (t) => t.toLowerCase()],
        [
          "С Заглавной",
          (t) =>
            t.toLowerCase().replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase()),
        ],
      ].map(([name, fn]) => [
        name,
        () => {
          const { selection: s, doc, tr, schema } = editor.state;
          if (s.empty) return toast("Выделите текст");
          doc.nodesBetween(s.from, s.to, (n, p) => {
            if (n.isText) {
              const a = Math.max(s.from, p),
                z = Math.min(s.to, p + n.nodeSize);
              tr.replaceWith(
                tr.mapping.map(a),
                tr.mapping.map(z),
                schema.text(fn(n.text.slice(a - p, z - p)), n.marks),
              );
            }
          });
          editor.view.dispatch(tr);
        },
      ]),
    );
  for (const [k, text] of Object.entries({
    bold: "Ж",
    italic: "К",
    underline: "Ч",
    strikethrough: "abc",
  }))
    old[k].textContent = text;
  const vertical = (v) => () =>
    set({ vertical: style().vertical === v ? null : v });
  const font = g(
    "Шрифт",
    [
      stack(
        [
          ...fonts,
          b("case", "Регистр", "Aa⌄", changeCase),
          b("clear", "Очистить форматирование", "clear", () =>
            run().unsetAllMarks().clearNodes().run(),
          ),
        ],
        [
          old.bold,
          old.italic,
          old.underline,
          b("underStyle", "Линия", "▾", () =>
            menu(
              "Подчёркивание",
              ["Одинарное", "Двойное", "Пунктир", "Точки", "Волна"].map(
                (t, i) => [
                  t,
                  () =>
                    run()
                      .setMark("underline", {
                        decoration: [
                          "solid",
                          "double",
                          "dashed",
                          "dotted",
                          "wavy",
                        ][i],
                      })
                      .run(),
                ],
              ),
            ),
          ),
          old.strikethrough,
          b("sub", "Нижний индекс", "x₂", vertical("sub")),
          b("super", "Верхний индекс", "x²", vertical("super")),
          b("effect", "Текстовые эффекты", "A", () =>
            menu("Эффекты", [
              ["Тень", () => set({ effect: "1px 2px 2px #999" })],
              ["Свечение", () => set({ effect: "0 0 4px #2e87cc" })],
              ["Нет", () => set({ effect: null })],
            ]),
          ),
          old.highlighter,
          color("marker", "Цвет маркера", "#ffff00", (v) =>
            run().setHighlight({ color: v }).run(),
          ),
          old.ink,
        ],
      ),
    ],
    () =>
      form(
        "Шрифт",
        [
          [
            "family",
            "Шрифт",
            get().family,
            [...fonts[0].options].map((x) => x.value),
          ],
          [
            "size",
            "Кегль",
            get().size,
            "number",
            { min: 1, max: 300, step: 0.5 },
          ],
          ["color", "Цвет", style().color || "#000000", "color"],
        ],
        (v) =>
          set({
            fontFamily: v.family,
            fontSize: v.size + "pt",
            color: v.color,
          }),
      ),
  );
  function paragraph() {
    const a = attr(para());
    form(
      "Абзац · пункты",
      ["Красная строка", "Слева", "Справа", "Перед", "После", "Междустрочный"]
        .map((name, i) => {
          const k = ["indent", "left", "right", "before", "after", "line"][i];
          return [
            k,
            name,
            a[k] ?? (i === 5 ? d.spacing || 1.5 : 0),
            "number",
            {
              min: i === 5 ? 0.5 : i === 0 ? -150 : 0,
              max: i === 5 ? 5 : 200,
              step: 0.1,
            },
          ];
        })
        .concat([["widow", "Контроль висячих строк", a.widow, "checkbox"]]),
      format,
    );
  }
  function indent(dir) {
    if (editor.isActive("listItem"))
      return run()[dir > 0 ? "sinkListItem" : "liftListItem"]("listItem").run();
    format({ left: Math.max(0, (attr(para()).left || 0) + dir * 18) });
  }
  function sort() {
    const { doc, selection: s, tr } = editor.state,
      items = [];
    doc.forEach((n, pos) => {
      if (
        n.isTextblock &&
        (s.empty || (s.from <= pos + n.nodeSize && s.to >= pos))
      )
        items.push({ pos, n });
    });
    const sorted = items
      .map((x) => x.n)
      .sort((a, b) =>
        a.textContent.localeCompare(b.textContent, "ru", { numeric: true }),
      );
    items
      .reverse()
      .forEach(({ pos, n }) =>
        tr.replaceWith(pos, pos + n.nodeSize, sorted.pop()),
      );
    editor.view.dispatch(tr);
  }
  const paragraphs = g(
    "Абзац",
    [
      stack(
        [
          old.list,
          old["list-ordered"],
          b("multi", "Многоуровневый список", "multi", () =>
            editor.isActive("listItem")
              ? indent(1)
              : run().toggleOrderedList().run(),
          ),
          b("less", "Уменьшить отступ", "less", () => indent(-1)),
          b("more", "Увеличить отступ", "more", () => indent(1)),
          b("sort", "Сортировка абзацев", "sort", sort),
          b("marks", "Непечатаемые символы", "marks", () => {
            $(".paper").classList.toggle("showMarks");
            editor.view.dispatch(editor.state.tr);
          }),
        ],
        [
          old["align-left"],
          old["align-center"],
          old["align-right"],
          b("align-justify", "По ширине", "align-justify", () =>
            run().setTextAlign("justify").run(),
          ),
          b("line", "Интервалы", "spacing", paragraph),
          color("shade", "Заливка абзаца", "#dbeaff", (bg) => format({ bg })),
          b("border", "Границы абзаца", "grid", () =>
            menu(
              "Границы",
              ["Нет", "Тонкая", "Двойная", "Пунктир"].map((t, i) => [
                t,
                () =>
                  format({
                    border: [
                      null,
                      "1px solid #555",
                      "3px double #555",
                      "1px dashed #555",
                    ][i],
                  }),
              ]),
            ),
          ),
        ],
      ),
    ],
    paragraph,
  );
  const gallery = document.createElement("div");
  gallery.className = "styleList";
  const cards = [
    "Обычный",
    "Без интервала",
    "Заголовок 1",
    "Заголовок 2",
    "Заголовок 3",
    "Заголовок",
    "Подзаголовок",
    "Слабое выделение",
    "Выделение",
    "Сильное выделение",
    "Строгий",
  ].map((name, i) => [
    name,
    () => {
      const chain = run().unsetAllMarks();
      if (i >= 2 && i <= 4) return chain.setHeading({ level: i - 1 }).run();
      if (i < 2)
        return chain
          .setParagraph()
          .resetAttributes("paragraph", ["line", "after", "before"])
          .updateAttributes(
            "paragraph",
            i ? { line: 1, after: 0, before: 0 } : {},
          )
          .run();
      if (editor.state.selection.empty) chain.selectParentNode();
      if (i < 7)
        chain.setFontSize(i === 5 ? "28pt" : "18pt").setColor("#2b579a");
      if (i === 7) chain.setColor("#666666");
      if (i === 8 || i === 9) chain.setItalic();
      if (i >= 9) chain.setBold();
      chain.run();
    },
  ]);
  for (const [i, [t, fn]] of cards.entries()) {
    const card = b("style" + i, t, "", fn, "labelled");
    const sample = document.createElement("b");
    sample.textContent = "АаБбВвГг";
    card.prepend(sample);
    gallery.append(card);
  }
  const allStyles = () => menu("Стили", cards);
  const styles = g(
    "Стили",
    [
      gallery,
      stack(
        ...["▲", "▼", "▾"].map((t, i) => [
          b(
            "",
            ["Назад", "Далее", "Все стили"][i],
            t,
            i === 2
              ? allStyles
              : () =>
                  gallery.scrollBy({
                    left: i ? 160 : -160,
                    behavior: "smooth",
                  }),
            "compact",
          ),
        ]),
      ),
    ],
    allStyles,
  );
  function targets(objects) {
    const hits = [],
      marks = editor.state.selection.$from.marks();
    editor.state.doc.descendants((n, p) => {
      if (
        objects
          ? n.type.name === "image" || n.type.name === "table"
          : n.isText &&
            n.marks.length === marks.length &&
            marks.every((m) => m.isInSet(n.marks))
      )
        hits.push([
          n.textContent.slice(0, 40) || "Объект " + p,
          () =>
            objects
              ? run().setNodeSelection(p).scrollIntoView().run()
              : run()
                  .setTextSelection({ from: p, to: p + n.nodeSize })
                  .scrollIntoView()
                  .run(),
        ]);
    });
    if (!hits.length) return toast("Нет совпадений");
    menu("Выделить", hits);
  }
  const editing = g("Редактирование", [
    stack(
      [label("find", "Найти", () => old.find.click())],
      [label("replace", "Заменить", () => old.find.click())],
      [
        label("selectAll", "Выделить", () =>
          menu("Выделить", [
            ["Всё", () => run().selectAll().run()],
            ["Похожий формат", () => targets(false)],
            ["Объекты", () => targets(true)],
          ]),
        ),
      ],
    ),
  ]);
  const pdf = (suffix = "") =>
    g("Luma PDF", [
      big("pdf" + suffix, "Create PDF", "pdf", () =>
        save(d.title + ".pdf", wordPDF(d)),
      ),
      big("sign" + suffix, "Sign", "sign", () =>
        menu("Вставить подпись", [
          ["Нарисовать", () => old.sketch.click()],
          ["Из PNG", () => old.photo.click()],
        ]),
      ),
    ]);
  const option = (k, v) => {
    d[k] = v;
    pageStyle();
    change();
  };
  function merge() {
    choose("*/*", false, async ([file]) => {
      const data = await importOffice(file),
        cells = data.sheets?.[0]?.cells || data.cells;
      const fields = Object.keys(cells)
        .filter((k) => /^[A-Z]+1$/.test(k))
        .map((k) => [cells[k], k.slice(0, -1)]);
      const rows = [
        ...new Set(
          Object.keys(cells)
            .map((k) => +k.match(/\d+/)[0])
            .filter((i) => i > 1),
        ),
      ].sort((a, b) => a - b);
      if (!rows.length) return toast("Нет записей");
      const source = editor.getJSON();
      menu(
        "Рассылки",
        rows.map((i) => [
          "Строка " + i + " · " + (cells["A" + i] || ""),
          () => {
            const map = new Map(
              fields.map(([name, k]) => [name, cells[k + i] || ""]),
            );
            const doc = structuredClone(source);
            function fill(n) {
              if (n.text)
                n.text =
                  n.text.replace(
                    /{{([^{}]+)}}/g,
                    (m, key) => map.get(key) ?? m,
                  ) || " ";
              n.content?.forEach(fill);
            }
            fill(doc);
            editor.commands.setContent(doc);
          },
        ]),
      );
    });
  }
  const advanced = () =>
    form(
      "Колонтитулы",
      ["first", "even"].flatMap((k, i) =>
        ["Header", "Footer"].map((s, j) => [
          k + s,
          (i ? "Чётные" : "Первая") + (j ? " · низ" : " · верх"),
          d[k + s],
        ]),
      ),
      (v) => {
        Object.assign(d, v);
        change();
      },
    );
  const markTrack = () => {
    const button = $("#track");
    button?.setAttribute("aria-pressed", String(!!d.revision));
    button?.classList.toggle("active", !!d.revision);
  };
  const track = () => {
    if (d.revision) {
      const hunks = diffHunks(d.revision.content || [], editor.getJSON().content || []);
      return menu("Правки с момента включения", [
        ...(hunks.length
          ? [
              [
                "Просмотр правок (" + hunks.length + ")",
                () =>
                  openRevisionReview(d, editor, () => {
                    change();
                    markTrack();
                  }),
              ],
            ]
          : []),
        [
          "Принять все",
          () => {
            option("revision", null);
            markTrack();
          },
        ],
        [
          "Отклонить все",
          () => {
            editor.commands.setContent(d.revision);
            option("revision", null);
            markTrack();
          },
        ],
      ]);
    }
    option("revision", editor.getJSON());
    markTrack();
    toast("Запись правок включена");
  };
  const note = () =>
    form(
      "Сноска",
      [["text", "Текст", "", "textarea", { required: true }]],
      ({ text }) => {
        const num = (d.notes?.length || 0) + 1;
        (d.notes ??= []).push(text);
        run()
          .insertContent({
            type: "text",
            text: "[" + num + "]",
            marks: [{ type: "textStyle", attrs: { vertical: "super" } }],
          })
          .unsetMark("textStyle")
          .run();
        syncWordOverlays(d);
      },
    );
  function toc() {
    const lines = [];
    let chars = 0;
    editor.state.doc.descendants((n) => {
      if (n.type.name === "heading" && n.textContent.trim()) {
        const pg = Math.max(1, Math.floor(chars / 1800) + 1);
        lines.push(
          "　".repeat(Math.max(0, n.attrs.level - 1)) +
            n.textContent.trim() +
            " ······· " +
            pg,
        );
      }
      if (n.isText) chars += n.text.length;
    });
    if (lines.length) insert("ОГЛАВЛЕНИЕ\n" + lines.join("\n"));
    else toast("Добавьте заголовки");
  }
  const section = (flag) => () =>
    run()
      .insertContent([
        { type: "horizontalRule", attrs: { section: flag } },
        { type: "paragraph" },
      ])
      .run();
  async function preview() {
    dialog('<div class="pdfReader pagePreview"></div>');
    const host = $(".pagePreview"),
      close = await showPDF(wordPDF(d), host);
    if (!host.isConnected || !modal.open) close();
    else modal.addEventListener("close", close, { once: true });
  }
  const extra = wordTools(editor, selected, d, () => addComment());
  overlaySyncers.set(d, extra.syncOverlays);
  editor.on("update", () => extra.syncOverlays());
  function addComment() {
    form(
      "Комментарий",
      [["text", "Текст", "", "textarea", { required: true }]],
      (v) => {
        (d.comments ??= []).push({
          id: "c_" + Date.now(),
          author: "Luma Office",
          time: new Date().toISOString(),
          quote: selected(),
          text: v.text,
          resolved: false,
          replies: [],
        });
        change();
      },
    );
  }
  const tools = (...nodes) => [g("Документ", nodes)];
  const insertTextBox = () =>
    form(
      "Текстовый блок / Выноска",
      [
        ["title", "Заголовок", "Примечание"],
        ["body", "Текст", "", "textarea", { required: true }],
        ["bg", "Цвет фона", "#eff6ff", "color"],
      ],
      (v) =>
        run()
          .insertContent({
            type: "paragraph",
            attrs: { bg: v.bg, border: "1px solid #2b579a", before: 6, after: 6, left: 8, right: 8 },
            content: [
              ...(v.title
                ? [
                    { type: "text", text: v.title + ": ", marks: [{ type: "bold" }] },
                  ]
                : []),
              { type: "text", text: v.body },
            ],
          })
          .run(),
    );
  const insertShape = () =>
    form(
      "Вставить фигуру",
      [
        ["kind", "Фигура", "round", WORD_SHAPE_KINDS],
        ["label", "Подпись внутри", ""],
        ["fill", "Заливка", "#2b579a", "color"],
      ],
      (v) => {
        const img = shapeToPng(v.kind, v.label, v.fill, "#1e3a8a");
        run().setImage(img).run();
      },
    );
  const insertEquation = () =>
    menu("Математические формулы", [
      ...WORD_EQUATIONS.map(([name, expr]) => [
        name + " · " + expr,
        () =>
          run()
            .insertContent({
              type: "text",
              text: expr,
              marks: [{ type: "textStyle", attrs: { fontFamily: "Georgia" } }, { type: "italic" }],
            })
            .run(),
      ]),
      [
        "Своя формула…",
        () =>
          form("Формула", [["expr", "Выражение", "E = mc²", "text", { required: true }]], (v) =>
            run()
              .insertContent({
                type: "text",
                text: v.expr,
                marks: [{ type: "textStyle", attrs: { fontFamily: "Georgia" } }, { type: "italic" }],
              })
              .run(),
          ),
      ],
    ]);
  const insertWordArt = () =>
    menu(
      "WordArt",
      WORD_ART_PRESETS.map((p) => [
        p.name,
        () =>
          form("Текст WordArt", [["txt", "Заголовок", "Заголовок", "text", { required: true }]], (v) =>
            run()
              .insertContent({
                type: "paragraph",
                attrs: { textAlign: "center" },
                content: [
                  {
                    type: "text",
                    text: v.txt,
                    marks: [
                      { type: "bold" },
                      {
                        type: "textStyle",
                        attrs: { color: p.color, fontSize: p.size, effect: p.effect },
                      },
                    ],
                  },
                ],
              })
              .run(),
          ),
      ]),
    );
  const bookmarkRef = () => {
    const headings = [];
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === "heading" && n.textContent.trim())
        headings.push([n.textContent.trim(), pos]);
    });
    if (!headings.length) return toast("Сначала добавьте заголовки");
    menu(
      "Перекрёстная ссылка",
      headings.map(([title]) => [
        "→ " + title,
        () => insert("см. раздел «" + title + "»"),
      ]),
    );
  };
  ribbon(d, {
    Главная: [clipboard, font, paragraphs, styles, editing, pdf()],
    "Luma PDF": [pdf("Tab")],
    Вставка: tools(
      old.photo,
      old.table,
      old.sketch,
      ...extra.insert,
      big("insertTextBox", "Блок текста", "doc", insertTextBox),
      big("insertShape", "Фигура", "grid", insertShape),
      big("insertEquation", "Формула", "Ω", insertEquation),
      big("insertWordArt", "WordArt", "A", insertWordArt),
      big("breakPage", "Разрыв страницы", "doc", section(false)),
    ),
    Дизайн: [stylesMenu(), g("Блоки", [extra.templates])],
    Макет: tools(
      old.pageSetup,
      big("section", "Новый раздел", "doc", section(true)),
      big("columns", "Колонки", "columns", () =>
        menu(
          "Колонки",
          [1, 2, 3].map((n) => [String(n), () => option("columns", n)]),
        ),
      ),
      big("headers", "Колонтитулы", "doc", advanced),
    ),
    Ссылки: tools(
      big("toc", "Оглавление", "book", toc),
      big("note", "Сноска", "doc", note),
      big("bookmarkRef", "Перекр. ссылка", "links", bookmarkRef),
      big("bibliography", "Литература", "book", () =>
        form(
          "Список литературы (ГОСТ)",
          [
            ["author", "Автор / стандарт", "ГОСТ Р 7.0.5–2008", "text", { required: true }],
            ["title", "Название источника", "Библиографическая ссылка", "text", { required: true }],
            ["publisher", "Издательство / источник", "Стандартинформ", "text", {}],
            ["year", "Год", "2026", "text", {}],
          ],
          (v) => {
            const line =
              v.author.trim() +
              ". " +
              v.title.trim() +
              (v.publisher.trim() ? ". — " + v.publisher.trim() : "") +
              (v.year.trim() ? ", " + v.year.trim() : "") +
              ".";
            run()
              .insertContent([
                {
                  type: "heading",
                  attrs: { level: 2 },
                  content: [{ type: "text", text: "Список использованной литературы" }],
                },
                {
                  type: "orderedList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        { type: "paragraph", content: [{ type: "text", text: line }] },
                      ],
                    },
                  ],
                },
              ])
              .run();
          },
        ),
      ),
    ),
    Рассылки: tools(big("mailMerge", "Слияние CSV / XLSX", "table", merge)),
    Рецензирование: tools(
      extra.stats,
      big("comment", "Комментарий", "comment", addComment),
      big("comments", "Комментарии", "book", () => openCommentsPanel(d, change)),
      big("track", "Запись правок", "doc", track),
      big("spell", "Орфография Android", "find", () => {
        const e = $(".paper");
        e.spellcheck = !e.spellcheck;
        toast(e.spellcheck ? "Проверка включена" : "Проверка выключена");
      }),
    ),
    Вид: tools(
      ...extra.view,
      big("outline14", "Структура", "list", () => {
        const el = $(".document aside");
        el.style.display =
          getComputedStyle(el).display === "none" ? "block" : "none";
      }),
      big("read14", "Постраничный просмотр", "book", preview),
    ),
  });
  markTrack();
  function stylesMenu() {
    return g("Стили", [
      old.kind,
      big("styles", "Все стили", "book", allStyles),
    ]);
  }
}
