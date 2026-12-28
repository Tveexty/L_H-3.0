import { extraFonts } from "./office-fonts";
import { $, click, dialog, modal, esc, problem, toast, save } from "./common";
import { serial, transfer } from "./transfer";
import { officeBlob } from "./formats";
import css from "./ribbon.css" with { type: "text" };
import {
  createElement,
  ClipboardPaste,
  Scissors,
  Copy,
  Paintbrush,
  Search,
  Replace,
  MousePointer2,
  FilePlus2,
  PenTool,
  Table2,
  TableProperties,
  TableCellsMerge,
  Grid2X2,
  Save,
  Undo2,
  Redo2,
  ChevronDown,
  ChevronUp,
  UserRoundPlus,
  Lightbulb,
  AlignLeft,
  AlignRight,
  AlignCenter,
  AlignJustify,
  List,
  ListOrdered,
  ListTree,
  IndentDecrease,
  IndentIncrease,
  WrapText,
  PaintBucket,
  Highlighter,
  Eraser,
  ChartColumn,
  ArrowDownAZ,
  Funnel,
  PanelsTopLeft,
  Image,
  BookOpen,
  Pilcrow,
  FolderOpen,
  Settings2,
  MessageSquare,
  Columns3,
  Signature,
  FileText,
  ArrowDownUp,
  Presentation,
} from "lucide";
const glyphs = {
  present: Presentation,
  paste: ClipboardPaste,
  cut: Scissors,
  copy: Copy,
  painter: Paintbrush,
  find: Search,
  replace: Replace,
  selectAll: MousePointer2,
  pdf: FilePlus2,
  sign: Signature,
  conditional: TableProperties,
  tableStyle: Table2,
  cellStyle: PanelsTopLeft,
  merge: TableCellsMerge,
  grid: Grid2X2,
  export: Save,
  undo: Undo2,
  redo: Redo2,
  share: UserRoundPlus,
  lamp: Lightbulb,
  "align-left": AlignLeft,
  "align-center": AlignCenter,
  "align-right": AlignRight,
  "align-justify": AlignJustify,
  list: List,
  "list-ordered": ListOrdered,
  multi: ListTree,
  less: IndentDecrease,
  more: IndentIncrease,
  wrap: WrapText,
  shade: PaintBucket,
  highlighter: Highlighter,
  clear: Eraser,
  chart: ChartColumn,
  sort: ArrowDownAZ,
  filter: Funnel,
  photo: Image,
  sketch: PenTool,
  book: BookOpen,
  marks: Pilcrow,
  links: FolderOpen,
  pageSetup: Settings2,
  comment: MessageSquare,
  columns: Columns3,
  spacing: ArrowDownUp,
  table: Table2,
  doc: FileText,
};
const el = (tag, cls = "", text = "") =>
  Object.assign(document.createElement(tag), {
    className: cls,
    textContent: text,
  });
