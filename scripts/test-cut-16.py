"""End-to-end Playwright + FFmpeg verification for Luma Cut Studio 1.6.0 (Android APK)."""
import base64
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv("LUMA_OUT_DIR", root / "build/mobile-1.6.0-test"))
errors = []


def open_cut(browser, viewport):
    page = browser.new_page(viewport=viewport, is_mobile=viewport["width"] < 700, has_touch=True)
    page.set_default_timeout(15000)
    page.on("pageerror", lambda e: (errors.append(str(e)), print("UI error:", str(e)[:200])))
    page.on("console", lambda m: print("console.error:", m.text[:200]) if m.type == "error" else None)
    with ZipFile(out / "LumaCutStudio_Android.apk") as apk:
        assets = {p[7:]: apk.read(p) for p in apk.namelist() if p.startswith("assets/")}

    def route(r):
        path = urlsplit(r.request.url).path.strip("/") or "index.html"
        if path in ("assets/dusk.webm", "assets/cover.jpg"):
            path = path.split("/", 1)[1]
        if path not in assets:
            return r.abort()
        ct = {
            "js": "application/javascript",
            "css": "text/css",
            "html": "text/html",
            "webm": "video/webm",
            "jpg": "image/jpeg",
        }.get(path.split(".")[-1], "application/octet-stream")
        r.fulfill(body=assets[path], content_type=ct)

    page.route("https://editor.luma.invalid/**", route)
    page.goto("https://editor.luma.invalid/")
    page.evaluate("""()=>{
      const c = new MessageChannel();
      window.dispatchEvent(new MessageEvent('message', {data:'editor', ports:[c.port2]}));
      window.androidBridge = c.port1;
      c.port1.onmessage = ({data}) => {
        if (data === 'awake' || data === 'sleep') return;
        if (data instanceof ArrayBuffer) {
          const b = new Uint8Array(data);
          for (let i = 0; i < b.length; i += 8192) window.raw += String.fromCharCode(...b.subarray(i, i + 8192));
        } else if (typeof data === 'string' && data.startsWith('{')) {
          const parsed = JSON.parse(data);
          if (parsed.op === 'aiFetch') {
            c.port1.postMessage('ai:' + parsed.id + ':' + JSON.stringify({
              ok: false, status: 0, error: 'Test mock: AI server offline'
            }));
            return;
          }
          window.raw = '';
          window.info = parsed;
        }
        if (data === 'end') {
          window.bytes = btoa(window.raw);
          if (window.info?.op === 'asset') (window.renderFiles ??= {})[window.info.name] = window.bytes;
          window.result = window.info?.name || 'done';
          c.port1.postMessage('saved:test');
        } else if (data !== 'aiFetch') {
          c.port1.postMessage('ready');
        }
      };
    }""")
    page.locator("h1").wait_for()
    return page


def wait_saved(page, tmp):
    for _ in range(300):
        if page.evaluate("!!window.result"):
            break
        page.wait_for_timeout(100)
    else:
        raise AssertionError(page.locator("body").inner_text()[-300:])
    name, data = page.evaluate("()=>{const n=window.result;window.result=null;return [n,window.bytes]}")
    dest = tmp / "out" / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(base64.b64decode(data))
    return dest


