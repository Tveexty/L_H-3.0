import { exactValue } from "./numeric-range";
import { $, click, dialog, modal, esc, choose, toast } from "./common";
// Layers live on the project clock, independently of the source video's speed.
export function audioLayers(d, history, change, render) {
  let layers = [];
  function close() {
    for (const { audio, nodes } of layers) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
      audio.removeAttribute("src");
      audio.load();
      for (const node of nodes) node.disconnect();
    }
    layers = [];
  }
  function start(ctx, mix) {
    close();
    for (const t of d.tracks || []) {
      const audio = new Audio(URL.createObjectURL(t.blob));
      const source = ctx.createMediaElementSource(audio),
        gain = ctx.createGain(),
        pan = ctx.createStereoPanner(),
        eq = ctx.createBiquadFilter();
      gain.gain.value = t.volume ?? 1;
      pan.pan.value = t.pan || 0;
      eq.type = "peaking";
      eq.frequency.value = 120;
      eq.gain.value = t.bass || 0;
      const nodes = [source, pan, eq, gain];
      source.connect(pan).connect(eq);
      if (t.compress) {
        const comp = ctx.createDynamicsCompressor();
        eq.connect(comp).connect(gain);
        nodes.push(comp);
      } else eq.connect(gain);
      gain.connect(mix);
      gain.connect(ctx.destination);
      layers.push({ audio, nodes, t });
    }
  }
  function sync(at) {
    for (const layer of layers) {
      const { audio, t } = layer;
      const sec = at - (t.offset || 0);
      if (sec < 0 || sec >= audio.duration) {
        audio.pause();
        continue;
      }
      if (audio.readyState === 0 || layer.failed) continue;
      if (Math.abs(sec - audio.currentTime) > 0.2) audio.currentTime = sec;
      if (audio.paused && !audio.ended)
        audio.play().catch(() => {
          layer.failed = true;
          toast("Не удалось воспроизвести " + t.name);
        });
    }
  }
  async function waveform(blob, canvas) {
    if (blob.size > 30000000) return;
    try {
      const ctx = new OfflineAudioContext(1, 1, 8000);
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      const samples = decoded.getChannelData(0),
        g = canvas.getContext("2d"),
        stride = Math.ceil(samples.length / canvas.width);
      g.fillStyle = "#bda6ff";
      for (let i = 0; i < canvas.width; i++) {
        let peak = 0;
        for (
          let j = i * stride;
          j < Math.min(samples.length, (i + 1) * stride);
          j += 4
        )
          peak = Math.max(peak, Math.abs(samples[j]));
        g.fillRect(i, 32 - peak * 32, 1, 1 + peak * 64);
      }
      canvas.hidden = false;
    } catch {
      canvas.hidden = true;
    }
  }
  function draw(container) {
    container.insertAdjacentHTML(
      "beforeend",
      '<div class="row"><button id="addTrack">+ Аудиодорожка</button><button id="subtitles">Субтитры</button></div><div class="mixer"></div>',
    );
    click("addTrack", () =>
      choose("audio/*", true, async (files) => {
        const tracks = [];
        for (const file of files) {
          if (file.size > 128 * 1024 * 1024)
            throw Error("Аудиодорожка больше 128 МиБ");
          const blob = new Blob([await file.arrayBuffer()], {
            type: file.type,
          });
          tracks.push({ blob, name: file.name, volume: 0.5, offset: 0 });
        }
        history.checkpoint();
        d.tracks = [...(d.tracks || []), ...tracks];
        change();
        return render();
      }),
    );
    for (const [i, t] of (d.tracks || []).entries()) {
      $(".mixer").insertAdjacentHTML(
        "beforeend",
        `<button class="wave" id="track${i}">${i + 1} · ${esc(t.name)} · ${Number(t.offset || 0).toFixed(1)} с · ${Math.round((t.volume ?? 1) * 100)} %<canvas width="480" height="64" hidden></canvas></button>`,
      );
      waveform(t.blob, $("#track" + i + " canvas"));
      click("track" + i, () => {
        dialog(`<h3>${esc(t.name)}</h3><label>Смещение в проекте, с<input type="number" min="0" id="offset" step=".1"></label><label>Громкость<input id="vol" type="range" min="0" max="2" step=".01"></label>
 <label>Панорама<input id="panTrack" type="range" min="-1" max="1" step=".01"></label>
 <label>Бас · 120 Гц<input id="bass" type="range" min="-12" max="12"></label><label><input type="checkbox" id="compress"> Компрессор</label><label><input type="checkbox" id="noise"> Шумоподавление при экспорте MP4</label>
 <button class="primary" id="applyMix">Применить</button><button id="removeMix">Удалить дорожку</button>`);
        $("#vol").value = t.volume ?? 1;
        $("#offset").value = t.offset || 0;
        $("#panTrack").value = t.pan || 0;
        $("#bass").value = t.bass || 0;
        $("#compress").checked = !!t.compress;
        $("#noise").checked = !!t.noise;
        for (const el of modal.querySelectorAll("input[type=range]"))
          exactValue(el);
        function apply(remove) {
          history.checkpoint();
          d.tracks = remove
            ? d.tracks.filter((x) => x !== t)
            : d.tracks.map((x) =>
                x === t
                  ? {
                      ...x,
                      volume: +$("#vol").value,
                      offset: Math.min(86400, Math.max(0, +$("#offset").value)),
                      pan: +$("#panTrack").value,
                      bass: +$("#bass").value,
                      compress: $("#compress").checked,
                      noise: $("#noise").checked,
                    }
                  : x,
              );
          modal.close();
          change();
          return render();
        }
        click("removeMix", () => apply(true));
        click("applyMix", () => apply(false));
      });
    }
  }
  return { start, close, sync, draw };
}
