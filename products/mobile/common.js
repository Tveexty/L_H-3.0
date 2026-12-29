import { serial, transfer, folder, loadEntry, native } from "./transfer";
export { native };
import {
  createIcons,
  Minus,
  ArrowRight,
  Square,
  Circle,
  Sparkles,
  PenTool,
  Eraser,
  Settings2,
  WandSparkles,
  Diamond,
  StepBack,
  StepForward,
  Move,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignCenter,
  AlignLeft,
  AlignRight,
  List,
  ListOrdered,
  ImagePlus,
  Highlighter,
  Table,
  ChartColumn,
  PanelLeft,
  Terminal,
  Command,
  FilePlus,
  ChevronRight,
  Music,
  SlidersHorizontal,
  Layers,
  RotateCw,
  Type,
  ZoomIn,
  ZoomOut,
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
export const $ = (s, root = typeof document !== "undefined" ? document : null) =>
  root ? root.querySelector(s) : null;
export const main = $("main");
export const modal =
  typeof document !== "undefined"
    ? $("dialog#modal") ||
      $("dialog") ||
      (() => {
        const d = document.createElement("dialog");
        d.id = "modal";
        return d;
      })()
    : null;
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
      Minus,
      ArrowRight,
      Square,
      Circle,
      Sparkles,
      PenTool,
      Eraser,
      Settings2,
      WandSparkles,
      Diamond,
      StepBack,
      StepForward,
      Move,
      Bold,
      Italic,
      Underline,
      Strikethrough,
      AlignCenter,
      AlignLeft,
      AlignRight,
      List,
      ListOrdered,
      ImagePlus,
      Highlighter,
      Table,
      ChartColumn,
      PanelLeft,
      Terminal,
      Command,
      FilePlus,
      ChevronRight,
      Music,
      SlidersHorizontal,
      Layers,
      RotateCw,
      Type,
      ZoomIn,
      ZoomOut,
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
  let bar = $("#status");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "status";
    bar.setAttribute("role", "status");
    document.body.append(bar);
  }
  bar.hidden = false;
  bar.textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => (bar.hidden = true), 3900);
}
export const problem = (e) =>
  toast(e.message || "Не удалось выполнить операцию");
