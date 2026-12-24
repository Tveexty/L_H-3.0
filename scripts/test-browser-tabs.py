"""Run Luma Browser's UI in Chromium with a local stand-in for the WebView2 host."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import shutil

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
    page.route('**/*', lambda r: r.fulfill(body=html, content_type='text/html')
               if r.request.resource_type == 'document' else r.abort())
    page.goto('http://localhost/')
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
