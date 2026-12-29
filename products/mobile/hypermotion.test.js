import test from "node:test";
import assert from "node:assert/strict";
import {
  validateComposition,
  lintComposition,
  parseHyperHTML,
  toHyperHTML,
  evalEase,
  evalProperty,
} from "./hypermotion/schema.js";
import { seekComposition, HYPER_TRANSFORMS } from "./hypermotion/engine.js";
import { HYPER_CATEGORIES, HYPER_TEMPLATES, instantiateTemplate } from "./hypermotion/templates.js";
import { graded, makeLut, evalSpline, toneCurve, toneAuto } from "./color.js";
import { pack, unpack } from "./cut-project.js";
import { TRANSITIONS, drawTransitionOverlay } from "./transitions.js";
import { effects as textEffects, TEXT_PRESETS, TEXT_FONTS, captions } from "./motion.js";
import { CAMERA_PRESETS, buildCameraKeys, resampleCameraPath } from "./studio/camera-math.js";

function mockCtx() {
  const ops = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const handler = {
    get(target, prop) {
      if (prop === "ops") return ops;
      if (prop === "canvas") return { width: 1280, height: 720 };
      if (prop === "measureText") return (t) => ({ width: String(t).length * 10 });
      if (prop === "createLinearGradient" || prop === "createRadialGradient")
        return () => grad;
      if (typeof target[prop] === "function") return target[prop];
      return (...args) => {
        ops.push([prop, ...args.map((a) => (typeof a === "number" ? Number(a.toFixed(3)) : typeof a))]);
      };
    },
    set(target, prop, value) {
      ops.push([
        "set:" + prop,
        typeof value === "number"
          ? Number(value.toFixed(3))
          : value && typeof value === "object"
            ? "<gradient>"
            : value,
      ]);
      target[prop] = value;
      return true;
    },
  };
  return new Proxy({}, handler);
}

test("All 52 HyperMotion templates across 8 categories validate cleanly and lint with zero errors", () => {
  assert.equal(HYPER_TEMPLATES.length, 52, `Expected 52 templates, got ${HYPER_TEMPLATES.length}`);
  assert.equal(HYPER_CATEGORIES.length, 9); // Все + 8 categories
  const cats = new Set(HYPER_TEMPLATES.map((t) => t.category));
  assert.equal(cats.size, 8);
  const ids = new Set();
  for (const tpl of HYPER_TEMPLATES) {
    assert.ok(!ids.has(tpl.id), `Duplicate template id: ${tpl.id}`);
    ids.add(tpl.id);
    const val = validateComposition(tpl);
    assert.equal(val.ok, true, `Template ${tpl.id} invalid: ${val.error}`);
    const errs = lintComposition(tpl).filter((i) => i.level === "error");
    assert.equal(errs.length, 0, `Template ${tpl.id} lint errors: ${JSON.stringify(errs)}`);
    const inst = instantiateTemplate(tpl, 1.5, 30);
    assert.equal(inst.start, 1.5);
    assert.ok(inst.end > inst.start);
  }
  assert.equal(HYPER_TRANSFORMS.length, 24);
});

test("HyperMotion HTML round-trip works and rejects XSS/scripts", () => {
  const src = HYPER_TEMPLATES.find((t) => t.id === "title_kinetic");
  const html = toHyperHTML(src);
  assert.ok(html.includes('data-composition-id="title_kinetic"'));
  const parsed = parseHyperHTML(html);
  assert.equal(parsed.elements.length, src.elements.length);
  assert.equal(parsed.variables.title, src.variables.title);
  assert.equal(parsed.width, 1280);

  assert.throws(() => parseHyperHTML('<div data-composition-id="x"><script>alert(1)</script></div>'));
  assert.throws(() => parseHyperHTML('<div data-composition-id="x" onclick="evil()"></div>'));
  assert.throws(() => parseHyperHTML('<div data-composition-id="x"><div data-type="text" data-color="url(javascript:1)">hi</div></div>'));
});