export function click(id, fn) {
  const el = $("#" + id);
  if (el) el.onclick = () => Promise.resolve().then(fn).catch(problem);
}
export function dialog(html) {
  if (!modal) return;
  if (!modal.isConnected) document.body.append(modal);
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
export async function save(name, blob) {
  const key = await serial(() => transfer(name, blob));
  toast("Файл сохранён");
  return key;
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
  parse,
  output,
  confirmExit = false,
  projectFolder,
  removeProject,
  leave = () => {},
}) {
  document.body.dataset.app = title.split(" ")[0].toLowerCase();
  document.documentElement.style.setProperty("--accent", accent);
  let current = null,
    back,
    stamp = 0;
  let pending,
    dirty = false,
    disk = Promise.resolve();
  let revision = 0,
    exported = 0;
  async function saveFile() {
    const doc = current,
      version = revision;
    const { name, blob } = await output(doc);
    const key = await save(name, blob);
    if (doc === current) exported = version;
    return key;
  }
  async function sync(doc) {
    clearTimeout(pending);
    if (!dirty || !doc?.link) return;
    dirty = false;
    const key = doc.link.key,
      version = revision;
    const write = async () => {
      const { name, blob } = await output(doc);
      await serial(() => transfer(name, blob, { key }));
      if (doc === current && doc.link?.key === key) exported = version;
      if (doc === current && !dirty) $("#saved").textContent = "Файл сохранён";
    };
    disk = disk.then(write, write);
    try {
      await disk;
    } catch (e) {
      if (doc === current) {
        dirty = true;
        $("#saved").textContent = "Только локально";
      }
      problem(e);
    }
  }
  let dbTimer,
    dbDirty = false,
    dbWaiters = [];
  async function flushDb(doc = current) {
    clearTimeout(dbTimer);
    if (!doc) {
      dbDirty = false;
      return true;
    }
    const rev = ++stamp;
    dbDirty = false;
    doc.updated = Date.now();
    if ($("#saved")) $("#saved").textContent = "Сохраняю…";
    try {
      await storage("put", doc);
      if (stamp === rev && $("#saved"))
        $("#saved").textContent =
          doc.link && dirty ? "Локально · запись…" : "Сохранено";
      const ws = dbWaiters;
      dbWaiters = [];
      for (const ok of ws) ok(true);
      return true;
    } catch (e) {
      if ($("#saved")) $("#saved").textContent = "Ошибка записи";
      toast("Не удалось сохранить проект. Проверьте свободное место.");
      const ws = dbWaiters;
      dbWaiters = [];
      for (const ok of ws) ok(false);
      return false;
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (dbDirty) flushDb(current);
      sync(current);
    }
  });
  function change(mark = true) {
    const doc = current;
    if (!doc) return Promise.resolve(false);
    if (mark) revision++;
    if (doc.link && mark) {
      dirty = true;
      clearTimeout(pending);
      pending = setTimeout(() => sync(doc), 1800);
    }
    doc.updated = Date.now();
    dbDirty = true;
    if ($("#saved")) $("#saved").textContent = "Сохраняю…";
    clearTimeout(dbTimer);
    return new Promise((resolve) => {
      dbWaiters.push(resolve);
      dbTimer = setTimeout(() => flushDb(doc), 350);
    });
  }
  function show(doc) {
    current = doc;
    revision = exported = 0;
    back = null;
    main.innerHTML =
      "<header>" +
      button("home", "chevron-left", "К проектам") +
      '<div class="grow"><input id="title" maxlength="90" aria-label="Имя проекта" value="' +
      esc(doc.title) +
      '"><small id="saved"></small></div>' +
      (output ? button("links", "folder-open", "Файл и автосохранение") : "") +
      button("export", "download", "Экспорт") +
      '</header><section id="work"></section>';
    $("#title").oninput = (e) => {
      doc.title = e.target.value || "Без названия";
      change();
    };
    click("home", home);
    $("#saved").textContent = "Сохранено";
    if (output)
      click("links", () => {
        dialog(
          "<h3>Файлы Android</h3><p>" +
            esc(doc.link?.name || "Черновик на устройстве") +
            '</p><button id="bind" class="primary">Автосохранение в новый файл</button><button id="share">Поделиться</button>' +
            (doc.link
              ? '<button id="recover">Скачать предыдущую копию</button><button id="unlink">Отключить автосохранение</button>'
              : ""),
        );
        click("bind", async () => {
          modal.close();
          const version = revision;
          const { name, blob } = await output(doc);
          const key = await save(name, blob);
          if (key && doc === current) {
            exported = version;
            doc.link = { name, key };
            await change(false);
          }
        });
        click("share", async () => {
          modal.close();
          const { name, blob } = await output(doc);
          await serial(() => transfer(name, blob, { op: "share" }));
        });
        if (doc.link) {
          click("unlink", () => {
            modal.close();
            clearTimeout(pending);
            dirty = false;
            delete doc.link;
            change(false);
          });
          click("recover", async () => {
            modal.close();
            await save(
              "backup-" + doc.link.name,
              await loadEntry(doc.link, true),
            );
          });
        }
      });
    edit(doc, change, (fn) => (back = fn), saveFile);
    icons();
  }
  async function create(info) {
    show({ ...info, id: crypto.randomUUID() });
    await flushDb(current);
  }
  async function home(keep = false) {
    if (current) {
      if (back?.()) return;
      const doc = current;
      document.activeElement?.blur();
      const flushed = await flushDb(doc);
      if (doc !== current) return;
      if (!flushed && !keep) {
        dialog(
          '<h3>Не удалось сохранить проект</h3><p>Проверьте свободное место на устройстве (ошибка памяти/IndexedDB). Выйти к списку проектов без сохранения последних изменений?</p><button id="stayDb" class="primary">Остаться</button><button id="leaveDb">Выйти без сохранения</button>',
        );
        click("stayDb", () => modal.close());
        click("leaveDb", () => {
          modal.close();
          return home(true);
        });
        return;
      }
      if (!keep) await sync(doc);
      if (doc.link) await disk.catch(() => {});
      if (doc !== current) return;
      if (confirmExit && !keep && (revision !== exported || dirty)) {
        dialog(
          "<h3>Закрыть «" +
            esc(doc.title) +
            "»?</h3><p>Черновик сохранён на устройстве. " +
            (dirty
              ? "Не удалось обновить связанный файл."
              : "Последние изменения ещё не сохранены в файл.") +
            '</p><button class="primary" id="saveAndExit">Сохранить в файл и выйти</button><button id="keepDraft">Оставить черновик</button><button id="continueEditing">Продолжить работу</button>',
        );
        click("continueEditing", () => modal.close());
        click("keepDraft", () => {
          modal.close();
          return home(true);
        });
        click("saveAndExit", async () => {
          modal.close();
          await saveFile();
          if (doc === current && revision === exported) return home(true);
        });
        return;
      }
      clearTimeout(pending);
      clearTimeout(dbTimer);
      dbDirty = false;
      dirty = false;
      leave();
      current = null;
    }
    const list = (await storage("getAll")).sort(
      (x, y) => y.updated - x.updated,
    );
    main.innerHTML =
      '<div class="home"><div class="row"><div class="logo">' +
      icon(types[0][1]) +
      '</div><strong>Luma</strong><span class="chip">На устройстве</span></div><section class="create"><h1>' +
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
      (parse
        ? '<div class="row folderBar"><button id="tree">Папка Android</button><button id="recentTree">Последняя папка</button></div>'
        : "") +
      '</section><section class="projects"><h2>Мои проекты</h2><input type="search" placeholder="Найти проект" aria-label="Найти проект" id="findProject"><div id="list"></div></section></div>';
    types.forEach((t, n) =>
      click("new" + n, async () => {
        const d = await t[2]();
        if (d) await create(d);
      }),
    );
    click("open", () => open(create));
    if (parse)
      for (const id of ["tree", "recentTree"])
        click(id, async () => {
          const { name, entries } = await folder(id === "recentTree");
          const actions = entries.map((entry) => [
            entry.name,
            async () => {
              modal.close();
              await create(await parse([await loadEntry(entry)]));
            },
          ]);
          if (projectFolder)
            actions.unshift([
              "Открыть как проект",
              async () => {
                modal.close();
                await create(await projectFolder(name, entries));
              },
            ]);
          dialog(
            "<h3>" +
              esc(name) +
              '</h3><input type="search" id="fileFilter" placeholder="Поиск"><div class="matches"></div>',
          );
          const search = $("#fileFilter"),
            box = $(".matches");
          function find() {
            box.replaceChildren();
            for (const [title, action] of actions) {
              if (!title.toLowerCase().includes(search.value.toLowerCase()))
                continue;
              const button = document.createElement("button");
              button.textContent = title;
              button.onclick = () => action().catch(problem);
              box.append(button);
              if (box.children.length >= 250) break;
            }
            if (!box.children.length) box.textContent = "Нет файлов";
          }
          search.oninput = find;
          find();
        });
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
            if (removeProject) removeProject(d.id);
            list.splice(n, 1);
            modal.close();
            draw();
          });
        });
      });
      icons();
      $("#findProject").oninput = () => {
        const query = $("#findProject").value.toLowerCase().trim();
        list.forEach(
          (d, n) =>
            ($("#p" + n).parentElement.hidden = !d.title
              .toLowerCase()
              .includes(query)),
        );
      };
      $("#findProject").oninput();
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
  const ready = home().catch(problem);
  window.addEventListener("luma:open", async (e) => {
    try {
      await ready;
      if (current) {
        await home();
        if (current) throw Error("Завершите текущую операцию");
      }
      if (e.detail === "error") throw Error("Нет доступа к файлу");
      if (modal.open) modal.close();
      await create(await parse([await loadEntry(JSON.parse(e.detail))]));
    } catch (error) {
      problem(error);
    }
  });
  main.ondragover = (e) => {
    if (!current) e.preventDefault();
  };
  main.ondrop = async (e) => {
    e.preventDefault();
    if (!current && e.dataTransfer.files.length)
      try {
        await create(await parse([...e.dataTransfer.files]));
      } catch (error) {
        problem(error);
      }
  };
}

// Keep large media blobs shared when recording an edit, not a second copy of the footage.
export function historyFor(read, restore, limit = 40) {
  const past = [],
    future = [];
  function move(from, to) {
    if (!from.length) return;
    to.push(read());
    return restore(from.pop());
  }
  return {
    checkpoint() {
      if (past.length >= limit) past.shift();
      past.push(read());
      future.length = 0;
    },
    undo: () => move(past, future),
    redo: () => move(future, past),
  };
}

export async function photo(file) {
  if (file.size > 16000000) throw Error("Максимальный размер фото 16 МБ");
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1500 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    const alpha = /image\/(png|webp)/.test(file.type) || !file.type;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return {
      src: canvas.toDataURL(alpha ? "image/png" : "image/jpeg", 0.87),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    img.close();
  }
}
