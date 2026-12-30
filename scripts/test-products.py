"""Exercise Store 1.5.0 (wide PC layout, icon ring, zero Скачать, dynamic catalog), Luma ID 1.5.0 (redesigned auth/TOTP/QR/SSO/avatar), and QR round-trip."""
import base64
import hashlib
import hmac
import json
from pathlib import Path
import re
import shutil
import struct
import sys
from urllib.parse import urlsplit
import zlib

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
client = 'https://client.luma.invalid/'
envelope = json.loads((root / 'products/catalog.json').read_text())
packages = json.loads(base64.b64decode(envelope['payload']))['packages']
windows = json.loads(base64.b64decode(json.loads((root / 'products/windows.json').read_text())['payload']))['packages']
addons = json.loads((root / 'products/addons.json').read_text())
assert len(windows) == 15
assert {p['id'] for p in windows} == {'browser'} | {p['id'] for p in addons}
for package in packages + windows:
    data = (root / package['path']).read_bytes()
    assert len(data) == package['size']
    assert hashlib.sha256(data).hexdigest() == package['hash']

live_catalog = json.loads((root / 'products/store_catalog.json').read_text())
for package in live_catalog['packages']:
    data = (root / package['path']).read_bytes()
    assert len(data) == package['size'], package['id']
    assert hashlib.sha256(data).hexdigest() == package['hash'], package['id']

views = root / 'products/views'
views.mkdir(exist_ok=True)
corrupt = False
inject_custom_app = False


def _make_avatar_png(size: int = 64) -> str:
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            r = int(20 + 70 * (x / size))
            g = int(190 - 40 * (y / size) + 30 * (x / size))
            b = int(160 + 80 * (y / size))
            dx, dy = (x - size / 2) / (size / 2), (y - size / 2) / (size / 2)
            dist = (dx * dx + dy * dy) ** 0.5
            if 0.36 < dist < 0.48:
                r, g, b = min(255, r + 90), min(255, g + 90), min(255, b + 90)
            row.extend((max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b))))
        rows.append(bytes(row))
    raw = b''.join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    return 'data:image/png;base64,' + base64.b64encode(png).decode('ascii')


TINY_AVATAR = _make_avatar_png()


