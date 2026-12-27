import { loadMicroPython } from "@micropython/micropython-webassembly-pyscript";
async function execute({ data: { files, entry, bytes, stdin } }) {
  try {
    const url = URL.createObjectURL(
      new Blob([bytes], { type: "application/wasm" }),
    );
    const output = [];
    // unbuffered output also handles print(..., end="").
    const write = (b) => {
      if (output.length >= 65536) throw Error("Лимит вывода 64 КБ");
      output.push(b[0]);
    };
    const mp = await loadMicroPython({
      url,
      heapsize: 4194304,
      stdin: () => null,
      stdout: write,
      stderr: write,
      linebuffer: false,
    });
    for (const file of files) {
      const path = "/" + file.name;
      mp.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")) || "/");
      mp.FS.writeFile(path, file.text);
    }
    mp.globals.set("__file__", "/" + entry);
    mp.globals.set("_luma_lines", stdin);
    mp.runPython(`_luma_input = iter(_luma_lines.splitlines())
def input(prompt=""):
    print(prompt, end="")
    try:
        return next(_luma_input)
    except StopIteration:
        raise EOFError("Добавьте данные в раздел Ввод для input()")`);
    mp.runPython(
      "import sys\nsys.path.insert(0, __file__.rsplit('/', 1)[0] or '/')\nsys.path.append('/')",
    );
    try {
      mp.runPython(files.find((f) => f.name === entry).text);
    } finally {
      postMessage({ text: new TextDecoder().decode(new Uint8Array(output)) });
    }
    postMessage({ done: true });
  } catch (e) {
    postMessage({ done: true, text: String(e) });
  }
}
self.onmessage = execute;
