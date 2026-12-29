import { $, dialog, modal, esc, toast } from "../common";
import { diffHunks, applyHunkDecision } from "../revisions";

export const WORD_EQUATIONS = [
  ["Квадратное уравнение", "x = (−b ± √(b² − 4ac)) / 2a"],
  ["Теорема Пифагора", "a² + b² = c²"],
  ["Сумма ряда", "∑(i=1..n) xᵢ"],
  ["Интеграл", "∫(a..b) f(x) dx = F(b) − F(a)"],
  ["Предел", "lim(x→0) sin(x) / x = 1"],
  ["Производная", "f′(x) = lim(h→0) (f(x+h) − f(x)) / h"],
  ["Дробь", "(a + b) / (c − d)"],
  ["Энергия", "E = m · c²"],
];

export const WORD_ART_PRESETS = [
  { name: "Синяя тень", color: "#185ABD", effect: "2px 3px 4px rgba(24,90,189,0.45)", size: "28pt" },
  { name: "Золотой акцент", color: "#B45309", effect: "1px 2px 3px rgba(217,119,6,0.5)", size: "28pt" },
  { name: "Корпоративный", color: "#0F172A", effect: "2px 2px 0 #cbd5e1", size: "26pt" },
  { name: "Свечение", color: "#0284C7", effect: "0 0 8px rgba(14,165,233,0.7)", size: "26pt" },
];

export const WORD_SHAPE_KINDS = [
  ["rect", "Прямоугольник"],
  ["round", "Скруглённый блок"],
  ["callout", "Выноска"],
  ["arrow", "Стрелка"],
  ["badge", "Бейдж"],
  ["step", "Шаг процесса"],
];

export function shapeToPng(kind, label = "", fill = "#2B579A", stroke = "#1e3a8a") {
  const w = 320,
    h = 110;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (kind === "round") {
    ctx.roundRect(10, 12, w - 20, h - 24, 18);
  } else if (kind === "callout") {
    ctx.roundRect(10, 10, w - 20, h - 34, 12);
    ctx.moveTo(42, h - 24);
    ctx.lineTo(30, h - 6);
    ctx.lineTo(66, h - 24);
  } else if (kind === "arrow") {
    ctx.moveTo(10, 32);
    ctx.lineTo(w - 70, 32);
    ctx.lineTo(w - 70, 12);
    ctx.lineTo(w - 10, h / 2);
    ctx.lineTo(w - 70, h - 12);
    ctx.lineTo(w - 70, h - 32);
    ctx.lineTo(10, h - 32);
    ctx.closePath();
  } else if (kind === "badge") {
    ctx.roundRect(24, 18, w - 48, h - 36, 36);
  } else if (kind === "step") {
    ctx.moveTo(12, 16);
    ctx.lineTo(w - 40, 16);
    ctx.lineTo(w - 10, h / 2);
    ctx.lineTo(w - 40, h - 16);
    ctx.lineTo(12, h - 16);
    ctx.lineTo(34, h / 2);
    ctx.closePath();
  } else {
    ctx.rect(10, 12, w - 20, h - 24);
  }
  ctx.fill();
  ctx.stroke();
  if (label) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label.slice(0, 28), w / 2 - (kind === "arrow" ? 16 : 0), h / 2 - (kind === "callout" ? 6 : 0));
  }
  return { src: c.toDataURL("image/png"), width: w, height: h, alt: "shape:" + kind + ":" + label };
}

