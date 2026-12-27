import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import css from "@xterm/xterm/css/xterm.css" with { type: "text" };
import { native, serial, transfer } from "./transfer";
import { $, dialog, click, modal, toast } from "./common";
let sequence = 0;
const sessions = new Map();
window.addEventListener("luma:pty", ({ detail }) => {
  const n = detail.indexOf(":");
  sessions.get(+detail.slice(0, n))?.terminal.write(detail.slice(n + 1));
});
export function closeSessions() {
  for (const [id, s] of sessions) {
    native(JSON.stringify({ op: "closeShell", id }));
    s.terminal.dispose();
  }
  sessions.clear();
}
export function terminal(archive) {
  if (!$("#xtermCss")) {
    const el = document.createElement("style");
    el.id = "xtermCss";
    el.textContent = css;
    document.head.append(el);
  }
  dialog(
    '<div class="row"><button id="shellNew">+ sh</button><button id="shellExit">Завершить</button><div id="sessions" class="scrollx"></div></div><small>Изолированная копия проекта · /system/bin/sh · команды имеют права приложения</small><div id="shellWindow"></div><div class="row"><button id="interrupt">Ctrl+C</button><button id="previous">↑</button><button id="following">↓</button><button id="completion">Tab</button></div>',
  );
  let active;
  function show(id) {
    active = id;
    $("#sessions").replaceChildren();
    for (const [n, s] of sessions) {
      const b = document.createElement("button");
      b.textContent = "sh " + n;
      b.onclick = () => show(n);
      b.classList.toggle("primary", n === id);
      $("#sessions").append(b);
      if (n === id) {
        $("#shellWindow").replaceChildren(s.wrap);
        s.terminal.focus();
      }
    }
  }
  function send(text) {
    if (active) native(JSON.stringify({ op: "input", id: active, text }));
  }
  for (const [id, text] of Object.entries({
    interrupt: "\x03",
    previous: "\x1b[A",
    following: "\x1b[B",
    completion: "\t",
  }))
    click(id, () => send(text));
  async function launch() {
    const id = ++sequence;
    const terminal = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      scrollback: 3000,
      theme: { background: "#10121a" },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    const wrap = document.createElement("div");
    wrap.className = "terminalArea";
    $("#shellWindow").replaceChildren(wrap);
    terminal.open(wrap);
    fit.fit();
    sessions.set(id, { wrap, terminal });
    show(id);
    terminal.onData((data) =>
      native(JSON.stringify({ op: "input", id, text: data })),
    );
    try {
      await serial(() =>
        transfer("shell.zip", archive(), {
          op: "shell",
          id,
          cols: terminal.cols,
          rows: terminal.rows,
        }),
      );
    } catch (e) {
      terminal.write("Не удалось запустить терминал. " + e.message);
    }
  }
  click("shellNew", launch);
  click("shellExit", () => {
    if (!active) return;
    native(JSON.stringify({ op: "closeShell", id: active }));
    sessions.get(active).terminal.dispose();
    sessions.delete(active);
    $("#shellWindow").replaceChildren();
    show(sessions.keys().next().value);
  });
  if (sessions.size) show(sessions.keys().next().value);
  else launch();
}
