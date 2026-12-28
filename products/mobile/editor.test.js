import test from "node:test";
import assert from "node:assert/strict";
import { names } from "./function-catalog.js";
import {
  calculator,
  renameReferences,
  shiftFormula,
  normalize,
} from "./formulas.js";
import { envelope, motionAt, setMotion } from "./motion.js";
import { withDuration } from "./webm.js";

test("Sheet references remain distinct after renaming and relative fill", () => {
  const cells = {
    A1: "=СУММ('Лист 1'!A1:A2)+B1",
    B1: "1",
    A2: "=Лист!B2",
    B2: "=Missing!C3",
  };
  const sheets = [
    { name: "Итог", cells },
    { name: "Лист 1", cells: { A1: "6", A2: "=A1/2" } },
    { name: "Лист", cells: { B2: "=Итог!A2" } },
  ];
  const calc = calculator(cells, sheets);
  assert.equal(calc("A1"), 10);
  assert.equal(calc("A2"), "#ЦИКЛ");
  assert.equal(calc("B2"), "#ССЫЛКА");
  const name = "A1 за '26";
  renameReferences(sheets, sheets[1].name, name);
  sheets[1].name = name;
  assert.equal(calculator(cells, sheets)("A1"), 10);
  assert.equal(shiftFormula(cells.A1, 1, 1), "=СУММ('A1 за ''26'!B2:B3)+C2");
  assert.equal(shiftFormula("=$A$1+$A1+A$1+A1", 2, 3), "=$A$1+$A3+D$1+D3");
  assert.throws(() => shiftFormula("=A1", -1, 0));
});

test("Motion stays in source seconds when splitting clips", () => {
  const clip = { start: 1, end: 5 };
  setMotion(clip, 1, { zoom: 1 });
  setMotion(clip, 5, { zoom: 3, x: 0.5 });
  const tail = { ...clip, start: 2, speed: 2 };
  assert.equal(motionAt(tail, 3).zoom, 2);
  assert.equal(motionAt(tail, 2).x, 0.125);
  tail.smooth = true;
  assert.equal(motionAt(tail, 2).x, 0.078125);
  setMotion(tail, 5, { zoom: 4 });
  assert.equal(motionAt(clip, 5).zoom, 3);
  assert.equal(envelope(0.25, 4, 1, 0.5), 0.25);
  assert.equal(envelope(3.75, 4, 1, 0.5), 0.5);
});

test("WebM duration update preserves cluster bytes and can be repeated safely", async () => {
  const header = Buffer.from(
    "1a45dfa3801853806701ffffffffffffff1549a966872ad7b1830f4240",
    "hex",
  );
  const clusters = Buffer.concat([
    Buffer.from("1f43b675ff", "hex"),
    Buffer.alloc(8600, 19),
  ]);
  const original = new Blob([header, clusters], { type: "video/webm" });
  const result = await withDuration(original, 1.25);
  const bytes = Buffer.from(await result.arrayBuffer());
  assert.equal(
    bytes.readDoubleBE(bytes.indexOf(Buffer.from("448988", "hex")) + 3),
    1250,
  );
  assert.deepEqual(bytes.subarray(-clusters.length), clusters);
  assert.equal(await withDuration(result, 1.25), result);
  const other = new Blob(["unknown"]);
  assert.equal(await withDuration(other, 3), other);
});