export function attachPaperOverlays(paperEl, d) {
  let header = paperEl.parentElement.querySelector(".paperHeader");
  let footer = paperEl.parentElement.querySelector(".paperFooter");
  let watermark = paperEl.parentElement.querySelector(".paperWatermark");
  let footnotes = paperEl.parentElement.querySelector(".paperFootnotes");
  if (!header) {
    header = document.createElement("div");
    header.className = "paperHeader";
    paperEl.before(header);
  }
  if (!watermark) {
    watermark = document.createElement("div");
    watermark.className = "paperWatermark";
    paperEl.before(watermark);
  }
  if (!footnotes) {
    footnotes = document.createElement("div");
    footnotes.className = "paperFootnotes";
    paperEl.after(footnotes);
  }
  if (!footer) {
    footer = document.createElement("div");
    footer.className = "paperFooter";
    footnotes.after(footer);
  }
  let syncing = false;
  let lastPages = 1;
  let lastAppliedH = 0;
  let lastWidth = 0;
  const sync = () => {
    if (syncing || !paperEl.isConnected) return;
    syncing = true;
    try {
      const hText = d.firstHeader || d.header || "";
      header.textContent = hText;
      header.hidden = !hText;
      watermark.textContent = d.watermark || "";
      watermark.hidden = !d.watermark;
      if (d.notes?.length) {
        footnotes.hidden = false;
        footnotes.innerHTML = d.notes
          .map((n, i) => `<div><sup>${i + 1}</sup> ${esc(n)}</div>`)
          .join("");
      } else {
        footnotes.hidden = true;
        footnotes.innerHTML = "";
      }
      const parent = paperEl.parentElement;
      parent.querySelectorAll(".paperPageBreakMarker").forEach((m) => m.remove());
      const cs = getComputedStyle(paperEl);
      const pgH = parseFloat(cs.getPropertyValue("--page-height")) || 1100;
      const padBottom = parseFloat(cs.paddingBottom) || 28;
      paperEl.style.minHeight = "0px";
      let naturalH = paperEl.scrollHeight || 0;
      const lastChild = paperEl.lastElementChild;
      if (lastChild) {
        naturalH = Math.max(
          naturalH,
          lastChild.offsetTop + lastChild.offsetHeight + padBottom,
        );
      }
      const totalPages = Math.max(
        1,
        Math.min(200, Math.ceil(Math.max(1, naturalH) / pgH)),
      );
      lastPages = totalPages;
      lastAppliedH = totalPages * pgH;
      lastWidth = Math.round(paperEl.getBoundingClientRect().width);
      paperEl.style.minHeight = lastAppliedH + "px";
      if (paperEl.dataset.pages !== String(totalPages)) {
        paperEl.dataset.pages = String(totalPages);
      }

      const fText = d.firstFooter || d.footer || "";
      const pgText = d.pages
        ? (fText ? fText + "   ·   " : "") + `Стр. 1 из ${totalPages}`
        : fText;
      footer.textContent = pgText;
      footer.hidden = !pgText;

      if (pgH > 300 && totalPages > 1) {
        if (getComputedStyle(parent).position === "static") {
          parent.style.position = "relative";
        }
        const offsetTop = paperEl.offsetTop || 0;
        for (let p = 1; p < totalPages; p++) {
          const mk = document.createElement("div");
          mk.className = "paperPageBreakMarker";
          mk.style.top = offsetTop + p * pgH + "px";
          mk.innerHTML = `<span>Страница ${p + 1} из ${totalPages}</span>`;
          parent.append(mk);
        }
      }
      const statsEl = document.getElementById("stats");
      if (statsEl && typeof d.text === "string") {
        statsEl.dataset.pages = String(totalPages);
      }
    } finally {
      syncing = false;
    }
    return lastPages;
  };
  if (typeof ResizeObserver !== "undefined") {
    let raf = 0;
    const ro = new ResizeObserver(() => {
      if (!paperEl.isConnected) {
        ro.disconnect();
        return;
      }
      if (syncing || raf) return;
      const curW = Math.round(paperEl.getBoundingClientRect().width);
      const curH = Math.round(paperEl.scrollHeight || 0);
      if (Math.abs(curW - lastWidth) < 2 && Math.abs(curH - lastAppliedH) < 2) {
        return;
      }
      raf = requestAnimationFrame(() => {
        raf = 0;
        sync();
      });
    });
    ro.observe(paperEl);
  }
  sync();
  return sync;
}

