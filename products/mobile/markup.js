// A small declarative subset. Never attach project markup to the WebView.
// All geometry uses a 640 × 160 design surface, with time measured in [0,1].
export const example =
  '<div style="background:#101729;color:#ffffff;border-radius:18px"><svg><path fill="#6be8bf" d="M28 40 L88 80 L28 120 Z"/></svg><span style="font-size:42px;font-weight:bold;left:110px;top:80px">{{text}}</span></div>';
const allowed = new Set(["div", "span", "svg", "path"]);
const attributes = new Set(["style", "fill", "d", "data-motion"]);
const colors = ["background", "background-color", "color"];
function parseStyle(s) {
  const result = {};
  for (const item of s.split(";")) {
    if (!item.trim()) continue;
    const [k, v, extra] = item.split(":").map((x) => x.trim());
    if (extra || !v) throw Error("Проверьте CSS");
    if (colors.includes(k) && /^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(v))
      result[k] = v;
    else if (
      ["font-size", "left", "top", "border-radius"].includes(k) &&
      /^-?[0-9]{1,3}px$/.test(v)
    )
      result[k] = parseFloat(v);
    else if (k === "font-weight" && ["bold", "normal"].includes(v))
      result[k] = v;
    else throw Error("Проверьте свойство " + k);
  }
  return result;
}
export function parseBlock(source) {
  if (
    typeof source !== "string" ||
    source.length > 8192 ||
    /<!|<\?|&/.test(source)
  )
    throw Error("Проверьте разметку блока");
  const root = new DOMParser().parseFromString(
    source,
    "application/xml",
  ).documentElement;
  const nodes = [root, ...root.querySelectorAll("*")];
  if (root.tagName !== "div" || nodes.length > 48)
    throw Error("Нужен блок div, до 48 элементов");
  return nodes.map((node) => {
    const type = node.tagName;
    if (
      !allowed.has(type) ||
      [...node.attributes].some((a) => !attributes.has(a.name))
    )
      throw Error("Разрешены div, span, svg и path");
    const style = parseStyle(node.getAttribute("style") || ""),
      path = node.getAttribute("d"),
      fill = node.getAttribute("fill");
    if (fill && !/^#[a-f0-9]{6}$/i.test(fill))
      throw Error("Цвет SVG в формате #RRGGBB");
    if (
      type === "path" &&
      !/^[Mm][\s\d.,AaCcEeHhLlMmQqSsTtVvZz+-]+$/.test(path)
    )
      throw Error("Проверьте SVG path");
    return {
      type,
      style,
      fill,
      path: path ? new Path2D(path) : null,
      text: node.textContent,
      effect: node.getAttribute("data-motion"),
    };
  });
}
const parsed = new WeakMap();
export function drawBlock(g, l, size, span, enter, p) {
  let block = parsed.get(l);
  if (!block || block.source !== l.markup) {
    block = { source: l.markup, nodes: parseBlock(l.markup) };
    parsed.set(l, block);
  }
  const scale = Math.min(span / 640, size / 45);
  g.scale(scale, scale);
  g.translate(-320, -80 + (1 - enter) * 80);
  const base = block.nodes[0].style;
  for (const item of block.nodes) {
    const { type, style, fill, path, text, effect } = item;
    g.save();
    if (effect === "slide") g.translate((enter - 1) * 100, 0);
    if (effect === "grow") g.scale(enter, 1);
    if (effect === "fade") g.globalAlpha *= p;
    if (type === "div") {
      g.fillStyle =
        style.background || style["background-color"] || l.bg || "#192031";
      g.beginPath();
      if (g.roundRect)
        g.roundRect(0, 0, 640, 160, Math.max(0, style["border-radius"] || 0));
      else g.rect(0, 0, 640, 160);
      g.fill();
    }
    if (type === "path") {
      g.fillStyle = fill || l.accent;
      g.fill(path);
    }
    if (type === "span") {
      const x = style.left ?? 20;
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.fillStyle = style.color || base.color || l.color;
      g.font =
        (style["font-weight"] || "normal") +
        " " +
        Math.max(1, style["font-size"] || 36) +
        "px " +
        (l.font || "sans-serif");
      g.fillText(
        text.replaceAll("{{text}}", () => l.text),
        x,
        style.top ?? 80,
        Math.max(1, 620 - x),
      );
    }
    g.restore();
  }
}
