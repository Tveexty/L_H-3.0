"""Build self-contained Windows programs and an independently signed desktop feed."""
import argparse
import base64
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
os.chdir(root)
apps = json.loads(Path('products/addons.json').read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--out', type=Path, default=Path('build/desktop-release'))
parser.add_argument('--sign',action='store_true',help='Sign EXEs and write the desktop catalog')
parser.add_argument('--ui-only',action='store_true')
parser.add_argument('ids',nargs='*')
options = parser.parse_args()
ids = set(options.ids or [a['id'] for a in apps])
if ids - {a['id'] for a in apps}:
    parser.error('Unknown application ID')
out = options.out.resolve()
(out/'Apps').mkdir(parents=True,exist_ok=True)
if options.sign:
    from cryptography.hazmat.primitives import hashes,serialization
    from cryptography.hazmat.primitives.asymmetric import ec,utils
    key = serialization.load_pem_private_key(Path(os.environ['LUMA_CATALOG_KEY']).read_bytes(),password=None)
    pub = key.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)
    if pub != base64.b64decode(Path('products/web/trust.txt').read_text()):
        raise RuntimeError('Publisher key does not match the Store')
    def signature(data):
        r,s = utils.decode_dss_signature(key.sign(data,ec.ECDSA(hashes.SHA256(),deterministic_signing=True)))
        return r.to_bytes(32,'big')+s.to_bytes(32,'big')

def encode(data):
    return json.dumps(data,separators=(',',':'),ensure_ascii=False).encode()

def write_icon(browser,folder):
    # ICO supports embedded PNGs. Render the actual product glyph at every shell size.
    sizes=(16,24,32,48,64,128,256)
    offset=6+len(sizes)*16
    header=struct.pack('<HHH',0,1,len(sizes))
    images=[]
    html=(folder/'icon.html').read_text()
    for size in sizes:
        page=browser.new_page(viewport={'width':256,'height':256},device_scale_factor=size/256)
        page.set_content(html)
        png=page.screenshot(omit_background=True)
        page.close()
        header+=struct.pack('<BBBBHHII',size%256,size%256,0,0,1,32,len(png),offset)
        images.append(png)
        offset+=len(png)
    (folder/'icon.ico').write_bytes(header+b''.join(images))
    (folder/'web/icon.png').write_bytes(images[-2])

def resource(folder,app):
    v=app['desktopVersion']
    manifest=Path('products/desktop/app.manifest').read_text().replace('APP_VERSION',v).replace('APP_ID',app['id'])
    (folder/'app.manifest').write_text(manifest)
    version=v.replace('.',',')+',0'
    rc=f'''#pragma code_page(65001)
1 24 "app.manifest"
1 ICON "icon.ico"
1 VERSIONINFO
FILEVERSION {version}
PRODUCTVERSION {version}
FILEOS 0x40004
FILETYPE 1
BEGIN
 BLOCK "StringFileInfo"
 BEGIN
  BLOCK "040904B0"
  BEGIN
   VALUE "FileDescription", "{app['name']}"
   VALUE "ProductName", "{app['name']}"
   VALUE "CompanyName", "Luma"
   VALUE "OriginalFilename", "{app['exe']}"
   VALUE "FileVersion", "{v}.0"
   VALUE "ProductVersion", "{v}.0"
  END
 END
 BLOCK "VarFileInfo"
 BEGIN
  VALUE "Translation", 0x409, 1200
 END
END
'''
    (folder/'app.rc').write_text(rc)
    subprocess.run([os.getenv('MINGW_WINDRES','x86_64-w64-mingw32-windres'),
        '--preprocessor='+os.getenv('MINGW_CC','x86_64-w64-mingw32-gcc-posix'),
        '--preprocessor-arg=-E','--preprocessor-arg=-xc','-i','app.rc','-O','coff',
        '-o','app_windows_amd64.syso'],cwd=folder,check=True)

subprocess.run(['node','scripts/desktop-ui.mjs',*options.ids],check=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    for app in apps:
        if app['id'] not in ids:continue
        folder=Path('build/desktop')/app['id']
        write_icon(browser,folder)
        (folder/'main.go').write_text(Path('products/desktop/main.go.in').read_text().replace('APP_ID',app['id']))
        if not options.ui_only:resource(folder,app)
    browser.close()
if options.ui_only:sys.exit(0)

packages=[]
for app in apps:
    app_id=app['id']
    version=app['desktopVersion']
    folder=Path('build/desktop')/app_id
    dest=out/'Apps'/app['exe']
    if app_id in ids:
        raw=folder/'unsigned.exe'
        subprocess.run(['go','build','-buildvcs=false','-trimpath','-ldflags=-s -w -H=windowsgui -buildid=','-o',str(raw),'./'+str(folder)],
                       env=dict(os.environ,GOOS='windows',GOARCH='amd64',CGO_ENABLED='0'),check=True)
        image=raw.read_bytes()
        if options.sign:
            # PE overlay: JSON + little-endian byte count + magic + P1363 signature.
            metadata=encode(dict(format=2,id=app_id,version=version))
            image+=metadata+struct.pack('<I',len(metadata))+b'LUMAEXE2'
            image+=signature(image)
        dest.write_bytes(image)
        print(dest.name,len(image),flush=True)
    if not options.sign or not dest.exists():continue
    image=dest.read_bytes()
    if image[-72:-64]!=b'LUMAEXE2' or signature(image[:-64])!=image[-64:]:
        raise ValueError('Unexpected signing key or damaged application '+app_id)
    length=int.from_bytes(image[-76:-72],'little')
    if json.loads(image[-76-length:-76])!=dict(format=2,id=app_id,version=version):
        raise ValueError('Rebuild '+app_id+' first')
    meta={k:app[k] for k in ('id','name','category','icon','description')}
    for opt in ('headline','features','whatsNew','updatedAt','image','screenshots'):
        if opt in app:meta[opt]=app[opt]
    packages.append(dict(**meta,version=version,platform='windows',channel='stable',kind='addon',
        standalone=True,file=dest.name,requirements='Windows 10/11 x64 · WebView2',
        path=f'builds/desktop/{version}/{dest.name}',size=len(image),hash=sha256(image).hexdigest(),
        blocks=[sha256(image[i:i+65536]).hexdigest() for i in range(0,len(image),65536)]))
if options.sign and len(packages)==len(apps):
    payload=encode(dict(packages=packages))
    envelope=dict(payload=base64.b64encode(payload).decode(),signature=base64.b64encode(signature(payload)).decode())
    (out/'desktop.json').write_bytes(encode(envelope)+b'\n')
    print('Signed catalog',out/'desktop.json')
