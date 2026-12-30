"""Run old and new Store APK assets against local copies of the published feeds."""
import base64
import json
import mimetypes
import os
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root/'products/android'))
from apkmeta import check_upgrade, metadata, verify_preview

out = Path(os.environ.get('LUMA_OUT_DIR', root/'builds/android-preview-1.6.1'))
feed = json.loads((root/'products/android-updates.json').read_text())
items = json.loads(base64.b64decode(feed['payload']))['packages']
assert len(items) == 9
for p in items:
    actual = verify_preview(root/p['path'], p['id'], p['platform'])
    assert all(p[k] == v for k, v in actual.items()), p['path']
    if p['id'] == 'connect':
        old = root/'LumaConnect_Android/LumaConnect_H26.12.9.apk'
        check_upgrade(metadata(old), actual)
    elif p['id'] == 'code_studio':
        check_upgrade(metadata(root/'builds/mobile-1.0.0'/p['file']), actual)
        check_upgrade(metadata(root/'builds/mobile-1.1.0'/p['file']), actual)
        check_upgrade(metadata(root/'builds/mobile-1.2.0'/p['file']), actual)
        check_upgrade(metadata(root/'builds/mobile-1.3.0'/p['file']), actual)
        with ZipFile(root/p['path']) as editor:
            names = set(editor.namelist())
            for abi in ('arm64-v8a','armeabi-v7a','x86','x86_64'):
                assert f'lib/{abi}/libterminal.so' in names, abi
            assert 'assets/pdf-runtime.js' in names
    elif p['id'] in ('office_suite', 'cut_studio'):
        assert actual['versionCode'] >= 10603, actual
        with ZipFile(root/p['path']) as editor:
            names = set(editor.namelist())
            for abi in ('arm64-v8a','armeabi-v7a','x86','x86_64'):
                for lib in {'cut_studio':['ffmpeg','ffprobe','avcodec','avformat','avfilter']}.get(p['id'],[]):
                    assert f'lib/{abi}/lib{lib}.so' in names, (abi,lib)
            assert ('assets/pdf-runtime.js' in names) == (p['id']!='cut_studio')
    else:
        assert actual['versionCode'] >= (30600 if p['id'] == 'browser' else 10600), actual
try:
    check_upgrade(metadata(root/'builds/browser-3.3.0/LumaBrowser_Android.apk'),
                  metadata(root/'builds/browser-3.4.0/LumaBrowser_Android.apk'))
except ValueError as err:
    assert 'signerSha256' in str(err)
else:
    raise AssertionError('An incompatible Browser APK passed the publication check')
print('PASS signed APK identities and upgrade paths, incompatible release rejected')