export function attachInteractiveRuler(rulerEl, editor) {
  if (rulerEl.dataset.interactive) return;
  rulerEl.dataset.interactive = "1";
  const firstMark = document.createElement("div");
  firstMark.className = "rulerMark firstIndent";
  firstMark.title = "Красная строка";
  const leftMark = document.createElement("div");
  leftMark.className = "rulerMark leftIndent";
  leftMark.title = "Отступ слева";
  rulerEl.append(firstMark, leftMark);
  const paraType = () => (editor.isActive("heading") ? "heading" : "paragraph");
  const syncMarks = () => {
    const a = editor.getAttributes(paraType());
    const pxPerPt = 1.1;
    const leftPx = Math.max(0, (a.left || 0) * pxPerPt);
    const firstPx = Math.max(0, leftPx + (a.indent || 0) * pxPerPt);
    const maxW = Math.max(100, rulerEl.clientWidth - 16);
    leftMark.style.left = Math.min(maxW, leftPx) + "px";
    firstMark.style.left = Math.min(maxW, firstPx) + "px";
  };
  editor.on("selectionUpdate", syncMarks);
  editor.on("update", syncMarks);
  for (const [el, isFirst] of [
    [firstMark, true],
    [leftMark, false],
  ]) {
    el.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      const rect = rulerEl.getBoundingClientRect();
      el.onpointermove = (p) => {
        if (p.pointerId !== e.pointerId) return;
        const x = Math.max(0, Math.min(rect.width - 16, p.clientX - rect.left));
        el.style.left = x + "px";
      };
      el.onpointerup = (p) => {
        if (p.pointerId !== e.pointerId) return;
        el.onpointermove = null;
        const x = Math.max(0, Math.min(rect.width - 16, p.clientX - rect.left));
        const pt = Math.round(x / 1.1);
        const cur = editor.getAttributes(paraType());
        if (isFirst)
          editor
            .chain()
            .focus()
            .updateAttributes(paraType(), { indent: pt - (cur.left || 0) })
            .run();
        else
          editor
            .chain()
            .focus()
            .updateAttributes(paraType(), { left: pt })
            .run();
      };
    };
  }
  syncMarks();
}

export function attachMiniToolbar(editor, openLink, openComment) {
  let bar = document.querySelector(".wordMiniBar");
  if (bar) bar.remove();
  bar = document.createElement("div");
  bar.className = "wordMiniBar";
  bar.hidden = true;
  const actions = [
    ["Ж", "Жирный", () => editor.chain().focus().toggleBold().run()],
    ["К", "Курсив", () => editor.chain().focus().toggleItalic().run()],
    ["Ч", "Подчёркивание", () => editor.chain().focus().toggleUnderline().run()],
    ["M", "Маркер", () => editor.chain().focus().toggleHighlight({ color: "#fef08a" }).run()],
    ["🔗", "Ссылка", openLink],
    ["💬", "Комментарий", openComment],
  ];
  for (const [txt, title, fn] of actions) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = txt;
    b.title = title;
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = fn;
    bar.append(b);
  }
  document.body.append(bar);
  const update = () => {
    const sel = window.getSelection();
    if (
      !editor.view.hasFocus() ||
      editor.state.selection.empty ||
      !sel?.rangeCount ||
      sel.isCollapsed
    ) {
      bar.hidden = true;
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const x = Math.max(8, Math.min(window.innerWidth - 220, rect.left + rect.width / 2 - 105));
    const y = Math.max(40, rect.top - 42);
    bar.style.left = x + "px";
    bar.style.top = y + "px";
  };
  editor.on("selectionUpdate", update);
  editor.on("blur", () => {
    setTimeout(() => {
      try {
        if (editor.isDestroyed || !editor.view.hasFocus()) bar.hidden = true;
      } catch {
        bar.hidden = true;
      }
    }, 150);
  });
  editor.on("destroy", () => bar.remove());
}

