<div align="center">

<a href="docs/patch_notes/PATCH_NOTES_2.2.1.md"><img src="docs/patch_notes/assets/winter-horizon-2.2.0.png" width="100%" alt="❄️ Luma OS 2.2.1 — Winter Horizon (Browser 3.1, Store 1.1 & Luma ID)" /></a>

# ❄️ Luma OS 2.2.1 — Winter Horizon

**Настольная оболочка для Windows 10 и 11 · Новогоднее обновление 2027 · `LumaCore-RS 4.0`**

Единая экосистема: **Luma ID 1.0** (Android · 2FA TOTP, QR-вход, устройства), **Luma Browser 3.3** и **Luma Store 1.3** для Windows / Android / Android TV с автоматическим **SSO**, фото-аватарами и динамическим каталогом без обновления магазина, сервер аккаунтов **Luma Account** (`account.luma-os.download`, Resend HTTPS + Gmail SMTP), зимнее оформление и Dynamic Island 2.0, **Widget Studio**, **Face ID v3**, **Cut Studio**, **Broadcast Studio** и мост **Luma Connect Android**.

[**Скачать**](#download)　·　[**Патч-ноут экосистемы 1.3**](docs/patch_notes/PATCH_NOTES_ECOSYSTEM_1.3.0.md)　·　[**Патч-ноут ОС 2.2.1**](docs/patch_notes/PATCH_NOTES_2.2.1.md)　·　[**Релиз v2.2.1**](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.2.1)　·　[**Первый запуск**](#start)　·　[**Сборка**](#build)　·　[**Планы 2.2–3.0**](ROADMAP.md)　·　[**Архив**](docs/ARCHIVE.md)

</div>

<a id="download"></a>
## 📥 Скачать все приложения (ПК · Android · Android TV)

| Приложение / Пакет | Платформа | Версия | Размер | Прямая ссылка |
| :--- | :--- | :---: | :---: | :--- |
| **👑 Luma OS 2.2.1 Pro** *(права UAC)* | Windows 10/11 x64 | `2.2.1` | `56.4 МиБ` | [**LumaOS_2.2.1_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Pro.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.1_Pro.exe) |
| **⬇️ Luma OS 2.2.1 Base** *(без UAC)* | Windows 10/11 x64 | `2.2.1` | `56.4 МиБ` | [**LumaOS_2.2.1_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Base.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.1_Base.exe) |
| **🛡️ Luma ID 1.0** *(новое)* | Android 9+ | `1.0.0` | `173.7 КиБ` | [**LumaID_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/id-1.0.0/LumaID_Android.apk) |
| **🛍️ Luma Store 1.3** *(новое)* | Windows x64 | `1.3.0` | `49.90 МиБ` | [**LumaStore.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaStore.exe) |
| **🛍️ Luma Store 1.3** *(новое)* | Android 9+ | `1.3.0` | `173.7 КиБ` | [**LumaStore_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_Android.apk) |
| **🛍️ Luma Store 1.3** *(новое)* | Android TV / Google TV | `1.3.0` | `173.7 КиБ` | [**LumaStore_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_TV.apk) |
| **🌐 Luma Browser 3.3** *(новое)* | Windows x64 | `3.3.0` | `53.66 МиБ` | [**LumaBrowser.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe) |
| **🌐 Luma Browser 3.3** *(новое)* | Android 9+ | `3.3.0` | `1.62 МиБ` | [**LumaBrowser_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_Android.apk) |
| **🌐 Luma Browser 3.3** *(новое)* | Android TV / Google TV | `3.3.0` | `1.62 МиБ` | [**LumaBrowser_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_TV.apk) |
| **📲 Luma Connect** | Android 7.0+ | `2.0.6` | `52.5 КиБ` | [**LumaConnect_H26.12.11.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.11.apk) · [настройка](LumaConnect_Android/README.md) |
| **👤 Luma Account** *(Luma ID)* | Python 3.11+ / SQLite | `1.0+` | Сервер | [Инструкция (Resend HTTPS / Gmail SMTP)](services/account/README.md) |

**Что выбрать?** Для обычной работы скачайте **Luma OS 2.2.1 Base** (без окна UAC). Для глубоких системных настроек Windows — **Pro**. Автономный комплект экосистемы (**Luma ID `1.0.0`**, **Luma Store `1.3.0`**, **Luma Browser `3.3.0`** — [патч-ноут](docs/patch_notes/PATCH_NOTES_ECOSYSTEM_1.3.0.md)): все 5 APK подписаны единым ключом для автоматического SSO. Контрольные суммы: [`builds/id-1.0.0/SHA256SUMS`](builds/id-1.0.0/SHA256SUMS), [`builds/store-1.3.0/SHA256SUMS`](builds/store-1.3.0/SHA256SUMS), [`builds/browser-3.3.0/SHA256SUMS`](builds/browser-3.3.0/SHA256SUMS) и [`builds/2.2.1/SHA256SUMS`](builds/2.2.1/SHA256SUMS).

| Архив | Ссылки (включая Store и Browser для ПК / Android / TV) |
| :--- | :--- |
| **Store 1.2 + Browser 3.2** · Архив отдельных обновлений | Store 1.2: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_TV.apk) · Browser 3.2: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_TV.apk) · [Store 1.2.0](docs/patch_notes/PATCH_NOTES_STORE_1.2.0.md) · [Browser 3.2.0](docs/patch_notes/PATCH_NOTES_BROWSER_3.2.0.md) |
| **2.2.1** · Комплект браузера `3.1.0` | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Base.exe) · Store 1.1: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_TV.apk) · Browser 3.1: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.2.1.md) |
| **2.2.0** · Предыдущая стабильная | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Base.exe) · Store 1.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_TV.apk) · Browser 3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.2.0.md) |
| **2.1.2** · Архив `2.1_Horizon` | [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.2_Base.exe) · [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.2_Pro.exe) · [Browser 2.2.0 (патч-ноут)](docs/patch_notes/PATCH_NOTES_BROWSER_2.2.0.md) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.1.2.md) |
| **H26.12.13** · Архив бета-канала | [Base](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Base.exe) · [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Pro.exe) · [Browser H26.12.10](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.13.md) |

