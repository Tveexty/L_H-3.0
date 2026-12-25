<div align="center">

<a href="docs/patch_notes/PATCH_NOTES_2.2.3.md"><img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/store-windows.png" width="100%" alt="✨ Luma OS 2.2.3 — Luma Store 1.4.0, Browser 3.4.0 и Luma ID" /></a>

# ✨ Luma OS 2.2.3 — Horizon

**Настольная оболочка для Windows 10 и 11 · `LumaCore-RS 4.0`**

Единая экосистема: **Luma OS `2.2.3`** (`Base` / `Pro`, профиль с **Luma ID SSO**, фото-аватаром и обновлённым OTA «Основная / Бета»), **Luma Store `1.4.0`** (широкая раскладка ПК, новая иконка, кольцо загрузки на иконке, 14 `.luma`-дополнений, фикс связи с ОС) и **Luma Browser `3.4.0`** (кнопка «Сделать браузером по умолчанию», 8 тем, мульти-виджеты) для **Windows / Android / Android TV**, а также **Luma ID `1.0.1`** (Android · 2FA TOTP, QR-вход, устройства).

[**Скачать**](#download)　·　[**Патч-ноут 2.2.3**](docs/patch_notes/PATCH_NOTES_2.2.3.md)　·　[**Релиз v2.2.3**](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.2.3)　·　[**Первый запуск**](#start)　·　[**Сборка**](#build)　·　[**Планы 2.2–3.0**](ROADMAP.md)　·　[**Архив**](docs/ARCHIVE.md)

</div>

<a id="download"></a>
## 📥 Скачать все приложения (ПК · Android · Android TV)

| Приложение / Пакет | Платформа | Версия | Размер | Прямая ссылка |
| :--- | :--- | :---: | :---: | :--- |
| **👑 Luma OS 2.2.3 Pro** *(права UAC)* | Windows 10/11 x64 | `2.2.3` | `55.91 МиБ` | [**LumaOS_2.2.3_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.3/LumaOS_2.2.3_Pro.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.3_Pro.exe) |
| **⬇️ Luma OS 2.2.3 Base** *(без UAC)* | Windows 10/11 x64 | `2.2.3` | `55.91 МиБ` | [**LumaOS_2.2.3_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.3/LumaOS_2.2.3_Base.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.3_Base.exe) |
| **🛍️ Luma Store 1.4.0** *(новое)* | Windows x64 | `1.4.0` | `49.87 МиБ` | [**LumaStore.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaStore.exe) |
| **🛍️ Luma Store 1.4.0** *(новое)* | Android 9+ | `1.4.0` | `181.7 КиБ` | [**LumaStore_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore_Android.apk) |
| **🛍️ Luma Store 1.4.0** *(новое)* | Android TV / Google TV | `1.4.0` | `181.7 КиБ` | [**LumaStore_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore_TV.apk) |
| **🌐 Luma Browser 3.4.0** *(новое)* | Windows x64 | `3.4.0` | `53.70 МиБ` | [**LumaBrowser.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe) |
| **🌐 Luma Browser 3.4.0** *(новое)* | Android 9+ | `3.4.0` | `1.63 МиБ` | [**LumaBrowser_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser_Android.apk) |
| **🌐 Luma Browser 3.4.0** *(новое)* | Android TV / Google TV | `3.4.0` | `1.63 МиБ` | [**LumaBrowser_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser_TV.apk) |
| **🛡️ Luma ID 1.0.1** *(новое)* | Android 9+ | `1.0.1` | `181.7 КиБ` | [**LumaID_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/id-1.0.1/LumaID_Android.apk) |
| **📲 Luma Connect** | Android 7.0+ | `2.0.6` | `52.5 КиБ` | [**LumaConnect_H26.12.11.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.11.apk) · [настройка](LumaConnect_Android/README.md) |
| **👤 Luma Account** *(Luma ID)* | Python 3.11+ / SQLite | `1.0+` | Сервер | [Инструкция (Resend HTTPS / Gmail SMTP)](services/account/README.md) |

**Что выбрать?** Для обычной работы скачайте **Luma OS 2.2.3 Base** (без окна UAC). Для расширенных системных настроек Windows — **Pro**. Все 5 APK (`Luma ID 1.0.1`, `Luma Store 1.4.0`, `Luma Browser 3.4.0`) подписаны единым ключом для автоматического SSO. Контрольные суммы: [`builds/2.2.3/SHA256SUMS`](builds/2.2.3/SHA256SUMS), [`builds/store-1.4.0/SHA256SUMS`](builds/store-1.4.0/SHA256SUMS), [`builds/browser-3.4.0/SHA256SUMS`](builds/browser-3.4.0/SHA256SUMS) и [`builds/id-1.0.1/SHA256SUMS`](builds/id-1.0.1/SHA256SUMS).

| Архив | Ссылки (включая Store и Browser для ПК / Android / TV) |
| :--- | :--- |
| **Ecosystem 1.3.0** · Предыдущая экосистема | ID 1.0.0: [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/id-1.0.0/LumaID_Android.apk) · Store 1.3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_TV.apk) · Browser 3.3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_ECOSYSTEM_1.3.0.md) |
| **2.2.2** · 14 подписанных `.luma`-дополнений | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.2/LumaOS_2.2.2_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.2/LumaOS_2.2.2_Base.exe) · [SHA-256](builds/2.2.2/SHA256SUMS) · Каталог `.luma` в `builds/2.2.2/apps/` |
| **Store 1.2 + Browser 3.2** · Архив отдельных обновлений | Store 1.2: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_TV.apk) · Browser 3.2: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_TV.apk) · [Store 1.2.0](docs/patch_notes/PATCH_NOTES_STORE_1.2.0.md) · [Browser 3.2.0](docs/patch_notes/PATCH_NOTES_BROWSER_3.2.0.md) |
| **2.2.1** · Комплект браузера `3.1.0` | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Base.exe) · Store 1.1: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_TV.apk) · Browser 3.1: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.2.1.md) |
| **2.2.0** · Winter Horizon | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Base.exe) · Store 1.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_TV.apk) · Browser 3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.2.0.md) |
| **H26.12.13** · Архив бета-канала | [Base](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Base.exe) · [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Pro.exe) · [Browser H26.12.10](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.13.md) |

