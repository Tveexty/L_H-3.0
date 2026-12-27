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
            'id': 'luma_id',
            'name': 'Luma ID',
            'version': '1.0.1',
            'category': 'Безопасность',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'os.luma.id',
            'icon': 'shield',
            'accent': '#14b89a',
            'headline': 'Ваш единый вход и 2FA',
            'description': 'Центр безопасности Luma ID 1.0.1 для Android: обновлённый экран входа и регистрации с выбором фото-аватара, живой 2FA-аутентификатор (TOTP), сканер QR-кодов для входа на ПК/ТВ и единый SSO со всеми приложениями.',
            'image': 'products/views/luma-id-android.png',
            'requirements': 'Android 9+ · Камера для QR',
            **file_meta('builds/id-1.0.1/LumaID_Android.apk'),
        },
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
            'id': 'browser',
            'name': 'Luma Browser',
            'version': '3.4.0',
            'category': 'Интернет',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'os.luma.browser',
            'icon': 'globe',
            'accent': '#5b8dff',
            'headline': 'Интернет на ваших устройствах',
            'description': 'Luma Browser 3.4.0 для Android: «Сделать браузером по умолчанию» (RoleManager), стиль Chrome Mobile, 8 тем, Luma Shield, автоматический вход Luma ID SSO и фото-аватар.',
            'image': 'products/views/browser-android.png',
            'requirements': 'Android 9+ · WebView',
            **file_meta('builds/browser-3.4.0/LumaBrowser_Android.apk'),
        },
        {
            'id': 'browser',
            'name': 'Luma Browser',
            'version': '3.4.0',
            'category': 'Интернет',
            'platform': 'tv',
            'channel': 'stable',
            'packageName': 'os.luma.browser.tv',
            'icon': 'globe',
            'accent': '#5b8dff',
            'headline': 'Интернет на вашем телевизоре',
            'description': 'Luma Browser 3.4.0 для Android TV / Google TV: 8 тем, навигация пультом, виртуальный курсор, вход по QR-коду с телефона, SSO и фото-аватар Luma ID.',
            'image': 'products/views/browser-tv.png',
            'requirements': 'Android TV 9+ · WebView',
            **file_meta('builds/browser-3.4.0/LumaBrowser_TV.apk'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.5.1',
            'category': 'Инструменты',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': '14 самостоятельных программ для Windows. Установка из сети или папки Apps, проверка подписи, восстановление и запуск без Luma OS.',
            'image': 'products/views/store-windows.png',
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/store-1.5.1/LumaStore.exe'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.4.0',
            'category': 'Инструменты',
            'platform': 'android',
            'channel': 'stable',
            'packageName': 'os.luma.store',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': 'Luma Store 1.4.0 для Android: новая иконка-эмблема, состояния «Установить / Открыть / Обновить / Удалить», анимированное кольцо прогресса, динамический каталог без обновления магазина и обновлённый Luma ID.',
            'image': 'products/views/store-android.png',
            'requirements': 'Android 9+ · WebView',
            **file_meta('builds/store-1.4.0/LumaStore_Android.apk'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.4.0',
            'category': 'Инструменты',
            'platform': 'tv',
            'channel': 'stable',
            'packageName': 'os.luma.store.tv',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma',
            'description': 'Luma Store 1.4.0 для Android TV / Google TV: новая иконка, обновлённый вход по QR-коду с телефона, SSO, динамический каталог и состояния «Установить / Открыть / Обновить».',
            'image': 'products/views/store-tv.png',
            'requirements': 'Android TV 9+ · WebView',
            **file_meta('builds/store-1.4.0/LumaStore_TV.apk'),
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

    for app_id, package, name, title, icon, color, category, description in [
        ('office_suite','office','OfficeSuite','Office Suite','document','#475de9','Работа',
         'Форматирование текста, фото и таблицы, книги с несколькими листами, формулы, диаграммы и слайды с заметками. DOCX, XLSX и PPTX.'),
        ('cut_studio','cut','CutStudio','Cut Studio','film','#8653ef','Творчество',
         'Монтаж клипов, фото поверх видео, титры, скорость и отдельная звуковая дорожка. Экспорт до 1080p в MP4 или WebM с учётом кодеков WebView.'),
        ('code_studio','code','CodeStudio','Code Studio','code','#037c97','Разработка',
         'Проводник, палитра команд, поиск по проекту, диагностика, импорт и экспорт ZIP. Предпросмотр HTML, CSS и JS с консолью.'),
    ]:
        items.append(dict(id=app_id, name='Luma '+title, version='1.1.0',
                          platform='android', channel='stable', category=category,
                          packageName='os.luma.'+package, icon=icon, accent=color,
                          description=description, requirements='Android 9+ · актуальный Android System WebView',
                          **file_meta('builds/mobile-1.1.0/Luma'+name+'_Android.apk')))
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
