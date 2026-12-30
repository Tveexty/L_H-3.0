import { motionFields, motionInit, motionValues } from "./motion-tools";
import { $, button, click, dialog, modal, icons, esc } from "./common";
import { drawInk } from "./ink";
import { motionAt, setMotion } from "./motion";
import { compose, duration } from "./compositor";

export const tools = () => `
  <nav class="clipTools">
    ${button("frameBack", "step-back", "Шаг назад")}
    ${button("frameNext", "step-forward", "Шаг вперёд")}
    ${button("draw", "pen-tool", "Рисунок на видео")}
    ${button("newTitle", "type", "Добавить слой текста")}
    ${button("key", "diamond", "Ключевой кадр")}
    ${button("pan", "move", "Перемещать кадр")}
  </nav>
  <div id="layers" class="scrollx"></div>
  <details id="animation"><summary>Ключевые кадры</summary>
    <small>Выберите позицию и нажмите ромб. Для следующей точки передвиньте кадр или измените масштаб в другой позиции.</small>
    <div id="keyframes" class="scrollx"></div>
    <label class="cut-range-row"><span>Масштаб</span><input id="zoom" type="range" min=".5" max="4" step=".01"></label>
    <div class="options">
    <label class="cut-range-row"><span>По горизонтали</span><input id="panX" type="range" min="-.8" max=".8" step=".01"></label>
    <label class="cut-range-row"><span>По вертикали</span><input id="panY" type="range" min="-.8" max=".8" step=".01"></label>
    </div>
    <label class="cut-check-row"><input id="smooth" type="checkbox"> <span>Плавная интерполяция</span></label>
    <div class="row"><button id="deleteKey">Убрать точку</button><button id="resetMotion">Сбросить</button></div>
  </details>`;

