import { rampSections } from "./sequence";
import { example, parseBlock } from "./markup.js";
import { $, modal, dialog, click, esc, toast } from "./common";
import { effects, transcriptCut, TEXT_PRESETS, TEXT_FONTS } from "./motion";
const options = (o) =>
  Object.entries(o)
    .map(([key, name]) => '<option value="' + key + '">' + name + "</option>")
    .join("");
const fontOptions = () =>
  TEXT_FONTS.map(
    (f) => `<option value="${esc(f.id)}">${esc(f.label)}</option>`,
  ).join("");

export function motionFields(t) {
  const presetChips = TEXT_PRESETS.map(
    (p) =>
      `<button type="button" class="txt-preset-chip" data-txt-preset="${esc(p.id)}" aria-pressed="${t.preset === p.id}">${esc(p.name)}</button>`,
  ).join("");
  return (
    '<div class="txt-presets-wrap"><small>Готовые стили текста</small><div class="txt-presets">' +
    presetChips +
    '</div></div><input type="hidden" id="motionPreset" value="' +
    esc(t.preset || "") +
    '"><label>Шаблон анимации<select id="motionFx">' +
    options(effects) +
    '</select></label><label>Интерполяция<select id="motionEase">' +
    options({ linear: "Линейная", smooth: "Плавная", out: "Замедление" }) +
    '</select></label><label>Шрифт<select id="motionFont">' +
    fontOptions() +
    '</select></label><div class="row"><label>Акцент<input type="color" id="motionAccent" value="' +
    esc(t.accent || "#44dfb1") +
    '"></label><label>Фон<input type="color" id="motionBg" value="' +
    esc(t.bg || "#151a29") +
    '"></label><label>Обводка<input type="color" id="strokeColor" value="' +
    esc(t.strokeColor || "#000000") +
    '"></label></div><div class="row"><label>Прозрачность фона<input type="range" id="bgAlpha" min="0" max="1" step=".05" value="' +
    (t.bgAlpha ?? 0.78) +
    '"></label><label>Скругление<input type="range" id="bgRadius" min="0" max="0.6" step=".02" value="' +
    (t.bgRadius ?? 0.18) +
    '"></label></div><div class="row"><label>Толщина обводки<input type="range" id="strokeWidth" min="0" max="0.25" step=".01" value="' +
    (t.strokeWidth ?? 0.09) +
    '"></label><label>Межбукв. интервал<input type="range" id="letterSpacing" min="0" max="0.3" step=".01" value="' +
    (t.letterSpacing ?? 0) +
    '"></label></div><div class="row"><label><input id="strokeTitle" type="checkbox" ' +
    (t.outline ? "checked" : "") +
    '> Обводка</label><label><input id="shadowTitle" type="checkbox" ' +
    (t.shadow ? "checked" : "") +
    '> Тень / Свечение</label><label><input id="uppercaseTitle" type="checkbox" ' +
    (t.uppercase ? "checked" : "") +
    '> ПРОПИСНЫЕ</label></div><label id="blockLabel">Блок 640 × 160 · div, span, svg, path. Анимация data-motion="slide", "fade" или "grow".<textarea id="markup14" rows="7" maxlength="8192">' +
    esc(t.markup || example) +
    '</textarea></label><label id="barsLabel">Столбцы через запятую<input id="motionValues" value="' +
    esc((t.values || [2, 5, 4, 8]).join(",")) +
    '"></label><label id="pathLabel">SVG path · 100 × 100<textarea id="motionPath" maxlength="4096">' +
    esc(t.path || "M50 0 L100 100 L50 75 L0 100 Z") +
    "</textarea></label>"
  );
}

