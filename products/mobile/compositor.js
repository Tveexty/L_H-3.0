import { drawLayers } from "./layer-pixels.js";
import { applyGrade } from "./color.js";
import { motionAt, captions } from "./motion.js";
import { TRANSITIONS, drawTransitionOverlay } from "./transitions.js";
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
export function compose(
  g,
  v,
  c,
  overlay,
  ink,
  previous,
  inset,
  bypass = false,
  adjustment,
  extras = [],
) {
  const { width: w, height: h } = g.canvas;
  const t = (v.currentTime - c.start) / Math.max(0.001, c.end - c.start);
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
  g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
  g.restore();
  if (!bypass) applyGrade(g, c, v.currentTime);
  if (
    c.inset &&
    inset?.readyState >= 2 &&
    v.currentTime >= c.inset.origin &&
    v.currentTime - c.inset.origin < inset.duration
  ) {
    const sc =
      Math.min(w / inset.videoWidth, h / inset.videoHeight) *
      (c.insetSize ?? 0.35);
    const a = inset.videoWidth * sc,
      b = inset.videoHeight * sc;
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
  drawLayers(g, extras, v.currentTime);
  if (!bypass && adjustment) applyGrade(g, adjustment, v.currentTime);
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
    const inT = c.inText ?? 0,
      outT = Math.max(inT + 0.01, c.outText ?? 1);
    const local = {
      from: inT,
      to: outT,
      text: c.caption,
      color: c.textColor || "#ffffff",
      size: c.textSize || 0.061,
      x: 0.5,
      y: c.textY ?? 0.83,
      box: c.captionStyle ? undefined : true,
      preset: c.captionStyle || undefined,
      fx: c.captionAnim || (c.captionStyle ? undefined : "none"),
      bg: "#000000",
      bgAlpha: c.captionStyle ? undefined : 0.72,
      bgRadius: c.captionStyle ? undefined : 0.18,
    };
    captions(g, { titles: [local] }, t);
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
    const trLen = Math.min(duration(c), c.transitionLength || 0.45);
    const progress = Math.max(
      0,
      Math.min(1, (t * duration(c)) / Math.max(0.05, trLen)),
    );
    if (progress < 1) {
      drawTransitionOverlay(g, c.transition, previous, progress, w, h);
    }
  }
}

