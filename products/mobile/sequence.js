// The renderer and older readers consume a flat timeline. Each leaf carries
// its path, so cuts, trims and independent edits never require re-encoding.
export function copyClip(clip) {
  function copy(value) {
    if (!value || typeof value !== "object" || value instanceof Blob)
      return value;
    if (Array.isArray(value)) return value.map(copy);
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, k === "lut" ? v : copy(v)]),
    );
  }
  return copy(clip);
}

export function validPaths(clips) {
  const seen = new Set();
  let last = [];
  for (const clip of clips) {
    const path = clip.groups ?? [];
    if (!Array.isArray(path) || path.length > 32) return false;
    for (const [i, group] of path.entries()) {
      if (
        !group ||
        typeof group.key !== "string" ||
        !group.key ||
        group.key.length > 64 ||
        typeof group.name !== "string" ||
        !group.name.trim() ||
        group.name.length > 64
      )
        return false;
      if (last[i]?.key === group.key) {
        if (
          last[i].name !== group.name ||
          last[i - 1]?.key !== path[i - 1]?.key
        )
          return false;
      } else {
        if (seen.has(group.key)) return false;
        seen.add(group.key);
      }
    }
    last = path;
  }
  return true;
}

export function siblings(clips, index, depth) {
  const parent = clips[index].groups?.[depth - 1]?.key;
  let start = index;
  while (
    start > 0 &&
    (!parent || clips[start - 1].groups?.[depth - 1]?.key === parent)
  )
    start--;
  const units = [];
  while (
    start < clips.length &&
    (!parent || clips[start].groups?.[depth - 1]?.key === parent)
  ) {
    const group = clips[start].groups?.[depth];
    let end = start + 1;
    while (group && clips[end]?.groups?.[depth]?.key === group.key) end++;
    units.push({ start, end, group });
    start = end;
  }
  const at = units.findIndex((u) => index >= u.start && index < u.end);
  return { units, at };
}

export function nest(
  clips,
  index,
  depth,
  count,
  name,
  key = crypto.randomUUID(),
) {
  const { units, at } = siblings(clips, index, depth);
  if (
    !Number.isInteger(count) ||
    count < 2 ||
    at + count > units.length ||
    !name.trim() ||
    name.length > 64
  )
    throw Error("Укажите название и выберите хотя бы два фрагмента");
  const leaves = clips.slice(units[at].start, units[at + count - 1].end);
  if (leaves.some((c) => c.groups?.length >= 32))
    throw Error("Максимальная глубина вложения 32");
  for (const c of leaves) {
    const path = [...(c.groups || [])];
    path.splice(depth, 0, { key, name: name.trim() });
    c.groups = path;
  }
}

export function dissolve(clips, index, depth) {
  const { units, at } = siblings(clips, index, depth);
  const { start, end, group } = units[at];
  if (!group) return;
  for (const c of clips.slice(start, end))
    c.groups = c.groups.filter((_, i) => i !== depth);
}

export function moveUnit(clips, index, depth, step) {
  const { units, at } = siblings(clips, index, depth);
  const { start, end } = units[at],
    target = units[at + step];
  if (!target) return index;
  const output = step < 0 ? target.start : target.end - (end - start);
  const moving = clips.splice(start, end - start);
  clips.splice(output, 0, ...moving);
  return index + output - start;
}

// Use short constant-rate intervals for the same source/time mapping in
// the editor, the subtitle exporter and the FFmpeg atempo chain.
export function rampSections(c, speeds, smooth = false) {
  if (
    !speeds.length ||
    speeds.length > 20 ||
    speeds.some((x) => !Number.isFinite(x) || x < 0.5 || x > 3)
  )
    throw Error("Задайте до 20 скоростей от 0.5 до 3");
  const length = c.end - c.start;
  const count =
    smooth && speeds.length > 1
      ? Math.min(20, Math.floor(length / 0.15))
      : speeds.length;
  if (count < speeds.length || length / count < 0.1)
    throw Error("Слишком короткие участки");
  return Array.from({ length: count }, (_, i) => {
    const p = count === 1 ? 0 : (i * (speeds.length - 1)) / (count - 1),
      j = Math.floor(p),
      t = p - j;
    const speed = smooth
      ? speeds[j] +
        ((speeds[j + 1] ?? speeds[j]) - speeds[j]) * t * t * (3 - 2 * t)
      : speeds[i];
    const start = c.start + (i * length) / count;
    const end = i === count - 1 ? c.end : c.start + ((i + 1) * length) / count;
    const base = copyClip(c);
    if (i > 0) delete base.freezeAt;
    if (i > 0 && i < count - 1) delete base.fade;
    delete base.reverse;
    if (base.titles?.length)
      base.titles = base.titles
        .filter((x) => x.to > start && x.from < end)
        .map((x) => ({
          ...x,
          from: Math.max(start, x.from),
          to: Math.min(end, x.to),
        }));
    if (base.keys?.length)
      base.keys = base.keys.filter((k) => k.at >= start && k.at <= end);
    return {
      ...base,
      start,
      end,
      speed: +speed.toFixed(3),
      transition: i ? "none" : c.transition,
      audioIn: i ? 0 : c.audioIn,
      audioOut: i === count - 1 ? c.audioOut : 0,
      ...(i === count - 1 && c.reverse ? { reverse: c.reverse } : {}),
      ...(i === 0 && c.fade ? { fade: c.fade } : {}),
    };
  });
}