<a id="studio"></a>
## Главное в **2.2.3**, **Luma Store `1.4.0`**, **Luma Browser `3.4.0`** и **Luma ID `1.0.1`**

- **🛍️ Luma Store 1.4.0 (Windows · Android · Android TV):** исправлена ошибка связи с Luma OS `2.2.2+` (`shell_port.json`, перебор `49216..49240`, `Connection: close`, `X-Luma-Token` и нативная проверка ECDSA P-256 при закрытой ОС); широкая раскладка на ПК; новая эмблема; единые состояния **«Установить / Открыть / Обновить / Удалить»** без слова «Скачать»; анимированное кольцо прогресса загрузки прямо вокруг иконки приложения; **14 подписанных `.luma`-дополнений** + динамический каталог [`products/store_catalog.json`](products/store_catalog.json).
- **🌐 Luma Browser 3.4.0 (Windows · Android · Android TV):** кнопка **«Сделать браузером по умолчанию»** (`LumaBrowserHTML` + `ms-settings:defaultapps` на Windows и `RoleManager.ROLE_BROWSER` на Android) с живым обновлением статуса, 8 оригинальных тем, мульти-виджеты (до 6 одновременно), Drag&Drop вкладок в папки, инкогнито `Ctrl+Shift+N`, Chrome Mobile-стиль и SSO Luma ID.
- **💻 Luma OS 2.2.3 (`LumaCore-RS 4.0`):** вход и регистрация **Luma ID** прямо в разделе **«Профиль Luma OS»**, общая круглая фото-аватарка в Настройках, меню «Пуск», Store, Browser и Android (общий DPAPI SSO), полностью перерисованный **«Обновления и откат»** (одна кнопка «Проверить обновления», переключатель **«Основная ветка» / «Бета-ветка»**, чистый вывод заметок релиза без HTML, сворачиваемый откат).
- **🛡️ Luma ID 1.0.1 (Android) & новый вход везде:** обновлённый стеклянный экран с вкладками `Вход / Регистрация / Сброс`, индикатором надёжности пароля, выбором фото профиля на шаге 2 регистрации, карточкой QR-входа, живым 2FA-аутентификатором **RFC 6238 TOTP** и управлением подключёнными устройствами.

<p align="center">
  <img src="products/views/luma-id-auth.png" width="49%" alt="Обновлённый вход и QR-авторизация Luma ID" />
  <img src="products/views/store-tv.png" width="49%" alt="Luma Store 1.4.0 — Android TV" />
</p>

[**Читать полный патч-ноут 2.2.3 →**](docs/patch_notes/PATCH_NOTES_2.2.3.md)　·　[**Патч-ноут экосистемы 1.3.0**](docs/patch_notes/PATCH_NOTES_ECOSYSTEM_1.3.0.md)　·　[**Список 258 изменений 2.2.0**](docs/patch_notes/PATCH_NOTES_2.2.0.md)　·　[**Дорожная карта 2.2–3.0**](ROADMAP.md)

Для вывода видео в Cut Studio и Broadcast Studio установите [FFmpeg](https://ffmpeg.org/download.html) с нужными кодеками и добавьте папку с `ffmpeg.exe` в `PATH`.

<a id="start"></a>
## Первый запуск

1. Проверьте наличие [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Запустите одну редакцию Luma OS (`Base` или `Pro`). Переустанавливать Windows не нужно.
2. Откройте **Настройки → Профиль Luma OS**, чтобы войти в **Luma ID** (или отсканировать QR-код с телефона) и загрузить фото-аватар — он автоматически появится в меню «Пуск», **Luma Store** и **Luma Browser**.
3. В **Luma Browser 3.4.0** перейдите в **Настройки → Браузер по умолчанию**, чтобы открывать ссылки из других программ прямо в Luma Browser.
4. Для подключения телефона откройте **Luma Connect → Подключение → Начать сопряжение**, введите IP ПК и восьмизначный код в Android-клиенте и сверьте отпечатки TLS.

> [!IMPORTANT]
> Стабильная и тестовая сборки используют общий профиль. Перед сменой версии закройте Luma OS и скопируйте `%APPDATA%\LumaOS`. EXE-файлы не подписаны Authenticode.

<a id="build"></a>
## Для разработчиков

Исходники и сборки Luma OS `2.2.3` находятся в `main` (ветка каталога `release/2.2` сохранена — **не удаляйте** её, так как опубликованные клиенты и 14 `.luma`-дополнений ссылаются на `products/catalog.json`, `products/windows.json` и `builds/2.2.2/*`). Интерфейс написан на React и TypeScript, системные службы на Go, запуском управляет `LumaCore-RS` на Rust, отдельные клиенты Windows — на C# / `.NET 10`, мобильные и TV-клиенты — на Android Java.

Подробные команды сборки всех продуктов, подписания каталога и запуска тестов собраны в [`products/BUILD.md`](products/BUILD.md) и [`services/account/README.md`](services/account/README.md).

<div align="center">

[Журнал изменений](CHANGELOG.md)　·　[Старые сборки](docs/ARCHIVE.md)　·　[Дорожная карта 2.2–3.0](ROADMAP.md)　·　[Сообщить об ошибке](https://github.com/Tveexty/L_H-3.0/issues)

</div>
