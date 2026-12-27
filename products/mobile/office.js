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
const extensions = { doc: "docx", sheet: "xlsx", slides: "pptx" };
let dispose;
library({
  title: "Office Suite",
  accent: "#a8beff",
  types: [
    ["Документ", "file-text", blank.doc],
    ["Таблица", "table-2", blank.sheet],
    ["Слайды", "gallery-horizontal-end", blank.slides],
  ],
  open: (create) =>
    choose("*/*", false, async ([file]) => {
      await create(await importOffice(file));
      if (/\.\w+x$/i.test(file.name))
        toast(
          "Открыта копия. Часть оформления, изображений и формул может не перенестись.",
        );
    }),
  leave: () => dispose?.(),
  edit(d, change, back) {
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
      click("file", async () => {
        modal.close();
        await save(d.title + "." + ext, await officeBlob(d));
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
    if (d.type === "slides") slides(d, change, back);
  },
});
function slides(d, change, back) {
  let index = 0,
    playing = false;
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
    const s = d.slides[index];
    $("#work").innerHTML =
      '<nav class="ribbon">' +
      button("add", "plus", "Добавить слайд") +
      button("show", "play", "Показ", true) +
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
    const modify = (fn) => {
      history.checkpoint();
      fn();
      render();
      change();
    };
    d.slides.forEach((_, n) =>
      click("s" + n, () => {
        index = n;
        render();
      }),
    );
    $("#s" + index).scrollIntoView({ inline: "nearest", block: "nearest" });
    click("undo", history.undo);
    click("redo", history.redo);
    click("center", () => modify(() => (s.center = !s.center)));
    click("duplicate", () =>
      modify(() => d.slides.splice(++index, 0, { ...s })),
    );
    click("add", () =>
      modify(() =>
        d.slides.splice(++index, 0, {
          title: "",
          body: "",
          color: s.color,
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
    click("show", () => {
      playing = true;
      index = 0;
      render();
    });
    if (playing) {
      preview.classList.add("big");
      preview.onclick = (e) => {
        const step = e.clientX < innerWidth / 4 ? -1 : 1;
        index = Math.max(0, index + step);
        if (index === d.slides.length) {
          index--;
          playing = false;
        }
        render();
      };
    }
  }
  back(() => {
    if (playing) {
      playing = false;
      render();
      return true;
    }
  });
  render();
}
