"""Run Luma Browser 3.2.0's UI in Chromium/Chrome with a local stand-in for the WebView2 host."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import shutil, sys
from urllib.parse import urlsplit

ui = Path(__file__).resolve().parents[1] / 'browser/ui'
html = (ui / 'index.html').read_text()
styles = '\n'.join((ui / (n + '.css')).read_text() for n in 'ui style chrome sites design widgets features'.split())
scripts = '\n;\n'.join((ui / (n + '.js')).read_text() for n in 'ui chrome sites design widgets features style'.split())
host = """window.sent = [];
window.chrome = window.chrome || {};
window.chrome.webview = {
  postMessage: message => window.sent.push(message),
  addEventListener: (_, callback) => window.receive = callback
};"""
html = html.replace('/* luma-styles */', styles).replace('<!-- luma-code -->', f'<script>{host}{scripts}</script>')
exec_path = shutil.which('chromium') or shutil.which('google-chrome')

with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=exec_path)
    page = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    def serve(r):
        path = ui/Path(urlsplit(r.request.url).path).name
        if r.request.resource_type == 'document':
            return r.fulfill(body=html, content_type='text/html')
        if path.suffix in ('.jpg','.ttf') and path.exists():
            return r.fulfill(path=path)
        r.abort()
    page.route('**/*', serve)
    page.goto('http://localhost/')

    page.evaluate("""() => {
      receive({data:{init:true,options:{scene:'glacier',verticalTabs:true},history:[],groups:[]}});
      receive({data:{id:1,tabs:[{id:1,url:"",title:"Luma",groupId:""}],groups:[],totalBlocked:42}});
    }""")
    page.evaluate('artReady')
    page.evaluate('document.fonts.ready')

    # Verify 8 brand-new themes and zero legacy themes
    theme_ids = page.evaluate('themes.map(t => t[1])')
    assert theme_ids == ['glacier','nebula','ember','jade','velvet','solaris','cyber','abyss'], theme_ids
    for old in ['dusk','stag','bay','blossom','coast','midnight','aurora','neon','emerald','obsidian']:
        assert old not in theme_ids, old
    print('PASS 8 new themes & zero legacy themes')

    # Verify icon-only compact #themeBtn
    btn_text = page.locator('#themeBtn').inner_text().strip()
    btn_box = page.locator('#themeBtn').bounding_box()
    assert btn_text == '', f'Expected icon-only #themeBtn, got {btn_text!r}'
    assert btn_box and btn_box['width'] <= 40, f'Expected compact #themeBtn, got {btn_box}'
    print('PASS compact icon-only #themeBtn', btn_box)

    # Multi-widget dock tests: add stopwatch, countdown, stats, and check clock styles
    page.evaluate("action('clockStyle')")
    expect(page.locator('#widgetDock .wCard')).to_have_count(1)
    page.locator('[data-wadd="stopwatch"]').click()
    page.locator('[data-wadd="countdown"]').click()
    page.locator('[data-wadd="stats"]').click()
    expect(page.locator('#widgetDock .wCard')).to_have_count(4)
    page.locator('.wChipSel').first.click()
    for st in ['ring', 'stack', 'matrix', 'minimal']:
        page.locator(f'[data-wstyle="{st}"]').click()
        expect(page.locator(f'#widgetDock .watch.{st}')).to_have_count(1)
    page.locator('[data-wstyle="ring"]').click()
    # Capture desktop screenshot showing Glacier theme, multi-widgets, icon-only settings button
    page.evaluate("show('')")
    page.wait_for_timeout(120)
    if '--views' in sys.argv:
        page.screenshot(path=ui.parents[1]/'products/views/browser-windows.png', animations='disabled')
    # Remove one widget and verify count drops
    page.evaluate("action('clockStyle')")
    page.locator('.wChipAct.warn').last.click()
    expect(page.locator('#widgetDock .wCard')).to_have_count(3)
    page.evaluate("show('')")
    print('PASS multi-widget dock (add, 4 new clock styles, remove)')

    # Legacy vertical tabs, collapsed folder, focus, search
    page.evaluate("""() => {
      receive({data:{init:true,options:{verticalTabs:true},history:[],groups:[]}});
      receive({data:{id:1,tabs:[
        {id:1,url:"",title:"Luma",groupId:"g1"},
        {id:2,url:"",title:"test",groupId:""},
        {id:3,url:"",title:"hidden",groupId:"g1"}],
        groups:[{name:"Folder",id:"g1",color:"#ff0000",collapsed:true}]}});
    }""")
    expect(page.locator('.vtab.selected')).to_have_text('Luma')
    expect(page.locator('.vtab[data-id="3"]')).to_have_count(0)
    group = page.locator('.vgroupHead')
    expect(group).to_have_attribute('aria-expanded', 'false')
    group.press('Space')
    assert page.evaluate("sent.some(m => m.cmd === 'groupToggle' && m.arg === 'g1')")
    tab = page.locator('.vtab[data-id="2"]')
    tab.press('Enter')
    assert page.evaluate("sent.some(m => m.cmd === 'select' && m.arg === 2)")
    page.evaluate("renderVerticalTabs()")
    expect(tab).to_be_focused()
    page.evaluate("vtabsQuery = 'zzzz'; renderVerticalTabs()")
    expect(page.locator('#vtabsList')).to_have_text('Ничего не найдено')
    print('PASS collapsed folder, selected tab, Space, Enter, focus and empty search')

    # Pointer drag-and-drop in VERTICAL mode: reorder + drop into folder
    page.evaluate("""() => {
      sent.length = 0;
      vtabsQuery = '';
      receive({data:{id:1,tabs:[
        {id:1,url:"",title:"First",groupId:""},
        {id:2,url:"",title:"Second",groupId:""},
        {id:3,url:"",title:"InFolder",groupId:"g1"}],
        groups:[{name:"Work",id:"g1",color:"#5ea8ff",collapsed:false}]}});
    }""")
    t1 = page.locator('.vtab[data-id="1"]').bounding_box()
    t2 = page.locator('.vtab[data-id="2"]').bounding_box()
    page.mouse.move(t1['x'] + t1['width']/2, t1['y'] + t1['height']/2)
    page.mouse.down()
    page.mouse.move(t2['x'] + t2['width']/2, t2['y'] + t2['height']*0.8, steps=6)
    page.mouse.up()
    assert page.evaluate("sent.some(m => m.cmd === 'moveTab' && m.arg.tabId === 1 && m.arg.targetId === 2 && m.arg.position === 'after')"), page.evaluate("sent")

    gh = page.locator('.vgroupHead').bounding_box()
    page.mouse.move(t2['x'] + t2['width']/2, t2['y'] + t2['height']/2)
    page.mouse.down()
    page.mouse.move(gh['x'] + gh['width']/2, gh['y'] + gh['height']/2, steps=6)
    page.mouse.up()
    assert page.evaluate("sent.some(m => m.cmd === 'moveTab' && m.arg.tabId === 2 && m.arg.groupId === 'g1')"), page.evaluate("sent")
    print('PASS vertical pointer drag reorder & drop into folder')

    # Pointer drag-and-drop in HORIZONTAL mode: reorder left/right + drop into folder pill
    page.evaluate("""() => {
      sent.length = 0;
      p.verticalTabs = false;
      applyLayoutPrefs();
      redraw();
    }""")
    page.wait_for_timeout(350)
    ht1 = page.locator('#tab1').bounding_box()
    ht2 = page.locator('#tab2').bounding_box()
    page.mouse.move(ht1['x'] + ht1['width']/2, ht1['y'] + ht1['height']/2)
    page.mouse.down()
    page.mouse.move(ht2['x'] + ht2['width']*0.8, ht2['y'] + ht2['height']/2, steps=6)
    page.mouse.up()
    assert page.evaluate("sent.some(m => m.cmd === 'moveTab' && m.arg.tabId === 1 && m.arg.targetId === 2 && m.arg.position === 'after')"), page.evaluate("sent")

    pill = page.locator('.hGroupPill').first.bounding_box()
    page.mouse.move(ht2['x'] + ht2['width']/2, ht2['y'] + ht2['height']/2)
    page.mouse.down()
    page.mouse.move(pill['x'] + pill['width']/2, pill['y'] + pill['height']/2, steps=6)
    page.mouse.up()
    assert page.evaluate("sent.some(m => m.cmd === 'moveTab' && m.arg.tabId === 2 && m.arg.groupId === 'g1')"), page.evaluate("sent")
    print('PASS horizontal pointer drag reorder & drop into folder pill')

    # Incognito check
    page.evaluate("action('incognito');action('account')")
    assert page.evaluate("sent.some(m=>m.cmd==='incognito') && sent.some(m=>m.cmd==='account')")
    page.reload()
    page.evaluate("""() => {
      receive({data:{init:true,incognito:true,options:{},history:[],groups:[]}});
      receive({data:{id:1,tabs:[{id:1,url:"",title:"Luma",groupId:""}],groups:[]}});
    }""")
    expect(page.get_by_text('◐ Инкогнито', exact=True)).to_be_visible()
    page.evaluate("action('menu')")
    expect(page.locator('#accountBtn')).to_be_hidden()
    expect(page.locator('.menuitem[data-go=account]')).to_have_count(0)

    # Default browser setting check
    page.evaluate("action('settings')")
    page.locator('[data-go="setDefaultBrowser"]').click()
    assert page.evaluate("sent.some(m => m.cmd === 'setDefaultBrowser')")
    page.evaluate("receive({data:{defaultBrowser:true}})")
    expect(page.get_by_text('Luma Browser — браузер по умолчанию', exact=True)).to_be_visible()
    print('PASS default browser button and live status update')

    assert not errors, errors
    print('PASS private window command, badge and hidden sync')
    browser.close()
