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
UPDATED_AT = '2026-12-30'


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
            'description': 'Быстрый браузер Luma для Windows с группами вкладок, переносимой историей, 8 темами, встроенным блокировщиком рекламы, зашифрованной копией паролей и сохранением статей для чтения без сети.',
            'features': [
                'Синхронизация вкладок и истории между ПК, Android и Android TV',
                'Клиентское шифрование копии паролей с отдельной секретной фразой',
                '8 оригинальных тем, настраиваемые виджеты новой вкладки и перетаскивание вкладок',
                'Сохранение текста страниц для чтения без интернета',
            ],
            'whatsNew': 'Добавлена карточка с полным описанием возможностей и скриншотом интерфейса в Luma Store.',
            'updatedAt': UPDATED_AT,
            'image': 'products/views/browser-windows.png',
            'screenshots': ['products/views/browser-windows.png'],
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/browser-3.5.0/LumaBrowser.exe'),
        },
        {
            'id': 'store',
            'name': 'Luma Store',
            'version': '1.6.1',
            'category': 'Инструменты',
            'platform': 'windows',
            'channel': 'stable',
            'icon': 'store',
            'accent': '#14b89a',
            'headline': 'Все приложения Luma в одном центре',
            'description': 'Отдельный магазин и лаунчер экосистемы Luma для Windows. Создаёт собственную папку «Luma Store\\Apps» для всех загруженных файлов, проверяет подпись ECDSA P-256 и SHA-256, показывает галереи скриншотов и обновляет 14 самостоятельных программ без запуска Luma OS.',
            'features': [
                'Собственная папка загрузок «Luma Store\\Apps» с кнопкой «Открыть папку» в один клик',
                'Обновлённый центр аккаунта Luma ID с управлением устройствами, 2FA и QR-входом',
                'Автообновляемая витрина Hero, которая сразу выводит свежие обновления и скриншоты',
                'Полные описания, списки возможностей и галерея скриншотов для каждого приложения',
            ],
            'whatsNew': 'Создаёт папку «Luma Store\\Apps» для всех загрузок, обновлён дизайн профиля Luma ID, динамическая витрина обновлений и галереи скриншотов во всех карточках.',
            'updatedAt': UPDATED_AT,
            'image': 'products/views/store-windows.png',
            'screenshots': [
                'products/views/store-windows.png',
                'products/views/luma-id-auth.png',
            ],
            'requirements': 'Windows 10/11 x64 · WebView2',
            **file_meta('builds/store-1.6.1/LumaStore.exe'),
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
            'description': 'Мобильный клиент Luma Connect для Android: защищённое сопряжение с компьютером по TLS, передача файлов очередью до 12 штук, уведомления, звонки, ответы на SMS и просмотр экрана ПК.',
            'features': [
                'Защищённое подключение по TLS со сверкой отпечатков',
                'Очередь передачи файлов между телефоном и компьютером',
                'Синхронизация уведомлений, быстрые ответы на сообщения и управление звонками',
                'Просмотр и управление рабочим столом Windows с Android',
            ],
            'whatsNew': 'Добавлен скриншот интерфейса и подробное описание возможностей в каталоге.',
            'updatedAt': UPDATED_AT,
            'image': 'products/views/apps/connect20.png',
            'screenshots': ['products/views/apps/connect20.png'],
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
            'headline': 'Ваш рабочий стол Atmosphere',
            'description': 'Настольная оболочка Luma OS 2.3.1 Atmosphere на ядре LumaCore-RS 4.0 для повседневной работы без запроса прав администратора. Включает Dynamic Island 2.0, Luma Cloud, перенос настроек и встроенный магазин приложений.',
            'features': [
                'Обычный запуск без UAC поверх Windows 10 и 11',
                'Luma Cloud: хранение файлов, история версий, общие папки и ссылки',
                'Перенос рабочего стола, виджетов и оформления через Luma ID',
                'Встроенный магазин с 14 модулями и единый фото-аватар',
            ],
            'whatsNew': 'Добавлена галерея скриншотов рабочего стола Atmosphere и Luma Cloud.',
            'updatedAt': UPDATED_AT,
            'image': 'products/views/atmosphere-2.3.0.png',
            'screenshots': [
                'products/views/atmosphere-2.3.0.png',
                'products/views/cloud-1.5.png',
            ],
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
            'description': 'Расширенная редакция Luma OS 2.3.1 Atmosphere с запуском от имени администратора для глубокой интеграции с Windows. Включает облако Luma Cloud, перенос профиля, Dynamic Island 2.0 и магазин приложений.',
            'features': [
                'Запуск с правами администратора (UAC) для расширенных системных функций',
                'Luma Cloud с историей версий файлов, корзиной и общим доступом',
                'Синхронизация раскладки рабочего стола и тем через Luma ID',
                'Ядро LumaCore-RS 4.0 и поддержка 14 автономных программ',
            ],
            'whatsNew': 'Добавлена галерея скриншотов рабочего стола Atmosphere и Luma Cloud.',
            'updatedAt': UPDATED_AT,
            'image': 'products/views/atmosphere-2.3.0.png',
            'screenshots': [
                'products/views/atmosphere-2.3.0.png',
                'products/views/cloud-1.5.png',
            ],
            'requirements': 'Windows 10/11 x64 · UAC · WebView2',
            **file_meta('builds/2.3.1/LumaOS_2.3.1_Pro.exe'),
        },
    ]

    # Include all 14 signed .luma add-ons from products/addons.json
    if ADDONS.is_file():
        addons = json.loads(ADDONS.read_text())
        for addon in addons:
            rel_path = f"builds/2.2.2/apps/{addon['id']}-{addon['version']}.luma"
            entry = {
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
            }
            for opt in ('headline', 'features', 'whatsNew', 'updatedAt', 'image', 'screenshots'):
                if opt in addon:
                    entry[opt] = addon[opt]
            items.append(entry)

    mobile_specs = [
        (
            'office_suite', 'office', '1.6.3', 'OfficeSuite', 'Office Suite', 'document', '#475de9', 'Работа',
            'Документы, таблицы и слайды офлайн',
            'Полноценный офисный пакет для смартфонов и планшетов Android с нулевым списком разрешений (100% офлайн). Включает Word с многостраничной вёрсткой, таблицами, фигурами и правками, Excel с изменением размеров ячеек и 11 типами диаграмм, а также PowerPoint с мастером слайдов.',
            [
                '0 разрешений Android (uses-permission) — полная автономность и приватность',
                'Word: постраничный режим A4/A3, сноски, WordArt, ГОСТ-библиография и правки <w:ins>/<w:del>',
                'Excel: формулы Excel 365, динамические массивы, ресайз столбцов/строк и 11 типов диаграмм',
                'PowerPoint: живые миниатюры, инспектор объекта, таймлайн анимаций и экспорт PPTX/PDF',
            ],
            'Обновлена галерея скриншотов Android-интерфейса Word и Excel.',
            'products/views/office-word-1.6-android.png',
            [
                'products/views/office-word-1.6-android.png',
                'products/views/office-excel-1.6-android.png',
                'products/views/office-phone.png',
            ],
        ),
        (
            'cut_studio', 'cut', '1.6.4', 'CutStudio', 'Cut Studio', 'film', '#8653ef', 'Творчество',
            'Монтаж видео и HyperMotion на Android',
            'Профессиональный многодорожечный видеоредактор для Android с 52 шаблонами HyperMotion, 14 переходами, 22 анимациями текста, монотонной кривой тона, 16 траекториями камеры, 7 инструментами стилуса и экспортом MP4 до 4K через встроенный FFmpeg 8.0.1.',
            [
                'Многодорожечный таймлайн (V1 / V2 / M1 / ADJ / A1) с режимами Ripple / Roll / Slip',
                '52 шаблона HyperMotion, 14 переходов и 22 анимации текста с кириллицей',
                'Монотонная кривая тона с гистограммой, 16 пресетов камеры и 7 инструментов стилуса',
                'Встроенный FFmpeg 8.0.1 (4 ABI) и демо-проект «Закат» для мгновенного старта',
            ],
            'Исправлена компоновка инспектора клипа (кнопки и ползунки не наезжают друг на друга) и устранён сдвиг кадра вверх при нажатии Play.',
            'products/views/cut-tablet.png',
            [
                'products/views/cut-2.4-windows.png',
                'products/views/cut-tablet.png',
                'products/views/cut-phone.png',
            ],
        ),
        (
            'code_studio', 'code', '1.3.0', 'CodeStudio', 'Code Studio', 'code', '#037c97', 'Разработка',
            'Редактор кода и Git без сети',
            'Мобильная среда разработки для Android: работа с локальными папками, встроенный Git, терминал, разделение редактора, подсказки TypeScript и выполнение JavaScript, TypeScript и MicroPython полностью без интернета.',
            [
                'Работа с реальными проектами и папками Android через SAF',
                'Локальный Git, сравнение файлов и встроенный терминал',
                'Подсказки TypeScript и офлайн-запуск JS, TS и MicroPython',
                'Адаптивный режим для смартфонов и планшетов с внешней клавиатурой',
            ],
            'Добавлена галерея скриншотов планшетной и мобильной раскладки.',
            'products/views/code-tablet.png',
            [
                'products/views/code-tablet.png',
                'products/views/code-phone.png',
            ],
        ),
    ]
    for (
        app_id, package, version, name, title, icon, color, category,
        headline, description, features, whats_new, image, screenshots
    ) in mobile_specs:
        items.append(dict(
            id=app_id,
            name='Luma ' + title,
            version=version,
            platform='android',
            channel='stable',
            category=category,
            packageName='os.luma.' + package,
            icon=icon,
            accent=color,
            headline=headline,
            description=description,
            features=features,
            whatsNew=whats_new,
            updatedAt=UPDATED_AT,
            image=image,
            screenshots=screenshots,
            requirements='Android 9+ · актуальный Android System WebView',
            **file_meta(f'builds/mobile-{version}/Luma{name}_Android.apk'),
        ))

    # Older stores cannot change their package mapping via a client update.
    # Publish side-by-side installations with distinct library and Android IDs.
    # Do not offer 3.4 / 1.4 to installations signed by earlier publishers.
    # The legacy 2.2 signed feed remains independent of these Preview entries.
    feed = json.loads((ROOT/'products/android-updates.json').read_text())
    preview_media = {
        'browser': (
            'products/views/browser-android.png',
            ['products/views/browser-android.png', 'products/views/browser-tv.png'],
            [
                'Синхронизация истории, групп вкладок и чтение статей без сети',
                'Единый профиль Luma ID с фото-аватаром и защитой паролей',
                'Оптимизация под смартфоны и управление пультом на Android TV',
            ],
            'Обновлённая версия Preview с единой подписью и галереей скриншотов.',
        ),
        'luma_id': (
            'products/views/luma-id-android.png',
            ['products/views/luma-id-android.png', 'products/views/luma-id-auth.png'],
            [
                'Общий профиль, фото-аватар и мгновенный SSO на устройстве',
                'Встроенный 2FA-аутентификатор TOTP (RFC 6238)',
                'Подтверждение входа на ПК и ТВ через QR-код',
            ],
            'Новый дизайн профиля, улучшенный QR-вход и обновлённые скриншоты.',
        ),
        'store': (
            'products/views/store-android.png',
            ['products/views/store-android.png', 'products/views/store-tv.png'],
            [
                'Встроенные актуальные редакторы Office Suite 1.6.3 и Cut Studio 1.6.4 для офлайн-установки',
                'Автообновляемая витрина Hero и полные описания приложений со скриншотами',
                'Очередь установок Android и проверка подписей SHA-256',
            ],
            'Обновлён интерфейс Luma Store 1.6.1: переработанный профиль Luma ID, динамическая витрина обновлений и галереи скриншотов.',
        ),
    }
    preview = []
    for item in json.loads(base64.b64decode(feed['payload']))['packages']:
        if item['id'] not in ('browser', 'luma_id', 'store'):
            continue
        data = file_meta(item['path'])
        if item['hash'] != data['hash']:
            raise ValueError('Stale mobile feed: '+item['path'])
        item.update(data)
        base_id = item['id']
        img, shots, feats, wnew = preview_media[base_id]
        item['id'] = base_id + '_preview'
        item['headline'] = 'Установка рядом с прежней версией'
        item['description'] = (
            'Отдельная установка рядом с прежним приложением: локальные данные останутся на устройстве. '
            + item['description']
        )
        item['image'] = img
        item['screenshots'] = shots
        item['features'] = feats
        item['whatsNew'] = wnew
        item['updatedAt'] = UPDATED_AT
        preview.append(item)
    return {
        'schema': 2,
        'baseUrl': BASE_URL,
        'updatedAt': UPDATED_AT,
        'spotlight': ['cut_studio', 'store', 'office_suite', 'browser'],
        'packages': preview + items,
    }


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
    ap.add_argument('--headline', default='')
    ap.add_argument('--description', default='')
    ap.add_argument('--whats-new', default='')
    ap.add_argument('--updated-at', default='')
    ap.add_argument('--features', nargs='*', default=[])
    ap.add_argument('--requirements', default='')
    ap.add_argument('--package-name', default='')
    ap.add_argument('--icon', default='desktop')
    ap.add_argument('--accent', default='')
    ap.add_argument('--image', default='')
    ap.add_argument('--screenshots', nargs='*', default=[])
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
        if args.headline:
            entry['headline'] = args.headline
        if args.whats_new:
            entry['whatsNew'] = args.whats_new
        if args.updated_at:
            entry['updatedAt'] = args.updated_at
        if args.features:
            entry['features'] = args.features
        if args.package_name:
            entry['packageName'] = args.package_name
        if args.accent:
            entry['accent'] = args.accent
        if args.image:
            entry['image'] = args.image
        if args.screenshots:
            entry['screenshots'] = args.screenshots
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
