export let renderer = false;
let bridge,
  waiting,
  unsupported = false,
  textFallback = false;
let chain = Promise.resolve();
let aiSeq = 1;
const aiPending = new Map();

function encodeLab64(buf) {
  const bytes = new Uint8Array(buf);
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return "lab64:" + btoa(text);
}

export function hasNativeBridge() {
  return !!bridge;
}

export function serial(task) {
  const result = chain.then(task, task);
  chain = result.catch(() => {});
  return result;
}
window.addEventListener("message", (e) => {
  if (
    bridge ||
    e.data !== "editor" ||
    !e.ports[0] ||
    (e.source !== null && e.source !== window)
  )
    return;
  bridge = e.ports[0];
  bridge.onmessage = ({ data }) => {
    if (data === "renderer") {
      renderer = true;
      return;
    }
    if (data === "lab:text") {
      textFallback = true;
      return;
    }
    if (data === "unsupported") unsupported = true;
    if (typeof data === "string" && data.startsWith("ai:")) {
      const sep = data.indexOf(":", 3);
      if (sep > 3) {
        const id = data.slice(3, sep);
        const cb = aiPending.get(id);
        if (cb) {
          aiPending.delete(id);
          try {
            cb.resolve(JSON.parse(data.slice(sep + 1)));
          } catch (err) {
            cb.reject(err);
          }
          return;
        }
      }
    }
    if (typeof data === "string" && /^(open|render|pty):/.test(data)) {
      window.dispatchEvent(
        new CustomEvent("luma:" + data.split(":")[0], {
          detail: data.slice(data.indexOf(":") + 1),
        }),
      );
      return;
    }
    waiting?.(data);
  };
});
export const native = (cmd) => bridge?.postMessage(cmd);

export function aiFetch({
  url,
  method = "GET",
  headers = {},
  body = "",
  consent = false,
  timeoutMs = 60000,
}) {
  if (!bridge) return Promise.reject(Error("Мост Android пока недоступен"));
  const id = String(aiSeq++);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (aiPending.delete(id)) reject(Error("Превышено время ожидания AI-запроса"));
    }, timeoutMs + 5000);
    aiPending.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    try {
      bridge.postMessage(
        JSON.stringify({
          op: "aiFetch",
          id,
          url,
          method,
          headers,
          body,
          consent: !!consent,
          timeoutMs,
        }),
      );
    } catch (err) {
      clearTimeout(timer);
      aiPending.delete(id);
      reject(err);
    }
  });
}

export function send(data) {
  if (!bridge) throw Error("Мост Android пока недоступен");
  if (unsupported && !textFallback)
    throw Error("Обновите Android System WebView для передачи файлов");
  return new Promise((resolve, reject) => {
    if (waiting) return reject(Error("Операция ещё не завершена"));
    waiting = (value) => {
      waiting = null;
      if (value === "cancel") reject(Error("Сохранение отменено"));
      else if (value === "error" || value === "unsupported")
        reject(
          Error(
            "Не удалось записать или открыть файл. Проверьте доступ и свободное место.",
          ),
        );
      else resolve(value);
    };
    try {
      bridge.postMessage(data, data instanceof ArrayBuffer ? [data] : []);
    } catch (e) {
      waiting = null;
      reject(e);
    }
  });
}
export async function transfer(name, blob, extra = {}) {
  const forceCompat =
    typeof localStorage !== "undefined" &&
    localStorage.getItem("luma.forceCompatTransfer") === "1";
  const useText = textFallback || forceCompat;
  const chunkSize = useText ? 49152 : 262144;
  const header = {
    name: name.replace(/[\\/:*?"<>|]/g, "_"),
    type: blob.type || "application/octet-stream",
    size: blob.size,
    ...extra,
  };
  if ((await send(JSON.stringify(header))) !== "ready")
    throw Error("Ошибка начала записи");
  for (let i = 0; i < blob.size; i += chunkSize) {
    const buf = await blob.slice(i, i + chunkSize).arrayBuffer();
    const payload = useText ? encodeLab64(buf) : buf;
    if ((await send(payload)) !== "ready") throw Error("Ошибка записи блока");
  }
  const status = await send("end");
  if (!/^(saved|shared)(:|$)/.test(status))
    throw Error("Запись не подтверждена");
  return status.split(":")[1];
}
export async function loadEntry(entry, backup = false) {
  const response = await fetch((backup ? "/backup/" : "/read/") + entry.key, {
    cache: "no-store",
  });
  if (!response.ok) throw Error("Нет доступа. Откройте папку заново.");
  const file = new File([await response.blob()], entry.name, {
    type: entry.type || "",
  });
  file.handle = entry;
  return file;
}
export async function folder(recent) {
  const res = await serial(() => send(JSON.stringify({ op: "tree", recent })));
  if (!res.startsWith("tree:")) throw Error("Нет доступа к папке");
  return JSON.parse(res.slice(5));
}
