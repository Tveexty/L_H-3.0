// Keep a single baseline in the draft. Export tracked inline text without
// changing the live TipTap tree or splitting UTF-16 surrogate pairs.
function simple(p) {
  return (
    ["paragraph", "heading"].includes(p?.type) &&
    (p.content || []).every(
      (t) =>
        t.type === "text" &&
        !t.marks?.some((m) => m.attrs?.vertical === "super"),
    )
  );
}
const text = (p) => (p?.content || []).map((t) => t.text).join("");
function slice(p, from, to, revision) {
  const runs = [];
  let pos = 0;
  for (const t of p?.content || []) {
    const a = Math.max(0, from - pos),
      b = Math.min(t.text.length, to - pos);
    if (b > a) runs.push({ ...t, text: t.text.slice(a, b), revision });
    pos += t.text.length;
  }
  return runs;
}
function edit(old, now) {
  const a = text(old),
    b = text(now);
  if (a === b) return now;
  let left = 0,
    r = 0;
  while (left < a.length && left < b.length && a[left] === b[left]) left++;
  if (left && /[\uD800-\uDBFF]/.test(a[left - 1])) left--;
  while (
    r < Math.min(a.length, b.length) - left &&
    a.at(-1 - r) === b.at(-1 - r)
  )
    r++;
  if (r && /[\uDC00-\uDFFF]/.test(a.at(-r))) r--;
  return {
    ...now,
    content: [
      ...slice(now, 0, left),
      ...slice(old, left, a.length - r, "delete"),
      ...slice(now, left, b.length - r, "insert"),
      ...slice(now, b.length - r, b.length),
    ],
  };
}
export function revisions(before, after) {
  if (!before) return after;
  let tail = 0;
  while (tail < Math.min(before.length, after.length)) {
    const a = before.at(-1 - tail),
      b = after.at(-1 - tail);
    if (!simple(a) || !simple(b) || text(a) !== text(b)) break;
    tail++;
  }
  const n = after.length - tail,
    m = before.length - tail,
    out = [];
  for (let i = 0; i < n; i++) {
    const old = i < m ? before[i] : null;
    const now = after[i];
    out.push(simple(now) && (!old || simple(old)) ? edit(old, now) : now);
  }
  for (let i = n; i < m; i++) {
    const old = before[i];
    if (simple(old) && text(old)) out.push(edit(old, { ...old, content: [] }));
  }
  return out.concat(after.slice(n));
}
