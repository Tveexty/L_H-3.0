"""Run actual isolated program renderers against the Go services without the shell."""
import os
import tempfile
import json
import shutil
import sys
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
os.chdir(root)
apps=json.loads(Path('products/addons.json').read_text())
with tempfile.TemporaryDirectory(dir=root/'build') as tmp, sync_playwright() as pw:
    home=Path(tmp)
    src=home/'program.go'
    src.write_text('''package main
import ("github.com/Tveexty/L_H-3.0/internal/core";"os")
func main(){if e:=core.RunStandalone(os.Args[1],os.DirFS(os.Args[2]));e!=nil{panic(e)}}
''')
    binary=home/'program'
    subprocess.run(['go','build','-buildvcs=false','-o',binary,src],check=True)
    env=dict(os.environ,HOME=tmp,XDG_CONFIG_HOME=tmp,XDG_CACHE_HOME=tmp,APPDATA=tmp,LOCALAPPDATA=tmp)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    errors=[]
    for app in apps:
        name=app['id']
        if sys.argv[1:] and name not in sys.argv[1:]:continue
        process=subprocess.Popen([binary,name,root/'build/desktop'/name/'web'],cwd=tmp,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
        try:
            url=process.stdout.readline().decode().strip()
            assert url,name
            page=browser.new_page(viewport={'width':1280,'height':790})
            page.set_default_timeout(6000)
            problems=[]
            page.on('pageerror',lambda e:problems.append(str(e)))
            page.on('response',lambda r:problems.append(str(r.status)+' '+urlsplit(r.url).path) if r.status>=400 else None)
            page.on('console',lambda c:problems.append(c.text[:175]) if c.type=='error' else None)
            page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).hostname=='127.0.0.1' else r.abort())
            page.goto(url)
            expect(page.locator('#app-header')).to_contain_text(app['name'])
            expect(page.locator('#workspace')).not_to_be_empty()
            page.wait_for_timeout(400)
            assert page.locator('#workspace [role=alert]').count()==0
            assert page.request.get(url.split('?')[0]+'api/kernel/status').status==403
            if name=='code_studio':
                area=page.locator('#workspace textarea').first
                area.fill('alpha\nbeta')
                area.press('Control+a')
                area.press('Tab')
                expect(area).to_have_value('  alpha\n  beta')
                area.press('Shift+Tab')
                expect(area).to_have_value('alpha\nbeta')
                area.press('Control+Slash')
                expect(area).to_have_value('// alpha\n// beta')
                area.press('Control+Slash')
                expect(area).to_have_value('alpha\nbeta')
            if name=='cut_studio':
                page.get_by_title('Следующий кадр (→)',exact=True).click()
                expect(page.locator('#workspace')).to_contain_text('0.017s')
                page.keyboard.press('ArrowLeft')
                expect(page.locator('#workspace')).to_contain_text('0.000s')
            if name=='calculator':
                for char in ['2','+','3','=']:
                    page.get_by_role('button',name=char,exact=True).first.click()
                expect(page.locator('#workspace')).to_contain_text('5')
                assert page.evaluate("async()=> (await fetch('/api/kernel/exec',{method:'POST'})).status")==404
                assert not [p for p in problems if '404' not in p],problems
                problems.clear()
            if name=='broadcast_studio':
                assert page.evaluate("async()=> (await (await fetch('/api/kernel/broadcast/recordings')).json()).ok")
                if os.environ.get('LUMA_RECORD_TEST'):
                    page.get_by_text('Начать запись',exact=True).click()
                    stop=page.get_by_text('Стоп (',exact=False).first
                    stop.wait_for(timeout=15000)
                    page.wait_for_timeout(2600)
                    stop.click()
                    expect(stop).not_to_be_visible(timeout=30000)
                    page.wait_for_timeout(500)
                    path=page.evaluate("""async()=> (await (await fetch('/api/kernel/broadcast/recordings')).json()).recordings[0].path""")
                    streams=subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,codec_name','-of','csv',path],text=True)
                    assert 'video' in streams and 'audio' in streams,streams
                    print('PASS FFmpeg',streams.strip())
            if name=='connect20':
                assert page.evaluate("""async()=> (await (await fetch('/LumaConnect_H26.12.11.apk')).blob()).size>50000""")
            if name=='notes_canvas':
                assert page.evaluate("async()=> (await fetch('/api/kernel/notes')).ok")
            if os.getenv('LUMA_SCREENSHOTS'):
                page.screenshot(path=Path(os.environ['LUMA_SCREENSHOTS'])/(name+'.png'))
            page.get_by_role('button',name='Сменить тему').click()
            page.reload()
            expect(page.locator('html')).not_to_have_class('dark')
            if problems:raise AssertionError(problems[:4])
            print('PASS',name,flush=True)
        except Exception as e:
            errors.append(name)
            print('FAIL',name,str(e)[:440],flush=True)
        finally:
            if url:page.close()
            process.communicate(b'x',timeout=20)
            if process.returncode:errors.append(name)
    browser.close()
    if errors:raise AssertionError(errors)
