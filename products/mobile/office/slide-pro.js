import { $, dialog, modal, esc, toast } from "../common";

export const SLIDE_THEMES = [
  ["Мята", "#cef4db", "#143d36", "#10b981"],
  ["Лён", "#f4ead2", "#562b19", "#b7472a"],
  ["Лаванда", "#e0dbff", "#282250", "#6366f1"],
  ["Графит", "#202225", "#ffdf8f", "#38bdf8"],
  ["Ночь", "#162139", "#fafaff", "#60a5fa"],
  ["Бумага", "#fffefa", "#182640", "#2b579a"],
  ["Океан", "#056572", "#f3faff", "#2dd4bf"],
  ["Коралл", "#ffd0bf", "#552126", "#e11d48"],
  ["Терракота", "#b7472a", "#ffffff", "#fbbf24"],
  ["Изумруд", "#064e3b", "#ecfdf5", "#34d399"],
];

export const OBJECT_ANIMATIONS = [
  ["none", "Нет"],
  ["fade", "Появление"],
  ["rise", "Подъём"],
  ["zoom", "Масштаб"],
  ["flyLeft", "Вылет слева"],
  ["flyRight", "Вылет справа"],
  ["bounce", "Отскок"],
];

const CHART_COLORS = ["#38bdf8", "#f59e0b", "#10b981", "#f43f5e", "#a855f7", "#22d3ee"];

export function renderSlideChartSVG(obj) {
  const data = obj.data || [
    { label: "Q1", value: 30 },
    { label: "Q2", value: 55 },
    { label: "Q3", value: 42 },
    { label: "Q4", value: 78 },
  ];
  const w = 360,
    h = 200;
  const maxV = Math.max(1, ...data.map((d) => Math.abs(+d.value || 0)));
  const totalV = Math.max(1, data.reduce((s, d) => s + Math.max(0, +d.value || 0), 0));
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%">`,
    `<rect width="${w}" height="${h}" rx="8" fill="${esc(obj.color || "#ffffff")}" fill-opacity="0.95"/>`,
  ];
  if (obj.title) {
    parts.push(
      `<text x="${w / 2}" y="20" text-anchor="middle" font-size="13" font-weight="700" fill="#1e293b">${esc(obj.title)}</text>`,
    );
  }
  const type = obj.chartType || "column";
  const top = obj.title ? 32 : 16;
  const ph = h - top - 30;
  const pw = w - 48;
  if (type === "pie") {
    const cx = w / 2 - 40,
      cy = top + ph / 2,
      rad = Math.min(pw, ph) * 0.48;
    let a = -Math.PI / 2;
    data.forEach((d, i) => {
      const val = Math.max(0, +d.value || 0);
      const frac = val / totalV;
      const a2 = a + frac * Math.PI * 2;
      const x1 = cx + rad * Math.cos(a),
        y1 = cy + rad * Math.sin(a);
      const x2 = cx + rad * Math.cos(a2),
        y2 = cy + rad * Math.sin(a2);
      const clr = CHART_COLORS[i % CHART_COLORS.length];
      parts.push(
        `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${rad} ${rad} 0 ${frac > 0.5 ? 1 : 0} 1 ${x2} ${y2} Z" fill="${clr}"/>`,
        `<rect x="${cx + rad + 18}" y="${top + 10 + i * 18}" width="10" height="10" rx="2" fill="${clr}"/>`,
        `<text x="${cx + rad + 34}" y="${top + 19 + i * 18}" font-size="10" fill="#334155">${esc(d.label)}: ${val}</text>`,
      );
      a = a2;
    });
  } else if (type === "line") {
    const coords = data.map((d, i) => [
      24 + (data.length > 1 ? (i / (data.length - 1)) * pw : pw / 2),
      top + ph - (Math.max(0, +d.value || 0) / maxV) * ph,
    ]);
    const path = coords.map(([x, y], i) => `${i ? "L" : "M"} ${x} ${y}`).join(" ");
    parts.push(`<path d="${path}" fill="none" stroke="#b7472a" stroke-width="3" stroke-linecap="round"/>`);
    coords.forEach(([x, y], i) => {
      parts.push(
        `<circle cx="${x}" cy="${y}" r="4" fill="#b7472a"/>`,
        `<text x="${x}" y="${h - 10}" text-anchor="middle" font-size="10" fill="#475569">${esc(data[i].label)}</text>`,
      );
    });
  } else {
    const bw = pw / Math.max(1, data.length);
    data.forEach((d, i) => {
      const val = Math.max(0, +d.value || 0);
      const bh = (val / maxV) * ph;
      const bx = 24 + i * bw + bw * 0.16;
      const by = top + ph - bh;
      parts.push(
        `<rect x="${bx}" y="${by}" width="${Math.max(6, bw * 0.68)}" height="${bh}" rx="3" fill="${CHART_COLORS[i % CHART_COLORS.length]}"/>`,
        `<text x="${bx + bw * 0.34}" y="${Math.max(top + 10, by - 4)}" text-anchor="middle" font-size="10" fill="#1e293b">${val}</text>`,
        `<text x="${bx + bw * 0.34}" y="${h - 10}" text-anchor="middle" font-size="10" fill="#475569">${esc(d.label)}</text>`,
      );
    });
  }
  parts.push("</svg>");
  return parts.join("");
}