def py_totp(secret_b32: str, unix_sec: int) -> str:
    key = base64.b32decode(secret_b32.upper() + '=' * ((8 - len(secret_b32) % 8) % 8))
    msg = struct.pack('>Q', unix_sec // 30)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    off = digest[-1] & 0x0F
    code = (struct.unpack('>I', digest[off:off + 4])[0] & 0x7FFFFFFF) % 1000000
    return f'{code:06d}'


def route(r):
    u = urlsplit(r.request.url)
    if u.hostname == 'client.luma.invalid':
        path = root / 'products/web' / (u.path.lstrip('/') or 'index.html')
        if path.exists():
            return r.fulfill(path=path)
    if u.hostname == 'raw.githubusercontent.com' and '/main/products/store_catalog.json' in u.path:
        doc = json.loads((root / 'products/store_catalog.json').read_text())
        if inject_custom_app:
            apk_rel = 'builds/id-1.0.1/LumaID_Android.apk'
            doc['packages'].append({
                'id': 'demo_game',
                'name': 'Luma Demo Game',
                'version': '1.0.0',
                'category': 'Игры',
                'platform': 'android',
                'channel': 'stable',
                'packageName': 'os.luma.demogame',
                'icon': 'game',
                'accent': '#ff6b6b',
                'description': 'Динамически добавленное приложение без обновления магазина.',
                'requirements': 'Android 9+',
                'path': apk_rel,
                'file': 'LumaID_Android.apk',
                'size': (root / apk_rel).stat().st_size,
                'hash': hashlib.sha256((root / apk_rel).read_bytes()).hexdigest(),
            })
        return r.fulfill(
            body=json.dumps(doc),
            content_type='application/json',
            headers={'Access-Control-Allow-Origin': '*'},
        )
    if u.hostname == 'raw.githubusercontent.com' and ('/release/2.2/' in u.path or '/main/' in u.path):
        marker = '/release/2.2/' if '/release/2.2/' in u.path else '/main/'
        path = root / u.path.split(marker, 1)[1]
        if path.name.endswith('.png'):
            if path.exists():
                return r.fulfill(path=path, content_type='image/png', headers={'Access-Control-Allow-Origin': '*'})
            return r.abort()
        if corrupt and path.name.endswith('.apk'):
            body = b'X' + path.read_bytes()[1:]
            return r.fulfill(body=body, headers={'Access-Control-Allow-Origin': '*'})
        if path.exists():
            return r.fulfill(path=path, headers={'Access-Control-Allow-Origin': '*'})
    if u.hostname == 'account.luma-os.download':
        if u.path == '/v1/me':
            return r.fulfill(
                body=json.dumps({
                    'id': 'luma42',
                    'device': 'dev1',
                    'name': 'Максим',
                    'email': 'max@example.org',
                    'avatar': '❄',
                    'avatar_image': TINY_AVATAR,
                    'otp': True,
                    'devices': [
                        {'id': 'dev1', 'name': 'android · id', 'created': 1766600000, 'expires': 2000000000},
                        {'id': 'dev2', 'name': 'windows · browser', 'created': 1766590000, 'expires': 2000000000},
                        {'id': 'dev3', 'name': 'tv · store', 'created': 1766580000, 'expires': 2000000000},
                    ],
                }),
                content_type='application/json',
                headers={'Access-Control-Allow-Origin': '*'},
            )
        if u.path == '/v1/pair':
            return r.fulfill(
                body=json.dumps({'secret': 'sec123', 'code': 'a1b2c3d4e5', 'qr': ''}),
                content_type='application/json',
                headers={'Access-Control-Allow-Origin': '*'},
            )
        if u.path in ('/v1/approve', '/v1/revoke', '/v1/profile'):
            return r.fulfill(
                body=json.dumps({'ok': True}),
                content_type='application/json',
                headers={'Access-Control-Allow-Origin': '*'},
            )
        if u.path == '/v1/poll':
            return r.fulfill(
                body=json.dumps({'pending': True}),
                content_type='application/json',
                headers={'Access-Control-Allow-Origin': '*'},
            )
    r.abort()


def preview(page, name):
    if '--views' in sys.argv:
        page.screenshot(path=views / (name + '.png'))


with sync_playwright() as pw:
    browser_bin = shutil.which('chromium') or shutil.which('google-chrome')
    assert browser_bin, 'Neither chromium nor google-chrome found'
    b = pw.chromium.launch(executable_path=browser_bin)

    # 1. Verify Store 1.5.0 across Windows (wide 1440x860), Android TV, and Android Phone
    for platform, size in [('windows', (1440, 860)), ('tv', (1280, 720)), ('android', (390, 844))]:
        inject_custom_app = False
        page = b.new_page(viewport=dict(zip(('width', 'height'), size)))
        page.route('**/*', route)
        page.set_default_timeout(7500)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if (m.type == 'error' and "Applying inline style violates" not in m.text) else None)
        page.goto(client)
        store_ver, browser_ver = ('1.6.1', '3.5.0') if platform == 'windows' else ('1.4.0', '3.4.0')
        installed = (dict(store=store_ver, browser=browser_ver, office_suite='2.2.2') if platform=='windows'
                     else dict(store=store_ver, browser_preview='3.6.1'))
        page.evaluate(
            '([p,version])=>window.boot({platform:p,kind:"store",installed:{store:version}})',
            [platform, store_ver],
        )
        expected_count = 18 if platform == 'windows' else (9 if platform == 'android' else 4)
        expect(page.locator('#view article')).to_have_count(expected_count)
        expect(page.locator('[data-cmd=refresh]')).to_contain_text('Проверить обновления')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow on {platform} initial'

        # Zero occurrences of Скачать / скачать
        txt_lower = page.locator('#view').inner_text().lower()
        assert 'скачать' not in txt_lower, f'Found forbidden word скачать on {platform}'

        # Wide PC layout check: header and main should span nearly full width on 1440px
        if platform == 'windows':
            main_w = page.evaluate('document.querySelector("main").getBoundingClientRect().width')
            assert main_w >= 1340, f'Expected wide PC layout >= 1340px, got {main_w}'

        # Verify pure-JS QR round-trip
        for sample_qr in [
            'https://account.luma-os.download/#pair=a1b2c3d4e5',
            'otpauth://totp/Luma:max@example.org?secret=JBSWY3DPEHPK3PXP&issuer=Luma',
        ]:
            decoded = page.evaluate('''async txt => {
                const url = qrDataUrl(txt);
                const img = new Image();
                await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
                const c = document.createElement('canvas');
                c.width = 360; c.height = 360;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 360, 360);
                ctx.drawImage(img, 20, 20, 320, 320);
                const id = ctx.getImageData(0, 0, 360, 360);
                return decodeQrImageData(id.data, 360, 360);
            }''', sample_qr)
            assert decoded == sample_qr, (platform, sample_qr, decoded)

        # Verify RFC 6238 TOTP accuracy
        got_totp = page.evaluate('totpCode("JBSWY3DPEHPK3PXP", 1700000000)')
        exp_totp = py_totp('JBSWY3DPEHPK3PXP', 1700000000)
        assert got_totp == exp_totp, f'TOTP mismatch: {got_totp} != {exp_totp}'

        # Verify catalog signature rejection
        assert page.evaluate('async env=>{try{await checked({...env,signature:"AAAA"});return false}catch{return true}}', envelope)

        # Verify outdated app banner + Update/Open/Uninstall states + nav badge
        page.evaluate("""([store,platform])=>installedChanged(platform==='windows' ?
            {store,browser:'3.1.0'} : {store,browser_preview:'3.5.0'})""", [store_ver,platform])
        expect(page.locator('.updateBanner')).to_contain_text('Доступно обновлений: 1')
        expect(page.locator('.updateBanner')).to_contain_text('Обновить все')
        expect(page.locator('nav [data-cmd=library] .navBadge')).to_have_text('1')

        if platform == 'windows':
            # Animated hero carousel checks (in-place switching without wiping #results)
            expect(page.locator('#spotlight .spotSlide')).to_have_count(4)
            expect(page.locator('#spotlight .spotSlide.has-update').first).to_contain_text('Доступно обновление')
            page.evaluate('window.__resultsRef = document.querySelector("#results");')
            page.locator('#spotlight .spotNav.spotNext').click()
            expect(page.locator('#spotlight .spotSlide[data-slide="1"]')).to_have_class(re.compile(r'\bis-active\b'))
            assert page.evaluate('window.__resultsRef === document.querySelector("#results")'), 'carousel wiped #results'
            page.locator('#spotlight .pager button').nth(0).click()
            expect(page.locator('#spotlight .spotSlide[data-slide="0"]')).to_have_class(re.compile(r'\bis-active\b'))

            # Zero overlap check on outdated cards with Update + Open + Trash + Check
            page.evaluate("""store=>installedChanged({store, calculator:'2.2.0', gamepad_studio:'2.2.0', office_suite:'2.2.0', cut_studio:'2.2.0', browser:'3.1.0'})""", store_ver)
            expect(page.locator('nav [data-cmd=library] .navBadge')).to_have_text('5')
            for vw, vh in [(1440, 860), (1180, 780), (390, 844)]:
                page.set_viewport_size({'width': vw, 'height': vh})
                page.wait_for_timeout(120)
                overlaps = page.evaluate("""() => {
                    const bad = [];
                    for (const card of document.querySelectorAll('.listing')) {
                        const id = card.querySelector('.identity')?.getBoundingClientRect();
                        const act = card.querySelector('.actions')?.getBoundingClientRect();
                        if (!id || !act) continue;
                        const ix = Math.min(id.right, act.right) - Math.max(id.left, act.left);
                        const iy = Math.min(id.bottom, act.bottom) - Math.max(id.top, act.top);
                        if (ix > 2 && iy > 2) bad.push(card.querySelector('b')?.textContent + ' ' + ix.toFixed(0) + 'x' + iy.toFixed(0));
                    }
                    return bad;
                }""")
                assert not overlaps, f'Overlap at {vw}x{vh}: {overlaps}'
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow at {vw}x{vh}'
            page.set_viewport_size({'width': 1440, 'height': 860})
            page.wait_for_timeout(160)
            if '--views' in sys.argv:
                page.evaluate('av=>ssoChanged({server:"https://account.luma-os.download",token:"tok_sso",updatedAt:Date.now(),profile:{id:"luma42",name:"Максим",email:"max@example.org",avatar:"❄",avatar_image:av}})', TINY_AVATAR)
                page.locator('[data-cmd=library]').click()
                page.wait_for_timeout(180)
                qa_dir = Path('/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f85096e9-2ab1-4eaf-9403-3ecda2e7fc8d/scratch')
                qa_dir.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(qa_dir / 'store-updates-qa.png'))
                page.locator('[data-cmd=store]').click()

            page.evaluate("pkg=>installedChanged(pkg)", installed)
            browser_card = page.locator('#view article').filter(has=page.get_by_text('Luma Browser' if platform == 'windows' else 'Luma Browser Preview', exact=True))
            office_card = page.locator('#view article').filter(has_text='Luma Office Suite')
            expect(browser_card.get_by_role('button', name='Открыть')).to_be_visible()
            expect(office_card.locator('.dangerIconBtn')).to_be_visible()
            # Verify addon detail view shows Удалить, featureList, whatsNewBox & shotGallery switching
            page.locator('.identity').filter(has_text='Office').click()
            expect(page.locator('.product')).to_contain_text('Удалить')
            expect(page.locator('.product')).not_to_contain_text('Скачать')
            expect(page.locator('.featureList li').first).to_be_visible()
            expect(page.locator('.whatsNewBox')).to_be_visible()
            if page.locator('[data-cmd^="shot:"]').count() > 1:
                page.locator('[data-cmd="shot:1"]').click()
                expect(page.locator('[data-cmd="shot:1"]')).to_have_attribute('aria-pressed', 'true')
            page.evaluate('window.goBack()')
            # Verify animated icon progress ring renders on busy job
            page.evaluate('''() => {
                const bp = packages.find(p => p.id === 'cut_studio');
                jobs.push({ p: bp, count: Math.round(bp.size * 0.42), paused: false, done: false, state: 'Загрузка…', parts: [] });
                catalog();
            }''')
            expect(page.locator('.listing .appIconWrap.busy .iconRing')).to_be_visible()
            page.evaluate('jobs.length = 0; catalog();')

        page.locator('[data-cmd=library]').click()
        expected_lib = 6 if platform == 'windows' else 2
        expect(page.locator('#view article')).to_have_count(expected_lib)
        page.locator('[data-cmd=store]').click()
        if platform == 'windows':
            page.locator('#view article').filter(has_text='Luma Photo Studio').get_by_role('button', name='В библиотеку').click()
            page.locator('[data-cmd=library]').click()
            expect(page.locator('#view article')).to_have_count(expected_lib + 1)
            page.locator('[data-cmd=store]').click()
            page.locator('#view article').filter(has_text='Luma Photo Studio').get_by_role('button', name='Убрать из библиотеки').click()

        # Verify up-to-date app switches to Open
        page.evaluate("pkg=>installedChanged(pkg)", installed)
        browser_card = page.locator('#view article').filter(has=page.get_by_text('Luma Browser' if platform == 'windows' else 'Luma Browser Preview', exact=True))
        expect(browser_card.get_by_role('button', name='Открыть')).to_be_visible()
        expect(page.locator('.installed').first).to_contain_text('Установлено')

        if platform in ('android','tv'):
            page.evaluate("window.Luma={launchPkg:(id,name)=>window.launched=[id,name]}")
            browser_card.get_by_role('button', name='Открыть').click()
            assert page.evaluate('window.launched')==['browser_preview','os.luma.preview.browser'+('.tv' if platform=='tv' else '')]
            page.evaluate("installedChanged({store:'1.4.0'})")
            expect(browser_card.get_by_role('button',name='Установить',exact=True)).to_be_visible()
            page.evaluate("delete window.Luma;installedChanged({store:'1.4.0',browser_preview:'3.6.1'})")
        # Verify SSO live auto-login + photo avatar inside nav button
        page.evaluate('av=>ssoChanged({server:"https://account.luma-os.download",token:"tok_sso",updatedAt:Date.now(),profile:{id:"luma42",name:"Максим",email:"max@example.org",avatar:"❄",avatar_image:av}})', TINY_AVATAR)
        expect(page.locator('nav .navAvatar')).to_have_attribute('src', TINY_AVATAR)

        if '--views' in sys.argv:
            page.evaluate("document.querySelector('output').textContent=''; lastCheckBanner=''; catalog();")
            page.wait_for_timeout(150)
            preview(page, 'store-' + platform)

        if platform == 'windows':
            # Verify redesigned Luma ID Account Center hero & bento grid
            page.locator('[data-cmd=account]').click()
            expect(page.locator('.acctHero')).to_be_visible()
            expect(page.locator('.acctGrid')).to_be_visible()
            expect(page.locator('.acctCard').first).to_be_visible()
            expect(page.locator('.deviceList')).to_be_visible()
            for vw, vh in [(1440, 860), (390, 844)]:
                page.set_viewport_size({'width': vw, 'height': vh})
                page.wait_for_timeout(120)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow on account center {vw}x{vh}'
            page.set_viewport_size({'width': 1440, 'height': 860})
            page.wait_for_timeout(150)
            if '--views' in sys.argv:
                qa_dir = Path('/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f85096e9-2ab1-4eaf-9403-3ecda2e7fc8d/scratch')
                qa_dir.mkdir(parents=True, exist_ok=True)
                page.evaluate("document.querySelector('output').textContent=''")
                page.screenshot(path=str(qa_dir / 'luma-account-qa.png'), full_page=True)

        # Verify dynamic zero-update app addition on Android
        if platform == 'android':
            inject_custom_app = True
            page.locator('[data-cmd=refresh]').click()
            expect(page.locator('#view article')).to_have_count(expected_count + 1)
            page.get_by_role('button', name='Игры', exact=True).click()
            expect(page.locator('.listing')).to_have_count(1)
            expect(page.locator('.listing')).to_contain_text('Luma Demo Game')
            inject_custom_app = False
            page.locator('[data-cmd=refresh]').click()
            expect(page.locator('#view article')).to_have_count(expected_count)

        # Verify redesigned Luma ID Auth screen & QR Login card
        page.evaluate('ssoChanged({server:"https://account.luma-os.download",token:"",signedOut:true,updatedAt:Date.now()+100})')
        page.locator('[data-cmd=account]').click()
        expect(page.locator('.authTabs')).to_be_visible()
        expect(page.locator('#email')).to_be_visible()
        page.click('[data-cmd="authTab:register"]')
        expect(page.locator('.pwMeter')).to_be_visible()
        page.click('[data-cmd="authTab:login"]')
        page.click('[data-cmd=pair]')
        expect(page.locator('#pair .qrFrame img')).to_have_attribute('src', re.compile(r'^data:image/svg\+xml;base64,'))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'overflow on {platform} qr login'

        assert not errors, errors
        print('PASS store', platform)
        page.close()

    # 2. Capture dedicated desktop Luma ID Auth screenshot
    auth_page = b.new_page(viewport={'width': 1180, 'height': 780})
    auth_page.route('**/*', route)
    auth_page.set_default_timeout(7500)
    auth_page.goto(client)
    auth_page.evaluate('window.boot({platform:"windows",kind:"store",installed:{store:"1.6.1"}})')
    auth_page.locator('[data-cmd=account]').click()
    expect(auth_page.locator('.authCard')).to_be_visible()
    expect(auth_page.locator('.authQrCard')).to_be_visible()
    auth_page.click('[data-cmd=pair]')
    expect(auth_page.locator('#pair .qrFrame img')).to_be_visible()
    if '--views' in sys.argv:
        auth_page.evaluate("document.querySelector('output').textContent=''")
        auth_page.wait_for_timeout(120)
        preview(auth_page, 'luma-id-auth')
    auth_page.close()

    # 3. Verify standalone Android app: Luma ID 1.5.0
    id_page = b.new_page(viewport={'width': 390, 'height': 844})
    id_page.route('**/*', route)
    id_page.set_default_timeout(7500)
    id_errors = []
    id_page.on('pageerror', lambda e: id_errors.append(str(e)))
    id_page.goto(client)
    id_page.evaluate(
        'av=>window.boot({kind:"id",platform:"android",sso:{server:"https://account.luma-os.download",token:"tok_id",updatedAt:Date.now(),profile:{id:"luma42",name:"Максим",email:"max@example.org",avatar:"❄",avatar_image:av}}})',
        TINY_AVATAR,
    )
    expect(id_page.locator('#avatarPreview img.avatarHero')).to_have_attribute('src', TINY_AVATAR)
    expect(id_page.locator('nav .navAvatar')).to_have_attribute('src', TINY_AVATAR)
    assert id_page.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'overflow on luma-id profile'
    if '--views' in sys.argv:
        id_page.evaluate("document.querySelector('output').textContent=''")
        id_page.wait_for_timeout(150)
        preview(id_page, 'luma-id-android')

    id_page.locator('nav [data-cmd=totp]').click()
    expect(id_page.locator('.totpDigits')).to_have_count(0)
    id_page.click('[data-cmd=toggleAddTotp]')
    id_page.fill('#totpIssuer', 'Luma ID')
    id_page.fill('#totpAccount', 'max@example.org')
    id_page.fill('#totpSecret', 'JBSWY3DPEHPK3PXP')
    id_page.click('[data-cmd=addTotp]')
    expect(id_page.locator('.totpDigits')).to_have_count(1)
    assert re.match(r'^\d{3} \d{3}$', id_page.locator('.totpDigits').inner_text().strip())

    id_page.locator('nav [data-cmd=devices]').click()
    expect(id_page.locator('.deviceRow')).to_have_count(3)
    assert not id_errors, id_errors
    print('PASS luma-id android')
    id_page.close()
    b.close()