function icon(name) {
  return createElement(glyphs[name], { "stroke-width": 1.65 });
}
export function menu(title, items) {
  dialog("<h3>" + esc(title) + "</h3><div class='matches'></div>");
  for (const [name, action] of items) {
    const b = el("button", "", name);
    b.onclick = () => {
      modal.close();
      Promise.resolve().then(action).catch(problem);
    };
    $(".matches").append(b);
  }
}
export function form(title, fields, apply) {
  dialog("<h3>" + esc(title) + "</h3><form id='options14'></form>");
  const form = $("#options14");
  for (const [key, label, value, kind = "text", attrs = {}] of fields) {
    const wrap = el("label", "", label);
    const input = el(
      Array.isArray(kind)
        ? "select"
        : kind === "textarea"
          ? "textarea"
          : "input",
    );
    if (Array.isArray(kind))
      for (const option of kind)
        input.add(
          new Option(
            ...(Array.isArray(option)
              ? [option[1], option[0]]
              : [option, option]),
          ),
        );
    else if (kind !== "textarea") input.type = kind;
    input.id = "field" + key;
    Object.assign(input, attrs);
    if (kind === "checkbox") input.checked = !!value;
    else input.value = value ?? "";
    wrap.append(input);
    form.append(wrap);
  }
  form.append(el("button", "primary", "Применить"));
  form.onsubmit = (e) => {
    e.preventDefault();
    const values = Object.fromEntries(
      fields.map(([k, , , type]) => {
        const input = $("#field" + k);
        return [
          k,
          type === "checkbox"
            ? input.checked
            : type === "number"
              ? Number(input.value)
              : input.value,
        ];
      }),
    );
    modal.close();
    Promise.resolve()
      .then(() => apply(values))
      .catch(problem);
  };
}
export function button(id, label, face, action, cls = "") {
  const b = el("button", cls);
  if (id) b.id = id;
  b.title = label;
  b.setAttribute("aria-label", label);
  if (face in glyphs) b.append(icon(face));
  else b.textContent = face;
  if (cls.includes("big") || cls.includes("labelled"))
    b.append(el("span", "", label));
  b.onmousedown = (e) => e.preventDefault();
  b.onclick = () => {
    try {
      Promise.resolve(action()).catch(problem);
    } catch (e) {
      problem(e);
    }
  };
  return b;
}
export function select(id, label, values, value, fn) {
  const s = el("select");
  s.id = id;
  s.title = label;
  s.setAttribute("aria-label", label);
  for (const v of values)
    s.add(Array.isArray(v) ? new Option(v[1], v[0]) : new Option(v, v));
  s.value = value;
  s.onchange = () => fn(s.value);
  return s;
}
export function fontControls(apply, get) {
  const fonts = [
    "Calibri",
    "Times New Roman",
    "Arial",
    "Georgia",
    "Courier New",
    "Verdana",
    "Roboto",
    ...extraFonts,
    "serif",
    "sans-serif",
    "monospace",
  ];
  const family = select("family", "Шрифт", fonts, get().family, (v) =>
    apply("family", v),
  );
  for (const opt of family.options) opt.style.fontFamily = opt.value;
  const size = el("input");
  size.id = "size";
  size.title = "Кегль";
  size.setAttribute("aria-label", "Кегль");
  size.inputMode = "decimal";
  size.value = get().size;
  const set = (n) => {
    if (Number.isFinite(n) && n >= 1 && n <= 300)
      apply("size", Math.round(n * 2) / 2);
    else toast("Размер от 1 до 300 пт");
    size.value = get().size;
  };
  size.onchange = () => set(Number(size.value.replace(",", ".")));
  size.onkeydown = (e) => {
    if (e.key === "Enter") size.blur();
  };
  return [
    family,
    size,
    button("growFont", "Увеличить шрифт", "A˄", () => set(+get().size + 1)),
    button("shrinkFont", "Уменьшить шрифт", "A˅", () => set(+get().size - 1)),
  ];
}
export function color(id, label, value, fn) {
  const s = el("input");
  s.id = id;
  s.title = label;
  s.setAttribute("aria-label", label);
  s.type = "color";
  s.value = value;
  s.onchange = () => fn(s.value);
  return s;
}
export const group = (name, rows, more) => ({ name, rows, more });
export const big = (id, label, glyph, fn) =>
  button(id, label, glyph, fn, "big");