export function renderSlideTableHTML(obj) {
  const rows = obj.rows || [
    ["Параметр", "Значение"],
    ["Пункт 1", "100"],
  ];
  const hdrBg = obj.color || "#b7472a";
  return (
    `<table class="slideTableObj"><tbody>` +
    rows
      .map(
        (r, ri) =>
          `<tr>` +
          r
            .map((cellTxt) =>
              ri === 0
                ? `<th style="background:${esc(hdrBg)};color:#fff">${esc(cellTxt)}</th>`
                : `<td>${esc(cellTxt)}</td>`,
            )
            .join("") +
          `</tr>`,
      )
      .join("") +
    `</tbody></table>`
  );
}

export function openSlideTableEditor(existing, onSave, onDelete) {
  const rows = existing?.rows
    ? existing.rows.map((r) => [...r])
    : [
        ["Параметр", "План", "Факт"],
        ["Выручка", "120", "145"],
        ["Прибыль", "40", "52"],
      ];
  const text = rows.map((r) => r.join(" | ")).join("\n");
  dialog(
    `<h3>Таблица на слайде</h3>` +
      `<form id="stblForm"><label>Строки (разделяйте ячейки через |)<textarea id="stblRows" rows="6">${esc(text)}</textarea></label>` +
      `<label>Цвет шапки<input id="stblColor" type="color" value="${esc(existing?.color || "#b7472a")}"></label>` +
      `<button class="primary">Сохранить таблицу</button>` +
      (existing ? `<button type="button" id="stblDel">Удалить</button>` : "") +
      `</form>`,
  );
  $("#stblForm").onsubmit = (e) => {
    e.preventDefault();
    const parsed = $("#stblRows")
      .value.split(/\r?\n/)
      .map((ln) => ln.trim())
      .filter(Boolean)
      .map((ln) => ln.split("|").map((c) => c.trim()));
    if (!parsed.length) return toast("Введите хотя бы одну строку");
    const maxCols = Math.max(...parsed.map((r) => r.length));
    const norm = parsed.map((r) =>
      Array.from({ length: maxCols }, (_, i) => r[i] ?? ""),
    );
    modal.close();
    onSave({
      ...(existing || { x: 0.05, y: 0.36, w: 0.44, h: 0.42 }),
      type: "table",
      rows: norm,
      color: $("#stblColor").value,
      text: "",
    });
  };
  const del = $("#stblDel");
  if (del)
    del.onclick = () => {
      modal.close();
      onDelete();
    };
}

