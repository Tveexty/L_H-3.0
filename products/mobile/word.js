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
  Table,
  TableRow,
  TableCell,
  WidthType,
  ImageRun,
} from "docx";
import { $, button, click, choose, photo, icons } from "./common";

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
    '<select id="kind" aria-label="Стиль"><option value="0">Обычный</option><option value="1">Заголовок 1</option><option value="2">Заголовок 2</option><option value="3">Заголовок 3</option></select>' +
    '<select id="size" aria-label="Кегль">' +
    sizes.map((n) => "<option>" + n + "</option>").join("") +
    "</select>" +
    Object.entries(styles)
      .map(([id, label]) => button(id, id, label))
      .join("") +
    '<input type="color" id="ink" aria-label="Цвет текста" value="#3156be">' +
    button("photo", "image-plus", "Вставить фото") +
    button("table", "table", "Вставить таблицу") +
    '</nav><nav id="tableTools" hidden><button id="moreRow">+ Строка</button><button id="moreCol">+ Столбец</button><button id="lessRow">− Строка</button><button id="lessCol">− Столбец</button><button id="noTable">Удалить таблицу</button></nav>' +
    '<div class="document"><div id="paper"></div><aside><h3>Структура</h3><div id="outline"></div></aside></div><small class="statusline" id="stats"></small>';
  const editor = new Editor({
    element: $("#paper"),
    content: d.rich || upgrade(d),
    extensions: [
      StarterKit.configure({ link: false }),
      TextStyleKit,
      Highlight,
      Image.configure({ allowBase64: true }),
      TableKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    editorProps: {
      attributes: { class: "paper", "aria-label": "Текст", role: "textbox" },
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
    $("#kind").value = editor.getAttributes("heading").level || 0;
    $("#size").value =
      parseFloat(editor.getAttributes("textStyle").fontSize) || 13;
    $("#tableTools").hidden = !editor.isActive("table");
  }
  function overview() {
    d.text = editor.getText({ blockSeparator: "\n" });
    $("#stats").textContent =
      (d.text.match(/\S+/g) || []).length +
      " слов　·　" +
      d.text.length +
      " знаков";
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
  return () => editor.destroy();
}

function hex(color) {
  const context = document.createElement("canvas").getContext("2d");
  context.fillStyle = color;
  return context.fillStyle.slice(1);
}
export function wordBlob(d) {
  function blocks(nodes = []) {
    return nodes.flatMap((n) => {
      const children = n.content || [];
      if (n.type === "image") {
        const { src, width, height } = n.attrs;
        const scale = Math.min(1, 580 / width, 820 / height);
        const image = new ImageRun({
          type: "jpg",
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
                  (td) => new TableCell({ children: blocks(td.content) }),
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
        return new TextRun({
          text: t.text || "",
          bold: !!m.bold,
          italics: !!m.italic,
          underline: m.underline ? {} : undefined,
          strike: !!m.strike,
          highlight: m.highlight ? "yellow" : undefined,
          size: parseFloat(style.fontSize) * 2 || undefined,
          color: style.color ? hex(style.color) : undefined,
        });
      });
      if (n.prefix) runs.unshift(new TextRun(n.prefix));
      return new Paragraph({
        alignment: n.attrs?.textAlign || "left",
        heading: n.type === "heading" ? "Heading" + n.attrs.level : undefined,
        children: runs,
      });
    });
  }
  return Packer.toBlob(
    new Document({ sections: [{ children: blocks(d.rich.content) }] }),
  );
}

// Read the supported Word subset as structured nodes. Never inject XML as HTML.
export function readWord(doc, all, pictures) {
  const attr = (node, tag) =>
    all(node, tag)[0]?.getAttributeNS(node.namespaceURI, "val");
  const children = (node, name) =>
    [...node.children].filter((c) => c.localName === name);
  function para(p) {
    const align = attr(p, "jc");
    const level = Number(attr(p, "pStyle")?.match(/^Heading([1-6])$/i)?.[1]);
    const content = [];
    for (const run of all(p, "r")) {
      const marks = [];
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
          marks.push({ type });
      }
      const size = +attr(run, "sz") / 2,
        color = attr(run, "color");
      const attrs = {};
      if (size > 0 && size <= 200) attrs.fontSize = size + "pt";
      if (/^[a-f0-9]{6}$/i.test(color)) attrs.color = "#" + color;
      if (Object.keys(attrs).length) marks.push({ type: "textStyle", attrs });
      for (const c of run.children) {
        if (c.localName === "br") content.push({ type: "hardBreak" });
        if (c.localName === "t" && c.textContent)
          content.push({ type: "text", text: c.textContent, marks });
      }
    }
    return {
      type: level ? "heading" : "paragraph",
      attrs: {
        level,
        textAlign: ["left", "center", "right"].includes(align) ? align : "left",
      },
      content,
    };
  }
  const content = [];
  for (const c of all(doc, "body")[0].children) {
    if (c.localName === "p") {
      const p = para(c);
      const images = all(c, "blip")
        .map((x) => pictures.get(x))
        .filter(Boolean);
      if (p.content.length || !images.length) content.push(p);
      for (const attrs of images) content.push({ type: "image", attrs });
    }
    if (c.localName === "tbl") {
      const rows = children(c, "tr").map((row) => ({
        type: "tableRow",
        content: children(row, "tc").map((td) => ({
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
