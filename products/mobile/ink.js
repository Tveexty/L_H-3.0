import { $, button, click, dialog, modal, icons } from "./common";

// Store strokes in the coordinate system of the artwork, independently of
// device pixels and orientation. Only the transparent layer is exported.
export function drawInk({
  current,
  background,
  ratio = 16 / 9,
  color = "#274599",
  title = "Рисунок",
  apply,
}) {
  dialog(`<div class="inkPanel">
    <nav>
      ${button("pen", "pen-tool", "Перо")}
      ${button("marker", "highlighter", "Маркер")}
      ${button("rubber", "eraser", "Ластик")}
      <input type="color" id="penColor" aria-label="Цвет пера">
      <input type="range" min="1" max="32" value="5" id="penWidth" aria-label="Толщина пера">
      ${button("inkUndo", "undo-2", "Отменить штрих")}
      ${button("inkRedo", "redo-2", "Вернуть штрих")}
      <button id="inkClear">Очистить</button>
    </nav>
    <div class="inkStage"><div class="art"><canvas id="pad" aria-label="Поле для рисования"></canvas></div></div>
    <div class="row"><label><input type="checkbox" id="onlyPen"> Только стилус</label>
    <button id="applyInk" class="primary">Готово</button></div>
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
  const strokes = [...(current?.strokes || [])],
    redo = [];
  const only = $("#onlyPen");
  only.checked = localStorage.penOnly === "yes";
  only.onchange = () => (localStorage.penOnly = only.checked ? "yes" : "no");
  $("#penColor").value = current?.strokes?.at(-1)?.color || color;
  let active = null,
    stroke,
    tool;
  function select(name) {
    tool = name;
    for (const id of ["pen", "marker", "rubber"])
      $("#" + id).classList.toggle("primary", id === name);
  }
  select("pen");
  for (const id of ["pen", "marker", "rubber"]) click(id, () => select(id));
  function segment(s, a, b) {
    ctx.globalCompositeOperation =
      s.tool === "rubber" ? "destination-out" : "source-over";
    ctx.lineCap = "round";
    ctx.strokeStyle = s.color;
    ctx.lineWidth =
      s.width *
      (s.tool === "pen"
        ? 0.3 + a[2] + b[2]
        : s.tool === "marker"
          ? 4 + (b[3] || 0) * 2
          : 7);
    if (s.tool === "marker") ctx.globalAlpha = 0.28;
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
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, pad.width, pad.height);
    if (base?.naturalWidth) ctx.drawImage(base, 0, 0, pad.width, pad.height);
    for (const s of strokes)
      for (let i = 0; i < s.points.length; i++)
        segment(s, s.points[i - 1] || s.points[i], s.points[i]);
    $("#inkUndo").disabled = !strokes.length;
    $("#inkRedo").disabled = !redo.length;
  }
  function add(e) {
    const rect = pad.getBoundingClientRect();
    const points = e.getCoalescedEvents?.() || [];
    for (const p of points.length ? points : [e]) {
      const point = [
        Math.round(((p.clientX - rect.left) * pad.width) / rect.width),
        Math.round(((p.clientY - rect.top) * pad.height) / rect.height),
        p.pressure || 0.45,
        Math.min(1, Math.hypot(p.tiltX || 0, p.tiltY || 0) / 90),
      ];
      segment(stroke, stroke.points.at(-1) || point, point);
      stroke.points.push(point);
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
      (Math.min(e.width, e.height) > 36 || performance.now() - lastPen < 600)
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
      color: $("#penColor").value,
      width: +$("#penWidth").value,
    };
    add(e);
  };
  pad.onpointermove = (e) => {
    if (e.pointerId === active) add(e);
  };
  pad.onpointerup = (e) => {
    if (e.pointerId !== active) return;
    if (activeType === "pen") lastPen = performance.now();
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
    if (strokes.length) redo.push(strokes.pop());
    render();
  });
  click("inkRedo", () => {
    if (redo.length) strokes.push(redo.pop());
    render();
  });
  click("inkClear", () => {
    while (strokes.length) redo.push(strokes.pop());
    base = null;
    render();
  });
  click("applyInk", () => {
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
