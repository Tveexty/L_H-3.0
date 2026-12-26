import { zipSync, strToU8 } from "fflate";
import { basicSetup, EditorView } from "codemirror";
import { oneDark } from "@codemirror/theme-one-dark";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { python } from "@codemirror/lang-python";
import { json } from "@codemirror/lang-json";
import { undo, redo, indentMore, indentLess } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import {
  $,
  library,
  button,
  click,
  choose,
  dialog,
  modal,
  icons,
  esc,
  save,
  toast,
} from "./common";
const template =
  '<!doctype html>\n<html lang="ru">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>Проект</title>\n</head>\n<body>\n  <h1>Привет, Luma!</h1>\n</body>\n</html>';
const web = () => ({
  title: "Мой сайт",
  files: [
    { name: "index.html", text: template },
    {
      name: "style.css",
      text: "body { background: #152238; color: #aafbea; font: 16px system-ui; padding: 20px; }",
    },
    {
      name: "main.js",
      text: "document.querySelector('h1').onclick = () => document.body.style.background = '#6037b4';",
    },
  ],
});
const ext = (f) => f.name.split(".").pop().toLowerCase();
const language = {
  js: javascript,
  ts: () => javascript({ typescript: true }),
  py: python,
  html,
  htm: html,
  json,
  css,
};
async function read(files) {
  const out = [];
  for (const f of files) {
    if (f.size > 1500000) throw Error("Лимит редактора — 1,5 МБ на файл");
    const text = await f.text();
    if (text.includes("\0")) throw Error("Выберите текстовый файл");
    out.push({ name: f.name, text });
  }
  return out;
}
const pick = (fn) =>
  choose("*/*", true, async (files) => fn(await read(files)));
let view;
library({
  title: "Code Studio",
  accent: "#75e4d4",
  types: [
    ["Веб-проект", "code-xml", web],
    [
      "Python",
      "file-code",
      () => ({
        title: "Python",
        files: [{ name: "main.py", text: 'print("Luma")\n' }],
      }),
    ],
    [
      "Файл",
      "plus",
      () => ({
        title: "Новый проект",
        files: [{ name: "file.txt", text: "" }],
      }),
    ],
  ],
  open: (create) => pick((files) => create({ title: files[0].name, files })),
  leave: () => view?.destroy(),
  edit(d, change, back) {
    let active = 0,
      preview = false;
    function render() {
      view?.destroy();
      preview = false;
      const f = d.files[active],
        lang = language[ext(f)];
      $("#work").innerHTML =
        '<nav class="tabs">' +
        button("add", "plus", "Добавить файл") +
        d.files
          .map(
            (item, n) =>
              '<button id="tab' +
              n +
              '" class="' +
              (n === active ? "active" : "") +
              '">' +
              esc(item.name) +
              "</button>",
          )
          .join("") +
        '</nav><div id="source"></div><nav>' +
        button("preview", "play", "Просмотр сайта") +
        button("search", "search", "Поиск") +
        button("undo", "undo-2", "Отменить") +
        button("redo", "redo-2", "Повторить") +
        '<button id="indent">⇥</button><button id="outdent">⇤</button>' +
        button("more", "ellipsis", "Файл") +
        "</nav>";
      view = new EditorView({
        parent: $("#source"),
        doc: f.text,
        extensions: [
          basicSetup,
          oneDark,
          EditorView.lineWrapping,
          lang ? lang() : [],
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              f.text = update.state.doc.toString();
              change();
            }
          }),
        ],
      });
      d.files.forEach((_, n) =>
        click("tab" + n, () => {
          active = n;
          render();
        }),
      );
      $("#tab" + active).scrollIntoView({ inline: "nearest" });
      for (const [id, cmd] of Object.entries({
        undo,
        redo,
        search: openSearchPanel,
        indent: indentMore,
        outdent: indentLess,
      }))
        click(id, () => {
          cmd(view);
          if (id !== "search") view.focus();
        });
      click("export", () => {
        dialog(
          '<button class="primary" id="saveFile">Сохранить файл</button><button id="archive">Весь проект в ZIP</button>',
        );
        click("saveFile", () => {
          modal.close();
          return save(f.name, new Blob([f.text], { type: "text/plain" }));
        });
        click("archive", () => {
          modal.close();
          const files = Object.create(null);
          for (const { name, text } of d.files) {
            if (
              !name ||
              name === "." ||
              name === ".." ||
              /[\\/]/.test(name) ||
              files[name]
            )
              throw Error("Проверьте имена файлов");
            files[name] = strToU8(text);
          }
          return save(
            d.title + ".zip",
            new Blob([zipSync(files)], { type: "application/zip" }),
          );
        });
      });
      function fileDialog(rename) {
        dialog(
          '<input id="filename" aria-label="Имя файла" value="' +
            esc(rename ? f.name : "script.js") +
            '"><button class="primary" id="accept">' +
            (rename ? "Переименовать" : "Создать файл") +
            "</button>" +
            (rename
              ? d.files.length > 1
                ? '<button id="remove">Удалить файл</button>'
                : ""
              : '<button id="load">Добавить с устройства</button>') +
            '<small id="validation"></small>',
        );
        click("accept", () => {
          const name = $("#filename").value.trim();
          if (
            !name ||
            /[\\/]/.test(name) ||
            d.files.some(
              (other) => other.name === name && (!rename || other !== f),
            )
          ) {
            $("#validation").textContent = "Выберите уникальное имя файла";
            return;
          }
          if (rename) f.name = name;
          else active = d.files.push({ name, text: "" }) - 1;
          modal.close();
          render();
          change();
        });
        if ($("#remove"))
          click("remove", () => {
            dialog(
              "<p>Удалить " +
                esc(f.name) +
                '?</p><button id="confirm">Удалить</button>',
            );
            click("confirm", () => {
              d.files.splice(active, 1);
              active = 0;
              modal.close();
              render();
              change();
            });
          });
        if (!rename)
          click("load", () => {
            modal.close();
            pick((files) => {
              for (const file of files) {
                while (d.files.some((x) => x.name === file.name))
                  file.name = "copy-" + file.name;
                active = d.files.push(file) - 1;
              }
              render();
              change();
            });
          });
      }
      click("more", () => fileDialog(true));
      click("add", () => fileDialog(false));
      click("preview", () => {
        const root = ["html", "htm"].includes(ext(f))
          ? f
          : d.files.find((x) => ["html", "htm"].includes(ext(x)));
        if (!root)
          return toast(
            "Для предпросмотра добавьте HTML. Запуск Python не поддерживается.",
          );
        preview = true;
        view.destroy();
        $("#work").innerHTML =
          '<nav><button id="return">К редактору</button><small>Локальный просмотр</small></nav><iframe sandbox="allow-scripts" title="Сайт"></iframe>';
        const doc = new DOMParser().parseFromString(root.text, "text/html");
        doc
          .querySelectorAll("meta[http-equiv],base")
          .forEach((x) => x.remove());
        for (const item of d.files) {
          const type = ext(item);
          if (!["js", "css"].includes(type)) continue;
          const el = doc.createElement(type === "js" ? "script" : "style");
          el.textContent = item.text.replace(/<\/(script|style)/gi, "<\\/$1");
          (type === "js" ? doc.body : doc.head).appendChild(el);
        }
        $("iframe").srcdoc = "<!DOCTYPE html>" + doc.documentElement.outerHTML;
        click("return", render);
      });
      icons();
    }
    back(() => {
      if (preview) {
        render();
        return true;
      }
    });
    render();
  },
});
