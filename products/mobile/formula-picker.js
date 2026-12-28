import { categories, names } from "./function-catalog";
import { dialog, modal, $, click, toast } from "./common";
import { column, rc } from "./formulas";

const norm = (s) => s.trim().toUpperCase().replaceAll("Ё", "Е");
function search(q, group, prefix = false) {
  const needle = norm(q);
  return names
    .filter(
      ({ ru, en, group: g }) =>
        (!group || g === group) &&
        [ru, en].some((x) =>
          norm(x)[prefix ? "startsWith" : "includes"](needle),
        ),
    )
    .sort(
      (a, b) =>
        Number([b.ru, b.en].map(norm).includes(needle)) -
        Number([a.ru, a.en].map(norm).includes(needle)),
    );
}

export function formulaPicker(bar, table, selected) {
  const tips = document.createElement("div");
  tips.id = "formulaTips";
  bar.parentNode.after(tips);
  function insert(input, text, start, end, argument = "") {
    const name = text + "(";
    input.focus();
    input.setRangeText(name + argument + ")", start, end, "end");
    input.setSelectionRange(
      start + name.length,
      start + name.length + argument.length,
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
    tips.replaceChildren();
  }
  function suggest(e) {
    tips.replaceChildren();
    const input = e.target,
      cursor = input.selectionStart;
    if (
      !input.value?.startsWith("=") ||
      e.isComposing ||
      cursor !== input.selectionEnd
    )
      return;
    const part = input.value.slice(0, cursor);
    const token = part.match(
      /(?:^|[=(;,+*/^&<> -])([A-ZА-ЯЁ][А-ЯЁA-Z.0-9]*)$/i,
    )?.[1];
    if (
      !token ||
      part.split('"').length % 2 === 0 ||
      input.value[cursor] === "("
    )
      return;
    for (const { ru, en } of search(token, "", true).slice(0, 6)) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = ru === en ? en : ru + " · " + en;
      b.onpointerdown = (e) => {
        e.preventDefault();
        insert(
          input,
          /[а-яё]/i.test(token) ? ru : en,
          cursor - token.length,
          cursor,
        );
      };
      tips.append(b);
    }
  }
  for (const host of [bar, table]) {
    host.addEventListener("input", suggest);
    host.addEventListener("focusout", () => tips.replaceChildren());
    host.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && tips.children.length) {
        e.preventDefault();
        tips.firstChild.dispatchEvent(new PointerEvent("pointerdown"));
      } else if (
        ["ArrowLeft", "ArrowRight", "Escape", "Home", "End"].includes(e.key)
      )
        tips.replaceChildren();
    });
  }
  function open(group = "") {
    if (bar.readOnly) return toast("Лист защищён");
    const addr = selected();
    dialog(
      "<h3>Функции · " +
        addr +
        '</h3><input id="searchFn" type="search" aria-label="Найти функцию" placeholder="СУММ, SUM…"><select id="categoryFn" aria-label="Категория"><option value="">Все категории</option>' +
        categories.map((x) => "<option>" + x + "</option>").join("") +
        '</select><small id="fnCount"></small><div id="catalogFn"></div><p>Пример · =СУММ(A1:A5)</p>',
    );
    const list = $("#catalogFn"),
      query = $("#searchFn"),
      category = $("#categoryFn");
    category.value = group;
    function draw() {
      list.replaceChildren();
      const result = search(query.value, category.value);
      $("#fnCount").textContent = result.length
        ? "Найдено · " + result.length
        : "Нет совпадений";
      for (const { ru, en, group } of result) {
        const b = document.createElement("button");
        b.id = "fn" + en;
        b.innerHTML =
          "<strong>" +
          ru +
          "</strong><span>" +
          en +
          "</span><small>" +
          group +
          "</small>";
        b.onclick = () => {
          modal.close();
          const [end, colIdx] = rc(addr),
            col = column(colIdx);
          const arg =
            end > 0 &&
            ["SUM", "AVERAGE", "MIN", "MAX", "COUNT", "PRODUCT"].includes(en)
              ? col + "1:" + col + end
              : "";
          bar.value = "=";
          insert(bar, ru, 1, 1, arg);
        };
        list.append(b);
      }
      list.scrollTop = 0;
    }
    query.oninput = category.onchange = draw;
    draw();
  }
  click("sum", () => open());
  click("insertFn", () => open());
  return open;
}
