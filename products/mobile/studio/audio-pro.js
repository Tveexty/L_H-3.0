import { esc, toast } from "../common.js";

export const EQ_LABELS = ["60 Гц", "230 Гц", "910 Гц", "3.6 кГц", "14 кГц"];

function encodeWav(audioBuffer) {
  const numCh = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const length = audioBuffer.length;
  const bytes = new ArrayBuffer(44 + length * numCh * 2);
  const view = new DataView(bytes);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + length * numCh * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, length * numCh * 2, true);
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const s = Math.max(-1, Math.min(1, audioBuffer.getChannelData(ch)[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([bytes], { type: "audio/wav" });
}

export async function extractAudioWav(videoBlob) {
  const ctx = new OfflineAudioContext(1, 1, 48000);
  const decoded = await ctx.decodeAudioData(await videoBlob.arrayBuffer());
  return encodeWav(decoded);
}

export async function computeNormalizationDb(audioBlob, targetDb = -1) {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const decoded = await ctx.decodeAudioData(await audioBlob.arrayBuffer());
  const data = decoded.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i += 2) {
    const v = Math.abs(data[i]);
    if (v > peak) peak = v;
  }
  if (peak < 1e-4) return 0;
  const peakDb = 20 * Math.log10(peak);
  return Math.max(-18, Math.min(18, Number((targetDb - peakDb).toFixed(1))));
}

export async function detectSpeechIntervals(audioBlob, threshold = 0.035, minPause = 0.35) {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const decoded = await ctx.decodeAudioData(await audioBlob.arrayBuffer());
  const data = decoded.getChannelData(0);
  const sr = decoded.sampleRate;
  const win = Math.floor(sr * 0.05);
  const intervals = [];
  let inSpeech = false,
    start = 0,
    silenceDur = 0;
  for (let i = 0; i < data.length; i += win) {
    let sum = 0;
    const end = Math.min(data.length, i + win);
    for (let j = i; j < end; j++) sum += data[j] * data[j];
    const rms = Math.sqrt(sum / Math.max(1, end - i));
    const t = i / sr;
    if (rms >= threshold) {
      if (!inSpeech) {
        inSpeech = true;
        start = t;
      }
      silenceDur = 0;
    } else if (inSpeech) {
      silenceDur += 0.05;
      if (silenceDur >= minPause) {
        intervals.push([Number(start.toFixed(2)), Number(Math.max(start + 0.05, t - silenceDur).toFixed(2))]);
        inSpeech = false;
      }
    }
  }
  if (inSpeech) intervals.push([Number(start.toFixed(2)), Number(decoded.duration.toFixed(2))]);
  return intervals;
}

export function splitClipAtBeats(d, index) {
  const c = d.clips[index];
  const beats = (c?.beats || []).filter((b) => b > c.start + 0.2 && b < c.end - 0.2).sort((a, b) => a - b);
  if (!beats.length) throw Error("Сначала нажмите «Метки по ритму» на выбранном клипе");
  const pts = [c.start, ...beats, c.end];
  const pieces = [];
  for (let i = 0; i < pts.length - 1; i++) {
    pieces.push({
      ...c,
      start: pts[i],
      end: pts[i + 1],
      transition: i === 0 ? c.transition : "none",
      audioIn: i === 0 ? c.audioIn : 0,
      audioOut: i === pts.length - 2 ? c.audioOut : 0,
    });
  }
  d.clips.splice(index, 1, ...pieces);
  return pieces.length;
}

export function mountAudioProPanel(root, { d, history, change, render, getActiveClip, getIndex }) {
  const tracks = d.tracks || [];
  root.innerHTML = `
    <div class="audio-pro">
      <div class="row">
        <button id="apExtract">Извлечь аудио из клипа</button>
        <button id="apBeatCut">Нарезка по ритму</button>
        <button id="apSilence">Удалить тишину</button>
        <button id="apAutoDuck">Авто-приглушение (Duck)</button>
      </div>
      <div class="ap-tracks">
        ${
          tracks.length
            ? tracks
                .map(
                  (t, i) => `
          <div class="ap-track" data-ti="${i}">
            <div class="row">
              <strong class="grow">${i + 1}. ${esc(t.name)}</strong>
              <button class="ap-mute${t.muted ? " active" : ""}" data-m="${i}">M</button>
              <button class="ap-solo${t.solo ? " active" : ""}" data-s="${i}">S</button>
              <button class="ap-norm" data-n="${i}">Норм.</button>
            </div>
            <div class="ap-eq">
              ${EQ_LABELS.map(
                (lbl, bi) => `<label>${lbl}<input type="range" min="-12" max="12" step="0.5" data-eq="${i}:${bi}" value="${(t.eq || [0, 0, 0, 0, 0])[bi]}"></label>`,
              ).join("")}
            </div>
            ${t.duckIntervals?.length ? `<small>Ducking интервалов: ${t.duckIntervals.length}</small>` : ""}
          </div>`,
                )
                .join("")
            : `<small>Добавьте аудиодорожки выше или извлеките звук из видеоклипа.</small>`
        }
      </div>
    </div>
  `;

  root.querySelector("#apExtract").onclick = async () => {
    const c = getActiveClip?.();
    if (!c?.blob) return toast("Сначала добавьте видеоклип");
    try {
      const wav = await extractAudioWav(c.blob);
      history.checkpoint();
      (d.tracks ??= []).push({
        blob: wav,
        name: "Аудио · " + (c.name || "клип"),
        volume: 0.9,
        offset: 0,
      });
      change();
      render?.();
      toast("Аудио извлечено на отдельную дорожку");
    } catch (err) {
      toast("Не удалось извлечь аудио: " + err.message);
    }
  };

  root.querySelector("#apBeatCut").onclick = () => {
    try {
      history.checkpoint();
      const count = splitClipAtBeats(d, getIndex());
      change();
      render?.();
      toast("Клип нарезан по ритму на " + count + " фрагм.");
    } catch (err) {
      toast(err.message);
    }
  };

  root.querySelector("#apSilence").onclick = async () => {
    const c = getActiveClip?.();
    if (!c?.blob) return toast("Выберите видеоклип");
    try {
      const segs = await detectSpeechIntervals(c.blob, 0.03, 0.35);
      const valid = segs
        .map(([s, e]) => [Math.max(c.start, s), Math.min(c.end, e)])
        .filter(([s, e]) => e - s > 0.15);
      if (!valid.length) return toast("Тишина не найдена или сигнал слишком тихий");
      history.checkpoint();
      const out = valid.map(([s, e], i) => ({
        ...c,
        start: s,
        end: e,
        transition: i === 0 ? c.transition : "none",
      }));
      d.clips.splice(getIndex(), 1, ...out);
      change();
      render?.();
      toast("Тишина удалена — осталось фрагментов: " + out.length);
    } catch (err) {
      toast("Ошибка анализа тишины: " + err.message);
    }
  };

  root.querySelector("#apAutoDuck").onclick = async () => {
    if (!d.tracks?.length) return toast("Добавьте минимум одну аудиодорожку");
    try {
      const src = d.tracks.find((t) => /озвуч|voice|голос|речь/i.test(t.name)) || getActiveClip?.();
      if (!src?.blob) return toast("Нет источника речи");
      const intervals = await detectSpeechIntervals(src.blob, 0.035, 0.3);
      history.checkpoint();
      for (const t of d.tracks) {
        if (t !== src) {
          t.duckIntervals = intervals;
          t.duckLevel = 0.25;
        }
      }
      change();
      toast("Приглушение фона настроено (" + intervals.length + " интерв.)");
      mountAudioProPanel(root, { d, history, change, render, getActiveClip, getIndex });
    } catch (err) {
      toast(err.message);
    }
  };

  root.querySelectorAll("[data-m]").forEach((btn) => {
    btn.onclick = () => {
      const t = d.tracks[Number(btn.dataset.m)];
      history.checkpoint();
      t.muted = !t.muted;
      change();
      mountAudioProPanel(root, { d, history, change, render, getActiveClip, getIndex });
    };
  });
  root.querySelectorAll("[data-s]").forEach((btn) => {
    btn.onclick = () => {
      const t = d.tracks[Number(btn.dataset.s)];
      history.checkpoint();
      t.solo = !t.solo;
      change();
      mountAudioProPanel(root, { d, history, change, render, getActiveClip, getIndex });
    };
  });
  root.querySelectorAll("[data-n]").forEach((btn) => {
    btn.onclick = async () => {
      const t = d.tracks[Number(btn.dataset.n)];
      try {
        const db = await computeNormalizationDb(t.blob, -1);
        history.checkpoint();
        t.gainDb = db;
        change();
        toast(`Нормализация: ${db >= 0 ? "+" : ""}${db} дБ`);
      } catch (err) {
        toast(err.message);
      }
    };
  });
  root.querySelectorAll("[data-eq]").forEach((inp) => {
    const [ti, bi] = inp.dataset.eq.split(":").map(Number);
    inp.onchange = () => {
      const t = d.tracks[ti];
      history.checkpoint();
      t.eq ??= [0, 0, 0, 0, 0];
      t.eq[bi] = Number(inp.value);
      change();
    };
  });
}
