import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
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
    const plan = await makePlan(
      d,
      () => {},
      async (_, i) =>
        i
          ? [{ blob, start: 0, end: 0.5, transition: "dissolve" }]
          : [{ blob, start: 0, end: 0.5, transition: "wipe" }],
    );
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
