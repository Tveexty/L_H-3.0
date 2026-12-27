import { unzipSync } from "fflate";
import { $, dialog, modal, button, esc, click } from "./common";

export function validName(name) {
  return (
    name.length <= 220 &&
    !/[\\:*?"<>|\x00-\x1f]/.test(name) &&
    name
      .split("/")
      .every(
        (p) =>
          p && p.trim() === p && p !== "." && p !== ".." && p !== "__proto__",
      )
  );
}
export async function read(files) {
  const out = [];
  let bytes = 0;
  const add = (name, data) => {
    if (!validName(name)) throw Error("Недопустимый путь файла");
    if (data.length > 1500000) throw Error("Лимит редактора — 1,5 МБ на файл");
    bytes += data.length;
    if (bytes > 12000000 || out.length >= 200)
      throw Error("Лимит проекта — 200 файлов и 12 МБ");
    if (data.includes(0))
      throw Error("В проекте поддерживаются только текстовые файлы");
    if (out.some((f) => f.name === name))
      throw Error("Повторяющееся имя файла");
    out.push({
      name,
      text: new TextDecoder("utf-8", { fatal: true }).decode(data),
    });
  };
  for (const file of files) {
    if (file.size > 12000000) throw Error("Максимальный размер архива 12 МБ");
    const data = new Uint8Array(await file.arrayBuffer());
    if (!/\.zip$/i.test(file.name)) {
      add(file.name, data);
      continue;
    }
    let budget = 12000000 - bytes,
      remaining = 200 - out.length;
    const entries = unzipSync(data, {
      filter: (entry) => {
        if (entry.name.endsWith("/")) return false;
        if (
          !validName(entry.name) ||
          entry.originalSize > 1500000 ||
          --remaining < 0 ||
          (budget -= entry.originalSize) < 0
        )
          throw Error("Недопустимый путь или превышен лимит ZIP");
        return true;
      },
    });
    for (const [name, b] of Object.entries(entries)) add(name, b);
  }
  if (!out.length) throw Error("В архиве нет файлов");
  return out;
}

export function explorer(files, active, select) {
  const tree = $("#files");
  tree.replaceChildren();
  const folders = new Map([["", tree]]);
  files
    .map((f, i) => ({ name: f.name, i }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach(({ name, i }) => {
      const parts = name.split("/"),
        file = parts.pop();
      let parent = tree,
        key = "";
      for (const part of parts) {
        key += part + "/";
        if (!folders.has(key)) {
          const group = document.createElement("details");
          group.open = true;
          group.innerHTML = "<summary>" + esc(part) + "</summary>";
          parent.append(group);
          folders.set(key, group);
        }
        parent = folders.get(key);
      }
      parent.insertAdjacentHTML(
        "beforeend",
        button("file" + i, "file-code", esc(file), true),
      );
      $("#file" + i).classList.toggle("current", i === active);
      click("file" + i, () => select(i));
    });
}

export function picker(actions, caption = "Команда") {
  dialog(
    '<input type="search" id="query" placeholder="' +
      caption +
      '" autocomplete="off"><div class="matches"></div>',
  );
  const query = $("#query"),
    results = $(".matches");
  function draw() {
    results.replaceChildren();
    const q = query.value.toLowerCase();
    for (const [name, action] of actions) {
      if (!name.toLowerCase().includes(q)) continue;
      const b = document.createElement("button");
      b.textContent = name;
      b.onclick = () => {
        modal.close();
        action();
      };
      results.append(b);
    }
  }
  draw();
  query.oninput = draw;
  query.onkeydown = (e) => {
    if (e.key === "Enter") results.firstChild?.click();
  };
  query.focus();
}

export function findInProject(files, open) {
  dialog(
    '<input id="query" type="search" placeholder="Поиск во всём проекте"><div class="matches"></div>',
  );
  const q = $("#query"),
    results = $(".matches");
  q.oninput = () => {
    const needle = q.value.toLowerCase();
    results.replaceChildren();
    if (!needle) return;
    for (const [n, file] of files.entries()) {
      const text = file.text.replace(/\r\n?/g, "\n"),
        lower = text.toLowerCase();
      let line = 1,
        prev = 0;
      for (
        let at = lower.indexOf(needle);
        at >= 0;
        at = lower.indexOf(needle, at + needle.length)
      ) {
        line += text.slice(prev, at).split("\n").length - 1;
        prev = at;
        const b = document.createElement("button");
        b.innerHTML =
          "<small>" +
          esc(file.name) +
          " · " +
          line +
          "</small>" +
          esc(text.slice(Math.max(0, at - 20), at + needle.length + 32));
        b.onclick = () => {
          modal.close();
          open(n, at, at + needle.length);
        };
        results.append(b);
        if (results.children.length >= 100) return;
      }
    }
    if (!results.children.length) results.textContent = "Совпадений нет";
  };
  q.focus();
}

// Runs only in a sandboxed iframe with an opaque origin and no native bridge.
function consoleRelay() {
  const post = (kind, args) =>
    parent.postMessage(
      {
        type: "log",
        kind,
        text: args
          .map((x) => {
            try {
              return typeof x === "object" ? JSON.stringify(x) : String(x);
            } catch {
              return "[Object]";
            }
          })
          .join(" ")
          .slice(0, 4096),
      },
      "*",
    );
  for (const key of ["log", "warn", "error", "info"])
    console[key] = (...args) => post(key, args);
  addEventListener("error", (e) => post("error", [e.message, e.lineno]));
  addEventListener("unhandledrejection", (e) => post("error", [e.reason]));
}

export function site(files, root) {
  const doc = new DOMParser().parseFromString(root.text, "text/html");
  doc.querySelectorAll("meta[http-equiv],base").forEach((x) => x.remove());
  const script = doc.createElement("script");
  script.textContent = "(" + consoleRelay.toString() + ")()";
  doc.head.prepend(script);
  const dir = root.name.slice(0, root.name.lastIndexOf("/") + 1);
  const path = (ref) =>
    new URL(ref, "https://project.invalid/" + dir).pathname.slice(1);
  const linked = new Set();
  function element(item) {
    const el = doc.createElement(
      item.name.endsWith(".css") ? "style" : "script",
    );
    el.textContent = item.text.replace(/<\/(script|style)/gi, "<\\/$1");
    return el;
  }
  const links = doc.querySelectorAll(
    'script[src],link[rel="stylesheet"][href]',
  );
  for (const node of links) {
    const ref = node.getAttribute("src") || node.getAttribute("href");
    if (!ref || /^([a-z]+:|\/\/)/i.test(ref)) {
      node.remove();
      continue;
    }
    const item = files.find(
      (x) => x.name === path(ref) && /\.(css|js)$/.test(x.name),
    );
    if (item) {
      linked.add(item.name);
      node.replaceWith(element(item));
    } else node.remove();
  }
  if (!linked.size)
    for (const item of files) {
      if (item.name.startsWith(dir) && /\.(js|css)$/.test(item.name))
        (item.name.endsWith("css") ? doc.head : doc.body).appendChild(
          element(item),
        );
    }
  return "<!doctype html>" + doc.documentElement.outerHTML;
}