import { cell, rc } from "./formulas.js";
import { pack, unpack, subtitles, exportSubs } from "./cut-project.js";
test("Large addresses, bounded lookup and finance functions in RU/EN", () => {
  assert.deepEqual(rc("XFD1048576"), [1048575, 16383]);
  assert.equal(cell(49999, 16383), "XFD50000");
  assert.throws(() => rc("XFE1"));
  const calc = (expr) =>
    calculator({
      A1: "1",
      A2: "2",
      A3: "3",
      B1: "10",
      B2: "20",
      B3: "30",
      C1: "=" + expr,
    })("C1");
  assert.equal(calc('СУММЕСЛИ(A1:A3;">1";B1:B3)'), 50);
  assert.equal(calc("ВПР(2;A1:B3;2;0)"), 20);
  assert.equal(calc('IFNA(XLOOKUP(5,A1:A3,B1:B3),"нет")'), "нет");
  assert.equal(calc("SUM(OFFSET(A1,1,0,2,1))"), 5);
  assert.equal(calc('ДВССЫЛ("B2")'), 20);
  assert.equal(calc("YEAR(DATE(2026,5,6))"), 2026);
  assert.equal(calc('MAXIFS(B1:B3,A1:A3,">1")'), 30);
  assert.equal(calc("PMT(0,10,500)"), -50);
  assert.equal(calc("IFERROR(1/0,7)"), 7);
  assert.equal(calc('REPT("a",1)'), "a");
  assert.equal(calc('ПОВТОР("да";3)'), "дадада");
  assert.equal(calc('REPT("a",99999999)'), "#ЛИМИТ");
  assert.equal(calc('UNKNOWN("a",1)'), "#ИМЯ");
  assert.equal(calc("СУММПРОИЗВ(A1:A3;B1:B3)"), 140);
  assert.equal(calc("ПЛТ(0;10;500)"), -50);
  assert.equal(calc("ОКРУГЛ(1,25;1)"), 1.3);
  assert.equal(calc("НОК(25;10;15)"), 150);
  assert.equal(normalize('СЦЕП("1,2";"МАКС")'), 'CONCAT("1,2","МАКС")');
  assert.equal(calc("СУММ(1;2;3)"), 6);
  assert.equal(calc("SUM(1,2,3)"), 6);
  for (const { ru, en } of names)
    assert.equal(normalize(ru.toLowerCase() + "()"), en + "()");
  const rate = calculator({
    A1: "-100",
    A2: "110",
    B1: "45000",
    B2: "45365",
    C1: "=ЧИСТВНДОХ(A1:A2;B1:B2)",
  })("C1");
  assert.ok(Math.abs(rate - 0.1) < 0.000001);
  assert.equal(calc("ЧИСЛСТОЛБ(A1:B2)"), 2);
  assert.equal(calc("ЕОШИБКА(1/0)"), true);
  assert.equal(calc("ЧЁТН(7)"), 8);
  assert.equal(calc("ДЕС.В.ДВ(6)"), "110");
  assert.equal(shiftFormula("=LOG10(A1)", 1, 0), "=LOG10(A2)");
});
test("Cut package carries original media and timed subtitles, never local grants", async () => {
  const blob = new Blob(["movie"], { type: "video/mp4" }),
    clip = { blob, start: 1, end: 5, duration: 6, speed: 2 };
  clip.titles = subtitles(
    "WEBVTT\n\n00:00:00.500 --> 00:00:01.500\nПроверка",
    clip,
  );
  assert.equal(clip.titles[0].from, 2);
  const doc = {
    title: "Demo",
    clips: [clip, clip],
    id: "old",
    link: { key: "private" },
  };
  const pkg = pack(doc).blob;
  const reopened = await unpack(pkg);
  assert.equal(reopened.link, undefined);
  assert.equal(reopened.clips[0].blob, reopened.clips[1].blob);
  assert.equal(await reopened.clips[0].blob.text(), "movie");
  assert.match(exportSubs(reopened.clips), /00:00:02,500 --> 00:00:03,500/);
  await assert.rejects(unpack(pkg.slice(0, -1)));
});

