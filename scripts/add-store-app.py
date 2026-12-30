#!/usr/bin/env python3
"""Zero-update catalog manager for Luma Store 1.4.0+.

Usage:
  # Rebuild products/store_catalog.json from the current ecosystem releases
  python3 scripts/add-store-app.py --rebuild-defaults

  # Add or update ANY app immediately (appears in Luma Store without updating Store!)
  python3 scripts/add-store-app.py \\
    --id my_app --name "My App" --version 1.0.0 \\
    --platform android --file builds/my_app/MyApp.apk \\
    --package-name com.example.myapp --category "Игры" \\
    --description "Описание приложения" --icon game --accent "#ff6b6b"
"""
import argparse
import base64
import sys
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'products' / 'store_catalog.json'
ADDONS = ROOT / 'products' / 'addons.json'
BASE_URL = 'https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/'


def file_meta(rel_path: str):
    p = ROOT / rel_path
    if not p.is_file():
        raise FileNotFoundError(f'Missing artifact: {p}')
    data = p.read_bytes()
    return {
        'path': rel_path.replace('\\', '/'),
        'file': p.name,
        'size': len(data),
        'hash': hashlib.sha256(data).hexdigest(),
        'blocks': [hashlib.sha256(data[i:i+65536]).hexdigest()
                   for i in range(0, len(data), 65536)],
    }


def build_defaults():
    items = [
        {
            'id': 'browser',
            'name': 'Luma Browser',
            'version': '3.5.0',
            'category': 'Интернет',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'globe',
            'accent': '#5b8dff',
            'headline': 'Интернет на ваших устройствах',
            'description': 'Синхронизация истории и групп вкладок, зашифрованная копия паролей и чтение без сети.',
            'image': 'products/views/browser-windows.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/browser-3.5.0/LumaBrowser.exe'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.6.0',
            'category': 'Инструменты',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': '14 самостоятельных программ для Windows. Обновлённый лаунчер, карусель витрины, исправленные карточки обновлений, проверка подписи и запуск без Luma OS.',
            'image': 'products/views/store-windows.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/store-1.6.0/LumaStore.exe'),
        },
        {
            'id': 'connect',
            'name': 'Luma Connect',
            'version': '2.0.6-beta',
            'category': 'Связь',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'com.lumaos.connect.beta',
            'icon': 'phone',
            'accent': '#0ea5e9',
            'headline': 'Связь телефона и ПК',
            'description': 'Мост Luma Connect для Android: защищённое подключение по TLS, передача файлов (до 12 в очереди), уведомления, звонки, SMS и управление экраном ПК.',
            'requirements': 'Android 7.0+',
            **file_meta('LumaConnect_Android/LumaConnect_H26.12.11.apk'),
        },
        {
            'id': 'osbase',
            'name': 'Luma OS Base',
            'version': '2.3.1',
            'category': 'Система',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'desktop',
            'accent': '#3b82f6',
            'headline': 'Ваш рабочий стол',
            'description': 'Atmosphere для повседневной работы. Облако и перенос профиля. Обычный запуск без UAC.',
            'image': 'products/views/atmosphere-2.3.0.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/2.3.1/LumaOS_2.3.1_Base.exe'),
        },
        {
            'id': 'ospro',
            'name': 'Luma OS Pro',
            'version': '2.3.1',
            'category': 'Система',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'sparkle',
            'accent': '#e85d99',
            'headline': 'Рабочий стол для профи',
            'description': 'Atmosphere с запросом прав администратора. Облако, перенос настроек и рабочего стола.',
            'image': 'products/views/atmosphere-2.3.0.png',
            'requirements': 'Windows 10/11 x64 · UAC · WebView2',
            **file_meta('builds/2.3.1/LumaOS_2.3.1_Pro.exe'),
        },
    ]

    # Include all 14 signed .luma add-ons from products/addons.json
    if ADDONS.is_file():
        addons = json.loads(ADDONS.read_text())
        for addon in addons:
            rel_path = f"builds/2.2.2/apps/{addon['id']}-{addon['version']}.luma"
            items.append({
                'id': addon['id'],
                'name': addon['name'],
                'version': addon['version'],
                'category': addon['category'],
                'platform': 'windows',
                'channel': 'stable',
                'kind': 'addon',
                'icon': addon.get('icon', 'box'),
                'description': addon.get('description', addon['name']),
                'requirements': 'Luma OS 2.2.2+',
                **file_meta(rel_path),
            })

    for app_id, package, version, name, title, icon, color, category, description in [
        ('office_suite','office','1.6.3','OfficeSuite','Office Suite','document','#475de9','Работа',
         'Полноценный офис 100% офлайн: Word с многостраничной вёрсткой, таблицами, фигурами и правками, Excel с изменением размеров ячеек и 11 типами диаграмм, PowerPoint с мастером слайдов. Экспорт DOCX, XLSX, PPTX и PDF.'),
        ('cut_studio','cut','1.6.3','CutStudio','Cut Studio','film','#8653ef','Творчество',
         'Многодорожечный видеоредактор с 52 шаблонами HyperMotion, 14 переходами, 22 анимациями текста, монотонной кривой контраста, 16 траекториями камеры, 7 инструментами стилуса и экспортом MP4 до 4K через FFmpeg.'),
        ('code_studio','code','1.3.0','CodeStudio','Code Studio','code','#037c97','Разработка',
         'Папки Android, локальный Git, терминал и разделение редактора. Подсказки TypeScript и запуск JS, TS и MicroPython без сети.'),
    ]:
        items.append(dict(id=app_id, name='Luma '+title, version=version,
                          platform='android', channel='stable', category=category,
                          packageName='os.luma.'+package, icon=icon, accent=color,
                          description=description, requirements='Android 9+ · актуальный Android System WebView',
                          **file_meta(f'builds/mobile-{version}/Luma{name}_Android.apk')))
    # Older stores cannot change their package mapping via a client update.
    # Publish side-by-side installations with distinct library and Android IDs.
    # Do not offer 3.4 / 1.4 to installations signed by earlier publishers.
    # The legacy 2.2 signed feed remains independent of these Preview entries.
    feed = json.loads((ROOT/'products/android-updates.json').read_text())
    preview = []
    for item in json.loads(base64.b64decode(feed['payload']))['packages']:
        if item['id'] not in ('browser', 'luma_id', 'store'):
            continue
        data = file_meta(item['path'])
        if item['hash'] != data['hash']:
            raise ValueError('Stale mobile feed: '+item['path'])
        item.update(data)
        item['id'] += '_preview'
        item['headline'] = 'Установка рядом с прежней версией'
        item['description'] = ('Отдельная установка. Прежняя версия и её локальные данные останутся '
                               'на устройстве. Войдите в Luma ID заново. ' + item['description'])
        preview.append(item)
    return {'schema': 2, 'baseUrl': BASE_URL, 'packages': preview + items}


