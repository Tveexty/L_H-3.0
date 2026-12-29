import { dialog, native } from "../common.js";

const PREFS_KEY = "luma.cut.prefs";
const DEFAULT_PREFS = {
  large: false,
  leftHand: false,
  highContrast: false,
  penPrecision: true,
  compatTransfer: false,
};

export function loadCutPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveCutPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    if (prefs.compatTransfer) localStorage.setItem("luma.forceCompatTransfer", "1");
    else localStorage.removeItem("luma.forceCompatTransfer");
  } catch {}
}

export function applyCutPrefs(root, prefs = loadCutPrefs()) {
  if (!root) return prefs;
  root.classList.toggle("cut-large", !!prefs.large);
  root.classList.toggle("cut-left-hand", !!prefs.leftHand);
  root.classList.toggle("cut-high-contrast", !!prefs.highContrast);
  root.dataset.penPrecision = prefs.penPrecision ? "1" : "0";
  return prefs;
}

export function openCutPrefsDialog(root, onChange) {
  const prefs = loadCutPrefs();
  dialog(`<h3>Настройки рабочего места</h3>
    <div class="lc-prefs-list">
      <label><input type="checkbox" id="prefLarge" ${prefs.large ? "checked" : ""}> Крупные элементы управления</label>
      <label><input type="checkbox" id="prefLeft" ${prefs.leftHand ? "checked" : ""}> Для левой руки</label>
      <label><input type="checkbox" id="prefContrast" ${prefs.highContrast ? "checked" : ""}> Высокий контраст интерфейса</label>
      <label><input type="checkbox" id="prefPen" ${prefs.penPrecision ? "checked" : ""}> Точная обрезка пером (0.25×)</label>
      <label><input type="checkbox" id="prefCompat" ${prefs.compatTransfer ? "checked" : ""}> Совместимая передача файлов (Android 9)</label>
    </div>
    <small>Изменения применяются мгновенно и сохраняются на устройстве.</small>`);
  const bind = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.onchange = () => {
      prefs[key] = el.checked;
      saveCutPrefs(prefs);
      applyCutPrefs(root, prefs);
      onChange?.(prefs);
    };
  };
  bind("prefLarge", "large");
  bind("prefLeft", "leftHand");
  bind("prefContrast", "highContrast");
  bind("prefPen", "penPrecision");
  bind("prefCompat", "compatTransfer");
}

export function enterCutFullscreen(playerEl, onExit) {
  if (!playerEl) return () => {};
  playerEl.classList.add("cut-fs-active");
  document.body.classList.add("cut-fs-open");
  try {
    native("labFullscreen");
  } catch {}
  let closed = false;
  let enteredNative = false;
  const onFsChange = () => {
    if (document.fullscreenElement === playerEl) {
      enteredNative = true;
      if (closed) {
        document.exitFullscreen?.().catch(() => {});
        document.removeEventListener("fullscreenchange", onFsChange);
      }
      return;
    }
    if (enteredNative && !document.fullscreenElement) {
      close();
    }
  };
  document.addEventListener("fullscreenchange", onFsChange);
  if (playerEl.requestFullscreen && !document.fullscreenElement) {
    playerEl.requestFullscreen().catch(() => {});
  }
  const close = () => {
    if (closed) return;
    closed = true;
    playerEl.classList.remove("cut-fs-active");
    document.body.classList.remove("cut-fs-open");
    try {
      native("labRestore");
    } catch {}
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (enteredNative && !document.fullscreenElement) {
      document.removeEventListener("fullscreenchange", onFsChange);
    } else {
      setTimeout(
        () => document.removeEventListener("fullscreenchange", onFsChange),
        1500,
      );
    }
    onExit?.();
  };
  return close;
}

// Loads the real 8-second «Закат» demo clip from static APK assets or PC public/
// folder, avoiding bloated inline base64 strings inside JS bundles.
export async function loadDuskDemoProject(importClipsFn) {
  const isAndroidOrigin =
    typeof location !== "undefined" &&
    location.hostname === "editor.luma.invalid";
  const candidates = isAndroidOrigin
    ? ["./assets/dusk.webm", "./dusk.webm"]
    : ["/cut-demo/dusk.webm", "./cut-demo/dusk.webm", "./assets/dusk.webm"];
  let blob = null;
  for (const url of candidates) {
    try {
      const resp = await fetch(url);
      if (resp.ok) {
        const b = await resp.blob();
        if (b && b.size > 1000) {
          blob = b;
          break;
        }
      }
    } catch {}
  }
  if (!blob) {
    throw Error("Демо-файл dusk.webm не найден в ресурсах приложения");
  }
  const file = new File([blob], "dusk.webm", { type: blob.type || "video/webm" });
  const clips = await importClipsFn([file]);
  if (clips[0]) {
    Object.assign(clips[0], {
      name: "Закат",
      caption: "Luma Cut Studio 1.6.3",
      captionStyle: "cinema",
      captionAnim: "rise",
      contrast: 18,
      vibrance: 16,
    });
  }
  return {
    title: "Демо · Закат",
    ratio: "16:9",
    quality: 720,
    fps: 30,
    clips,
    markers: [{ at: 1.5, label: "Старт титров" }],
    adjustments: [],
    videoTracks: [],
    tracks: [],
    hyperScenes: [],
  };
}
