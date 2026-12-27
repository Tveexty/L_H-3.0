import { unzipSync } from "fflate";
import { $, dialog, modal, button, esc, problem, click } from "./common";

export function validName(name) {
  return (
    name.length <= 220 &&
    !/[\\:*?"<>|\x00-\x1f]/.test(name) &&
    name
      .split("/")
      .every(
        (p) =>
          p &&
          p.trim() === p &&
          p !== "." &&
          p !== ".." &&
          p !== "__proto__" &&
          p.toLowerCase() !== ".git",
      )
  );
}
export async function read(files, folder = false) {
  const out = [];
  let bytes = 0;
  const add = (name, data, handle) => {
    if (!validName(name)) throw Error("Недопустимый путь файла");
    if (data.length > 33554432) throw Error("Лимит редактора — 32 МиБ на файл");
    bytes += data.length;
    if (bytes > 134217728 || out.length >= 10000)
      throw Error("Лимит проекта — 10000 файлов и 128 МиБ");
    if (out.some((f) => f.name === name))
      throw Error("Повторяющееся имя файла");
    let text;
    if (!data.includes(0))
      try {
        text = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(data);
      } catch {}
    out.push({
      name,
      handle,
      text: text ?? "",
      ...(text == null ? { data } : {}),
    });
  };
  for (const file of files) {
    if (file.size > 134217728)
      throw Error("Максимальный размер архива 128 МиБ");
    const data = new Uint8Array(await file.arrayBuffer());
    if (folder || !/\.zip$/i.test(file.name)) {
      add(file.name, data, file.handle);
      continue;
    }
    let budget = 134217728 - bytes,
      remaining = 10000 - out.length;
    const entries = unzipSync(data, {
      filter: (entry) => {
        if (entry.name.endsWith("/")) return false;
        if (
          !validName(entry.name) ||
          entry.originalSize > 33554432 ||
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
        Promise.resolve().then(action).catch(problem);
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

const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function glob(list, name) {
  return list.split(",").some((pattern) => {
    const body = pattern
      .trim()
      .split(/(\*\*\/|\*\*|\*|\?)/)
      .map(
        (x) =>
          ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]" })[x] ??
          literal(x),
      )
      .join("");
    return new RegExp("^" + body + "$", "i").test(name);
  });
}
export function findInProject(files, open, refresh) {
  dialog(`<input id="query" type="search" placeholder="Поиск во всём проекте">
 <div class="row"><label><input type="checkbox" id="regex"> .*</label><label><input type="checkbox" id="case"> Aa</label><label><input type="checkbox" id="word"> Слово</label></div>
 <input id="include" placeholder="Включить **/*.ts, **/*.js"><input id="exclude" placeholder="Исключить dist/**">
 <input id="replacement" placeholder="Заменить на…"><small id="count"></small><button id="substitute">Заменить всё</button><div class="matches"></div>`);
  const results = $(".matches");
  let changes;
  function preview() {
    changes = [];
    results.replaceChildren();
    const q = $("#query").value;
    $("#count").textContent = "";
    if (!q) return;
    try {
      const w = $("#word").checked,
        re = new RegExp(
          (w ? "(?<![\\p{L}\\p{N}_])" : "") +
            "(?:" +
            ($("#regex").checked ? q : literal(q)) +
            ")" +
            (w ? "(?![\\p{L}\\p{N}_])" : ""),
          $("#case").checked ? "gu" : "giu",
        );
      let total = 0;
      for (const [n, file] of files.entries()) {
        if (
          file.data ||
          ($("#include").value && !glob($("#include").value, file.name)) ||
          glob($("#exclude").value, file.name)
        )
          continue;
        const text = file.text.replace(/\r\n?/g, "\n");
        let found = false;
        for (const m of text.matchAll(re)) {
          found = true;
          if (++total > 100000) throw Error("Уточните запрос");
          if (total > 250) continue;
          const b = document.createElement("button");
          const sub = $("#replacement").value;
          b.textContent =
            file.name +
            " · " +
            text.slice(Math.max(0, m.index - 18), m.index + m[0].length + 25) +
            (sub ? " → " + sub : "");
          b.onclick = () => {
            modal.close();
            open(n, m.index, m.index + m[0].length);
          };
          results.append(b);
        }
        if (found) {
          const value = $("#replacement").value;
          changes.push([
            file,
            text.replace(re, $("#regex").checked ? value : () => value),
          ]);
        }
      }
      $("#count").textContent =
        total +
        " совпадений · файлов " +
        changes.length +
        (total > 250 ? " · первые 250" : "");
    } catch (e) {
      changes = [];
      $("#count").textContent = e.message;
    }
  }
  for (const el of modal.querySelectorAll("input")) el.oninput = preview;
  click("substitute", () => {
    if (!changes?.length) return;
    dialog(
      "<p>Заменить совпадения в файлах (" +
        changes.length +
        ')?</p><button id="replaceYes">Применить</button>',
    );
    click("replaceYes", () => {
      for (const [file, text] of changes) file.text = text;
      modal.close();
      refresh();
    });
  });
  $("#query").focus();
}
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
