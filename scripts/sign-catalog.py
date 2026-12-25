"""Build a detached ECDSA P-256 signature for the standalone package catalog."""
import base64
import hashlib
import json
import os
from pathlib import Path
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils

root = Path(__file__).resolve().parents[1]
key = serialization.load_pem_private_key(Path(os.environ['LUMA_CATALOG_KEY']).read_bytes(), password=None)
pub = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
trust = (root/'products/web/trust.txt').read_text().strip()
if base64.b64encode(pub).decode() != trust or trust not in (root/'products/web/app.js').read_text():
    raise ValueError('Signing key does not match client trust anchor')
items = []
for name, version, description in [
    ('Browser','3.1.0','Собирайте вкладки в группы, выбирайте фон и поисковую систему, открывайте приватные окна и делитесь страницами через Luma ID.'),
    ('Store','1.1.0','Ищите приложения, сохраняйте их в библиотеку и получайте обновления из подписанного каталога Luma.'),
    ('OS','2.2.1','Рабочий стол Winter Horizon с Dynamic Island.')
]:
    targets = [('windows','.exe'),('android','_Android.apk'),('tv','_TV.apk')]
    if name=='OS':
        targets=[('windows','_2.2.1_Base.exe'),('windows','_2.2.1_Pro.exe')]
    for platform, suffix in targets:
        file = root/'builds/2.2.1'/('Luma'+name+suffix)
        edition = (' Pro' if 'Pro' in suffix else ' Base') if name=='OS' else ''
        preview = 'docs/assets/roadmap-2.2.png' if name=='OS' else f'products/views/{name.lower()}-{platform}.png'
        items.append(dict(id=(name+edition.strip()).lower(), name='Luma '+name+edition, version=version,
            description=description, channel='stable', platform=platform, image=preview,
            requirements={'windows':'Windows 10/11 x64 · WebView2','android':'Android 9+ · WebView','tv':'Android TV 9+ · WebView'}[platform],
            path=file.relative_to(root).as_posix(), file=file.name, size=file.stat().st_size,
            hash=hashlib.sha256(file.read_bytes()).hexdigest()))
payload = json.dumps({'packages':items}, ensure_ascii=False, separators=(',',':')).encode()
r,s = utils.decode_dss_signature(key.sign(payload,ec.ECDSA(hashes.SHA256())))
envelope = dict(payload=base64.b64encode(payload).decode(),
                signature=base64.b64encode(r.to_bytes(32,'big')+s.to_bytes(32,'big')).decode())
(root/'products/catalog.json').write_text(json.dumps(envelope,indent=2)+'\n')
