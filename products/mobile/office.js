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
} from "./common";
import { blank, importOffice, cell, value, officeBlob } from "./formats";
const extensions = { doc: "docx", sheet: "xlsx", slides: "pptx" };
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
      const doc = await importOffice(file);
      await create(doc);
      if (/\.\w+x$/i.test(file.name))
        toast(
          "Импортирована копия текста или первого листа. Исходное оформление может отличаться.",
        );
    }),
  edit(d, change, back) {
    const work = $("#work");
    const ext = extensions[d.type];
    click("export", () => {
      dialog(
        '<button class="primary" id="file">Сохранить ' +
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
    if (d.type === "doc") {
      work.innerHTML =
        '<div id="print" style="display:none"></div><nav><button id="bold"><b>Ж</b></button><button id="italic"><i>К</i></button><select id="size" aria-label="Кегль">' +
        [10, 11, 12, 13, 14, 16, 18, 22, 28]
          .map((n) => "<option>" + n + "</option>")
          .join("") +
        '</select><select id="align" aria-label="Выравнивание"><option value="left">Слева</option><option value="center">По центру</option><option value="right">Справа</option></select></nav><textarea class="paper" aria-label="Текст" placeholder="Начните писать…"></textarea><small class="pad" id="stats"></small>';
      const area = $("textarea");
      area.value = d.text;
      function update() {
        for (const target of [area, $("#print")])
          Object.assign(target.style, {
            fontSize: d.size + "pt",
            fontWeight: d.bold ? "bold" : "normal",
            fontStyle: d.italic ? "italic" : "normal",
            textAlign: d.align,
          });
        for (const k of ["bold", "italic"])
          $("#" + k).classList.toggle("primary", d[k]);
        $("#stats").textContent =
          (d.text.match(/\S+/g) || []).length +
          " слов · " +
          d.text.length +
          " знаков";
        $("#print").textContent = d.text;
      }
      for (const k of ["bold", "italic"])
        click(k, () => {
          d[k] = !d[k];
          update();
          change();
        });
      for (const k of ["size", "align"]) {
        $("#" + k).value = d[k];
        $("#" + k).onchange = (e) => {
          d[k] = k === "size" ? +e.target.value : e.target.value;
          update();
          change();
        };
      }
      area.oninput = () => {
        d.text = area.value;
        update();
        change();
      };
      update();
    } else if (d.type === "sheet") {
      function grid() {
        const prev = $(".sheet");
        work.innerHTML =
          '<nav><button id="row">+ Строка</button><button id="col">+ Столбец</button><button id="sum">Формулы</button></nav><div class="sheet"><table><thead><tr><th></th>' +
          Array.from(
            { length: d.cols },
            (_, c) => "<th>" + cell(0, c)[0] + "</th>",
          ).join("") +
          "</tr></thead><tbody></tbody></table></div>";
        const tbl = $("tbody");
        for (let r = 0; r < d.rows; r++) {
          const row = tbl.insertRow();
          row.innerHTML = "<th>" + (r + 1) + "</th>";
          for (let c = 0; c < d.cols; c++) {
            const k = cell(r, c),
              i = document.createElement("input");
            i.setAttribute("aria-label", k);
            i.id = k;
            i.value = value(d.cells, k);
            i.onfocus = () => (i.value = d.cells[k] || "");
            i.oninput = () => {
              d.cells[k] = i.value;
              change();
            };
            i.onblur = () => {
              i.value = value(d.cells, k);
              for (const id in d.cells)
                if (d.cells[id].startsWith("="))
                  $("#" + id).value = value(d.cells, id);
            };
            row.insertCell().append(i);
          }
        }
        if (prev) $(".sheet").scrollTo(prev.scrollLeft, prev.scrollTop);
        click("row", () => {
          if (d.rows >= 500) return toast("До 500 строк");
          d.rows++;
          grid();
          change();
          $("#A" + d.rows).focus();
        });
        click("col", () => {
          if (d.cols >= 26) return toast("До 26 столбцов");
          d.cols++;
          grid();
          change();
          $("#" + cell(0, d.cols - 1)).focus();
        });
        click("sum", () =>
          dialog(
            "<p>Введите в ячейку формулу для нужного диапазона.</p><p>=SUM(A1:A5)<br>=AVERAGE(A1:A5)<br>=MIN(A1:B8)<br>=MAX(A1:B8)</p>",
          ),
        );
      }
      grid();
    } else {
      let index = 0,
        playing = false;
      function slide() {
        const s = d.slides[index];
        work.innerHTML =
          "<nav>" +
          button("add", "plus", "Добавить слайд") +
          button("show", "play", "Показ") +
          button("delete", "trash-2", "Удалить слайд") +
          '<input type="color" style="height:44px;width:58px;padding:6px" aria-label="Цвет фона" id="color" value="' +
          s.color +
          '"><small>' +
          (index + 1) +
          " / " +
          d.slides.length +
          '</small></nav><div class="pad page"><div class="slide"><strong></strong><span></span></div><p><input aria-label="Заголовок" id="caption" placeholder="Заголовок"></p><textarea rows="5" aria-label="Содержание" placeholder="Текст слайда"></textarea></div><nav class="tabs">' +
          d.slides
            .map(
              (_, n) =>
                '<button class="' +
                (n === index ? "active" : "") +
                '" id="s' +
                n +
                '">' +
                (n + 1) +
                "</button>",
            )
            .join("") +
          "</nav>";
        const preview = $(".slide");
        function draw() {
          preview.style.background = s.color;
          $(".slide strong").textContent = s.title;
          $(".slide span").textContent = s.body;
        }
        for (const [id, k] of [
          ["#caption", "title"],
          ["textarea", "body"],
          ["#color", "color"],
        ]) {
          $(id).value = s[k];
          $(id).oninput = (e) => {
            s[k] = e.target.value;
            draw();
            change();
          };
        }
        draw();
        icons();
        d.slides.forEach((_, n) =>
          click("s" + n, () => {
            index = n;
            slide();
          }),
        );
        $("#s" + index).scrollIntoView({ inline: "nearest" });
        click("add", () => {
          d.slides.splice(++index, 0, { title: "", body: "", color: s.color });
          slide();
          change();
        });
        click("delete", () => {
          if (d.slides.length === 1) return;
          d.slides.splice(index, 1);
          index = Math.min(index, d.slides.length - 1);
          slide();
          change();
        });
        click("show", () => {
          playing = true;
          index = 0;
          slide();
        });
        if (playing) {
          preview.classList.add("big");
          preview.onclick = () => {
            if (++index === d.slides.length) {
              index = 0;
              playing = false;
            }
            slide();
          };
        }
      }
      back(() => {
        if (playing) {
          playing = false;
          slide();
          return true;
        }
      });
      slide();
    }
  },
});
