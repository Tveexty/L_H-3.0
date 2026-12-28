// Rectangles are measured in inches on a 16:9 PowerPoint canvas.
export const layouts = {
  standard: "Заголовок и текст",
  cover: "Обложка",
  split: "Две колонки",
  left: "Фото слева",
  bottom: "Нижний заголовок",
};
export function boxes(s) {
  const title = [0.8, 0.55, 11.73, 1.45],
    body = [0.8, 2.28, s.image ? 5.65 : 11.73, 4.54],
    photo = [6.8, 2.28, 5.73, 4.54];
  switch (s.layout) {
    case "cover":
      return [
        [0.85, 1.75, s.image ? 5.6 : 11.63, 2.15],
        [0.85, 4.05, s.image ? 5.6 : 11.63, 2.6],
        [6.9, 0.55, 5.8, 6.4],
      ];
    case "split":
      return [
        [0.75, 1.3, 5.5, 4.8],
        [6.8, 0.84, 5.75, s.image ? 2.6 : 5.8],
        [6.8, 3.6, 5.75, 3.15],
      ];
    case "left":
      return [
        [6.88, 0.74, 5.75, 1.8],
        [6.88, 2.7, 5.75, 4.1],
        [0.4, 0.4, 6, 6.7],
      ];
    case "bottom":
      return [
        [0.8, 5.24, 11.73, 1.65],
        [0.8, 0.68, s.image ? 5.65 : 11.73, 4.3],
        [6.8, 0.68, 5.73, 4.3],
      ];
    default:
      return [title, body, photo];
  }
}
export const transitions = {
  none: "Нет",
  fade: "Затухание",
  push: "Сдвиг",
  wipe: "Стирание",
  split: "Из центра",
};
export const animations = {
  none: "Нет",
  fade: "Появление",
  rise: "Подъём",
  zoom: "Масштаб",
};
export function drawSlide(el, s) {
  const [title, body, photo] = boxes(s);
  function place(node, [x, y, w, h], part) {
    Object.assign(node.style, {
      left: x * 7.5 + "%",
      top: (y / 7.5) * 100 + "%",
      width: w * 7.5 + "%",
      height: (h / 7.5) * 100 + "%",
    });
    if (!part) return;
    node.style.fontFamily = s.family || "Calibri";
    node.style.fontWeight =
      (s[part + "Bold"] ?? part === "title") ? "700" : "400";
    node.style.fontStyle = s[part + "Italic"] ? "italic" : "normal";
    node.style.textDecoration = s[part + "Underline"] ? "underline" : "none";
    node.style.fontSize =
      (s[part + "Size"] || (part === "title" ? 34 : 23)) / 9.6 + "cqw";
  }
  place(el.querySelector("strong"), title, "title");
  place(el.querySelector("span"), body, "body");
  place(el.querySelector("img"), photo);
}
export function animateSlide(node, s) {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  const enter = {
    fade: { opacity: [0, 1] },
    push: { translate: ["40%", "0"] },
    wipe: { clipPath: ["inset(0 100% 0 0)", "inset(0)"] },
    split: { clipPath: ["inset(0 50%)", "inset(0)"] },
  }[s.transition];
  if (enter) node.animate(enter, { duration: 500, easing: "ease-out" });
  const frames = {
    fade: { opacity: [0, 1] },
    rise: { translate: ["0 15%", "0 0"], opacity: [0, 1] },
    zoom: { scale: [0.7, 1], opacity: [0, 1] },
  }[s.animation];
  if (frames)
    node
      .querySelectorAll("strong,span,img:not([hidden]),.slideObject")
      .forEach((el, i) =>
        el.animate(frames, {
          duration: 430,
          fill: "backwards",
          delay: Math.min(i, 8) * 120,
          easing: "ease-out",
        }),
      );
}
