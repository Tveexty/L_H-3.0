import { motionAt, captions } from "./motion.js";
export const duration = (clip) => (clip.end - clip.start) / (clip.speed || 1);
export function dimensions(d) {
  const vertical = d.clips[0]?.height > d.clips[0]?.width;
  const ratio =
    d.ratio === "auto" || !d.ratio ? (vertical ? "9:16" : "16:9") : d.ratio;
  const short = d.quality || 720,
    long = Math.round((short * 8) / 9) * 2;
  if (ratio === "4:5") return [short, Math.round((short * 5) / 8) * 2];
  if (ratio === "21:9") return [Math.round((short * 7) / 6) * 2, short];
  return ratio === "1:1"
    ? [short, short]
    : ratio === "9:16"
      ? [short, long]
      : [long, short];
}
export function compose(g, v, c, overlay, ink, previous, inset) {
  const { width: w, height: h } = g.canvas;
  const t = (v.currentTime - c.start) / (c.end - c.start);
  const move = motionAt(c, v.currentTime);
  const angle = c.rotation || 0;
  const flip = angle % 180 !== 0;
  const sx = w / (flip ? v.videoHeight : v.videoWidth),
    sy = h / (flip ? v.videoWidth : v.videoHeight);
  const scale =
    (c.fill ? Math.max(sx, sy) : Math.min(sx, sy)) *
    move.zoom *
    (c.push ? 1 + 0.18 * t : 1);
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w * (0.5 + move.x), h * (0.5 + move.y));
  if (c.filter === "mirror") g.scale(-1, 1);
  g.rotate((angle * Math.PI) / 180);
  g.scale(scale, scale);
  if (c.filter === "mono") g.filter = "grayscale(1)";
  if (c.filter === "contrast") g.filter = "contrast(1.24) saturate(1.28)";
  if (c.light || c.saturation || c.contrast) {
    const fx = g.filter === "none" ? "" : g.filter + " ";
    g.filter =
      fx +
      `brightness(${100 + (c.light || 0)}%) contrast(${100 + (c.contrast || 0)}%) saturate(${100 + (c.saturation || 0)}%)`;
  }
  g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
  g.restore();
  if (c.filter === "warm" || c.filter === "cool") {
    g.fillStyle = c.filter === "warm" ? "#ff8d2328" : "#0796fe29";
    g.fillRect(0, 0, w, h);
  }
  if (
    c.inset &&
    inset?.readyState >= 2 &&
    v.currentTime >= c.inset.origin &&
    v.currentTime - c.inset.origin < inset.duration
  ) {
    const scale =
      Math.min(w / inset.videoWidth, h / inset.videoHeight) *
      (c.insetSize ?? 0.35);
    const a = inset.videoWidth * scale,
      b = inset.videoHeight * scale;
    g.save();
    g.globalAlpha = c.insetAlpha ?? 1;
    g.drawImage(
      inset,
      (w - a) * (c.insetX ?? 0.95),
      (h - b) * (c.insetY ?? 0.05),
      a,
      b,
    );
    g.restore();
  }
  if (overlay) {
    const k =
      Math.min(w / overlay.width, h / overlay.height) * (c.overlaySize || 0.3);
    const a = overlay.width * k,
      b = overlay.height * k;
    g.drawImage(
      overlay,
      (w - a) * (c.overlayX ?? 0.95),
      (h - b) * (c.overlayY ?? 0.05),
      a,
      b,
    );
  }
  if (c.caption && t >= (c.inText ?? 0) && t <= (c.outText ?? 1)) {
    const y = h * (c.textY ?? 0.83),
      size = Math.round(Math.min(w, h) * (c.textSize || 0.061));
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold " + size + "px sans-serif";
    const box = Math.min(w * 0.96, g.measureText(c.caption).width + size);
    g.fillStyle = "#000b";
    g.fillRect((w - box) / 2, y - size * 0.82, box, size * 1.64);
    g.fillStyle = c.textColor || "white";
    g.fillText(c.caption, w / 2, y, w * 0.9);
    g.restore();
  }
  captions(g, c, v.currentTime);
  if (ink && t >= (c.inkStart ?? 0) && t <= (c.inkEnd ?? 1))
    g.drawImage(ink, 0, 0, w, h);
  if (c.fade) {
    const opacity = Math.min(
      1,
      Math.max(0, (Math.min(t, 1 - t) * duration(c)) / 0.4),
    );
    g.fillStyle = "rgba(0,0,0," + (1 - opacity) + ")";
    g.fillRect(0, 0, w, h);
  }
  if (previous && c.transition && c.transition !== "none") {
    const progress = Math.max(
      0,
      Math.min(
        1,
        (t * duration(c)) / Math.min(duration(c), c.transitionLength || 0.4),
      ),
    );
    if (progress < 1) {
      g.save();
      if (c.transition === "dissolve") g.globalAlpha = 1 - progress;
      else if (c.transition === "wipe") {
        g.beginPath();
        g.rect(w * progress, 0, w * (1 - progress), h);
        g.clip();
      } else g.translate(-w * progress, 0);
      g.drawImage(previous, 0, 0, w, h);
      g.restore();
    }
  }
}

