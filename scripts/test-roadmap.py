"""Check the roadmap in the built shell without GitHub or kernel services."""
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
doc = (ROOT / 'ROADMAP.md').read_text()
versions = re.findall(r'^## (\d+\.\d+) · (.+)$', doc, re.M)
assert [v for v, _ in versions] == [f'2.{i}' for i in range(2, 10)] + ['3.0']


def serve(route):
    url = urlsplit(route.request.url)
    path = (DIST / (url.path.strip('/') or 'index.html')).resolve()
    if url.hostname != 'localhost':
        route.abort()
    elif path.is_relative_to(DIST) and path.is_file():
        route.fulfill(path=path)
    else:
        route.fulfill(status=503, json={'ok': False})


with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 864}, locale='ru-RU')
    page.route('**/*', serve)
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://localhost/')
    page.locator('[data-luma-taskbar]').wait_for()
    page.keyboard.press('Alt+Shift+l')
    page.get_by_placeholder('Поиск настроек...').fill('роудмап')
    page.get_by_role('button', name='О системе', exact=True).click()
    panel = page.get_by_role('region', name='Дорожная карта Luma OS')
    expect(panel.get_by_role('link')).to_have_attribute('href', 'https://github.com/Tveexty/L_H-3.0/blob/main/ROADMAP.md')
    expect(panel.get_by_role('tab')).to_have_count(len(versions))
    body = panel.get_by_role('tabpanel')
    for version, title in versions:
        panel.get_by_role('tab', name=version, exact=True).click()
        expect(body.get_by_role('heading')).to_have_text(title)
        section = doc.split('## ' + version + ' · ')[1].split('\n## ')[0]
        assert body.locator('summary').all_text_contents() == re.findall(r'^### (.+)$', section, re.M)
        assert body.locator('li').all_text_contents() == re.findall(r'^- (.+)$', section, re.M)
        body.get_by_text('Как проверим', exact=True).click()
        expect(body.locator('details[open] li').first).to_be_visible()
    tab = panel.get_by_role('tab', selected=True)
    tab.press('ArrowRight')
    expect(tab).to_have_text('2.2')
    tab.press('End')
    expect(tab).to_have_text('3.0')
    tab.press('ArrowLeft')
    expect(tab).to_have_text('2.9')
    tab.press('Home')
    expect(tab).to_have_text('2.2')
    for width, height in [(1366, 864), (1024, 720)]:
        page.set_viewport_size({'width': width, 'height': height})
        panel.scroll_into_view_if_needed()
        assert panel.evaluate('e => e.scrollWidth <= e.clientWidth')
    assert not errors, errors
    print('PASS all nine releases, offline text, settings search, keyboard and layout')
    browser.close()
