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
out = Path(os.getenv('LUMA_OUT_DIR',root/'builds/mobile-1.1.0'))
errors=[]

def editor(name):
    page=browser.new_page(viewport={'width':375,'height':760},is_mobile=True,has_touch=True)
    page.set_default_timeout(12000)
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
    p.locator(".paper").click();p.keyboard.type("Привет & Luma");p.keyboard.press("Enter");p.keyboard.type("Документ")
    p.keyboard.press("Shift+Home")
    tap("bold")
    expect(p.locator(".paper strong")).to_have_text("Документ")
    p.keyboard.press('Control+End')
    p.keyboard.press('Enter')
    choose('photo',root/'browser/ui/glacier-sm.jpg')
    expect(p.locator('.paper img')).to_be_visible()
    tap('export');tap('file')
    doc=saved()
    assert Document(doc).paragraphs[0].text=='Привет & Luma'
    assert Document(doc).paragraphs[1].runs[0].bold
    tap('home');tap('p0')
    expect(p.locator(".paper")).to_contain_text("Документ")
    tap('home');choose('open',doc)
    expect(p.locator(".paper")).to_contain_text("Документ")
    expect(p.locator('.paper img')).to_be_visible()
    expect(p.locator(".paper strong")).to_have_text("Документ")
    tap('home');tap('new1')
    for key,v in [('A1','4'),('A2','7'),('A3','=SUM(A1:A2)')]:
        p.locator('#'+key).fill(v)
    tap('B1')
    expect(p.locator('#A3')).to_have_value('11')
    tap("addSheet")
    for key,v in [("A1","4"),("B1","7"),("C1","=A1*B1+2"),("D1","=СУММ(A1:C1)"),("E1","=E1+1")]:
        p.locator("#"+key).fill(v)
    tap("A2")
    expect(p.locator("#D1")).to_have_value("41")
    expect(p.locator("#E1")).to_have_value("#ЦИКЛ")
    tap("shade")
    tap('export');tap('file')
    xls=saved()
    assert load_workbook(xls,data_only=True).active['A3'].value==11
    assert load_workbook(xls,data_only=True).worksheets[1]['D1'].value==41
    tap('home');choose('open',xls)
    expect(p.locator('#A3')).to_have_value('11')
    tap('sheet1')
    expect(p.locator("#D1")).to_have_value("41")
    tap('home');tap('new2')
    p.locator('#caption').fill('Первый')
    tap('add')
    p.locator('#caption').fill('Второй')
    p.locator('#notes').fill('Подсказка')
    choose('attach',root/'browser/ui/glacier-sm.jpg')
    expect(p.locator('.slide img')).to_be_visible()
    tap('duplicate')
    tap('undo')
    p.set_viewport_size({'width':1024,'height':768})
    expect(p.locator('.thumbs')).to_be_visible()
    tap('export');tap('file')
    ppt=saved()
    assert len(Presentation(ppt).slides)==2
    tap('home');choose('open',ppt)
    tap('s1')
    expect(p.locator('#caption')).to_have_value('Второй')
    expect(p.locator('.slide img')).to_be_visible()
    expect(p.locator('#notes')).to_have_value('Подсказка')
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
    p.set_viewport_size({'width':1100,'height':800})
    project=tmp/'web.zip'
    with ZipFile(project,'w') as z:
        z.writestr('index.html','<h1>Sample</h1><script src="src/a.js"></script>')
        z.writestr('src/a.js','console.log("LumaTest")')
    choose('open',project)
    expect(p.locator('#explorer')).to_be_visible()
    tap('allSearch');p.locator('#query').fill('LumaTest')
    p.locator('.matches button').first.click()
    expect(p.locator('#tab1')).to_have_class("active")
    p.keyboard.press('End');p.keyboard.type(';')
    tap('tab0');tap('tab1');tap('undo')
    expect(p.locator('.cm-content')).to_have_text('console.log("LumaTest")')
    tap('preview')
    expect(p.locator('#logs')).to_contain_text('LumaTest')
    expect(p.locator('.cm-content')).to_be_visible()
    tap('return');tap('home')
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
    for width,height in [(320,640),(390,840),(800,1100),(1100,800),(390,840)]:
        p.set_viewport_size(dict(width=width,height=height))
        assert p.evaluate('Array.from(document.querySelectorAll(".player,.tracks,#controls,.cut")).every(e=>e.scrollWidth<=e.clientWidth+1)'),width
    p.locator('#begin').evaluate("e=>{e.value=0.65;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}")
    p.locator('#caption').fill('Luma Cut')
    tap('down')
    expect(p.locator('#export')).to_be_enabled()
    tap('export')
    video=saved()
    streams=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',video]))['streams']
    assert {s['codec_type'] for s in streams}=={'video','audio'}
    assert next(s['width'] for s in streams if s['codec_type']=='video')==1280
    p.set_viewport_size({"width":1100,"height":780})
    tap("copy");expect(p.locator("#clip2")).to_be_visible()
    tap("undo");expect(p.locator("#clip2")).to_have_count(0)
    p.select_option("#speed","2")
    p.select_option("#quality","1080")
    p.select_option("#ratio","9:16")
    p.select_option("#filter","mono")
    expect(p.locator("canvas")).to_have_attribute("width","1080")
    audio=tmp/"track.wav"
    subprocess.run(["ffmpeg","-loglevel","error","-f","lavfi","-i","sine=frequency=880","-t","5",audio],check=True)
    choose("sound",audio)
    expect(p.locator(".music")).to_contain_text("track.wav")
    tap("export")
    portrait=saved()
    streams=json.loads(subprocess.check_output(["ffprobe","-loglevel","error","-show_streams","-of","json",portrait]))["streams"]
    assert next((s["width"],s["height"]) for s in streams if s["codec_type"]=="video")== (1080,1920)
    import array
    raw=subprocess.check_output(["ffmpeg","-loglevel","error","-i",portrait,"-ar","8000","-ac","1","-f","f32le","-"])
    samples=array.array("f",raw)
    import math
    def tone(hz):
        return abs(sum(x*complex(math.cos(i*hz*math.pi/4000),math.sin(i*hz*math.pi/4000)) for i,x in enumerate(samples[:4000])))
    assert tone(880)>max(tone(700)*3,1)
    tap('home');tap('p0')
    expect(p.locator(".music")).to_contain_text("track.wav")
    expect(p.locator('#clip1')).to_be_visible()
    check()
    print('PASS trim, two clips, caption, export with video and audio, reopen timeline')
    browser.close()
