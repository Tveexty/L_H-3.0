import runtime from "luma-python-runner";
import wasm from "@micropython/micropython-webassembly-pyscript/micropython.wasm" with { type: "bytes" };
import { snippetCompletion } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";

const modules = {
  math: "sqrt floor ceil pow sin cos tan atan2 log log10 exp radians degrees fabs isfinite pi e",
  random: "choice randint randrange uniform random seed getrandbits",
  json: "load loads dump dumps",
  time: "sleep sleep_ms ticks_ms ticks_diff time localtime",
  str: "strip split join replace lower upper startswith endswith find count format isdigit encode",
  list: "append extend insert sort reverse index count pop remove clear copy",
  dict: "items keys values get update pop popitem setdefault clear copy",
};
const hints = [
  ["print", "print(${value})", "Вывести значение"],
  ["len", "len(${obj})", "Количество элементов"],
  ["range", "range(${start}, ${stop})", "Целые числа до stop, не включая stop"],
  ["enumerate", "enumerate(${items})", "Пары индекса и значения"],
  ["sorted", "sorted(${items}, key=${fn})", "Создать отсортированный список"],
  ["zip", "zip(${a}, ${b})", "Обойти две последовательности вместе"],
  ["sum", "sum(${values})", "Сумма чисел"],
  ["isinstance", "isinstance(${obj}, ${type})", "Проверить тип"],
  ["def", "def ${name}(${args}):\n\treturn ${result}", "Определить функцию"],
  ["for", "for ${item} in ${items}:\n\t${pass}", "Обойти последовательность"],
  ["if", "if ${condition}:\n\t${pass}", "Условие"],
  [
    "class",
    "class ${Name}:\n\tdef __init__(self):\n\t\t${pass}",
    "Класс с конструктором",
  ],
  [
    "try",
    "try:\n\t${pass}\nexcept ${Exception} as exc:\n\tprint(exc)",
    "Обработать исключение",
  ],
  ["main", 'if __name__ == "__main__":\n\t${main}()', "Точка входа"],
  [
    "with",
    'with open("${path}", "r") as file:\n\t${data} = file.read()',
    "Чтение файла",
  ],
].map(([label, template, detail]) =>
  snippetCompletion(template, { label, detail, type: "snippet", boost: 20 }),
);

