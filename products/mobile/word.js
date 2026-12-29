import { safeLink } from "./word-tools";
import { revisions } from "./revisions";
import { Layout, wordRibbon, syncWordOverlays } from "./word-ribbon";
import { drawInk } from "./ink";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { TextStyleKit } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  InsertedTextRun,
  DeletedTextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ImageRun,
  ExternalHyperlink,
  Header,
  Footer,
  PageNumber,
  FootnoteReferenceRun,
  CommentRangeStart,
  CommentRangeEnd,
  CommentReference,
} from "docx";
import {
  $,
  button,
  click,
  choose,
  photo,
  icons,
  dialog,
  modal,
  esc,
  toast,
} from "./common";

const paragraph = (text, marks, align) => ({
  type: "paragraph",
  attrs: { textAlign: align },
  content: text ? [{ type: "text", text, marks }] : [],
});
function upgrade(d) {
  const marks = [{ type: "textStyle", attrs: { fontSize: d.size + "pt" } }];
  if (d.bold) marks.push({ type: "bold" });
  if (d.italic) marks.push({ type: "italic" });
  return {
    type: "doc",
    content: d.text.split("\n").map((t) => paragraph(t, marks, d.align)),
  };
}
const styles = {
  bold: "Жирный",
  italic: "Курсив",
  underline: "Подчёркивание",
  strikethrough: "Зачёркивание",
  highlighter: "Маркер",
  list: "Список",
  "list-ordered": "Нумерация",
  "align-left": "Слева",
  "align-center": "По центру",
  "align-right": "Справа",
};
const sizes = [9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 64];
export function write(d, change) {
  $("#work").innerHTML =
    '<div id="print"></div><nav class="ribbon">' +
    button("undo", "undo-2", "Отменить") +
    button("redo", "redo-2", "Повторить") +
    button("sketch", "pen-tool", "Рисунок пером") +
    button("find", "search", "Найти и заменить") +
    button("pageSetup", "settings-2", "Разметка страницы") +
    '<select id="kind" aria-label="Стиль"><option value="0">Обычный</option><option value="1">Заголовок 1</option><option value="2">Заголовок 2</option><option value="3">Заголовок 3</option><option value="4">Заголовок 4</option><option value="5">Заголовок 5</option><option value="6">Заголовок 6</option></select>' +
    '<select id="family" aria-label="Шрифт"><option>Arial</option><option>Georgia</option><option>Times New Roman</option><option>Courier New</option><option>Verdana</option><option>Calibri</option></select>' +
    '<select id="size"  aria-label="Кегль">' +
    sizes.map((n) => "<option>" + n + "</option>").join("") +
    "</select>" +
    Object.entries(styles)
      .map(([id, label]) => button(id, id, label))
      .join("") +
    '<input type="color" id="ink" aria-label="Цвет текста" value="#3156be">' +
    button("photo", "image-plus", "Вставить фото") +
    button("table", "table", "Вставить таблицу") +
    '</nav><nav id="tableTools" hidden><button id="moreRow">+ Строка</button><button id="moreCol">+ Столбец</button><button id="lessRow">− Строка</button><button id="lessCol">− Столбец</button><button id="mergeCells">Объединить</button><button id="splitCell">Разделить</button><button id="tblBlue">Синий</button><button id="tblGreen">Зелёный</button><button id="tblPlain">Сетка</button><button id="noTable">Удалить таблицу</button></nav>' +
    '<nav id="imageTools" hidden><button id="imgLeft">Слева</button><button id="imgCenter">По центру</button><button id="imgRight">Справа</button><button id="imgSmall">50%</button><button id="imgFull">100%</button><button id="imgDrop">Удалить фото</button></nav>' +
    '<div class="document"><div id="paper"></div><aside><h3>Структура</h3><div id="outline"></div></aside></div><small class="statusline" id="stats"></small>';
  const editor = new Editor({
    element: $("#paper"),
    content: d.rich || upgrade(d),
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: false, linkOnPaste: false },
      }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      Layout,
      Image.configure({ allowBase64: true }),
      TableKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    editorProps: {
      attributes: {
        spellcheck: "true",
        class: "paper",
        "aria-label": "Текст",
        role: "textbox",
      },
      handlePaste(view, event) {
        // Never load external image URLs from clipboard HTML.
        const t = event.clipboardData?.getData("text/plain");
        if (t) {
          view.dispatch(view.state.tr.insertText(t));
          return true;
        }
        return true;
      },
      handleDrop: (_v, _e, _s, moved) => !moved,
    },
  });
  function update() {
    const active = {
      strikethrough: "strike",
      highlighter: "highlight",
      list: "bulletList",
      "list-ordered": "orderedList",
    };
    for (const k in styles) {
      const on = k.startsWith("align-")
        ? editor.isActive({ textAlign: k.slice(6) })
        : editor.isActive(active[k] || k);
      $("#" + k).classList.toggle("primary", on);
    }
    $("#family").value =
      editor.getAttributes("textStyle").fontFamily || "Times New Roman";
    $("#kind").value = editor.getAttributes("heading").level || 0;
    $("#size").value =
      parseFloat(editor.getAttributes("textStyle").fontSize) || 13;
    $("#tableTools").hidden = !editor.isActive("table");
    $("#imageTools").hidden = !editor.isActive("image");
  }
  function overview() {
    d.text = editor.getText({ blockSeparator: "\n" });
    const pages = $(".paper")?.dataset.pages || "1";
    $("#stats").textContent =
      (d.text.match(/\S+/g) || []).length +
      " слов　·　" +
      d.text.length +
      " знаков　·　" +
      pages +
      " стр.";
    const list = $("#outline");
    list.replaceChildren();
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "heading") return;
      const b = document.createElement("button");
      b.textContent = node.textContent || "Заголовок";
      b.style.paddingLeft = node.attrs.level * 10 + "px";
      b.onclick = () =>
        editor
          .chain()
          .focus()
          .setTextSelection(pos + 1)
          .scrollIntoView()
          .run();
      list.append(b);
    });
    if (!list.children.length)
      list.textContent = "Здесь появятся заголовки документа";
  }
  editor.on("transaction", update);
  editor.on("update", () => {
    d.rich = editor.getJSON();
    syncWordOverlays(d);
    overview();
    change();
  });
  d.rich = editor.getJSON();
  overview();
  update();
  const actions = {
    undo: "undo",
    redo: "redo",
    bold: "toggleBold",
    italic: "toggleItalic",
    underline: "toggleUnderline",
    strikethrough: "toggleStrike",
    highlighter: "toggleHighlight",
    list: "toggleBulletList",
    "list-ordered": "toggleOrderedList",
    moreRow: "addRowAfter",
    moreCol: "addColumnAfter",
    lessRow: "deleteRow",
    lessCol: "deleteColumn",
    noTable: "deleteTable",
  };
  const run = () => editor.chain().focus();
  for (const [id, cmd] of Object.entries(actions))
    click(id, () => run()[cmd]().run());
  for (const align of ["left", "center", "right"])
    click("align-" + align, () => run().setTextAlign(align).run());
  for (const b of document.querySelectorAll("nav button"))
    b.onmousedown = (e) => e.preventDefault();
  $("#family").onchange = (e) => run().setFontFamily(e.target.value).run();
  click("sketch", () =>
    drawInk({
      title: "Рисунок в тексте",
      apply: (img) => {
        if (img && !editor.isDestroyed)
          run()
            .setImage({ src: img.src, width: img.width, height: img.height })
            .run();
      },
    }),
  );
  click("find", () => {
    dialog(`<h3>Найти и заменить</h3><input id="needle" placeholder="Найти"><input id="replacement" placeholder="Заменить на">
    <label><input type="checkbox" id="pattern"> Регулярное выражение</label><label><input type="checkbox" id="matchCase"> Учитывать регистр</label>
    <small id="count"></small><button id="findNext">К следующему</button><button class="primary" id="replaceAll">Заменить все</button>`);
    const needle = $("#needle");
    needle.value = editor.state.doc
      .textBetween(editor.state.selection.from, editor.state.selection.to, " ")
      .slice(0, 120);
    const matches = () => {
      const hits = [],
        adjust = (t) => ($("#matchCase").checked ? t : t.toLowerCase()),
        q = adjust(needle.value);
      let pattern;
      if ($("#pattern").checked && needle.value) {
        try {
          pattern = new RegExp(
            needle.value,
            $("#matchCase").checked ? "gu" : "giu",
          );
        } catch {
          $("#count").textContent = "Ошибка выражения";
          return [];
        }
      }
      if (q)
        editor.state.doc.descendants((node, pos) => {
          if (!node.isTextblock) return;
          if (pattern) {
            for (const hit of node
              .textBetween(0, node.content.size, "", "\n")
              .matchAll(pattern)) {
              if (hit[0])
                hits.push({
                  from: pos + 1 + hit.index,
                  to: pos + 1 + hit.index + hit[0].length,
                });
            }
            return false;
          }
          const text = adjust(node.textBetween(0, node.content.size, "", "\n"));
          for (
            let i = text.indexOf(q);
            i >= 0;
            i = text.indexOf(q, i + q.length)
          ) {
            hits.push({ from: pos + 1 + i, to: pos + 1 + i + q.length });
          }
          return false;
        });
      $("#count").textContent = "Совпадений — " + hits.length;
      return hits;
    };
    needle.oninput =
      $("#pattern").onchange =
      $("#matchCase").onchange =
        matches;
    matches();
    needle.focus();
    click("findNext", () => {
      const all = matches(),
        next = all.find((x) => x.from >= editor.state.selection.to) || all[0];
      if (!next) return;
      modal.close();
      run().setTextSelection(next).scrollIntoView().run();
    });
    click("replaceAll", () => {
      const all = matches(),
        replacement = $("#replacement").value;
      if (!all.length) return;
      const tr = editor.state.tr;
      for (const { from, to } of all.reverse())
        tr.insertText(replacement, from, to);
      modal.close();
      editor.view.dispatch(tr);
      toast("Заменено — " + all.length);
    });
  });
  function pageStyle() {
    $(".paper").style.columnCount = d.columns || 1;
    $(".paper").style.setProperty(
      "--page-height",
      (d.landscape
        ? d.paper === "a3"
          ? 820
          : 600
        : d.paper === "a5"
          ? 820
          : d.paper === "a3"
            ? 1480
            : 1100) + "px",
    );
    $(".paper").style.maxWidth = d.landscape
      ? d.paper === "a3"
        ? "1400px"
        : "1120px"
      : d.paper === "a5"
        ? "580px"
        : d.paper === "a3"
          ? "1060px"
          : "820px";
    $(".paper").style.lineHeight = d.spacing || 1.5;
    $(".paper").style.paddingInline =
      "min(" + (d.margin || 20) * 0.38 + "%,85px)";
    syncWordOverlays(d);
  }
  pageStyle();
  click("pageSetup", () => {
    dialog(`<h3>Разметка страницы</h3><label>Бумага<select id="paperSize"><option value="a4">A4</option><option value="a5">A5</option><option value="a3">A3</option><option value="letter">Letter</option></select></label>
    <label><input id="landscape" type="checkbox"> Альбомная ориентация</label><label>Поля, мм <select id="margin"><option>10</option><option>20</option><option>25</option><option>30</option></select></label>
    <label>Интервал <select id="spacing"><option>1</option><option>1.15</option><option>1.5</option><option>2</option></select></label>
    <label>Верхний колонтитул DOCX<input id="headText" value="${esc(d.header)}"></label>
    <label>Нижний колонтитул DOCX<input id="footText" value="${esc(d.footer)}"></label>
    <label>Водяной знак<input id="wmText" value="${esc(d.watermark)}" placeholder="Например, ЧЕРНОВИК"></label>
    <label><input id="pages" type="checkbox" ${d.pages ? "checked" : ""}> Номера страниц DOCX</label>
    <button id="applyPage" class="primary">Готово</button>`);
    $("#landscape").checked = !!d.landscape;
    $("#paperSize").value = d.paper || "a4";
    $("#spacing").value = d.spacing || 1.5;
    $("#margin").value = d.margin || 20;
    click("applyPage", () => {
      Object.assign(d, {
        landscape: $("#landscape").checked,
        paper: $("#paperSize").value,
        spacing: +$("#spacing").value,
        margin: +$("#margin").value,
        header: $("#headText").value,
        footer: $("#footText").value,
        watermark: $("#wmText").value.trim(),
        pages: $("#pages").checked,
      });
      pageStyle();
      change();
      modal.close();
    });
  });
  click("mergeCells", () => run().mergeCells().run());
  click("splitCell", () => run().splitCell().run());
  const styleTable = (hdrBg, border) => {
    const tbl = editor.state.doc.nodeAt(editor.state.selection.$from.before(1));
    if (!tbl || tbl.type.name !== "table") return;
    const pos = editor.state.selection.$from.before(1);
    const json = structuredClone(tbl.toJSON());
    json.content?.forEach((row, ri) => {
      row.content?.forEach((td) => {
        td.attrs = { ...(td.attrs || {}), bg: ri === 0 ? hdrBg : "#ffffff", border };
      });
    });
    const node = editor.schema.nodeFromJSON(json);
    editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + tbl.nodeSize, node));
  };
  click("tblBlue", () => styleTable("#dbeafe", "single"));
  click("tblGreen", () => styleTable("#dcfce7", "single"));
  click("tblPlain", () => styleTable("#f8fafc", "single"));
  for (const [id, align] of [
    ["imgLeft", "left"],
    ["imgCenter", "center"],
    ["imgRight", "right"],
  ])
    click(id, () => run().setTextAlign(align).run());
  click("imgSmall", () => {
    const { width, height } = editor.getAttributes("image");
    run()
      .updateAttributes("image", {
        width: Math.max(40, Math.round((width || 400) * 0.5)),
        height: Math.max(30, Math.round((height || 300) * 0.5)),
      })
      .run();
  });
  click("imgFull", () => {
    run().updateAttributes("image", { width: 580 }).run();
  });
  click("imgDrop", () => run().deleteSelection().run());
  click("table", () =>
    run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  );
  click("photo", () =>
    choose("image/*", false, async ([file]) => {
      const img = await photo(file);
      if (!editor.isDestroyed) run().setImage(img).run();
    }),
  );
  $("#size").onchange = (e) =>
    run()
      .setFontSize(e.target.value + "pt")
      .run();
  $("#kind").onchange = (e) => {
    const level = +e.target.value;
    const chain = run().unsetFontSize();
    (level ? chain.setHeading({ level }) : chain.setParagraph()).run();
  };
  $("#ink").onchange = (e) => run().setColor(e.target.value).run();
  icons();
  wordRibbon(editor, d, change, pageStyle);
  update();
  return () => editor.destroy();
}

