import { $, button, click, dialog, modal, icons } from "./common";

// Store strokes in the coordinate system of the artwork, independently of
// device pixels and orientation. Only the transparent layer is exported.
// Preserves exact API contract used by both Word signatures and Cut Studio annotations.
export function drawInk({
  current,
  background,
  ratio = 16 / 9,
  color = "#274599",
  title = "Рисунок",
  apply,
}) {
  const palette = [
    ["Белый", "#ffffff"],
    ["Жёлтый", "#ffcc45"],
    ["Розовый", "#ff748e"],
    ["Сиреневый", "#ae91ff"],
    ["Синий", "#67acff"],
    ["Мятный", "#64f2ce"],
    ["Чёрный", "#101321"],
  ];
  dialog(`<div class="inkPanel">
    <nav class="inkTools">
      ${button("pen", "pen-tool", "Перо")}
      ${button("marker", "highlighter", "Маркер")}
      ${button("rubber", "eraser", "Ластик")}
      ${button("line", "minus", "Линия")}
      ${button("arrow", "arrow-right", "Стрелка")}
      ${button("rect", "square", "Рамка")}
      ${button("ellipse", "circle", "Овал")}
      <input type="color" id="penColor" aria-label="Цвет пера">
      <input type="range" min="1" max="48" value="6" id="penWidth" aria-label="Толщина пера">
      <output id="penWidthOut">6 px</output>
      ${button("inkUndo", "undo-2", "Отменить штрих")}
      ${button("inkRedo", "redo-2", "Вернуть штрих")}
      <button id="inkClear">Очистить</button>
    </nav>
    <div class="inkPalette">
      ${palette
        .map(
          ([label, hex]) =>
            `<button type="button" data-ink-color="${hex}" aria-label="${label}" style="background:${hex}"></button>`,
        )
        .join("")}
    </div>
    <div class="inkStage"><div class="art"><canvas id="pad" aria-label="Поле для рисования"></canvas></div></div>
    <div class="row">
      <label><input type="checkbox" id="onlyPen"> Только стилус</label>
      <label><input type="checkbox" id="inkPressure"> Нажим</label>
      <button id="applyInk" class="primary">Готово</button>
    </div>
  </div>`);
  $("dialog b").textContent = title;
  const pad = $("#pad"),
    ctx = pad.getContext("2d"),
    art = $(".art");
  pad.width = Math.round(Math.min(1440, 1440 * ratio));
  pad.height = Math.round(pad.width / ratio);
  art.style.setProperty("--ratio", ratio);
  if (background) {
    background.classList.add("underInk");
    art.prepend(background);
  }

  const shapeTools = new Set(["line", "arrow", "rect", "ellipse"]);
  const allTools = ["pen", "marker", "rubber", "line", "arrow", "rect", "ellipse"];
  const buffer = document.createElement("canvas");
  buffer.width = pad.width;
  buffer.height = pad.height;

  const scaleX = pad.width / (current?.width || pad.width);
  const scaleY = pad.height / (current?.height || pad.height);
  const strokes = (current?.strokes || []).map((st) => ({
    ...st,
    points: st.points.map(([x, y, p, t]) => [x * scaleX, y * scaleY, p, t]),
  }));
  const redo = [];

  const only = $("#onlyPen");
  only.checked = localStorage.penOnly === "yes";
  only.onchange = () => (localStorage.penOnly = only.checked ? "yes" : "no");

  const pressureEl = $("#inkPressure");
  pressureEl.checked = localStorage.lcPressure !== "off";
  pressureEl.onchange = () =>
    (localStorage.lcPressure = pressureEl.checked ? "on" : "off");

  const colorInput = $("#penColor");
  const chooseColor = (hex) => {
    colorInput.value = hex;
    document.querySelectorAll("[data-ink-color]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.inkColor === hex));
    });
  };
  chooseColor(current?.strokes?.at(-1)?.color || color);
  colorInput.oninput = () => chooseColor(colorInput.value);
  document.querySelectorAll("[data-ink-color]").forEach((btn) => {
    btn.onclick = () => {
      chooseColor(btn.dataset.inkColor);
      if (tool === "rubber") select("pen");
    };
  });

  const widthInput = $("#penWidth");
  const widthOut = $("#penWidthOut");
  widthInput.oninput = () => {
    widthOut.textContent = widthInput.value + " px";
    try {
      localStorage["lcInkSize." + tool] = widthInput.value;
    } catch {}
  };

  let active = null,
    stroke,
    tool = "pen";

  function select(name) {
    tool = name;
    for (const id of allTools) {
      const el = $("#" + id);
      if (el) el.classList.toggle("primary", id === name);
    }
    try {
      const saved = localStorage["lcInkSize." + name];
      if (saved) widthInput.value = saved;
    } catch {}
    widthInput.oninput();
  }
  for (const id of allTools) {
    const el = $("#" + id);
    if (el) click(id, () => select(id));
  }
  select("pen");

  function applyStyle(s) {
    ctx.globalCompositeOperation =
      s.tool === "rubber" ? "destination-out" : "source-over";
    ctx.globalAlpha = s.tool === "marker" ? 0.28 : 1;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
  }

  function drawShape(s) {
    if (!s.points.length) return;
    const [x, y] = s.points[0];
    const [x1, y1] = s.points.at(-1);
    const dx = x1 - x;
    const dy = y1 - y;
    applyStyle(s);
    ctx.beginPath();
    if (s.tool === "rect") {
      ctx.rect(x, y, dx, dy);
    } else if (s.tool === "ellipse") {
      ctx.ellipse(
        x + dx / 2,
        y + dy / 2,
        Math.abs(dx) / 2,
        Math.abs(dy) / 2,
        0,
        0,
        Math.PI * 2,
      );
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x1, y1);
      if (s.tool === "arrow") {
        const ang = Math.atan2(dy, dx);
        const len = Math.min(Math.hypot(dx, dy) * 0.45, s.width * 3 + 26);
        for (const sign of [-1, 1]) {
          ctx.moveTo(x1, y1);
          ctx.lineTo(
            x1 - len * Math.cos(ang + sign * 0.56),
            y1 - len * Math.sin(ang + sign * 0.56),
          );
        }
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function segment(s, a, b) {
    applyStyle(s);
    ctx.lineWidth =
      s.width *
      (s.tool === "pen"
        ? 0.3 + (a[2] ?? 0.45) + (b[2] ?? 0.45)
        : s.tool === "marker"
          ? 4 + (b[3] || 0) * 2
          : 7);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0] + 0.01, b[1]);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  let base;
  const flattened = current?.flat ? current.src : current?.base;
  if (flattened) {
    base = new Image();
    base.onload = () => {
      if (pad.isConnected) render();
    };
    base.src = flattened;
  }

  function render() {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, pad.width, pad.height);
    if (base?.naturalWidth) ctx.drawImage(base, 0, 0, pad.width, pad.height);
    for (const s of strokes) {
      if (shapeTools.has(s.tool)) drawShape(s);
      else {
        for (let i = 0; i < s.points.length; i++) {
          segment(s, s.points[i - 1] || s.points[i], s.points[i]);
        }
      }
    }
    $("#inkUndo").disabled = !strokes.length;
    $("#inkRedo").disabled = !redo.length;
  }

  function add(e) {
    const rect = pad.getBoundingClientRect();
    const events = e.getCoalescedEvents?.() || [];
    for (const p of events.length ? events : [e]) {
      const point = [
        Math.round(((p.clientX - rect.left) * pad.width) / rect.width),
        Math.round(((p.clientY - rect.top) * pad.height) / rect.height),
        pressureEl.checked && p.pointerType === "pen" ? p.pressure || 0.45 : 0.45,
        Math.min(1, Math.hypot(p.tiltX || 0, p.tiltY || 0) / 90),
      ];
      const prev = stroke.points.at(-1);
      if (prev && point[0] === prev[0] && point[1] === prev[1]) continue;
      if (shapeTools.has(stroke.tool)) {
        stroke.points[prev ? 1 : 0] = point;
        ctx.globalCompositeOperation = "copy";
        ctx.globalAlpha = 1;
        ctx.drawImage(buffer, 0, 0);
        drawShape(stroke);
      } else {
        segment(stroke, prev || point, point);
        stroke.points.push(point);
      }
    }
  }

  let lastPen = -Infinity,
    activeType = "";
  pad.onpointerdown = (e) => {
    if (e.pointerType === "pen") {
      lastPen = performance.now();
      if (active !== null && activeType === "touch") {
        active = null;
        render();
      }
    }
    if (
      e.pointerType === "touch" &&
      (Math.min(e.width || 1, e.height || 1) > 36 ||
        performance.now() - lastPen < 600)
    )
      return;
    if (active !== null || (only.checked && e.pointerType !== "pen")) return;
    e.preventDefault();
    activeType = e.pointerType;
    active = e.pointerId;
    pad.setPointerCapture(active);
    stroke = {
      points: [],
      tool: e.buttons & 32 || e.button === 5 ? "rubber" : tool,
      color: colorInput.value,
      width: +widthInput.value,
    };
    if (shapeTools.has(stroke.tool)) {
      const bc = buffer.getContext("2d");
      bc.globalCompositeOperation = "copy";
      bc.drawImage(pad, 0, 0);
    }
    add(e);
  };
  pad.onpointermove = (e) => {
    if (e.pointerType === "pen") lastPen = performance.now();
    if (e.pointerId === active) add(e);
  };
  pad.onpointerup = (e) => {
    if (e.pointerId !== active) return;
    if (activeType === "pen") lastPen = performance.now();
    add(e);
    strokes.push(stroke);
    active = null;
    redo.length = 0;
    $("#inkUndo").disabled = false;
    $("#inkRedo").disabled = true;
  };
  pad.onlostpointercapture = pad.onpointercancel = (e) => {
    if (e.pointerId === active) {
      active = null;
      render();
    }
  };
  click("inkUndo", () => {
    if (!active && strokes.length) redo.push(strokes.pop());
    render();
  });
  click("inkRedo", () => {
    if (!active && redo.length) strokes.push(redo.pop());
    render();
  });
  click("inkClear", () => {
    if (active) return;
    while (strokes.length) redo.push(strokes.pop());
    base = null;
    render();
  });
  click("applyInk", () => {
    if (active) return;
    modal.close();
    return apply(
      strokes.length || base
        ? {
            strokes,
            base: base?.src,
            src: pad.toDataURL("image/png"),
            width: pad.width,
            height: pad.height,
          }
        : null,
    );
  });
  render();
  icons();
}