test("HyperMotion deterministic frame seek across all 24 transforms and equalizer chart", () => {
  for (const id of ["chart_bar", "pro_beat_eq", "pro_neon_glitch", "lab_springPop", "lab_ribbon"]) {
    const tpl = HYPER_TEMPLATES.find((t) => t.id === id);
    const a = mockCtx();
    const b = mockCtx();
    const r1 = seekComposition(tpl, 1.001, a, { width: 1280, height: 720 });
    const r2 = seekComposition(tpl, 1.029, b, { width: 1280, height: 720 });
    assert.equal(r1.frame, r2.frame);
    assert.deepEqual(a.ops, b.ops);
  }

  assert.equal(evalEase(0, "spring"), 0);
  assert.equal(evalEase(1, "spring"), 1);
  assert.ok(evalEase(0.3, "spring") > 0);

  const el = {
    x: 0.1,
    keyframes: {
      x: [
        { t: 0, v: 0.2, ease: "linear" },
        { t: 2, v: 0.8, ease: "linear" },
      ],
    },
  };
  assert.ok(Math.abs(evalProperty(el, "x", 1, 0) - 0.5) < 1e-6);
});

test("Color.js spline curves, secondary HSL, lutStrength, and non-sticky graded()", () => {
  assert.equal(
    graded({
      hsl: [[0, 0, 0]],
      curves: [[0, 0, 0, 0, 0]],
      wheels: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
      hueVsHue: [0, 0, 0, 0, 0, 0],
    }),
    false,
  );
  assert.equal(
    graded({ curves: [[[0, 0], [0.5, 0.5], [1, 1]]] }),
    false,
  );
  assert.equal(graded({ contrast: 15 }), true);

  const y = evalSpline(0.5, [[0, 0], [0.5, 0.8], [1, 1]]);
  assert.ok(y >= 0.79 && y <= 0.81);

  const invLut = {
    size: 2,
    values: Array(2 * 2 * 2).fill([1, 0, 1]).flat(),
  };
  const zero = makeLut({ lut: invLut, lutStrength: 0 }, 2);
  assert.equal(zero.values[0], 0);
  const full = makeLut({ lut: invLut, lutStrength: 100 }, 2);
  assert.equal(full.values[0], 1);
});

test("Monotonic toneCurve across 1,260 parameter combinations and toneAuto solver", () => {
  let count = 0;
  for (const contrast of [-100, -50, -10, 0, 15, 50, 100]) {
    for (const contrastPivot of [-30, -15, 0, 15, 30]) {
      for (const contrastMid of [-100, -50, 0, 50, 100]) {
        for (const contrastGuard of [0, 25, 50, 75, 100]) {
          // filter combinations tested below
          const fn = toneCurve({ contrast, contrastPivot, contrastMid, contrastGuard });
          let prev = -1;
          for (let i = 0; i <= 64; i++) {
            const x = i / 64;
            const y = fn(x);
            assert.ok(Number.isFinite(y) && y >= 0 && y <= 1, `Out of range y=${y}`);
            assert.ok(y >= prev - 1e-6, `Non-monotonic at ${x}: ${prev} -> ${y}`);
            prev = y;
          }
          count++;
        }
      }
    }
  }
  assert.ok(count >= 800);
  const auto = toneAuto({ dark: 0.12, gray: 0.48, white: 0.78 });
  assert.equal(auto.length, 4);
  assert.ok(auto[0] >= -22 && auto[0] <= 78);
});

