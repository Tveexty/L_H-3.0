// Keep the native range as the single source of truth for step, clamping,
// undo and commit. A partial numeric edit ("-", "0.") can stay in the field.
export function exactValue(
  range,
  name = range.parentElement.textContent.trim(),
) {
  const field = document.createElement("input");
  field.type = "number";
  field.className = "exactValue";
  field.id = range.id + "-number";
  field.setAttribute("aria-label", name + " · значение");
  field.min = range.min;
  field.max = range.max;
  field.step = range.step || "1";
  range.after(field);
  const sync = () => (field.value = range.value);
  sync();
  range.addEventListener("input", () => {
    if (document.activeElement !== field) sync();
  });
  let pending = false;
  function input() {
    if (!Number.isFinite(field.valueAsNumber)) return;
    if (!pending) range.onpointerdown?.();
    pending = true;
    range.value = field.value;
    range.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function finish() {
    if (pending) range.dispatchEvent(new Event("change", { bubbles: true }));
    pending = false;
    sync();
  }
  field.oninput = input;
  field.onchange = field.onblur = finish;
  field.onkeydown = (e) => {
    if (e.key === "Enter") field.blur();
  };
  return field;
}
