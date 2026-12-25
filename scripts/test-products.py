"""Exercise signed bundles in Chromium. No upstream network or device installs."""
import base64
import hashlib
import json
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
client = 'https://client.luma.invalid/'
envelope = json.loads((root/'products/catalog.json').read_text())
packages = json.loads(base64.b64decode(envelope['payload']))['packages']
windows = json.loads(base64.b64decode(json.loads((root/'products/windows.json').read_text())['payload']))['packages']
assert len(windows)==15
assert {p['id'] for p in windows} == {'browser'} | {p['id'] for p in json.loads((root/'products/addons.json').read_text())}
for package in packages + windows:
    data = (root / package['path']).read_bytes()
    assert len(data) == package['size']
    assert hashlib.sha256(data).hexdigest() == package['hash']
views = root/'products/views'
views.mkdir(exist_ok=True)
corrupt = False


def route(r):
    u = urlsplit(r.request.url)
    if u.hostname=='client.luma.invalid':
        path = root/'products/web'/(u.path.lstrip('/') or 'index.html')
        if path.name=="dusk.jpg": path=root/"browser/ui/dusk.jpg"
        if path.exists():
            return r.fulfill(path=path)
    if u.hostname=='raw.githubusercontent.com' and '/release/2.2/' in u.path:
        path = root/u.path.split('/release/2.2/',1)[1]
        if path.name.endswith('.png'):
            return r.abort()
        body = path.read_bytes()
        if corrupt and path.name.endswith('.apk'):
            body = b'X'+body[1:]
        return r.fulfill(body=body,headers={'Access-Control-Allow-Origin':'*'})
    r.abort()


def preview(page, name):
    if '--views' in sys.argv:
        page.screenshot(path=views/(name+'.png'))


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=shutil.which('chromium'))
    for platform, size in [('windows',(1080,760)),('tv',(1280,720)),('android',(390,844))]:
        page = b.new_page(viewport=dict(zip(('width','height'),size)))
        page.route('**/*',route)
        page.set_default_timeout(6500)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(client)
        page.evaluate('p=>window.boot({platform:p,kind:"store"})',platform)
        expect(page.locator('#view article')).to_have_count(15 if platform=='windows' else 2)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.evaluate('async env=>{try{await checked({...env,signature:"AAAA"});return false}catch{return true}}',envelope)
        if '--views' in sys.argv:
            page.evaluate("document.querySelector('output').textContent=''")
            if platform != 'windows':
                page.evaluate("installedChanged({store:'1.1.0'})")
            preview(page,'store-'+platform)
        page.fill('#query','browser')
        expect(page.locator('.listing')).to_have_count(1)
        page.locator('button.identity').click()
        expect(page.locator('.product h1')).to_have_text('Luma Browser')
        expect(page.locator('.product .stats')).to_contain_text('3.1.0')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.evaluate('window.goBack()')
        expect(page.locator('#query')).to_have_value('browser')
        page.fill('#query','')
        if platform=='windows':
            page.get_by_role('button', name='Работа', exact=True).click()
            expect(page.locator('.listing')).to_have_count(4)
            page.locator('.identity').filter(has_text='Office').click()
            expect(page.locator('.product')).to_contain_text('Luma OS 2.2.2+')
            page.evaluate("installedChanged({office_suite:'2.2.1'})")
            expect(page.locator('.product')).to_contain_text('Обновить')
            page.evaluate("installedChanged({office_suite:'2.2.2'})")
            expect(page.locator('.product')).to_contain_text('Удалить')
            page.evaluate("installedChanged({})")
            page.evaluate('window.goBack()')
        else:
            page.get_by_role('button', name='Инструменты', exact=True).click()
            expect(page.locator('.listing')).to_have_count(1)
            expect(page.locator('.listing')).to_contain_text('Luma Store')
        page.get_by_role('button', name='Все', exact=True).click()
        if platform != 'windows':
            page.evaluate("installedChanged({store:'1.1.0',browser:'3.0.0'})")
            expect(page.locator('.listing').first).to_contain_text('Обновить')
            page.evaluate("installedChanged({store:'1.1.0',browser:'3.1.0'})")
            expect(page.locator('[data-cmd=launch]')).to_be_visible()
            expect(page.locator('.installed')).to_have_text('Установлено')
            page.evaluate("installedChanged({store:'1.1.0'})")
        page.locator('[data-cmd^="favorite:"]').first.click()
        page.locator('[data-cmd=library]').click()
        expect(page.locator('#view article')).to_have_count(1)
        if platform == 'android':
            corrupt = True
            page.locator('[data-cmd^="download:"]').first.click()
            expect(page.locator('#queue')).to_contain_text('Неверная контрольная сумма')
            corrupt = False
            with page.expect_download() as promise:
                page.locator('[data-cmd^="resume:"]').first.click()
            assert promise.value.path().read_bytes()==(root/'builds/2.2.1/LumaBrowser_Android.apk').read_bytes()
        page.locator('[data-cmd=account]').click()
        expect(page.locator('#email')).to_be_visible()
        expect(page.locator('#origin')).to_have_value('https://account.luma-os.download')
        page.locator('.server summary').click()
        page.fill('#origin','https://custom.example')
        page.click('[data-cmd=server]')
        expect(page.locator('#origin')).to_have_value('https://custom.example')
        page.locator('.server summary').click()
        page.click('[data-cmd=defaultServer]')
        expect(page.locator('#origin')).to_have_value('https://account.luma-os.download')
        if platform=='tv':
            page.keyboard.press('ArrowDown')
            assert page.evaluate('document.activeElement!==document.body')
        page.reload()
        page.evaluate('p=>window.boot({kind:"browser",platform:p,bookmarks:[],url:""})',platform)
        expect(page.locator('[data-cmd=share]')).to_be_visible()
        expect(page.locator('#origin')).to_have_value('https://account.luma-os.download')
        assert not errors, errors
        print('PASS',platform)
        page.close()
    b.close()