export function controls(c) {
  return (
    '<div class="options">' +
    '<label>Скорость<select id="speed"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option><option value="3">3×</option></select></label>' +
    '<label>Эффект<select id="filter"><option value="none">Оригинал</option><option value="warm">Теплее</option><option value="cool">Холоднее</option><option value="mono">Чёрно-белый</option><option value="contrast">Контраст</option><option value="mirror">Отразить</option></select></label></div>' +
    `<details><summary>Цвет и свет</summary>
     <label>Яркость<input type="range" id="light" min="-90" max="100"></label>
     <label>Контрастность<input type="range" id="contrast" min="-90" max="100"></label>
     <label>Насыщенность<input type="range" id="saturation" min="-100" max="150"></label>
     <button id="resetColor">Сбросить цвет</button></details>
     <details ${c.inset ? "open" : ""}><summary>Видео поверх видео</summary>
       <button id="videoLayer">${c.inset ? "Заменить" : "Добавить видео"}</button>
       ${
         c.inset
           ? `
        <button id="layerRemove">Убрать</button>
        <p class="layerInfo"><span id="layerName"></span> · без звука · начало ${((c.inset.origin - c.start) / (c.speed || 1)).toFixed(2)} с</p>
        <button id="layerStart">Начать с текущего кадра</button>
        <div class="options">
        <label>По горизонтали<input id="insetX" type="range" min="0" max="1" step=".01"></label>
        <label>По вертикали<input id="insetY" type="range" min="0" max="1" step=".01"></label>
        <label>Размер<input id="insetSize" type="range" min=".1" max="1" step=".01"></label>
        <label>Непрозрачность<input id="insetAlpha" type="range" min="0" max="1" step=".01"></label>
        </div>`
           : ""
       }
     </details>
     <details><summary>Вход из предыдущего кадра</summary>
     <select id="transition"><option value="none">Без перехода</option><option value="dissolve">Растворение</option><option value="wipe">Шторка</option><option value="push">Сдвиг</option></select>
     <label>Длительность, с<input type="number" min=".1" max="3" step=".1" id="transitionLength"></label></details>
     <details><summary>Звук клипа</summary><div class="options">
       <label>Нарастание, с<input type="number" id="audioIn" min="0" max="10" step=".1"></label>
       <label>Затухание, с<input type="number" id="audioOut" min="0" max="10" step=".1"></label>
     </div></details>
     ${c.drawing ? '<details open><summary>Рисунок</summary><label>Начало<input type="range" id="inkStart" min="0" max=".99" step=".01"></label><label>Конец<input type="range" id="inkEnd" min=".01" max="1" step=".01"></label></details>' : ""}` +
    '<details><summary>Кадр и движение</summary><div class="row"><button id="rotate">Поворот 90°</button><button id="fill">' +
    (c.fill ? "Вписать" : "Заполнить") +
    "</button></div>" +
    '<label><input id="fade" type="checkbox"> Плавный вход и выход</label><label><input id="push" type="checkbox"> Приближение в движении</label></details>' +
    '<details><summary>Оформление титров</summary><label>Цвет <input type="color" id="textColor"></label>' +
    '<label>Высота<input type="range" id="textY" min=".1" max=".9" step=".01"></label><label>Размер<input type="range" id="textSize" min=".035" max=".12" step=".005"></label>' +
    '<label>Появление<input type="range" id="inText" min="0" max=".99" step=".01"></label><label>Исчезновение<input type="range" id="outText" min=".01" max="1" step=".01"></label></details>' +
    "<details " +
    (c.overlay ? "open" : "") +
    '><summary>Фото поверх видео</summary><div class="row"><button id="overlay">Выбрать фото</button>' +
    (c.overlay ? '<button id="dropOverlay">Убрать</button>' : "") +
    "</div>" +
    (c.overlay
      ? '<label>По горизонтали<input type="range" id="overlayX" min="0" max="1" step=".01"></label><label>По вертикали<input type="range" id="overlayY" min="0" max="1" step=".01"></label><label>Размер<input type="range" id="overlaySize" min=".1" max="1" step=".01"></label>'
      : "") +
    "</details>"
  );
}
