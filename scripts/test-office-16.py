"""E2E Playwright test suite for Luma Office Suite 1.6.0 (Word, Excel, PowerPoint)."""
import base64
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile
from urllib.parse import urlsplit

from docx import Document
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv("LUMA_OUT_DIR", root / "build/mobile-1.6.0-test"))
errors = []

VIEWPORTS = [(320, 635), (760, 380), (820, 1090), (1190, 760)]


def open_office(browser, tmp):
    page = browser.new_page(viewport={"width": 1190, "height": 760}, has_touch=True)
    page.set_default_timeout(12000)

    def on_err(e):
        errors.append(str(e))
        print("PAGEERROR:", str(e)[:200])

    def on_console(msg):
        if msg.type == "error":
            errors.append("console.error: " + msg.text[:200])
            print("CONSOLE:", msg.text[:200])

    page.on("pageerror", on_err)
    page.on("console", on_console)

    with ZipFile(out / "LumaOfficeSuite_Android.apk") as apk:
        assets = {n[7:]: apk.read(n) for n in apk.namelist() if n.startswith("assets/")}

    def route(r):
        path = urlsplit(r.request.url).path.strip("/") or "index.html"
        if path not in assets:
            return r.abort()
        ctype = {"js": "application/javascript", "css": "text/css", "html": "text/html"}.get(
            path.split(".")[-1], "application/octet-stream"
        )
        r.fulfill(body=assets[path], content_type=ctype)

    page.route("https://editor.luma.invalid/**", route)
    page.goto("https://editor.luma.invalid/")
    page.evaluate(
        """()=>{
          const c=new MessageChannel();
          window.dispatchEvent(new MessageEvent('message',{data:'editor',ports:[c.port2]}));
          window.androidBridge=c.port1;
          c.port1.onmessage=({data})=>{
            if(data==='awake'||data==='sleep')return;
            if(data instanceof ArrayBuffer){
              if(data.byteLength>262144)throw Error('Oversize transfer');
              const b=new Uint8Array(data);
              for(let i=0;i<b.length;i+=8192)window.raw+=String.fromCharCode(...b.subarray(i,i+8192));
            } else if(typeof data==='string' && data.startsWith('{')){
              window.raw='';window.info=JSON.parse(data);
            }
            if(data==='end'){
              window.bytes=btoa(window.raw);
              window.result=window.info.name;
              c.port1.postMessage('saved:test');
            } else {
              c.port1.postMessage('ready');
            }
          };
        }"""
    )
    page.locator("h1").wait_for()
    return page


def wait_saved(page, tmp):
    for _ in range(220):
        if page.evaluate("!!window.result"):
            break
        page.wait_for_timeout(100)
    else:
        raise AssertionError("Save timeout: " + page.locator("body").inner_text()[-300:])
    name, data, expected = page.evaluate(
        "()=>{const name=window.result;window.result=null;return [name,window.bytes,window.info.size]}"
    )
    dest = tmp / name
    dest.write_bytes(base64.b64decode(data))
    assert dest.stat().st_size == expected, f"size mismatch {dest.stat().st_size} != {expected}"
    return dest


def check_viewports(page, label):
    for w, h in VIEWPORTS:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_timeout(120)
        ok = page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert ok, f"Horizontal overflow in {label} at {w}x{h}: " + str(
            page.evaluate("[document.documentElement.scrollWidth, innerWidth]")
        )
    page.set_viewport_size({"width": 1190, "height": 760})
    page.wait_for_timeout(120)


