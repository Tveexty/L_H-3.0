import {
  createIcons,
  FileText,
  Table2,
  GalleryHorizontalEnd,
  CodeXml,
  Clapperboard,
  Plus,
  ChevronLeft,
  FolderOpen,
  Download,
  Trash2,
  Undo2,
  Redo2,
  Play,
  Pause,
  Search,
  ArrowUp,
  ArrowDown,
  Scissors,
  Copy,
  VolumeX,
  Volume2,
  Check,
  Printer,
  Eye,
  Film,
  Folder,
  FileCode,
  Ellipsis,
  Maximize2,
  X,
} from "lucide";
export const $ = (s, root = document) => root.querySelector(s);
export const main = $("main"),
  modal = $("dialog");
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const icon = (i) => '<i data-lucide="' + i + '"></i>';
export const button = (id, i, title, show = false) =>
  '<button id="' +
  id +
  '" aria-label="' +
  title +
  '">' +
  icon(i) +
  (show ? title : "") +
  "</button>";
export function icons() {
  createIcons({
    icons: {
      FileText,
      Table2,
      GalleryHorizontalEnd,
      CodeXml,
      Clapperboard,
      Plus,
      ChevronLeft,
      FolderOpen,
      Download,
      Trash2,
      Undo2,
      Redo2,
      Play,
      Pause,
      Search,
      ArrowUp,
      ArrowDown,
      Scissors,
      Copy,
      VolumeX,
      Volume2,
      Check,
      Printer,
      Eye,
      Film,
      Folder,
      FileCode,
      Ellipsis,
      Maximize2,
      X,
    },
  });
}
let timer;
export function toast(msg) {
  const bar = $("#status");
  bar.hidden = false;
  bar.textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => (bar.hidden = true), 3900);
}
export const problem = (e) =>
  toast(e.message || "Не удалось выполнить операцию");
export function click(id, fn) {
  $("#" + id).onclick = () => Promise.resolve().then(fn).catch(problem);
}
export function dialog(html) {
  modal.innerHTML =
    '<div class="row"><b>Действия</b>' +
    button("dismiss", "x", "Закрыть") +
    "</div>" +
    html;
  icons();
  click("dismiss", () => modal.close());
  modal.showModal();
}
export function choose(accept, many, handler) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = many;
  input.accept = accept;
  input.onchange = () => {
    if (input.files.length)
      Promise.resolve()
        .then(() => handler([...input.files]))
        .catch(problem);
  };
  input.click();
}
let port,
  receive,
  busy = false;
