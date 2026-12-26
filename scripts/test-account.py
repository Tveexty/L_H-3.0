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
    phone.click('[data-cmd="authTab:register"]')
    phone.fill('#email','person@example.org')
    phone.fill('#password','Sample-Password-Testing')
    phone.click('[data-cmd=register]')
    phone.wait_for_selector('#pin')
    phone.fill('#pin',smtp.call_args.args[1])
    phone.fill('#name','Name')
    phone.click('[data-cmd=verify]')
    phone.wait_for_selector('#approval')
    tv=browser('tv')
    tv.on('dialog',lambda d:d.accept())
    tv.click('[data-cmd=pair]')
    code=tv.locator('#pair .pairCodeBig').inner_text()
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
    # Check real account isolation and shared state across two storage partitions.
    phone.evaluate("""async () => {
        await api('profile',{name:'Photo', avatar_image:'data:image/png;base64,iVBORw0KGgo='});
        await action('cloud');
    }""")
    tv.evaluate("refreshProfilePhoto()")
    expect(tv.locator('nav img.navAvatar')).to_have_count(1)
    phone.fill('#cloudName','Обмен')
    phone.click('[data-cmd="cloud:mkdir"]')
    phone.wait_for_selector('[data-cmd="cloud:upload"]')
    content = b'abc'*90000
    phone.locator('#cloudFiles').set_input_files(dict(name='notes.txt',mimeType='text/plain',buffer=content))
    expect(phone.locator('.cloudFile')).to_contain_text('notes.txt')
    tv.evaluate("action('cloud')")
    expect(tv.locator('.cloudFile')).to_contain_text('notes.txt')
    tv.click('[data-cmd^="cloud:pin/"]')
    tv.wait_for_selector('[data-cmd^="cloud:unpin/"]')
    assert tv.evaluate("""async () => {
        const f=Object.values(pinsForTest())[0];
        function pinsForTest(){ return JSON.parse(local.getItem(server()+'/'+me.id+'/pinned')); }
        return (await LumaCloud.storage('get',server()+'/'+me.id+'/'+f.id)).size;
    }""")==len(content)
    tv.click('[data-cmd="cloud:follow"]')
    expect(tv.locator('[data-cmd="cloud:follow"]')).to_contain_text('Отключить')
    phone.locator('#cloudFiles').set_input_files(dict(name='more.txt',mimeType='text/plain',buffer=b'more'))
    expect(phone.locator('.cloudFile')).to_have_count(2)
    tv.evaluate('LumaCloud.synchronize()')
    assert tv.evaluate("Object.keys(JSON.parse(local.getItem(server()+'/'+me.id+'/pinned'))).length")==2
    phone.locator('.cloudFile').filter(has_text='notes.txt').locator('[data-cmd^="cloud:links/"]').click()
    phone.click('[data-cmd$="/900"]')
    link=urlsplit(phone.locator('#shareLink').input_value()).path
    assert server.get(link).data==content
    phone.evaluate("""async () => {
        await action('account');
        host.tabs=[{url:'https://example.org/',title:'Sample',group:'Мой проект'}];
        host.history=[{url:'https://example.org/',title:'Sample',time:Date.now()}];
        host.article={title:'Reader',text:'Offline copy <script>'};
        await action('browseSync:sync');
        await action('browseSync:save');
        await action('browseSync:read/0');
    }""")
    expect(phone.locator('#reader')).to_contain_text('Offline copy <script>')
    tv.evaluate("""async () => {
        await action('account');
        await action('browseSync:sessions');
    }""")
    expect(tv.locator('#sessions')).to_contain_text('Мой проект')
    tv.click('[data-cmd^="browseSync:resume/"]')
    assert tv.evaluate('received.restoreTabs[0].url')=='https://example.org/'
    tv.evaluate("action('browseSync:sync')")
    assert tv.evaluate('received.history[0].title')=='Sample'
    assert phone.evaluate("""async () => {
        const piece=new Uint8Array(65536), tail=new Uint8Array([1,2,3]);
        const h=await LumaCloud.digest(piece);
        const p={platform:'windows',id:'demo',size:65539,blocks:[h,await LumaCloud.digest(tail)]};
        await LumaCloud.storage('put','pkg/windows/demo',{data:piece,blocks:[h]});
        const previous=window.fetch;
        const calls=[];
        try {
            window.fetch=async (_,opt)=>{calls.push(opt.headers.Range);return new Response(tail,{status:206})};
            const result=await deltaResponse({p,count:0,controller:new AbortController()});
            return [calls, (await result.arrayBuffer()).byteLength];
        } finally {window.fetch=previous;}
    }""")==[['bytes=65536-65538'],65539]
    print('PASS photo refresh, multipart files, offline copy, link, reading, tab groups, history, delta update')
    # Synthetic compatibility fixture for the native AES-GCM envelope.
    import base64,hashlib,json
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    phrase='тестовая фраза для проверки'
    salt,iv=os.urandom(16),os.urandom(12)
    key=hashlib.pbkdf2_hmac('sha256',phrase.encode(),salt,600000,dklen=32)
    plain=json.dumps([{'username':'sample','name':'Demo','password':'synthetic-value'}]).encode()
    wrapped=AESGCM(key).encrypt(iv,plain,None)
    envelope={k:base64.b64encode(v).decode() for k,v in dict(salt=salt,iv=iv,cipher=wrapped).items()}
    envelope['v']=1
    phone.evaluate("v=>api('sync',{kind:'vault',value:v,base:''})",envelope)
    tv.fill('#vaultPhrase',phrase)
    tv.click('[data-cmd="browseSync:unlock"]')
    expect(tv.locator('#vaultPanel')).to_contain_text('sample')
    expect(tv.locator('#vaultPanel')).not_to_contain_text('synthetic-value')
    tv.click('[data-cmd="browseSync:reveal/0"]')
    expect(tv.locator('#vaultPanel')).to_contain_text('synthetic-value')
    tv.click('[data-cmd="browseSync:lock"]')
    expect(tv.locator('#vaultPanel')).to_be_empty()
    print('PASS vault authentication, hidden by default, reveal and lock')
    # Run the integrated Store behind a same-origin test adapter to Flask.
    token=phone.evaluate('local.token')
    desktop_layout={'shortcuts':[{'id':'custom'},{'id':'mirror','winDesktopPath':'x'}],'widgets':[]}
    layouts=[]
    def desktop_route(r):
        u=urlsplit(r.request.url)
        if u.hostname!='desk.luma.invalid':return r.abort()
        if u.path=='/':
            return r.fulfill(content_type='text/html',body='<iframe src="/luma-store/#cloud"></iframe>')
        if u.path.startswith('/luma-store/'):
            f=Path('products/web')/(u.path[len('/luma-store/'):] or 'index.html')
            if f.is_file(): return r.fulfill(path=f)
            return r.abort()
        if u.path=='/api/kernel/luma-id/session':
            return r.fulfill(json={'signedIn':True,'server':'https://account.luma-os.download'})
        if u.path=='/api/kernel/luma-id/api':
            data=r.request.post_data_json
            reply=server.post('/v1/'+data['op'],json=data['payload'],headers={'Authorization':'Bearer '+token})
            return r.fulfill(json=reply.json,status=reply.status_code)
        if u.path=='/api/kernel/state':
            layouts.append(r.request.post_data_json['patch']['desktop_layout'])
            return r.fulfill(json={'ok':True})
        return r.fulfill(json={})
    def desktop():
        page=b.new_page()
        page.set_default_timeout(7000)
        page.route('**/*',desktop_route)
        page.on('dialog',lambda d:d.accept())
        page.goto('https://desk.luma.invalid/')
        f=page.frame_locator('iframe')
        f.locator('[data-cmd="cloud:backup"]').wait_for()
        return page,f
    computer,pc=desktop()
    computer.evaluate("""layout=>{
      localStorage.setItem('luma_desktop_permanent_v1',JSON.stringify(layout));
      localStorage.setItem('luma_text_size_20','15');
      localStorage.setItem('irrelevant_secret','local');
    }""",desktop_layout)
    pc.locator('[data-cmd="cloud:autoDesktop"]').click()
    expect(pc.locator('[data-cmd="cloud:autoDesktop"]')).to_contain_text('Выключить')
    computer.evaluate("localStorage.setItem('luma_text_size_20','16')")
    await_sync="""async()=>{await LumaCloud.command('backup');return (await api('sync',{kind:'desktop'})).value.values}"""
    values=computer.frames[1].evaluate(await_sync)
    assert values.keys()=={'luma_desktop_permanent_v1','luma_text_size_20'}
    other,pc2=desktop()
    pc2.locator('[data-cmd="cloud:recover"]').click()
    other.wait_for_function("localStorage.getItem('luma_text_size_20')==='16'")
    expect(pc2.locator('[data-cmd="cloud:backup"]')).to_be_visible()
    assert layouts and layouts[-1]['shortcuts']==[{'id':'custom'}]
    other.evaluate("localStorage.setItem('luma_text_size_20','17')")
    other.frames[1].evaluate(await_sync)
    computer.frames[1].evaluate("LumaCloud.background()")
    expect(pc.locator('#desktopStatus')).to_contain_text('другом ПК')
    print('PASS restoration on clean desktop, local-only key exclusion, conflict on second computer')
    b.close()
    print('PASS Client to Flask: registration, pairing QR, approve and share')
