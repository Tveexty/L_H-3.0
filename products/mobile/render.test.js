import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makePlan } from "./render-plan.js";
test("FFmpeg export: trimmed clips, silent input, motion, image, PiP and music", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "cut-test-"));
  const ff = (...args) =>
    execFileSync(
      "ffmpeg",
      [
        "-hide_banner",
        "-v",
        "error",
        "-threads",
        "1",
        "-filter_threads",
        "1",
        "-filter_complex_threads",
        "1",
        ...args,
      ],
      { cwd },
    );
  try {
    ff(
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=320x240:rate=25:duration=2",
      "-f",
      "lavfi",
      "-i",
      "sine=duration=2",
      "-c:v",
      "mpeg4",
      "-c:a",
      "aac",
      "a.mp4",
    );
    ff("-i", "a.mp4", "-an", "-c:v", "copy", "b.mp4");
    ff("-i", "a.mp4", "-frames:v", "1", "test.png");
    const blobA = new Blob(["a"]);
    const blobB = new Blob(["b"]);
    const blobPng = new Blob(["p"]);
    const blobAudio = new Blob(["m"]);
    const c = {
      start: 0.1,
      end: 1.6,
      rotation: 90,
      light: 20,
      contrast: 45,
      grain: 12,
      sharpen: 5,
      clarity: 12,
      vignette: 25,
      audioIn: 0.3,
    };
    const d = {
      clips: [
        {
          ...c,
          blob: blobA,
          keys: [
            { at: 0.2, x: 0, y: 0, zoom: 1 },
            { at: 1, x: 0.1, y: 0.2, zoom: 1.1 },
          ],
          smooth: true,
          inset: { blob: blobB, origin: 0.1 },
        },
        { ...c, blob: blobB, speed: 1.5, fade: true },
      ],
      quality: 480,
      fps: 25,
      ratio: "4:5",
      tracks: [
        {
          blob: blobAudio,
          offset: 0.5,
          pan: 0.2,
          noise: true,
          compress: true,
          bass: 2,
        },
      ],
    };
    const assets = [];
    const plan = await makePlan(
      d,
      (blob, k, type) => {
        if (type === "cube") assets.push([k, blob]);
      },
      async (_, i) =>
        i === -1
          ? []
          : i
            ? [{ blob: blobPng, start: 0, end: 0.5, transition: "dissolve" }]
            : [{ blob: blobPng, start: 0, end: 0.5, transition: "wipe" }],
    );
    for (const [k, blob] of assets)
      writeFileSync(join(cwd, k + ".cube"), await blob.text());
    assert.deepEqual(plan.inputs, ["clip", "inset", "png", "png", "audio"]);
    assert.ok(!plan.graph.includes("geq=r='clip("));
    assert.ok(plan.graph.includes("unsharp="));
    assert.ok(plan.graph.includes("vignette="));
    assert.ok(plan.graph.includes("noise="));
    const graph = plan.graph.replace("[1:a]", "anullsrc=r=48000:cl=stereo:d=3,");
    ff(
      "-i",
      "a.mp4",
      "-i",
      "b.mp4",
      "-f",
      "image2",
      "-pattern_type",
      "none",
      "-i",
      "test.png",
      "-f",
      "image2",
      "-pattern_type",
      "none",
      "-i",
      "test.png",
      "-i",
      "a.mp4",
      "-filter_complex",
      graph,
      "-map",
      "[video]",
      "-map",
      "[sound]",
      "-c:v",
      "mpeg4",
      "-c:a",
      "aac",
      "-t",
      String(plan.duration),
      "out.mp4",
    );
    const { streams } = JSON.parse(
      execFileSync(
        "ffprobe",
        ["-loglevel", "error", "-show_streams", "-of", "json", "out.mp4"],
        { cwd },
      ),
    );
    assert.equal(streams[0].width, 480);
    assert.equal(streams[0].height, 600);
    assert.equal(streams[0].r_frame_rate, "25/1");
    assert.equal(streams[1].codec_name, "aac");
    for (const s of streams) assert.ok(Math.abs(+s.duration - 2.5) < 0.1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

import {
  parseCube,
  makeLut,
  cubeBlob,
  presets,
  sample,
  controls,
} from "./color.js";
test("RGB LUT interpolation and presets", async () => {
  const lut = parseCube(await cubeBlob(makeLut({})).text());
  const rgb = sample(lut, 0.23, 0.41, 0.76, []);
  assert.ok(
    Math.abs(rgb[0] - 0.23) < 1e-6 &&
      Math.abs(rgb[1] - 0.41) < 1e-6 &&
      Math.abs(rgb[2] - 0.76) < 1e-6,
  );
  assert.throws(() => parseCube("LUT_3D_SIZE 65\n0 0 0"));
  for (const c of [
    ...Object.values(presets),
    ...Object.keys(controls).flatMap((k) => [{ [k]: 100 }, { [k]: -100 }]),
  ])
    assert.ok(makeLut(c, 9).values.every((x) => x >= 0 && x <= 1));
});
test("Mix masked video layers with audio, a freeze and reverse", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "cut-mix-"));
  const ff = (args) =>
    execFileSync(
      "ffmpeg",
      ["-v", "error", "-filter_complex_threads", "1", ...args],
      { cwd },
    );
  try {
    ff([
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=128x96:r=24",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=200",
      "-t",
      "0.5",
      "-c:v",
      "mpeg4",
      "-c:a",
      "aac",
      "a.mp4",
    ]);
    const blob = new Blob(["test"]),
      layer = {
        blob,
        x: 0.3,
        y: 0.4,
        alpha: 0.8,
        size: 0.4,
        origin: 0.05,
        duration: 0.5,
        volume: 0.3,
        mask: "circle",
        feather: 0.2,
        keyColor: "#00ff00",
        threshold: 0.12,
      };
    const c = {
      start: 0,
      end: 0.4,
      blob,
      bezier: [0.15, 0.9],
      keys: [
        { at: 0, x: 0, y: 0, zoom: 1 },
        { at: 0.4, x: 0.1, y: 0.1, zoom: 1.1 },
      ],
    };
    const plan = await makePlan(
      {
        fps: 24,
        bitrate: 500,
        quality: 144,
        clips: [
          {
            ...c,
            freezeAt: 0.1,
            layers: [layer, { ...layer, blend: "multiply", mask: "rect" }],
          },
          { ...c, reverse: true },
        ],
      },
      () => {},
    );
    assert.equal(plan.inputs.length, 1);
    assert.ok(plan.graph.includes("anullsrc=r=48000:cl=stereo:d=0.4"));
    ff([
      ...plan.inputs.flatMap(() => ["-i", "a.mp4"]),
      "-filter_complex",
      plan.graph,
      "-map",
      "[video]",
      "-map",
      "[sound]",
      "-c:v",
      "mpeg4",
      "-c:a",
      "aac",
      "-t",
      "0.8",
      "out.mp4",
    ]);
    const result = JSON.parse(
      execFileSync(
        "ffprobe",
        ["-v", "error", "-show_streams", "-of", "json", "out.mp4"],
        { cwd },
      ),
    );
    assert.equal(result.streams.length, 2);
    assert.ok(+result.streams[0].duration > 0.7);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("Deduplicated 20-segment ramp, push transition, EQ, and ducking", async () => {
  const blob = new Blob(["clip"]);
  const png = new Blob(["png"]);
  const music = new Blob(["mus"]);
  const { rampSections } = await import("./sequence.js");
  const base = {
    blob,
    start: 0,
    end: 5,
    duration: 5,
    freezeAt: 1,
    reverse: true,
    fade: true,
    titles: [{ from: 0.5, to: 4.5, text: "hi" }],
  };
  const clips = rampSections(base, [1, 0.5, 2], true);
  assert.equal(clips.length, 20);
  assert.equal(clips[0].freezeAt, 1);
  assert.equal(clips[1].freezeAt, undefined);
  assert.equal(clips[1].fade, undefined);
  assert.equal(clips[0].reverse, undefined);
  assert.equal(clips.at(-1).reverse, true);
  const plan = await makePlan(
    {
      fps: 24,
      quality: 480,
      clips,
      tracks: [
        {
          blob: music,
          offset: 0,
          volume: 0.8,
          eq: [3, -2, 0, 2, 4],
          duckIntervals: [[0.5, 1.5]],
          duckLevel: 0.2,
        },
      ],
    },
    () => {},
    async (_, i) =>
      i === 1 ? [{ blob: png, start: 0, end: 0.3, transition: "push" }] : [],
  );
  assert.deepEqual(plan.inputs, ["clip", "png", "audio"]);
  assert.ok(plan.graph.includes("split="));
  assert.ok(plan.graph.includes("tpad=stop_mode=clone"));
  assert.ok(plan.graph.includes("between(t,0.5,1.5)"));
  assert.ok(plan.graph.includes("equalizer=f=60:"));
});

test("Secondary audio atrim sourceOffset/duration and transition frames sequence", async () => {
  const blob = new Blob(["clip"]);
  const music = new Blob(["mus"]);
  const plan = await makePlan(
    {
      fps: 30,
      quality: 720,
      clips: [
        { blob, start: 0, end: 2, duration: 2 },
        { blob, start: 0, end: 2, duration: 2, transition: "iris" },
      ],
      tracks: [
        {
          blob: music,
          offset: 0.5,
          sourceOffset: 1.25,
          duration: 2.5,
          volume: 0.7,
        },
      ],
    },
    () => {},
    async (_, i) =>
      i === 1 ? [{ start: 0, end: 0.45, frames: async function* () {} }] : [],
  );
  assert.ok(plan.inputs.includes("frames"));
  assert.ok(
    plan.graph.includes("atrim=start=1.25:duration=2.5,asetpts=PTS-STARTPTS"),
    plan.graph,
  );
  assert.ok(plan.graph.includes("enable='gte(t,0)*lt(t,0.45)'"), plan.graph);
});


