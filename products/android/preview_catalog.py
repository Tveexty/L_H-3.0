"""Package the matching Preview APKs, independent of the public signing channel."""
import hashlib
import json
import shutil
import sys
from pathlib import Path

out, assets, device = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
platform = 'tv' if device == 'TV' else 'android'
catalog = json.loads(Path('products/store_catalog.json').read_text())
packages = []
for item in catalog['packages']:
    if item['platform'] != platform or item['channel'] != 'stable':
        continue
    if item['id'] in ('browser', 'luma_id'):
        is_id = item['id'] == 'luma_id'
        src = out / ('LumaID_Android.apk' if is_id else f'LumaBrowser_{device}.apk')
        item.update(version='1.5.0' if is_id else '3.5.0',
                    name=item['name']+' Preview',
                    description='Облачный профиль и общее фото Luma ID.' if is_id else
                    'История, группы вкладок, продолжение работы и чтение без сети.',
                    packageName=item['packageName'].replace('os.luma.', 'os.luma.preview.', 1))
    elif item['id'] in ('office_suite','cut_studio','code_studio'):
        src = Path(item['path'])
        if hashlib.sha256(src.read_bytes()).hexdigest() != item['hash']:
            raise ValueError('Mismatched editor APK '+src.name)
    elif item['id'] == 'connect':
        src = Path(item['path'])
        item['name'] += ' (бета)'
    else:
        continue
    shutil.copyfile(src, assets/src.name)
    data = src.read_bytes()
    item.pop('blocks', None)
    item.update(path=src.name, file=src.name, size=len(data), hash=hashlib.sha256(data).hexdigest())
    packages.append(item)
assert len(packages) == (1 if device=='TV' else 6)
(assets/'preview.json').write_text(json.dumps({'packages': packages},ensure_ascii=False))
