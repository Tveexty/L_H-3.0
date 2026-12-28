import { exactValue } from "./numeric-range";
import { controls, presets, bands, parseCube, gradeKeys } from "./color.js";
import { choose, toast } from "./common";
export function gradeUI(root, c, clips, { before, commit, paint, compare }) {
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
