"""Run Luma Browser's UI in Chromium with a local stand-in for the WebView2 host."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import shutil, sys
from urllib.parse import urlsplit

ui = Path(__file__).resolve().parents[1] / 'browser/ui'
html = (ui / 'index.html').read_text()
styles = '\n'.join((ui / (n + '.css')).read_text() for n in 'ui style chrome sites design widgets features'.split())
scripts = '\n;\n'.join((ui / (n + '.js')).read_text() for n in 'ui chrome sites design widgets features style'.split())
host = """window.sent = [];
window.chrome.webview = {
  postMessage: message => window.sent.push(message),
  addEventListener: (_, callback) => window.receive = callback
};"""
html = html.replace('/* luma-styles */', styles).replace('<!-- luma-code -->', f'<script>{host}{scripts}</script>')

with sync_playwright() as pl:
    browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page()
    def serve(r):
        path = ui/Path(urlsplit(r.request.url).path).name
        if r.request.resource_type == 'document':
            return r.fulfill(body=html, content_type='text/html')
        if path.suffix in ('.jpg','.ttf') and path.exists():
            return r.fulfill(path=path)
        r.abort()
    page.route('**/*', serve)
    page.goto('http://localhost/')
    if '--views' in sys.argv:
        page.evaluate("""() => {
          receive({data:{init:true,options:{scene:'aurora'},history:[],groups:[]}});
          receive({data:{id:1,tabs:[{id:1,url:"",title:"Luma",groupId:""}],groups:[]}});
        }""")
        page.evaluate('artReady')
        page.evaluate('document.fonts.ready')
        page.screenshot(path=ui.parents[1]/'products/views/browser-windows.png', animations='disabled')
        page.reload()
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
    page.evaluate("action('incognito');action('account')")
    assert page.evaluate("sent.some(m=>m.cmd==='incognito') && sent.some(m=>m.cmd==='account')")
    page.reload()
    page.evaluate("""() => {
      receive({data:{init:true,incognito:true,options:{},history:[],groups:[]}});
      receive({data:{id:1,tabs:[{id:1,url:"",title:"Luma",groupId:""}],groups:[]}});
    }""")
    expect(page.get_by_text('◐ Инкогнито', exact=True)).to_be_visible()
    page.evaluate("action('menu')")
    expect(page.locator('[data-go=account]')).to_have_count(0)
    print('PASS private window command, badge and hidden sync')
    browser.close()
