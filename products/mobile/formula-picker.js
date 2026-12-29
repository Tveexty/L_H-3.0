import {
  categories,
  extraAliases,
  extraCategory,
  extraNames,
  aliases,
  names,
  signatures,
} from "./function-catalog";
import { dialog, modal, $, click, toast } from "./common";
import { column, rc } from "./formulas";

const allNames = [...names, ...extraNames];
const allAliases = { ...aliases, ...extraAliases };
const norm = (s) => s.trim().toUpperCase().replaceAll("Ё", "Е");
function search(q, group, prefix = false, includeExtra = true) {
  const needle = norm(q);
  const pool =
    group === extraCategory
      ? extraNames
      : !group && !needle && !includeExtra
        ? names
        : group
          ? names
          : allNames;
  return pool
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
function activeCallSignature(beforeCursor) {
  let depth = 0,
    inQ = false;
  for (let i = beforeCursor.length - 1; i >= 0; i--) {
    const ch = beforeCursor[i];
    if (ch === '"') inQ = !inQ;
    if (inQ) continue;
    if (ch === ")") depth++;
    else if (ch === "(") {
      if (depth === 0) {
        const m = beforeCursor
          .slice(0, i)
          .match(/([A-ZА-ЯЁ_][A-ZА-ЯЁ_.0-9]*)$/i);
        if (!m) return null;
        const raw = norm(m[1]);
        const en = allAliases[raw] || raw;
        return signatures[en] || null;
      }
      depth--;
    }
  }
  return null;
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
    const sig = activeCallSignature(part);
    if (sig) {
      const hint = document.createElement("span");
      hint.className = "fnHint";
      hint.textContent = sig;
      tips.append(hint);
    }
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
    host.addEventListener("click", suggest);
    host.addEventListener("focusout", () => tips.replaceChildren());
    host.addEventListener("keydown", (e) => {
      const firstBtn = tips.querySelector("button");
      if (e.key === "Tab" && firstBtn) {
        e.preventDefault();
        firstBtn.dispatchEvent(new PointerEvent("pointerdown"));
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
        '</h3><input id="searchFn" type="search" aria-label="Найти функцию" placeholder="СУММ, SUM, ПРОСМОТРХ…"><select id="categoryFn" aria-label="Категория"><option value="">Все категории</option>' +
        [...categories, extraCategory]
          .map((x) => "<option>" + x + "</option>")
          .join("") +
        '</select><small id="fnCount"></small><div id="catalogFn"></div><p>Пример · =СУММ(A1:A5)</p>',
    );
    const list = $("#catalogFn"),
      query = $("#searchFn"),
      category = $("#categoryFn");
    category.value = group;
    function draw() {
      list.replaceChildren();
      const result = search(query.value, category.value, false, false);
      $("#fnCount").textContent = result.length
        ? "Найдено · " + result.length
        : "Нет совпадений";
      for (const { ru, en, group } of result) {
        const b = document.createElement("button");
        b.id = "fn" + en;
        const sig = signatures[en];
        b.innerHTML =
          "<strong>" +
          ru +
          "</strong><span>" +
          en +
          "</span><small>" +
          (sig ? group + " · " + sig : group) +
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