def route(r):
    url = urlsplit(r.request.url)
    name = url.path.lstrip('/') or 'index.html'
    headers = {'Access-Control-Allow-Origin': '*'}
    if url.hostname == 'client.luma.invalid':
        if 'assets/'+name not in archive.namelist():
            return r.abort()
        body = archive.read('assets/'+name)
        # Exercise remote updates even when the real bundle is already current.
        if name == 'preview.json' and online:
            doc = json.loads(body)
            for row in doc['packages']:
                row.update(version='0.1.0', versionCode=1)
            body = json.dumps(doc).encode()
        return r.fulfill(body=body, content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')
    if url.hostname == 'raw.githubusercontent.com':
        if name.endswith('/products/android-updates.json') and not online:
            return r.fulfill(json=dict(feed, signature='AAAA'), headers=headers)
        for branch in ('main', 'release/2.2'):
            prefix = 'Tveexty/L_H-3.0/'+branch+'/'
            if name.startswith(prefix):
                path = root/name[len(prefix):]
                if path.is_file() and path.suffix in ('.json', '.apk'):
                    return r.fulfill(path=path, headers=headers)
    r.abort()


with sync_playwright() as pl:
    chrome = pl.chromium.launch(executable_path=shutil.which('chromium'))
    for device, platform in [('Android', 'android'), ('TV', 'tv')]:
        available = {p['id']: p for p in items if p['platform'] == platform}
        for legacy in (True, False):
            online = True
            folder = root/'builds/store-1.4.0' if legacy else out
            with ZipFile(folder/f'LumaStore_{device}.apk') as archive:
                page = chrome.new_page()
                page.set_default_timeout(10000)
                page.route('**/*', route)
                page.goto('https://client.luma.invalid/')
                page.evaluate("""async ([platform,legacy,apps])=>{
                  window.calls=[];
                  window.installed=legacy ? {store:'1.4.0',browser:'3.3.0'} :
                    Object.fromEntries(Object.keys(apps).map(id=>[id,'1.0.0']));
                  window.Luma={
                    checkInstalled(){return JSON.stringify(window.installed)},
                    installedSigner(name){return Object.values(apps).find(p=>p.packageName===name)?.signerSha256},
                    beginPkg(file,hash,pkg){window.call={file,hash,pkg,size:0}},
                    beginVerifiedPkg(file,hash,pkg,cert,code){
                      this.beginPkg(file,hash,pkg); Object.assign(call,{cert,code});
                    },
                    write(data){call.size+=atob(data).length},
                    install(){calls.push(call);return true}
                  };
                  await boot({platform,kind:'store',preview:!legacy,installed:window.installed});
                }""", [platform, legacy, available])
                if legacy:
                    assert page.evaluate('availableUpdates().length') == 0
                    for i, app in enumerate(('store', 'browser'), 1):
                        page.evaluate("""app=>storeAction('download',packages.findIndex(p=>
                            p.platform===host.platform && p.id===app+'_preview'))""", app)
                        page.wait_for_function('n=>calls.length===n && !busy', arg=i)
                        call = page.evaluate('calls.at(-1)')
                        assert call['pkg'] == available[app]['packageName'] and call['hash'] == available[app]['hash']
                    if platform == 'android':
                        for i, app in enumerate(('office_suite','cut_studio','code_studio'), 3):
                            page.evaluate("""app=>storeAction('download',packages.findIndex(p=>
                                p.platform===host.platform && p.id===app))""", app)
                            page.wait_for_function('n=>calls.length===n && !busy', arg=i)
                            call = page.evaluate('calls.at(-1)')
                            expected = available[app]
                            assert (call['pkg'],call['hash'],call['size']) == (
                                expected['packageName'],expected['hash'],expected['size'])
                        print('PASS regular Android Store 1.4 downloads all three editors')
                    print('PASS', device, 'regular Store 1.4 side-by-side browser and store')
                else:
                    assert page.evaluate('availableUpdates().length') == len(available)
                    page.evaluate("storeAction('updateAll')")
                    for i in range(1, len(available)+1):
                        page.wait_for_function('n=>calls.length===n && !busy', arg=i)
                        call = page.evaluate('calls.at(-1)')
                        app = next(p for p in available.values() if p['packageName'] == call['pkg'])
                        assert (call['cert'], call['code'], call['hash'], call['size']) == (
                            app['signerSha256'], app['versionCode'], app['hash'], app['size'])
                        assert (app['id'] == 'store') == (i == len(available))
                        page.evaluate('p=>{installed[p.id]=p.version; installedChanged(installed)}', app)
                    assert page.evaluate('jobs.length===0 && !availableUpdates().length')
                    page.evaluate("""()=>{
                      installed.browser='3.5.0';
                      window.Luma.installedSigner=()=> '0'.repeat(64);
                      installedChanged(installed);
                    }""")
                    assert page.evaluate("packages.find(p=>p.id==='browser').signerConflict && !availableUpdates().length")
                    online = False
                    assert not page.evaluate('update()')
                    assert page.evaluate("packages.every(p=>p.downloadUrl.startsWith(location.origin+'/'))")
                    print('PASS', device, 'verified feed, queue, self-update last, signer mismatch, tampered feed fallback')
                page.close()
    chrome.close()
