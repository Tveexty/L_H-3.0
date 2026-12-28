const compositing = {
  normal: "source-over",
  screen: "screen",
  multiply: "multiply",
  softlight: "soft-light",
  addition: "lighter",
  overlay: "overlay",
};
const scratch = new WeakMap();
export function drawLayers(g, layers, time) {
  const { width: w, height: h } = g.canvas;
  for (const { video: v, layer: l } of layers) {
    if (v.readyState < 2 || time < l.origin || time - l.origin >= v.duration)
      continue;
    const scale = l.size * Math.min(w / v.videoWidth, h / v.videoHeight),
      a = Math.max(2, Math.round(scale * v.videoWidth)),
      b = Math.max(2, Math.round(scale * v.videoHeight));
    let src = v;
    if (l.keyColor || l.mask !== "none") {
      let tmp = scratch.get(v);
      if (!tmp) {
        tmp = document.createElement("canvas");
        scratch.set(v, tmp);
      }
      if (tmp.width !== a || tmp.height !== b) {
        tmp.width = a;
        tmp.height = b;
      }
      const ctx = tmp.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, a, b);
      const image = ctx.getImageData(0, 0, a, b),
        p = image.data,
        key = parseInt(l.keyColor?.slice(1), 16),
        red = key >> 16,
        green = (key >> 8) & 255,
        blue = key & 255;
      const k = 2 / Math.min(a, b),
        feather = Math.max(0.0001, l.feather || 0);
      for (let j = 0; j < b; j++)
        for (let i = 0; i < a; i++) {
          const n = 4 * (j * a + i);
          if (
            l.keyColor &&
            (p[n] - red) ** 2 +
              (p[n + 1] - green) ** 2 +
              (p[n + 2] - blue) ** 2 <
              3 * (255 * l.threshold) ** 2
          ) {
            p[n + 3] = 0;
            continue;
          }
          if (l.mask === "none") continue;
          const dist =
            l.mask === "circle"
              ? 0.9 - k * Math.hypot(i - a / 2, j - b / 2)
              : l.mask === "line"
                ? (2 * i) / a - 1
                : 0.86 -
                  Math.max(
                    Math.abs((2 * i) / a - 1),
                    Math.abs((2 * j) / b - 1),
                  );
          p[n + 3] =
            255 *
            Math.min(1, Math.max(0, 0.5 + (l.invert ? -dist : dist) / feather));
        }
      ctx.putImageData(image, 0, 0);
      src = tmp;
    }
    g.save();
    g.globalCompositeOperation = compositing[l.blend] || "source-over";
    g.globalAlpha = l.alpha;
    g.drawImage(src, (w - a) * l.x, (h - b) * l.y, a, b);
    g.restore();
  }
}