export function controls(c) {
  const transitionOptions = TRANSITIONS.map(
    (tr) => `<option value="${tr.id}">${tr.label}</option>`,
  ).join("");
  return (
    '<div class="options">' +
    '<label><span>Скорость</span><select id="speed"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option><option value="3">3×</option></select></label>' +
    '<label><span>Эффект</span><select id="filter"><option value="none">Оригинал</option><option value="warm">Теплее</option><option value="cool">Холоднее</option><option value="mono">Чёрно-белый</option><option value="contrast">Контраст</option><option value="mirror">Отразить</option></select></label></div>' +
    `<div id="grading"></div>
     <details ${c.inset ? "open" : ""}><summary>Видео поверх видео</summary>
       <button id="videoLayer">${c.inset ? "Заменить" : "Добавить видео"}</button>
       ${
         c.inset
           ? `
        <button id="layerRemove">Убрать</button>
        <p class="layerInfo"><span id="layerName"></span> · без звука · начало ${((c.inset.origin - c.start) / (c.speed || 1)).toFixed(2)} с</p>
        <button id="layerStart">Начать с текущего кадра</button>
        <div class="options">
        <label class="cut-range-row"><span>По горизонтали</span><input id="insetX" type="range" min="0" max="1" step=".01"></label>
        <label class="cut-range-row"><span>По вертикали</span><input id="insetY" type="range" min="0" max="1" step=".01"></label>
        <label class="cut-range-row"><span>Размер</span><input id="insetSize" type="range" min=".1" max="1" step=".01"></label>
        <label class="cut-range-row"><span>Непрозрачность</span><input id="insetAlpha" type="range" min="0" max="1" step=".01"></label>
        </div>`
           : ""
       }
     </details>
     <details><summary>Вход из предыдущего кадра · ${TRANSITIONS.length - 1} переходов</summary>
     <select id="transition">${transitionOptions}</select>
     <div class="tr-grid" id="trGrid">${TRANSITIONS.filter((t) => t.id !== "none")
       .map(
         (t) =>
           `<button type="button" class="tr-chip" data-tr="${t.id}" aria-pressed="${(c.transition || "none") === t.id}">${t.label}</button>`,
       )
       .join("")}</div>
     <label><span>Длительность, с</span><input type="number" min=".1" max="3" step=".05" id="transitionLength"></label></details>
     <details><summary>Звук клипа</summary><div class="options">
       <label><span>Нарастание, с</span><input type="number" id="audioIn" min="0" max="10" step=".1"></label>
       <label><span>Затухание, с</span><input type="number" id="audioOut" min="0" max="10" step=".1"></label>
     </div></details>
     ${c.drawing ? '<details open><summary>Рисунок</summary><label class="cut-range-row"><span>Начало</span><input type="range" id="inkStart" min="0" max=".99" step=".01"></label><label class="cut-range-row"><span>Конец</span><input type="range" id="inkEnd" min=".01" max="1" step=".01"></label></details>' : ""}` +
    '<details><summary>Кадр и движение</summary><div class="row"><button id="rotate">Поворот 90°</button><button id="fill">' +
    (c.fill ? "Вписать" : "Заполнить") +
    "</button></div>" +
    '<label class="cut-check-row"><input id="fade" type="checkbox"> <span>Плавный вход и выход</span></label><label class="cut-check-row"><input id="push" type="checkbox"> <span>Приближение в движении</span></label></details>' +
    '<details id="cameraMount"><summary>Траектория камеры · 16 пресетов</summary><div id="cameraPanelHost"></div></details>' +
    '<details><summary>Оформление титров</summary><div class="options"><label><span>Стиль</span><select id="captionStyle"><option value="">Стандартный</option><option value="cinema">Кино титр</option><option value="neon">Неон Кибер</option><option value="youtube">YouTube Болд</option><option value="glass">Стекло Минимал</option><option value="magazine">Журнал</option><option value="news">Новость / Плашка</option><option value="meme">Мем / Контур</option><option value="cinemaSub">Субтитры Кино</option><option value="comic">Комикс</option><option value="gold">Золотой градиент</option></select></label>' +
    '<label><span>Анимация</span><select id="captionAnim"><option value="">По стилю</option><option value="none">Без анимации</option><option value="fade">Появление</option><option value="rise">Подъём</option><option value="slide">Сдвиг</option><option value="pop">Упругий поп</option><option value="glow">Свечение</option><option value="neonPulse">Пульс неона</option><option value="wave">Волна</option><option value="blurReveal">Из размытия</option><option value="glitchText">Глитч</option><option value="splitWord">Раздвижка слов</option><option value="karaoke">Караоке</option><option value="typewriter">Печать</option></select></label></div>' +
    '<label class="cut-color-row"><span>Цвет</span><input type="color" id="textColor"></label>' +
    '<label class="cut-range-row"><span>Высота</span><input type="range" id="textY" min=".1" max=".9" step=".01"></label><label class="cut-range-row"><span>Размер</span><input type="range" id="textSize" min=".035" max=".12" step=".005"></label>' +
    '<label class="cut-range-row"><span>Появление</span><input type="range" id="inText" min="0" max=".99" step=".01"></label><label class="cut-range-row"><span>Исчезновение</span><input type="range" id="outText" min=".01" max="1" step=".01"></label></details>' +
    "<details " +
    (c.overlay ? "open" : "") +
    '><summary>Фото поверх видео</summary><div class="row"><button id="overlay">Выбрать фото</button>' +
    (c.overlay ? '<button id="dropOverlay">Убрать</button>' : "") +
    "</div>" +
    (c.overlay
      ? '<label class="cut-range-row"><span>По горизонтали</span><input type="range" id="overlayX" min="0" max="1" step=".01"></label><label class="cut-range-row"><span>По вертикали</span><input type="range" id="overlayY" min="0" max="1" step=".01"></label><label class="cut-range-row"><span>Размер</span><input type="range" id="overlaySize" min=".1" max="1" step=".01"></label>'
      : "") +
    "</details>"
  );
}
