"""Exercise the actual bundled desktop with controlled media metadata and no playback."""
from pathlib import Path
from urllib.parse import urlsplit
import base64
import shutil
from playwright.sync_api import sync_playwright, expect

dist = Path(__file__).resolve().parents[1] / 'dist'
cover = 'data:image/svg+xml;base64,' + base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#7b38eb"/></svg>').decode()
media = dict(available=True, title='Northern Sky', artist='Test Artist', is_playing=True,
             duration_sec=100, position_sec=35, thumbnail_base64=cover, source_app='Player')
messages = []


def serve(route):
    url = urlsplit(route.request.url)
    path = (dist / (url.path.strip('/') or 'index.html')).resolve()
    if url.hostname != 'localhost':
        route.abort()
    elif path.is_relative_to(dist) and path.is_file():
        route.fulfill(path=path)
    elif url.path.endswith('/island/v2/state'):
        route.fulfill(json={'ok':True, 'media':media})
    elif url.path.endswith('/overlay/sync'):
        messages.append(route.request.post_data_json)
        route.fulfill(json={'ok': True, 'pending_actions':[]})
    else:
        route.fulfill(status=503, json={'ok':False})


with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width':1280, 'height':800}, reduced_motion='reduce')
    page.set_default_timeout(9000)
    page.route('**/*', serve)
    page.add_init_script("""localStorage.setItem('luma.winter.2027','{"mode":"on","theme":"aurora"}')""")
    errors = []
    page.on('pageerror', lambda error:errors.append(str(error)))
    page.goto('http://localhost/')
    page.locator('[data-luma-taskbar]').wait_for()
    island = page.locator('[data-luma-island]')
    expect(island.get_by_role('status')).to_contain_text('Northern Sky')
    page.wait_for_timeout(850)
    assert any(m['cover_rgb']=='7b38eb'*(48*48) for m in messages), (len(messages),errors)
    assert island.bounding_box()['width'] >= 300
    assert not page.locator('.flake27').first.is_visible()
    media.pop('thumbnail_base64')
    media['title']='Next Track'
    expect(island.get_by_role('status')).to_contain_text('Next Track')
    expect(island.locator('img')).to_have_count(0)
    expect(island.get_by_role('status')).to_have_count(0)
    expect(island).to_contain_text('Next Track')
    assert not errors,errors
    print('PASS music banner, native pixels, cover reset, collapse and reduced motion')
    browser.close()
