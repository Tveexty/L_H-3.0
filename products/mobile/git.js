import { Buffer } from "buffer";
import git from "isomorphic-git";
import FS from "@isomorphic-git/lightning-fs";
import { MergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { $, dialog, click, modal, esc, toast, problem } from "./common";
import { read } from "./workspace";
globalThis.Buffer = Buffer;
let fs;
const dir = "/repo";
async function filesOf(io, path = "") {
  const out = [];
  for (const part of await io.readdir(dir + path)) {
    if (part === ".git") continue;
    const name = path + "/" + part;
    if ((await io.stat(dir + name)).isDirectory())
      out.push(...(await filesOf(io, name)));
    else out.push(name.slice(1));
  }
  return out;
}
export function diff(a, b, label) {
  dialog("<h3>" + esc(label) + '</h3><div id="comparison"></div>');
  modal.classList.add("wideDialog");
  const side = (doc) => ({
    doc,
    extensions: [oneDark, EditorState.readOnly.of(true)],
  });
  const view = new MergeView({
    a: side(a),
    b: side(b),
    parent: $("#comparison"),
    collapseUnchanged: { margin: 3, minSize: 9 },
  });
  modal.addEventListener(
    "close",
    () => {
      view.destroy();
      modal.classList.remove("wideDialog");
    },
    { once: true },
  );
}
export async function gitPanel(project, refresh) {
  if (!fs || fs.id !== project.id) {
    fs = new FS("luma-git-" + project.id);
    fs.id = project.id;
  }
  const io = fs.promises,
    params = { fs, dir };
  const mkdir = async (path) => {
    try {
      await io.mkdir(path);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  };
  await mkdir(dir);
  try {
    await io.stat(dir + "/.git");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    await git.init({ ...params, defaultBranch: "main" });
  }
  const names = new Set(project.files.map((f) => f.name));
  for (const name of await filesOf(io))
    if (!names.has(name)) await io.unlink(dir + "/" + name);
  for (const file of project.files) {
    let path = dir;
    for (const part of file.name.split("/").slice(0, -1))
      await mkdir((path += "/" + part));
    await io.writeFile(
      dir + "/" + file.name,
      file.data || Buffer.from(file.text),
    );
  }
  async function panel() {
    const branch = await git.currentBranch(params);
    const refs = await git.listBranches(params);
    const status = (await git.statusMatrix(params)).filter(
      ([, head, work, index]) => work !== head || index !== head,
    );
    const staged = status.some(([, h, , i]) => h !== i && i !== 3);
    const history = refs.length ? await git.log({ ...params, depth: 40 }) : [];
    dialog(`<h3>Git · ${esc(branch)}</h3><small>Репозиторий на устройстве</small>
 <div id="changes"></div>
 <button id="stageAll">Добавить всё</button>
 <input id="authorName" placeholder="Имя автора" value="${esc(project.author || "")}"><input id="message" placeholder="Описание коммита">
 <button id="commit" class="primary">Commit</button>
 <input id="branch" placeholder="Новая ветка"><button id="createBranch">Создать и перейти</button><div id="branches"></div>
 <h3>История</h3>${history.map((c) => "<p>" + c.oid.slice(0, 7) + " · " + esc(c.commit.message) + "</p>").join("")}`);
    const stage = async ([filepath, , work]) =>
      work
        ? git.add({ ...params, filepath })
        : git.remove({ ...params, filepath });
    for (const [n, item] of status.entries()) {
      const [filepath, h, w, i] = item;
      const selected = h !== i && i !== 3;
      $("#changes").insertAdjacentHTML(
        "beforeend",
        `<div class="row"><button class="grow" id="diff${n}">${esc(filepath)}</button><button id="stage${n}">${selected ? "Убрать из индекса" : "В индекс"}</button></div>`,
      );
      click("stage" + n, async () => {
        if (selected) await git.resetIndex({ ...params, filepath });
        else await stage(item);
        await panel();
      });
      click("diff" + n, async () => {
        const before = h
          ? (await git.readBlob({ ...params, oid: history[0].oid, filepath }))
              .blob
          : new Uint8Array();
        const now = project.files.find((f) => f.name === filepath);
        if (before.includes(0) || now?.data) return toast("Двоичный файл");
        diff(
          new TextDecoder().decode(before),
          now?.text || "",
          filepath + " · HEAD / проект",
        );
      });
    }
    $("#commit").disabled = !staged;
    $("#stageAll").disabled = !status.length;
    click("stageAll", async () => {
      for (const item of status) await stage(item);
      await panel();
    });
    click("commit", async () => {
      const name = $("#authorName").value.trim(),
        message = $("#message").value.trim();
      if (!message || !name) throw Error("Введите автора и описание");
      $("#commit").disabled = true;
      try {
        await git.commit({
          ...params,
          author: { name, email: "local@luma.invalid" },
          message,
        });
        project.author = name;
        await refresh();
        await panel();
      } catch (e) {
        $("#commit").disabled = false;
        throw e;
      }
    });
    $("#createBranch").disabled = !history.length || !!status.length;
    click("createBranch", async () => {
      const ref = $("#branch").value.trim();
      await git.branch({ ...params, ref, checkout: true });
      await panel();
    });
    for (const [n, ref] of refs.entries()) {
      if (ref === branch) continue;
      $("#branches").insertAdjacentHTML(
        "beforeend",
        '<button id="checkout' + n + '">' + esc(ref) + "</button>",
      );
      $("#checkout" + n).disabled = !!status.length;
      click("checkout" + n, async () => {
        await git.checkout({ ...params, ref });
        try {
          const paths = await git.listFiles(params);
          const files = await read(
            await Promise.all(
              paths.map(
                async (p) => new File([await io.readFile(dir + "/" + p)], p),
              ),
            ),
            true,
          );
          project.files = files;
          modal.close();
          await refresh();
        } catch (e) {
          await git.checkout({ ...params, ref: branch });
          throw e;
        }
      });
    }
  }
  await panel();
}