export function openSlideChartEditor(existing, onSave, onDelete) {
  const data = existing?.data || [
    { label: "Q1", value: 30 },
    { label: "Q2", value: 55 },
    { label: "Q3", value: 42 },
    { label: "Q4", value: 78 },
  ];
  const text = data.map((d) => `${d.label}: ${d.value}`).join("\n");
  dialog(
    `<h3>Диаграмма на слайде</h3>` +
      `<form id="schForm">` +
      `<label>Тип<select id="schType"><option value="column">Столбчатая</option><option value="line">Линейная</option><option value="pie">Круговая</option></select></label>` +
      `<label>Заголовок<input id="schTitle" value="${esc(existing?.title || "Показатели")}"></label>` +
      `<label>Данные (Подпись: Число)<textarea id="schData" rows="5">${esc(text)}</textarea></label>` +
      `<button class="primary">Сохранить диаграмму</button>` +
      (existing ? `<button type="button" id="schDel">Удалить</button>` : "") +
      `</form>`,
  );
  $("#schType").value = existing?.chartType || "column";
  $("#schForm").onsubmit = (e) => {
    e.preventDefault();
    const parsed = $("#schData")
      .value.split(/\r?\n/)
      .map((ln) => ln.trim())
      .filter(Boolean)
      .map((ln) => {
        const [l, v] = ln.split(":");
        return { label: (l || "").trim(), value: Number(String(v || "0").replace(",", ".")) || 0 };
      });
    if (!parsed.length) return toast("Добавьте строки данных");
    modal.close();
    onSave({
      ...(existing || { x: 0.52, y: 0.34, w: 0.43, h: 0.48 }),
      type: "chart",
      chartType: $("#schType").value,
      title: $("#schTitle").value.trim(),
      data: parsed,
      color: "#ffffff",
      text: "",
    });
  };
  const del = $("#schDel");
  if (del)
    del.onclick = () => {
      modal.close();
      onDelete();
    };
}

export function openSlideMaster(d, modify) {
  const m = (d.master ??= {});
  dialog(
    `<h3>Образец слайдов</h3>` +
      `<form id="masterForm">` +
      `<label>Фон всех слайдов<input id="mBg" type="color" value="${esc(m.bg || d.slides[0]?.color || "#4656ba")}"></label>` +
      `<label>Цвет текста<input id="mInk" type="color" value="${esc(m.ink || d.slides[0]?.ink || "#ffffff")}"></label>` +
      `<label>Шрифт<select id="mFont"><option>Calibri</option><option>Open Sans</option><option>Arial</option><option>Georgia</option><option>Times New Roman</option></select></label>` +
      `<label>Подпись внизу (колонтитул)<input id="mFooter" value="${esc(m.footer || "")}" placeholder="Компания · 2026"></label>` +
      `<label class="inlineCheck"><input id="mNumbers" type="checkbox" ${m.showNumbers ? "checked" : ""}> Показывать номера слайдов</label>` +
      `<button class="primary">Применить ко всем слайдам</button>` +
      `</form>`,
  );
  $("#mFont").value = m.font || "Calibri";
  $("#masterForm").onsubmit = (e) => {
    e.preventDefault();
    modal.close();
    modify(() => {
      d.master = {
        bg: $("#mBg").value,
        ink: $("#mInk").value,
        font: $("#mFont").value,
        footer: $("#mFooter").value.trim(),
        showNumbers: $("#mNumbers").checked,
      };
      d.slides.forEach((sl) => {
        sl.color = d.master.bg;
        sl.ink = d.master.ink;
        sl.family = d.master.font;
      });
    });
  };
}

