export let renderer = false;
let bridge,
  waiting,
  unsupported = false;
let chain = Promise.resolve();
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
    if (data === "unsupported") unsupported = true;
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
export function send(data) {
  if (!bridge) throw Error("Мост Android пока недоступен");
  if (unsupported)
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
  const header = {
    name: name.replace(/[\\/:*?"<>|]/g, "_"),
    type: blob.type || "application/octet-stream",
    size: blob.size,
    ...extra,
  };
  if ((await send(JSON.stringify(header))) !== "ready")
    throw Error("Ошибка начала записи");
  for (let i = 0; i < blob.size; i += 262144) {
    const data = await blob.slice(i, i + 262144).arrayBuffer();
    if ((await send(data)) !== "ready") throw Error("Ошибка записи блока");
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