function hex(color) {
  const context = document.createElement("canvas").getContext("2d");
  context.fillStyle = color;
  return context.fillStyle.slice(1);
}
export function wordBlob(d) {
  let revisionID = 0;
  const date = new Date().toISOString();
  const notes = {},
    comments = [],
    annotated = new Set();
  const commentsFor = (n) =>
    (d.comments || []).filter(
      (c) =>
        !annotated.has(c) &&
        (!c.quote ||
          (n.content || [])
            .map((t) => t.text || "")
            .join("")
            .includes(c.quote)),
    );
  function blocks(nodes = []) {
    return nodes.flatMap((n) => {
      const children = n.content || [];
      if (n.type === "horizontalRule")
        return new Paragraph({ pageBreakBefore: true });
      if (n.type === "image") {
        const { src, width, height } = n.attrs;
        const scale = Math.min(1, 580 / width, 820 / height);
        const image = new ImageRun({
          altText: {
            name: "Image",
            title: n.attrs.alt || "",
            description: n.attrs.alt || "",
          },
          type: src.startsWith("data:image/png") ? "png" : "jpg",
          data: Uint8Array.from(atob(src.split(",")[1]), (x) =>
            x.charCodeAt(0),
          ),
          transformation: {
            width: Math.round(width * scale) || 420,
            height: Math.round(height * scale) || 300,
          },
        });
        return new Paragraph({ children: [image] });
      }
      if (n.type === "table") {
        return new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: children.map(
            (row) =>
              new TableRow({
                children: row.content.map(
                  (td) =>
                    new TableCell({
                      columnSpan: td.attrs?.colspan || 1,
                      rowSpan: td.attrs?.rowspan || 1,
                      shading: td.attrs?.bg ? { fill: hex(td.attrs.bg) } : undefined,
                      children: blocks(td.content),
                    }),
                ),
              }),
          ),
        });
      }
      if (n.type === "bulletList" || n.type === "orderedList")
        return children.flatMap((item, i) =>
          blocks(
            item.content.map((p, j) =>
              j
                ? p
                : {
                    ...p,
                    prefix: n.type === "bulletList" ? "• " : i + 1 + ". ",
                  },
            ),
          ),
        );
      if (n.type === "blockquote") return blocks(children);
      const runs = children.map((t) => {
        if (t.type === "hardBreak") return new TextRun({ break: 1 });
        const m = Object.fromEntries(
          (t.marks || []).map((x) => [x.type, x.attrs || {}]),
        );
        const style = m.textStyle || {};
        const note = style.vertical === "super" && t.text?.match(/^\[(\d+)\]$/);
        if (note && d.notes?.[+note[1] - 1]) {
          const id = +note[1];
          notes[id] = { children: [new Paragraph(d.notes[id - 1])] };
          return new FootnoteReferenceRun(id);
        }
        const Run =
          t.revision === "insert"
            ? InsertedTextRun
            : t.revision === "delete"
              ? DeletedTextRun
              : TextRun;
        const run = new Run({
          ...(t.revision
            ? { id: ++revisionID, author: "Luma Office", date }
            : {}),
          text: t.text || "",
          font: style.fontFamily || undefined,
          bold: !!m.bold,
          italics: !!m.italic,
          underline: m.underline
            ? {
                type:
                  {
                    wavy: "wave",
                    dashed: "dash",
                    dotted: "dotted",
                    double: "double",
                  }[m.underline.decoration] || "single",
              }
            : undefined,
          superScript: style.vertical === "super",
          subScript: style.vertical === "sub",
          strike: !!m.strike,
          shading: m.highlight
            ? { fill: hex(m.highlight.color || "#ffff00") }
            : undefined,
          size: parseFloat(style.fontSize) * 2 || undefined,
          color: style.color ? hex(style.color) : m.link ? "1859a7" : undefined,
        });
        const link = m.link && safeLink(m.link.href);
        return link ? new ExternalHyperlink({ link, children: [run] }) : run;
      });
      for (const comment of commentsFor(n)) {
        annotated.add(comment);
        const id = comments.length;
        const commentParas = [
          new Paragraph(
            comment.text + (comment.resolved ? " [Решено]" : ""),
          ),
          ...(comment.replies || []).map(
            (r) => new Paragraph("↳ " + (r.author || "Ответ") + ": " + r.text),
          ),
        ];
        comments.push({
          id,
          author: comment.author || "Luma Office",
          children: commentParas,
        });
        runs.unshift(new CommentRangeStart(id));
        runs.push(
          new CommentRangeEnd(id),
          new TextRun({ children: [new CommentReference(id)] }),
        );
      }
      if (n.prefix) runs.unshift(new TextRun(n.prefix));
      return new Paragraph({
        spacing: {
          line: Math.round(240 * (n.attrs?.line || d.spacing || 1.5)),
          before: 20 * n.attrs?.before || 0,
          after: 20 * n.attrs?.after || 0,
        },
        indent: {
          left: 20 * n.attrs?.left || 0,
          right: 20 * n.attrs?.right || 0,
          firstLine: 20 * n.attrs?.indent || 0,
        },
        widowControl: !!n.attrs?.widow,
        shading: n.attrs?.bg ? { fill: hex(n.attrs.bg) } : undefined,
        border: n.attrs?.border
          ? Object.fromEntries(
              ["top", "bottom", "left", "right"].map((k) => [
                k,
                {
                  style: n.attrs.border.includes("double")
                    ? "double"
                    : n.attrs.border.includes("dashed")
                      ? "dashed"
                      : "single",
                  size: 6,
                  color: "555555",
                },
              ]),
            )
          : undefined,
        alignment:
          n.attrs?.textAlign === "justify"
            ? "both"
            : n.attrs?.textAlign || "left",
        heading: n.type === "heading" ? "Heading" + n.attrs.level : undefined,
        children: runs,
      });
    });
  }
  const mm = Math.round(((d.margin || 20) * 1440) / 25.4);
  const sections = [[]];
  for (const n of revisions(d.revision?.content, d.rich.content)) {
    if (n.type === "horizontalRule" && n.attrs?.section) sections.push([]);
    else sections.at(-1).push(n);
  }
  const bodies = sections.map((nodes) => blocks(nodes));
  for (const c of d.comments || [])
    if (!annotated.has(c))
      bodies
        .at(-1)
        .push(new Paragraph("Комментарий · " + c.quote + " — " + c.text));
  return Packer.toBlob(
    new Document({
      features: d.revision ? { trackRevisions: true } : undefined,
      evenAndOddHeaderAndFooters: !!(d.evenHeader || d.evenFooter),
      footnotes: notes,
      comments: comments.length ? { children: comments } : undefined,
      sections: bodies.map((children) => ({
        properties: {
          column: { count: d.columns || 1, space: 300, equalWidth: true },
          titlePage: !!(d.firstHeader || d.firstFooter),
          page: {
            size: {
              width:
                d.paper === "letter"
                  ? 12240
                  : d.paper === "a5"
                    ? 8391
                    : d.paper === "a3"
                      ? 16838
                      : 11906,
              height:
                d.paper === "letter"
                  ? 15840
                  : d.paper === "a5"
                    ? 11906
                    : d.paper === "a3"
                      ? 23811
                      : 16838,
              orientation: d.landscape ? "landscape" : "portrait",
            },
            margin: { left: mm, right: mm, top: mm, bottom: mm },
          },
        },
        headers: Object.fromEntries(
          ["default", "first", "even"].map((k) => [
            k,
            new Header({
              children: [new Paragraph(d[k + "Header"] || d.header || "")],
            }),
          ]),
        ),
        footers: Object.fromEntries(
          ["default", "first", "even"].map((k) => [
            k,
            new Footer({
              children: [
                new Paragraph({
                  children: [
                    new TextRun(d[k + "Footer"] || d.footer || ""),
                    ...(d.pages
                      ? [new TextRun({ children: ["   ", PageNumber.CURRENT] })]
                      : []),
                  ],
                }),
              ],
            }),
          ]),
        ),
        children,
      })),
    }),
  );
}