export function openAnimTimeline(s, modify, preview) {
  const objs = s.objects || [];
  if (!objs.length) return toast("Добавьте объекты на слайд для таймлайна");
  dialog(
    `<h3>Таймлайн анимаций</h3>` +
      `<div class="animTimelineList">` +
      objs
        .map(
          (o, i) =>
            `<div class="row animItem">` +
            `<b>#${i + 1}</b><span class="grow">${esc(o.text || o.title || o.type)}</span>` +
            `<select data-anim="${i}">${OBJECT_ANIMATIONS.map(([k, n]) => `<option value="${k}" ${(o.anim || "none") === k ? "selected" : ""}>${n}</option>`).join("")}</select>` +
            `<input type="number" step="0.1" min="0" max="10" style="width:60px" data-delay="${i}" value="${o.animDelay ?? i * 0.2}">` +
            `</div>`,
        )
        .join("") +
      `</div>` +
      `<div class="row"><button type="button" id="atSave" class="primary">Сохранить</button><button type="button" id="atPlay">Просмотр</button></div>`,
  );
  const read = () => {
    modal.querySelectorAll("[data-anim]").forEach((sel) => {
      objs[+sel.dataset.anim].anim = sel.value;
    });
    modal.querySelectorAll("[data-delay]").forEach((inp) => {
      objs[+inp.dataset.delay].animDelay = Math.max(0, Number(inp.value) || 0);
    });
  };
  $("#atSave").onclick = () => {
    read();
    modal.close();
    modify(() => {}, false);
  };
  $("#atPlay").onclick = () => {
    read();
    modal.close();
    preview();
  };
}

export function attachPresenterTools(preview, host, { onToggleBlack, onExit }) {
  let mode = "none";
  const laser = document.createElement("div");
  laser.className = "laserDot";
  laser.hidden = true;
  const ink = document.createElement("canvas");
  ink.className = "presenterInk";
  ink.width = 1280;
  ink.height = 720;
  ink.style.pointerEvents = "none";
  preview.append(ink, laser);

  const bar = document.createElement("div");
  bar.className = "presenterBar";
  const btns = [
    ["laser", "🔴 Лазер"],
    ["pen", "✎ Перо"],
    ["clear", "Очистить"],
    ["black", "Чёрный экран"],
    ["exit", "Выход"],
  ];
  bar.onclick = (e) => e.stopPropagation();
  bar.onpointerdown = (e) => e.stopPropagation();
  for (const [id, label] of btns) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.dataset.tool = id;
    b.onclick = (e) => {
      e.stopPropagation();
      if (id === "clear") {
        ink.getContext("2d").clearRect(0, 0, ink.width, ink.height);
        return;
      }
      if (id === "black") {
        onToggleBlack();
        return;
      }
      if (id === "exit") {
        onExit();
        return;
      }
      mode = mode === id ? "none" : id;
      bar.querySelectorAll("[data-tool]").forEach((x) =>
        x.classList.toggle("active", x.dataset.tool === mode),
      );
      ink.style.pointerEvents = mode === "pen" ? "auto" : "none";
      laser.hidden = true;
    };
    bar.append(b);
  }
  host.append(bar);

  preview.addEventListener("pointermove", (e) => {
    if (mode !== "laser") return;
    const r = preview.getBoundingClientRect();
    laser.hidden = false;
    laser.style.left = ((e.clientX - r.left) / r.width) * 100 + "%";
    laser.style.top = ((e.clientY - r.top) / r.height) * 100 + "%";
  });

  let drawing = false;
  ink.addEventListener("pointerdown", (e) => {
    if (mode !== "pen") return;
    e.preventDefault();
    e.stopPropagation();
    drawing = true;
    const r = ink.getBoundingClientRect();
    const ctx = ink.getContext("2d");
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(
      ((e.clientX - r.left) / r.width) * ink.width,
      ((e.clientY - r.top) / r.height) * ink.height,
    );
  });
  ink.addEventListener("pointermove", (e) => {
    if (!drawing || mode !== "pen") return;
    e.stopPropagation();
    const r = ink.getBoundingClientRect();
    const ctx = ink.getContext("2d");
    ctx.lineTo(
      ((e.clientX - r.left) / r.width) * ink.width,
      ((e.clientY - r.top) / r.height) * ink.height,
    );
    ctx.stroke();
  });
  ink.addEventListener("pointerup", (e) => {
    e.stopPropagation();
    drawing = false;
  });
}
