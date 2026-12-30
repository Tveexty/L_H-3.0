"""Desktop Playwright verification for Luma Cut Studio (Go standalone web build)."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
os.chdir(root)
web_dir = root / "build/desktop/cut_studio/web"
shot_path = Path(
    os.getenv(
        "LUMA_CUT_PC_SHOT",
        str(root / "build/desktop/cut_studio/cut-pc-desktop.png"),
    )
)
shot_path.parent.mkdir(parents=True, exist_ok=True)

assert (web_dir / "cut-demo/dusk.webm").is_file(), f"Missing {web_dir / 'cut-demo/dusk.webm'}"

with tempfile.TemporaryDirectory(dir=root / "build") as tmp, sync_playwright() as pw:
    home = Path(tmp)
    src = home / "program.go"
    src.write_text(
        """package main
import ("github.com/Tveexty/L_H-3.0/internal/core";"os")
func main(){if e:=core.RunStandalone(os.Args[1],os.DirFS(os.Args[2]));e!=nil{panic(e)}}
"""
    )
    binary = home / "program"
    subprocess.run(["go", "build", "-buildvcs=false", "-o", binary, src], check=True)
    env = dict(
        os.environ,
        HOME=tmp,
        XDG_CONFIG_HOME=tmp,
        XDG_CACHE_HOME=tmp,
        APPDATA=tmp,
        LOCALAPPDATA=tmp,
    )
    process = subprocess.Popen(
        [binary, "cut_studio", web_dir],
        cwd=tmp,
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    )
    browser = None
    problems = []
    try:
        url = process.stdout.readline().decode().strip()
        assert url, "Standalone server failed to print URL"
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium") or None,
            args=["--autoplay-policy=no-user-gesture-required"],
        )
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.set_default_timeout(15000)
        page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
        page.on(
            "response",
            lambda r: problems.append(f"http {r.status} {urlsplit(r.url).path}")
            if r.status >= 400
            else None,
        )
        page.on(
            "console",
            lambda c: problems.append(f"console.error: {c.text[:220]}")
            if c.type == "error"
            else None,
        )
        page.route(
            "**/*",
            lambda r: r.continue_()
            if urlsplit(r.request.url).hostname == "127.0.0.1"
            else r.abort(),
        )
        page.goto(url)
        expect(page.locator("#app-header")).to_contain_text("Luma Cut Studio")

        # 1. Load dusk.webm demo project
        page.get_by_role("button", name="Демо «Закат»").click()
        try:
            page.wait_for_function(
                "() => { const v = document.querySelector('#workspace video'); return v && v.readyState >= 2 && v.duration > 0; }",
                timeout=15000,
            )
        except Exception:
            diag = page.evaluate("""() => ({
              videos: [...document.querySelectorAll('video')].map(v => ({src: v.currentSrc || v.src, ready: v.readyState, err: v.error?.message || v.error?.code, dur: v.duration})),
              toasts: document.querySelector('#toast')?.textContent || '',
              workspaceText: (document.querySelector('#workspace')?.innerText || '').slice(0, 400),
            })""")
            print("DIAG:", diag, "PROBLEMS:", problems)
            raise
        page.wait_for_timeout(300)
        print("PASS dusk.webm demo loaded in desktop standalone")

        # 2. Verify HyperMotion 52 templates, 14 transitions, Tone Curve panel
        expect(page.locator("#leftHyper .hm-card")).to_have_count(52)
        expect(page.locator("#transition option")).to_have_count(14)
        expect(page.locator("#trGrid .tr-chip")).to_have_count(13)
        expect(page.locator(".lc-tone")).to_have_count(2)  # clip + master adjustment
        page.locator("#grading summary").first.click()
        expect(page.locator("#grading .lc-tone [data-tone='auto']").first).to_be_visible()
        page.locator("#grading .lc-moreTone").first.click()
        expect(page.locator("#grading .lc-toneDetail canvas").first).to_be_visible()
        print("PASS desktop 52 HyperMotion, 14 transitions, Tone Curve + canvas")

        # 3. Verify captionStyle select has 11 options (default + 10 presets)
        expect(page.locator("#captionStyle option")).to_have_count(11)
        # Verify camera path panel has 16 presets
        expect(page.locator("#cameraMount .lb-presets button")).to_have_count(16)
        print("PASS desktop text presets & 16 camera presets")

        # 4. Hotkeys & Клавиши popover
        page.get_by_title("Горячие клавиши").click()
        expect(page.get_by_text("Shift + ← / →")).to_be_visible()
        page.get_by_text("✕", exact=True).click()

        page.keyboard.press("ArrowRight")
        expect(page.locator("#workspace")).to_contain_text("0.017s")
        page.keyboard.press("ArrowLeft")
        expect(page.locator("#workspace")).to_contain_text("0.000s")

        # Space toggles playback safely without shifting/shrinking canvas
        before_box = page.evaluate("""() => {
          const r = document.querySelector('#cutPlayer canvas').getBoundingClientRect();
          return {top: r.top, height: r.height, left: r.left, width: r.width};
        }""")
        page.keyboard.press("Space")
        page.wait_for_timeout(180)
        after_box = page.evaluate("""() => {
          const r = document.querySelector('#cutPlayer canvas').getBoundingClientRect();
          return {top: r.top, height: r.height, left: r.left, width: r.width};
        }""")
        assert abs(after_box["top"] - before_box["top"]) <= 2, f"Canvas shifted vertically on Play: {before_box} -> {after_box}"
        assert abs(after_box["height"] - before_box["height"]) <= 2, f"Canvas resized vertically on Play: {before_box} -> {after_box}"
        page.keyboard.press("Space")
        page.wait_for_timeout(100)
        print("PASS desktop Play canvas stability", before_box, after_box)

        # F toggles fullscreen player
        page.keyboard.press("KeyF")
        page.wait_for_timeout(150)
        expect(page.locator("#fsTransport")).to_be_visible()
        page.keyboard.press("KeyF")
        expect(page.locator("#fsTransport")).to_be_hidden()
        page.wait_for_function(
            "() => !document.fullscreenElement && !document.querySelector('#cutPlayer')?.classList.contains('cut-fs-active')",
            timeout=5000,
        )
        page.wait_for_timeout(200)
        print("PASS desktop hotkeys (Space, ArrowLeft/Right, F, Клавиши)")

        # Inspector zero-overlap & horizontal bounds check
        ctrl_overlaps = page.evaluate("""() => {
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
              bad.push({type: 'bounds', text: el.textContent.trim().slice(0, 30), el: [r.left, r.right], host: [hr.left, hr.right]});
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
                bad.push({type: 'overlap', a: items[i].textContent.trim().slice(0, 25), b: items[j].textContent.trim().slice(0, 25), dx, dy});
              }
            }
          }
          return bad;
        }""")
        assert not ctrl_overlaps, f"Inspector overlap/bounds issues: {ctrl_overlaps}"
        print("PASS desktop inspector #controls zero-overlap & bounds")

        # 5. Computed CSS 3-pane layout + horizontal overflow check + screenshot
        styles = page.evaluate("""() => {
          const grid = document.querySelector('.cut-studio-grid');
          const pro = document.querySelector('.cut-pro');
          return {
            gridDisplay: grid ? getComputedStyle(grid).display : '',
            proBg: pro ? getComputedStyle(pro).backgroundColor : '',
          };
        }""")
        assert styles["gridDisplay"] == "grid", f"Expected .cut-studio-grid display=grid, got {styles}"
        assert styles["proBg"] == "rgb(13, 16, 27)", f"Expected .cut-pro dark bg rgb(13, 16, 27), got {styles}"
        expect(page.locator(".cut-left-pane")).to_be_visible()
        expect(page.locator(".cut-inspector")).to_be_visible()
        expect(page.locator(".mt-wrap")).to_be_visible()
        print("PASS desktop 3-pane CSS grid & dark Studio styling")

        overflow = page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth + 1"
        )
        assert overflow, "Horizontal overflow on desktop 1440x900"
        page.screenshot(path=str(shot_path))
        print(f"SAVED desktop screenshot: {shot_path}")

        assert not problems, f"Errors detected: {problems}"
        print("ALL DESKTOP CUT STUDIO 2.4.1 CHECKS PASSED")
    finally:
        if browser:
            browser.close()
        process.communicate(b"x", timeout=20)
        assert process.returncode == 0, f"Standalone exited with {process.returncode}"