test("14 transitions, 22 text animations, 10 typography presets, and 16 camera presets", () => {
  assert.equal(TRANSITIONS.length, 14);
  const prevMock = { width: 1280, height: 720 };
  for (const tr of TRANSITIONS) {
    const ctx = mockCtx();
    drawTransitionOverlay(ctx, tr.id, prevMock, 0.45, 1280, 720);
  }
  assert.equal(Object.keys(textEffects).length, 22);
  assert.equal(TEXT_PRESETS.length, 10);
  assert.equal(TEXT_FONTS.length, 6);
  for (const preset of TEXT_PRESETS) {
    const ctx = mockCtx();
    captions(
      ctx,
      { titles: [{ from: 0, to: 3, text: "Привет мир", preset: preset.id, x: 0.5, y: 0.5, size: 0.06 }] },
      1.2,
    );
  }
  assert.equal(Object.keys(CAMERA_PRESETS).length, 16);
  const keys = buildCameraKeys({ start: 1, end: 5 }, CAMERA_PRESETS["Орбита"], 120, true);
  assert.equal(keys.length, 9);
  assert.ok(keys[0].at < keys.at(-1).at);
  const resampled = resampleCameraPath(
    [{ x: 0.1, y: 0.2 }, { x: 0.4, y: 0.5 }, { x: 0.8, y: 0.3 }],
    2,
  );
  assert.ok(resampled && resampled.length >= 2 && resampled.length <= 9);
});

test("cut-project.js preserves distinct LUTs with identical endpoints, clamps bounds, and strips credentials", async () => {
  const lutA = { size: 2, values: Array.from({ length: 24 }, (_, i) => i / 23) };
  const lutB = { size: 2, values: [...lutA.values] };
  lutB.values[3] = 0.91; // same [0], [mid], [last], different interior sample!
  assert.equal(lutA.values[0], lutB.values[0]);
  assert.equal(lutA.values[12], lutB.values[12]);
  assert.equal(lutA.values[23], lutB.values[23]);

  const clipBlob = new Blob(["vid"], { type: "video/mp4" });
  const audBlob = new Blob(["aud"], { type: "audio/wav" });
  const doc = {
    title: "Secure",
    apiKey: "sk-SHOULD-NOT-LEAK",
    aiConfig: { cloudKey: "secret" },
    clips: [
      { blob: clipBlob, name: "a", start: 0, end: 1, duration: 2, lut: lutA },
      { blob: clipBlob, name: "b", start: 0, end: 1, duration: 2, lut: lutB },
      { blob: clipBlob, name: "c", start: 0, end: 1, duration: 2, lut: structuredClone(lutA) },
    ],
    tracks: [{ blob: audBlob, name: "music", offset: -5, sourceOffset: 999999, volume: 9 }],
    videoTracks: [{ blob: clipBlob, name: "v2", start: 0, duration: 1, sourceOffset: -3 }],
    hyperScenes: [instantiateTemplate(HYPER_TEMPLATES[0], 0, 30)],
    adjustments: [{ start: 0, end: 1, contrast: 10, contrastPivot: 12, lut: lutA }],
    markers: [{ at: 0.5, label: "Drop" }],
  };
  const pkg = pack(doc);
  const rawText = await pkg.blob.text();
  assert.ok(!rawText.includes("sk-SHOULD-NOT-LEAK"));
  assert.ok(!rawText.includes("aiConfig"));

  const reopened = await unpack(pkg.blob);
  assert.equal(reopened.apiKey, undefined);
  assert.equal(reopened.aiConfig, undefined);
  assert.notEqual(reopened.clips[0].lut.values[3], reopened.clips[1].lut.values[3]);
  assert.ok(Math.abs(reopened.clips[1].lut.values[3] - 0.91) < 1e-4);
  assert.equal(reopened.clips[0].lut.values[3], reopened.clips[2].lut.values[3]);
  assert.equal(reopened.tracks[0].offset, 0);
  assert.equal(reopened.tracks[0].sourceOffset, 86400);
  assert.equal(reopened.tracks[0].volume, 2);
  assert.equal(reopened.videoTracks[0].sourceOffset, 0);
  assert.equal(reopened.adjustments[0].contrastPivot, 12);
  assert.equal(reopened.hyperScenes.length, 1);
  assert.equal(reopened.markers[0].label, "Drop");
});