export function motionInit(t) {
  const fx = $("#motionFx");
  fx.value = t.fx || "none";
  const fontSel = $("#motionFont");
  if (t.font && ![...fontSel.options].some((o) => o.value === t.font)) {
    fontSel.add(new Option(t.font, t.font));
  }
  fontSel.value = t.font || TEXT_FONTS[0].id;
  $("#motionEase").value = t.ease || "out";
  fx.onchange = () => {
    $("#blockLabel").hidden = fx.value !== "markup";
    $("#barsLabel").hidden = fx.value !== "chart";
    $("#pathLabel").hidden = fx.value !== "logo";
  };
  fx.onchange();

  document.querySelectorAll(".txt-preset-chip").forEach((chip) => {
    chip.onclick = () => {
      const preset = TEXT_PRESETS.find((p) => p.id === chip.dataset.txtPreset);
      if (!preset) return;
      const st = preset.style;
      $("#motionPreset").value = preset.id;
      document
        .querySelectorAll(".txt-preset-chip")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === chip)));
      if (st.fx) fx.value = st.fx;
      if (st.ease) $("#motionEase").value = st.ease;
      if (st.font) {
        if (![...fontSel.options].some((o) => o.value === st.font)) {
          fontSel.add(new Option(st.font, st.font));
        }
        fontSel.value = st.font;
      }
      if (st.accent) $("#motionAccent").value = st.accent;
      if (st.bg) $("#motionBg").value = st.bg;
      if (st.strokeColor) $("#strokeColor").value = st.strokeColor;
      if (st.color && $("#titleColor")) $("#titleColor").value = st.color;
      if (st.box != null && $("#titleBox")) $("#titleBox").checked = !!st.box;
      if (st.bgAlpha != null) $("#bgAlpha").value = st.bgAlpha;
      if (st.bgRadius != null) $("#bgRadius").value = st.bgRadius;
      if (st.strokeWidth != null) $("#strokeWidth").value = st.strokeWidth;
      if (st.letterSpacing != null) $("#letterSpacing").value = st.letterSpacing;
      $("#strokeTitle").checked = !!st.outline;
      $("#shadowTitle").checked = !!st.shadow;
      $("#uppercaseTitle").checked = !!st.uppercase;
      fx.onchange();
    };
  });
}

