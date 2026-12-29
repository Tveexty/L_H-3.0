import { esc, toast } from "../common.js";
import {
  seekComposition,
  HYPER_TRANSFORMS,
  HYPER_TRANSFORM_LABELS,
} from "./engine.js";
import { HYPER_CATEGORIES, HYPER_TEMPLATES, instantiateTemplate } from "./templates.js";
import {
  EASE_MODES,
  lintComposition,
  normalizeComposition,
  parseHyperHTML,
  toHyperHTML,
} from "./schema.js";

// Mounts the Luma HyperMotion gallery, layer inspector, keyframe strip,
// HTML/JSON code editor with live linter, and AI Scene Generator.
export function mountHyperMotionUI(
  root,
  { d, history, change, render, getTime, aiBridge, isBusy },
) {
  let category = "Все";
  let search = "";
  let selectedSceneIdx = Math.max(0, (d.hyperScenes?.length || 1) - 1);
  let selectedElIdx = 0;
  let codeMode = "html";
  let rafId = 0;
  let lastDraw = 0;
  const previewCanvases = [];

  function ensureScenes() {
    if (!Array.isArray(d.hyperScenes)) d.hyperScenes = [];
    if (selectedSceneIdx >= d.hyperScenes.length)
      selectedSceneIdx = Math.max(0, d.hyperScenes.length - 1);
    return d.hyperScenes[selectedSceneIdx];
  }

  function stopPreviews() {
    cancelAnimationFrame(rafId);
    previewCanvases.length = 0;
  }

  function paintThumb(canvas, comp, elapsed) {
    const g = canvas.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    seekComposition(comp, elapsed % comp.duration, g, {
      width: canvas.width,
      height: canvas.height,
      beatMarkers: [0.5, 1.5, 2.5, 3.5],
    });
  }

  function startPreviews() {
    cancelAnimationFrame(rafId);
    const start = performance.now();
    // Draw one initial frame immediately so thumbnails are never blank.
    for (const { canvas, comp } of previewCanvases) {
      paintThumb(canvas, comp, 0.75);
    }
    const tick = (now) => {
      if (!root.isConnected) return;
      rafId = requestAnimationFrame(tick);
      if (now - lastDraw < 65) return;
      if (
        document.hidden ||
        root.offsetParent === null ||
        document.body.classList.contains("cut-fs-open") ||
        isBusy?.()
      ) {
        return;
      }
      lastDraw = now;
      const elapsed = (now - start) / 1000;
      const rootRect = root.getBoundingClientRect();
      for (const { canvas, comp } of previewCanvases) {
        const rect = canvas.getBoundingClientRect();
        if (
          rect.bottom < Math.max(0, rootRect.top) - 40 ||
          rect.top > Math.min(window.innerHeight, rootRect.bottom) + 40
        ) {
          continue;
        }
        paintThumb(canvas, comp, elapsed);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function draw() {
    stopPreviews();
    const scenes = d.hyperScenes || [];
    const active = ensureScenes();
    const comp = active?.composition;
    const q = search.trim().toLowerCase();
    const filtered = HYPER_TEMPLATES.filter((t) => {
      if (category !== "Все" && t.category !== category) return false;
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q)
      )
        return false;
      return true;
    });

    root.innerHTML = `
      <div class="hm-panel">
        <div class="hm-ai-bar">
          <input id="hmAiPrompt" placeholder="Опишите сцену для AI (например: неоновое интро для обзора iPhone)" maxlength="400" />
          <button id="hmAiGen" class="primary">Создать с AI</button>
        </div>
        <div class="hm-search-row">
          <input id="hmSearch" type="search" placeholder="Поиск среди ${HYPER_TEMPLATES.length} шаблонов…" value="${esc(search)}" />
        </div>
        <div class="hm-cats scrollx">
          ${HYPER_CATEGORIES.map(
            (cat) =>
              `<button class="hm-cat${cat === category ? " active" : ""}" data-cat="${esc(cat)}">${esc(cat)}</button>`,
          ).join("")}
        </div>
        <div class="hm-gallery">
          ${filtered
            .map(
              (tpl) =>
                `<button class="hm-card" data-tpl="${esc(tpl.id)}"><canvas width="200" height="112"></canvas><span>${esc(tpl.name)}</span><small>${tpl.duration} с · ${esc(tpl.category)}</small></button>`,
            )
            .join("")}
        </div>
        <div class="hm-scenes-bar">
          <strong>Сцены на таймлайне (${scenes.length})</strong>
          ${
            scenes.length
              ? `<div class="hm-scene-chips scrollx">${scenes
                  .map(
                    (s, i) =>
                      `<button class="hm-chip${i === selectedSceneIdx ? " active" : ""}" data-sidx="${i}">${i + 1}. ${esc(s.composition?.name || "Сцена")} (${s.start.toFixed(1)}–${s.end.toFixed(1)}с)</button>`,
                  )
                  .join("")}</div>`
              : `<small class="muted">Выберите шаблон выше или создайте сцену через AI — она появится на дорожке M1.</small>`
          }
        </div>
        ${active && comp ? renderEditor(active, comp) : ""}
      </div>
    `;

    const searchInp = root.querySelector("#hmSearch");
    if (searchInp) {
      searchInp.oninput = () => {
        search = searchInp.value;
        const pos = searchInp.selectionStart || 0;
        draw();
        const nextInp = root.querySelector("#hmSearch");
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(pos, pos);
        }
      };
    }

    root.querySelectorAll(".hm-cat").forEach((btn) => {
      btn.onclick = () => {
        category = btn.dataset.cat;
        draw();
      };
    });

    const cards = root.querySelectorAll(".hm-card");
    cards.forEach((btn, idx) => {
      const tpl = filtered[idx];
      const c = btn.querySelector("canvas");
      previewCanvases.push({ canvas: c, comp: tpl });
      btn.onclick = () => {
        history.checkpoint();
        const at = Math.max(0, Number(getTime?.() || 0));
        const item = instantiateTemplate(tpl, at, d.fps || 30);
        (d.hyperScenes ??= []).push(item);
        selectedSceneIdx = d.hyperScenes.length - 1;
        selectedElIdx = 0;
        change();
        toast("Добавлена сцена: " + tpl.name);
        draw();
        render?.();
      };
    });

    root.querySelectorAll(".hm-chip").forEach((btn) => {
      btn.onclick = () => {
        selectedSceneIdx = Number(btn.dataset.sidx);
        selectedElIdx = 0;
        draw();
      };
    });

    const aiBtn = root.querySelector("#hmAiGen");
    if (aiBtn) {
      aiBtn.onclick = async () => {
        const prompt = root.querySelector("#hmAiPrompt").value.trim();
        if (!prompt) return toast("Введите описание сцены");
        if (!aiBridge?.generateHyperMotion) {
          return toast("Настройте локальный Ollama или облачный API во вкладке AI");
        }
        aiBtn.disabled = true;
        aiBtn.textContent = "Генерация…";
        try {
          const generated = await aiBridge.generateHyperMotion(prompt, {
            fps: d.fps || 30,
            duration: 4,
          });
          const norm = normalizeComposition(generated);
          history.checkpoint();
          const at = Math.max(0, Number(getTime?.() || 0));
          (d.hyperScenes ??= []).push({
            id: norm.id,
            start: at,
            end: at + norm.duration,
            hidden: false,
            composition: norm,
          });
          selectedSceneIdx = d.hyperScenes.length - 1;
          selectedElIdx = 0;
          change();
          toast("AI-сцена добавлена: " + norm.name);
          draw();
          render?.();
        } catch (err) {
          toast(err.message || "Не удалось сгенерировать сцену");
        } finally {
          if (aiBtn.isConnected) {
            aiBtn.disabled = false;
            aiBtn.textContent = "Создать с AI";
          }
        }
      };
    }

    if (active && comp) wireEditor(active, comp);
    startPreviews();
  }

  function renderEditor(active, comp) {
    const els = comp.elements || [];
    if (selectedElIdx >= els.length) selectedElIdx = Math.max(0, els.length - 1);
    const el = els[selectedElIdx];
    const issues = lintComposition(comp);
    const vars = Object.entries(comp.variables || {});
    const code = codeMode === "html" ? toHyperHTML(comp) : JSON.stringify(comp, null, 2);
    const animOptions = [
      "rise",
      "slide",
      "kinetic",
      "maskWipe",
      "wordStagger",
      "typewriter",
      "karaoke",
      "bounce",
      "pill",
      "flash",
      "wipe",
      "iris",
      ...HYPER_TRANSFORMS,
    ];

    return `
      <div class="hm-editor">
        <div class="row hm-timing">
          <label>Начало, с<input id="hmStart" type="number" min="0" step="0.1" value="${active.start.toFixed(2)}"></label>
          <label>Конец, с<input id="hmEnd" type="number" min="0.2" step="0.1" value="${active.end.toFixed(2)}"></label>
          <label><input id="hmHidden" type="checkbox" ${active.hidden ? "checked" : ""}> Скрыть</label>
          <button id="hmDelScene">Удалить сцену</button>
        </div>
        ${
          vars.length
            ? `<div class="hm-vars"><strong>Переменные</strong>${vars
                .map(
                  ([k, v]) =>
                    `<label>${esc(k)}<input data-var="${esc(k)}" value="${esc(v)}"></label>`,
                )
                .join("")}</div>`
            : ""
        }
        <div class="hm-layers-hdr">
          <strong>Слои (${els.length})</strong>
          <button id="hmAddText">+ Текст</button>
          <button id="hmAddShape">+ Фигура</button>
          <button id="hmAddChart">+ График</button>
        </div>
        <div class="hm-layers">
          ${els
            .map(
              (item, idx) =>
                `<button class="hm-layer${idx === selectedElIdx ? " active" : ""}" data-lidx="${idx}">${esc(item.type)} · ${esc(item.name || item.text || item.id)}</button>`,
            )
            .join("")}
        </div>
        ${
          el
            ? `<div class="hm-prop">
          <div class="row">
            <label>Текст<input id="hmElText" value="${esc(el.text || el.code || "")}"></label>
            <label>Анимация<select id="hmElAnim">
              ${animOptions
                .map(
                  (m) =>
                    `<option value="${m}"${el.anim === m ? " selected" : ""}>${HYPER_TRANSFORM_LABELS[m] || m}</option>`,
                )
                .join("")}
            </select></label>
            <label>Кривая<select id="hmElEase">
              ${EASE_MODES.map((m) => `<option value="${m}"${(el.ease || "out") === m ? " selected" : ""}>${m}</option>`).join("")}
            </select></label>
          </div>
          <div class="row">
            <label>X<input id="hmElX" type="range" min="0" max="1" step="0.01" value="${el.x ?? 0.5}"></label>
            <label>Y<input id="hmElY" type="range" min="0" max="1" step="0.01" value="${el.y ?? 0.5}"></label>
            <label>Размер<input id="hmElSize" type="range" min="0.02" max="0.4" step="0.005" value="${el.size ?? 0.06}"></label>
          </div>
          <div class="row">
            <label>Цвет<input id="hmElColor" type="color" value="${(el.color || "#ffffff").slice(0, 7)}"></label>
            <label>Акцент<input id="hmElAccent" type="color" value="${(el.accent || "#38bdf8").slice(0, 7)}"></label>
            <label><input id="hmElBeat" type="checkbox" ${el.beatSync ? "checked" : ""}> BeatSync</label>
            <label><input id="hmElBlur" type="checkbox" ${el.motionBlur ? "checked" : ""}> Motion Blur</label>
            <button id="hmElKey">+ Ключ</button>
            <button id="hmElDel">Убрать слой</button>
          </div>
          ${
            el.type === "chart"
              ? `<label>Значения (через запятую)<input id="hmElVals" value="${esc((el.values || []).join(","))}"></label>`
              : ""
          }
          ${
            el.type === "svg"
              ? `<label>SVG Path<input id="hmElPath" value="${esc(el.path || "")}"></label>`
              : ""
          }
        </div>`
            : ""
        }
        <details class="hm-code-wrap">
          <summary>Код сцены (HTML / JSON) и Линтер (${issues.length})</summary>
          <div class="row">
            <button id="hmModeHtml" class="${codeMode === "html" ? "active" : ""}">HTML</button>
            <button id="hmModeJson" class="${codeMode === "json" ? "active" : ""}">JSON</button>
            <button id="hmApplyCode" class="primary">Применить код</button>
          </div>
          <textarea id="hmCode" rows="8">${esc(code)}</textarea>
          <ul class="hm-lint">
            ${
              issues.length
                ? issues
                    .map(
                      (it) =>
                        `<li class="${it.level}">${it.level === "error" ? "✕" : "⚠"} ${esc(it.message)}</li>`,
                    )
                    .join("")
                : `<li class="ok">✓ Ошибок и предупреждений нет</li>`
            }
          </ul>
        </details>
      </div>
    `;
  }

  function wireEditor(active, comp) {
    const els = comp.elements || [];
    const el = els[selectedElIdx];
    const apply = () => {
      change();
      render?.();
    };
    root.querySelector("#hmStart").onchange = (e) => {
      history.checkpoint();
      active.start = Math.max(0, Number(e.target.value) || 0);
      if (active.end <= active.start + 0.2) active.end = active.start + 0.2;
      comp.duration = Math.max(0.2, active.end - active.start);
      apply();
    };
    root.querySelector("#hmEnd").onchange = (e) => {
      history.checkpoint();
      active.end = Math.max(active.start + 0.2, Number(e.target.value) || 1);
      comp.duration = Math.max(0.2, active.end - active.start);
      apply();
    };
    root.querySelector("#hmHidden").onchange = (e) => {
      history.checkpoint();
      active.hidden = e.target.checked;
      apply();
    };
    root.querySelector("#hmDelScene").onclick = () => {
      history.checkpoint();
      d.hyperScenes.splice(selectedSceneIdx, 1);
      selectedSceneIdx = Math.max(0, selectedSceneIdx - 1);
      apply();
      draw();
    };
    root.querySelectorAll("[data-var]").forEach((inp) => {
      inp.oninput = () => {
        comp.variables[inp.dataset.var] = inp.value;
        apply();
      };
    });
    root.querySelectorAll(".hm-layer").forEach((btn) => {
      btn.onclick = () => {
        selectedElIdx = Number(btn.dataset.lidx);
        draw();
      };
    });
    const addLayer = (item) => {
      history.checkpoint();
      comp.elements.push(item);
      selectedElIdx = comp.elements.length - 1;
      apply();
      draw();
    };
    root.querySelector("#hmAddText").onclick = () =>
      addLayer({
        id: "t_" + Math.random().toString(36).slice(2, 6),
        type: "text",
        text: "Новый заголовок",
        x: 0.5,
        y: 0.5,
        size: 0.065,
        color: "#ffffff",
        anim: "rise",
        ease: "spring",
        start: 0,
        duration: comp.duration,
      });
    root.querySelector("#hmAddShape").onclick = () =>
      addLayer({
        id: "s_" + Math.random().toString(36).slice(2, 6),
        type: "shape",
        shape: "pill",
        x: 0.5,
        y: 0.5,
        w: 0.3,
        h: 0.14,
        bg: "rgba(99,102,241,0.8)",
        start: 0,
        duration: comp.duration,
      });
    root.querySelector("#hmAddChart").onclick = () =>
      addLayer({
        id: "c_" + Math.random().toString(36).slice(2, 6),
        type: "chart",
        chartKind: "bar",
        text: "Показатели",
        values: [20, 55, 80],
        labels: ["A", "B", "C"],
        x: 0.5,
        y: 0.5,
        w: 0.45,
        h: 0.36,
        accent: "#38bdf8",
        start: 0,
        duration: comp.duration,
      });

    if (el) {
      const bind = (id, fn, ev = "oninput") => {
        const node = root.querySelector("#" + id);
        if (node) node[ev] = fn;
      };
      bind("hmElText", (e) => {
        if (el.type === "code") el.code = e.target.value;
        else el.text = e.target.value;
        apply();
      });
      bind("hmElAnim", (e) => {
        history.checkpoint();
        el.anim = e.target.value;
        apply();
      }, "onchange");
      bind("hmElEase", (e) => {
        history.checkpoint();
        el.ease = e.target.value;
        apply();
      }, "onchange");
      bind("hmElX", (e) => {
        el.x = Number(e.target.value);
        apply();
      });
      bind("hmElY", (e) => {
        el.y = Number(e.target.value);
        apply();
      });
      bind("hmElSize", (e) => {
        el.size = Number(e.target.value);
        apply();
      });
      bind("hmElColor", (e) => {
        el.color = e.target.value;
        apply();
      });
      bind("hmElAccent", (e) => {
        el.accent = e.target.value;
        apply();
      });
      bind("hmElBeat", (e) => {
        history.checkpoint();
        el.beatSync = e.target.checked;
        apply();
      }, "onchange");
      bind("hmElBlur", (e) => {
        history.checkpoint();
        el.motionBlur = e.target.checked;
        apply();
      }, "onchange");
      bind("hmElVals", (e) => {
        el.values = e.target.value
          .split(",")
          .map(Number)
          .filter(Number.isFinite);
        apply();
      });
      bind("hmElPath", (e) => {
        el.path = e.target.value;
        apply();
      });
      bind("hmElKey", () => {
        history.checkpoint();
        const lt = Math.max(0, Math.min(comp.duration, Number(getTime?.() || 0) - active.start));
        el.keyframes ??= {};
        for (const prop of ["x", "y"]) {
          el.keyframes[prop] ??= [];
          el.keyframes[prop].push({ t: Number(lt.toFixed(2)), v: el[prop] ?? 0.5, ease: el.ease || "out" });
        }
        toast("Ключ добавлен на " + lt.toFixed(2) + " с");
        apply();
      }, "onclick");
      bind("hmElDel", () => {
        history.checkpoint();
        els.splice(selectedElIdx, 1);
        selectedElIdx = Math.max(0, selectedElIdx - 1);
        apply();
        draw();
      }, "onclick");
    }

    root.querySelector("#hmModeHtml").onclick = () => {
      codeMode = "html";
      draw();
    };
    root.querySelector("#hmModeJson").onclick = () => {
      codeMode = "json";
      draw();
    };
    root.querySelector("#hmApplyCode").onclick = () => {
      try {
        const raw = root.querySelector("#hmCode").value;
        const next =
          codeMode === "html"
            ? parseHyperHTML(raw)
            : normalizeComposition(JSON.parse(raw));
        const issues = lintComposition(next);
        if (issues.some((i) => i.level === "error")) {
          toast(issues.find((i) => i.level === "error").message);
          return;
        }
        history.checkpoint();
        active.composition = next;
        active.end = active.start + next.duration;
        apply();
        toast("Код сцены применён");
        draw();
      } catch (err) {
        toast(err.message || "Ошибка разбора кода");
      }
    };
  }

  draw();
  return { refresh: draw, destroy: stopPreviews };
}
