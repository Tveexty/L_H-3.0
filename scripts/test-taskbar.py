"""After npm run build, run python3 scripts/test-taskbar.py with Playwright and Chromium."""
import json
import shutil
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "dist"
PREFS = "luma_os_permanent_shell_state_v1"
EDGES = {
    "bottom": ((490, 699), (490, 675)),
    "top": ((490, 0), (490, 25)),
    "left": ((0, 380), (24, 380)),
    "right": ((1099, 380), (1075, 380)),
}


def serve(route):
    url = urlsplit(route.request.url)
    resource = (DIST / (url.path.strip("/") or "index.html")).resolve()
    if url.hostname != "localhost":
        route.abort()
    elif resource.is_relative_to(DIST) and resource.is_file():
        route.fulfill(path=resource)
    elif url.path == "/api/kernel/mobile":
        # A partial phone response used to crash the entire desktop.
        route.fulfill(json={"ok": False})
    elif url.path.startswith("/api/"):
        route.fulfill(status=503, json={"ok": False})
    else:
        route.abort()


def check(browser, position, auto, theme):
    page = browser.new_page(viewport={"width": 1100, "height": 700})
    page.set_default_timeout(10000)
    page.route("**/*", serve)
    state = json.dumps(dict(taskbarPosition=position, taskbarAutoHide=auto, designStyle=theme))
    page.add_init_script(f"localStorage.setItem('{PREFS}', JSON.stringify({state}))")
    page.goto("http://localhost/")
    bar = page.locator(f'[data-luma-taskbar="{position}"]')
    bar.wait_for(state="attached")
    edge = page.locator(f'[data-taskbar-reveal="{position}"]')
    page.mouse.move(500, 350)
    if auto:
        edge.wait_for()
        outer, inner = EDGES[position]
        page.mouse.move(*outer)
        edge.wait_for(state="detached")
        page.wait_for_timeout(450)
        page.mouse.move(*inner)
        page.wait_for_timeout(550)
        assert edge.count() == 0, "panel retracted while pointing at its controls"
    else:
        page.keyboard.press("F11")
        page.wait_for_function("!!document.fullscreenElement")
        page.locator(".luma-noise-hidden-top").first.wait_for(state="attached")
        page.wait_for_timeout(600)
    assert bar.evaluate("""e => {
        const r = e.getBoundingClientRect();
        return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 &&
            r.right <= innerWidth + 1 && r.width > 0 && r.height > 0 &&
            getComputedStyle(e).opacity === '1';
    }"""), f"panel outside viewport at {position}"
    if auto:
        page.mouse.move(520, 330)
        edge.wait_for()
    page.close()
    print("PASS", theme, position, "auto" if auto else "F11", flush=True)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        for style in ["matrix", "glass"]:
            for side in EDGES:
                for hide in (False, True):
                    check(chromium, side, hide, style)
        chromium.close()