export function motionValues() {
  const fx = $("#motionFx").value,
    values = $("#motionValues").value.split(",").map(Number);
  if (
    fx === "chart" &&
    (values.length > 64 || values.some((v) => !Number.isFinite(v) || v < 0))
  )
    throw Error("До 64 неотрицательных значений");
  const path = $("#motionPath").value;
  if (fx === "logo" && !/^[Mm][\s\d.,AaCcEeHhLlMmQqSsTtVvZz+-]+$/.test(path))
    throw Error("Задайте SVG path, начиная с M");
  const markup = fx === "markup" ? $("#markup14").value : undefined;
  if (fx === "markup") parseBlock(markup);
  const presetId = $("#motionPreset")?.value || "";
  const preset = TEXT_PRESETS.find((p) => p.id === presetId);
  return {
    preset: presetId || undefined,
    fx,
    markup,
    values: fx === "chart" ? values : undefined,
    path: fx === "logo" ? path : undefined,
    accent: $("#motionAccent").value,
    bg: $("#motionBg").value,
    bgAlpha: Number($("#bgAlpha")?.value ?? 0.78),
    bgRadius: Number($("#bgRadius")?.value ?? 0.18),
    strokeColor: $("#strokeColor")?.value || "#000000",
    strokeWidth: Number($("#strokeWidth")?.value ?? 0.09),
    letterSpacing: Number($("#letterSpacing")?.value ?? 0),
    uppercase: Boolean($("#uppercaseTitle")?.checked),
    gradient: preset?.style?.gradient,
    shadowColor: preset?.style?.shadowColor,
    shadowBlur: preset?.style?.shadowBlur,
    font: $("#motionFont").value,
    ease: $("#motionEase").value,
    outline: $("#strokeTitle").checked,
    shadow: $("#shadowTitle").checked,
  };
}
export function scriptTools({ c, d, index, history, change, render, at }) {
  const panel = document.createElement("details");
  panel.innerHTML =
    '<summary>Монтаж по тексту и движение</summary><button id="scriptCut">Монтаж по фразам</button><button id="captionStyleAll">Оформить все субтитры</button><button id="easeEditor">Кривая Безье</button><button id="slip">Сдвиг источника</button><button id="ramp">Скорость по участкам</button><button id="reverse">Реверс MP4</button><button id="freeze14">Стоп-кадр MP4</button><button id="beats">Метки по ритму</button><div id="beatInfo"></div>';
  $("#grading").after(panel);
  const commit = (fn) => {
    history.checkpoint();
    fn();
    modal.close();
    change();
    return render();
  };
  click("scriptCut", () => {
    const rows = (c.titles || [])
      .filter((t) => t.to > c.start && t.from < c.end)
      .map((t) => ({ ...t }));
    if (!rows.length) return toast("Добавьте SRT, VTT или текстовые слои");
    dialog(
      '<h3>Монтаж по фразам</h3><p>Останутся только интервалы перечисленных фраз. Паузы будут вырезаны.</p><section id="transcript"></section><button id="cutRows" class="primary">Собрать клипы</button>',
    );
    function refresh() {
      $("#transcript").replaceChildren();
      rows.forEach((row, i) => {
        const item = document.createElement("div"),
          field = document.createElement("textarea");
        field.value = row.text;
        field.oninput = () => (row.text = field.value);
        item.append(row.from.toFixed(2) + " – " + row.to.toFixed(2), field);
        for (const [name, delta] of [
          ["↑", -1],
          ["↓", 1],
          ["×", 0],
        ]) {
          const move = document.createElement("button");
          move.textContent = name;
          move.disabled = i + delta < 0 || i + delta >= rows.length;
          move.onclick = () => {
            rows.splice(i, 1);
            if (delta) rows.splice(i + delta, 0, row);
            refresh();
          };
          item.append(move);
        }
        $("#transcript").append(item);
      });
    }
    refresh();
    click("cutRows", () => {
      const clips = transcriptCut(c, rows);
      return commit(() => d.clips.splice(index, 1, ...clips));
    });
  });
  click("captionStyleAll", () => {
    if (!c.titles?.length) return toast("Добавьте субтитры");
    dialog(
      "<h3>Все фразы клипа</h3>" +
        motionFields(c.titles[0]) +
        '<button id="styleAll">Применить ко всем</button>',
    );
    motionInit(c.titles[0]);
    click("styleAll", () => {
      const patch = motionValues();
      return commit(() => c.titles.forEach((t) => Object.assign(t, patch)));
    });
  });
  click("easeEditor", () => {
    dialog(
      '<h3>Движение · кубическая кривая</h3><p>Перетащите точки по вертикали. Кривая действует между ключевыми кадрами.</p><canvas id="bezier" width="300" height="200" style="width:100%;touch-action:none"></canvas><button id="useBezier">Применить</button><button id="resetBezier">Линейная</button>',
    );
    const canvas = $("#bezier"),
      g = canvas.getContext("2d"),
      points = [...(c.bezier || [0.1, 0.9])];
    function draw() {
      g.fillStyle = "#141827";
      g.fillRect(0, 0, 300, 200);
      g.beginPath();
      g.moveTo(0, 200);
      g.bezierCurveTo(
        100,
        200 - points[0] * 200,
        200,
        200 - points[1] * 200,
        300,
        0,
      );
      g.strokeStyle = "#9fd4ff";
      g.lineWidth = 3;
      g.stroke();
      points.forEach((p, k) => {
        g.fillStyle = "#88e7c5";
        g.beginPath();
        g.arc(100 + k * 100, 200 - p * 200, 8, 0, Math.PI * 2);
        g.fill();
      });
    }
    draw();
    let handle;
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      handle = +(e.offsetX > canvas.clientWidth / 2);
      canvas.onpointermove(e);
    };
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) {
        points[handle] = Math.max(
          0,
          Math.min(1, 1 - e.offsetY / canvas.clientHeight),
        );
        draw();
      }
    };
    click("useBezier", () => commit(() => (c.bezier = points)));
    click("resetBezier", () =>
      commit(() => {
        delete c.bezier;
        c.smooth = false;
      }),
    );
  });
  click("slip", () => {
    dialog(
      '<h3>Сдвиг без изменения длины</h3><label>Секунды<input id="slipBy" type="number" step=".01" value="0"></label><button id="doSlip">Сдвинуть</button>',
    );
    click("doSlip", () => {
      const delta = +$("#slipBy").value;
      if (c.start + delta < 0 || c.end + delta > c.duration)
        throw Error("За границами видео");
      return commit(() => {
        c.start += delta;
        c.end += delta;
        for (const t of c.titles || []) {
          t.from += delta;
          t.to += delta;
        }
        for (const k of c.keys || []) k.at += delta;
        for (const layer of c.layers || []) layer.origin += delta;
        if (c.inset) c.inset.origin += delta;
        if (c.freezeAt != null) c.freezeAt += delta;
      });
    });
  });
  click("ramp", () => {
    dialog(
      '<h3>Скорость по участкам</h3><label>Скорости от 0.5 до 3 через запятую<input id="speeds" value="1,0.75,0.5,0.75,1"></label><label><input type="checkbox" id="easeRate" checked> Сгладить переходы</label><canvas id="rampPlot" width="320" height="110" style="width:100%"></canvas><p id="rateInfo"></p><small>Кривая разбивается на участки. В MP4 высоту звука сохраняет atempo.</small><button id="doRamp">Разделить на участки</button>',
    );
    const canvas = $("#rampPlot"),
      g = canvas.getContext("2d");
    let clips;
    function draw() {
      g.fillStyle = "#141827";
      g.fillRect(0, 0, 320, 110);
      try {
        clips = rampSections(
          c,
          $("#speeds").value.split(",").map(Number),
          $("#easeRate").checked,
        );
        const seconds = clips.reduce(
          (a, v) => a + (v.end - v.start) / v.speed,
          0,
        );
        $("#rateInfo").textContent =
          clips.length + " уч. · " + seconds.toFixed(2) + " с";
        g.beginPath();
        g.moveTo(0, 82);
        g.lineTo(320, 82);
        g.strokeStyle = "#727b95";
        g.lineWidth = 1;
        g.stroke();
        g.beginPath();
        clips.forEach(({ speed }, i) => {
          g.lineTo((320 * i) / clips.length, 118 - 36 * speed);
          g.lineTo((320 * (i + 1)) / clips.length, 118 - 36 * speed);
        });
        g.strokeStyle = "#99e6ca";
        g.lineWidth = 3;
        g.stroke();
      } catch (e) {
        $("#rateInfo").textContent = e.message;
        clips = null;
      }
      $("#doRamp").disabled = !clips;
    }
    $("#speeds").oninput = $("#easeRate").onchange = draw;
    draw();
    click("doRamp", () => commit(() => d.clips.splice(index, 1, ...clips)));
  });
  const mark = () => {
    $("#reverse").textContent = (c.reverse ? "✓ " : "") + "Реверс MP4";
    $("#freeze14").textContent =
      (c.freezeAt != null ? "✓ " : "") + "Стоп-кадр MP4";
    $("#beatInfo").textContent = (c.beats || [])
      .map((n) => n.toFixed(2))
      .join(" · ");
  };
  mark();
  click("reverse", () => {
    if (!c.reverse && c.end - c.start > 10)
      throw Error("Для реверса ограничьте фрагмент 10 секундами");
    history.checkpoint();
    c.reverse = !c.reverse;
    change();
    mark();
  });
  click("freeze14", () => {
    history.checkpoint();
    if (c.freezeAt != null) delete c.freezeAt;
    else c.freezeAt = at();
    change();
    mark();
  });
  click("beats", async () => {
    if (c.blob.size > 64 * 1024 * 1024)
      throw Error("Для анализа выберите клип до 64 МиБ");
    const context = new AudioContext();
    try {
      const audio = await context.decodeAudioData(await c.blob.arrayBuffer()),
        data = audio.getChannelData(0),
        step = Math.ceil(audio.sampleRate * 0.04);
      const beats = [];
      let avg = 0;
      for (let i = 0; i < data.length; i += step) {
        let energy = 0;
        for (let j = i; j < Math.min(data.length, i + step); j += 4)
          energy += data[j] ** 2;
        const t = i / audio.sampleRate;
        if (
          t >= c.start &&
          t < c.end &&
          energy > avg * 2.1 &&
          energy > 1 &&
          t - (beats.at(-1) ?? -1) > 0.24
        )
          beats.push(t);
        avg = 0.86 * avg + 0.14 * energy;
      }
      history.checkpoint();
      c.beats = beats;
      change();
      mark();
      toast("Метки · " + beats.length);
    } finally {
      await context.close();
    }
  });
}
