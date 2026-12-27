import test from "node:test";
import assert from "node:assert/strict";
import { calculator, renameReferences, shiftFormula } from "./formulas.js";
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
  assert.equal(calc('REPT("a",1)'), "#ИМЯ");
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
