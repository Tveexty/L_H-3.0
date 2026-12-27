import { runPython, pythonHints } from "./python";
import { drawInk } from "./ink";
import { Compartment, EditorState } from "@codemirror/state";
import { indentUnit } from "@codemirror/language";
import { pythonLanguage } from "@codemirror/lang-python";
import { autocompletion } from "@codemirror/autocomplete";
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
    const states = new Map(),
      options = new Compartment();
    const settings = {
      font: 14,
      indent: 4,
      wrap: true,
      numbers: true,
      dark: true,
      suggest: true,
      spacing: 1.6,
    };
    try {
      Object.assign(settings, JSON.parse(localStorage.codeSettings || "{}"));
    } catch {}
    function extensions() {
      return [
        settings.dark
          ? oneDark
          : EditorView.theme({
              "&": { backgroundColor: "#fafbff", color: "#162039" },
            }),
        settings.wrap ? EditorView.lineWrapping : [],
        EditorState.tabSize.of(settings.indent),
        indentUnit.of(" ".repeat(settings.indent)),
        autocompletion({
          activateOnTyping: settings.suggest,
          maxRenderedOptions: 30,
        }),
        EditorView.theme({
          ".cm-scroller": {
            fontSize: settings.font + "px !important",
            lineHeight: settings.spacing + " !important",
          },
          ".cm-lineNumbers": { display: settings.numbers ? "" : "none" },
        }),
      ];
    }
    function preferences() {
      dialog(`<div class="settings"><h3>Редактор</h3>
        <label>Размер текста <output id="fontValue">${settings.font}</output><input type="range" min="11" max="26" id="font" value="${settings.font}"></label>
        <label>Межстрочный интервал <select id="spacing"><option>1.3</option><option>1.6</option><option>2</option></select></label>
        <label>Пробелов в отступе <select id="tabSize"><option>2</option><option>4</option><option>8</option></select></label>
        ${Object.entries({
          dark: "Тёмный фон",
          wrap: "Перенос строк",
          numbers: "Номера строк",
          suggest: "Подсказки при наборе",
        })
          .map(
            ([key, title]) =>
              `<label>${title}<input type="checkbox" id="pref${key}" ${settings[key] ? "checked" : ""}></label>`,
          )
          .join("")}</div>
        <button id="applySettings" class="primary">Применить</button>`);
      $("#spacing").value = settings.spacing;
      $("#tabSize").value = settings.indent;
      $("#font").oninput = () => ($("#fontValue").value = $("#font").value);
      click("applySettings", () => {
        for (const k of ["dark", "wrap", "numbers", "suggest"])
          settings[k] = $("#pref" + k).checked;
        Object.assign(settings, {
          font: +$("#font").value,
          indent: +$("#tabSize").value,
          spacing: +$("#spacing").value,
        });
        localStorage.codeSettings = JSON.stringify(settings);
        modal.close();
        for (const [file, state] of states)
          states.set(
            file,
            state.update({ effects: options.reconfigure(extensions()) }).state,
          );
        view.dispatch({ effects: options.reconfigure(extensions()) });
      });
    }
    let stopPython;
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
      stopPython?.();
      stopPython = null;
      view?.destroy();
      preview = false;
      const f = d.files[active],
        lang = language[ext(f)];
      const isPython = ext(f) === "py";
      d.activeFile = f.name;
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
        button(
          "preview",
          "play",
          isPython ? "Запустить Python" : "Просмотр сайта",
        ) +
        button("codePen", "pen-tool", "Выделять код пером") +
        button("suggest", "wand-sparkles", "Подсказки") +
        button("preferences", "settings-2", "Настройки редактора") +
        button("search", "search", "Поиск") +
        button("undo", "undo-2", "Отменить") +
        button("redo", "redo-2", "Повторить") +
        '<button id="indent">⇥</button><button id="outdent">⇤</button>' +
        button("more", "ellipsis", "Файл") +
        '</nav></div><section class="preview" hidden><nav><button id="return">К редактору</button><small>Предпросмотр</small></nav><iframe title="Сайт" sandbox="allow-scripts"></iframe><nav><b>Консоль</b><button id="clear">Очистить</button></nav><div id="logs"></div></section></div>';
      if (isPython) {
        $(".preview small").textContent = "MicroPython · офлайн";
        $(".preview").classList.add("pyOutput");
        $("iframe").hidden = true;
        $("#logs").before(
          Object.assign(document.createElement("button"), {
            id: "halt",
            textContent: "Остановить",
          }),
        );
        click("halt", () => stopPython?.());
      }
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
          (state.selection.main.empty
            ? "　 ·　 UTF-8"
            : "　 ·　 Выделено " + state.selection.main.length);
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
                options.of(extensions()),
                isPython
                  ? pythonLanguage.data.of({
                      autocomplete: pythonHints(d.files),
                    })
                  : [],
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
      click("preferences", preferences);
      click("suggest", () => {
        view.focus();
        startCompletion(view);
      });
      click("codePen", () => {
        const on = view.dom.classList.toggle("selectCode");
        $("#codePen").classList.toggle("primary", on);
        if (on) toast("Проведите пером по тексту. Пальцем можно прокручивать.");
      });
      let stroke;
      view.contentDOM.addEventListener(
        "pointerdown",
        (e) => {
          if (
            e.pointerType !== "pen" ||
            !view.dom.classList.contains("selectCode")
          )
            return;
          e.preventDefault();
          e.stopImmediatePropagation();
          stroke = {
            id: e.pointerId,
            anchor: view.posAtCoords({ x: e.clientX, y: e.clientY }, false),
          };
          view.contentDOM.setPointerCapture(e.pointerId);
          view.dispatch({ selection: { anchor: stroke.anchor } });
        },
        true,
      );
      view.contentDOM.addEventListener("pointermove", (e) => {
        if (stroke?.id !== e.pointerId) return;
        const head = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
        view.dispatch({
          selection: { anchor: stroke.anchor, head },
          scrollIntoView: true,
        });
      });
      view.contentDOM.onlostpointercapture = () => (stroke = null);
      function note() {
        const line = view.state.doc.lineAt(
          view.state.selection.main.head,
        ).number;
        drawInk({
          title: "Пометка · " + f.name + " · " + line,
          current: f.note,
          apply: (drawing) => {
            f.note = drawing;
            change();
          },
        });
      }
      function symbols() {
        const targets = [];
        syntaxTree(view.state).iterate({
          enter(node) {
            if (
              !/^(FunctionDefinition|ClassDefinition|FunctionDeclaration|ClassDeclaration)$/.test(
                node.name,
              )
            )
              return;
            const line = view.state.doc.lineAt(node.from);
            targets.push([
              line.number + "　" + line.text.trim().slice(0, 75),
              () => select(active, line.from, line.to),
            ]);
          },
        });
        if (!targets.length) return toast("Функций и классов не найдено");
        picker(targets, "Символы файла");
      }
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
            esc(rename ? f.name : isPython ? "module.py" : "script.js") +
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
        if (isPython) {
          stopPython?.();
          preview = true;
          $(".preview").hidden = false;
          $(".workspace").classList.add("showPreview");
          $("#logs").textContent = "Запуск…";
          $("#halt").disabled = false;
          let first = true;
          stopPython = runPython(
            $("iframe"),
            d.files,
            f.name,
            d.stdin || "",
            (text, done) => {
              const logs = $("#logs");
              if (first) logs.textContent = "";
              first = false;
              if (done) {
                $("#halt").disabled = true;
                stopPython = null;
              }
              logs.textContent += (done && logs.textContent ? "\n" : "") + text;
              logs.scrollTop = logs.scrollHeight;
            },
          );
          return;
        }
        const root = ["html", "htm"].includes(ext(f))
          ? f
          : d.files.find((x) => ["html", "htm"].includes(ext(x)));
        if (!root) return toast("Для предпросмотра добавьте HTML.");
        preview = true;
        $(".preview").hidden = false;
        $(".workspace").classList.add("showPreview");
        $("iframe").srcdoc = site(d.files, root);
        $("#logs").replaceChildren();
      });
      click("clear", () => $("#logs").replaceChildren());
      click("return", () => {
        stopPython?.();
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
        ["Символы файла", symbols],
        ["Настройки редактора", preferences],
        ["Рукописная пометка файла", note],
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
        [
          isPython ? "Выполнить Python" : "Просмотр сайта и консоль",
          () => $("#preview").click(),
        ],
        ["Сохранить или собрать ZIP", () => $("#export").click()],
      ];
      if (isPython)
        commands.unshift([
          "Ввод для input()",
          () => {
            dialog(`<h3>Ввод для Python</h3><p>Каждая строка передаётся следующему вызову input(). Эти данные сохраняются в проекте.</p>
          <textarea rows="5" id="stdin">${esc(d.stdin)}</textarea><button id="setStdin" class="primary">Сохранить</button>`);
            click("setStdin", () => {
              d.stdin = $("#stdin").value;
              change();
              modal.close();
            });
          },
        ]);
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
      stopPython?.();
      stopPython = null;
      view?.destroy();
      view = null;
      $("#work").onkeydown = null;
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
