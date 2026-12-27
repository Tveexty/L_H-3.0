export const duration = (clip) => (clip.end - clip.start) / (clip.speed || 1);
export function dimensions(d) {
  const vertical = d.clips[0]?.height > d.clips[0]?.width;
  const ratio =
    d.ratio === "auto" || !d.ratio ? (vertical ? "9:16" : "16:9") : d.ratio;
  const short = d.quality || 720,
    long = short === 1080 ? 1920 : 1280;
  return ratio === "1:1"
    ? [short, short]
    : ratio === "9:16"
      ? [short, long]
      : [long, short];
}
export function compose(g, v, c, overlay) {
  const { width: w, height: h } = g.canvas;
  const t = (v.currentTime - c.start) / (c.end - c.start);
  const angle = c.rotation || 0;
  const flip = angle % 180 !== 0;
  const sx = w / (flip ? v.videoHeight : v.videoWidth),
    sy = h / (flip ? v.videoWidth : v.videoHeight);
  const scale =
    (c.fill ? Math.max(sx, sy) : Math.min(sx, sy)) *
    (c.zoom || 1) *
    (c.push ? 1 + 0.18 * t : 1);
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2);
  if (c.filter === "mirror") g.scale(-1, 1);
  g.rotate((angle * Math.PI) / 180);
  g.scale(scale, scale);
  if (c.filter === "mono") g.filter = "grayscale(1)";
  if (c.filter === "contrast") g.filter = "contrast(1.24) saturate(1.28)";
  g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
  g.restore();
  if (c.filter === "warm" || c.filter === "cool") {
    g.fillStyle = c.filter === "warm" ? "#ff8d2328" : "#0796fe29";
    g.fillRect(0, 0, w, h);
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
  if (c.fade) {
    const opacity = Math.min(
      1,
      Math.max(0, (Math.min(t, 1 - t) * duration(c)) / 0.4),
    );
    g.fillStyle = "rgba(0,0,0," + (1 - opacity) + ")";
    g.fillRect(0, 0, w, h);
  }
}

export function controls(c) {
  return (
    '<div class="options">' +
    '<label>Скорость<select id="speed"><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option><option value="3">3×</option></select></label>' +
    '<label>Эффект<select id="filter"><option value="none">Оригинал</option><option value="warm">Теплее</option><option value="cool">Холоднее</option><option value="mono">Чёрно-белый</option><option value="contrast">Контраст</option><option value="mirror">Отразить</option></select></label></div>' +
    '<details><summary>Кадр и движение</summary><div class="row"><button id="rotate">Поворот 90°</button><button id="fill">' +
    (c.fill ? "Вписать" : "Заполнить") +
    "</button></div>" +
    '<label>Масштаб<input id="zoom" type="range" min="1" max="3" step=".05"></label>' +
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
