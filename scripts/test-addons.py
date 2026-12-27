"""Exercise the bundled shell and a real Go package store with a disposable profile."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlsplit
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
apps = json.loads((root/'products/addons.json').read_text())


bundle = os.getenv('LUMA_DESKTOP_BUNDLE')
remote = os.getenv('LUMA_DESKTOP_DOWNLOAD')

def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


@contextmanager
def kernel(folder):
    if bundle:
        (folder/'Apps').symlink_to(Path(bundle).resolve()/'Apps',target_is_directory=True)
    binary = folder/'desktop'
    subprocess.run(['go','build','-buildvcs=false','-o',binary,'.'],check=True,cwd=root)
    endpoint = port()
    base = f'http://127.0.0.1:{endpoint}'
    env = dict(os.environ, HOME=str(folder), XDG_CACHE_HOME=str(folder), XDG_CONFIG_HOME=str(folder), APPDATA=str(folder))
    proc = subprocess.Popen([binary,'-headless','-port',str(endpoint),'-rpc-port',str(port())],
                            cwd=folder,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(120):
            if proc.poll() is not None:
                raise RuntimeError('The test kernel exited')
            try:
                with urlopen(base+'/api/kernel/store/apps',timeout=1) as response:
                    assert json.load(response)['installed']=={}
                break
            except OSError:
                time.sleep(.1)
        else:
            raise TimeoutError('Luma kernel startup')
        yield base
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def route(r):
    url=urlsplit(r.request.url)
    if bundle and url.hostname!='127.0.0.1':return r.abort()
    if not remote and not bundle and url.path.endswith('/desktop.json'):
        return r.fulfill(status=404,body='')  # Legacy feed compatibility
    if url.hostname=='127.0.0.1':
        return r.continue_()
    if url.hostname=='raw.githubusercontent.com' and ('/release/2.2/' in url.path or '/main/' in url.path):
        file=(root/url.path.replace('/main/', '/release/2.2/').split('/release/2.2/',1)[1]).resolve()
        if file.is_relative_to(root) and file.is_file():
            return r.fulfill(body=file.read_bytes(),headers={'Access-Control-Allow-Origin':'*'})
    r.abort()


with tempfile.TemporaryDirectory() as temp, kernel(Path(temp)) as base, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport={'width':1440,'height':900})
    page.set_default_timeout(15000)
    page.route('**/*',route)
    errors=[]
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.on('console',lambda e:errors.append(e.text) if '[LumaWindowErrorBoundary]' in e.text else None)
    page.on('dialog',lambda d:d.accept())
    api = base+'/api/kernel/store/'
    product = page.frame_locator('iframe[title="Luma Store"]')

    def show_office():
        page.goto(base+'/',wait_until='domcontentloaded')
        page.locator('[data-luma-taskbar]').wait_for()
        page.evaluate("""window.dispatchEvent(new CustomEvent('luma-open-window-with-file',
                       {detail:{windowId:'office'}}))""")
        expect(product.locator('h1')).to_have_text('Luma Office Suite')

    if remote:
        show_office()
        assert not page.request.get(api+'apps').json()['portable']
        product.get_by_role('button',name='Установить',exact=True).click()
        expect(product.get_by_role('button',name='Открыть',exact=True)).to_be_visible(timeout=25000)
        for app in apps:
            if remote == "editors" and app["id"] not in ("office_suite","cut_studio","code_studio"):continue
            name=app['id']
            if name!='office_suite':
                product.locator('body').evaluate("""async (_,id)=>{
                  const index=packages.findIndex(p=>p.id===id && p.platform==='windows' && p.standalone)
                  if(index<0)throw Error(id)
                  await storeAction('install',String(index))
                }""",name)
                for _ in range(160):
                    if name in page.request.get(api+'apps').json()['programs']:break
                    page.wait_for_timeout(200)
            exe=Path(temp)/'Luma/Programs'/name/app['exe']
            expected=root/'builds/desktop'/app['desktopVersion']/app['exe']
            assert exe.exists() and exe.read_bytes()==expected.read_bytes(),(name,product.locator('body').inner_text()[-250:])
            print('PASS store download',app['exe'])
        assert not errors,errors
        browser.close()
        raise SystemExit(0)
    if bundle:
        folder=Path(temp)/'Luma'
        office=folder/'Programs/office_suite/LumaOffice.exe'
        marker=folder/'Profiles/office_suite/document'
        marker.parent.mkdir(parents=True,exist_ok=True)
        marker.write_text('draft')
        show_office()
        product.get_by_role('button',name='Установить',exact=True).click()
        expect(product.get_by_role('button',name='Открыть',exact=True)).to_be_visible(timeout=14000)
        assert office.read_bytes()==(Path(bundle)/'Apps/LumaOffice.exe').read_bytes()
        office.write_bytes(b'MZ damaged')
        assert not page.request.post(api+'launch?id=office_suite').ok
        show_office()
        product.get_by_role('button',name='Восстановить').click()
        expect(product.get_by_role('button',name='Открыть',exact=True)).to_be_visible(timeout=14000)
        product.get_by_role('button',name='Удалить',exact=True).click()
        expect(product.get_by_role('button',name='Установить',exact=True)).to_be_visible()
        assert marker.read_text()=='draft' and not office.exists()
        product.locator('[data-cmd="library"]').click()
        product.locator('[data-cmd="batch:restore"]').click()
        expect(product.locator('.listing').filter(has_text='Luma Office Suite').get_by_role('button',name='Открыть',exact=True)).to_be_visible()
        assert office.is_file()
        for app in apps:
            result=page.request.post(api+'install-local?id='+app['id'])
            assert result.ok,(app['id'],result.text())
        state=page.request.get(api+'apps').json()
        assert set(state['programs'])=={a['id'] for a in apps}
        assert state['installed']=={a['id']:a['desktopVersion'] for a in apps}
        assert not errors,errors
        print('PASS offline Windows Store installation, tamper detection, repair, profile retention, library restore and all EXEs')
        browser.close()
        raise SystemExit(0)

    show_office()
    product.get_by_role('button',name='Установить',exact=True).click()
    product.get_by_role('button',name='Открыть',exact=True).click()
    expect(page.get_by_text('Luma Word').first).to_be_visible()
    installed = Path(temp)/'LumaOS/packages/office_suite.luma'
    assert installed.is_file()
    installed.write_bytes(b'damaged')
    show_office()
    product.get_by_role('button',name='Восстановить').click()
    product.get_by_role('button',name='Удалить',exact=True).click()
    expect(product.get_by_role('button',name='Установить',exact=True)).to_be_visible()
    assert not installed.exists()
    product.locator('[data-cmd="library"]').click()
    product.locator('[data-cmd="batch:restore"]').click()
    office = product.locator('.listing').filter(has_text='Luma Office Suite')
    expect(office.get_by_role('button',name='Открыть',exact=True)).to_be_visible()
    assert installed.is_file()
    print('PASS Office redirect, installation, launch, repair, uninstall and library restore')

    with page.expect_response(lambda r:'/api/kernel/external-open/events' in r.url and r.ok):
        page.goto(base+'/',wait_until='domcontentloaded')
    page.locator('[data-luma-taskbar]').wait_for()
    for app in apps:
        name=app['id']
        data=(root/'builds/2.2.2/apps'/f"{name}-{app['version']}.luma").read_bytes()
        result=page.request.post(api+'install?id='+name,data=data)
        assert result.ok, (name,result.status,result.text())
        with page.expect_response(lambda r:r.url.startswith(api+'module/'+name+'?') and r.status==200):
            result=page.request.post(api+'launch?id='+name)
            assert result.ok, (name,result.status,result.text())
        page.wait_for_timeout(300)
        assert not errors, (name, errors)
    assert len(page.request.get(api+'apps').json()['installed'])==len(apps)
    print('PASS desktop launch through the kernel event stream for',len(apps),'packages')
    browser.close()
