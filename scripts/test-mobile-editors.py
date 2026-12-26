"""Run the UI extracted from each signed APK. Substitute only Android's file dialog."""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile
from urllib.parse import urlsplit

from docx import Document
from openpyxl import load_workbook
from pptx import Presentation
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv('LUMA_OUT_DIR',root/'builds/mobile-1.0.0'))
errors=[]

def editor(name):
    page=browser.new_page(viewport={'width':375,'height':760},is_mobile=True,has_touch=True)
    page.set_default_timeout(5000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda msg:print(msg.text[:170]) if msg.type=='error' else None)
    with ZipFile(out/('Luma'+name+'_Android.apk')) as apk:
        assets={p[7:]:apk.read(p) for p in apk.namelist() if p.startswith('assets/')}
    def route(r):
        path=urlsplit(r.request.url).path.strip('/') or 'index.html'
        if path not in assets:return r.abort()
        r.fulfill(body=assets[path],content_type={'js':'application/javascript','css':'text/css','html':'text/html'}[path.split('.')[-1]])
    page.route('https://editor.luma.invalid/**',route)
    page.goto('https://editor.luma.invalid/')
    page.evaluate("""()=>{
      const c=new MessageChannel()
      window.dispatchEvent(new MessageEvent('message',{data:'editor',ports:[c.port2]}))
      c.port1.onmessage=({data})=>{
        if(data==='awake'||data==='sleep')return
        if(data.startsWith('{')){window.bytes='';window.info=JSON.parse(data)}
        if(data.startsWith('data:'))window.bytes+=data.slice(5)
        if(data==='end'){window.result=info.name;c.port1.postMessage('saved')}
        else c.port1.postMessage('ready')
      }
    }""")
    page.locator('h1').wait_for()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    return page

def saved():
    for _ in range(220):
        if p.evaluate('!!window.result'):break
        p.wait_for_timeout(100)
    else:raise AssertionError(p.locator('body').inner_text()[-350:])
    name,data,expected=p.evaluate('()=>{const name=window.result;window.result=null;return [name,window.bytes,window.info.size]}')
    dest=tmp/name
    dest.write_bytes(base64.b64decode(data))
    assert dest.stat().st_size==expected
    return dest

def check():
    assert not errors,errors
    p.close()

def tap(id):
    p.locator('#'+id).click()

def choose(id,files):
    with p.expect_file_chooser() as picker:tap(id)
    picker.value.set_files(files)

with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    tmp=Path(temp)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--autoplay-policy=no-user-gesture-required'])
    p=editor('OfficeSuite')
    tap('new0')
    p.locator('textarea').fill('Привет & Luma\nДокумент')
    tap('bold')
    tap('export');tap('file')
    doc=saved()
    assert Document(doc).paragraphs[0].text=='Привет & Luma'
    tap('home');tap('p0')
    expect(p.locator('textarea')).to_have_value('Привет & Luma\nДокумент')
    tap('home');choose('open',doc)
    expect(p.locator('textarea')).to_have_value('Привет & Luma\nДокумент')
    tap('home');tap('new1')
    for key,v in [('A1','4'),('A2','7'),('A3','=SUM(A1:A2)')]:
        p.locator('#'+key).fill(v)
    tap('B1')
    expect(p.locator('#A3')).to_have_value('11')
    tap('export');tap('file')
    xls=saved()
    assert load_workbook(xls,data_only=True).active['A3'].value==11
    tap('home');choose('open',xls)
    expect(p.locator('#A3')).to_have_value('11')
    tap('home');tap('new2')
    p.locator('#caption').fill('Первый')
    tap('add')
    p.locator('#caption').fill('Второй')
    tap('export');tap('file')
    ppt=saved()
    assert len(Presentation(ppt).slides)==2
    tap('home');choose('open',ppt)
    tap('s1')
    expect(p.locator('#caption')).to_have_value('Второй')
    check()
    print('PASS DOCX, XLSX, PPTX export/import, formula and project persistence')
    p=editor('CodeStudio')
    tap('new0');tap('preview')
    expect(p.frame_locator('iframe').locator('h1')).to_have_text('Привет, Luma!')
    tap('return');tap('tab1');tap('export');tap('saveFile')
    assert 'background:' in saved().read_text()
    tap('export');tap('archive')
    with ZipFile(saved()) as z:
        assert set(z.namelist())=={'index.html','style.css','main.js'}
    tap('home')
    source=tmp/'demo.py';source.write_text('print(42)')
    choose('open',source)
    expect(p.locator('.cm-content')).to_contain_text('print(42)')
    check()
    print('PASS HTML preview, tabs, CSS export, Python import')
    p=editor('CutStudio')
    file=tmp/'fixture.webm'
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=440','-t','2','-c:v','libvpx','-c:a','libopus',file],check=True)
    choose('open',[file,file])
    expect(p.locator('#clip1')).to_be_visible()
    expect(p.locator('#begin')).to_be_enabled()
    p.locator('#begin').evaluate("e=>{e.value=0.65;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}")
    p.locator('#caption').fill('Luma Cut')
    tap('down')
    expect(p.locator('#export')).to_be_enabled()
    tap('export')
    video=saved()
    streams=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',video]))['streams']
    assert {s['codec_type'] for s in streams}=={'video','audio'}
    assert next(s['width'] for s in streams if s['codec_type']=='video')==1280
    tap('home');tap('p0')
    expect(p.locator('#clip1')).to_be_visible()
    check()
    print('PASS trim, two clips, caption, export with video and audio, reopen timeline')
    browser.close()
