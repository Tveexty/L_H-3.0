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
export function diffHunks(before = [], after = [], meta = {}) {
  const author = meta.author || "Luma Office";
  const date = meta.date || new Date().toISOString();
  const hunks = [];
  const maxLen = Math.max(before.length, after.length);
  for (let i = 0; i < maxLen; i++) {
    const a = before[i];
    const b = after[i];
    const ta = a ? text(a) : "";
    const tb = b ? text(b) : "";
    if (!a && b && tb) {
      hunks.push({
        id: "h_" + i,
        blockIndex: i,
        type: "insert",
        deleted: "",
        inserted: tb,
        author,
        date,
      });
    } else if (a && !b && ta) {
      hunks.push({
        id: "h_" + i,
        blockIndex: i,
        type: "delete",
        deleted: ta,
        inserted: "",
        author,
        date,
      });
    } else if (a && b && ta !== tb) {
      let left = 0,
        r = 0;
      while (left < ta.length && left < tb.length && ta[left] === tb[left])
        left++;
      if (left && /[\uD800-\uDBFF]/.test(ta[left - 1])) left--;
      while (
        r < Math.min(ta.length, tb.length) - left &&
        ta.at(-1 - r) === tb.at(-1 - r)
      )
        r++;
      if (r && /[\uDC00-\uDFFF]/.test(ta.at(-r))) r--;
      const del = ta.slice(left, ta.length - r);
      const ins = tb.slice(left, tb.length - r);
      hunks.push({
        id: "h_" + i,
        blockIndex: i,
        type: del && ins ? "replace" : ins ? "insert" : "delete",
        deleted: del,
        inserted: ins,
        author,
        date,
      });
    }
  }
  return hunks;
}
export function applyHunkDecision(before = [], after = [], hunk, decision) {
  const nextBefore = structuredClone(before);
  const nextAfter = structuredClone(after);
  const idx = hunk.blockIndex;
  if (decision === "accept") {
    if (idx < nextAfter.length) {
      if (idx < nextBefore.length) nextBefore[idx] = structuredClone(nextAfter[idx]);
      else nextBefore.splice(idx, 0, structuredClone(nextAfter[idx]));
    } else if (idx < nextBefore.length) {
      nextBefore.splice(idx, 1);
    }
  } else if (decision === "reject") {
    if (idx < nextBefore.length) {
      if (idx < nextAfter.length) nextAfter[idx] = structuredClone(nextBefore[idx]);
      else nextAfter.splice(idx, 0, structuredClone(nextBefore[idx]));
    } else if (idx < nextAfter.length) {
      nextAfter.splice(idx, 1);
    }
  }
  return { before: nextBefore, after: nextAfter };
}