<a id="studio"></a>
## Главное в **2.2.1 — Winter Horizon**, **Luma ID `1.0.0`**, **Luma Store `1.3.0`** и **Luma Browser `3.3.0`**

- **🛡️ Luma ID 1.0.0 (Android) & SSO везде:** новое приложение `os.luma.id` с профилем, фото-аватаром, живым 2FA-аутентификатором **RFC 6238 TOTP**, управлением подключёнными устройствами и камерой **QR-сканера** (`luma://pair`). Единый вход **SSO** на одном устройстве (DPAPI на Windows и `SsoProvider` с общей подписью на Android / TV) + универсальный **QR-вход** и **фото-аватары** во всех браузерах и магазинах.
- **🛍️ Luma Store 1.3.0 (Windows · Android · Android TV):** динамический каталог [`products/store_catalog.json`](products/store_catalog.json) — добавляйте любые `.exe`/`.apk` через [`scripts/add-store-app.py`](scripts/add-store-app.py) и они сразу появляются в магазине без обновления самого Store; автодобавление в «Библиотеку», кнопка «Открыть», проверка обновлений и проверка SHA-256.
- **🌐 Luma Browser 3.3.0 (Windows · Android · Android TV):** автоматический SSO, круглый фото-аватар в панели инструментов и меню (скрыт в инкогнито), QR-вход и сканер, 8 новых оригинальных тем, мульти-виджеты на ПК (до 6 одновременно, 9 типов, 10 стилей часов), Drag&Drop вкладок в папки и Chrome Mobile-стиль на Android.
- **👤 Luma Account (`account.luma-os.download`):** сервер Luma ID преднастроен в Browser, Store и Luma ID, хранит фото-аватары `avatar_image` в SQLite, поддерживает отключение 2FA, отправку кодов через **Resend HTTPS** (`port 443`) и **Gmail SMTP `465 → 587`**.
- **🎄 Новогоднее оформление 2027 & Dynamic Island 2.0:** обои «Сияние» и «Полярная ночь», снег `0–100%`, праздничная подсветка, отсчёт до 2027 года, увеличенный музыкальный баннер с настоящей обложкой и передачей в нативный Rust-оверлей поверх окон.
- **🤖 Luma AI, 🔐 Face ID v3, 📲 Luma Connect & студии:** интеграция **Ollama**, локальное распознавание лица (68 ориентиров + DPAPI), защищённый мост Android (TLS, очередь 12 файлов, scrcpy), **Widget Studio** (`Alt+J`), **Cut Studio** (FFmpeg `720p–4K`, `24–120 FPS`, Whisper, MediaPipe, ComfyUI) и **Broadcast Studio** (RTMP/RTMPS/SRT).