import { valid, displayNumber, computePivot } from "./cells.js";
import { transcriptCut, ease } from "./motion.js";
test("Excel list, date, zero boundary and aggregate", () => {
  assert.equal(valid("Нет", { kind: "list", items: ["Да", "Нет"] }), true);
  assert.equal(valid("нет", { kind: "list", items: ["Да", "Нет"] }), false);
  assert.equal(valid("2023-02-29", { kind: "date" }), false);
  assert.equal(valid("2024-02-29", { kind: "date" }), true);
  assert.equal(valid("2", { kind: "number", max: 0 }), false);
  assert.ok(
    displayNumber(1.23, { format: 4, currency: "MDL" }).includes("MDL"),
  );
  assert.deepEqual(
    computePivot(
      [
        ["A", 1],
        ["B", 10],
        ["A", 5],
      ],
      { op: "average", filter: "a" },
    ),
    [["A", 3]],
  );
});
test("Subtitle cuts keep original media and timestamps", () => {
  const c = {
    blob: new Blob(["clip"]),
    start: 1,
    end: 7,
    titles: [
      { from: 0, to: 2, text: "a" },
      { from: 4, to: 6, text: "b" },
    ],
  };
  const [a, b] = transcriptCut(c, c.titles.toReversed());
  assert.deepEqual([a.start, a.end, b.start, b.end], [4, 6, 1, 2]);
  assert.equal(a.blob, c.blob);
  assert.equal(ease(0.5, "smooth"), 0.5);
});

import {
  copyClip,
  validPaths,
  siblings,
  nest,
  dissolve,
  moveUnit,
} from "./sequence.js";
test("Independent split metadata and nested timelines survive project export", async () => {
  const clip = {
    blob: new Blob(["v"]),
    start: 0,
    end: 1,
    duration: 1,
    layers: [],
    titles: [],
  };
  const clips = Array.from("abcde", (name) => ({ ...copyClip(clip), name }));
  clips[0].layers.push({ name: "extra" });
  assert.deepEqual(clips[1].layers, []);
  clips[0].layers.pop();
  nest(clips, 0, 0, 2, "inner", "i");
  nest(clips, 1, 0, 2, "outer", "o");
  assert.equal(validPaths(clips), true);
  assert.equal(siblings(clips, 1, 1).units.length, 2);
  assert.equal(moveUnit(clips, 1, 0, 1), 2);
  assert.equal(moveUnit(clips, 2, 1, 1), 3);
  assert.equal(clips.map((c) => c.name).join(""), "dcabe");
  const again = (await unpack(pack({ title: "Project", clips }).blob)).clips;
  assert.equal(again[0].blob, again[4].blob);
  assert.equal(again[2].groups[1].name, "inner");
  dissolve(again, 2, 0);
  assert.equal(again[2].groups[0].key, "i");
  assert.equal(again[1].groups.length, 0);
  again[4].groups = [{ name: "broken", key: "i" }];
  await assert.rejects(unpack(pack({ title: "bad", clips: again }).blob));
});

import { revisions } from "./revisions.js";
test("Word text changes preserve complete Unicode characters and run formatting", () => {
  const para = (text) => ({
    type: "paragraph",
    content: [{ type: "text", marks: [{ type: "bold" }], text }],
  });
  const old = para("Тест 🌍!"),
    now = para("Тест 🌎!");
  const [edit] = revisions([old], [now]);
  assert.deepEqual(
    edit.content.map((r) => [r.text, r.revision]),
    [
      ["Тест ", undefined],
      ["🌍", "delete"],
      ["🌎", "insert"],
      ["!", undefined],
    ],
  );
  assert.equal(edit.content[2].marks[0].type, "bold");
  assert.equal(now.content.length, 1);
  assert.equal(revisions([old], [now, old])[0].content[0].revision, "insert");
  assert.equal(revisions([old, now], [now])[0].content[0].revision, "delete");
});

import { rampSections } from "./sequence.js";
test("Ramped segments cover the source exactly with one fade at either end", () => {
  const c = { start: 1, end: 6, audioIn: 1, audioOut: 2 };
  const parts = rampSections(c, [1, 0.5, 2], true);
  assert.equal(parts.length, 20);
  assert.equal(parts.at(-1).speed, 2);
  assert.equal(parts[0].start, 1);
  assert.equal(parts.at(-1).end, 6);
  assert.ok(parts[1].speed < 1 && parts[1].speed > 0.5);
  for (let i = 1; i < parts.length; i++) {
    assert.equal(parts[i].start, parts[i - 1].end);
    assert.equal(parts[i].audioIn, 0);
    assert.equal(parts[i - 1].audioOut, 0);
  }
  assert.throws(() => rampSections(c, [0, 1]));
});