export function pythonHints(files) {
  return (ctx) => {
    const node = syntaxTree(ctx.state).resolveInner(ctx.pos, -1);
    if (/Comment|String/.test(node.name)) return null;
    const member = ctx.matchBefore(/\b[A-Za-z_]\w*\.\w*$/),
      word = ctx.matchBefore(/\w*$/);
    if (!word || (!ctx.explicit && !member && !word.text)) return null;
    let options = hints;
    if (member) {
      const name = member.text.split(".")[0];
      const source = ctx.state.sliceDoc(Math.max(0, ctx.pos - 40000), ctx.pos);
      let type = name;
      for (const m of source.matchAll(
        /(?:^|\n)\s*(?:import\s+(\w+)\s+as\s+(\w+)|(\w+)\s*=\s*(\[|\{|["']|list\(|str\(|dict\())/g,
      )) {
        if (m[2] === name) type = m[1];
        if (m[3] === name)
          type = /^(\[|list)/.test(m[4])
            ? "list"
            : /^(\{|dict)/.test(m[4])
              ? "dict"
              : "str";
      }
      const names = Object.hasOwn(modules, type) ? modules[type] : "";
      options = names
        ? names.split(" ").map((label) =>
            ["pi", "e"].includes(label)
              ? { label, type: "constant" }
              : snippetCompletion(label + "(${})", {
                  label,
                  type: "method",
                  detail: type + "." + label + "(…)",
                }),
          )
        : [];
      const file = files.find((f) => f.name.split("/").pop() === name + ".py");
      if (file)
        for (const m of file.text.matchAll(
          /^(def|class)\s+(\w+)(\([^\n]*?\))?/gm,
        )) {
          options.push(
            snippetCompletion(m[2] + "(${})", {
              label: m[2],
              detail: m[3] || file.name,
              type: m[1] === "class" ? "class" : "function",
            }),
          );
        }
    } else if (ctx.matchBefore(/\b(?:from|import)\s+\w*$/)) {
      options = [
        ...new Set([
          "math",
          "random",
          "json",
          "time",
          ...files
            .filter((f) => f.name.toLowerCase().endsWith(".py"))
            .map((f) => f.name.slice(0, -3).replaceAll("/", ".")),
        ]),
      ].map((label) => ({ label, type: "namespace" }));
    }
    return { from: word.from, options, validFor: /^\w*$/ };
  };
}

// No file bridge or application origin inside this sandbox. Each Run starts
// with a new in-memory filesystem and receives only the project's .py files.
function bootstrap() {
  window.onmessage = (event) => {
    if (event.source !== parent) return;
    window.onmessage = null;
    const { source, bytes, files, entry, stdin } = event.data;
    const port = event.ports[0];
    const url = URL.createObjectURL(
      new Blob([source], { type: "application/javascript" }),
    );
    const worker = new Worker(url);
    const done = (msg) => {
      worker.terminate();
      URL.revokeObjectURL(url);
      port.postMessage({ text: msg, done: true });
    };
    worker.onerror = (e) => done(e.message || "Ошибка запуска среды");
    worker.onmessage = (e) => {
      if (e.data?.done) done(String(e.data.text || "").slice(0, 4096));
      else if (typeof e.data?.text === "string")
        port.postMessage({ text: e.data.text.slice(0, 65536) });
    };
    worker.postMessage({ files, entry, bytes, stdin });
  };
}
export function runPython(frame, files, entry, stdin, report) {
  return runWorker(
    frame,
    {
      source:
        "(async()=>{" +
        runtime +
        "})().catch(e=>postMessage({done:true,text:String(e)}))",
      bytes: wasm,
      files: files
        .filter((f) => f.name.toLowerCase().endsWith(".py"))
        .map(({ name, text }) => ({ name, text })),
      entry,
      stdin,
    },
    report,
  );
}
function runWorker(frame, payload, report) {
  const { port1, port2 } = new MessageChannel();
  const timer = setTimeout(
    () => stop("Превышено время выполнения (15 с)"),
    15000,
  );
  let stopped = false;
  function stop(message = "Остановлено") {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    port1.close();
    frame.onload = null;
    frame.removeAttribute("srcdoc");
    report(message, true);
  }
  let output = 0;
  port1.onmessage = ({ data }) => {
    if ((output += data.text?.length || 0) > 65536)
      return stop("Лимит вывода 64 КиБ");
    data.done ? stop(data.text || "Готово") : report(data.text, false);
  };
  frame.onload = () => {
    frame.onload = null;
    frame.contentWindow.postMessage(payload, "*", [port2]);
  };
  frame.srcdoc = "<script>(" + bootstrap.toString() + ")()<" + "/script>";
  return stop;
}
// Executes only in the opaque-origin preview worker. No native bridge, app
// storage, ambient require, or network access. Resolve relative imports only.
function scriptRunner(modules, entry) {
  const cache = new Map();
  const print = (...args) =>
    postMessage({
      text:
        args
          .map((x) => (typeof x === "string" ? x : JSON.stringify(x)))
          .join(" ") + "\n",
    });
  for (const key of ["log", "info", "error", "warn", "debug"])
    console[key] = print;
  function load(path) {
    const base = path.replace(/\.js$/, "");
    const key = [
      path,
      base + ".ts",
      base + ".js",
      base + "/index.ts",
      base + "/index.js",
    ].find((k) => modules.has(k));
    if (!key) throw Error("Не найден модуль " + path);
    if (cache.has(key)) return cache.get(key).exports;
    const module = { exports: {} };
    cache.set(key, module);
    function resolve(ref) {
      if (!/^\.{1,2}\//.test(ref))
        throw Error(
          "Доступны относительные импорты проекта. Модуль " +
            ref +
            " не установлен",
        );
      const parts = key.split("/");
      parts.pop();
      for (const part of ref.split("/")) {
        if (part === "..") {
          if (!parts.length) throw Error("Путь вне проекта");
          parts.pop();
        } else if (part !== "." && part) parts.push(part);
      }
      return load(parts.join("/"));
    }
    modules.get(key)(module, module.exports, resolve);
    return module.exports;
  }
  try {
    load(entry);
    postMessage({ done: true });
  } catch (e) {
    postMessage({ done: true, text: String(e) });
  }
}
export function runScript(frame, files, entry, report) {
  const code = files
    .map(
      ([name, body]) =>
        "[" +
        JSON.stringify(name) +
        ",function(module,exports,require){\n" +
        body +
        "\n}]",
    )
    .join(",");
  const source =
    "self.onmessage=()=>(" +
    scriptRunner.toString() +
    ")(new Map([" +
    code +
    "])," +
    JSON.stringify(entry) +
    ");";
  return runWorker(frame, { source }, report);
}