export function wireTools({
  clip: c,
  canvas,
  v,
  overlay,
  inset,
  fps,
  history,
  change,
  paint,
  render,
  seekTo,
  locked,
}) {
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const current = () => clamp(v.currentTime, c.start, c.end);
  const point = () => motionAt(c, current());
  function markers() {
    const list = $("#keyframes");
    list.innerHTML = "";
    for (const key of c.keys || []) {
      if (key.at < c.start || key.at > c.end) continue;
      const b = document.createElement("button");
      b.textContent =
        "◆ " + ((key.at - c.start) / (c.speed || 1)).toFixed(2) + " с";
      b.disabled = locked();
      b.onclick = () => seekTo(key.at);
      list.append(b);
    }
  }
  function sync() {
    if (locked() || !$("#animation")) return;
    const at = point();
    $("#zoom").value = at.zoom;
    $("#panX").value = at.x;
    $("#panY").value = at.y;
    $("#key").classList.toggle(
      "primary",
      c.keys?.some((p) => Math.abs(p.at - current()) <= 0.015) ?? false,
    );
  }
  for (const [id, step] of [
    ["frameBack", -1],
    ["frameNext", 1],
  ])
    click(id, () =>
      seekTo(
        clamp(
          current() + (step * (c.speed || 1)) / fps(),
          c.start,
          c.end - 0.005,
        ),
      ),
    );
  function adjust(patch) {
    if (c.keys?.length) setMotion(c, current(), patch);
    else {
      if ("zoom" in patch) c.zoom = patch.zoom;
      if ("x" in patch) c.panX = patch.x;
      if ("y" in patch) c.panY = patch.y;
    }
    paint();
  }
  for (const [id, key] of [
    ["zoom", "zoom"],
    ["panX", "x"],
    ["panY", "y"],
  ]) {
    let editing = false;
    $("#" + id).oninput = (e) => {
      if (!editing) history.checkpoint();
      editing = true;
      adjust({ [key]: +e.target.value });
    };
    $("#" + id).onchange = () => {
      editing = false;
      markers();
      change();
    };
  }
  const refresh = () => {
    markers();
    sync();
    paint();
    change();
  };
  click("key", () => {
    history.checkpoint();
    setMotion(c, current(), {});
    $("#animation").open = true;
    refresh();
  });
  click("deleteKey", () => {
    history.checkpoint();
    c.keys = c.keys?.filter((p) => Math.abs(p.at - current()) > 0.015);
    refresh();
  });
  click("resetMotion", () => {
    history.checkpoint();
    Object.assign(c, { keys: [], zoom: 1, panX: 0, panY: 0 });
    refresh();
  });
  click("pan", () => {
    const on = canvas.classList.toggle("pan");
    $("#pan").classList.toggle("primary", on);
  });
  canvas.classList.remove("pan");
  let drag;
  canvas.onpointerdown = (e) => {
    if (locked() || drag || !canvas.classList.contains("pan")) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    history.checkpoint();
    const rect = canvas.getBoundingClientRect(),
      scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
    drag = {
      id: e.pointerId,
      at: point(),
      x: e.clientX,
      y: e.clientY,
      w: canvas.width * scale,
      h: canvas.height * scale,
    };
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId || locked()) return;
    adjust({
      x: clamp(drag.at.x + (e.clientX - drag.x) / drag.w, -0.8, 0.8),
      y: clamp(drag.at.y + (e.clientY - drag.y) / drag.h, -0.8, 0.8),
    });
  };
  canvas.onlostpointercapture = () => {
    if (drag) {
      drag = null;
      refresh();
    }
  };
  click("draw", () => {
    const background = document.createElement("canvas");
    background.width = canvas.width;
    background.height = canvas.height;
    compose(background.getContext("2d"), v, c, overlay, null, null, inset);
    drawInk({
      title: "Рисунок на клипе",
      background,
      ratio: canvas.width / canvas.height,
      color: "#ffcc45",
      current: c.drawing,
      apply: async (drawing) => {
        history.checkpoint();
        c.drawing = drawing;
        change();
        await render(current());
      },
    });
  });
  function title(index) {
    const old = c.titles?.[index],
      speed = c.speed || 1;
    const at = Math.min((current() - c.start) / speed, duration(c) * 0.85);
    const t = old || {
      from: c.start + at * speed,
      to: c.end,
      text: "",
      x: 0.5,
      y: 0.3,
      color: "#ffffff",
      size: 0.065,
      box: true,
    };
    const seconds = (n) => ((n - c.start) / speed).toFixed(3);
    dialog(`<h3>Текстовый слой</h3><textarea id="titleText" rows="3" placeholder="Текст" maxlength="300">${esc(t.text)}</textarea>
    <div class="row"><label>От, с<input id="titleFrom" type="number" step=".01" min="0" value="${seconds(t.from)}"></label>
    <label>До, с<input id="titleTo" type="number" step=".01" value="${seconds(t.to)}"></label></div>
    <label>Цвет<input id="titleColor" type="color" value="${esc(t.color)}"></label>
    <label>Подложка<input id="titleBox" type="checkbox" ${t.box ? "checked" : ""}></label>
    <label>Размер<input id="titleSize" type="range" step=".005" min=".03" max=".18" value="${t.size}"></label>
    <label>X<input id="titleX" type="range" step=".01" min=".05" max=".95" value="${t.x}"></label>
    <label>Y<input id="titleY" type="range" step=".01" min=".05" max=".95" value="${t.y}"></label>
    ${motionFields(t)}<small id="titleError"></small><button id="applyTitle" class="primary">Применить</button>${old ? '<button id="deleteTitle">Удалить слой</button>' : ""}`);
    motionInit(t);
    function commit(next) {
      history.checkpoint();
      c.titles = next;
      modal.close();
      layers();
      paint();
      change();
    }
    if (old)
      click("deleteTitle", () =>
        commit(c.titles.filter((_, n) => n !== index)),
      );
    click("applyTitle", () => {
      const from = Math.max(c.start, c.start + +$("#titleFrom").value * speed),
        to = Math.min(c.end, c.start + +$("#titleTo").value * speed);
      const text = $("#titleText").value.trim();
      if (!text || from >= to) {
        $("#titleError").textContent = "Введите текст и интервал внутри клипа";
        return;
      }
      const next = [...(c.titles || [])];
      next[index ?? next.length] = {
        ...motionValues(),
        text,
        from,
        to,
        color: $("#titleColor").value,
        box: $("#titleBox").checked,
        size: +$("#titleSize").value,
        x: +$("#titleX").value,
        y: +$("#titleY").value,
      };
      commit(next);
    });
  }
  click("newTitle", () => title());
  function layers() {
    $("#layers").replaceChildren();
    for (const [n, t] of (c.titles || []).entries()) {
      if (t.to <= c.start || t.from >= c.end) continue;
      const b = document.createElement("button");
      b.textContent = "T　" + t.text.slice(0, 22);
      b.onclick = () => title(n);
      $("#layers").append(b);
    }
  }
  markers();
  sync();
  layers();
  icons();
  return sync;
}
