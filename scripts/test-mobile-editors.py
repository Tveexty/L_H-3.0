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
out = Path(os.getenv('LUMA_OUT_DIR',root/'builds/mobile-1.3.0'))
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
      window.androidBridge=c.port1
      c.port1.onmessage=({data})=>{
        if(data==='awake'||data==='sleep')return
        if(data instanceof ArrayBuffer) {
          if(data.byteLength>262144)throw Error('Oversize transfer')
          const b=new Uint8Array(data)
          for(let i=0;i<b.length;i+=8192)window.raw+=String.fromCharCode(...b.subarray(i,i+8192))
        } else if(data.startsWith('{')){window.raw='';window.info=JSON.parse(data)}
        if(data==='end'){window.bytes=btoa(raw);window.result=info.name;c.port1.postMessage('saved:test')}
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
    dest=tmp/"saved"/name
    dest.parent.mkdir(exist_ok=True)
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
    frozen=xls.read_bytes()
    tap("home");choose("open",xls);tap("export");tap("file")
    assert saved().read_bytes()==frozen
    assert load_workbook(xls,data_only=True).active['A3'].value==11
    assert load_workbook(xls,data_only=True).worksheets[1]['D1'].value==41
    tap('home');choose('open',xls)
    expect(p.locator('#A3')).to_have_value('11')
    tap('sheet1')
    expect(p.locator("#D1")).to_have_value("41")
    tap("dataTools");tap("scaleRule")
    tap("address");p.locator("#goToCell").fill("XFD50000");tap("goNow")
    p.locator("#XFD50000").fill("=SUM(40,2)")
    tap("address")
    expect(p.locator("#XFD50000")).to_have_value("42")
    tap("dismiss")
    assert p.locator("tbody input").count()<1500
    tap("export");tap("file")
    large_book=saved()
    assert len(load_workbook(large_book).worksheets[1].conditional_formatting)==1
    with ZipFile(large_book) as x:
        assert b'XFD50000' in x.read('xl/worksheets/sheet2.xml')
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
    tap("export");tap("exportpdf")
    pdf=saved()
    assert pdf.read_bytes().count(b"/Type /Page\n")==2
    tap("home");choose("open",pdf)
    expect(p.locator(".pdfReader span")).to_have_text("1 / 2")
    tap("nextPage");expect(p.locator(".pdfReader span")).to_have_text("2 / 2")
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
    p=editor('CodeStudio')
    p.set_viewport_size({"width":1100,"height":790})
    project=tmp/'typescript.zip'
    with ZipFile(project,'w') as z:
        z.writestr('main.ts','const amount: number = "oops";\nconsole.log(amount)')
        z.writestr('binary.bin',bytes([0,1,2,3]))
    choose('open',project)
    tap("commands");p.locator("#query").fill("TS · Проблемы");p.locator(".matches button").first.click()
    expect(p.locator(".matches")).to_contain_text("not assignable",timeout=16000)
    tap("dismiss")
    tap('tab1');expect(p.locator('#source pre')).to_contain_text('00 01 02 03')
    tap('tab0');tap('preview')
    expect(p.locator("#logs")).to_contain_text("oops")
    tap("return");tap('git');tap('stageAll')
    expect(p.locator('#commit')).to_be_enabled()
    p.locator('#message').fill('Initial');p.locator('#authorName').fill('Tester');tap('commit')
    expect(p.locator('#modal')).to_contain_text("Initial")
    p.locator('#branch').fill('feature');tap('createBranch')
    expect(p.locator('#modal h3').first).to_contain_text('feature')
    tap('dismiss');tap("allSearch");p.locator("#query").fill("oops");p.locator("#replacement").fill("fixed")
    tap("substitute");tap("replaceYes")
    expect(p.locator("#source")).to_contain_text("fixed")
    tap('git');tap('diff0')
    expect(p.locator('#comparison')).to_contain_text('fixed')
    tap('dismiss');tap('git');tap('stageAll')
    expect(p.locator('#commit')).to_be_enabled()
    p.locator('#message').fill('Changed');tap('commit')
    expect(p.locator('#modal')).to_contain_text("Changed")
    tap('checkout1')
    expect(p.locator('#source')).to_contain_text("oops")
    check()
    print("PASS TypeScript diagnostics, binary preview, project replace, Git commit, diff, checkout")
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
    choose("addTrack",audio)
    expect(p.locator("#track0")).to_contain_text("track.wav")
    tap("links");tap("bind");pkg=saved()
    assert pkg.suffix==".lumacut" and pkg.read_bytes().startswith(b"LUMACUT1")
    tap("home");choose("open",pkg)
    expect(p.locator("#track0")).to_contain_text("track.wav")
    expect(p.locator("#begin")).to_be_enabled()
    p.evaluate("window.androidBridge.postMessage('renderer')")
    tap("export");p.select_option("#codec","mpeg4");tap("goMP4")
    for _ in range(300):
        if p.evaluate("window.info?.op==='render' && window.result?.endsWith('.mp4')"):break
        p.wait_for_timeout(100)
    else: raise AssertionError(p.locator("body").inner_text()[-300:])
    plan=json.loads(saved().read_bytes())
    assert plan['codec']=='mpeg4' and 'amix=inputs=3' in plan['graph'] and 'png' in plan['inputs']
    tap("dismiss")
    tap('home');choose('open',video)
    expect(p.locator('#begin')).to_be_enabled(timeout=10000)
    assert 2.9 < p.locator('video').evaluate('v=>v.duration') < 4
    check()
    print('PASS trim, two clips, caption, export with video and audio, reopen timeline')
    def pen(selector, dx=.6, dy=.3):
        area=p.locator(selector)
        area.scroll_into_view_if_needed()
        rect=area.bounding_box()
        assert rect['width']>20 and rect['height']>12,rect
        # Chromium synthesizes actual pointer events with varying stylus pressure.
        session=p.context.new_cdp_session(p)
        for i in range(11):
            session.send('Input.dispatchMouseEvent',dict(
                type='mousePressed' if i==0 else 'mouseReleased' if i==10 else 'mouseMoved',
                pointerType='pen',button='left',buttons=0 if i==10 else 1,
                x=rect['x']+rect['width']*(.2+dx*i/10),y=rect['y']+rect['height']*(.3+dy*i/10),
                force=(i+1)/12,clickCount=1))
        session.detach()

    def draw(button):
        tap(button)
        p.locator("#onlyPen").check()
        pen('#pad')
        expect(p.locator('#inkUndo')).to_be_enabled()
        tap('inkUndo');tap('inkRedo');tap('applyInk')

    def set_range(key, value):
        p.locator('#'+key).evaluate("""(el,val)=>{
            el.value=val; el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change"));
        }""",value)

    p=editor('OfficeSuite')
    tap('new0')
    p.locator('.paper').fill("Слово слово")
    tap('find');p.fill('#needle','слово');p.fill('#replacement','тест');tap('replaceAll')
    expect(p.locator('.paper')).to_have_text('тест тест')
    tap('pageSetup');p.fill('#headText','Luma');tap('pages');tap('applyPage')
    draw('sketch')
    expect(p.locator('.paper img')).to_be_visible()
    tap("export");tap("file")
    written=saved()
    word=Document(written)
    assert len(word.inline_shapes)==1
    assert word.sections[0].header.paragraphs[0].text=='Luma'
    tap('home');choose('open',written);tap('pageSetup')
    expect(p.locator('#headText')).to_have_value("Luma")
    expect(p.locator('#pages')).to_be_checked()
    tap('applyPage')
    tap('home');tap('new1')
    for k,v in [('A1','2'),('A2','3'),('B1','=A1*$A$1'),('C1','=MEDIAN(A1:A2)')]:
        p.fill('#'+k,v)
    tap("A3");expect(p.locator("#C1")).to_have_value("2.5")
    tap('range');pen('#B1',.3,1.25)
    expect(p.locator('#address')).to_have_text('B1:B2')
    tap('dataTools');tap('fillRange')
    expect(p.locator("#B2")).to_have_value("6")
    tap('B2');p.select_option('#numberFormat','10')
    tap('addSheet')
    p.fill('#A1',"=СУММ('Лист 1'!B1:B2)")
    tap('A2');expect(p.locator('#A1')).to_have_value('10')
    tap('sheet0')
    tap("dataTools");tap("summaryTable");tap("buildSummary")
    expect(p.locator("#B2")).to_have_value("6")
    tap("sheet0");tap('rename');p.fill('#sheetName','Зима');tap('apply')
    tap('sheet1');expect(p.locator('#A1')).to_have_value('10')
    tap('export');tap('file')
    book=saved()
    sheet=load_workbook(book).active
    assert load_workbook(book).worksheets[1]['A1'].value=="=SUM('Зима'!B1:B2)"
    tap('home');choose('open',book);tap('sheet1')
    expect(p.locator('#A1')).to_have_value('10')
    assert sheet['B2'].value=='=A2*$A$1' and sheet['B2'].number_format=='0.00%'
    tap('home');tap('new2')
    p.set_viewport_size(dict(width=1024,height=768))
    p.fill('#caption','Презентация')
    tap('shapes');p.fill('#shapeText','Группа');tap('place')
    before=p.locator('.slideObject').bounding_box()
    pen('.slideObject',.35,.3)
    assert p.locator('.slideObject').bounding_box()['x']>before['x']
    draw('sketch')
    tap('export');tap('file')
    deck=saved()
    assert len(Presentation(deck).slides[0].shapes)>=4
    tap('home');choose('open',deck)
    expect(p.locator('.slideObject')).to_have_text('Группа')
    expect(p.locator('.slideDrawing')).to_have_count(1)
    check()
    print('PASS stylus input, DOCX ink and header, relative fills, XLSX formats, PPTX layers')

    p=editor('CodeStudio')
    project=tmp/'project.zip'
    with ZipFile(project,'w') as z:
        z.writestr('main.py','from helper import twice\nprint(twice(int(input())))')
        z.writestr('helper.py','def twice(x):\n    return x * 2\n')
    choose('open',project)
    tap("codePen");pen(".cm-line:first-child",.38,0)
    expect(p.locator('#position')).to_contain_text('Выделено')
    tap("codePen")
    tap("commands");p.fill('#query','Ввод для');p.locator('.matches button').first.click()
    p.fill('#stdin','21');tap('setStdin');tap('preview')
    expect(p.locator('#logs')).to_contain_text("42",timeout=10000)
    tap('return');tap('preferences');set_range("font",19);tap("applySettings")
    expect(p.locator('.cm-scroller')).to_have_css('font-size','19px')
    p.locator(".cm-content").click();p.keyboard.press("Control+End")
    p.keyboard.type("\nimport math\nmath.sq")
    expect(p.locator('.cm-tooltip-autocomplete')).to_contain_text('sqrt')
    p.keyboard.press('Escape')
    tap("commands");p.fill('#query','Рукописная');p.locator('.matches button').first.click()
    pen('#pad');tap('applyInk')
    tap('home');tap('p0')
    expect(p.locator('.cm-scroller')).to_have_css('font-size','19px')
    check()
    print('PASS local MicroPython, input, imports, suggestions, notes and persistent settings')

    p=editor("CutStudio")
    choose('open',[file,file])
    expect(p.locator('#draw')).to_be_enabled()
    layer=tmp/'inset.webm'
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=red:size=160x90:duration=1',
                    '-f','lavfi','-i','color=blue:size=160x90:duration=1',
                    '-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-c:v','libvpx',layer],check=True)
    p.locator("#videoLayer").evaluate("e=>e.closest('details').open=true")
    choose('videoLayer',layer)
    expect(p.locator('#layerName')).to_have_text('inset.webm')
    draw("draw")
    expect(p.locator('#inkStart')).to_be_visible()
    tap('key')
    set_range("seek",1.1)
    p.wait_for_function('document.querySelector("video").currentTime>1')
    set_range('zoom',1.7)
    expect(p.locator('#keyframes button')).to_have_count(2)
    tap('newTitle');p.fill('#titleText','Второй слой');tap('applyTitle')
    expect(p.locator('#layers')).to_contain_text('Второй слой')
    tap('clip1')
    expect(p.locator('#draw')).to_be_enabled()
    p.locator("#transition").evaluate("e=>e.parentNode.open=true")
    p.select_option('#transition','wipe')
    expect(p.locator('#draw')).to_be_enabled()
    p.select_option('#fps','24')
    tap('home');tap('p0')
    expect(p.locator('#keyframes button')).to_have_count(2)
    expect(p.locator('#layers')).to_contain_text('Второй слой')
    tap('export')
    result=saved()
    streams=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',result]))['streams']
    assert {s['codec_type'] for s in streams}=={'video','audio'}
    # Sample the second layer in the saved movie, before and after its colour change.
    for at,channel in [('0.45',0),('1.55',2)]:
        pixel = subprocess.check_output(['ffmpeg','-loglevel','error','-i',result,'-ss',at,
            '-vf','crop=40:40:1050:90,scale=1:1','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'])
        assert len(pixel)==3 and pixel[channel]>200 and sum(pixel)-pixel[channel]<75, (at,list(pixel))
    check()
    print("PASS Cut ink, titles, motion, video overlay, transitions, export and persistence")
    browser.close()