window.addEventListener("message", (e) => {
  if (
    port ||
    e.data !== "editor" ||
    !e.ports[0] ||
    (e.source !== null && e.source !== window)
  )
    return;
  port = e.ports[0];
  port.onmessage = (m) => receive?.(m.data);
});
export const native = (cmd) => port?.postMessage(cmd);
export async function save(name, blob) {
  if (!port)
    throw Error("Сохранение пока недоступно. Откройте приложение заново.");
  if (busy) throw Error("Дождитесь окончания сохранения");
  busy = true;
  const send = (msg) =>
    new Promise((resolve, reject) => {
      receive = (v) =>
        v === "saved" || v === "ready"
          ? resolve(v)
          : reject(
              Error(
                v === "cancel" ? "Сохранение отменено" : "Ошибка записи файла",
              ),
            );
      native(msg);
    });
  try {
    await send(
      JSON.stringify({
        name: name.replace(/[\\/:*?"<>|]/g, "_"),
        type: blob.type || "application/octet-stream",
        size: blob.size,
      }),
    );
    for (let i = 0; i < blob.size; i += 98304) {
      const bytes = new Uint8Array(
        await blob.slice(i, i + 98304).arrayBuffer(),
      );
      let raw = "";
      for (let n = 0; n < bytes.length; n += 8192)
        raw += String.fromCharCode(...bytes.subarray(n, n + 8192));
      await send("data:" + btoa(raw));
    }
    if ((await send("end")) !== "saved") throw Error("Запись не подтверждена");
    toast("Файл сохранён");
  } finally {
    busy = false;
    receive = null;
  }
}
const db = new Promise((ok, no) => {
  const op = indexedDB.open("luma-projects", 1);
  op.onupgradeneeded = () =>
    op.result.createObjectStore("files", { keyPath: "id" });
  op.onsuccess = () => ok(op.result);
  op.onerror = () => no(op.error);
});
async function storage(method, arg) {
  const tx = (await db).transaction(
    "files",
    method === "getAll" ? "readonly" : "readwrite",
  );
  const operation = tx.objectStore("files")[method](arg);
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok(operation.result);
    tx.onabort = () => no(tx.error);
  });
}
export function library({
  title,
  accent,
  types,
  edit,
  open,
  leave = () => {},
}) {
  document.documentElement.style.setProperty("--accent", accent);
  let current = null,
    back,
    stamp = 0;
  async function change() {
    const doc = current,
      rev = ++stamp;
    if (!doc) return;
    doc.updated = Date.now();
    if ($("#saved")) $("#saved").textContent = "Сохраняю…";
    try {
      await storage("put", doc);
      if (stamp === rev && $("#saved")) $("#saved").textContent = "Сохранено";
    } catch (e) {
      if ($("#saved")) $("#saved").textContent = "Ошибка записи";
      toast("Не удалось сохранить проект. Проверьте свободное место.");
      return false;
    }
    return true;
  }
  function show(doc) {
    current = doc;
    back = null;
    main.innerHTML =
      "<header>" +
      button("home", "chevron-left", "К проектам") +
      '<div class="grow"><input id="title" maxlength="90" aria-label="Имя проекта" value="' +
      esc(doc.title) +
      '"><small id="saved"></small></div>' +
      button("export", "download", "Экспорт") +
      '</header><section id="work"></section>';
    $("#title").oninput = (e) => {
      doc.title = e.target.value || "Без названия";
      change();
    };
    click("home", home);
    edit(doc, change, (fn) => (back = fn));
    icons();
  }
  async function create(info) {
    show({ ...info, id: crypto.randomUUID() });
    await change();
  }
  async function home() {
    if (current) {
      if (back?.()) return;
      if (!(await change())) return;
      leave();
      current = null;
    }
    const list = (await storage("getAll")).sort(
      (x, y) => y.updated - x.updated,
    );
    main.innerHTML =
      '<div class="home"><div class="row"><div class="logo">' +
      icon(types[0][1]) +
      '</div><strong>Luma</strong><span class="chip">На устройстве</span></div><h1>' +
      title +
      '</h1><div class="new">' +
      types
        .map(
          ([name, i], n) =>
            '<button id="new' + n + '">' + icon(i) + name + "</button>",
        )
        .join("") +
      "</div>" +
      button("open", "folder-open", "Открыть файл", true) +
      '<h2>Мои проекты</h2><div id="list"></div></div>';
    types.forEach((t, n) =>
      click("new" + n, async () => {
        const d = await t[2]();
        if (d) await create(d);
      }),
    );
    click("open", () => open(create));
    const draw = () => {
      $("#list").innerHTML =
        list
          .map(
            (d, n) =>
              '<div class="row card"><button class="grow" id="p' +
              n +
              '">' +
              icon(d.icon || types[0][1]) +
              '<div class="grow"><strong>' +
              esc(d.title) +
              "</strong><small>" +
              new Date(d.updated).toLocaleString("ru-RU") +
              "</small></div></button>" +
              button("del" + n, "trash-2", "Удалить") +
              "</div>",
          )
          .join("") ||
        '<div class="empty">Здесь появятся сохранённые проекты</div>';
      list.forEach((d, n) => {
        click("p" + n, () => show(d));
        click("del" + n, () => {
          dialog(
            "<p>Удалить проект «" +
              esc(d.title) +
              '» с этого устройства?</p><button class="primary" id="confirm">Удалить</button>',
          );
          click("confirm", async () => {
            await storage("delete", d.id);
            list.splice(n, 1);
            modal.close();
            draw();
          });
        });
      });
      icons();
    };
    draw();
  }
  window.goBack = () => {
    if (modal.open) {
      modal.close();
      return true;
    }
    if (!current) return false;
    home().catch(problem);
    return true;
  };
  home().catch(problem);
}
