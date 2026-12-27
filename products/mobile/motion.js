// Motion and subtitle positions use source seconds. Splitting and changing
// playback speed preserve the original placement of a keyframe.
export function motionAt(c, at) {
  const points = c.keys || [];
  if (!points.length)
    return { x: c.panX || 0, y: c.panY || 0, zoom: c.zoom || 1 };
  const right = points.findIndex((k) => k.at >= at);
  if (right === -1) return points.at(-1);
  if (!right) return points[0];
  const a = points[right - 1],
    b = points[right];
  let t = (at - a.at) / (b.at - a.at);
  if (c.smooth) t = t * t * (3 - 2 * t);
  const tween = (key) => a[key] + (b[key] - a[key]) * t;
  return { x: tween("x"), y: tween("y"), zoom: tween("zoom") };
}

export function setMotion(c, at, patch) {
  const next = { ...motionAt(c, at), at, ...patch };
  c.keys = [
    ...(c.keys || []).filter((k) => Math.abs(k.at - at) > 0.015),
    next,
  ].sort((a, b) => a.at - b.at);
}

export function envelope(seconds, length, fadeIn, fadeOut) {
  return Math.max(
    0,
    Math.min(
      1,
      fadeIn ? seconds / fadeIn : 1,
      fadeOut ? (length - seconds) / fadeOut : 1,
    ),
  );
}

export function captions(g, c, at) {
  const { width, height } = g.canvas;
  for (const layer of c.titles || []) {
    if (at < layer.from || at >= layer.to) continue;
    const size = Math.round(Math.min(width, height) * layer.size);
    const lines = layer.text.split("\n");
    const span = width * Math.min(layer.x, 1 - layer.x) * 1.9;
    g.save();
    g.font = "bold " + size + "px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.translate(layer.x * width, layer.y * height);
    for (let i = 0; i < lines.length; i++) {
      const y = (i - (lines.length - 1) / 2) * size * 1.25;
      if (layer.box) {
        const w = Math.min(span, g.measureText(lines[i]).width) + size * 0.6;
        g.fillStyle = "#080913c9";
        g.fillRect(-w / 2, y - size * 0.64, w, size * 1.28);
      }
      g.fillStyle = layer.color;
      g.fillText(lines[i], 0, y, span);
    }
    g.restore();
  }
}