<p align="center">
  <img src="products/views/browser-windows.png" width="49%" alt="Luma Browser 3.2.0 — Windows" />
  <img src="products/views/browser-tv.png" width="49%" alt="Luma Browser 3.2.0 — Android TV" />
</p>

[**Читать полный патч-ноут 2.2.1 →**](docs/patch_notes/PATCH_NOTES_2.2.1.md)　·　[**Список 258 изменений 2.2.0**](docs/patch_notes/PATCH_NOTES_2.2.0.md)　·　[**Дорожная карта 2.2–3.0**](ROADMAP.md)　·　[Проверка H26.12.13](docs/AUDIT_H26.12.13.md)

Для вывода видео в Cut Studio и Broadcast Studio установите [FFmpeg](https://ffmpeg.org/download.html) с нужными кодеками и добавьте папку с `ffmpeg.exe` в `PATH`.

<a id="start"></a>
## Первый запуск

1. Проверьте наличие [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Запустите одну редакцию Luma OS. Переустанавливать Windows не нужно.
2. Для подключения телефона откройте **Luma Connect → Подключение → Начать сопряжение**. ПК и телефон должны находиться в одной локальной сети.
3. В Android-клиенте введите IP компьютера и восьмизначный код. Сверьте отпечатки TLS на обоих экранах и подтвердите соединение.
4. На телефоне нажмите **Уведомления на ПК**, предоставьте системный доступ и вернитесь в Luma Connect. Выберите приложения. Быстрые ответы включаются отдельно.
5. В **Luma Browser 3.1** и **Luma Store 1.1** уже задан сервер `https://account.luma-os.download`. Чтобы использовать собственный сервер Luma ID, разверните его по [`services/account/README.md`](services/account/README.md) и укажите адрес в разделе **«Сервер Luma ID»**.

> [!IMPORTANT]
> Стабильная и тестовая сборки используют общий профиль. Перед сменой версии закройте Luma OS и скопируйте `%APPDATA%\LumaOS`. EXE-файлы не подписаны Authenticode.

<details>
<summary><strong>Возможности рабочего стола и горячие клавиши</strong></summary>

| Что нужно | Где найти |
| :--- | --- |
| Запустить приложение или найти файл | «Пуск» и поиск по **Alt + Пробел** |
| Новое окно инкогнито (Luma Browser 3.1) | **Ctrl + Shift + N** |
| Перейти в полноэкранный режим | **F11** |
| Закрепить панель задач | Контекстное меню панели → отключить автоскрытие |
| Открыть монтаж и трансляции | **Alt + Shift + C** и **Alt + Shift + B** |
| Создать виджет | **Alt + J** или Luma AI → Виджет |
| Настроить таймер блокировки | **Alt + Shift + L** |
| Сделать заметку на снимке экрана | Luma Notes & Canvas |
| Посмотреть сообщения телефона | **Alt + N** или Luma Connect → Экран и Связь → Сообщения |
| Открыть дорожную карту 2.2–3.0 | Настройки → О системе → Дорожная карта |
| Вернуть системную панель Windows | Настройки → Оболочка Windows или **Ctrl + Alt + Shift + W** в работающей оболочке |

</details>

<a id="build"></a>
## Для разработчиков

Исходники и сборки Luma OS `2.2.1` находятся в `main` (и ветке каталога `release/2.2` — **не удаляйте** её, так как опубликованные клиенты проверяют `products/catalog.json` и `builds/2.2.1/*`). Интерфейс написан на React и TypeScript, системные службы на Go, запуском управляет LumaCore-RS на Rust, отдельные клиенты Windows — на C# / `.NET 10`, мобильные и TV клиенты — на Android Java.

Подробные команды сборки всех продуктов, подписания каталога и запуска тестов собраны в [`products/BUILD.md`](products/BUILD.md) и [`services/account/README.md`](services/account/README.md).

<div align="center">

[Журнал изменений](CHANGELOG.md)　·　[Старые сборки](docs/ARCHIVE.md)　·　[Дорожная карта 2.2–3.0](ROADMAP.md)　·　[Сообщить об ошибке](https://github.com/Tveexty/L_H-3.0/issues)

</div>
