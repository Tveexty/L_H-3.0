import source from "luma-typescript";
let seq = 0,
  worker;
const tasks = new Map();
export function shutdown() {
  worker?.terminate();
  worker = null;
  for (const fn of tasks.values()) fn({ error: "Сеанс завершён" });
  tasks.clear();
}
export function languageQuery(files, file, pos, op) {
  if (!worker) {
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = ({ data }) => {
      tasks.get(data.id)?.(data);
      tasks.delete(data.id);
    };
    worker.onerror = shutdown;
  }
  const id = ++seq;
  return new Promise((resolve, reject) => {
    tasks.set(id, ({ error, result }) =>
      error ? reject(Error(error)) : resolve(result),
    );
    worker.postMessage({
      id,
      files: files
        .filter((f) => !f.data && /\.[jt]sx?$/i.test(f.name))
        .map(({ name, text }) => ({ name, text })),
      file,
      pos,
      op,
    });
  });
}
export const tsHints = (files, file) => async (ctx) => {
  const word = ctx.matchBefore(/[\w$]*/);
  if (
    !word ||
    (!ctx.explicit &&
      word.text.length === 0 &&
      ctx.state.sliceDoc(ctx.pos - 1, ctx.pos) !== ".")
  )
    return null;
  try {
    const result = await languageQuery(files, file, ctx.pos, "complete");
    if (ctx.aborted) return null;
    return { from: word.from, options: result, validFor: /[\w$]*/ };
  } catch {
    return null;
  }
};
