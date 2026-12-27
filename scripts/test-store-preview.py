"""Exercise the signed Preview Store assets with an isolated Android installer bridge."""
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

out = Path(os.environ.get("LUMA_OUT_DIR", "build/android-preview"))
tools = Path(os.environ["ANDROID_HOME"]) / "build-tools/35.0.0"
certificates = set()
names = set()
for path in sorted(out.glob('Luma*.apk')):
    cert = subprocess.check_output([tools/'apksigner','verify','--print-certs',path],text=True)
    certificates.add(re.search('certificate SHA-256 digest: (\\w+)',cert)[1])
    info = subprocess.check_output([tools/'aapt2','dump','badging',path],text=True)
    app = re.match("package: name='([^']+)'",info)[1]
    assert app.startswith('os.luma.preview.') and 'os.luma.preview.permission.SSO' in info
    names.add(app)
assert len(names)==5 and len(certificates)==1
print('PASS names, signatures and separate SSO permission')

with sync_playwright() as pl:
    chrome=pl.chromium.launch(executable_path=shutil.which('chromium'))
    for label, platform in [('Android','android'),('TV','tv')]:
        with ZipFile(out/f'LumaStore_{label}.apk') as z:
            entries=json.loads(z.read('assets/preview.json'))['packages']
            for p in entries:
                raw=z.read('assets/'+p['file'])
                assert len(raw)==p['size'] and hashlib.sha256(raw).hexdigest()==p['hash']
                if p['id'] in ('office_suite','cut_studio','code_studio'):
                    assert raw==(Path('builds')/('mobile-'+p['version'])/p['file']).read_bytes()
                elif p['id'] != 'connect':
                    assert p['packageName'] in names
                    assert raw==(out/p['file']).read_bytes()
            def route(r):
                url=urlsplit(r.request.url)
                file=url.path.strip('/') or 'index.html'
                if url.hostname!='client.luma.invalid' or 'assets/'+file not in z.namelist():
                    return r.abort()
                return r.fulfill(body=z.read('assets/'+file),
                                 content_type=mimetypes.guess_type(file)[0] or 'application/octet-stream')
            page=chrome.new_page()
            page.route('**/*',route)
            page.on('dialog',lambda d:d.accept())
            page.set_default_timeout(8000)
            page.goto('https://client.luma.invalid/')
            page.evaluate("""async platform=>{
              window.installCalls=[];
              window.Luma={
                beginPkg(name,hash,packageName){window.nextPkg={name,hash,packageName,size:0}},
                write(data){nextPkg.size+=atob(data).length},
                install(){installCalls.push(nextPkg);return true},
                launchPkg(id,pkg){window.launched=pkg}
              };
              await window.boot({kind:'store',platform,preview:true,installed:{store:'1.5.0'}});
              local.library=JSON.stringify(packages.filter(p=>p.id!=='connect').map(p=>p.id));
              await action('library');
              await action('batch:restore');
            }""",platform)
            expected=[p for p in entries if p['id']!='connect']
            installed={'store':'1.5.0'}
            for n,pkg in enumerate(expected,1):
                page.wait_for_function('n=>installCalls.length===n && !busy',arg=n)
                call=page.evaluate('installCalls.at(-1)')
                assert (call['packageName'],call['size'],call['hash'])==(pkg['packageName'],pkg['size'],pkg['hash'])
                page.evaluate('v=>installedChanged(v)',installed)
                assert page.evaluate('installCalls.length')==n
                installed[pkg['id']]=pkg['version']
                page.evaluate('v=>installedChanged(v)',installed)
            page.wait_for_function('!jobs.length && !busy')
            page.evaluate("storeAction('open',packages.findIndex(p=>p.id==='browser'))")
            assert page.evaluate('launched')==next(p['packageName'] for p in expected if p['id']=='browser')
            print('PASS', label, 'bundled APK integrity, queue waiting on Android, launch')
            page.close()
    chrome.close()
