#!/usr/bin/env python3
"""Zero-update catalog manager for Luma Store 1.3.0+.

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
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'products' / 'store_catalog.json'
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
    }


def build_defaults():
    items = [
        {
            'id': 'luma_id',
            'name': 'Luma ID',
            'version': '1.0.0',
            'category': 'Безопасность',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'os.luma.id',
            'icon': 'shield',
            'accent': '#5b4ef0',
            'headline': 'Ваш единый вход и 2FA',
            'description': 'Центр безопасности Luma ID для Android: единый вход на всех устройствах, живой 2FA-аутентификатор (TOTP), сканер QR-кодов для входа на ПК/ТВ, фото-аватар и управление подключёнными устройствами.',
            'image': 'products/views/luma-id-android.png',
            'requirements': 'Android 9+ · Камера для QR',
            **file_meta('builds/id-1.0.0/LumaID_Android.apk'),
        },
        {
            'id': 'browser',
            'name': 'Luma Browser',
            'version': '3.3.0',
            'category': 'Интернет',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'globe',
            'accent': '#5b8dff',
            'headline': 'Интернет на ваших устройствах',
            'description': 'Luma Browser 3.3.0 для Windows: 8 оригинальных тем, мульти-виджеты (до 6 одновременно), Drag&Drop вкладок в папки, автоматический вход Luma ID SSO с фото-аватаром и вход по QR-коду.',
            'image': 'products/views/browser-windows.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/browser-3.3.0/LumaBrowser.exe'),
        },
        {
            'id': 'browser',
            'name': 'Luma Browser',
            'version': '3.3.0',
            'category': 'Интернет',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'os.luma.browser',
            'icon': 'globe',
            'accent': '#5b8dff',
            'headline': 'Интернет на ваших устройствах',
            'description': 'Luma Browser 3.3.0 для Android: интерфейс в стиле Chrome Mobile, 8 тем, Luma Shield, автоматический вход Luma ID SSO, фото-аватар в шапке и вход по QR-коду.',
            'image': 'products/views/browser-android.png',
            'requirements': 'Android 9+ · WebView',
            **file_meta('builds/browser-3.3.0/LumaBrowser_Android.apk'),
        },
        {
            'id': 'browser',
            'name': 'Luma Browser',
            'version': '3.3.0',
            'category': 'Интернет',
            'platform': 'tv',
            'channel': 'stable',
            'packageName': 'os.luma.browser.tv',
            'icon': 'globe',
            'accent': '#5b8dff',
            'headline': 'Интернет на вашем телевизоре',
            'description': 'Luma Browser 3.3.0 для Android TV / Google TV: 8 тем, навигация пультом, виртуальный курсор, вход по QR-коду с телефона, SSO и фото-аватар Luma ID.',
            'image': 'products/views/browser-tv.png',
            'requirements': 'Android TV 9+ · WebView',
            **file_meta('builds/browser-3.3.0/LumaBrowser_TV.apk'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.3.0',
            'category': 'Инструменты',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': 'Luma Store 1.3.0 для Windows: динамический каталог (новые приложения появляются мгновенно без обновления магазина), автодобавление в «Библиотеку», кнопка «Открыть», проверка обновлений, SSO и QR-вход.',
            'image': 'products/views/store-windows.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/store-1.3.0/LumaStore.exe'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.3.0',
            'category': 'Инструменты',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'os.luma.store',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': 'Luma Store 1.3.0 для Android: динамический каталог без обновления магазина, установка любых APK с проверкой SHA-256, автодобавление в «Библиотеку», кнопка «Открыть», SSO и QR-сканер.',
            'image': 'products/views/store-android.png',
            'requirements': 'Android 9+ · WebView',
            **file_meta('builds/store-1.3.0/LumaStore_Android.apk'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.3.0',
            'category': 'Инструменты',
            'platform': 'tv',
            'channel': 'stable',
            'packageName': 'os.luma.store.tv',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': 'Luma Store 1.3.0 для Android TV / Google TV: динамический каталог, вход по QR-коду с телефона, SSO, автодобавление в «Библиотеку», кнопка «Открыть» и проверка обновлений.',
            'image': 'products/views/store-tv.png',
            'requirements': 'Android TV 9+ · WebView',
            **file_meta('builds/store-1.3.0/LumaStore_TV.apk'),
        },
        {
            'id': 'connect',
            'name': 'Luma Connect',
            'version': '2.0.6',
            'category': 'Связь',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'com.lumaos.connect',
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
            'version': '2.2.1',
            'category': 'Система',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'desktop',
            'accent': '#3b82f6',
            'headline': 'Ваш рабочий стол',
            'description': 'Рабочий стол Luma OS 2.2.1 Winter Horizon (без окна UAC) с Dynamic Island 2.0, Widget Studio, Face ID v3 и LumaCore-RS 4.0.',
            'image': 'docs/assets/roadmap-2.2.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/2.2.1/LumaOS_2.2.1_Base.exe'),
        },
        {
            'id': 'ospro',
            'name': 'Luma OS Pro',
            'version': '2.2.1',
            'category': 'Система',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'sparkle',
            'accent': '#e85d99',
            'headline': 'Рабочий стол для профи',
            'description': 'Полная редакция Luma OS 2.2.1 Winter Horizon с правами UAC для расширенных системных настроек Windows и Dynamic Island 2.0.',
            'image': 'docs/assets/roadmap-2.2.png',
            'requirements': 'Windows 10/11 x64 · UAC · WebView2',
            **file_meta('builds/2.2.1/LumaOS_2.2.1_Pro.exe'),
        },
    ]
    return {'schema': 2, 'baseUrl': BASE_URL, 'packages': items}


def main():
    ap = argparse.ArgumentParser(description='Manage dynamic Luma Store catalog (products/store_catalog.json)')
    ap.add_argument('--rebuild-defaults', action='store_true')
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

    CATALOG.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
    print(f'Wrote {len(doc["packages"])} packages to {CATALOG.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
