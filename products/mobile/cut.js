import css14 from "./cut14.css" with { type: "text" };
import cssPro from "./studio/cut-pro.css" with { type: "text" };
import { mountCutStudio, importClips } from "./cut-core";
import { pack, unpack } from "./cut-project";
import { $, library, choose, toast } from "./common";
import { loadDuskDemoProject } from "./studio/workspace-ui.js";

export { mountCutStudio, importClips, loadDuskDemoProject };

if (typeof document !== "undefined" && !document.getElementById("luma-cut-css")) {
  const s = document.createElement("style");
  s.id = "luma-cut-css";
  s.textContent = css14 + "\n" + cssPro;
  document.head.append(s);
}

let dispose = () => {};
library({
  title: "Cut Studio",
  accent: "#c4a7ff",
  types: [
    ["Новый монтаж", "clapperboard", () => ({ title: "Мой фильм", clips: [] })],
    [
      "Демо · Закат",
      "sparkles",
      async () => {
        try {
          return await loadDuskDemoProject(importClips);
        } catch (err) {
          toast(err.message);
          return { title: "Мой фильм", clips: [] };
        }
      },
    ],
  ],
  output: pack,
  parse: async (files) => {
    if (/\.lumacut$/i.test(files[0].name)) return unpack(files[0]);
    const title = files[0].name.replace(/\.[^.]+$/, "");
    if (files[0].type.startsWith("audio/"))
      return {
        title,
        music: { name: files[0].name, blob: files[0] },
        clips: [],
      };
    return { title, clips: await importClips(files) };
  },
  open: (create) =>
    choose("*/*", true, async (files) =>
      create(
        /\.lumacut$/i.test(files[0].name)
          ? await unpack(files[0])
          : {
              title: files[0].name.replace(/\.[^.]+$/, ""),
              clips: await importClips(files),
            },
      ),
    ),
  leave: () => dispose(),
  edit(d, change, back) {
    const res = mountCutStudio($("#work"), d, change, back, {
      name: "android",
    });
    dispose = res.dispose;
  },
});
