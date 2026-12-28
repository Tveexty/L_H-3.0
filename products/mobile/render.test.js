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
    const blob = new Blob(["test"]);
    const c = {
      blob,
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
          keys: [
            { at: 0.2, x: 0, y: 0, zoom: 1 },
            { at: 1, x: 0.1, y: 0.2, zoom: 1.1 },
          ],
          smooth: true,
          inset: { blob, origin: 0.1 },
        },
        { ...c, speed: 1.5, fade: true },
      ],
      quality: 480,
      fps: 25,
      ratio: "4:5",
      tracks: [
        { blob, offset: 0.5, pan: 0.2, noise: true, compress: true, bass: 2 },
      ],
    };
    const assets = [];
    const plan = await makePlan(
      d,
      (blob, k, type) => {
        if (type === "cube") assets.push([k, blob]);
      },
      async (_, i) =>
        i
          ? [{ blob, start: 0, end: 0.5, transition: "dissolve" }]
          : [{ blob, start: 0, end: 0.5, transition: "wipe" }],
    );
    for (const [k, blob] of assets)
      writeFileSync(join(cwd, k + ".cube"), await blob.text());
    assert.deepEqual(plan.inputs, [
      "clip",
      "inset",
      "png",
      "clip",
      "png",
      "audio",
    ]);
    const graph = plan.graph.replace("[3:a]", "anullsrc=r=48000:cl=stereo,");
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
      "-i",
      "b.mp4",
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