export function openRevisionReview(d, editor, applyChanges) {
  const before = d.revision?.content || [];
  const after = editor.getJSON().content || [];
  const hunks = diffHunks(before, after, { author: "Luma Office" });
  if (!hunks.length) {
    toast("Отличий от базовой версии нет");
    return;
  }
  dialog(
    `<h3>Просмотр правок · ${hunks.length}</h3>` +
      `<div class="revList">` +
      hunks
        .map(
          (h, i) =>
            `<div class="revItem">` +
            `<div class="revMeta"><b>${esc(h.author)}</b> · ${new Date(h.date).toLocaleString("ru-RU")} · блок #${h.blockIndex + 1}</div>` +
            `<div class="revDiff">` +
            (h.deleted ? `<del>${esc(h.deleted)}</del> ` : "") +
            (h.inserted ? `<ins>${esc(h.inserted)}</ins>` : "") +
            `</div>` +
            `<div class="row"><button type="button" class="primary revAccept" data-i="${i}">Принять</button><button type="button" class="revReject" data-i="${i}">Отклонить</button></div>` +
            `</div>`,
        )
        .join("") +
      `</div>`,
  );
  modal.querySelectorAll(".revAccept,.revReject").forEach((btn) => {
    btn.onclick = () => {
      const h = hunks[+btn.dataset.i];
      const dec = btn.classList.contains("revAccept") ? "accept" : "reject";
      const res = applyHunkDecision(before, after, h, dec);
      d.revision = { type: "doc", content: res.before };
      if (dec === "reject") {
        editor.commands.setContent({ type: "doc", content: res.after });
      }
      applyChanges();
      openRevisionReview(d, editor, applyChanges);
    };
  });
}

export function openCommentsPanel(d, change) {
  const list = (d.comments ??= []);
  if (!list.length) return toast("Нет комментариев");
  dialog(
    `<h3>Комментарии · ${list.length}</h3>` +
      `<div class="commentThreadList">` +
      list
        .map(
          (c, i) =>
            `<div class="commentCard ${c.resolved ? "resolved" : ""}">` +
            `<div class="commentMeta"><b>${esc(c.author || "Luma Office")}</b> · ${esc(c.time ? new Date(c.time).toLocaleString("ru-RU") : "")} ${c.resolved ? "<span>✓ Решено</span>" : ""}</div>` +
            (c.quote ? `<blockquote>${esc(c.quote.slice(0, 120))}</blockquote>` : "") +
            `<p>${esc(c.text)}</p>` +
            (c.replies?.length
              ? `<div class="commentReplies">${c.replies.map((r) => `<div><b>${esc(r.author || "Вы")}:</b> ${esc(r.text)}</div>`).join("")}</div>`
              : "") +
            `<div class="row">` +
            `<button type="button" data-reply="${i}">Ответить</button>` +
            `<button type="button" data-resolve="${i}">${c.resolved ? "Открыть" : "Решить"}</button>` +
            `<button type="button" data-del="${i}">Удалить</button>` +
            `</div></div>`,
        )
        .join("") +
      `</div>`,
  );
  modal.querySelectorAll("[data-resolve]").forEach((b) => {
    b.onclick = () => {
      const c = list[+b.dataset.resolve];
      c.resolved = !c.resolved;
      change();
      openCommentsPanel(d, change);
    };
  });
  modal.querySelectorAll("[data-del]").forEach((b) => {
    b.onclick = () => {
      list.splice(+b.dataset.del, 1);
      change();
      if (list.length) openCommentsPanel(d, change);
      else modal.close();
    };
  });
  modal.querySelectorAll("[data-reply]").forEach((b) => {
    b.onclick = () => {
      const idx = +b.dataset.reply;
      const c = list[idx];
      dialog(
        `<h3>Ответ на комментарий</h3><form id="replyForm"><textarea id="replyText" required placeholder="Текст ответа"></textarea><button class="primary">Отправить</button></form>`,
      );
      $("#replyForm").onsubmit = (e) => {
        e.preventDefault();
        const txt = $("#replyText").value.trim();
        if (!txt) return;
        (c.replies ??= []).push({
          author: "Luma Office",
          text: txt,
          time: new Date().toISOString(),
        });
        change();
        openCommentsPanel(d, change);
      };
    };
  });
}
