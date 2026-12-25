"""Exercise browser-account pairing over intercepted HTTPS with a local Flask test client."""
import os, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
from unittest.mock import patch
import shutil,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "services/account"))
import app

with tempfile.TemporaryDirectory() as d, patch.object(app,'mail') as smtp, sync_playwright() as pl:
    app.app.config.update(TESTING=True,DATABASE=d+'/db.sqlite')
    os.environ['LUMA_ORIGIN']='https://account.luma-os.download'
    server=app.app.test_client()
    def route(r):
        u=urlsplit(r.request.url)
        if u.hostname=='client.luma.invalid':
            p=Path('products/web')/(u.path.strip('/') or 'index.html')
            if p.is_file():return r.fulfill(path=p)
        if u.hostname=='account.luma-os.download':
            res=server.open(u.path,method=r.request.method,headers=r.request.headers,data=r.request.post_data)
            return r.fulfill(body=res.data,status=res.status_code,headers=dict(res.headers))
        return r.abort()
    b=pl.chromium.launch(executable_path=shutil.which('chromium'))
    def browser(p):
        page=b.new_page()
        page.set_default_timeout(5000)
        page.route('**/*',route)
        page.goto('https://client.luma.invalid/')
        page.evaluate('p=>window.boot({kind:"browser",platform:p,url:"https://example.org/",bookmarks:[]})',p)
        expect(page.locator('#origin')).to_have_value('https://account.luma-os.download')
        return page
    phone=browser('android')
    phone.fill('#email','person@example.org')
    phone.fill('#password','Sample-Password-Testing')
    phone.click('[data-cmd=register]')
    phone.wait_for_selector('#pin')
    phone.fill('#pin',smtp.call_args.args[1])
    phone.fill('#name','Name')
    phone.click('[data-cmd=verify]')
    phone.wait_for_selector('#approval')
    tv=browser('tv')
    tv.click('[data-cmd=pair]')
    code=tv.locator('#pair h1').inner_text()
    assert tv.locator('#pair img').get_attribute('src').startswith('data:image/png')
    phone.fill('#approval',code)
    phone.click('[data-cmd=approve]')
    tv.wait_for_selector('#approval')
    phone.click('[data-cmd=share]')
    phone.locator('[data-cmd^="send:"]').click()
    expect(phone.locator('output')).to_contain_text('передана')
    tv.click('[data-cmd=share]')
    tv.evaluate('window.Luma = {post: data => window.received = JSON.parse(data)}')
    tv.get_by_role('button', name='Открыть', exact=True).click()
    assert tv.evaluate('window.received.open') == 'https://example.org/'
    b.close()
    print('PASS Client to Flask: registration, pairing QR, approve and share')
