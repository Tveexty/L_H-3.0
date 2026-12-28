"""Run the UI extracted from each signed APK. Simulate the Android bridge and run the exported plan with host FFmpeg."""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from xml.etree import ElementTree
from zipfile import ZipFile
from urllib.parse import urlsplit

from docx import Document
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv('LUMA_OUT_DIR',root/'build/mobile-1.5.0-test'))
errors=[]

def editor(name):
    page=browser.new_page(viewport={'width':375,'height':760},is_mobile=True,has_touch=True)
    page.set_default_timeout(12000)
    page.on('pageerror',lambda e:(errors.append(str(e)), print('UI error',str(e)[:160])))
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
        if(data==='end'){window.bytes=btoa(raw);if(info.op==='asset')(window.renderFiles??={})[info.name]=window.bytes;window.result=info.name;c.port1.postMessage('saved:test')}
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
    def tab(name):p.get_by_role('tab',name=name,exact=True).click()
    assert p.get_by_role('tab').count()==10,errors
    p.keyboard.press("Shift+Home")
    tap("bold")
    expect(p.locator(".paper strong")).to_have_text("Документ")
    p.locator('#size').fill('13,5');p.locator('#size').press('Enter')
    tap('marks')
    assert p.locator('.paper .whitespace').count()>0
    tap('marks')
    tap("collapse")
    expect(p.locator(".groupStrip")).to_be_hidden()
    tap("collapse")
    expect(p.locator(".groupStrip")).to_be_visible()
    tap("commands14")
    p.fill("#commandSearch", "непечатаемые")
    expect(p.locator("dialog .matches button")).to_have_count(1)
    tap("dismiss")
    tap('export');tap('file')
    doc=saved()
    assert Document(doc).paragraphs[0].text=='Привет & Luma'
    assert Document(doc).paragraphs[1].runs[0].bold
    assert Document(doc).paragraphs[1].runs[0].font.size.pt==13.5
    p.set_viewport_size({"width":1440,"height":850})
    p.screenshot(path=str(out/'Word.png'))
    p.locator('.paper').click()
    p.keyboard.press('Control+End')
    p.keyboard.press('Enter')
    p.keyboard.insert_text(" ".join("Линия%03d"%i for i in range(900)))
    tap("pdf")
    pdf=saved()
    txt=subprocess.check_output(['pdftotext',str(pdf),'-']).decode()
    assert txt.count(chr(12))>1 and all(txt.count("Линия%03d"%i)==1 for i in range(900)),txt[-180:]
    pages=ElementTree.fromstring(subprocess.check_output(["pdftotext","-bbox",str(pdf),"-"]))
    for page in pages.findall(".//{*}page"):
        for word in page.findall(".//{*}word"):
            if (word.text or "").startswith("Линия"):
                assert float(word.get("yMin"))>0
                assert float(word.get("yMax"))<float(page.get("height"))
    tab("Вид");tap("read14");expect(p.locator("#nextPage")).to_be_enabled()
    tap("nextPage");expect(p.locator("#priorPage")).to_be_enabled();tap("dismiss")
    tap('home');tap('keepDraft');choose('open',doc)
    tap('export');tap('file')
    original=doc.read_bytes()
    assert saved().read_bytes()==original
    p.locator('.paper').click();p.keyboard.press('Control+End')
    tab("Ссылки");tap("note");p.fill("#fieldtext","Сноска 1");p.locator('#options14 button').click()
    tab("Рецензирование");tap("comment");p.fill("#fieldtext","Комментарий 1");p.locator('#options14 button').click()
    tap('export');tap('file')
    with ZipFile(saved()) as package:
        assert 'Сноска 1' in package.read('word/footnotes.xml').decode()
        assert 'Комментарий 1' in package.read('word/comments.xml').decode()
    tap('track')
    p.locator('.paper p').first.click()
    p.locator('.paper p').first.evaluate("node=>getSelection().selectAllChildren(node)")
    assert p.evaluate("getSelection().toString()")=="Привет & Luma"
    p.keyboard.insert_text("Замена")
    expect(p.locator('.paper p').first).to_have_text("Замена")
    tap("export");tap("file")
    changed=saved()
    with ZipFile(changed) as package:
        xml=package.read("word/document.xml").decode()
        assert "<w:ins " in xml and "<w:del " in xml and "Замена" in xml,xml[-1800:]
    tap("home");choose("open",changed)
    expect(p.locator(".paper")).to_contain_text("Замена")
    tab("Рецензирование");tap("track");p.get_by_text("Отклонить все",exact=True).click()
    expect(p.locator(".paper")).to_contain_text("Привет & Luma")
    expect(p.locator(".paper")).not_to_contain_text("Замена")
    print('Word OK')
    check()
    p=editor("OfficeSuite")
    tap("new1")
    def jump(addr):
        tap('address');p.fill('#goToCell',addr);tap('goNow')
    def apply(): p.locator('#options14 button').click()
    def export():
        tap('export');tap('file');return saved()
    assert p.get_by_role("tab").count()==9, errors
    p.screenshot(path=str(out/"Excel-phone.png"))
    p.fill("#A1","17"); p.fill("#A2","25");p.fill("#B1","=SUM(A1:A2)")
    jump("A1:A2")
    expect(p.locator('#sheetStatus')).to_contain_text("Сумма 42")
    tap('bold')
    p.select_option('#numberFormat','10')
    p.set_viewport_size({'width':1480,'height':780})
    p.screenshot(path=str(out/'Excel.png'))
    tap('conditional');p.select_option('#fieldop','bars');apply()
    tab('Данные');jump("C1");tap("validate");apply()
    p.fill('#C1','Нет');p.locator('#C1').press("Enter")
    p.fill('#C1','Случайно');p.locator('#C1').press("Enter")
    expect(p.locator('#C1')).to_have_value("Нет")
    jump('A1');tab('Вставка');tap("chart");tap("saveChart")
    tab("Рецензирование");tap("comment");p.fill("#fieldnote","Доход");apply()
    jump("A1:C4");tab("Разметка страницы");tap("area")
    book=export()
    ws=load_workbook(book).active
    assert ws['A1'].comment.text=="Доход"
    assert "$A$1:$C$4" in str(ws.print_area)
    assert len(ws._charts)==1 and ws['A1'].font.bold and ws['A1'].number_format=='0.00%'
    assert len(ws.data_validations.dataValidation)==1 and len(ws.conditional_formatting)==1
    assert load_workbook(book,data_only=True).active["B1"].value==42
    tap('home');choose('open',book)
    original=book.read_bytes()
    assert export().read_bytes()==original
    p.fill('#B3','8');jump("A1")
    edited=load_workbook(export()).active
    assert len(edited._charts)==1 and edited['A1'].comment.text=="Доход"
    assert "$A$1:$C$4" in str(edited.print_area)
    jump("XFD1048576");p.fill('#XFD1048576','55')
    jump("A1");tap('addSheet');tap('sheet0')
    expect(p.locator('#B1')).to_have_value('42')
    jump("A1:C4");tab("Разметка страницы");tap("area");tab("Главная");tap("pdf");p.locator("dialog .matches button").first.click();assert saved().read_bytes().startswith(b"%PDF")
    print('Excel OK')
    tap("home");tap("keepDraft");tap("new2")
    p.fill("#caption","Проверка 1.3")
    tap("export");tap("file")
    deck=saved()
    original=deck.read_bytes()
    tap("home");choose("open",deck)
    expect(p.locator("#caption")).to_have_value("Проверка 1.3")
    tap("export");tap("file")
    assert saved().read_bytes()==original
    print("PPTX unedited bytes OK")
    check()
    p=editor("CutStudio")
    file=tmp/'fixture.webm'
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=440','-t','1','-c:v','libvpx','-c:a','libopus',file],check=True)
    choose('open',[file])
    expect(p.locator('#begin')).to_be_enabled()
    p.select_option('#quality','480')
    p.select_option('#fps','24')
    p.locator('#grading summary').first.click()
    p.locator('#grade-contrast').evaluate("e=>{e.value=35;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}")
    for width,height in [(360,780),(1200,800)]:
        p.set_viewport_size(dict(width=width,height=height))
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.locator("#grade-highlights").scroll_into_view_if_needed();p.screenshot(path=str(out/"Cut.png"))
    tap('newTitle')
    p.fill("#titleText","Luma Cut")
    p.fill("#titleFrom","0")
    p.fill("#titleTo","0.25")
    p.select_option("#motionFx","markup")
    tap("applyTitle")
    expect(p.locator('#layers button')).to_have_count(1)
    p.evaluate("window.androidBridge.postMessage('renderer')")
    tap("export");p.select_option("#codec","mpeg4");tap("goMP4")
    for _ in range(300):
        if p.evaluate("window.info?.op==='render' && window.result?.endsWith('.mp4')"):break
        p.wait_for_timeout(100)
    else:raise AssertionError(p.locator('body').inner_text()[-300:])
    plan=json.loads(saved().read_bytes())
    assert 'frames' in plan['inputs'] and 'lut3d' in plan['graph']
    assets=p.evaluate('window.renderFiles')
    for name,b64 in assets.items():(tmp/name).write_bytes(base64.b64decode(b64))
    assert len(set(b for k,b in assets.items() if k.endswith('.png')))>2
    args=['ffmpeg','-loglevel','error','-filter_complex_threads','2']
    for i,kind in enumerate(plan['inputs']):
        if kind=='frames':args+=['-f','image2','-framerate',str(plan['fps']),'-start_number','0','-pattern_type','sequence','-i',str(i)+'_%06d.png']
        else:args+=['-i',str(i)+'.bin']
    subprocess.run([*args,'-filter_complex',plan['graph'],'-map','[video]','-map','[sound]','-c:v','mpeg4','-c:a','aac','-t',str(plan['duration']),'cut.mp4'],cwd=tmp,check=True)
    result=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',tmp/'cut.mp4']))
    assert {s['codec_type'] for s in result['streams']}=={'video','audio'}
    assert result['streams'][0]['r_frame_rate']=='24/1'
    tap("dismiss")
    p.get_by_text("Видеослои · 0",exact=True).click()
    choose("extraVideo",[file,file])
    expect(p.get_by_text("Видеослои · 2",exact=True)).to_be_visible()
    p.get_by_text("Видеослои · 2",exact=True).click()
    p.get_by_role("button",name="1 · fixture.webm",exact=True).click()
    p.select_option("#mask14","circle");p.select_option("#blend14","multiply");tap("saveLayer")
    expect(p.locator("#begin")).to_be_enabled()
    p.get_by_text("Монтаж по тексту и движение",exact=True).click()
    tap("scriptCut");tap("cutRows")
    expect(p.locator("#end")).to_have_value("0.25")
    tap("makeProxy")
    expect(p.locator("#makeProxy")).to_have_text("Вернуть оригинал",timeout=15000)
    tap("makeProxy")
    expect(p.locator("#makeProxy")).to_have_text("Прокси-просмотр · 480p")
    tap("copy");tap("clip0");tap("nested");tap("doNest")
    expect(p.locator("#clip1")).to_contain_text("Сцена ›")
    tap("nested");tap("dissolve");expect(p.locator("#clip1")).not_to_contain_text("Сцена ›")
    p.get_by_text("Монтаж по тексту и движение",exact=True).click()
    tap("ramp");p.fill("#speeds","0.5,2")
    p.locator("#easeRate").uncheck()
    tap("doRamp")
    expect(p.locator("#speed")).to_have_value("0.5")
    tap("clip1")
    expect(p.locator("#speed")).to_have_value("2")
    print("Cut animation, colour and audio OK")
    check()
    # 1.5 workflows. Use real touch events, including an IME-sized viewport.
    p=editor("OfficeSuite")
    def bounds():
        for width,height in [(320,635),(760,380),(820,1090),(1190,760)]:
            p.set_viewport_size(dict(width=width,height=height))
            p.wait_for_timeout(100)
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            p.screenshot(path=str(out/("editor-%s-%s.png"%(p.locator('#work').get_attribute('class'),width))))
        p.set_viewport_size(dict(width=375,height=760))

    tap("new1")
    expect(p.locator("#A1")).to_be_visible()
    p.locator("#A1").tap()
    p.set_viewport_size(dict(width=375,height=420))
    p.wait_for_timeout(200)
    expect(p.locator("#A1")).to_be_focused()
    p.keyboard.type("125")
    p.keyboard.press("Enter")
    p.keyboard.insert_text("=СУММП")
    expect(p.locator("#formulaTips button").first).to_contain_text("СУММПРОИЗВ")
    p.locator("#formulaTips button").first.tap()
    p.keyboard.insert_text("A1:A1;A1:A1")
    p.keyboard.press("Enter")
    expect(p.locator("#A2")).to_have_value("15625")
    p.set_viewport_size(dict(width=375,height=760))
    tap("insertFn")
    expect(p.locator("#catalogFn button")).to_have_count(258)
    p.select_option("#categoryFn","Финансовые")
    p.fill("#searchFn","плт")
    tap("fnPMT")
    p.keyboard.insert_text("0;12;1200")
    p.keyboard.press("Enter")
    expect(p.locator("#A3")).to_have_value("-100")
    p.evaluate("window.goBack()")
    tap("continueEditing")
    bounds()
    tap("home");tap("saveAndExit")
    f=saved()
    assert load_workbook(f).active['A3'].value=="=PMT(0,12,1200)"
    assert load_workbook(f,data_only=True).active['A2'].value==15625
    print("Cell focus, formula picker, exit and XLSX OK")

    tap("new0")
    tab("Вставка");tap("hyperlink")
    p.fill("#fieldurl","https://example.org/luma")
    p.fill("#fieldtext","Документация");apply()
    expect(p.locator(".paper a")).to_have_text("Документация")
    p.keyboard.press("End");p.keyboard.press("Enter")
    tap("customTable");p.fill("#fieldrows","4");p.fill("#fieldcols","2");apply()
    expect(p.locator(".paper tr")).to_have_count(4)
    p.locator(".paper th").first.click();p.keyboard.insert_text("Таблица")
    tab("Вид");tap("ruler");tap("zoomWord");p.fill("#fieldzoom","120");apply()
    expect(p.locator("#zoomWord")).to_have_text("120%")
    expect(p.locator("#measure")).to_be_visible()
    tab("Главная");bounds()
    tap("pdf")
    pdf=saved()
    assert "Таблица" in subprocess.check_output(["pdftotext",pdf,"-"]).decode()
    doc=export()
    assert len(Document(doc).tables[0].rows)==4
    tap("home");choose("open",doc)
    expect(p.locator(".paper a")).to_have_attribute("href","https://example.org/luma")
    print("Word hyperlink and table round trip OK")
    tap("home");tap("new2")
    p.fill("#caption","Первый слайд")
    p.fill("#body","Содержание")
    p.fill("#notes","Заметки")
    tap("layout");p.get_by_text("Обложка",exact=True).click()
    p.select_option("#family","Open Sans")
    tap("shapes");p.select_option("#shapeType","diamond");p.fill("#shapeText","Ромб");tap("place")
    expect(p.locator(".slideObject")).to_have_text("Ромб")
    tab("Переходы");p.select_option("#transition","push")
    tap("autoAdvance");p.fill("#fieldseconds","2");apply()
    tab("Анимация");p.select_option("#animation","rise")
    tab("Главная");tap("duplicate");p.fill("#caption","Второй слайд")
    bounds()
    tap("show")
    expect(p.locator(".slide.big strong")).to_have_text("Первый слайд")
    expect(p.locator(".slide.big strong")).to_have_text("Второй слайд",timeout=4500)
    p.keyboard.press("Escape")
    expect(p.locator(".slide.big")).to_have_count(0)
    deck=export()
    with ZipFile(deck) as package:
        slide=ElementTree.fromstring(package.read("ppt/slides/slide1.xml"))
        assert slide.find(".//{*}transition").get("advTm")=="2000"
        assert slide.find(".//{*}push") is not None
        assert slide.find(".//{*}prstGeom[@prst='diamond']") is not None
    tap("home");choose("open",deck)
    expect(p.locator("#transition")).to_have_value("push")
    expect(p.locator("#animation")).to_have_value("rise")
    expect(p.locator("#family")).to_have_value("Open Sans")
    expect(p.locator("#notes")).to_have_value("Заметки")
    expect(p.locator(".slideObject")).to_have_text("Ромб")
    tap("export");tap("exportpdf")
    pdf=saved()
    assert len(ElementTree.fromstring(subprocess.check_output(["pdftotext","-bbox",pdf,"-"])).findall(".//{*}page"))==2
    print("Slides, timing, shape, font, notes, PPTX and PDF OK")
    check()

    p=editor("CutStudio")
    demo=tmp/'live.webm'
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24','-t','10','-c:v','libvpx','-deadline','realtime',demo],check=True)
    choose('open',[demo])
    expect(p.locator('#begin')).to_be_enabled()
    p.select_option("#previewQuality","360")
    p.locator("#grading summary").first.click()
    p.locator("#grading .gradebar").first.get_by_text("Поп-арт").click()
    expect(p.locator("#grading [aria-pressed=true]")).to_have_text("Поп-арт")
    p.fill("#grade-contrast-number","38")
    expect(p.locator("#grade-contrast")).to_have_value("38")
    expect(p.locator("#grading [aria-pressed=true]")).to_have_count(0)
    tap("play")
    expect(p.locator("#play")).to_have_attribute("aria-label","Остановить")
    p.fill("#grade-light-number","-18")
    p.fill("#viewGrid","3")
    expect(p.locator("#grade-light")).to_have_value("-18")
    expect(p.locator("#split")).to_be_disabled()
    expect(p.locator("#grade-light")).to_be_enabled()
    assert p.evaluate("!document.querySelector('video').paused")
    tap("play")
    expect(p.locator("#split")).to_be_enabled()
    expect(p.locator("#grade-light-number")).to_have_value("-18")
    print("Live grading, selection and numeric inputs OK")
    check()
    p=editor('OfficeSuite')
    tap("new1")
    p.fill('#A1','99')
    tap("home")
    expect(p.locator("#keepDraft")).to_be_visible()
    tap("keepDraft")
    tap("p0")
    expect(p.locator("#A1")).to_have_value("99")
    tap("links");tap("bind");saved()
    p.fill("#A2","33")
    tap("home")
    expect(p.locator("#new1")).to_be_visible()
    expect(p.locator("#keepDraft")).to_have_count(0)
    updated=saved()
    assert str(load_workbook(updated).active["A2"].value)=="33"
    tap("p0")
    p.evaluate("""()=>{const dest=window.androidBridge,old=dest.onmessage;window.resume=()=>dest.onmessage=old;dest.onmessage=({data})=>dest.postMessage('error')}""")
    p.fill("#B3","239")
    tap("home")
    expect(p.locator("#keepDraft")).to_be_visible()
    expect(p.locator("dialog p")).to_contain_text("Не удалось обновить")
    tap("saveAndExit")
    expect(p.locator("#status")).to_be_visible()
    expect(p.locator("#B3")).to_have_value("239")
    p.evaluate("()=>{window.resume()}")
    tap("home")
    expect(p.locator("#new1")).to_be_visible()
    assert str(load_workbook(saved()).active["B3"].value)=="239"
    check()
    print("Local draft, bound file, write refusal, cancel and retry passed")
