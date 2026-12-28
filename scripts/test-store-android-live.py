"""Unmodified public Android Store 1.4.0 with real package bytes and a simulated installer."""
import hashlib
import json
import mimetypes
from pathlib import Path
import shutil
from urllib.parse import urlsplit
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
doc=json.loads((root/'products/store_catalog.json').read_text())
editors=[a for a in doc['packages'] if a['platform']=='android' and a['id'] in ('office_suite','cut_studio','code_studio')]
assert len(editors)==3
with ZipFile(root/'builds/store-1.4.0/LumaStore_Android.apk') as z, sync_playwright() as pw:
    requested=[]
    def route(r):
        url=urlsplit(r.request.url)
        file=url.path.strip('/') or 'index.html'
        if url.hostname=='client.luma.invalid' and 'assets/'+file in z.namelist():
            return r.fulfill(body=z.read('assets/'+file),content_type=mimetypes.guess_type(file)[0] or 'application/octet-stream')
        if url.hostname=='raw.githubusercontent.com' and '/main/' in url.path:
            path=url.path.split('/main/',1)[1]
            if path in ['products/store_catalog.json']+[a['path'] for a in editors]:
                requested.append(path)
                return r.fulfill(body=(root/path).read_bytes(),headers={'Access-Control-Allow-Origin':'*'})
        r.abort()
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport={'width':390,'height':840})
    page.route('**/*',route)
    page.on('dialog',lambda d:d.accept())
    page.set_default_timeout(9000)
    page.goto('https://client.luma.invalid/')
    page.evaluate("""async()=>{
        window.present={store:'1.4.0'};window.calls=[];
        window.Luma={
            checkInstalled(map){window.registered=JSON.parse(map);return JSON.stringify(present)},
            beginPkg(file,hash,name){window.apk={file,hash,name,size:0}},
            write(block){apk.size+=atob(block).length},
            install(){calls.push(apk);return true},
            launchPkg(id,pkg){window.opened=pkg}
        };
        await window.boot({kind:'store',platform:'android',installed:present});
    }""")
    for n,a in enumerate(editors,1):
        assert page.evaluate('id=>registered[id]',a['id'])==a['packageName']
        card=page.locator('#results article').filter(has_text=a['name'])
        card.get_by_role('button',name='Установить',exact=True).click()
        page.wait_for_function('n=>calls.length===n&&!busy',arg=n)
        b=page.evaluate('calls.at(-1)')
        assert b==dict(name=a['packageName'],hash=a['hash'],size=a['size'],file=a['file'])
        assert a['path'] in requested
        assert hashlib.sha256((root/a['path']).read_bytes()).hexdigest()==a['hash']
        page.evaluate("async a=>{present[a.id]=a.version;installedChanged(present);await action('refresh')}",a)
        # 1.4 routes the listing's open action to the old desktop bridge.
        # Its completed download queue uses the Android package launcher.
        page.locator('[data-cmd="launch:'+a['id']+'"]').click()
        assert page.evaluate('window.opened')==a['packageName']
        print('PASS Android Store 1.4.0',a['file'])
    # Exercise the ordinary Store against libraries from both previous releases.
    for previous in ('1.3.0','1.4.0'):
        page.evaluate('''async previous => {
            Object.assign(present, {office_suite:previous,cut_studio:previous,code_studio:'1.3.0'});
            installedChanged(present);
            await action('refresh');
        }''',previous)
        assert page.evaluate("availableUpdates().map(p=>p.id).sort()")==['cut_studio','office_suite']
        for a in editors:
            if a['id']=='code_studio':
                continue
            card=page.locator('#results article').filter(has_text=a['name'])
            expect(card.get_by_role('button',name='Обновить',exact=True)).to_be_visible()
    page.evaluate("async list=>{for(const a of list)present[a.id]=a.version;installedChanged(present);await action('refresh')}",editors)
    assert page.evaluate("availableUpdates().length")==0
    print('PASS Store detects Office and Cut from 1.3.0 and 1.4.0 and hides already installed updates')
    browser.close()
