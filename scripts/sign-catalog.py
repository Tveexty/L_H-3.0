"""Sign the Store feed. The existing 2.2 clients only understand APK and EXE files."""
import base64
import hashlib
import json
import os
import sys
from pathlib import Path
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils

root = Path(__file__).resolve().parents[1]
key = serialization.load_pem_private_key(Path(os.environ['LUMA_CATALOG_KEY']).read_bytes(), password=None)
pub = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
trust = (root/'products/web/trust.txt').read_text().strip()
if base64.b64encode(pub).decode() != trust or trust not in (root/'products/web/app.js').read_text():
    raise ValueError('Signing key does not match client trust anchor')


def sign(name, packages):
    payload = json.dumps({'packages': packages}, ensure_ascii=False, separators=(',', ':')).encode()
    sig = key.sign(payload, ec.ECDSA(hashes.SHA256(), deterministic_signing=True))
    r, s = utils.decode_dss_signature(sig)
    envelope = dict(payload=base64.b64encode(payload).decode(),
                    signature=base64.b64encode(r.to_bytes(32,'big')+s.to_bytes(32,'big')).decode())
    (root/'products'/name).write_text(json.dumps(envelope,indent=2)+'\n')


def package(file, **attrs):
    return dict(**attrs, channel='stable', path=file.relative_to(root).as_posix(), file=file.name,
                size=file.stat().st_size, hash=hashlib.sha256(file.read_bytes()).hexdigest())


sys.path.insert(0, str(root/'products/android'))

if '--android-updates' in sys.argv:
    from preview_catalog import entries
    from apkmeta import check_upgrade
    out = Path(os.environ['LUMA_OUT_DIR']).resolve()
    if not out.is_relative_to(root/'builds'):
        raise ValueError('Use a versioned directory under builds/')
    updates = [item for device in ('Android', 'TV') for _, item in entries(out, device, include_store=True)]
    feed = root/'products/android-updates.json'
    if feed.exists() and os.environ.get('LUMA_ROTATE_KEYS') != '1':
        old = json.loads(base64.b64decode(json.loads(feed.read_text())['payload']))['packages']
        by_id = {(p['platform'], p['id']): p for p in updates}
        for prior in old:
            check_upgrade(prior, by_id[prior['platform'], prior['id']])
    sign(feed.name, updates)
    sys.exit(0)

if '--editors' in sys.argv:
    from apkmeta import verify_preview
    allowed = {'office_suite': 'os.luma.office', 'cut_studio': 'os.luma.cut', 'code_studio': 'os.luma.code'}
    editors = []
    for p in json.loads((root/'products/store_catalog.json').read_text())['packages']:
        if p['platform'] != 'android' or p['id'] not in allowed:
            continue
        file = (root / p['path']).resolve()
        if (not file.is_relative_to(root/'builds') or file.name != p['file'] or
                not file.name.endswith('.apk') or allowed[p['id']] != p['packageName'] or
                file.stat().st_size != p['size'] or hashlib.sha256(file.read_bytes()).hexdigest() != p['hash']):
            raise ValueError('Invalid editor artifact '+p['id'])
        info = verify_preview(file, p['id'], 'android')
        if info['version'] != p['version']:
            raise ValueError('Wrong editor version '+p['id'])
        editors.append(p)
    if len(editors) != len(allowed) or {p['id'] for p in editors} != set(allowed):
        raise ValueError('Incomplete mobile catalog')
    sign('editors.json', editors)
    sys.exit(0)

items = []
for name, version, description in [
    ('Browser','3.1.0','Собирайте вкладки в группы, выбирайте фон и поисковую систему, открывайте приватные окна и делитесь страницами через Luma ID.'),
    ('Store','1.1.0','Ищите приложения, сохраняйте их в библиотеку и получайте обновления из подписанного каталога Luma.'),
    ('OS','2.2.2','Рабочий стол Winter Horizon с Dynamic Island.')
]:
    targets = [('windows','.exe'),('android','_Android.apk'),('tv','_TV.apk')]
    if name=='OS':
        targets=[('windows','_2.2.2_Base.exe'),('windows','_2.2.2_Pro.exe')]
    for platform, suffix in targets:
        if '--apps' in sys.argv and (name!='Browser' or platform!='windows'):
            continue
        desktop_store = platform=='windows' and name=='Store'
        folder = '2.2.2' if desktop_store or name=='OS' else '2.2.1'
        file = root/'builds'/folder/('Luma'+name+suffix)
        edition = (' Pro' if 'Pro' in suffix else ' Base') if name=='OS' else ''
        preview = 'docs/assets/roadmap-2.2.png' if name=='OS' else f'products/views/{name.lower()}-{platform}.png'
        items.append(package(file, id=(name+edition.strip()).lower(), name='Luma '+name+edition,
            version='1.2.0' if desktop_store else version, description=description, platform=platform, image=preview,
            requirements={'windows':'Windows 10/11 x64 · WebView2','android':'Android 9+ · WebView','tv':'Android TV 9+ · WebView'}[platform]))

windows = [items[0]]
for app in json.loads((root/'products/addons.json').read_text()):
    file = root/'builds/2.2.2/apps'/f"{app['id']}-{app['version']}.luma"
    data = file.read_bytes()
    signature = utils.encode_dss_signature(int.from_bytes(data[:32],'big'),int.from_bytes(data[32:64],'big'))
    key.public_key().verify(signature, data[64:], ec.ECDSA(hashes.SHA256()))
    header = json.loads(data[64:].split(b'\n',1)[0])
    if header != dict(format=1, id=app['id'], version=app['version']):
        raise ValueError(file)
    app.pop('entry')
    app.pop('alias', None)
    windows.append(package(file, **app, platform='windows', kind='addon', requirements='Luma OS 2.2.2+'))
sign('windows.json', windows)
if '--apps' not in sys.argv:
    sign('catalog.json', items)
