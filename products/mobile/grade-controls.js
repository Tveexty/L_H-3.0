import { exactValue } from "./numeric-range";
import {
  controls,
  presets,
  bands,
  parseCube,
  gradeKeys,
  toneKeys,
  toneCurve,
  toneStats,
  toneAuto,
} from "./color.js";
import { choose, toast } from "./common";

const TONE_PRESETS = [
  ["Мягкий", -28, 0, -12, 55],
  ["Кино", 30, -5, 26, 68],
  ["Чёткий", 50, 0, 32, 36],
  ["Тени", 12, -17, 40, 74],
  ["Света", 17, 15, 32, 78],
];

function mountTonePanel(
  host,
  settings,
  global,
  { before, commit, paint, highlight, getFrameSource },
) {
  const id = (global ? "master-" : "") + "grade-contrast";
  const range = host.querySelector("#" + id);
  const exact = host.querySelector("#" + id + "-number");
  if (!range || !exact) return;
  const row = range.closest("label");
  if (!row) return;

  const panel = document.createElement("section");
  panel.className = "lc-tone";
  const keys = ["contrast", ...toneKeys];
  panel.innerHTML = `<div class="lc-toneHead">
    <strong>Контраст</strong>
    <button type="button" data-tone="reset">Сбросить</button>
    <button type="button" data-tone="auto">Авто</button>
  </div>
  <div class="lc-toneInput">
    <button type="button" data-delta="-1" aria-label="Контраст минус один">−</button>
    <button type="button" data-delta="1" aria-label="Контраст плюс один">+</button>
  </div>
  <div class="lc-looks">
    ${TONE_PRESETS.map(([name], i) => `<button type="button" data-look="${i}">${name}</button>`).join("")}
  </div>
  <button type="button" class="lc-moreTone" aria-expanded="false">Точная настройка ▾</button>
  <div class="lc-toneDetail" hidden>
    <canvas width="416" height="114" aria-label="Исходная яркость и кривая контраста"></canvas>
    <small>Гистограмма и кривая контраста (тени слева → света справа)</small>
    ${[
      ["Точка перегиба", 20, 80],
      ["Контраст полутонов", -100, 100],
      ["Защита теней и светов", 0, 100],
    ]
      .map(
        ([name, lo, hi], i) =>
          `<div class="lc-toneFine"><span>${name}</span><input type="number" min="${lo}" max="${hi}" data-fine="${i + 1}" aria-label="${name} · значение"><input type="range" min="${lo}" max="${hi}" data-fine="${i + 1}" aria-label="${name}"></div>`,
      )
      .join("")}
  </div>
  <p class="lc-feedback" role="status"></p>`;

  row.replaceWith(panel);
  const q = (s) => panel.querySelector(s);
  const inputRow = q(".lc-toneInput");
  range.setAttribute("aria-label", "Контраст");
  inputRow.insertBefore(range, inputRow.lastElementChild);
  inputRow.append(exact);

  const resetBtn = q("[data-tone=reset]");
  const autoBtn = q("[data-tone=auto]");
  const moreBtn = q(".lc-moreTone");
  const detail = q(".lc-toneDetail");
  const feedback = q(".lc-feedback");
  let stats = null;

  const rounded = (v) => (Number.isFinite(v) ? Math.round(v) : 0);

  function drawGraph() {
    const cv = q("canvas");
    const g = cv?.getContext("2d");
    if (!g) return;
    const curveFn = toneCurve(settings);
    g.clearRect(0, 0, 416, 114);
    if (stats) {
      const max = Math.sqrt(Math.max(...stats.hist, 1));
      g.fillStyle = "rgba(117, 130, 175, 0.55)";
      stats.hist.forEach((n, i) =>
        g.fillRect(i * 3.25, 114, 3.3, (-Math.sqrt(n) * 109) / max),
      );
    }
    g.lineWidth = 1;
    g.strokeStyle = "#868499";
    g.setLineDash([6, 6]);
    g.beginPath();
    g.moveTo(0, 111);
    g.lineTo(416, 3);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.strokeStyle = "#79e8d4";
    g.lineWidth = 3;
    for (let n = 0; n <= 128; n++) {
      g.lineTo(n * 3.25, 111 - curveFn(n / 128) * 108);
    }
    g.stroke();
    const pivotX = Math.max(
      0.2,
      Math.min(0.8, 0.5 + (Number(settings.contrastPivot) || 0) / 100),
    );
    g.fillStyle = "#d8c9ff";
    g.beginPath();
    g.arc(pivotX * 416, 111 - pivotX * 108, 5, 0, Math.PI * 2);
    g.fill();
  }

  function sync() {
    const values = keys.map((k) => rounded(settings[k]));
    range.value = values[0];
    if (document.activeElement !== exact) exact.value = values[0];
    for (const node of panel.querySelectorAll("[data-fine]")) {
      const i = Number(node.dataset.fine);
      const displayVal = values[i] + (i === 1 ? 50 : 0);
      if (node.type === "range" || document.activeElement !== node) {
        node.value = displayVal;
      }
    }
    for (const btn of panel.querySelectorAll("[data-look]")) {
      const preset = TONE_PRESETS[Number(btn.dataset.look)];
      btn.setAttribute(
        "aria-pressed",
        String(values.every((v, i) => v === preset[i + 1])),
      );
    }
    if (!detail.hidden) drawGraph();
  }

  function applyValues(values, hint = "") {
    before();
    values.forEach((v, i) => {
      settings[keys[i]] = v;
    });
    commit();
    paint();
    highlight();
    sync();
    feedback.textContent = hint;
  }

  for (const step of panel.querySelectorAll("[data-delta]")) {
    step.onclick = () => {
      applyValues([
        Math.min(100, Math.max(-100, +range.value + Number(step.dataset.delta))),
      ]);
    };
  }
  for (const look of panel.querySelectorAll("[data-look]")) {
    look.onclick = () =>
      applyValues(TONE_PRESETS[Number(look.dataset.look)].slice(1));
  }
  moreBtn.onclick = () => {
    detail.hidden = !detail.hidden;
    moreBtn.setAttribute("aria-expanded", String(!detail.hidden));
    moreBtn.textContent = detail.hidden
      ? "Точная настройка ▾"
      : "Точная настройка ▴";
    if (!detail.hidden) {
      stats = toneStats(getFrameSource?.());
      sync();
    }
  };
  resetBtn.onclick = () => applyValues([0, 0, 0, 0]);
  autoBtn.onclick = () => {
    stats = toneStats(getFrameSource?.());
    if (!stats) {
      feedback.textContent = "Подождите, пока появится кадр.";
      return;
    }
    const vals = toneAuto(stats);
    if (!vals) {
      feedback.textContent = "В кадре мало деталей. Выберите другой момент.";
      return;
    }
    applyValues(vals, `По текущему кадру · контраст ${vals[0]}, полутона ${vals[2]}`);
  };

  for (const node of panel.querySelectorAll("[data-fine]")) {
    let edited = false;
    node.oninput = () => {
      if (!Number.isFinite(node.valueAsNumber)) return;
      if (!edited) before();
      edited = true;
      const i = Number(node.dataset.fine);
      settings[keys[i]] =
        Math.round(Math.min(+node.max, Math.max(+node.min, +node.value))) -
        (i === 1 ? 50 : 0);
      paint();
      highlight();
      sync();
      feedback.textContent = "";
    };
    node.onblur = node.onchange = () => {
      if (edited) commit();
      edited = false;
      const i = Number(node.dataset.fine);
      node.value = rounded(settings[keys[i]]) + (i === 1 ? 50 : 0);
    };
  }

  range.addEventListener("input", () => {
    sync();
    feedback.textContent = "";
  });
  exact.addEventListener("input", () => {
    sync();
    feedback.textContent = "";
  });
  sync();
}