def validate_android_changes(before, after, rotate_keys=False):
    sys.path.insert(0, str(ROOT/'products/android'))
    from apkmeta import metadata, check_upgrade
    existing = {(p['id'], p['platform'], p['channel']): p for p in before}
    for item in after:
        if item['platform'] not in ('android', 'tv'):
            continue
        prior = existing.get((item['id'], item['platform'], item['channel']))
        fields = ('packageName', 'file', 'hash', 'version', 'path', 'size')
        if prior and all(item.get(k) == prior.get(k) for k in fields):
            continue
        data = metadata(ROOT/item['path'])
        if any(item.get(k) != data[k] for k in fields if k != 'path'):
            raise ValueError('Wrong Android artifact: '+item['path'])
        if prior and not rotate_keys:
            old = metadata(ROOT/prior['path'])
            if old['hash'] != prior['hash']:
                raise ValueError('Previous APK overwritten: '+prior['path'])
            check_upgrade(old, data)


def main():
    ap = argparse.ArgumentParser(description='Manage dynamic Luma Store catalog (products/store_catalog.json)')
    ap.add_argument('--rebuild-defaults', action='store_true')
    ap.add_argument('--rotate-keys', action='store_true')
    ap.add_argument('--id')
    ap.add_argument('--name')
    ap.add_argument('--version')
    ap.add_argument('--platform', choices=['windows', 'android', 'tv'])
    ap.add_argument('--channel', choices=['stable', 'test'], default='stable')
    ap.add_argument('--category', default='Инструменты')
    ap.add_argument('--description', default='')
    ap.add_argument('--requirements', default='')
    ap.add_argument('--package-name', default='')
    ap.add_argument('--icon', default='desktop')
    ap.add_argument('--accent', default='')
    ap.add_argument('--image', default='')
    ap.add_argument('--file')
    args = ap.parse_args()

    if args.rebuild_defaults:
        doc = build_defaults()
    else:
        if not (args.id and args.name and args.version and args.platform and args.file):
            ap.error('--id, --name, --version, --platform, and --file are required (or use --rebuild-defaults)')
        doc = json.loads(CATALOG.read_text()) if CATALOG.exists() else {'schema': 2, 'baseUrl': BASE_URL, 'packages': []}
        rel = Path(args.file).resolve().relative_to(ROOT).as_posix()
        entry = {
            'id': args.id,
            'name': args.name,
            'version': args.version,
            'category': args.category,
            'platform': args.platform,
            'channel': args.channel,
            'description': args.description or args.name,
            'requirements': args.requirements or {'windows': 'Windows 10/11 x64', 'android': 'Android 9+', 'tv': 'Android TV 9+'}[args.platform],
            'icon': args.icon,
            **file_meta(rel),
        }
        if args.package_name:
            entry['packageName'] = args.package_name
        if args.accent:
            entry['accent'] = args.accent
        if args.image:
            entry['image'] = args.image
        pkgs = [
            p for p in doc.get('packages', [])
            if not (p['id'] == args.id and p['platform'] == args.platform and p['channel'] == args.channel)
        ]
        pkgs.append(entry)
        doc['packages'] = pkgs

    before = json.loads(CATALOG.read_text())['packages'] if CATALOG.exists() else []
    validate_android_changes(before, doc['packages'], rotate_keys=args.rotate_keys)
    CATALOG.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
    print(f'Wrote {len(doc["packages"])} packages to {CATALOG.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
