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
