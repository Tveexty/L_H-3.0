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
for package in packages:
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
        if path.exists():
            return r.fulfill(path=path)
    if u.hostname=='raw.githubusercontent.com' and '/release/2.2/' in u.path:
        path = root/u.path.split('/release/2.2/',1)[1]
        if path.name.endswith('.png'):
            return r.abort()
        if corrupt and path.name.endswith('.apk'):
            body = b'X'+path.read_bytes()[1:]
            return r.fulfill(body=body,headers={'Access-Control-Allow-Origin':'*'})
        return r.fulfill(path=path,headers={'Access-Control-Allow-Origin':'*'})
    r.abort()


def preview(page, name):
    if '--views' in sys.argv:
        page.screenshot(path=views/(name+'.png'))


with sync_playwright() as pw:
    browser_bin = shutil.which('chromium') or shutil.which('google-chrome')
    assert browser_bin, 'Neither chromium nor google-chrome found'
    b = pw.chromium.launch(executable_path=browser_bin)
    for platform, size in [('windows',(1080,760)),('tv',(1280,720)),('android',(390,844))]:
        page = b.new_page(viewport=dict(zip(('width','height'),size)))
        page.route('**/*',route)
        page.set_default_timeout(6500)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(client)
        page.evaluate('p=>window.boot({platform:p,kind:"store",installed:p==="windows"?{store:"1.2.0"}:{store:"1.2.0"}})',platform)
        expect(page.locator('#view article')).to_have_count(4 if platform=='windows' else 2)
        expect(page.locator('[data-cmd=refresh]')).to_contain_text('Проверить обновления')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow on {platform} initial'

        # Verify catalog signature rejection
        assert page.evaluate('async env=>{try{await checked({...env,signature:"AAAA"});return false}catch{return true}}',envelope)

        # Verify clean check-updates action shows up-to-date banner
        page.locator('[data-cmd=refresh]').click()
        expect(page.locator('.updateBanner.ok')).to_contain_text('Все приложения актуальны')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow on {platform} after refresh'

        # Verify outdated app shows banner, Update + Open buttons, and auto-adds to Library
        page.evaluate("installedChanged({store:'1.2.0',browser:'3.0.0'})")
        expect(page.locator('.updateBanner')).to_contain_text('Доступно обновлений: 1')
        expect(page.locator('.updateBanner')).to_contain_text('Обновить все')
        expect(page.locator('.listing').first).to_contain_text('Обновить')
        expect(page.locator('.listing').first.locator('[data-cmd="launch:browser"]')).to_have_text('Открыть')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow on {platform} update banner'
        page.locator('[data-cmd=library]').click()
        expect(page.locator('#view article')).to_have_count(1)
        expect(page.locator('.listing').first).to_contain_text('Luma Browser')
        page.locator('[data-cmd=store]').click()

        # Verify up-to-date app switches button to Open and launches cleanly
        page.evaluate("installedChanged({store:'1.2.0',browser:'3.1.0'})")
        expect(page.locator('[data-cmd="launch:browser"]')).to_have_text('Открыть')
        expect(page.locator('.installed')).to_contain_text('Установлено')
        if '--views' in sys.argv:
            page.evaluate("document.querySelector('output').textContent=''; lastCheckBanner=''; catalog();")
            page.wait_for_timeout(150)
            preview(page,'store-'+platform)

        # Verify Open triggers launch handler
        page.locator('[data-cmd="launch:browser"]').click()
        assert page.evaluate('window.__lastLaunched') == 'browser'

        # Search, details, back, and category filter checks
        page.fill('#query','browser')
        expect(page.locator('.listing')).to_have_count(1)
        page.locator('button.identity').click()
        expect(page.locator('.product h1')).to_have_text('Luma Browser')
        expect(page.locator('.product .stats')).to_contain_text('3.1.0')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.evaluate('window.goBack()')
        expect(page.locator('#query')).to_have_value('browser')
        page.fill('#query','')
        page.get_by_role('button', name='Инструменты', exact=True).click()
        expect(page.locator('.listing')).to_have_count(1)
        expect(page.locator('.listing')).to_contain_text('Luma Store')
        page.get_by_role('button', name='Все', exact=True).click()

        # Reset browser to not-installed and remove from library to test download -> auto-library + Open
        page.evaluate("""() => {
            localStorage.removeItem('library');
            localStorage.removeItem('libraryRemoved');
            installedChanged({store:'1.2.0'});
        }""")
        page.locator('[data-cmd=library]').click()
        expect(page.locator('#view article')).to_have_count(0)
        page.locator('[data-cmd=store]').click()

        if platform == 'android':
            corrupt = True
            page.locator('[data-cmd^="download:"]').first.click()
            expect(page.locator('#queue')).to_contain_text('Неверная контрольная сумма')
            corrupt = False
            with page.expect_download() as promise:
                page.locator('[data-cmd^="resume:"]').first.click()
            assert promise.value.path().read_bytes()==(root/'builds/2.2.1/LumaBrowser_Android.apk').read_bytes()
            # Downloaded app must automatically appear in Library
            page.locator('[data-cmd=library]').click()
            expect(page.locator('#view article')).to_have_count(1)
            expect(page.locator('.listing').first).to_contain_text('Luma Browser')

        if platform == 'windows':
            # Test Windows fallback save() -> download + auto-library + button switches to Open
            with page.expect_download() as promise:
                page.evaluate("""() => {
                    const pkg = packages.find(p => p.id === 'browser' && p.platform === 'windows' && !p.rollback);
                    void save({ p: pkg, data: new Uint8Array(64) });
                }""")
            assert promise.value.suggested_filename == 'LumaBrowser.exe'
            expect(page.locator('.listing').first.locator('[data-cmd="launch:browser"]')).to_have_text('Открыть')
            page.locator('[data-cmd=library]').click()
            expect(page.locator('#view article')).to_have_count(1)
            expect(page.locator('.listing').first).to_contain_text('Luma Browser')
            page.locator('[data-cmd=store]').click()

            # Test native Windows WebView2 IPC mock (saveBegin -> saveChunk -> saveEnd -> launch -> rescan)
            page.evaluate("""async () => {
                window.__ipcOps = [];
                host.nativeStore = true;
                window.chrome = {
                    webview: {
                        postMessage(msg) {
                            window.__ipcOps.push(msg.op);
                            setTimeout(() => {
                                if (msg.op === 'saveEnd') {
                                    window.__storeReply(msg.reqId, {
                                        ok: true,
                                        installed: { store: '1.2.0', browser: '3.1.0' },
                                        launchable: ['browser']
                                    });
                                } else if (msg.op === 'rescan') {
                                    window.__storeReply(msg.reqId, {
                                        ok: true,
                                        installed: { store: '1.2.0', browser: '3.1.0' },
                                        launchable: ['browser']
                                    });
                                } else {
                                    window.__storeReply(msg.reqId, { ok: true });
                                }
                            }, 0);
                        }
                    }
                };
                const sample = new Uint8Array(300000);
                await save({ p: { id: 'browser', name: 'Luma Browser', version: '3.1.0', file: 'LumaBrowser.exe', hash: '0'.repeat(64) }, data: sample });
                await storeAction('launch', 'browser');
                await storeAction('refresh');
            }""")
            ops = page.evaluate('window.__ipcOps')
            for expected_op in ['saveBegin', 'saveChunk', 'saveEnd', 'launch', 'rescan']:
                assert expected_op in ops, f'Missing IPC op {expected_op} in {ops}'
            assert ops.count('saveChunk') == 2, f'Expected 2 saveChunk ops for 300KB payload, got {ops}'

        # Account settings checks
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
            page.locator('[data-cmd=store]').click()
            page.keyboard.press('ArrowDown')
            assert page.evaluate('document.activeElement!==document.body')
            page.locator('[data-cmd=refresh]').focus()
            assert page.evaluate('document.activeElement?.dataset?.cmd==="refresh"')
        page.reload()
        page.evaluate('p=>window.boot({kind:"browser",platform:p,bookmarks:[],url:""})',platform)
        expect(page.locator('[data-cmd=share]')).to_be_visible()
        expect(page.locator('#origin')).to_have_value('https://account.luma-os.download')
        assert not errors, errors
        print('PASS',platform)
        page.close()
    b.close()
