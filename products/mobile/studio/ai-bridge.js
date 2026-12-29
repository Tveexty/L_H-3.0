import { esc, toast } from "../common.js";
import { hasNativeBridge, aiFetch } from "../transfer.js";
import { normalizeComposition, validateComposition } from "../hypermotion/schema.js";

const STORAGE_KEY = "luma_cut_ai_v1";

export const CLOUD_PRESETS = {
  openai: { label: "OpenAI", url: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  openrouter: { label: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  groq: { label: "Groq", url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  deepseek: { label: "DeepSeek", url: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  custom: { label: "Свой API", url: "", model: "" },
};

const DEFAULT_CFG = {
  mode: "local", // local | cloud
  ollamaUrl: "http://127.0.0.1:11434",
  ollamaModel: "",
  cloudPreset: "openai",
  cloudUrl: "https://api.openai.com/v1",
  cloudModel: "gpt-4o-mini",
  cloudKey: "",
  cloudConsent: false,
  whisperUrl: "",
  mediapipeEnabled: true,
};

export function loadAIConfig() {
  try {
    return { ...DEFAULT_CFG, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return { ...DEFAULT_CFG };
  }
}

export function saveAIConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors in private contexts.
  }
}

function isLocalUrl(raw) {
  try {
    const u = new URL(raw);
    return ["localhost", "127.0.0.1", "::1", "10.0.2.2"].includes(u.hostname);
  } catch {
    return false;
  }
}

export function createAIBridge(platform = {}) {
  async function http({ url, method = "GET", headers = {}, body = "", consent = false, timeoutMs = 60000 }) {
    if (platform.aiFetch) {
      return platform.aiFetch({ url, method, headers, body, consent, timeoutMs });
    }
    if (hasNativeBridge()) {
      return aiFetch({ url, method, headers, body, consent, timeoutMs });
    }
    // Same-origin Windows standalone / kernel proxy or direct localhost check.
    if (url.startsWith("/api/")) {
      const res = await fetch(url, {
        method,
        headers,
        body: method === "POST" ? body : undefined,
      });
      const ct = res.headers.get("content-type") || "application/json";
      const text = await res.text();
      return { ok: res.ok, status: res.status, contentType: ct, body: text };
    }
    if (!isLocalUrl(url) && !consent) {
      return { ok: false, status: 0, error: "Требуется явное согласие на облачный запрос" };
    }
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, {
        method,
        headers,
        body: method === "POST" ? body : undefined,
        signal: ctrl.signal,
      });
      clearTimeout(t);
      const ct = res.headers.get("content-type") || "application/json";
      const text = await res.text();
      return { ok: res.ok, status: res.status, contentType: ct, body: text };
    } catch (err) {
      return { ok: false, status: 0, error: err.message || "Нет соединения с AI-сервером" };
    }
  }

  async function confirmCloud(actionName, payloadPreview) {
    const cfg = loadAIConfig();
    if (cfg.mode !== "cloud") return true;
    if (!cfg.cloudConsent) {
      throw Error(
        "Отключено согласие на отправку данных в облако. Включите «Разрешить облачные запросы» в настройках AI.",
      );
    }
    if (!cfg.cloudKey.trim()) {
      throw Error("Укажите API-ключ облачного провайдера в настройках AI.");
    }
    let host = cfg.cloudUrl;
    try {
      host = new URL(cfg.cloudUrl).host;
    } catch {
      throw Error("Некорректный URL облачного API");
    }
    if (typeof platform.confirmCloud === "function") {
      return platform.confirmCloud(actionName, host, payloadPreview);
    }
    return new Promise((resolve) => {
      const ov = document.createElement("dialog");
      ov.className = "ai-consent-dialog";
      ov.innerHTML = `<h3>Подтверждение отправки в облако</h3>
        <p>Действие: <b>${esc(actionName)}</b></p>
        <p>Сервер: <code>${esc(host)}</code></p>
        <pre class="ai-preview">${esc(String(payloadPreview).slice(0, 320))}</pre>
        <div class="row">
          <button id="aiCancelCloud">Отмена</button>
          <button id="aiOkCloud" class="primary">Отправить</button>
        </div>`;
      document.body.append(ov);
      const done = (v) => {
        ov.close();
        ov.remove();
        resolve(v);
      };
      ov.querySelector("#aiCancelCloud").onclick = () => done(false);
      ov.querySelector("#aiOkCloud").onclick = () => done(true);
      ov.oncancel = () => done(false);
      ov.showModal();
    });
  }

  async function probeCapabilities() {
    const cfg = loadAIConfig();
    const out = {
      ollama: { ok: false, models: [], detail: "Ollama недоступен" },
      whisper: { ok: false, detail: "Whisper не найден — укажите сервер или используйте Windows" },
      comfy: { ok: false, detail: "ComfyUI не подключён" },
      cloud: {
        ok: !!(cfg.cloudConsent && cfg.cloudKey.trim() && cfg.cloudUrl.trim()),
        detail: cfg.cloudConsent && cfg.cloudKey ? "Облачный API настроен" : "Требуется ключ и согласие",
      },
      platform: platform.name || (hasNativeBridge() ? "android" : "web"),
    };

    if (platform.windowsBackend) {
      const res = await http({ url: "/api/kernel/ai2/studio/status", method: "GET" });
      if (res.ok) {
        try {
          const data = JSON.parse(res.body);
          return { ...out, ...data, cloud: out.cloud };
        } catch {
          // Fall through to direct probe.
        }
      }
    }

    const tagsUrl = cfg.ollamaUrl.replace(/\/+$/, "") + "/api/tags";
    const oRes = await http({ url: tagsUrl, method: "GET", timeoutMs: 5000 });
    if (oRes.ok) {
      try {
        const data = JSON.parse(oRes.body);
        const models = (data.models || []).map((m) => m.name);
        out.ollama = {
          ok: true,
          models,
          detail: models.length ? "Найдено моделей: " + models.length : "Ollama запущен, модели не установлены",
        };
      } catch {
        out.ollama.detail = "Ollama вернул некорректный ответ";
      }
    } else {
      out.ollama.detail = "Ollama не запущен (" + (oRes.error || "HTTP " + oRes.status) + ")";
    }
    return out;
  }

  async function chatJSON(systemPrompt, userPrompt, actionLabel) {
    const cfg = loadAIConfig();
    if (cfg.mode === "cloud") {
      const ok = await confirmCloud(actionLabel, userPrompt);
      if (!ok) throw Error("Отправка в облако отменена пользователем");
      const endpoint = cfg.cloudUrl.replace(/\/+$/, "") + "/chat/completions";
      const res = await http({
        url: endpoint,
        method: "POST",
        consent: true,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + cfg.cloudKey.trim(),
        },
        body: JSON.stringify({
          model: cfg.cloudModel || "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!res.ok) throw Error("Ошибка облачного AI: " + (res.error || "HTTP " + res.status));
      const data = JSON.parse(res.body);
      const txt = data.choices?.[0]?.message?.content;
      if (!txt) throw Error("Облачный AI вернул пустой ответ");
      return JSON.parse(txt);
    }

    // Local Ollama (or Windows backend proxy)
    if (!cfg.ollamaModel && !platform.windowsBackend) {
      const probe = await probeCapabilities();
      if (!probe.ollama.ok || !probe.ollama.models.length) {
        throw Error(
          "Локальная модель Ollama не найдена. Запустите Ollama (`ollama serve`), скачайте модель (`ollama pull qwen2.5:7b`) или выберите облачный API во вкладке AI.",
        );
      }
      cfg.ollamaModel = probe.ollama.models[0];
      saveAIConfig(cfg);
    }

    const endpoint = cfg.ollamaUrl.replace(/\/+$/, "") + "/api/chat";
    const res = await http({
      url: endpoint,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: cfg.ollamaModel || "qwen2.5:7b",
        stream: false,
        format: "json",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw Error(
        "Ollama недоступен (" +
          (res.error || "HTTP " + res.status) +
          "). Убедитесь, что Ollama запущена, или настройте облачный API во вкладке AI.",
      );
    }
    const parsed = JSON.parse(res.body);
    return JSON.parse(parsed.message?.content || "{}");
  }

  async function generateHyperMotion(prompt, ctx = {}) {
    if (platform.windowsBackend && loadAIConfig().mode === "local") {
      const res = await http({
        url: "/api/kernel/ai2/studio/hypermotion",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, fps: ctx.fps || 30, duration: ctx.duration || 4 }),
      });
      if (res.ok) {
        const comp = normalizeComposition(JSON.parse(res.body));
        const val = validateComposition(comp);
        if (!val.ok) throw Error(val.error);
        return comp;
      }
      const errObj = JSON.parse(res.body || "{}");
      if (errObj.error) throw Error(errObj.error);
    }
    const sys = `You generate Luma HyperMotion JSON compositions. Return ONLY valid JSON matching:
{"name":string,"category":"Титры"|"Инфографика"|"Плашки и код"|"Субтитры"|"Переходы","width":1280,"height":720,"fps":${ctx.fps || 30},"duration":${ctx.duration || 4},"background":"transparent"|"#090d1a","variables":{},"elements":[{"id":string,"type":"text"|"shape"|"chart"|"svg"|"code"|"transition","text":string,"x":0..1,"y":0..1,"w":0.1..0.9,"h":0.1..0.7,"size":0.03..0.12,"color":"#rrggbb","bg":"#rrggbb","accent":"#rrggbb","anim":"rise"|"slide"|"kinetic"|"typewriter"|"wordStagger"|"maskWipe","ease":"out"|"spring"|"inOut"|"bounce","chartKind":"bar"|"line"|"donut"|"kpi"|"progress","values":number[],"labels":string[],"start":0,"duration":${ctx.duration || 4}}]}. Keep Russian user text when prompt is in Russian. No scripts or HTML.`;
    const json = await chatJSON(sys, prompt, "Генерация HyperMotion-сцены");
    const comp = normalizeComposition(json);
    const check = validateComposition(comp);
    if (!check.ok) throw Error("AI вернул невалидную сцену: " + check.error);
    return comp;
  }

  async function planSmartEdit(transcriptText, clipDuration) {
    const sys = `You are a video editor assistant. Given a transcript and duration (${clipDuration}s), suggest cuts/highlights. Return JSON: {"cuts":[{"start":number,"end":number,"reason":string}],"markers":[{"at":number,"label":string}],"summary":string}. Keep reasons in Russian.`;
    return chatJSON(sys, transcriptText, "AI-план монтажа");
  }

  async function translateSubtitles(lines, lang) {
    const sys = `Translate each subtitle string into language "${lang}". Preserve exact length (${lines.length}). Return JSON: {"lines":string[]}.`;
    const data = await chatJSON(sys, JSON.stringify(lines), "Перевод субтитров (" + lang + ")");
    if (!Array.isArray(data.lines) || data.lines.length !== lines.length) {
      throw Error("AI вернул неверное количество строк перевода");
    }
    return data.lines;
  }

  async function transcribeAudio(wavBlob) {
    if (platform.windowsBackend) {
      const res = await fetch("/api/kernel/ai2/studio/speech", {
        method: "POST",
        body: wavBlob,
      });
      const text = await res.text();
      if (!res.ok) {
        const j = JSON.parse(text || "{}");
        throw Error(j.error || "Установите whisper-cli и модель ggml-base.bin в ~/LumaModels");
      }
      return JSON.parse(text);
    }
    const cfg = loadAIConfig();
    if (cfg.mode === "cloud" && cfg.cloudConsent && cfg.cloudKey.trim()) {
      const ok = await confirmCloud("Распознавание речи (Whisper Cloud)", wavBlob.size + " байт аудио");
      if (!ok) throw Error("Отправка аудио отменена");
      const form = new FormData();
      form.append("file", wavBlob, "audio.wav");
      form.append("model", "whisper-1");
      const endpoint = cfg.cloudUrl.replace(/\/+$/, "") + "/audio/transcriptions";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg.cloudKey.trim() },
        body: form,
      });
      if (!res.ok) throw Error("Ошибка Whisper API: HTTP " + res.status);
      const data = await res.json();
      return [{ text: data.text, timestamps: { from: "00:00:00,000", to: "00:00:10,000" } }];
    }
    throw Error(
      "На Android локальный Whisper не встроен. Подключите облачный Whisper API (с вашим ключом и согласием) или откройте проект на Windows с whisper-cli.",
    );
  }

  return {
    http,
    probeCapabilities,
    generateHyperMotion,
    planSmartEdit,
    translateSubtitles,
    transcribeAudio,
    loadConfig: loadAIConfig,
    saveConfig: saveAIConfig,
  };
}

