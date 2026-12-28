import { slideRibbon } from "./slide-ribbon";
import { animateSlide, drawSlide } from "./slide-layout";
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
    started = 0;
  const history = historyFor(
    () => ({ slides: structuredClone(d.slides), index }),
    (prev) => {
      d.slides = prev.slides;
      index = prev.index;
      render();
      change();
    },
    10,
  );
  function render() {
    clearTimeout(timer);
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
            '"><small>' +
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
      '<input id="caption" aria-label="Заголовок" placeholder="Заголовок"><textarea id="body" rows="4" aria-label="Содержание" placeholder="Текст слайда"></textarea><textarea id="notes" aria-label="Заметки докладчика" placeholder="Заметки докладчика"></textarea></div></div></div>';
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
    const modify = (fn, rebuild = true) => {
      history.checkpoint();
      fn();
      if (rebuild) render();
      change();
    };
    d.slides.forEach((_, n) =>
      click("s" + n, () => {
        index = n;
        render();
      }),
    );
    $("#s" + index).scrollIntoView({ inline: "nearest", block: "nearest" });
    function shape(index, kind = "rect") {
      const item = s.objects?.[index] || {
        x: 0.18,
        y: 0.58,
        w: 0.4,
        h: 0.22,
        type: kind,
        color: "#38bd9a",
        text: "",
      };
      dialog(`<h3>Объект</h3>
        <select id="shapeType"><option value="rect">Прямоугольник</option><option value="ellipse">Овал</option><option value="roundRect">Скруглённый</option><option value="triangle">Треугольник</option><option value="diamond">Ромб</option><option value="rightArrow">Стрелка</option><option value="label">Текст</option></select>
        <input id="shapeText" maxlength="120" value="${esc(item.text)}" placeholder="Подпись">
        <label>Цвет<input id="shapeColor" type="color" value="${item.color}"></label>
        <label>Поворот<input type="range" id="turn" min="-180" max="180" value="${item.rotation || 0}"></label>
        <label>Непрозрачность<input type="range" id="alpha" min=".05" max="1" step=".05" value="${item.alpha ?? 1}"></label>
        <label>Ширина<input id="shapeW" type="range" step=".01" min=".1" max="1" value="${item.w}"></label>
        <label>Высота<input id="shapeH" type="range" step=".01" min=".08" max="1" value="${item.h}"></label>
        <button class="primary" id="place">Готово</button>${index != null ? '<button id="copyShape">Дублировать</button><button id="lower">На задний план</button><button id="raise">На передний план</button><button id="removeShape">Удалить объект</button>' : ""}
        <small>Перетащите объект на слайде. Коснитесь для редактирования.</small>`);
      $("#shapeType").value = item.type;
      click("place", () => {
        const w = +$("#shapeW").value,
          h = +$("#shapeH").value;
        const next = {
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
          s.objects[index ?? s.objects.length] = next;
        });
      });
      if (index != null)
        for (const key of ["removeShape", "raise", "lower", "copyShape"])
          click(key, () => {
            modal.close();
            modify(() => {
              if (key === "copyShape")
                return s.objects.push({
                  ...item,
                  x: Math.min(1 - item.w, item.x + 0.04),
                  y: Math.min(1 - item.h, item.y + 0.04),
                });
              s.objects.splice(index, 1);
              if (key === "lower") s.objects.unshift(item);
              if (key === "raise") s.objects.push(item);
            });
          });
    }
    click("shapes", () => shape());
    for (const [i, o] of (s.objects || []).entries()) {
      const el = document.createElement("div");
      el.className = "slideObject";
      el.dataset.shape = o.type;
      el.textContent = o.text;
      const position = () =>
        Object.assign(el.style, {
          transform: "rotate(" + (o.rotation || 0) + "deg)",
          opacity: o.alpha ?? 1,
          top: o.y * 100 + "%",
          left: o.x * 100 + "%",
          width: o.w * 100 + "%",
          height: o.h * 100 + "%",
          background: o.type === "label" ? "transparent" : o.color,
          color: o.type === "label" ? o.color : "white",
          borderRadius:
            o.type === "ellipse" ? "50%" : o.type === "roundRect" ? "12%" : "0",
        });
      position();
      preview.append(el);
      if (playing) continue;
      el.onpointerdown = (e) => {
        if (!e.isPrimary) return;
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const box = preview.getBoundingClientRect(),
          x = o.x,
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
          o.x = Math.min(
            1 - o.w,
            Math.max(0, x + (p.clientX - e.clientX) / box.width),
          );
          o.y = Math.min(
            1 - o.h,
            Math.max(0, y + (p.clientY - e.clientY) / box.height),
          );
          for (const [key, length] of [
            ["x", o.w],
            ["y", o.h],
          ]) {
            for (const mark of [0, (1 - length) / 2, 1 - length])
              if (Math.abs(o[key] - mark) < 0.012) o[key] = mark;
          }
          position();
        };
        el.onlostpointercapture = () => {
          el.onpointermove = null;
          if (moved) change();
        };
        el.onpointerup = (p) => {
          if (!moved && p.pointerId === e.pointerId) shape(i);
        };
      };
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
      const themes = [
        ["Мята", "#cef4db", "#143d36"],
        ["Лён", "#f4ead2", "#562b19"],
        ["Лаванда", "#e0dbff", "#282250"],
        ["Графит", "#202225", "#ffdf8f"],
        ["Ночь", "#162139", "#fafaff"],
        ["Бумага", "#fffefa", "#182640"],
        ["Океан", "#056572", "#f3faff"],
        ["Коралл", "#ffd0bf", "#552126"],
      ];
      dialog(
        '<h3>Тема слайда</h3><label><input type="checkbox" id="whole"> Все слайды</label>' +
          themes
            .map(
              ([name, bg, fg], i) =>
                `<button style="background:${bg};color:${fg}" id="theme${i}">${name}</button>`,
            )
            .join(""),
      );
      themes.forEach(([, bg, fg], i) =>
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
      started = Date.now();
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
    });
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
      const info = document.createElement("details");
      info.className = "presenter";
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
          ((playing = false), (started = 0));
        }
        render();
      };
    }
  }
  back(() => {
    if (playing) {
      ((playing = false), (started = 0));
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
      render();
    },
  };
}