// Read the supported Word subset as structured nodes. Never inject XML as HTML.
export function readWord(
  doc,
  all,
  pictures,
  footnotes = new Map(),
  original = false,
  links = new Map(),
) {
  const attr = (node, tag) =>
    all(node, tag)[0]?.getAttributeNS(node.namespaceURI, "val");
  const children = (node, name) =>
    [...node.children].filter((c) => c.localName === name);
  function para(p) {
    const align = attr(p, "jc");
    const level = Number(attr(p, "pStyle")?.match(/^Heading([1-6])$/i)?.[1]);
    const content = [];
    for (const run of all(p, "r")) {
      const parent = run.parentNode.localName;
      if (parent === (original ? "ins" : "del")) continue;
      const marks = [];
      if (parent === "hyperlink") {
        const href = safeLink(
          links.get(
            run.parentNode.getAttributeNS(
              "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
              "id",
            ),
          ),
        );
        if (href) marks.push({ type: "link", attrs: { href } });
      }
      for (const [tag, type] of Object.entries({
        b: "bold",
        i: "italic",
        u: "underline",
        strike: "strike",
        highlight: "highlight",
      })) {
        if (
          all(run, tag).length &&
          !["false", "none", "0"].includes(attr(run, tag))
        )
          marks.push({
            type,
            ...(tag === "u"
              ? {
                  attrs: {
                    decoration:
                      {
                        wave: "wavy",
                        dash: "dashed",
                        double: "double",
                        dotted: "dotted",
                      }[attr(run, tag)] || "solid",
                  },
                }
              : {}),
          });
      }
      const size = +attr(run, "sz") / 2,
        color = attr(run, "color");
      const attrs = {};
      if (attr(run, "vertAlign") === "superscript") attrs.vertical = "super";
      if (attr(run, "vertAlign") === "subscript") attrs.vertical = "sub";
      const fill = all(run, "shd")[0]?.getAttributeNS(run.namespaceURI, "fill");
      if (/^[0-9a-f]{6}$/i.test(fill))
        marks.push({ type: "highlight", attrs: { color: "#" + fill } });
      const family = all(run, "rFonts")[0]?.getAttributeNS(
        run.namespaceURI,
        "ascii",
      );
      if (family && /^[\w -]{1,60}$/.test(family)) attrs.fontFamily = family;
      if (size > 0 && size <= 200) attrs.fontSize = size + "pt";
      if (/^[a-f0-9]{6}$/i.test(color)) attrs.color = "#" + color;
      if (Object.keys(attrs).length) marks.push({ type: "textStyle", attrs });
      for (const c of run.children) {
        if (c.localName === "footnoteReference") {
          const id = footnotes.get(c.getAttributeNS(c.namespaceURI, "id"));
          if (id)
            content.push({
              type: "text",
              text: "[" + id + "]",
              marks: [{ type: "textStyle", attrs: { vertical: "super" } }],
            });
        }
        if (c.localName === "br") content.push({ type: "hardBreak" });
        if (
          (c.localName === "t" || (original && c.localName === "delText")) &&
          c.textContent
        )
          content.push({ type: "text", text: c.textContent, marks });
      }
    }
    const prop = children(p, "pPr")[0],
      value = (tag, key) =>
        prop && all(prop, tag)[0]?.getAttributeNS(p.namespaceURI, key);
    const bg = value("shd", "fill");
    return {
      type: level ? "heading" : "paragraph",
      attrs: {
        level,
        left: +value("ind", "left") / 20 || 0,
        right: +value("ind", "right") / 20 || 0,
        indent: +value("ind", "firstLine") / 20 || 0,
        line: +value("spacing", "line") / 240 || null,
        before: +value("spacing", "before") / 20 || 0,
        after: +value("spacing", "after") / 20 || 0,
        bg: /^[0-9a-f]{6}$/i.test(bg) ? "#" + bg : null,
        border: all(p, "pBdr").length ? "1px solid #555" : null,
        widow: attr(p, "widowControl") === "true",
        textAlign:
          align === "both"
            ? "justify"
            : ["left", "center", "right"].includes(align)
              ? align
              : "left",
      },
      content,
    };
  }
  const content = [];
  for (const c of all(doc, "body")[0].children) {
    if (c.localName === "p") {
      if (all(c, "pageBreakBefore").length || all(c, "sectPr").length)
        content.push({
          type: "horizontalRule",
          attrs: { section: !!all(c, "sectPr").length },
        });
      const p = para(c);
      const images = all(c, "blip")
        .map((x) => {
          const img = pictures.get(x);
          const drawing = x.closest("drawing") || all(c, "drawing")[0];
          if (!drawing || !img) return img;
          const box = all(drawing, "extent")[0],
            width = +box?.getAttribute("cx") / 9525,
            height = +box?.getAttribute("cy") / 9525;
          if (width > 0 && width <= 4096 && height > 0 && height <= 4096)
            return {
              ...img,
              width: Math.round(width),
              height: Math.round(height),
              alt: all(drawing, "docPr")[0]?.getAttribute("descr") || "",
            };
          return img;
        })
        .filter(Boolean);
      if (p.content.length || !images.length) content.push(p);
      for (const attrs of images) content.push({ type: "image", attrs });
    }
    if (c.localName === "tbl") {
      const rows = children(c, "tr").map((row) => ({
        type: "tableRow",
        content: children(row, "tc").map((td) => ({
          attrs: {
            colspan: Math.max(
              1,
              Math.min(100, Number(attr(td, "gridSpan")) || 1),
            ),
          },
          type: "tableCell",
          content: all(td, "p").map(para),
        })),
      }));
      if (rows.length && rows.every((row) => row.content.length))
        content.push({ type: "table", content: rows });
    }
  }
  return { type: "doc", content: content.length ? content : [paragraph("")] };
}
