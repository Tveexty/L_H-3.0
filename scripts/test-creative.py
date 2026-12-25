"""Test the built desktop. No external network, accounts or real device needed."""
import json
import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'


def serve(route):
    url = urlsplit(route.request.url)
    path = (DIST / (url.path.strip('/') or 'index.html')).resolve()
    if url.hostname != 'localhost':
        route.abort()
    elif url.path=='/api/kernel/store/apps':
        route.fulfill(json={'format':1, 'installed':{'broadcast_studio':'2.2.2','cut_studio':'2.2.2'}, 'uninstalled_ids':[]})
    elif url.path.startswith('/api/kernel/store/module/'):
        name = url.path.rsplit('/',1)[-1]
        raw=(ROOT/'builds/2.2.2/apps'/f'{name}-2.2.2.luma').read_bytes()
        route.fulfill(body=raw[64:].split(b'\n',1)[1],content_type='text/javascript')
    elif path.is_relative_to(DIST) and path.is_file():
        route.fulfill(path=path)
    else:
        route.fulfill(status=503, json={'ok': False})


with sync_playwright() as pl, tempfile.TemporaryDirectory() as temp:
    browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 864}, locale='ru-RU')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', serve)
    page.set_default_timeout(12000)
    page.goto('http://localhost/')
    project = Path(temp) / 'test.lumacut.json'
    for attempt in range(2):
        page.locator('[data-luma-taskbar]').wait_for()
        page.keyboard.press('Alt+Shift+c')
        page.get_by_text('Новый проект', exact=True).wait_for()
        if attempt == 0:
            page.locator('input[accept="video/*,image/*,audio/*"]').first.set_input_files(ROOT / 'public/favicon.ico')
        else:
            page.locator('input[accept=".json,.lumacut"]').set_input_files(project)
            page.get_by_text('Проект загружен', exact=True).wait_for()
        with page.expect_download() as d:
            page.get_by_title('Сохранить проект', exact=True).first.click()
        d.value.save_as(project)
        data = json.loads(project.read_text())
        assert data['clips'][-1]['srcUrl'] == 'media:0'
        assert len(data['assets']) == 1 and data['assets'][0].startswith('data:image/')
        if not attempt:
            previous = data
            page.reload()
        else:
            assert data == previous
    print('PASS Cut project round trip including embedded media')
    page.keyboard.press('Alt+Shift+b')
    broadcast = page.get_by_text('Начать запись', exact=True).first
    expect(broadcast).to_be_in_viewport()
    page.set_viewport_size({'width': 1024, 'height': 720})
    expect(broadcast).to_be_in_viewport()
    assert not errors, errors
    print('PASS desktop shortcuts and Broadcast controls at both sizes')
    browser.close()