export const stack = (...rows) => {
  const node = el("div", "stack");
  for (const r of rows) {
    const row = el("div", "toolsRow");
    row.append(...r);
    node.append(row);
  }
  return node;
};
export function ribbon(d, tabs, shortcuts = {}) {
  if (!$("#ribbonCss")) {
    const s = el("style");
    s.id = "ribbonCss";
    s.textContent = css;
    document.head.append(s);
  }
  const work = $("#work"),
    header = $("main>header"),
    excel = d.type === "sheet",
    slides = d.type === "slides";
  const brand = slides ? "powerpoint" : excel ? "excel" : "word",
    suffix = slides
      ? ".pptx - Luma Slides"
      : excel
        ? ".xlsx - Luma Excel"
        : ".docx - Luma Word";
  work.className = "desk " + brand;
  header.className = work.className;
  const old = $(".ribbon", work);
  const bar = el("div", "officeBar"),
    strip = el("div", "tabStrip"),
    body = el("div", "groupStrip"),
    tools = el("div", "ribbonTabLine");
  old.replaceWith(bar);
  bar.append(tools, body);
  tools.append(strip);
  const title = $("#title");
  if (!header.querySelector(".nameSuffix")) {
    title.parentNode.append(el("span", "nameSuffix", suffix));
    const resize = () =>
      (title.style.width =
        Math.max(5, Math.min(38, title.value.length + 2)) + "ch");
    resize();
    title.addEventListener("input", resize);
    const q = el("div", "quick");
    header.insertBefore(q, title.parentNode);
    const prefs = button("quickPrefs", "Настроить быстрый доступ", "⌄", () => {
      const keys = ["export", "undo", "redo", "links"];
      form(
        "Быстрый доступ",
        keys.map((k) => [
          k,
          $("#" + k).title || $("#" + k).getAttribute("aria-label"),
          !$("#" + k).hidden,
          "checkbox",
        ]),
        (v) => {
          for (const k of keys) {
            localStorage["quick14" + k] = v[k] ? "show" : "hide";
            $("#" + k).hidden = !v[k];
          }
        },
      );
    });
    header.append(prefs);
  }
  const q = header.querySelector(".quick");
  q.replaceChildren(
    $("#export"),
    old.querySelector("#undo"),
    old.querySelector("#redo"),
    $("#links"),
  );
  for (const b of q.children) {
    b.replaceChildren(icon(b.id));
    b.hidden = localStorage["quick14" + b.id] === "hide";
  }
  const send = () =>
    serial(async () =>
      transfer(d.title + suffix.split(" ")[0], await officeBlob(d), {
        op: "share",
      }),
    );
  const share = button("share14", "Общий доступ", "share", send, "labelled");
  const search = button(
    "commands14",
    "Что вы хотите сделать?",
    "lamp",
    () => findCommand(),
    "labelled",
  );
  const collapse = button(
    "collapse",
    "Свернуть или развернуть ленту",
    "⌃",
    () => fold(!body.hidden),
  );
  function fold(on) {
    body.hidden = on;
    collapse.textContent = on ? "⌄" : "⌃";
    localStorage["fold14"] = on ? "yes" : "no";
  }
  tools.append(share, collapse);
  const fire = (id) => () => $("#" + id)?.click();
  const file = [
    group(slides ? "Презентация" : "Документ", [
      [
        big("save14", "Сохранить", "export", fire("export")),
        big("file14", "Файлы Android", "links", fire("links")),
        big("send14", "Общий доступ", "share", send),
        big("back14", "К проектам", "book", fire("home")),
      ],
    ]),
  ];
  const pages = { Файл: file, ...tabs };
  const commands = [];
  function show(name) {
    for (const b of strip.querySelectorAll("[role=tab]"))
      b.setAttribute("aria-selected", b.textContent === name);
    for (const g of body.children) g.hidden = g.dataset.tab !== name;
    body.scrollLeft = 0;
  }
  function invoke(c) {
    show(c.tab);
    fold(false);
    c.node.scrollIntoView({ inline: "nearest", block: "nearest" });
    if (c.node.tagName === "BUTTON") c.node.click();
    else c.node.focus();
  }
  function findCommand() {
    dialog(
      '<input id="commandSearch" type="search" placeholder="Что вы хотите сделать?"><div class="matches"></div>',
    );
    const input = $("#commandSearch"),
      list = $(".matches");
    input.oninput = () => {
      list.replaceChildren();
      for (const c of commands.filter((x) =>
        x.title.toLowerCase().includes(input.value.toLowerCase()),
      )) {
        const b = el("button", "", c.title);
        b.onclick = () => {
          modal.close();
          invoke(c);
        };
        list.append(b);
      }
    };
    input.oninput();
    input.focus();
  }
  for (const [name, groups] of Object.entries(pages)) {
    const tab = button("", name, name, () => {
      show(name);
      fold(false);
    });
    tab.setAttribute("role", "tab");
    tab.ondblclick = () => fold(true);
    strip.append(tab);
    for (const { name: caption, rows, more } of groups) {
      const g = el("div", "toolGroup"),
        row = el("div", "groupContent");
      g.dataset.tab = name;
      for (const r of rows) row.append(Array.isArray(r) ? stack(r) : r);
      const own = [];
      for (const node of row.querySelectorAll("button,input,select")) {
        const label =
          node.getAttribute("aria-label") || node.title || node.textContent;
        const c = {
          tab: name,
          node,
          title: name + " · " + caption + " · " + label,
        };
        commands.push(c);
        own.push([label, () => invoke(c)]);
        if (node.tagName === "BUTTON")
          node.onmousedown = (e) => e.preventDefault();
      }
      const foot = el("div", "groupFoot", caption);
      foot.append(
        button(
          "",
          caption + " подробно",
          "↘",
          more || (() => menu(caption, own)),
        ),
      );
      g.append(row, foot);
      body.append(g);
    }
  }
  strip.append(search);
  show("Главная");
  fold(localStorage.fold14 === "yes");
  $("main").onkeydown = (e) => {
    if (
      !work.isConnected ||
      modal.open ||
      !(e.ctrlKey || e.metaKey) ||
      e.altKey
    )
      return;
    if (
      ["KeyX", "KeyC", "KeyV"].includes(e.code) &&
      e.target.matches("input,textarea") &&
      (e.target.id === "formula" ||
        e.target.selectionStart !== e.target.selectionEnd)
    )
      return;
    const action = {
      KeyS: fire("export"),
      KeyZ: fire("undo"),
      KeyY: fire("redo"),
      KeyF: fire("find"),
      KeyH: fire("replace"),
      KeyB: fire("bold"),
      KeyI: fire("italic"),
      KeyU: fire("underline"),
      ...shortcuts,
    }[e.code];
    if (
      action &&
      !e.defaultPrevented &&
      !e.target.closest(".officeBar,header")
    ) {
      e.preventDefault();
      Promise.resolve().then(action).catch(problem);
    }
  };
}