export function gradeUI(
  root,
  c,
  clips,
  { before, commit, paint, compare, getFrameSource },
) {
  const section = document.createElement("details");
  section.innerHTML =
    '<summary>Цвет и свет</summary><div class="gradebar"></div><div class="gradeSliders"></div>';
  const global = !clips.length;
  if (global)
    section.querySelector("summary").textContent =
      "Корректирующий слой · весь проект";
  root.append(section);
  const bar = section.querySelector(".gradebar"),
    sliders = section.querySelector(".gradeSliders");
  function press(label, fn) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    bar.append(b);
    return b;
  }
  function update(fn) {
    before();
    fn();
    commit();
    refresh();
    paint();
  }
  function replace(next) {
    for (const k of gradeKeys) delete c[k];
    if (["warm", "cool", "contrast", "mono"].includes(c.filter))
      c.filter = "none";
    Object.assign(c, structuredClone(next));
  }
  const hold = press("До / После", null);
  hold.style.touchAction = "none";
  hold.onpointerdown = (e) => {
    hold.setPointerCapture(e.pointerId);
    compare(true);
  };
  hold.onlostpointercapture =
    hold.onpointercancel =
    hold.onpointerup =
      () => compare(false);
  hold.onkeydown = (e) => {
    if (e.key === " ") compare(true);
  };
  hold.onkeyup = hold.onblur = () => compare(false);
  press("Сбросить", () => update(() => replace({}))).id = global
    ? "resetMaster"
    : "resetColor";
  if (!global)
    press("Цвет ко всем клипам", () =>
      update(() => {
        for (const target of clips)
          if (target !== c) {
            for (const k of gradeKeys) {
              if (c[k] === undefined) delete target[k];
              else target[k] = k === "lut" ? c[k] : structuredClone(c[k]);
            }
            if (["warm", "cool", "contrast", "mono"].includes(c.filter))
              target.filter = c.filter;
            else if (
              ["warm", "cool", "contrast", "mono"].includes(target.filter)
            )
              target.filter = "none";
          }
        toast("Применено к клипам · " + clips.length);
      }),
    );
  press("Импорт .cube", () =>
    choose("*/*", false, async ([file]) => {
      if (file.size > 16 * 1024 * 1024) throw Error("Максимум 16 МиБ");
      const lut = parseCube(await file.text());
      update(() => (c.lut = lut));
    }),
  );
  const remove = press("Убрать LUT", () => update(() => delete c.lut));
  const choices = Object.entries(presets).map(([label, grade]) => [
    press(label, () => update(() => replace(grade))),
    grade,
  ]);
  function highlight() {
    for (const [btn, grade] of choices)
      btn.setAttribute(
        "aria-pressed",
        String(
          !c.lut &&
            (!c.filter || ["none", "mirror"].includes(c.filter)) &&
            gradeKeys.every(
              (k) =>
                JSON.stringify(c[k] || 0) === JSON.stringify(grade[k] || 0),
            ),
        ),
      );
  }
  section.addEventListener("input", highlight);

  function details(label) {
    const d = document.createElement("details"),
      t = document.createElement("summary");
    t.textContent = label;
    d.append(t);
    sliders.append(d);
    return d;
  }
  function slider(parent, name, id, value, fn, min = -100) {
    const lab = document.createElement("label");
    const input = document.createElement("input");
    input.type = "range";
    input.id = (global ? "master-" : "") + id;
    input.min = min;
    input.max = 100;
    input.value = value || 0;
    lab.append(name, input);
    parent.append(lab);
    let touching = false,
      last = -1000;
    input.oninput = () => {
      if (!touching) before();
      touching = true;

      fn(+input.value);
      paint();
    };
    input.onchange = () => {
      touching = false;
      commit();
    };
    function reset() {
      if (!+input.value) return;
      input.value = 0;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.onchange();
    }
    const field = exactValue(input, name);
    lab.ondblclick = (e) => {
      if (e.target !== field) reset();
    };
    lab.addEventListener("pointerup", (e) => {
      if (e.target === field || e.pointerType === "mouse") return;
      if (e.timeStamp - last < 280) reset();
      last = e.timeStamp;
    });
  }
  function refresh() {
    highlight();
    sliders.replaceChildren();
    remove.hidden = !c.lut;
    for (const [k, name] of Object.entries(controls))
      slider(
        sliders,
        name,
        "grade-" + k,
        c[k],
        (v) => (c[k] = v),
        [
          "grain",
          "fadeFilm",
          "negative",
          "sepia",
          "solarize",
          "posterize",
        ].includes(k)
          ? 0
          : -100,
      );
    mountTonePanel(sliders, c, global, {
      before,
      commit,
      paint,
      highlight,
      getFrameSource,
    });
    function channels(key, title, names, dims) {
      const view = details(title);
      for (const [i, name] of names.entries()) {
        const sub = document.createElement("fieldset"),
          legend = document.createElement("legend");
        legend.textContent = name;
        sub.append(legend);
        view.append(sub);
        for (const [j, label] of dims.entries())
          slider(sub, label, key + i + "_" + j, c[key]?.[i]?.[j], (v) => {
            const all = (c[key] ??= []);
            const row = (all[i] ??= []);
            row[j] = v;
          });
      }
    }
    channels(
      "hsl",
      "HSL · 8 диапазонов",
      bands.map(
        (v, i) =>
          [
            "Красный",
            "Оранжевый",
            "Жёлтый",
            "Зелёный",
            "Голубой",
            "Синий",
            "Фиолетовый",
            "Пурпурный",
          ][i] +
          " " +
          v +
          "°",
      ),
      ["Тон", "Насыщенность", "Яркость"],
    );
    channels(
      "curves",
      "Кривые · сдвиг узлов",
      ["Luma", "R", "G", "B"],
      ["0%", "25%", "50%", "75%", "100%"],
    );
    channels(
      "wheels",
      "Цветовой баланс",
      ["Тени", "Полутона", "Света"],
      ["R", "G", "B"],
    );
    for (const [i, group] of [
      ...sliders.querySelectorAll("details:last-child fieldset"),
    ].entries()) {
      const wheel = document.createElement("div"),
        marker = document.createElement("span");
      wheel.style.cssText =
        "position:relative;width:114px;height:114px;margin:auto;border-radius:50%;background:radial-gradient(white,transparent 69%),conic-gradient(red,yellow,lime,cyan,blue,magenta,red);touch-action:none";
      marker.style.cssText =
        "position:absolute;border-radius:50%;border:2px solid black;background:white;width:10px;height:10px;transform:translate(-50%,-50%);pointer-events:none";
      group.append(wheel);
      wheel.append(marker);
      function point() {
        const [r, g, b] = c.wheels?.[i] || [0, 0, 0];
        marker.style.left = 50 + 0.289 * ((g || 0) - (b || 0)) + "%";
        marker.style.top =
          50 - ((r || 0) - ((g || 0) + (b || 0)) / 2) / 3 + "%";
      }
      point();
      group.oninput = point;
      function move(e) {
        const rect = wheel.getBoundingClientRect(),
          x = (e.clientX - rect.left) / 57 - 1,
          y = 1 - (e.clientY - rect.top) / 57;
        const scale = 100 / Math.max(1, Math.hypot(x, y));
        const rgb = [y, -y * 0.5 + x * 0.866, -y * 0.5 - x * 0.866].map((z) =>
          Math.round(z * scale),
        );
        (c.wheels ??= [])[i] = rgb;
        group.querySelectorAll("input[type=range]").forEach((s, j) => {
          s.value = rgb[j];
          s.nextSibling.value = s.value;
        });
        point();
        highlight();
        paint();
      }
      wheel.onpointerdown = (e) => {
        before();
        wheel.setPointerCapture(e.pointerId);
        move(e);
      };
      wheel.onpointermove = (e) => {
        if (wheel.hasPointerCapture(e.pointerId)) move(e);
      };
      wheel.onlostpointercapture = () => commit();
    }
  }
  refresh();
  return highlight;
}
