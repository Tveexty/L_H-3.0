import { $, choose, dialog, modal, click, esc, problem, toast } from "./common";
export function layerTools({
  d,
  c,
  history,
  change,
  render,
  position,
  importClips,
  at,
}) {
  const panel = document.createElement("details");
  panel.innerHTML =
    "<summary>Видеослои · " +
    (c.layers?.length || 0) +
    '</summary><button id="extraVideo">Добавить видео</button><button id="voiceOver">Озвучить</button><label><input type="checkbox" id="snap14"> Привязка к ключам, фразам и ритму</label>';
  $("#grading").before(panel);
  $("#snap14").checked = !!d.snap;
  $("#snap14").onchange = (e) => {
    d.snap = e.target.checked;
    change();
  };
  function update(layers) {
    history.checkpoint();
    c.layers = layers;
    change();
    modal.close();
    return render();
  }
  click("extraVideo", () =>
    choose("video/*", true, async (files) => {
      const videos = await importClips(files);
      const layers = videos.map((v) => ({
        blob: v.blob,
        name: v.name,
        duration: v.duration,
        origin: Math.min(c.end - 0.05, at()),
        alpha: 1,
        size: 0.45,
        x: 0.5,
        y: 0.5,
        volume: 0,
        blend: "normal",
        mask: "none",
      }));
      return update([...(c.layers || []), ...layers]);
    }),
  );
  for (const [index, layer] of (c.layers || []).entries()) {
    const b = document.createElement("button");
    b.textContent = index + 1 + " · " + layer.name;
    b.onclick = () => edit(layer, index);
    panel.append(b);
  }
  function edit(l, i) {
    dialog(
      "<h3>" +
        esc(l.name) +
        '</h3><label>Начало, с<input type="number" step=".01" id="vLayerStart"></label>' +
        Object.entries({
          size: "Размер",
          alpha: "Непрозрачность",
          x: "X",
          y: "Y",
          volume: "Громкость",
          feather: "Растушёвка",
          threshold: "Допуск хромакея",
        })
          .map(
            ([k, name]) =>
              "<label>" +
              name +
              '<input type="range" min="' +
              (k === "size" ? 0.05 : 0) +
              '" max="1" step=".01" id="L' +
              k +
              '"></label>',
          )
          .join("") +
        '<label>Наложение<select id="blend14"><option value="normal">Обычный</option><option value="screen">Screen</option><option value="multiply">Multiply</option><option value="overlay">Overlay</option><option value="addition">Add</option><option value="softlight">Soft Light</option></select></label><label>Маска<select id="mask14"><option value="none">Нет</option><option value="rect">Прямоугольник</option><option value="circle">Круг</option><option value="line">Линейная</option></select></label><label><input id="invert14" type="checkbox">Инверсия</label><label><input id="chroma14" type="checkbox">Хромакей<input id="keyColor" type="color"></label><button id="saveLayer" class="primary">Применить</button><button id="frontLayer">На передний план</button><button id="delLayer">Удалить слой</button>',
    );
    const sliders = [
      "size",
      "x",
      "y",
      "alpha",
      "volume",
      "threshold",
      "feather",
    ];
    for (const k of sliders)
      $("#L" + k).value = l[k] ?? (k === "threshold" ? 0.12 : 0);
    $("#mask14").value = l.mask;
    $("#blend14").value = l.blend;
    $("#invert14").checked = !!l.invert;
    $("#vLayerStart").value = ((l.origin - c.start) / (c.speed || 1)).toFixed(3);
    $("#chroma14").checked = !!l.keyColor;
    $("#keyColor").value = l.keyColor || "#00ff00";
    const other = c.layers.filter((_, n) => n !== i);
    click("delLayer", () => update(other));
    click("frontLayer", () => update([...other, l]));
    click("saveLayer", () => {
      const origin = c.start + (c.speed || 1) * Number($("#vLayerStart").value);
      if (origin >= c.end || origin + l.duration <= c.start)
        throw Error("Слой за пределами клипа");
      const next = {
        ...l,
        origin,
        mask: $("#mask14").value,
        blend: $("#blend14").value,
        invert: $("#invert14").checked,
        keyColor: $("#chroma14").checked ? $("#keyColor").value : null,
      };
      for (const k of sliders) next[k] = +$("#L" + k).value;
      return update(c.layers.map((v, n) => (n === i ? next : v)));
    });
  }
  click("voiceOver", async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw Error("Нужна поддержка микрофона в WebView");
    const offset = position(),
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const stop = () => stream.getTracks().forEach((t) => t.stop());
    if (!panel.isConnected) {
      stop();
      return;
    }
    try {
      const recorder = new MediaRecorder(stream),
        chunks = [];
      let keep = false;
      dialog(
        '<h3>Запись голоса</h3><p id="micTime">00:00</p><button class="primary" id="keepMic">Завершить и добавить</button>',
      );
      const start = performance.now(),
        timer = setInterval(() => {
          if ($("#micTime"))
            $("#micTime").textContent =
              Math.floor((performance.now() - start) / 1000) + " с";
        }, 250);
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      function finish() {
        if (recorder.state === "recording") recorder.stop();
        stop();
        clearInterval(timer);
        document.removeEventListener("visibilitychange", hidden);
      }
      function hidden() {
        if (document.hidden) modal.close();
      }
      document.addEventListener("visibilitychange", hidden);
      modal.addEventListener("close", finish, { once: true });
      recorder.onerror = () => {
        modal.close();
        toast("Ошибка записи голоса");
      };
      recorder.onstop = () => {
        finish();
        if (!keep || !chunks.length || !panel.isConnected) return;
        const blob = new Blob(chunks, { type: recorder.mimeType });
        history.checkpoint();
        (d.tracks ??= []).push({ blob, name: "Озвучка", volume: 1, offset });
        change();
        render().catch(problem);
      };
      click("keepMic", () => {
        keep = true;
        modal.close();
      });
      recorder.start(500);
    } catch (e) {
      stop();
      modal.close();
      throw e;
    }
  });
}
