import {
  read,
  validName,
  explorer,
  picker,
  findInProject,
  site,
} from "./workspace";
import {
  toggleComment,
  copyLineDown,
  indentSelection,
} from "@codemirror/commands";
import { startCompletion } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { linter, lintGutter, nextDiagnostic } from "@codemirror/lint";
import { jsonParseLinter } from "@codemirror/lang-json";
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
function syntaxErrors(view) {
  const errors = [];
  syntaxTree(view.state).iterate({
    enter(node) {
      if (node.type.isError && errors.length < 50)
        errors.push({
          from: node.from,
          to: node.to,
          severity: "error",
          message: "Проверьте синтаксис",
        });
    },
  });
  return errors;
}
const pick = (fn) =>
  choose("*/*", true, async (files) => fn(await read(files)));
let view, dispose;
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
  leave: () => dispose?.(),
  edit(d, change, back) {
    const states = new Map();
    let active = d.files.findIndex((f) => f.name === d.activeFile);
    if (active < 0) active = 0;
    let sidebar = matchMedia("(min-width:740px)").matches;
    const layout = matchMedia("(min-width:740px)");
    const adapt = () => {
      sidebar = layout.matches;
      $("#explorer").hidden = !sidebar;
    };
    layout.addEventListener("change", adapt);
    let preview = false;
    function select(n, start, end) {
      if (!layout.matches) sidebar = false;
      active = n;
      d.activeFile = d.files[n].name;
      render();
      if (start !== undefined) {
        view.dispatch({
          selection: { anchor: start, head: end },
          scrollIntoView: true,
        });
        view.focus();
      }
    }
    function render() {
      view?.destroy();
      preview = false;
      const f = d.files[active],
        lang = language[ext(f)];
      $("#work").innerHTML =
        '<div class="workspace"><aside id="explorer"><div class="row"><b>Проводник</b>' +
        button("allSearch", "search", "Поиск в проекте") +
        '</div><div id="files"></div></aside><div class="codePane"><nav class="tabs">' +
        button("tree", "panel-left", "Проводник") +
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
        '</nav><div id="source"></div><div class="statusline" id="position"></div><nav class="bottom">' +
        button("commands", "command", "Палитра команд") +
        button("preview", "play", "Просмотр сайта") +
        button("search", "search", "Поиск") +
        button("undo", "undo-2", "Отменить") +
        button("redo", "redo-2", "Повторить") +
        '<button id="indent">⇥</button><button id="outdent">⇤</button>' +
        button("more", "ellipsis", "Файл") +
        '</nav></div><section class="preview" hidden><nav><button id="return">К редактору</button><small>Предпросмотр</small></nav><iframe title="Сайт" sandbox="allow-scripts"></iframe><nav><b>Консоль</b><button id="clear">Очистить</button></nav><div id="logs"></div></section></div>';
      $("#explorer").hidden = !sidebar;
      explorer(d.files, active, select);
      click("tree", () => {
        sidebar = !sidebar;
        $("#explorer").hidden = !sidebar;
      });
      const find = () => findInProject(d.files, select);
      click("allSearch", find);
      const status = (state) => {
        const pos = state.selection.main.head,
          line = state.doc.lineAt(pos);
        $("#position").textContent =
          ext(f).toUpperCase() +
          "　 ·　 Стр " +
          line.number +
          ", стлб " +
          (pos - line.from + 1) +
          "　 ·　 UTF-8";
      };
      view = new EditorView({
        parent: $("#source"),
        ...(states.has(f)
          ? { state: states.get(f) }
          : {
              doc: f.text,
              extensions: [
                lang
                  ? [
                      lintGutter(),
                      linter(
                        ext(f) === "json" ? jsonParseLinter() : syntaxErrors,
                      ),
                    ]
                  : [],
                basicSetup,
                oneDark,
                EditorView.lineWrapping,
                lang ? lang() : [],
                EditorView.updateListener.of((update) => {
                  states.set(f, update.state);
                  status(update.state);
                  if (update.docChanged) {
                    f.text = update.state.doc.toString();
                    change();
                  }
                }),
              ],
            }),
      });
      status(view.state);
      d.files.forEach((_, n) =>
        click("tab" + n, () => {
          select(n);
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
          return save(
            f.name.split("/").pop(),
            new Blob([f.text], { type: "text/plain" }),
          );
        });
        click("archive", () => {
          modal.close();
          const files = Object.create(null);
          for (const { name, text } of d.files) {
            if (!validName(name) || files[name])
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
          '<small>Путь в проекте, например src/app.js</small><input id="filename"  aria-label="Имя файла" value="' +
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
            !validName(name) ||
            d.files.some(
              (other) => other.name === name && (!rename || other !== f),
            )
          ) {
            $("#validation").textContent = "Выберите уникальное имя файла";
            return;
          }
          if (rename) {
            f.name = name;
            states.delete(f);
          } else active = d.files.push({ name, text: "" }) - 1;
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
              states.delete(f);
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
                  file.name = file.name.replace(
                    /[^/]+$/,
                    (name) => "copy-" + name,
                  );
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
        $(".preview").hidden = false;
        $(".workspace").classList.add("showPreview");
        $("iframe").srcdoc = site(d.files, root);
        $("#logs").replaceChildren();
      });
      click("clear", () => $("#logs").replaceChildren());
      click("return", () => {
        preview = false;
        $(".preview").hidden = true;
        $(".workspace").classList.remove("showPreview");
        $("iframe").removeAttribute("srcdoc");
        view.focus();
      });
      const quick = () =>
        picker(
          d.files.map((item, i) => [item.name, () => select(i)]),
          "Открыть файл",
        );
      const commands = [
        ["Открыть файл　Ctrl P", quick],
        ["Найти в проекте　Ctrl Shift F", find],
        ["Найти и заменить", () => openSearchPanel(view)],
        [
          "Перейти к строке",
          () => {
            dialog(
              '<input type="number" min="1" id="line" placeholder="Номер строки"><button id="jump">Перейти</button>',
            );
            click("jump", () => {
              const n = Number($("#line").value);
              if (!Number.isInteger(n) || n < 1 || n > view.state.doc.lines)
                return;
              modal.close();
              view.dispatch({
                selection: { anchor: view.state.doc.line(n).from },
                scrollIntoView: true,
              });
              view.focus();
            });
          },
        ],
        ["Закомментировать строки", () => toggleComment(view)],
        ["Дублировать строку", () => copyLineDown(view)],
        ["Исправить отступы выделения", () => indentSelection(view)],
        [
          "Подсказки",
          () => {
            view.focus();
            startCompletion(view);
          },
        ],
        [
          "Следующая ошибка",
          () => {
            if (!nextDiagnostic(view)) toast("Ошибок синтаксиса не найдено");
          },
        ],
        ["Создать файл", () => fileDialog(false)],
        ["Переименовать или удалить", () => fileDialog(true)],
        ["Просмотр сайта и консоль", () => $("#preview").click()],
        ["Сохранить или собрать ZIP", () => $("#export").click()],
      ];
      if (ext(f) === "json")
        commands.unshift([
          "Форматировать JSON",
          () => {
            try {
              view.dispatch({
                changes: {
                  from: 0,
                  to: view.state.doc.length,
                  insert: JSON.stringify(JSON.parse(f.text), null, 2),
                },
              });
            } catch {
              toast("Проверьте синтаксис JSON");
            }
          },
        ]);
      click("commands", () => picker(commands));
      $("#work").onkeydown = (e) => {
        if (e.key === "Escape" && preview) {
          $("#return").click();
          return;
        }
        if (!e.ctrlKey && !e.metaKey) return;
        const act = {
          KeyP: e.shiftKey ? () => picker(commands) : quick,
          KeyF: e.shiftKey ? find : null,
          KeyS: () => $("#export").click(),
          Enter: () => $("#preview").click(),
        }[e.code];
        if (act) {
          e.preventDefault();
          act();
        }
      };
      icons();
    }
    const log = (e) => {
      if (
        !preview ||
        e.source !== $("iframe")?.contentWindow ||
        e.data?.type !== "log" ||
        typeof e.data.text !== "string"
      )
        return;
      const logs = $("#logs"),
        row = document.createElement("div");
      row.textContent = e.data.text.slice(0, 4096);
      if (e.data.kind === "error") row.style.color = "#ff9682";
      logs.append(row);
      if (logs.children.length > 100) logs.firstChild.remove();
      logs.scrollTop = logs.scrollHeight;
    };
    window.addEventListener("message", log);
    dispose = () => {
      view?.destroy();
      view = null;
      window.removeEventListener("message", log);
      layout.removeEventListener("change", adapt);
    };
    back(() => {
      if (preview) {
        $("#return").click();
        return true;
      }
      if (sidebar && !layout.matches) {
        $("#tree").click();
        return true;
      }
    });
    render();
  },
});