with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    tmp = Path(temp)
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))

    # -------------------- WORD 1.6 --------------------
    p = open_office(browser, tmp)
    def tab(name):
        p.get_by_role("tab", name=name, exact=True).click()
    def tap(id_):
        p.locator("#" + id_).click()

    tap("new0")
    assert p.get_by_role("tab").count() == 10, "Word must have exactly 10 tabs"
    p.locator(".paper").click()
    p.keyboard.type("Отчёт Luma Word 1.6")
    p.keyboard.press("Enter")

    # Insert Equation, WordArt, Shape
    tab("Вставка")
    tap("insertEquation")
    p.locator("dialog button").nth(1).click()
    p.locator(".paper").click()
    p.keyboard.press("Control+End")
    p.keyboard.press("Enter")
    tap("insertWordArt")
    p.locator("dialog button").nth(1).click()
    p.fill("#fieldtxt", "Заголовок WordArt")
    p.locator("dialog button.primary").click()
    tap("insertShape")
    p.fill("#fieldlabel", "Блок")
    p.locator("dialog button.primary").click()

    # Table + style preset
    p.locator(".paper").click()
    p.keyboard.press("Control+End")
    tap("customTable")
    p.fill("#fieldrows", "3")
    p.fill("#fieldcols", "2")
    p.locator("#options14 button").click()
    p.locator(".paper td, .paper th").first.click()
    p.keyboard.type("Параметр")
    expect(p.locator("#tblBlue")).to_be_visible()
    tap("tblBlue")

    # Page setup: A3 + watermark
    tab("Макет")
    tap("pageSetup")
    p.select_option("#paperSize", "a3")
    p.fill("#wmText", "ОБРАЗЕЦ")
    p.fill("#headText", "Luma Office")
    tap("applyPage")

    # Track changes per-hunk review + Accept/Reject All presence
    tab("Рецензирование")
    tap("track")
    p.locator(".paper p").first.click()
    p.keyboard.press("End")
    p.keyboard.type(" ПРАВКА")
    tap("track")
    expect(p.get_by_text("Принять все", exact=True)).to_be_visible()
    expect(p.get_by_text("Отклонить все", exact=True)).to_be_visible()
    p.get_by_text("Просмотр правок", exact=False).click()
    expect(p.locator(".revItem").first).to_be_visible()
    p.locator(".revAccept").first.click()
    if p.locator("#dismiss").is_visible():
        tap("dismiss")

    # Threaded comment: add -> reply -> resolve
    tap("comment")
    p.fill("#fieldtext", "Проверить цифры")
    p.locator("#options14 button").click()
    tap("comments")
    expect(p.locator(".commentCard")).to_have_count(1)
    p.locator("[data-reply]").first.click()
    p.fill("#replyText", "Проверено!")
    p.locator("#replyForm button.primary").click()
    expect(p.locator(".commentReplies")).to_contain_text("Проверено!")
    p.locator("[data-resolve]").first.click()
    expect(p.locator(".commentCard.resolved")).to_have_count(1)
    tap("dismiss")

    check_viewports(p, "Word")
    tab("Главная")
    p.screenshot(path=str(out / "Word-16.png"))

    # Export DOCX & PDF
    tap("export")
    tap("file")
    docx_file = wait_saved(p, tmp)
    doc = Document(docx_file)
    all_txt = "\n".join(par.text for par in doc.paragraphs)
    assert "Отчёт Luma Word 1.6" in all_txt
    assert "ПРАВКА" in all_txt
    assert len(doc.tables) >= 1
    with ZipFile(docx_file) as z:
        assert "Проверить цифры" in z.read("word/comments.xml").decode()

    tap("pdf")
    pdf_file = wait_saved(p, tmp)
    pdf_txt = subprocess.check_output(["pdftotext", str(pdf_file), "-"]).decode()
    assert "Luma Word 1.6" in pdf_txt or "WordArt" in pdf_txt or "Параметр" in pdf_txt

    # Multi-page overflow regression check on Android Word
    p.locator(".paper").click()
    p.evaluate("""() => {
        const paper = document.querySelector('.paper');
        const extra = [];
        for (let i = 1; i <= 42; i++) {
            extra.push(`<p>Многостраничный абзац №${i} — проверка роста листа бумаги и разделителей страниц Luma Word Android.</p>`);
        }
        paper.insertAdjacentHTML('beforeend', extra.join(''));
        paper.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    p.wait_for_timeout(450)
    mp = p.evaluate("""() => {
        const paper = document.querySelector('.paper');
        const pr = paper.getBoundingClientRect();
        const last = paper.lastElementChild;
        const lr = last ? last.getBoundingClientRect() : pr;
        return {
            pages: Number(paper.dataset.pages || 0),
            markers: document.querySelectorAll('.paperPageBreakMarker').length,
            paperBottom: pr.bottom,
            lastBottom: lr.bottom,
        };
    }""")
    assert mp["pages"] >= 2, f"Expected >=2 pages in Android Word, got {mp}"
    assert mp["markers"] >= 1, f"Expected >=1 .paperPageBreakMarker, got {mp}"
    assert mp["paperBottom"] >= mp["lastBottom"] - 1, f"Text overflowed past .paper bottom: {mp}"
    print(f"PASS Word 1.6 (multi-page: {mp['pages']} pages, {mp['markers']} markers)")
    assert not errors, errors
    p.close()

    # -------------------- EXCEL 1.6 --------------------
    p = open_office(browser, tmp)
    tap("new1")
    assert p.get_by_role("tab").count() == 9, "Excel must have exactly 9 tabs"

    # Catalog check: 258 default, Excel 365 category
    tap("insertFn")
    expect(p.locator("#catalogFn button")).to_have_count(258)
    p.select_option("#categoryFn", "Excel 365")
    expect(p.locator("#catalogFn button").first).to_be_visible()
    tap("dismiss")

    def jump(addr):
        tap("address")
        p.fill("#goToCell", addr)
        tap("goNow")

    # Populate sample table + numeric 0 and 0.5 + Excel 365 formulas + Named Range
    p.fill("#A1", "Категория"); p.fill("#B1", "План"); p.fill("#C1", "Факт"); p.fill("#D1", "Канал")
    p.fill("#A2", "Юг"); p.fill("#B2", "10"); p.fill("#C2", "0"); p.fill("#D2", "Опт")
    p.fill("#A3", "Север"); p.fill("#B3", "25"); p.fill("#C3", "0.5"); p.fill("#D3", "Розница")
    p.fill("#A4", "Юг"); p.fill("#B4", "15"); p.fill("#C4", "20"); p.fill("#D4", "Розница")

    # Dynamic array spill + LET
    jump("E1"); p.fill("#E1", "=SEQUENCE(3;1;10;5)"); p.locator("#E1").press("Enter")
    expect(p.locator("#E1")).to_have_value("10")
    expect(p.locator("#E2")).to_have_value("15")
    expect(p.locator("#E3")).to_have_value("20")
    jump("F1"); p.fill("#F1", "=LET(x;5;x*2)"); p.locator("#F1").press("Enter")
    expect(p.locator("#F1")).to_have_value("10")

    # Named Range via Диспетчер имён
    tab("Формулы")
    tap("nameManager")
    p.fill("#dnName", "Бонус")
    p.fill("#dnRef", "7")
    p.locator("#dnForm button.primary").click()
    expect(p.locator("#dnList")).to_contain_text("Бонус")
    tap("dismiss")
    jump("F2"); p.fill("#F2", "=Бонус+3"); p.locator("#F2").press("Enter")
    expect(p.locator("#F2")).to_have_value("10")

    # Freeze panes
    tab("Вид")
    jump("B2")
    tap("freeze")
    tap("fzHere")

    # 2 multi-series charts (line + pie)
    tab("Вставка")
    jump("A1")
    tap("chart")
    p.select_option("#chartType", "line")
    p.fill("#chartTitle", "План vs Факт")
    p.select_option("#chartCat", "A")
    p.fill("#chartStart", "2")
    p.fill("#chartEnd", "4")
    p.locator(".chSer").nth(0).check()
    if p.locator(".chSer").count() > 1:
        p.locator(".chSer").nth(1).check()
    tap("saveChart")

    tap("chart")
    p.select_option("#chartType", "pie")
    p.fill("#chartTitle", "Доля плана")
    p.select_option("#chartCat", "A")
    p.fill("#chartStart", "2")
    p.fill("#chartEnd", "4")
    tap("saveChart")

    # Drag-resize column B (+80px) and row 2 (+40px) via pointer/mouse events
    jump("A1")
    col_before = p.locator('thead th[data-col="1"]').bounding_box()["width"]
    ch_box = p.locator('.colResize[data-col="1"]').bounding_box()
    p.mouse.move(ch_box["x"] + ch_box["width"] / 2, ch_box["y"] + ch_box["height"] / 2)
    p.mouse.down()
    p.mouse.move(ch_box["x"] + ch_box["width"] / 2 + 80, ch_box["y"] + ch_box["height"] / 2, steps=8)
    p.mouse.up()
    p.wait_for_timeout(150)
    col_after = p.locator('thead th[data-col="1"]').bounding_box()["width"]
    assert col_after - col_before >= 50, f"Android Excel col B did not resize: {col_before} -> {col_after}"

    row_before = p.locator('tbody tr[data-row="1"]').bounding_box()["height"]
    rh_box = p.locator('.rowResize[data-row="1"]').bounding_box()
    p.mouse.move(rh_box["x"] + rh_box["width"] / 2, rh_box["y"] + rh_box["height"] / 2)
    p.mouse.down()
    p.mouse.move(rh_box["x"] + rh_box["width"] / 2, rh_box["y"] + rh_box["height"] / 2 + 40, steps=8)
    p.mouse.up()
    p.wait_for_timeout(150)
    row_after = p.locator('tbody tr[data-row="1"]').bounding_box()["height"]
    assert row_after - row_before >= 25, f"Android Excel row 2 did not resize: {row_before} -> {row_after}"

    # Export XLSX from data sheet BEFORE switching to pivot sheet
    tap("export")
    tap("file")
    xlsx_file = wait_saved(p, tmp)
    with ZipFile(xlsx_file) as z:
        s1_xml = z.read("xl/worksheets/sheet1.xml").decode()
        assert 'customWidth="1"' in s1_xml, f"missing customWidth in Android sheet1.xml: {s1_xml[:500]}"
        assert 'customHeight="1"' in s1_xml and 'ht="' in s1_xml, f"missing ht/customHeight in Android sheet1.xml: {s1_xml[:500]}"
    wb = load_workbook(xlsx_file)
    ws = wb.active
    assert len(ws._charts) >= 2, f"Expected >=2 charts, got {len(ws._charts)}"
    assert ws.freeze_panes is not None, "Expected freeze_panes"
    assert any("Бонус" in k for k in wb.defined_names.keys()), list(wb.defined_names.keys())
    assert ws["C2"].value == 0, f"Expected numeric 0, got {ws['C2'].value!r}"
    assert ws["C3"].value == 0.5, f"Expected numeric 0.5, got {ws['C3'].value!r}"

    # Build Pivot via Pivot Builder + click slicer chip if shown
    jump("A1:D4")
    tap("pivot")
    p.select_option("#pvRow1", "A")
    p.select_option("#pvVal", "B")
    p.select_option("#pvFilter", "D")
    tap("pvApply")
    if p.locator(".slicerChip").count() > 0:
        p.locator(".slicerChip").first.click()

    check_viewports(p, "Excel")
    p.locator("#sheet0").click()
    tab("Главная")
    p.screenshot(path=str(out / "Excel-16.png"))

    # PDF export check
    jump("A1:D4")
    tab("Разметка страницы")
    tap("area")
    tab("Главная")
    tap("pdf")
    p.locator("dialog .matches button").first.click()
    pdf_file = wait_saved(p, tmp)
    assert pdf_file.read_bytes().startswith(b"%PDF")
    print("PASS Excel 1.6")
    assert not errors, errors
    p.close()

    # -------------------- POWERPOINT 1.6 --------------------
    p = open_office(browser, tmp)
    tap("new2")
    p.fill("#caption", "Презентация Luma 1.6")
    p.fill("#body", "Проверка таблиц, графиков, групп и мастера слайдов")

    # Add Table
    tab("Вставка")
    tap("slideTable")
    p.fill("#stblRows", "Отдел | План | Факт\nПродажи | 100 | 125\nСервис | 80 | 90")
    p.locator("#stblForm button.primary").click()

    # Add Chart
    tap("slideChart")
    p.select_option("#schType", "column")
    p.fill("#schTitle", "Динамика")
    p.fill("#schData", "Q1: 20\nQ2: 35\nQ3: 50")
    p.locator("#schForm button.primary").click()

    # Add Star shape
    tap("geometry")
    p.select_option("#shapeType", "star5")
    p.fill("#shapeText", "Хит")
    tap("place")

    # Shift+click multi-select 2 objects & Group
    objs = p.locator(".slideObject")
    assert objs.count() >= 3
    objs.nth(0).click(modifiers=["Shift"])
    objs.nth(1).click(modifiers=["Shift"])
    tab("Главная")
    tap("groupObjs")

    # Slide Master footer + slide numbers
    tab("Дизайн")
    tap("slideMaster")
    p.fill("#mFooter", "Luma Ecosystem · 2026")
    p.check("#mNumbers")
    p.locator("#masterForm button.primary").click()
    expect(p.locator(".slideMasterFooter")).to_contain_text("Luma Ecosystem · 2026")

    # Animation Timeline
    tab("Анимация")
    tap("animTimeline")
    tap("atSave")

    # Presenter tools: Laser / Black Screen / Exit
    tab("Слайд-шоу")
    tap("fromStart")
    expect(p.locator(".presenterBar")).to_be_visible()
    p.locator(".presenterBar [data-tool='laser']").click()
    p.locator(".presenterBar [data-tool='black']").click()
    p.locator(".presenterBar [data-tool='black']").click()
    p.locator(".presenterBar [data-tool='exit']").click()

    check_viewports(p, "PowerPoint")
    tab("Вставка")
    p.screenshot(path=str(out / "PowerPoint-16.png"))

    # Export PPTX & verify XML contents + re-import
    tap("export")
    tap("file")
    pptx_file = wait_saved(p, tmp)
    with ZipFile(pptx_file) as z:
        all_xml = "\n".join(
            z.read(n).decode("utf-8", "ignore")
            for n in z.namelist()
            if n.startswith("ppt/slides/slide") and n.endswith(".xml")
        )
        assert "<a:tbl>" in all_xml or "<a:tbl " in all_xml, "Missing <a:tbl> in PPTX"
        assert "star5" in all_xml, "Missing star5 shape in PPTX"
        assert "Luma Ecosystem · 2026" in all_xml, "Missing master footer in PPTX"

    tap("home")
    with p.expect_file_chooser() as picker:
        tap("open")
    picker.value.set_files(pptx_file)
    expect(p.locator("#caption")).to_have_value("Презентация Luma 1.6")
    print("PASS PowerPoint 1.6")
    assert not errors, errors
    p.close()
    browser.close()

print("ALL OFFICE 1.6.0 CHECKS PASSED")
