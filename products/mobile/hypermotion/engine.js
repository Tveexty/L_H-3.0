import { evalEase, evalProperty, resolveVars } from "./schema.js";

// Deterministic frame-based 2D Canvas renderer for Luma HyperMotion scenes.
// Guarantees identical output for identical (comp, timeSec) on preview & FFmpeg export.
const pathCache = new Map();
function getPath(d) {
  if (typeof Path2D === "undefined") return null;
  let p = pathCache.get(d);
  if (!p) {
    if (pathCache.size > 128) pathCache.clear();
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("ru", { granularity: "grapheme" })
    : null;

function graphemes(text) {
  return segmenter
    ? Array.from(segmenter.segment(text), (s) => s.segment)
    : Array.from(text);
}

function roundBox(g, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  if (g.roundRect) {
    g.roundRect(x, y, w, h, rad);
  } else {
    g.moveTo(x + rad, y);
    g.arcTo(x + w, y, x + w, y + h, rad);
    g.arcTo(x + w, y + h, x, y + h, rad);
    g.arcTo(x, y + h, x, y, rad);
    g.arcTo(x, y, x + w, y, rad);
    g.closePath();
  }
}

function computeBeatPulse(t, markers = []) {
  if (!markers?.length) return 0;
  let best = 0;
  for (const m of markers) {
    const dt = t - m;
    if (dt >= 0 && dt < 0.45) {
      best = Math.max(best, Math.exp(-dt * 9.5));
    }
  }
  return best;
}

function computeSpeechActive(t, intervals = []) {
  if (!intervals?.length) return false;
  return intervals.some((pair) => Array.isArray(pair) && t >= pair[0] && t <= pair[1]);
}

function drawShape(g, el, cw, ch, p, enter, accent) {
  const bw = (el.w ?? 0.35) * cw;
  const bh = (el.h ?? 0.14) * ch;
  const kind = el.shape || "rect";
  const r = el.radius ?? (kind === "pill" ? Math.min(bw, bh) / 2 : Math.min(bw, bh) * 0.16);
  g.save();
  if (el.shadow) {
    g.shadowColor = "rgba(0,0,0,0.45)";
    g.shadowBlur = Math.min(cw, ch) * 0.03;
    g.shadowOffsetY = Math.min(cw, ch) * 0.01;
  }
  let fill = el.bg || el.color || accent;
  if (el.gradientTo) {
    const grad = g.createLinearGradient(-bw / 2, -bh / 2, bw / 2, bh / 2);
    const shift = Math.sin(p * Math.PI * 2) * 0.15;
    grad.addColorStop(Math.max(0, Math.min(1, shift)), fill);
    grad.addColorStop(1, el.gradientTo);
    fill = grad;
  }
  g.fillStyle = fill;
  g.strokeStyle = el.border || accent;
  g.lineWidth = el.strokeWidth ?? Math.max(2, Math.min(cw, ch) * 0.005);

  if (kind === "circle") {
    const rad = Math.min(bw, bh) * 0.5;
    g.beginPath();
    g.arc(0, 0, rad, 0, Math.PI * 2);
    if (!el.strokeOnly) g.fill();
    if (el.border || el.strokeOnly) g.stroke();
  } else if (kind === "ring") {
    const rad = Math.min(bw, bh) * 0.5;
    g.beginPath();
    g.arc(0, 0, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * enter);
    g.lineWidth = Math.max(4, rad * 0.14);
    g.lineCap = "round";
    g.stroke();
  } else if (kind === "line") {
    g.beginPath();
    g.moveTo((-bw / 2) * enter, 0);
    g.lineTo((bw / 2) * enter, 0);
    g.lineCap = "round";
    g.stroke();
  } else if (kind === "diamond") {
    g.beginPath();
    g.moveTo(0, -bh / 2);
    g.lineTo(bw / 2, 0);
    g.lineTo(0, bh / 2);
    g.lineTo(-bw / 2, 0);
    g.closePath();
    if (!el.strokeOnly) g.fill();
    if (el.border || el.strokeOnly) g.stroke();
  } else if (kind === "star") {
    const outer = Math.min(bw, bh) * 0.5,
      inner = outer * 0.45;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? outer : inner;
      if (i === 0) g.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      else g.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    g.closePath();
    if (!el.strokeOnly) g.fill();
    if (el.border || el.strokeOnly) g.stroke();
  } else {
    roundBox(g, -bw / 2, -bh / 2, bw, bh, r);
    if (!el.strokeOnly) g.fill();
    if (el.border || el.strokeOnly) g.stroke();
  }
  g.restore();
}

function drawText(g, el, vars, cw, ch, localT, dur, enter, p) {
  const rawText = resolveVars(el.text ?? "", vars);
  if (!rawText) return;
  const s = Math.round(Math.min(cw, ch) * (el.size ?? 0.075));
  const font = el.font || "'Segoe UI', 'Open Sans', system-ui, sans-serif";
  g.font = `${el.weight || 800} ${s}px ${font}`;
  g.textAlign = el.align || "center";
  g.textBaseline = "middle";
  const lines = rawText.split("\n");
  const maxW = Math.max(...lines.map((l) => g.measureText(l).width), s);
  const padX = s * 0.55,
    padY = s * 0.42;
  const boxW = Math.min(cw * 0.92, maxW + padX * 2);
  const lineH = s * 1.24;
  const boxH = lines.length * lineH + padY;

  if (el.bg) {
    g.save();
    g.fillStyle = el.bg;
    roundBox(g, -boxW / 2, -boxH / 2, boxW, boxH, Math.min(boxH * 0.28, s * 0.45));
    g.fill();
    if (el.accentBar) {
      g.fillStyle = el.accent || "#38bdf8";
      roundBox(g, -boxW / 2, -boxH / 2, Math.max(5, s * 0.14), boxH, 4);
      g.fill();
    }
    if (el.border) {
      g.strokeStyle = el.border;
      g.lineWidth = Math.max(1.5, s * 0.04);
      roundBox(g, -boxW / 2, -boxH / 2, boxW, boxH, Math.min(boxH * 0.28, s * 0.45));
      g.stroke();
    }
    g.restore();
  }

  if (el.calloutLine) {
    g.save();
    g.strokeStyle = el.accent || "#38bdf8";
    g.lineWidth = Math.max(2, s * 0.08);
    g.beginPath();
    g.moveTo(-boxW / 2 + s * 0.2, boxH / 2);
    g.lineTo(-boxW / 2 - s * 1.2 * enter, boxH / 2 + s * 1.1 * enter);
    g.stroke();
    g.fillStyle = el.accent || "#38bdf8";
    g.beginPath();
    g.arc(-boxW / 2 - s * 1.2 * enter, boxH / 2 + s * 1.1 * enter, s * 0.16, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  let ink = el.color || "#ffffff";
  if (el.gradientTo) {
    const grad = g.createLinearGradient(-maxW / 2, -s / 2, maxW / 2, s / 2);
    grad.addColorStop(0, ink);
    grad.addColorStop(1, el.gradientTo);
    ink = grad;
  }

  if (el.anim === "maskWipe") {
    g.save();
    g.beginPath();
    g.rect(-boxW / 2 - 4, -boxH / 2 - 4, (boxW + 8) * enter, boxH + 8);
    g.clip();
  }

  if (el.shadow !== false) {
    g.shadowColor = "rgba(0,0,0,0.55)";
    g.shadowBlur = s * 0.24;
    g.shadowOffsetY = s * 0.06;
  }

  const allChars = graphemes(rawText);
  const visibleChars =
    el.anim === "typewriter" ? Math.ceil(Math.min(1, p * 1.15) * allChars.length) : allChars.length;
  let consumed = 0;

  for (const [i, line] of lines.entries()) {
    const y = (i - (lines.length - 1) / 2) * lineH;
    const chars = graphemes(line);
    if (el.anim === "wordStagger") {
      const words = line.split(/(\s+)/);
      const totalWords = Math.max(1, words.filter((w) => w.trim()).length);
      let curX = -g.measureText(line).width / 2;
      let wIdx = 0;
      g.save();
      g.textAlign = "left";
      for (const word of words) {
        const ww = g.measureText(word).width;
        if (word.trim()) {
          const wp = evalEase(
            (localT / Math.max(0.25, dur * 0.75) - (wIdx / totalWords) * 0.55) * 2.2,
            el.ease || "spring",
          );
          g.save();
          g.globalAlpha *= Math.max(0, Math.min(1, wp));
          g.translate(curX, y + (1 - wp) * s * 0.6);
          if (el.outline) {
            g.strokeStyle = "#0b0d17";
            g.lineWidth = s * 0.1;
            g.strokeText(word, 0, 0);
          }
          g.fillStyle = ink;
          g.fillText(word, 0, 0);
          g.restore();
          wIdx++;
        }
        curX += ww;
      }
      g.restore();
    } else {
      const slice =
        el.anim === "typewriter"
          ? chars.slice(0, Math.max(0, visibleChars - consumed)).join("")
          : line;
      consumed += chars.length + 1;
      if (el.outline) {
        g.strokeStyle = "#0b0d17";
        g.lineWidth = s * 0.1;
        g.lineJoin = "round";
        g.strokeText(slice, 0, y, cw * 0.88);
      }
      g.fillStyle = ink;
      g.fillText(slice, 0, y, cw * 0.88);
    }
  }

  if (el.anim === "typewriter" && Math.floor(localT * 4) % 2 === 0 && visibleChars < allChars.length) {
    const cx = Math.min(cw * 0.42, g.measureText(lines.at(-1) || "").width * 0.52);
    g.fillStyle = el.accent || "#38bdf8";
    g.fillRect(cx, -s * 0.45, Math.max(3, s * 0.08), s * 0.9);
  }

  if (el.anim === "maskWipe") g.restore();
  if (el.underline) {
    g.fillStyle = el.accent || "#38bdf8";
    g.fillRect(-boxW * 0.46, boxH / 2 - Math.max(4, s * 0.09), boxW * 0.92 * enter, Math.max(4, s * 0.09));
  }
}

function drawSvg(g, el, cw, ch, progress, accent) {
  const path = getPath(el.path || "");
  if (!path) return;
  const size = Math.min(cw, ch) * (el.size ?? 0.24);
  g.save();
  g.translate(-size / 2, -size / 2);
  g.scale(size / 100, size / 100);
  if (el.drawStroke) {
    const dashLen = 600;
    g.strokeStyle = el.accent || el.color || accent;
    g.lineWidth = el.strokeWidth ?? 6;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.setLineDash([dashLen, dashLen]);
    g.lineDashOffset = dashLen * (1 - progress);
    g.stroke(path);
    g.setLineDash([]);
    if (progress > 0.7 && el.fillAfter !== false) {
      g.globalAlpha *= (progress - 0.7) / 0.3;
      g.fillStyle = el.color || accent;
      g.fill(path);
    }
  } else {
    g.fillStyle = el.color || accent;
    g.fill(path);
    if (el.border) {
      g.strokeStyle = el.border;
      g.lineWidth = 4;
      g.stroke(path);
    }
  }
  g.restore();
}

function drawChart(g, el, vars, cw, ch, enter, p, accent) {
  const values = Array.isArray(el.values) && el.values.length ? el.values : [24, 58, 41, 86];
  const labels = Array.isArray(el.labels) ? el.labels : [];
  const palette = el.palette || [accent, "#60a5fa", "#a78bfa", "#34d399", "#fbbf24", "#f87171"];
  const kind = el.chartKind || "bar";
  const boxW = cw * (el.w ?? 0.56);
  const boxH = ch * (el.h ?? 0.42);
  const s = Math.max(12, Math.min(cw, ch) * 0.032);
  const title = resolveVars(el.text || "", vars);

  g.save();
  g.fillStyle = el.bg || "rgba(13, 18, 34, 0.86)";
  roundBox(g, -boxW / 2, -boxH / 2, boxW, boxH, s * 0.9);
  g.fill();
  g.strokeStyle = el.border || "rgba(255,255,255,0.14)";
  g.lineWidth = 2;
  g.stroke();

  if (title) {
    g.fillStyle = "#f1f5f9";
    g.font = `700 ${Math.round(s * 1.15)}px system-ui, sans-serif`;
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillText(title, -boxW / 2 + s, -boxH / 2 + s * 0.75, boxW - s * 2);
  }

  const top = -boxH / 2 + (title ? s * 2.8 : s);
  const left = -boxW / 2 + s * 1.2;
  const innerW = boxW - s * 2.4;
  const innerH = boxH / 2 - s * 1.5 - top;
  const maxV = Math.max(1e-5, ...values.map((x) => Math.abs(x)));

  if (kind === "kpi") {
    const target = Number(values[0]) || 0;
    const shown = target * enter;
    const unit = el.unit || "";
    const formatted =
      Math.abs(target) >= 100 ? Math.round(shown).toLocaleString("ru-RU") : shown.toFixed(1);
    g.fillStyle = accent;
    g.font = `800 ${Math.round(Math.min(innerW * 0.28, innerH * 0.62))}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(formatted + unit, 0, top + innerH * 0.45);
    if (labels[0]) {
      g.fillStyle = "rgba(226,232,240,0.8)";
      g.font = `600 ${Math.round(s)}px system-ui, sans-serif`;
      g.fillText(labels[0], 0, top + innerH * 0.85, innerW);
    }
  } else if (kind === "progress") {
    const pct = Math.max(0, Math.min(1, (Number(values[0]) || 75) / (el.max || 100)));
    const barH = Math.min(s * 1.4, innerH * 0.35);
    const barY = top + (innerH - barH) / 2;
    g.fillStyle = "rgba(255,255,255,0.14)";
    roundBox(g, left, barY, innerW, barH, barH / 2);
    g.fill();
    g.fillStyle = accent;
    roundBox(g, left, barY, Math.max(barH, innerW * pct * enter), barH, barH / 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.font = `700 ${Math.round(s * 1.25)}px system-ui, sans-serif`;
    g.textAlign = "right";
    g.textBaseline = "bottom";
    g.fillText(Math.round(pct * enter * 100) + "%", left + innerW, barY - s * 0.35);
  } else if (kind === "donut") {
    const sum = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const rad = Math.min(innerW, innerH) * 0.42;
    const cx = -innerW * 0.16,
      cy = top + innerH * 0.5;
    let ang = -Math.PI / 2;
    values.forEach((v, i) => {
      const slice = ((Math.max(0, v) / sum) * Math.PI * 2) * enter;
      g.beginPath();
      g.arc(cx, cy, rad, ang, ang + slice);
      g.strokeStyle = palette[i % palette.length];
      g.lineWidth = Math.max(8, rad * 0.38);
      g.stroke();
      ang += slice;
      const ly = top + innerH * 0.18 + i * s * 1.25;
      if (ly < top + innerH) {
        g.fillStyle = palette[i % palette.length];
        g.fillRect(cx + rad * 1.45, ly, s * 0.7, s * 0.7);
        g.fillStyle = "#e2e8f0";
        g.font = `600 ${Math.round(s * 0.85)}px system-ui, sans-serif`;
        g.textAlign = "left";
        g.textBaseline = "middle";
        g.fillText((labels[i] || `Ряд ${i + 1}`) + ` · ${v}`, cx + rad * 2.4, ly + s * 0.35);
      }
    });
  } else if (kind === "line") {
    g.strokeStyle = "rgba(255,255,255,0.12)";
    g.lineWidth = 1;
    for (let r = 0; r <= 3; r++) {
      const gy = top + (innerH * r) / 3;
      g.beginPath();
      g.moveTo(left, gy);
      g.lineTo(left + innerW, gy);
      g.stroke();
    }
    const step = values.length > 1 ? innerW / (values.length - 1) : innerW;
    const pts = values.map((v, i) => [
      left + i * step,
      top + innerH - (Math.max(0, v) / maxV) * innerH * 0.9,
    ]);
    const shown = Math.max(1, pts.length * enter);
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i > shown) break;
      const [px, py] = pts[i];
      if (i === 0) g.moveTo(px, py);
      else if (i <= Math.floor(shown)) g.lineTo(px, py);
      else {
        const frac = shown - Math.floor(shown);
        const [ox, oy] = pts[i - 1];
        g.lineTo(ox + (px - ox) * frac, oy + (py - oy) * frac);
      }
    }
    g.strokeStyle = accent;
    g.lineWidth = Math.max(3, s * 0.22);
    g.lineJoin = "round";
    g.lineCap = "round";
    g.stroke();
    pts.forEach(([px, py], i) => {
      if (i <= shown) {
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(px, py, Math.max(4, s * 0.28), 0, Math.PI * 2);
        g.fill();
        if (labels[i]) {
          g.fillStyle = "rgba(226,232,240,0.8)";
          g.font = `600 ${Math.round(s * 0.72)}px system-ui, sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "top";
          g.fillText(labels[i], px, top + innerH + s * 0.2);
        }
      }
    });
  } else if (kind === "equalizer") {
    const bars = Math.max(6, values.length);
    const step = innerW / bars;
    const bw = step * 0.62;
    values.forEach((v, i) => {
      const wave = 0.55 + 0.45 * Math.sin(p * Math.PI * 8 + i * 0.9);
      const hVal = Math.max(4, (Math.max(0.1, v) / maxV) * innerH * 0.85 * wave * enter);
      const bx = left + i * step + (step - bw) / 2;
      const by = top + innerH / 2 - hVal / 2;
      g.fillStyle = palette[i % palette.length];
      roundBox(g, bx, by, bw, hVal, Math.min(8, bw * 0.5));
      g.fill();
    });
  } else {
    // Bar chart
    const step = innerW / values.length;
    const bw = step * 0.66;
    values.forEach((v, i) => {
      const hVal = (Math.max(0, v) / maxV) * (innerH - s * 1.4) * enter;
      const bx = left + i * step + (step - bw) / 2;
      const by = top + innerH - s * 0.9 - hVal;
      g.fillStyle = palette[i % palette.length];
      roundBox(g, bx, by, bw, Math.max(2, hVal), Math.min(8, bw * 0.25));
      g.fill();
      g.fillStyle = "#ffffff";
      g.font = `700 ${Math.round(s * 0.78)}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "bottom";
      g.fillText(String(Math.round(v * enter)), bx + bw / 2, by - 4);
      if (labels[i]) {
        g.fillStyle = "rgba(226,232,240,0.85)";
        g.font = `500 ${Math.round(s * 0.7)}px system-ui, sans-serif`;
        g.textBaseline = "top";
        g.fillText(labels[i], bx + bw / 2, top + innerH - s * 0.75, step * 0.95);
      }
    });
  }
  g.restore();
}

function drawCode(g, el, vars, cw, ch, enter) {
  const code = resolveVars(el.code || el.text || "", vars);
  const lines = code.split("\n").slice(0, 14);
  const boxW = cw * (el.w ?? 0.68);
  const s = Math.max(12, Math.min(cw, ch) * (el.size ?? 0.028));
  const lineH = s * 1.5;
  const headerH = s * 1.9;
  const boxH = headerH + lines.length * lineH + s * 0.9;
  g.save();
  g.fillStyle = el.bg || "#0d1117";
  roundBox(g, -boxW / 2, -boxH / 2, boxW, boxH, s * 0.6);
  g.fill();
  g.strokeStyle = "#30363d";
  g.lineWidth = 2;
  g.stroke();

  // Window chrome dots
  ["#ff5f56", "#ffbd2e", "#27c93f"].forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(-boxW / 2 + s * (1 + i * 0.95), -boxH / 2 + headerH / 2, s * 0.28, 0, Math.PI * 2);
    g.fill();
  });
  if (el.name) {
    g.fillStyle = "#8b949e";
    g.font = `600 ${Math.round(s * 0.85)}px ui-monospace, monospace`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(el.name, 0, -boxH / 2 + headerH / 2);
  }
  const kwRe = /\b(const|let|var|function|return|import|from|export|if|else|for|async|await|def|class)\b/;
  const shownLines = Math.ceil(lines.length * enter);
  g.font = `500 ${Math.round(s)}px ui-monospace, 'Liberation Mono', monospace`;
  g.textAlign = "left";
  g.textBaseline = "middle";
  lines.forEach((ln, idx) => {
    if (idx >= shownLines) return;
    const ly = -boxH / 2 + headerH + s * 0.4 + idx * lineH + lineH / 2;
    if (ln.startsWith("+ ")) {
      g.fillStyle = "rgba(46,160,67,0.22)";
      g.fillRect(-boxW / 2 + 2, ly - lineH / 2, boxW - 4, lineH);
    } else if (ln.startsWith("- ")) {
      g.fillStyle = "rgba(248,81,73,0.22)";
      g.fillRect(-boxW / 2 + 2, ly - lineH / 2, boxW - 4, lineH);
    }
    g.fillStyle = "#6e7681";
    g.fillText(String(idx + 1).padStart(2, " "), -boxW / 2 + s * 0.65, ly);
    const trimmed = ln.trimStart();
    let x = -boxW / 2 + s * 2.5;
    if (trimmed.startsWith("//") || trimmed.startsWith("#")) {
      g.fillStyle = "#8b949e";
      g.fillText(ln, x, ly, boxW - s * 3.1);
    } else {
      for (const tok of ln.split(/(\s+|"[^"]*"|'[^']*')/)) {
        if (!tok) continue;
        if (tok.startsWith('"') || tok.startsWith("'")) g.fillStyle = "#a5d6ff";
        else if (kwRe.test(tok)) g.fillStyle = "#ff7b72";
        else if (/^\d+(\.\d+)?$/.test(tok)) g.fillStyle = "#79c0ff";
        else g.fillStyle = "#e6edf3";
        g.fillText(tok, x, ly);
        x += g.measureText(tok).width;
        if (x > boxW / 2 - s) break;
      }
    }
  });
  g.restore();
}

function drawCaption(g, el, vars, cw, ch, localT, dur, p) {
  const text = resolveVars(el.text || "", vars);
  if (!text) return;
  const s = Math.round(Math.min(cw, ch) * (el.size ?? 0.056));
  g.font = `800 ${s}px system-ui, sans-serif`;
  g.textBaseline = "middle";
  const words = text.trim().split(/\s+/);
  const activeIdx = Math.min(words.length - 1, Math.floor(p * words.length));
  const fullW = g.measureText(text).width;
  const padX = s * 0.6,
    padY = s * 0.45;
  const boxW = Math.min(cw * 0.9, fullW + padX * 2);
  if (el.bg) {
    g.fillStyle = el.bg;
    roundBox(g, -boxW / 2, -s * 0.8 - padY * 0.1, boxW, s * 1.6 + padY * 0.2, s * 0.36);
    g.fill();
  }
  const scale = Math.min(1, (cw * 0.84) / Math.max(1, fullW));
  g.save();
  g.scale(scale, 1);
  let x = -fullW / 2;
  g.textAlign = "left";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const ww = g.measureText(w + (i < words.length - 1 ? " " : "")).width;
    const isHot = i === activeIdx;
    const lift =
      el.anim === "bounce" && isHot
        ? Math.sin(Math.PI * ((p * words.length) % 1)) * s * 0.28
        : 0;
    if (isHot && el.anim === "pill") {
      g.fillStyle = el.accent || "#38bdf8";
      roundBox(g, x - s * 0.12, -s * 0.62, g.measureText(w).width + s * 0.24, s * 1.24, s * 0.22);
      g.fill();
    }
    g.fillStyle =
      isHot && el.anim === "pill"
        ? "#0b1020"
        : isHot
          ? el.accent || "#38bdf8"
          : el.color || "#ffffff";
    g.fillText(w, x, -lift);
    x += ww;
  }
  g.restore();
}

function drawTransition(g, el, cw, ch, p) {
  const kind = el.anim || "flash";
  const color = el.color || el.accent || "#ffffff";
  g.save();
  if (kind === "flash") {
    const alpha = Math.sin(Math.PI * p) * 0.92;
    g.fillStyle = color;
    g.globalAlpha = alpha;
    g.fillRect(-cw / 2, -ch / 2, cw, ch);
  } else if (kind === "wipe") {
    const x = -cw / 2 + cw * evalEase(p, "inOut") * 1.1;
    g.fillStyle = color;
    g.fillRect(x - cw * 0.18, -ch / 2, cw * 0.18, ch);
  } else if (kind === "iris") {
    const maxR = Math.hypot(cw, ch) * 0.55;
    const r = maxR * (p < 0.5 ? 1 - p * 2 : (p - 0.5) * 2);
    g.fillStyle = el.bg || "#05070f";
    g.beginPath();
    g.rect(-cw / 2, -ch / 2, cw, ch);
    g.arc(0, 0, Math.max(0, r), 0, Math.PI * 2, true);
    g.fill("evenodd");
  } else if (kind === "glitch") {
    const bars = 8;
    const seed = Math.floor(p * 18);
    for (let i = 0; i < bars; i++) {
      const h = ch / bars;
      const shift = (((seed * 37 + i * 71) % 21) - 10) * cw * 0.014;
      g.fillStyle = i % 2 === 0 ? "#22d3ee99" : "#f43f5e99";
      g.globalAlpha = Math.sin(Math.PI * p) * 0.65;
      g.fillRect(-cw / 2 + shift, -ch / 2 + i * h, cw, h * 0.55);
    }
  }
  g.restore();
}

// 24+ deterministic animation transforms combining CutLab's 18 motion curves
// plus 6 pro kinetic transforms. Pure functions of (phase, u, ease, out, w, h).
export const HYPER_TRANSFORMS = [
  "drift",
  "springPop",
  "hang",
  "rush",
  "spinIn",
  "pulseSlow",
  "waveIn",
  "unfold",
  "glideRight",
  "jumpCut",
  "orbitIn",
  "swingIn",
  "revealCenter",
  "floatUp",
  "ribbon",
  "stomp",
  "flipCard",
  "zigzag",
  "glitch",
  "blurIn",
  "elasticBounce",
  "cinematicReveal",
  "rotate3d",
  "typeSlide",
];

export const HYPER_TRANSFORM_LABELS = {
  drift: "Парение",
  springPop: "Пружина",
  hang: "Маятник",
  rush: "Наезд",
  spinIn: "Вихрь",
  pulseSlow: "Пульс",
  waveIn: "Волна",
  unfold: "Раскрытие",
  glideRight: "Пролёт",
  jumpCut: "Ступени",
  orbitIn: "Орбита",
  swingIn: "Качели",
  revealCenter: "Из центра",
  floatUp: "Воздушный шар",
  ribbon: "Лента",
  stomp: "Удар",
  flipCard: "Переворот",
  zigzag: "Зигзаг",
  glitch: "Глитч",
  blurIn: "Из размытия",
  elasticBounce: "Эластичный отскок",
  cinematicReveal: "Кино-раскрытие",
  rotate3d: "3D-поворот",
  typeSlide: "Слайд-набор",
};

export function evalAnimTransform(ctx, id, phase, u, easeVal, outVal, width, height) {
  const tau = Math.PI * 2;
  const t = Math.max(0, Math.min(1, phase / 0.72));
  const q = 1 - t;
  const a = Math.sin(u * tau);
  const zoom = (k) => ctx.scale(k, k);
  switch (id) {
    case "revealCenter": {
      const half = width * (1 - q * q) * 0.52;
      ctx.beginPath();
      ctx.rect(-half, -height, 2 * half, 2 * height);
      ctx.clip();
      return;
    }
    case "floatUp":
      ctx.translate(width * 0.025 * Math.sin(tau * u), height * (0.35 * q * q - 0.05 * u));
      ctx.rotate(0.05 * a);
      return;
    case "ribbon":
      ctx.translate(-width * 0.6 * q ** 3, 0);
      ctx.transform(1, 0, 0.7 * q * q, 1, 0, 0);
      return;
    case "stomp": {
      const impact = Math.max(0, (t - 0.4) / 0.6);
      const squash = Math.sin(impact * tau * 1.5) * (1 - impact) * 0.25;
      ctx.translate(0, -height * 0.24 * Math.max(0, 1 - t / 0.4) ** 2);
      ctx.scale(1 + squash, 1 - squash);
      return;
    }
    case "flipCard":
      ctx.scale(Math.max(0.006, Math.sin((t * Math.PI) / 2)), 1);
      ctx.rotate(-0.18 * q);
      return;
    case "zigzag":
      ctx.translate(width * 0.3 * q * q * Math.cos(tau * t * 1.6), -height * 0.32 * q * q);
      return;
    case "drift":
      ctx.translate(0, a * 0.035 * height);
      return;
    case "springPop":
      zoom(Math.max(0.05, 1 - 0.85 * q * q * Math.cos(t * 10)));
      return;
    case "hang":
      ctx.rotate(0.21 * Math.sin(u * 2 * tau) * Math.exp(-1.4 * u));
      return;
    case "rush":
      zoom(1 + 1.4 * q ** 3 + 0.12 * u);
      return;
    case "spinIn":
      ctx.rotate(-2.9 * q * q);
      zoom(0.4 + 0.6 * t);
      return;
    case "pulseSlow":
      zoom(1 + 0.07 * Math.sin(u * tau * 3));
      return;
    case "waveIn":
      ctx.translate(-width * 0.4 * q * q, Math.sin(phase * 12) * q * 0.13 * height);
      return;
    case "unfold":
      ctx.scale(1, Math.max(0.001, 1 - q ** 4));
      return;
    case "glideRight":
      ctx.translate(width * (0.6 * q ** 3 - 0.12 * u - 0.25 * (1 - outVal)), 0);
      return;
    case "jumpCut":
      ctx.translate(0, Math.floor(q * 5) * height * 0.04);
      return;
    case "orbitIn":
      ctx.translate(Math.cos(tau * t) * q * 0.22 * width, Math.sin(tau * t) * q * 0.25 * height);
      return;
    case "swingIn":
      ctx.rotate(0.75 * q * q);
      ctx.translate(0, -height * 0.32 * q * q);
      return;
    case "glitch": {
      const hit = Math.sin(u * 78) > 0.82 ? 1 : 0;
      const sx = hit ? Math.sin(u * 190) * width * 0.045 : 0;
      const sy = hit ? Math.cos(u * 140) * height * 0.015 : 0;
      ctx.translate(sx, sy);
      if (hit) ctx.transform(1, 0, Math.sin(u * 210) * 0.18, 1, 0, 0);
      return;
    }
    case "blurIn": {
      const px = Math.round(q * 14);
      if (px > 0 && "filter" in ctx) ctx.filter = `blur(${px}px)`;
      zoom(1.12 - 0.12 * t);
      return;
    }
    case "elasticBounce": {
      const decay = Math.exp(-5.5 * t);
      const scale = Math.max(0.1, 1 - decay * Math.cos(t * 14));
      ctx.translate(0, height * 0.14 * decay * Math.abs(Math.sin(t * 9)));
      zoom(scale);
      return;
    }
    case "cinematicReveal": {
      const halfH = height * (1 - q * q) * 0.55;
      ctx.beginPath();
      ctx.rect(-width, -halfH, width * 2, halfH * 2);
      ctx.clip();
      zoom(1.06 - 0.06 * easeVal);
      return;
    }
    case "rotate3d": {
      const tilt = Math.cos(q * Math.PI * 0.48);
      ctx.transform(Math.max(0.05, tilt), -0.14 * q, 0.22 * q, 1, 0, height * 0.1 * q);
      return;
    }
    case "typeSlide":
      ctx.translate(-width * 0.18 * (1 - easeVal), 0);
      ctx.beginPath();
      ctx.rect(-width * 0.5, -height, width * Math.max(0.02, easeVal), height * 2);
      ctx.clip();
      return;
    default:
      return;
  }
}

function renderElement(g, el, comp, t, runtimeCtx, depth) {
  const start = Number(el.start ?? 0);
  const dur = Math.max(0.05, Number(el.duration ?? comp.duration));
  if (el.hidden || t < start || t >= start + dur) return;
  const localT = t - start;
  const cw = comp.width,
    ch = comp.height;
  const beat = el.beatSync ? computeBeatPulse(t, runtimeCtx.beatMarkers) : 0;
  const speech = el.speechSync ? computeSpeechActive(t, runtimeCtx.speechIntervals) : false;

  const drawPass = (passT, alphaScale) => {
    const lp = Math.max(0, passT - start);
    const lpp = Math.max(0, Math.min(1, lp / dur));
    const lent = evalEase(Math.min(1, lp / Math.min(0.65, dur * 0.5)), el.ease || "out");
    const exit = evalEase(Math.min(1, (dur - lp) / Math.min(0.4, dur * 0.3)), "out");
    const x = evalProperty(el, "x", lp, el.x ?? 0.5) * cw;
    const y = evalProperty(el, "y", lp, el.y ?? 0.5) * ch;
    let sc = evalProperty(el, "scale", lp, el.scale ?? 1) * (1 + beat * 0.14);
    if (speech) sc *= 1.05;
    const rot = (evalProperty(el, "rotation", lp, el.rotation ?? 0) * Math.PI) / 180;
    const baseOp = evalProperty(el, "opacity", lp, el.opacity ?? 1);
    const opacity =
      baseOp * alphaScale * (el.type === "transition" ? 1 : Math.min(1, lent * 1.4, exit * 1.4));
    const prog = evalProperty(el, "progress", lp, lpp);

    let dx = 0,
      dy = 0;
    if (el.anim === "slide") dx = (lent - 1) * cw * 0.25;
    else if (el.anim === "rise") dy = (1 - lent) * ch * 0.08;
    else if (el.anim === "kinetic") sc *= 0.6 + 0.4 * lent;

    g.save();
    g.translate(x + dx, y + dy);
    if (rot) g.rotate(rot);
    if (sc !== 1) g.scale(sc, sc);
    g.globalAlpha = Math.max(0, Math.min(1, opacity));

    if (el.type !== "transition" && HYPER_TRANSFORMS.includes(el.anim)) {
      const phase = Math.min(1, lp / Math.max(0.25, Math.min(1.6, dur * 0.65)));
      evalAnimTransform(g, el.anim, phase, lpp, lent, exit, cw, ch);
    }

    if (el.blur && "filter" in g) g.filter = `blur(${el.blur}px)`;

    const accent = el.accent || "#38bdf8";
    switch (el.type) {
      case "shape":
        drawShape(g, el, cw, ch, lpp, lent, accent);
        break;
      case "text":
        drawText(g, el, comp.variables, cw, ch, lp, dur, lent, lpp);
        break;
      case "svg":
        drawSvg(g, el, cw, ch, prog, accent);
        break;
      case "chart":
        drawChart(g, el, comp.variables, cw, ch, lent, lpp, accent);
        break;
      case "code":
        drawCode(g, el, comp.variables, cw, ch, lent);
        break;
      case "caption":
        drawCaption(g, el, comp.variables, cw, ch, lp, dur, lpp);
        break;
      case "transition":
        drawTransition(g, el, cw, ch, lpp);
        break;
      case "subcomp": {
        const sub = comp.subCompositions?.[el.refId];
        if (sub && depth < 4) {
          g.translate(-cw / 2, -ch / 2);
          seekComposition(sub, lp, g, { ...runtimeCtx, width: cw, height: ch, _depth: depth + 1 });
        }
        break;
      }
    }
    g.restore();
  };

  if (el.motionBlur && localT > 0.025 && localT < Math.min(0.65, dur * 0.5)) {
    drawPass(t - 0.024, 0.2);
    drawPass(t - 0.012, 0.35);
  }
  drawPass(t, 1);
}

export function seekComposition(comp, timeSec, ctx, runtimeCtx = {}) {
  if (!comp || !ctx) return { frame: 0, time: 0 };
  const fps = comp.fps || 30;
  const clamped = Math.max(0, Math.min(comp.duration || 4, Number(timeSec) || 0));
  const frame = Math.floor(clamped * fps);
  const t = frame / fps;
  const targetW = runtimeCtx.width || ctx.canvas?.width || comp.width;
  const targetH = runtimeCtx.height || ctx.canvas?.height || comp.height;
  const depth = runtimeCtx._depth || 0;

  ctx.save();
  if (depth === 0) {
    ctx.scale(targetW / comp.width, targetH / comp.height);
  }
  if (comp.background && comp.background !== "transparent") {
    ctx.fillStyle = comp.background;
    ctx.fillRect(0, 0, comp.width, comp.height);
  }

  // Optional 3D-style camera push / pan / tilt
  if (comp.camera) {
    const p = t / Math.max(0.1, comp.duration || 4);
    const zoom = 1 + (comp.camera.push || 0) * p;
    const panX = (comp.camera.panX || 0) * p * comp.width;
    const panY = (comp.camera.panY || 0) * p * comp.height;
    ctx.translate(comp.width / 2 + panX, comp.height / 2 + panY);
    ctx.scale(zoom, zoom);
    if (comp.camera.tilt) ctx.rotate(((comp.camera.tilt * p) * Math.PI) / 180);
    ctx.translate(-comp.width / 2, -comp.height / 2);
  }

  const ordered = [...(comp.elements || [])].sort(
    (a, b) => (a.track ?? 0) - (b.track ?? 0),
  );
  for (const el of ordered) {
    renderElement(ctx, el, comp, t, runtimeCtx, depth);
  }
  ctx.restore();
  return { frame, time: t };
}
