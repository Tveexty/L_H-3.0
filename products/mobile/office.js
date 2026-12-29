import { slideRibbon } from "./slide-ribbon";
import { animateSlide, drawSlide } from "./slide-layout";
import {
  SLIDE_THEMES,
  renderSlideChartSVG,
  renderSlideTableHTML,
  openSlideTableEditor,
  openSlideChartEditor,
  openSlideMaster,
  openAnimTimeline,
  attachPresenterTools,
} from "./office/slide-pro";
import { wordPDF } from "./print";
import { raster, textOutput } from "./office-extra";
import { showPDF } from "./pdf";
import { drawInk } from "./ink";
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
  native,
  photo,
  historyFor,
} from "./common";
import { blank, importOffice, officeBlob } from "./formats";
import { write } from "./word";
import { workbook } from "./sheets";
const extensions = { pdf: "pdf", doc: "docx", sheet: "xlsx", slides: "pptx" };
let dispose;
library({
  title: "Office Suite",
  accent: "#a8beff",
  types: [
    ["Документ", "file-text", blank.doc],
    ["Таблица", "table-2", blank.sheet],
    ["Слайды", "gallery-horizontal-end", blank.slides],
  ],
  parse: ([file]) => importOffice(file),
  output: async (d) => ({
    name: d.title + "." + extensions[d.type],
    blob: await officeBlob(d),
  }),
  open: (create) =>
    choose("*/*", false, async ([file]) => {
      await create(await importOffice(file));
      if (/\.\w+x$/i.test(file.name))
        toast(
          "Открыта копия. Часть оформления, изображений и формул может не перенестись.",
        );
    }),
  leave: () => dispose?.(),
  confirmExit: true,
  edit(d, persist, back, saveFile) {
    const change = () => {
      d.edited = true;
      return persist();
    };
    if (d.type === "pdf") {
      $("#work").innerHTML = '<div class="pdfReader"></div>';
      showPDF(d.source, $(".pdfReader"))
        .then((fn) => (dispose = fn))
        .catch((e) => toast(e.message));
      click("export", () => save(d.title + ".pdf", d.source));
      return;
    }
    if (d.source && /\.(doc|ppt|xls|odt|rtf)$/i.test(d.source.name))
      toast("Импорт содержимого. Исходное оформление может измениться.");
    let slideController;
    const ext = extensions[d.type];
    click("export", () => {
      dialog(
        '<button id="file" class="primary">Сохранить ' +
          ext.toUpperCase() +
          "</button>" +
          (d.type === "doc"
            ? '<button id="txt">Сохранить TXT</button><button id="printPDF">Печать или PDF</button>'
            : ""),
      );
      const choices =
        d.type === "slides"
          ? ["png", "jpg", "pdf"]
          : d.type === "doc"
            ? ["pdf", "md", "rtf", "odt"]
            : [];
      if (d.source) choices.push("original");
      for (const choice of choices) {
        const btn = document.createElement("button");
        btn.id = "export" + choice;
        btn.textContent =
          choice === "original"
            ? "Исходный файл без изменений"
            : (d.type === "slides"
                ? choice === "pdf"
                  ? "Все слайды · "
                  : "Текущий слайд · "
                : "") + choice.toUpperCase();
        modal.append(btn);
        click(btn.id, async () => {
          modal.close();
          if (choice === "original") return save(d.source.name, d.source);
          const blob =
            d.type === "doc" && choice === "pdf"
              ? wordPDF(d)
              : ["png", "jpg", "pdf"].includes(choice)
                ? await raster(d, choice, slideController)
                : textOutput(d, choice);
          return save(d.title + "." + choice, blob);
        });
      }
      click("file", async () => {
        modal.close();
        await saveFile();
      });
      if (d.type === "doc") {
        click("txt", () => {
          modal.close();
          return save(
            d.title + ".txt",
            new Blob([d.text], { type: "text/plain" }),
          );
        });
        click("printPDF", () => {
          modal.close();
          native("print");
        });
      }
    });
    dispose = null;
    if (d.type === "doc") dispose = write(d, change);
    if (d.type === "sheet") workbook(d, change);
    if (d.type === "slides") slideController = slides(d, change, back);
  },
});
function slides(d, change, back) {
  let index = 0,
    playing = false,
    timer,
    started = 0,
    blackout = false;
  const selectedObjs = new Set();
  const history = historyFor(
    () => ({
      slides: structuredClone(d.slides),
      master: structuredClone(d.master || null),
      index,
    }),
    (prev) => {
      d.slides = prev.slides;
      if (prev.master) d.master = prev.master;
      else delete d.master;
      index = prev.index;
      selectedObjs.clear();
      render();
      change();
    },
    10,
  );
  function render() {
    clearTimeout(timer);
    const prevTab = $("[role=tab][aria-selected='true']")?.textContent;
    const s = d.slides[index];
    $("#work").innerHTML =
      '<nav class="ribbon">' +
      button("add", "plus", "Добавить слайд") +
      button("show", "play", "Показ", true) +
      button("sketch", "pen-tool", "Рисунок пером") +
      button("shapes", "layers", "Фигуры и подписи") +
      button("theme", "wand-sparkles", "Оформление") +
      button("duplicate", "copy", "Дублировать") +
      button("attach", "image-plus", "Фото") +
      button("prev", "arrow-up", "Раньше") +
      button("next", "arrow-down", "Позже") +
      button("delete", "trash-2", "Удалить слайд") +
      button("undo", "undo-2", "Отменить") +
      button("redo", "redo-2", "Повторить") +
      "</nav>" +
      '<div class="deck"><nav class="thumbs">' +
      d.slides
        .map(
          (x, i) =>
            '<button id="s' +
            i +
            '" class="' +
            (i === index ? "selected" : "") +
            '" style="background:' +
            x.color +
            ";color:" +
            (x.ink || "white") +
            '"><div class="thumbMini">' +
            (x.objects || [])
              .map(
                (o) =>
                  '<div class="miniEl" style="left:' +
                  o.x * 100 +
                  "%;top:" +
                  o.y * 100 +
                  "%;width:" +
                  o.w * 100 +
                  "%;height:" +
                  o.h * 100 +
                  "%;background:" +
                  (o.type === "table" || o.type === "chart"
                    ? "#ffffffdd"
                    : o.color || "#38bd9a") +
                  ";opacity:" +
                  (o.alpha ?? 1) +
                  (o.rotation
                    ? ";transform:rotate(" + o.rotation + "deg)"
                    : "") +
                  '"></div>',
              )
              .join("") +
            "</div><small>" +
            (i + 1) +
            "</small><span>" +
            esc(x.title || "Слайд") +
            "</span></button>",
        )
        .join("") +
      "</nav>" +
      '<div class="pad page"><div class="slide"><strong></strong><div class="row"><span></span><img hidden alt=""></div></div>' +
      '<div class="slideTools"><div class="row"><label>Фон<input type="color" id="color"></label><label>Текст<input type="color" id="ink"></label>' +
      button("center", "align-center", "По центру") +
      (s.image ? '<button id="removeImage">Убрать фото</button>' : "") +
      "</div>" +
      '<input id="caption" aria-label="Заголовок" placeholder="Заголовок"><textarea id="body" rows="4" aria-label="Содержание" placeholder="Текст слайда"></textarea><textarea id="notes" aria-label="Заметки докладчика" placeholder="Заметки докладчика"></textarea>' +
      (selectedObjs.size === 1 && s.objects?.[[...selectedObjs][0]]
        ? '<div id="objInspector"><b>Объект</b>' +
          '<label>X<input type="number" id="inspX" min="0" max="100"></label>' +
          '<label>Y<input type="number" id="inspY" min="0" max="100"></label>' +
          '<label>W<input type="number" id="inspW" min="4" max="100"></label>' +
          '<label>H<input type="number" id="inspH" min="3" max="100"></label>' +
          '<label>°<input type="range" id="inspRot" min="-180" max="180"></label>' +
          '<label>α<input type="range" id="inspAlpha" min="0.05" max="1" step="0.05"></label>' +
          '<label>Цвет<input type="color" id="inspClr"></label>' +
          '<button id="inspUp">Вперёд</button><button id="inspDown">Назад</button><button id="inspDup">Дубл.</button><button id="inspDel">Удалить</button></div>'
        : "") +
      "</div></div></div>";
    const preview = $(".slide");
    function draw() {
      drawSlide(preview, s);
      preview.style.background = s.color;
      preview.style.color = s.ink || "#fff";
      preview.style.textAlign = s.center ? "center" : "left";
      $(".slide strong").textContent = s.title;
      $(".slide span").textContent = s.body;
      if (s.image) {
        $(".slide img").hidden = false;
        $(".slide img").src = s.image.src;
      }
      const thumb = $("#s" + index);
      thumb.style.background = s.color;
      thumb.style.color = s.ink || "#fff";
      $("span", thumb).textContent = s.title || "Слайд";
    }
    for (const key of ["title", "body", "notes", "color", "ink"]) {
      const el = $("#" + (key === "title" ? "caption" : key));
      el.value = s[key] || (key === "ink" ? "#ffffff" : "");
      el.onfocus = () => history.checkpoint();
      el.oninput = () => {
        s[key] = el.value;
        draw();
        change();
      };
    }
    draw();
    icons();
    if ($("#objInspector")) {
      const oi = [...selectedObjs][0];
      const obj = s.objects[oi];
      $("#inspX").value = Math.round(obj.x * 100);
      $("#inspY").value = Math.round(obj.y * 100);
      $("#inspW").value = Math.round(obj.w * 100);
      $("#inspH").value = Math.round(obj.h * 100);
      $("#inspRot").value = obj.rotation || 0;
      $("#inspAlpha").value = obj.alpha ?? 1;
      $("#inspClr").value = obj.color || "#38bd9a";
      const bindInsp = (id, fn) => {
        const el = $("#" + id);
        el.oninput = () => {
          fn(el.value);
          draw();
          change();
        };
      };
      bindInsp("inspX", (v) => (obj.x = Math.min(1 - obj.w, Math.max(0, +v / 100))));
      bindInsp("inspY", (v) => (obj.y = Math.min(1 - obj.h, Math.max(0, +v / 100))));
      bindInsp("inspW", (v) => (obj.w = Math.min(1 - obj.x, Math.max(0.04, +v / 100))));
      bindInsp("inspH", (v) => (obj.h = Math.min(1 - obj.y, Math.max(0.03, +v / 100))));
      bindInsp("inspRot", (v) => (obj.rotation = +v));
      bindInsp("inspAlpha", (v) => (obj.alpha = +v));
      bindInsp("inspClr", (v) => (obj.color = v));
      click("inspUp", () =>
        modify(() => {
          const [it] = s.objects.splice(oi, 1);
          s.objects.push(it);
          selectedObjs.clear();
          selectedObjs.add(s.objects.length - 1);
        }),
      );
      click("inspDown", () =>
        modify(() => {
          const [it] = s.objects.splice(oi, 1);
          s.objects.unshift(it);
          selectedObjs.clear();
          selectedObjs.add(0);
        }),
      );
      click("inspDup", () =>
        modify(() => {
          s.objects.push({
            ...structuredClone(obj),
            groupId: undefined,
            x: Math.min(1 - obj.w, obj.x + 0.04),
            y: Math.min(1 - obj.h, obj.y + 0.04),
          });
          selectedObjs.clear();
          selectedObjs.add(s.objects.length - 1);
        }),
      );
      click("inspDel", () =>
        modify(() => {
          s.objects.splice(oi, 1);
          selectedObjs.clear();
        }),
      );
    }
    const modify = (fn, rebuild = true) => {
      history.checkpoint();
      fn();
      if (rebuild) render();
      change();
    };
    d.slides.forEach((_, n) =>
      click("s" + n, () => {
        index = n;
        selectedObjs.clear();
        render();
      }),
    );
    $("#s" + index).scrollIntoView({ inline: "nearest", block: "nearest" });
    function editTable(objIdx) {
      const existing = objIdx != null ? s.objects?.[objIdx] : null;
      openSlideTableEditor(
        existing,
        (next) =>
          modify(() => {
            s.objects ??= [];
            s.objects[objIdx ?? s.objects.length] = next;
          }),
        () =>
          modify(() => {
            if (objIdx != null) s.objects.splice(objIdx, 1);
            selectedObjs.clear();
          }),
      );
    }
    function editChart(objIdx) {
      const existing = objIdx != null ? s.objects?.[objIdx] : null;
      openSlideChartEditor(
        existing,
        (next) =>
          modify(() => {
            s.objects ??= [];
            s.objects[objIdx ?? s.objects.length] = next;
          }),
        () =>
          modify(() => {
            if (objIdx != null) s.objects.splice(objIdx, 1);
            selectedObjs.clear();
          }),
      );
    }
    function shape(objIdx, kind = "rect") {
      if (objIdx != null && s.objects?.[objIdx]?.type === "table")
        return editTable(objIdx);
      if (objIdx != null && s.objects?.[objIdx]?.type === "chart")
        return editChart(objIdx);
      const nObj = s.objects?.length || 0;
      const item = s.objects?.[objIdx] || {
        x: nObj >= 2 ? 0.58 : Math.min(0.58, 0.30 + (nObj % 3) * 0.08),
        y: nObj >= 2 ? 0.05 : Math.min(0.72, 0.14 + (nObj % 2) * 0.08),
        w: nObj >= 2 ? 0.34 : 0.38,
        h: kind === "line" ? 0.08 : 0.22,
        type: kind,
        color: "#38bd9a",
        text: "",
      };
      dialog(`<h3>Объект</h3>
        <select id="shapeType"><option value="rect">Прямоугольник</option><option value="ellipse">Овал</option><option value="roundRect">Скруглённый</option><option value="triangle">Треугольник</option><option value="diamond">Ромб</option><option value="rightArrow">Стрелка</option><option value="star5">Звезда</option><option value="callout">Выноска</option><option value="line">Линия</option><option value="label">Текст</option></select>
        <input id="shapeText" maxlength="120" value="${esc(item.text || "")}" placeholder="Подпись">
        <label>Цвет<input id="shapeColor" type="color" value="${item.color || "#38bd9a"}"></label>
        <label>Поворот<input type="range" id="turn" min="-180" max="180" value="${item.rotation || 0}"></label>
        <label>Непрозрачность<input type="range" id="alpha" min=".05" max="1" step=".05" value="${item.alpha ?? 1}"></label>
        <label>Ширина<input id="shapeW" type="range" step=".01" min=".06" max="1" value="${item.w}"></label>
        <label>Высота<input id="shapeH" type="range" step=".01" min=".03" max="1" value="${item.h}"></label>
        <button class="primary" id="place">Готово</button>${objIdx != null ? '<button id="copyShape">Дублировать</button><button id="lower">На задний план</button><button id="raise">На передний план</button><button id="removeShape">Удалить объект</button>' : ""}
        <small>Перетащите объект на слайде. Shift+клик для группы. Коснитесь для редактирования.</small>`);
      $("#shapeType").value = item.type;
      click("place", () => {
        const w = +$("#shapeW").value,
          h = +$("#shapeH").value;
        const next = {
          ...item,
          x: Math.min(item.x, 1 - w),
          y: Math.min(item.y, 1 - h),
          w,
          h,
          rotation: +$("#turn").value,
          alpha: +$("#alpha").value,
          color: $("#shapeColor").value,
          text: $("#shapeText").value,
          type: $("#shapeType").value,
        };
        if (next.type === "label" && !next.text.trim())
          return $("#shapeText").focus();
        modal.close();
        modify(() => {
          s.objects ??= [];
          s.objects[objIdx ?? s.objects.length] = next;
        });
      });
      if (objIdx != null)
        for (const key of ["removeShape", "raise", "lower", "copyShape"])
          click(key, () => {
            modal.close();
            modify(() => {
              if (key === "copyShape")
                return s.objects.push({
                  ...item,
                  groupId: undefined,
                  x: Math.min(1 - item.w, item.x + 0.04),
                  y: Math.min(1 - item.h, item.y + 0.04),
                });
              s.objects.splice(objIdx, 1);
              selectedObjs.clear();
              if (key === "lower") s.objects.unshift(item);
              if (key === "raise") s.objects.push(item);
            });
          });
    }
    function groupSel() {
      const idxs = [...selectedObjs].filter((i) => s.objects?.[i]);
      if (idxs.length < 2)
        return toast("Выберите 2+ объекта (Shift + клик по объектам)");
      const gid = "g" + Date.now();
      modify(() => idxs.forEach((i) => (s.objects[i].groupId = gid)));
      toast("Объекты сгруппированы");
    }
    function ungroupSel() {
      const targets = new Set(
        [...selectedObjs]
          .map((i) => s.objects?.[i]?.groupId)
          .filter(Boolean),
      );
      if (!targets.size) return toast("Выберите сгруппированный объект");
      modify(() =>
        (s.objects || []).forEach((o) => {
          if (targets.has(o.groupId)) delete o.groupId;
        }),
      );
      toast("Группа расформирована");
    }
    click("shapes", () => shape());
    const guideX = document.createElement("div");
    guideX.className = "snapGuideX";
    guideX.hidden = true;
    const guideY = document.createElement("div");
    guideY.className = "snapGuideY";
    guideY.hidden = true;
    preview.append(guideX, guideY);
    const hideGuides = () => {
      guideX.hidden = true;
      guideY.hidden = true;
    };
    const objEls = [];
    const posFns = [];
    const handlesSpec = [
      ["nw", -1, -1],
      ["n", 0, -1],
      ["ne", 1, -1],
      ["e", 1, 0],
      ["se", 1, 1],
      ["s", 0, 1],
      ["sw", -1, 1],
      ["w", -1, 0],
    ];
    for (const [i, o] of (s.objects || []).entries()) {
      const el = document.createElement("div");
      el.className = "slideObject";
      if (selectedObjs.has(i)) el.classList.add("selectedObj");
      if (o.groupId) el.dataset.group = o.groupId;
      el.dataset.shape = o.type;
      el.dataset.idx = String(i);
      if (o.type === "table") el.innerHTML = renderSlideTableHTML(o);
      else if (o.type === "chart") el.innerHTML = renderSlideChartSVG(o);
      else {
        const bgDiv = document.createElement("div");
        bgDiv.className = "slideShapeBg";
        bgDiv.style.background = o.type === "label" ? "transparent" : o.color;
        bgDiv.style.borderRadius =
          o.type === "ellipse"
            ? "50%"
            : o.type === "roundRect" || o.type === "callout"
              ? "12%"
              : "0";
        const txtDiv = document.createElement("div");
        txtDiv.className = "slideShapeTxt";
        txtDiv.textContent = o.text || "";
        el.append(bgDiv, txtDiv);
      }
      const position = () =>
        Object.assign(el.style, {
          transform: "rotate(" + (o.rotation || 0) + "deg)",
          opacity: o.alpha ?? 1,
          top: o.y * 100 + "%",
          left: o.x * 100 + "%",
          width: o.w * 100 + "%",
          height: o.h * 100 + "%",
          background: "transparent",
          overflow: "visible",
          color: o.type === "label" ? o.color : "white",
        });
      position();
      objEls[i] = el;
      posFns[i] = position;
      preview.append(el);
      if (playing) continue;
      if (selectedObjs.has(i)) {
        for (const [dir, hx, hy] of handlesSpec) {
          const hd = document.createElement("span");
          hd.className = "slideHandle handle-" + dir;
          hd.dataset.dir = dir;
          hd.onpointerdown = (e) => {
            if (!e.isPrimary) return;
            e.preventDefault();
            e.stopPropagation();
            hd.setPointerCapture(e.pointerId);
            history.checkpoint();
            const box = preview.getBoundingClientRect();
            const start = { x: o.x, y: o.y, w: o.w, h: o.h };
            hd.onpointermove = (p) => {
              if (p.pointerId !== e.pointerId) return;
              const dx = (p.clientX - e.clientX) / box.width;
              const dy = (p.clientY - e.clientY) / box.height;
              if (hx < 0) {
                const nx = Math.max(0, Math.min(start.x + start.w - 0.06, start.x + dx));
                o.w = start.w + (start.x - nx);
                o.x = nx;
              } else if (hx > 0) {
                o.w = Math.max(0.06, Math.min(1 - start.x, start.w + dx));
              }
              if (hy < 0) {
                const ny = Math.max(0, Math.min(start.y + start.h - 0.04, start.y + dy));
                o.h = start.h + (start.y - ny);
                o.y = ny;
              } else if (hy > 0) {
                o.h = Math.max(0.04, Math.min(1 - start.y, start.h + dy));
              }
              position();
            };
            hd.onlostpointercapture = () => {
              hd.onpointermove = null;
              change();
            };
          };
          el.append(hd);
        }
        const rot = document.createElement("span");
        rot.className = "slideRotateHandle";
        rot.title = "Поворот";
        rot.onpointerdown = (e) => {
          if (!e.isPrimary) return;
          e.preventDefault();
          e.stopPropagation();
          rot.setPointerCapture(e.pointerId);
          history.checkpoint();
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2,
            cy = r.top + r.height / 2;
          rot.onpointermove = (p) => {
            if (p.pointerId !== e.pointerId) return;
            const deg = Math.round(
              (Math.atan2(p.clientY - cy, p.clientX - cx) * 180) / Math.PI + 90,
            );
            o.rotation = ((deg + 180) % 360) - 180;
            position();
          };
          rot.onlostpointercapture = () => {
            rot.onpointermove = null;
            change();
          };
        };
        el.append(rot);
      }
      el.onpointerdown = (e) => {
        if (!e.isPrimary || e.target.closest(".slideHandle,.slideRotateHandle"))
          return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const box = preview.getBoundingClientRect();
        const moveIdxs = o.groupId
          ? s.objects
              .map((other, idx) => (other.groupId === o.groupId ? idx : -1))
              .filter((idx) => idx >= 0)
          : selectedObjs.has(i) && selectedObjs.size > 1
            ? [...selectedObjs]
            : [i];
        const origins = moveIdxs.map((idx) => ({
          idx,
          x: s.objects[idx].x,
          y: s.objects[idx].y,
          w: s.objects[idx].w,
          h: s.objects[idx].h,
        }));
        const x = o.x,
          y = o.y;
        let moved = false;
        el.onpointermove = (p) => {
          if (p.pointerId !== e.pointerId) return;
          if (
            !moved &&
            Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 4
          )
            return;
          if (!moved) history.checkpoint();
          moved = true;
          let dx = (p.clientX - e.clientX) / box.width;
          let dy = (p.clientY - e.clientY) / box.height;
          let rawX = Math.min(1 - o.w, Math.max(0, x + dx));
          let rawY = Math.min(1 - o.h, Math.max(0, y + dy));
          hideGuides();
          for (const mark of [0, (1 - o.w) / 2, 1 - o.w]) {
            if (Math.abs(rawX - mark) < 0.015) {
              rawX = mark;
              guideX.hidden = false;
              guideX.style.left = (mark + o.w / 2) * 100 + "%";
              if (mark === 0) guideX.style.left = "0%";
              if (mark === 1 - o.w) guideX.style.left = "100%";
            }
          }
          for (const mark of [0, (1 - o.h) / 2, 1 - o.h]) {
            if (Math.abs(rawY - mark) < 0.015) {
              rawY = mark;
              guideY.hidden = false;
              guideY.style.top = (mark + o.h / 2) * 100 + "%";
              if (mark === 0) guideY.style.top = "0%";
              if (mark === 1 - o.h) guideY.style.top = "100%";
            }
          }
          dx = rawX - x;
          dy = rawY - y;
          for (const orig of origins) {
            const target = s.objects[orig.idx];
            target.x = Math.min(1 - orig.w, Math.max(0, orig.x + dx));
            target.y = Math.min(1 - orig.h, Math.max(0, orig.y + dy));
            posFns[orig.idx]?.();
          }
        };
        el.onlostpointercapture = () => {
          el.onpointermove = null;
          hideGuides();
          if (moved) change();
        };
        el.onpointerup = (p) => {
          if (!moved && p.pointerId === e.pointerId) {
            hideGuides();
            if (e.shiftKey) {
              if (selectedObjs.has(i)) selectedObjs.delete(i);
              else selectedObjs.add(i);
              render();
              return;
            }
            selectedObjs.clear();
            selectedObjs.add(i);
            shape(i);
          }
        };
      };
    }
    if (d.master?.footer || d.master?.showNumbers) {
      const ft = document.createElement("div");
      ft.className = "slideMasterFooter";
      ft.style.color = s.ink || "#ffffff";
      ft.textContent = [
        d.master.footer,
        d.master.showNumbers ? index + 1 + " / " + d.slides.length : "",
      ]
        .filter(Boolean)
        .join("   ·   ");
      preview.append(ft);
    }
    if (s.drawing) {
      const layer = document.createElement("div");
      layer.className = "slideDrawing";
      layer.style.backgroundImage = "url(" + s.drawing.src + ")";
      preview.append(layer);
    }
    click("sketch", () => {
      const bg = preview.cloneNode(true);
      bg.querySelector(".slideDrawing")?.remove();
      drawInk({
        current: s.drawing,
        background: bg,
        color: "#ffcb48",
        title: "Рисунок на слайде",
        apply: (img) => modify(() => (s.drawing = img)),
      });
    });
    click("theme", () => {
      dialog(
        '<h3>Тема слайда</h3><label><input type="checkbox" id="whole"> Все слайды</label>' +
          SLIDE_THEMES.map(
            ([name, bg, fg], i) =>
              `<button style="background:${bg};color:${fg}" id="theme${i}">${name}</button>`,
          ).join(""),
      );
      SLIDE_THEMES.forEach(([, bg, fg], i) =>
        click("theme" + i, () => {
          const list = $("#whole").checked ? d.slides : [s];
          modal.close();
          modify(() =>
            list.forEach((o) => Object.assign(o, { ink: fg, color: bg })),
          );
        }),
      );
    });

    click("center", () => modify(() => (s.center = !s.center)));
    click("duplicate", () =>
      modify(() => d.slides.splice(++index, 0, structuredClone(s))),
    );
    click("add", () =>
      modify(() =>
        d.slides.splice(++index, 0, {
          title: "",
          body: "",
          color: s.color,
          layout: s.layout,
          center: s.center,
          family: s.family,
          ink: s.ink,
        }),
      ),
    );
    $("#delete").disabled = d.slides.length === 1;
    click("delete", () =>
      modify(() => {
        d.slides.splice(index, 1);
        index = Math.min(index, d.slides.length - 1);
        selectedObjs.clear();
      }),
    );
    for (const [id, n] of [
      ["prev", -1],
      ["next", 1],
    ]) {
      $("#" + id).disabled = !d.slides[index + n];
      click(id, () =>
        modify(() => {
          d.slides.splice(index, 1);
          index += n;
          d.slides.splice(index, 0, s);
        }),
      );
    }
    click("attach", () =>
      choose("image/*", false, async ([file]) => {
        const img = await photo(file);
        if (preview.isConnected) modify(() => (s.image = img));
      }),
    );
    if (s.image) click("removeImage", () => modify(() => delete s.image));
    function start(first) {
      playing = true;
      blackout = false;
      started = Date.now();
      selectedObjs.clear();
      if (first) index = 0;
      render();
    }
    click("show", () => start(true));
    for (const id of ["add", "shapes", "attach", "sketch", "theme", "show"]) {
      const b = $("#" + id);
      b.className = "big";
      b.title = b.getAttribute("aria-label");
      b.replaceChildren(
        b.firstChild,
        Object.assign(document.createElement("span"), { textContent: b.title }),
      );
    }
    slideRibbon(d, s, {
      modify,
      draw,
      start,
      shape,
      preview: () => animateSlide(preview, s),
      playing,
      openTable: () => editTable(null),
      openChart: () => editChart(null),
      openMaster: () => openSlideMaster(d, modify),
      openTimeline: () => openAnimTimeline(s, modify, () => animateSlide(preview, s)),
      groupSel,
      ungroupSel,
    });
    if (prevTab && prevTab !== "Главная") {
      const targetTab = [...document.querySelectorAll("[role=tab]")].find(
        (b) => b.textContent === prevTab,
      );
      targetTab?.click();
    }
    click("undo", history.undo);
    click("redo", history.redo);
    if (playing) {
      animateSlide(preview, s);
      if (s.seconds > 0)
        timer = setTimeout(() => {
          if (preview.isConnected) preview.onclick({ clientX: innerWidth });
        }, 1000 * s.seconds);
      preview.classList.add("big");
      preview.tabIndex = 0;
      preview.focus();
      const blackLayer = document.createElement("div");
      blackLayer.className = "slideBlackout";
      blackLayer.hidden = !blackout;
      preview.append(blackLayer);
      attachPresenterTools(preview, $(".deck"), {
        onToggleBlack: () => {
          blackout = !blackout;
          blackLayer.hidden = !blackout;
        },
        onExit: () => {
          playing = false;
          started = 0;
          blackout = false;
          render();
        },
      });
      const info = document.createElement("details");
      info.className = "presenter";
      info.onclick = (e) => e.stopPropagation();
      info.innerHTML =
        "<summary></summary><p>" +
        esc(s.notes) +
        "</p><small>Далее · " +
        esc(d.slides[index + 1]?.title || "Конец") +
        "</small>";
      $(".deck").append(info);
      const tick = () => {
        if (!info.isConnected) return;
        const elapsed = Math.floor((Date.now() - started) / 1000);
        info.querySelector("summary").textContent =
          index +
          1 +
          "/" +
          d.slides.length +
          " · " +
          Math.floor(elapsed / 60) +
          ":" +
          String(elapsed % 60).padStart(2, "0") +
          " · Заметки";
        setTimeout(tick, 1000);
      };
      tick();
      preview.onkeydown = (e) => {
        if (e.key === "Escape") {
          playing = false;
          started = 0;
          blackout = false;
          render();
        }
        if (["ArrowRight", " ", "ArrowLeft"].includes(e.key))
          preview.onclick({ clientX: e.key === "ArrowLeft" ? 0 : innerWidth });
      };
      preview.onclick = (e) => {
        const step = e.clientX < innerWidth / 4 ? -1 : 1;
        index = Math.max(0, index + step);
        if (index === d.slides.length) {
          index--;
          ((playing = false), (started = 0), (blackout = false));
        }
        render();
      };
    }
  }
  back(() => {
    if (playing) {
      ((playing = false), (started = 0), (blackout = false));
      render();
      return true;
    }
  });
  render();
  return {
    get current() {
      return index;
    },
    select(i) {
      index = i;
      selectedObjs.clear();
      render();
    },
  };
}