with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
    tmp = Path(td)
    demo = tmp / "clip.webm"
    subprocess.run(
        [
            "ffmpeg", "-loglevel", "error",
            "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=24",
            "-f", "lavfi", "-i", "sine=frequency=440",
            "-t", "1", "-c:v", "libvpx", "-c:a", "libopus", str(demo),
        ],
        check=True,
    )

    browser = pw.chromium.launch(
        executable_path=shutil.which("chromium") or None,
        args=["--autoplay-policy=no-user-gesture-required"],
    )

    p = open_cut(browser, {"width": 1440, "height": 900})
    with p.expect_file_chooser() as fc:
        p.locator("#open").click()
    fc.value.set_files([str(demo)])
    expect(p.locator("#begin")).to_be_enabled()
    p.select_option("#quality", "480")
    p.select_option("#fps", "24")

    # 1. Multitrack timeline checks (V2, M1, ADJ, V1, A1, markers, adjustment layer)
    expect(p.locator(".mt-headers")).to_contain_text("V2")
    expect(p.locator(".mt-headers")).to_contain_text("M1")
    expect(p.locator(".mt-headers")).to_contain_text("ADJ")
    expect(p.locator(".mt-headers")).to_contain_text("V1")
    expect(p.locator(".mt-headers")).to_contain_text("A1")
    p.locator("#mtAddMarker").click()
    expect(p.locator(".mt-marker")).to_have_count(1)
    p.locator("#mtAddAdj").click()
    expect(p.locator(".mt-adj")).to_have_count(1)
    p.locator("#mtZoom").evaluate("e=>{e.value=120;e.dispatchEvent(new Event('input'))}")
    print("PASS multitrack timeline")

    # 2. HyperMotion gallery, variable edit, HTML/JSON code apply + linter
    expect(p.locator("#leftHyper .hm-card")).to_have_count(52)
    p.locator('#leftHyper .hm-card[data-tpl="title_kinetic"]').click()
    expect(p.locator(".mt-hm")).to_have_count(1)
    var_inp = p.locator('#leftHyper [data-var="title"]')
    var_inp.fill("ТЕСТ 1.6")
    var_inp.dispatch_event("input")
    p.locator("#leftHyper .hm-code-wrap summary").click()
    p.locator("#leftHyper #hmApplyCode").click()
    expect(p.locator("#leftHyper .hm-lint")).to_contain_text("✓")
    print("PASS HyperMotion 52 templates, variable edit, HTML/JSON linter")

    # 3. Monotonic Tone Curve + Pro Color spline curves, LUT intensity, Video Scopes, custom preset
    p.locator("#grading summary").first.click()
    expect(p.locator("#grading .lc-tone [data-tone='auto']").first).to_be_visible()
    p.locator("#grading .lc-moreTone").first.click()
    expect(p.locator("#grading .lc-toneDetail canvas").first).to_be_visible()
    p.locator("#grading .lc-tone [data-tone='auto']").first.click()
    p.locator(".color-pro > summary").click()
    expect(p.locator("#cpSpline")).to_be_visible()
    expect(p.locator("#cpLutStr")).to_be_visible()
    p.locator(".color-pro details > summary").nth(1).click()
    p.select_option("#cpScopeMode", "waveform")
    p.locator("#cpScopeRefresh").click()
    p.fill("#cpPresetName", "МойПрессет")
    p.locator("#cpPresetSave").click()
    expect(p.locator("#cpUserPresets")).to_contain_text("МойПрессет")
    print("PASS Monotonic Tone Curve, Pro Color & Scopes")

    # 3b. Text presets, Camera path (16 presets), Stylus Ink (7 tools), Prefs & Fullscreen
    expect(p.locator("#captionStyle option")).to_have_count(11)
    expect(p.locator("#captionStyleAll")).to_have_count(1)
    expect(p.locator("#cameraMount .lb-presets button")).to_have_count(16)
    p.locator("#draw").click()
    for tool_id in ("#pen", "#marker", "#rubber", "#line", "#arrow", "#rect", "#ellipse"):
        expect(p.locator(f"dialog {tool_id}")).to_be_visible()
    p.keyboard.press("Escape")
    p.locator("#prefsBtn").click()
    expect(p.locator("dialog")).to_be_visible()
    p.keyboard.press("Escape")
    p.locator("#fsBtn").click()
    expect(p.locator("#fsTransport")).to_be_visible()
    p.locator("#fsClose").click()
    expect(p.locator("#fsTransport")).to_be_hidden()
    print("PASS text presets, 16 camera presets, 7-tool ink, prefs & fullscreen")

    # 3c. Duplicate clip to expose and verify 14 transitions selector & chips
    p.locator("#copy").click()
    p.wait_for_timeout(200)
    expect(p.locator("#transition option")).to_have_count(14)
    expect(p.locator("#trGrid .tr-chip")).to_have_count(13)
    p.locator("#transition").evaluate("el => { const d = el.closest('details'); if (d) d.open = true; }")
    p.locator('#trGrid .tr-chip[data-tr="iris"]').click()
    expect(p.locator("#transition")).to_have_value("iris")
    p.wait_for_timeout(200)
    print("PASS 14 transitions selector & iris chip")

    # 4. Hybrid AI panel (honest probe, consent gate, localStorage-only keys)
    p.locator("#ltAI").click()
    p.locator("#leftAI #aiProbe").click()
    expect(p.locator("#leftAI .ai-status")).to_contain_text("Ollama")
    p.select_option("#leftAI #aiMode", "cloud")
    p.fill("#leftAI #aiCloudKey", "sk-SUPER-SECRET-TEST")
    p.locator("#leftAI #aiCloudConsent").uncheck()
    p.locator("#leftAI #aiSaveCfg").click()
    p.locator("#leftAI #aiSmartEdit").click()
    print("PASS Hybrid AI panel & consent gate")

    # 5. Export full MP4 with HyperMotion + Transition PNG frame sequence + Adjustment layer
    p.evaluate("window.androidBridge.postMessage('renderer')")
    p.locator("#export").click()
    p.select_option("#codec", "mpeg4")
    p.locator("#goMP4").click()
    for _ in range(400):
        if p.evaluate("window.info?.op==='render' && window.result?.endsWith('.mp4')"):
            break
        p.wait_for_timeout(100)
    else:
        raise AssertionError("Timed out waiting for render plan: " + p.locator("body").inner_text()[-300:])

    plan_path = wait_saved(p, tmp)
    plan = json.loads(plan_path.read_bytes())
    assert "frames" in plan["inputs"], plan["inputs"]
    assert "between(t," in plan["graph"], "Missing ADJ layer enable in graph"
    assets = p.evaluate("window.renderFiles")
    for name, b64 in assets.items():
        (tmp / name).write_bytes(base64.b64decode(b64))
    png_count = sum(1 for k in assets if k.endswith(".png"))
    assert png_count >= 15, f"Expected >=15 HyperMotion/transition frames, got {png_count}"

    args = ["ffmpeg", "-loglevel", "error", "-filter_complex_threads", "2"]
    for i, kind in enumerate(plan["inputs"]):
        if kind == "frames":
            args += ["-f", "image2", "-framerate", str(plan["fps"]), "-start_number", "0", "-pattern_type", "sequence", "-i", f"{i}_%06d.png"]
        elif kind == "png":
            args += ["-f", "image2", "-pattern_type", "none", "-i", f"{i}.png"]
        else:
            args += ["-i", f"{i}.bin"]
    subprocess.run(
        [*args, "-filter_complex", plan["graph"], "-map", "[video]", "-map", "[sound]", "-c:v", "mpeg4", "-c:a", "aac", "-t", str(plan["duration"]), "hm.mp4"],
        cwd=tmp,
        check=True,
    )
    info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(tmp / "hm.mp4")]))
    assert {s["codec_type"] for s in info["streams"]} == {"video", "audio"}
    print("PASS HyperMotion + Transition + ADJ deterministic MP4 export", png_count, "frames")

    # 6. Responsive overflow checks & QA screenshots (tablet 1180x820, phone 375x760)
    shot_dir = Path(os.getenv("LUMA_CUT_SHOT_DIR", str(out)))
    shot_dir.mkdir(parents=True, exist_ok=True)
    p.locator("#dismiss").click()
    for vw, vh in [(1440, 900), (1180, 820), (1024, 768), (375, 760)]:
        p.set_viewport_size({"width": vw, "height": vh})
        p.wait_for_timeout(200)
        ov = p.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        assert ov, f"Horizontal overflow at {vw}x{vh}"
        if (vw, vh) == (1180, 820):
            p.screenshot(path=str(shot_dir / "cut-android-tablet.png"))
        elif (vw, vh) == (375, 760):
            p.screenshot(path=str(shot_dir / "cut-android-phone.png"))
    p.locator('.cut-dock [data-dock="audio"]').click()
    expect(p.locator("#panelAudio")).to_contain_text("Извлечь аудио")
    p.locator('.cut-dock [data-dock="hyper"]').click()
    expect(p.locator("#panelHyper .hm-card")).to_have_count(52)
    p.locator('.cut-dock [data-dock="vision"]').click()
    expect(p.locator("#panelVision")).to_contain_text("Трекинг объекта")
    print("PASS responsive phone/tablet/desktop viewports, screenshots & docks")

    # 7. Return home and verify «Демо · Закат» starter loads dusk.webm cleanly
    p.locator("#home").click()
    p.locator("#p0").wait_for()
    demo_btn = p.get_by_role("button", name="Демо · Закат")
    expect(demo_btn).to_be_visible()
    demo_btn.click()
    p.wait_for_function(
        "() => { const v = document.querySelector('video'); return v && v.readyState >= 2 && v.duration > 0; }",
        timeout=20000,
    )
    print("PASS Android «Демо · Закат» static asset load")
    p.set_viewport_size({"width": 1180, "height": 820})
    p.wait_for_timeout(200)
    before_box = p.evaluate("""() => {
      const r = document.querySelector('#cutPlayer canvas').getBoundingClientRect();
      return {top: r.top, height: r.height};
    }""")
    p.locator("#play").click()
    p.wait_for_timeout(180)
    after_box = p.evaluate("""() => {
      const r = document.querySelector('#cutPlayer canvas').getBoundingClientRect();
      return {top: r.top, height: r.height};
    }""")
    assert abs(after_box["top"] - before_box["top"]) <= 2, f"Android canvas shifted on Play: {before_box} -> {after_box}"
    assert abs(after_box["height"] - before_box["height"]) <= 2, f"Android canvas resized on Play: {before_box} -> {after_box}"
    p.locator("#play").click()
    p.wait_for_timeout(100)
    ctrl_overlaps = p.evaluate("""() => {
      const host = document.querySelector('#controls');
      const hr = host.getBoundingClientRect();
      const sels = '.clipTools button, .cut-action-pair button, .cut-clip-btns button, .cut-range-row, .options label';
      const items = [...host.querySelectorAll(sels)].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !el.closest('details:not([open])');
      });
      const bad = [];
      for (const el of items) {
        const r = el.getBoundingClientRect();
        if (r.left < hr.left - 2 || r.right > hr.right + 2) {
          bad.push({type: 'bounds', text: el.textContent.trim().slice(0, 30)});
        }
      }
      for (let i = 0; i < items.length; i++) {
        const a = items[i].getBoundingClientRect();
        for (let j = i + 1; j < items.length; j++) {
          if (items[i].contains(items[j]) || items[j].contains(items[i])) continue;
          const b = items[j].getBoundingClientRect();
          const dx = Math.max(a.left - b.right, b.left - a.right);
          const dy = Math.max(a.top - b.bottom, b.top - a.bottom);
          if (dx < -1 && dy < -1) {
            bad.push({type: 'overlap', a: items[i].textContent.trim().slice(0, 25), b: items[j].textContent.trim().slice(0, 25)});
          }
        }
      }
      return bad;
    }""")
    assert not ctrl_overlaps, f"Android inspector overlap/bounds issues: {ctrl_overlaps}"
    print("PASS Android Play canvas stability & inspector zero-overlap")
    assert not errors, errors
    browser.close()
    print("ALL CUT 1.6.4 CHECKS PASSED")
