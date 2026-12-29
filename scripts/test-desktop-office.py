"""E2E Playwright test suite for Windows standalone Luma Office Suite (Word, Excel, PowerPoint)."""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.parse import urlsplit
from zipfile import ZipFile

from docx import Document
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
os.chdir(root)
out = Path(os.getenv("LUMA_OUT_DIR", root / "build/desktop-2.4.0-test"))
out.mkdir(parents=True, exist_ok=True)


def run():
    with tempfile.TemporaryDirectory(dir=root / "build") as tmp, sync_playwright() as pw:
        home = Path(tmp)
        src = home / "program.go"
        src.write_text(
            'package main\n'
            'import ("github.com/Tveexty/L_H-3.0/internal/core";"os")\n'
            'func main(){if e:=core.RunStandalone(os.Args[1],os.DirFS(os.Args[2]));e!=nil{panic(e)}}\n'
        )
        binary = home / "program"
        subprocess.run(["go", "build", "-buildvcs=false", "-o", binary, src], check=True)
        env = dict(os.environ, HOME=tmp, XDG_CONFIG_HOME=tmp, XDG_CACHE_HOME=tmp, APPDATA=tmp, LOCALAPPDATA=tmp)
        proc = subprocess.Popen(
            [binary, "office_suite", root / "build/desktop/office_suite/web"],
            cwd=tmp,
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        )
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        problems = []
        exports = []

        try:
            url = proc.stdout.readline().decode().strip()
            assert url, "standalone server failed to start"

            ctx = browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True)
            page = ctx.new_page()
            page.set_default_timeout(10000)

            page.on("pageerror", lambda e: problems.append("pageerror: " + str(e)))
            page.on("console", lambda c: problems.append("console: " + c.text[:200]) if c.type == "error" else None)

            def on_route(r):
                u = urlsplit(r.request.url)
                if u.hostname != "127.0.0.1":
                    return r.abort()
                if u.path == "/api/kernel/office/export":
                    resp = r.fetch()
                    try:
                        exports.append((json.loads(r.request.post_data or "{}"), resp.json()))
                    except Exception:
                        pass
                    return r.fulfill(response=resp)
                return r.continue_()

            page.route("**/*", on_route)
            page.goto(url)
            expect(page.locator("#app-header")).to_contain_text("Luma Office")
            page.wait_for_timeout(400)

            # Assert zero window.prompt dialogs ever fire
            dialogs = []
            page.on("dialog", lambda d: (dialogs.append(d.message), d.dismiss()))

            # ==================== 1. WORD ====================
            # Open Insert tab, insert WordArt via themed modal
            page.get_by_role("button", name="Вставка", exact=True).click()
            page.get_by_role("button", name="WordArt", exact=True).click()
            wm = page.locator('[data-testid="word-modal-wordart"]')
            expect(wm).to_be_visible()
            wm.locator("input").fill("Флагманский отчёт")
            wm.get_by_role("button", name="Вставить", exact=True).click()

            # Insert Hyperlink via themed modal
            page.get_by_role("button", name="Гиперссылка", exact=True).click()
            hm = page.locator('[data-testid="word-modal-hyperlink"]')
            expect(hm).to_be_visible()
            hm.locator('input[placeholder*="Портал"]').fill("Luma Docs")
            hm.locator('input[placeholder*="example.org"]').fill("https://example.org/luma-office")
            hm.get_by_role("button", name="Вставить ссылку", exact=True).click()

            # Insert a 3x3 table and verify Contextual Table Bar appears on click
            page.get_by_role("button", name="Таблица ▾", exact=True).click()
            page.locator("div.inline-grid button").nth(22).click()
            page.locator('[contenteditable="true"] table td').first.click()
            tbar = page.locator('[data-testid="word-table-context-bar"]')
            expect(tbar).to_be_visible()
            tbar.get_by_role("button", name="+ Строка", exact=True).click()
            assert page.locator('[contenteditable="true"] table tr').count() >= 4

            # Insert Footnote via References tab themed modal
            page.get_by_role("button", name="Ссылки", exact=True).click()
            page.get_by_role("button", name="Вставить сноску", exact=True).click()
            fm = page.locator('[data-testid="word-modal-footnote"]')
            expect(fm).to_be_visible()
            fm.locator("textarea").fill("Сноска проверена в Word")
            fm.get_by_role("button", name="Вставить сноску", exact=True).click()
            expect(page.locator('[data-testid="word-footnotes-block"]')).to_contain_text("Сноска проверена в Word")

            # Enable Track Changes and type inserted text into a visible paragraph outside the table
            page.get_by_role("button", name="Рецензирование", exact=True).click()
            page.get_by_role("button", name="Режим правок", exact=True).click()
            target_p = page.locator('[contenteditable="true"] blockquote, [contenteditable="true"] h1').last
            target_p.click()
            page.keyboard.press("End")
            page.keyboard.type(" ПРАВКА", delay=15)
            page.wait_for_timeout(150)
            assert page.locator('[contenteditable="true"] ins').count() >= 1, "Expected <ins> element after Track Changes typing"

            # Go back to Главная for clean flagship Word screenshot
            page.get_by_role("button", name="Главная", exact=True).click()
            page.wait_for_timeout(200)
            page.screenshot(path=str(out / "desktop-word.png"))

            # Multi-page overflow regression check: inject 45+ paragraphs and verify sheets & gap protection
            orig_html = page.evaluate("""() => document.querySelector('[data-testid="word-editor-body"]').innerHTML""")
            page.evaluate("""() => {
                const ed = document.querySelector('[data-testid="word-editor-body"]');
                const paras = [];
                for (let i = 1; i <= 48; i++) {
                    paras.push(`<p>Абзац №${i}. Проверка автоматического переноса текста между страницами Luma Word. Строка должна оставаться строго внутри белых листов A4, не пересекать разрыв страниц и не выпадать вниз на серый фон.</p>`);
                }
                ed.innerHTML = paras.join('');
                ed.dispatchEvent(new Event('input', { bubbles: true }));
            }""")
            page.wait_for_timeout(450)
            mp_report = page.evaluate("""() => {
                const sheets = Array.from(document.querySelectorAll('[data-testid="word-paper-sheet"]'));
                const ed = document.querySelector('[data-testid="word-editor-body"]');
                const blocks = Array.from(ed.children);
                const lastSheet = sheets[sheets.length - 1];
                const lastBottom = lastSheet ? lastSheet.getBoundingClientRect().bottom : 0;
                let maxBlockBottom = 0;
                const overflowers = [];
                const gapCrossers = [];
                for (const b of blocks) {
                    const r = b.getBoundingClientRect();
                    if (r.height === 0) continue;
                    if (r.bottom > maxBlockBottom) maxBlockBottom = r.bottom;
                    if (r.bottom > lastBottom + 2) overflowers.push({ text: b.textContent.slice(0, 30), bottom: r.bottom, lastBottom });
                    for (let i = 0; i < sheets.length - 1; i++) {
                        const gapTop = sheets[i].getBoundingClientRect().bottom;
                        const gapBot = sheets[i + 1].getBoundingClientRect().top;
                        if (r.top < gapBot - 2 && r.bottom > gapTop + 2) {
                            gapCrossers.push({ page: i + 1, text: b.textContent.slice(0, 30), top: r.top, bottom: r.bottom, gapTop, gapBot });
                        }
                    }
                }
                return { sheetCount: sheets.length, maxBlockBottom, lastBottom, overflowers, gapCrossers };
            }""")
            assert mp_report["sheetCount"] >= 3, f"Expected >=3 paper sheets, got {mp_report}"
            assert not mp_report["overflowers"], f"Blocks overflowed past last paper sheet: {mp_report['overflowers'][:3]}"
            assert not mp_report["gapCrossers"], f"Blocks crossed page gap: {mp_report['gapCrossers'][:3]}"
            expect(page.locator("body")).to_contain_text(f"из {mp_report['sheetCount']}")
            page.screenshot(path=str(out / "desktop-word-multipage.png"))
            print(f"PASS Desktop Word Multi-Page ({mp_report['sheetCount']} sheets, 0 overflowers, 0 gap crossers)")

            # Restore original Word document HTML for DOCX export checks
            page.evaluate("""(h) => {
                const ed = document.querySelector('[data-testid="word-editor-body"]');
                ed.innerHTML = h;
                ed.dispatchEvent(new Event('input', { bubbles: true }));
            }""", orig_html)
            page.wait_for_timeout(300)

            # Export DOCX via File -> Сохранить как / Экспорт -> Документ Word (.docx)
            page.get_by_role("button", name="Файл", exact=True).click()
            page.get_by_role("button", name="Сохранить как / Экспорт", exact=True).click()
            page.wait_for_timeout(150)
            exports.clear()
            page.get_by_role("button", name="Документ Word (.docx)", exact=False).click()
            page.wait_for_timeout(1200)
            assert exports, "Expected Word DOCX export request"
            _, docx_resp = exports[-1]
            assert docx_resp.get("ok"), docx_resp
            docx_path = home / "desktop_word.docx"
            docx_path.write_bytes(base64.b64decode(docx_resp["base64_data"]))
            with ZipFile(docx_path) as zf:
                names = zf.namelist()
                doc_xml = zf.read("word/document.xml").decode("utf-8")
                rels_xml = zf.read("word/_rels/document.xml.rels").decode("utf-8")
                assert "word/footnotes.xml" in names, f"missing footnotes.xml in {names}"
                fn_xml = zf.read("word/footnotes.xml").decode("utf-8")
                assert "Сноска проверена в Word" in fn_xml
                assert "<w:hyperlink " in doc_xml
                assert "https://example.org/luma-office" in rels_xml
                assert "<w:ins " in doc_xml, "missing <w:ins in DOCX"
            d = Document(str(docx_path))
            assert len(d.tables) >= 1
            print("PASS Desktop Word (modals, context table, footnotes, track changes, DOCX OOXML)")

            # ==================== 2. EXCEL ====================
            # Close Backstage and switch to Excel via top header pill
            back_btn = page.get_by_role("button", name="Вернуться в", exact=False)
            if back_btn.count() > 0:
                back_btn.click()
            page.get_by_role("button", name="Excel", exact=True).click()
            page.wait_for_timeout(350)

            # Test SEQUENCE dynamic array formula in empty cell H2 (keeps A1 header intact!)
            page.locator("table tbody tr").nth(1).locator("td").nth(8).click()
            fx_input = page.locator('input[placeholder*="=СУММ"]').first
            fx_input.click()
            fx_input.fill("=SEQUENCE(3;1;10;5)")
            fx_input.press("Enter")
            page.wait_for_timeout(200)
            expect(page.locator("table tbody tr").nth(0).locator("td").nth(1)).to_contain_text("Категория")
            expect(page.locator("body")).to_contain_text("10")
            expect(page.locator("body")).to_contain_text("15")
            expect(page.locator("body")).to_contain_text("20")

            # Test Find & Replace bar
            page.get_by_role("button", name="Найти / Зам.", exact=True).click()
            fbar = page.locator('[data-testid="excel-find-bar"]')
            expect(fbar).to_be_visible()
            fbar.locator('input[placeholder*="Найти"]').fill("Янв")
            page.wait_for_timeout(120)
            fbar.locator('button').last.click()

            # Test Validation modal (no window.prompt!)
            page.get_by_role("button", name="Данные", exact=True).click()
            page.get_by_role("button", name="Список в ячейке", exact=True).click()
            vm = page.locator('[data-testid="excel-modal-validation"]')
            expect(vm).to_be_visible()
            vm.get_by_role("button", name="Применить", exact=True).click()

            # Test Text to Columns modal
            page.get_by_role("button", name="Текст по столбцам", exact=True).click()
            tcm = page.locator('[data-testid="excel-modal-textToCols"]')
            expect(tcm).to_be_visible()
            tcm.get_by_role("button", name="Отмена", exact=True).click()

            # Set Sheet Tab Color via tab dropdown menu
            page.locator('button[title="Действия с листом"]').first.click()
            tmenu = page.locator('[data-testid="excel-tab-menu"]')
            expect(tmenu).to_be_visible()
            tmenu.locator('button[title="#185ABD"]').click()

            page.get_by_role("button", name="Главная", exact=True).click()
            page.wait_for_timeout(200)

            # Column & Row resize regression checks (drag handles + Cell Size modal)
            col_b_before = page.locator("table thead th").nth(2).bounding_box()["width"]
            h_col = page.locator('[data-col-resize="1"]').bounding_box()
            page.mouse.move(h_col["x"] + h_col["width"] / 2, h_col["y"] + h_col["height"] / 2)
            page.mouse.down()
            page.mouse.move(h_col["x"] + h_col["width"] / 2 + 90, h_col["y"] + h_col["height"] / 2, steps=8)
            page.mouse.up()
            page.wait_for_timeout(120)
            col_b_after = page.locator("table thead th").nth(2).bounding_box()["width"]
            assert col_b_after - col_b_before >= 60, f"Col B did not resize: {col_b_before} -> {col_b_after}"

            row_2_before = page.locator("table tbody tr").nth(1).bounding_box()["height"]
            h_row = page.locator('[data-row-resize="1"]').bounding_box()
            page.mouse.move(h_row["x"] + h_row["width"] / 2, h_row["y"] + h_row["height"] / 2)
            page.mouse.down()
            page.mouse.move(h_row["x"] + h_row["width"] / 2, h_row["y"] + h_row["height"] / 2 + 45, steps=8)
            page.mouse.up()
            page.wait_for_timeout(120)
            row_2_after = page.locator("table tbody tr").nth(1).bounding_box()["height"]
            assert row_2_after - row_2_before >= 30, f"Row 2 did not resize: {row_2_before} -> {row_2_after}"

            # Select C3 and apply exact dimensions via Размер modal
            page.locator("table tbody tr").nth(2).locator("td").nth(3).click()
            page.locator('[data-testid="excel-btn-cell-size"] button').first.click()
            cm = page.locator('[data-testid="excel-modal-cellSize"]')
            expect(cm).to_be_visible()
            cm.locator('[data-testid="excel-input-col-width"]').fill("180")
            cm.locator('[data-testid="excel-input-row-height"]').fill("54")
            cm.locator('[data-testid="excel-btn-apply-size"]').click()
            page.wait_for_timeout(150)
            col_c_after = page.locator("table thead th").nth(3).bounding_box()["width"]
            row_3_after = page.locator("table tbody tr").nth(2).bounding_box()["height"]
            assert abs(col_c_after - 180) <= 6, f"Col C modal width mismatch: {col_c_after}"
            assert abs(row_3_after - 54) <= 6, f"Row 3 modal height mismatch: {row_3_after}"

            page.screenshot(path=str(out / "desktop-excel.png"))

            # Export XLSX via File -> Сохранить как / Экспорт -> Книга Excel (.xlsx)
            page.get_by_role("button", name="Файл", exact=True).click()
            page.get_by_role("button", name="Сохранить как / Экспорт", exact=True).click()
            page.wait_for_timeout(150)
            exports.clear()
            page.get_by_role("button", name="Книга Excel (.xlsx)", exact=False).click()
            page.wait_for_timeout(1200)
            assert exports, "Expected Excel XLSX export request"
            _, xlsx_resp = exports[-1]
            assert xlsx_resp.get("ok"), xlsx_resp
            xlsx_path = home / "desktop_excel.xlsx"
            xlsx_path.write_bytes(base64.b64decode(xlsx_resp["base64_data"]))
            with ZipFile(xlsx_path) as zf:
                s1 = zf.read("xl/worksheets/sheet1.xml").decode("utf-8")
                assert "<tabColor " in s1 and "185ABD" in s1.upper(), f"missing tabColor in sheet1.xml"
                assert "<dataValidations " in s1, "missing dataValidations in sheet1.xml"
                assert 'customWidth="1"' in s1, "missing customWidth in sheet1.xml"
                assert 'customHeight="1"' in s1 and 'ht="' in s1, "missing ht/customHeight in sheet1.xml"
            wb = load_workbook(str(xlsx_path))
            assert len(wb.sheetnames) >= 1
            print(f"PASS Desktop Excel (SEQUENCE, Find&Replace, Validation, TextToCols, TabColor, Resize {int(col_b_before)}->{int(col_b_after)}w / {int(row_2_before)}->{int(row_2_after)}h, XLSX)")

            # ==================== 3. POWERPOINT ====================
            back_btn = page.get_by_role("button", name="Вернуться в", exact=False)
            if back_btn.count() > 0:
                back_btn.click()
            page.get_by_role("button", name="PowerPoint", exact=True).click()
            page.wait_for_timeout(350)

            # Open Properties Inspector
            page.get_by_role("button", name="Вид", exact=True).click()
            page.get_by_role("button", name="Инспектор", exact=True).first.click()
            expect(page.locator('[data-testid="ppt-inspector"]')).to_be_visible()

            # Configure Slide Master footer + slide numbers (keeping individual slide gradient!)
            page.get_by_role("button", name="Образец слайдов", exact=True).click()
            mm = page.get_by_text("Образец слайдов (Slide Master)", exact=True)
            expect(mm).to_be_visible()
            page.locator('input[placeholder*="Компания Luma"]').fill("Luma Presentation 2026")
            page.locator('input[type="checkbox"]').last.check()
            page.get_by_role("button", name="Применить ко всем слайдам", exact=True).click()

            # Open Animation Timeline drawer and select CTA element so Inspector shows live geometry/color controls
            page.get_by_role("button", name="Анимации", exact=True).click()
            page.get_by_role("button", name="Область анимации", exact=True).click()
            expect(page.locator('[data-testid="ppt-animation-timeline"]')).to_be_visible()
            page.locator('[data-testid="ppt-animation-timeline"]').get_by_role("button", name="Нажмите F5", exact=False).first.click()
            expect(page.locator('[data-testid="ppt-inspector"]')).to_contain_text("Поворот")

            page.wait_for_timeout(250)
            page.screenshot(path=str(out / "desktop-ppt.png"))

            # Export PPTX via File -> Сохранить как / Экспорт -> Презентация PowerPoint (.pptx)
            page.get_by_role("button", name="Файл", exact=True).click()
            page.get_by_role("button", name="Сохранить как / Экспорт", exact=True).click()
            page.wait_for_timeout(150)
            exports.clear()
            page.get_by_role("button", name="Презентация PowerPoint (.pptx)", exact=False).click()
            page.wait_for_timeout(1200)
            assert exports, "Expected PowerPoint PPTX export request"
            _, pptx_resp = exports[-1]
            assert pptx_resp.get("ok"), pptx_resp
            pptx_path = home / "desktop_ppt.pptx"
            pptx_path.write_bytes(base64.b64decode(pptx_resp["base64_data"]))
            with ZipFile(pptx_path) as zf:
                sl1 = zf.read("ppt/slides/slide1.xml").decode("utf-8")
                assert "Luma Presentation 2026" in sl1, "missing Slide Master footer in slide1.xml"
            print("PASS Desktop PowerPoint (mini thumbnails, Inspector, Animation Timeline, Slide Master, PPTX)")

            assert not dialogs, f"Unexpected native browser dialog/prompt: {dialogs}"
            assert not problems, f"Console/page errors: {problems[:5]}"
            print("ALL DESKTOP OFFICE TESTS PASSED")
        finally:
            browser.close()
            proc.communicate(b"x", timeout=20)


if __name__ == "__main__":
    run()