export function mountAIPanel(root, { bridge, d, history, change, render, getActiveClip }) {
  function draw(statusInfo) {
    const cfg = loadAIConfig();
    root.innerHTML = `
      <div class="ai-panel">
        <div class="row">
          <strong>Гибридный AI</strong>
          <button id="aiProbe">Проверить</button>
        </div>
        <div class="ai-status">
          ${
            statusInfo
              ? `<div>Ollama: ${statusInfo.ollama?.ok ? "✓" : "✕"} ${esc(statusInfo.ollama?.detail || "")}</div>
                 <div>Whisper: ${statusInfo.whisper?.ok ? "✓" : "✕"} ${esc(statusInfo.whisper?.detail || "")}</div>
                 <div>ComfyUI: ${statusInfo.comfy?.ok ? "✓" : "✕"} ${esc(statusInfo.comfy?.detail || "")}</div>
                 <div>Cloud API: ${statusInfo.cloud?.ok ? "✓" : "✕"} ${esc(statusInfo.cloud?.detail || "")}</div>`
              : `<small>Нажмите «Проверить», чтобы продиагностировать локальные модели и облачный API. Без заглушек — если модель отсутствует, показано честное состояние.</small>`
          }
        </div>
        <label>Режим
          <select id="aiMode">
            <option value="local"${cfg.mode === "local" ? " selected" : ""}>Локально (Ollama / Whisper / ComfyUI)</option>
            <option value="cloud"${cfg.mode === "cloud" ? " selected" : ""}>Облако (OpenAI-совместимый API)</option>
          </select>
        </label>
        <div id="aiLocalBox" ${cfg.mode === "cloud" ? "hidden" : ""}>
          <label>URL Ollama<input id="aiOllamaUrl" value="${esc(cfg.ollamaUrl)}" placeholder="http://127.0.0.1:11434"></label>
          <label>Модель Ollama<input id="aiOllamaModel" value="${esc(cfg.ollamaModel)}" placeholder="qwen2.5:7b"></label>
        </div>
        <div id="aiCloudBox" ${cfg.mode !== "cloud" ? "hidden" : ""}>
          <label>Провайдер
            <select id="aiCloudPreset">
              ${Object.entries(CLOUD_PRESETS)
                .map(
                  ([k, p]) =>
                    `<option value="${k}"${cfg.cloudPreset === k ? " selected" : ""}>${esc(p.label)}</option>`,
                )
                .join("")}
            </select>
          </label>
          <label>API Endpoint<input id="aiCloudUrl" value="${esc(cfg.cloudUrl)}"></label>
          <label>Модель<input id="aiCloudModel" value="${esc(cfg.cloudModel)}"></label>
          <label>API-ключ (только на устройстве)<input id="aiCloudKey" type="password" value="${esc(cfg.cloudKey)}" autocomplete="off"></label>
          <label><input id="aiCloudConsent" type="checkbox"${cfg.cloudConsent ? " checked" : ""}> Разрешить отправку данных в облачный API (только с подтверждением)</label>
        </div>
        <button id="aiSaveCfg" class="primary">Сохранить настройки AI</button>
        <small>Ключи хранятся только в localStorage и никогда не попадают в файлы .lumacut.</small>
        <hr />
        <div class="ai-actions">
          <button id="aiSmartEdit">AI-план монтажа по титрам</button>
          <button id="aiTranslateRu">Перевести титры → EN</button>
          <button id="aiSpeechStt">Распознать речь (Whisper)</button>
        </div>
        <div id="aiOutput" class="ai-output"></div>
      </div>
    `;

    root.querySelector("#aiMode").onchange = (e) => {
      cfg.mode = e.target.value;
      root.querySelector("#aiLocalBox").hidden = cfg.mode === "cloud";
      root.querySelector("#aiCloudBox").hidden = cfg.mode !== "cloud";
    };
    root.querySelector("#aiCloudPreset").onchange = (e) => {
      const p = CLOUD_PRESETS[e.target.value];
      if (p && p.url) {
        root.querySelector("#aiCloudUrl").value = p.url;
        root.querySelector("#aiCloudModel").value = p.model;
      }
    };
    root.querySelector("#aiSaveCfg").onclick = () => {
      saveAIConfig({
        mode: root.querySelector("#aiMode").value,
        ollamaUrl: root.querySelector("#aiOllamaUrl").value.trim() || DEFAULT_CFG.ollamaUrl,
        ollamaModel: root.querySelector("#aiOllamaModel").value.trim(),
        cloudPreset: root.querySelector("#aiCloudPreset").value,
        cloudUrl: root.querySelector("#aiCloudUrl").value.trim(),
        cloudModel: root.querySelector("#aiCloudModel").value.trim(),
        cloudKey: root.querySelector("#aiCloudKey").value.trim(),
        cloudConsent: root.querySelector("#aiCloudConsent").checked,
      });
      toast("Настройки AI сохранены локально");
    };
    root.querySelector("#aiProbe").onclick = async () => {
      root.querySelector("#aiProbe").disabled = true;
      try {
        draw(await bridge.probeCapabilities());
      } catch (err) {
        toast(err.message);
        draw(null);
      }
    };
    const outBox = root.querySelector("#aiOutput");
    root.querySelector("#aiSmartEdit").onclick = async () => {
      const clip = getActiveClip?.();
      if (!clip?.titles?.length) return toast("Добавьте субтитры или титры на клип");
      outBox.textContent = "Анализ текста…";
      try {
        const text = clip.titles.map((t) => `[${t.from.toFixed(1)}-${t.to.toFixed(1)}] ${t.text}`).join("\n");
        const plan = await bridge.planSmartEdit(text, clip.end - clip.start);
        if (Array.isArray(plan.markers) && plan.markers.length) {
          history.checkpoint();
          d.markers = [
            ...(d.markers || []),
            ...plan.markers
              .filter((m) => Number.isFinite(m.at))
              .map((m) => ({ at: m.at, label: String(m.label || "AI").slice(0, 40) })),
          ];
          change();
          render?.();
        }
        outBox.textContent = plan.summary || "Добавлено меток: " + (plan.markers?.length || 0);
      } catch (err) {
        outBox.textContent = err.message;
      }
    };
    root.querySelector("#aiTranslateRu").onclick = async () => {
      const clip = getActiveClip?.();
      if (!clip?.titles?.length) return toast("Добавьте титры на текущий клип");
      outBox.textContent = "Перевод…";
      try {
        const translated = await bridge.translateSubtitles(
          clip.titles.map((t) => t.text),
          "en",
        );
        history.checkpoint();
        clip.titles.forEach((t, i) => (t.text = translated[i] || t.text));
        change();
        render?.();
        outBox.textContent = "Переведено строк: " + translated.length;
      } catch (err) {
        outBox.textContent = err.message;
      }
    };
    root.querySelector("#aiSpeechStt").onclick = async () => {
      outBox.textContent = "Проверка Whisper…";
      try {
        const clip = getActiveClip?.();
        if (!clip?.blob) return toast("Сначала добавьте видеоклип");
        const segs = await bridge.transcribeAudio(clip.blob);
        outBox.textContent = "Получено сегментов: " + segs.length;
      } catch (err) {
        outBox.textContent = err.message;
      }
    };
  }
  draw(null);
}
