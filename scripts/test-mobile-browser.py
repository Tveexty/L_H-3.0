"""Run the APK dashboard assets in Chromium/Chrome with an isolated stand-in for Android."""
import os
import mimetypes
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
origin = 'https://shell.luma.invalid/'
platforms = [('android', 390, 844), ('tv', 1280, 720), ('android', 320, 640), ('tv', 960, 540)]
sample = dict(url='https://example.org/', title='<img src=x onerror=alert(1)>', group='Личные', time=1705000000000)
exec_path = None if os.environ.get('CI') else (shutil.which('chromium') or shutil.which('google-chrome'))

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=exec_path)
    for platform, width, height in platforms:
        tv = platform == 'tv'
        package = 'TV' if tv else 'Android'
        zipfile = ZipFile(Path(os.environ.get('LUMA_OUT_DIR',root/'builds/browser-3.4.0'))/f'LumaBrowser_{package}.apk')
        page = b.new_page(viewport=dict(width=width, height=height))
        page.set_default_timeout(2500)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        def route(r):
            assert r.request.url.startswith(origin)
            name = urlsplit(r.request.url).path.lstrip('/') or 'index.html'
            prefix = 'assets/ui/' if name in ('index.html','brands.js','browser.js','browser.css') else 'assets/'
            if prefix+name not in zipfile.namelist():
                return r.abort()
            r.fulfill(body=zipfile.read(prefix+name), content_type=mimetypes.guess_type(name)[0])
        page.route('**/*', route)
        page.add_init_script('window.sent=[];window.BrowserHost={post:s=>sent.push(JSON.parse(s))}')
        page.goto(origin)
        data = dict(tv=tv, wall='glacier', engine='Google', url='', title='', active=0,
                    closed=1, tabs=[dict(group='Личные'),sample], history=[sample], marks=[sample],
                    zoom=100, files=[], ads=True, restore=True, canBack=False, canForward=False)
        def show(name, **kwargs):
            page.evaluate('([d,p])=>showPanel(d,p,"")', [{**data, **kwargs}, name])
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (name,width)
        def click(cmd):
            page.locator(f'[data-do="{cmd}"]').first.click()
        def last():
            return page.evaluate("sent.at(-1)")
        show('home')
        page.evaluate("document.fonts.ready")
        # Verify 8 new themes & zero old themes on both Android and TV
        walls = page.evaluate('Object.keys(wallpapers)')
        assert walls == ['glacier','nebula','ember','jade','velvet','solaris','cyber','abyss','solid'], walls
        for old in ['aurora','dusk','coast','midnight','bay','blossom','stag']:
            assert old not in walls, old

        if '--views' in sys.argv and width in (390,1280):
            page.screenshot(path=root/f'products/views/browser-{platform}.png')

        if tv:
            expect(page.locator('body')).to_have_class('tv glacier')
            expect(page.locator('nav')).to_be_visible()
            expect(page.locator('#term')).to_be_focused()
            page.keyboard.press('ArrowDown')
            expect(page.locator('.link:focus')).to_have_count(1)
            page.keyboard.press('Enter')
            assert last()['action']=='open'
        else:
            expect(page.locator('.tabBadge')).to_be_visible()
            expect(page.locator('.mobileQuick')).to_be_visible()
            expect(page.locator('nav')).to_be_hidden()
            # Test long-press / contextmenu bottom sheet on shortcut tile under search
            pin_btn = page.locator('[data-pin-idx="0"]')
            pin_btn.dispatch_event('contextmenu')
            expect(page.locator('#pinSheet')).to_be_visible()
            expect(page.locator('#pinSheet [data-do="pinRename:0"]')).to_have_text('Переименовать')
            expect(page.locator('#pinSheet [data-do="edit:pins:0"]')).to_have_text('Изменить сайт')
            expect(page.locator('#pinSheet [data-do="remove:pins:0"]')).to_have_text('Удалить')
            click('pinRename:0')
            page.fill('#pinRenameInput', 'Видео')
            click('pinRenameSave')
            assert last()['action'] == 'save' and last()['key'] == 'pins' and last()['items'][0]['title'] == 'Видео', last()
            # Re-open sheet and test Delete
            show('home')
            page.locator('[data-pin-idx="0"]').dispatch_event('contextmenu')
            click('remove:pins:0')
            assert last()['action'] == 'save' and last()['key'] == 'pins' and len(last()['items']) == 4, last()
            # Re-open sheet and test Edit
            show('home')
            page.locator('[data-pin-idx="0"]').dispatch_event('contextmenu')
            click('edit:pins:0')
            expect(page.locator('#url')).to_be_visible()
            show('home')

        page.fill('#term','EXAMPLE')
        page.locator('#suggest button').click()
        assert last()==dict(action='open',url=sample['url'])
        page.fill('#term','запрос')
        page.press('#term','Enter')
        assert last()==dict(action='open',url='запрос')
        show('tabs')
        if not tv:
            expect(page.locator('.tabGrid')).to_have_count(1)
        page.fill('#filter','example')
        expect(page.locator('#list .item')).to_have_count(1)
        click('edit:tabs:1')
        page.fill('#folder','Работа')
        click('save')
        assert last()==dict(action='group',index=1,folder='Работа')
        show('marks')
        click('edit:marks:-1')
        page.fill('#url','example.com')
        page.fill('#name','Test')
        click('save')
        assert last()['items'][1]['url']=='https://example.com/'
        for panel in ['history','theme','menu','settings','downloads','reader','error']:
            show(panel,url=sample['url'])
            assert page.locator('img').count()==0
        show('downloads', files=[dict(title='example',status='Загружается',pending=True)])
        click('cancelDownload:0')
        assert last()['action']=='cancelDownload' and last()['index']==0
        show('menu', url=sample['url'])
        if not tv:
            expect(page.locator('.menuTopBar')).to_be_visible()
        click('pointer' if tv else 'print')
        assert last()['action']==('pointer' if tv else 'print')
        show('settings')
        if not tv:
            click('setDefaultBrowser')
            assert last()['action'] == 'setDefaultBrowser', last()
            show('settings', defaultBrowser=True)
            expect(page.locator('.defaultOk')).to_be_visible()
            show('settings')
        click('engine:Яндекс')
        assert last()['value']=='Яндекс'
        show('home', account=dict(signedIn=True, name='Максим', avatar='❄', avatarImage='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
        expect(page.locator('.accBtn img.accAvatar')).to_be_visible()
        show('home',private=True,history=[],marks=[])
        assert not page.locator('[data-do="account"],[data-do="history"],[data-do="marks"]').count()
        assert not errors,errors
        print(f'PASS {platform} {width}x{height}')
    b.close()
