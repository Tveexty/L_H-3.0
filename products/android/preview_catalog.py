"""Use the same verified APK identities for offline bundles and online updates."""
import json
import shutil
import sys
from pathlib import Path

from apkmeta import IDENTITIES, verify_preview

ROOT = Path(__file__).resolve().parents[2]


def entries(out, device, include_store=False):
    platform = 'tv' if device == 'TV' else 'android'
    catalog = json.loads((ROOT/'products/store_catalog.json').read_text())
    expected = {'browser', 'store'} if platform == 'tv' else set(IDENTITIES)
    if not include_store:
        expected.remove('store')
    for item in catalog['packages']:
        app = item['id'].removesuffix('_preview')
        if item['platform'] != platform or item['channel'] != 'stable' or app not in expected:
            continue
        expected.remove(app)
        item['id'] = app
        item.pop('blocks', None)
        if app in ('browser', 'luma_id', 'store'):
            src = out / item['file']
            item['name'] = item['name'].removesuffix(' Preview') + ' Preview'
            item['headline'] = {'browser': 'Интернет на ваших устройствах', 'luma_id': 'Ваш единый вход и 2FA',
                                'store': 'Все приложения Luma'}[app]
            item['description'] = {
                'browser': 'История, группы вкладок, продолжение работы и чтение без сети.',
                'luma_id': 'Облачный профиль и общее фото Luma ID.',
                'store': 'Подписанные обновления приложений Luma для этого устройства.',
            }[app]
        else:
            src = ROOT / item['path']
            if app == 'connect':
                item['name'] += ' (бета)'
        data = verify_preview(src, app, platform)
        if app in ('connect', 'office_suite', 'cut_studio', 'code_studio'):
            if any(item[k] != data[k] for k in ('packageName', 'file', 'version', 'hash', 'size')):
                raise ValueError(f'Catalog mismatch for {src}')
        item.update(data)
        item['path'] = src.resolve().relative_to(ROOT).as_posix() if include_store else src.name
        yield src, item
    if expected:
        raise ValueError(f'Missing {platform} packages: {expected}')


if __name__ == '__main__':
    out, assets, device = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    packages = []
    for src, item in entries(out, device):
        shutil.copyfile(src, assets/src.name)
        packages.append(item)
    (assets/'preview.json').write_text(json.dumps({'packages': packages}, ensure_ascii=False))
