<div align="center">

<a href="docs/patch_notes/PATCH_NOTES_2.3.0.md"><img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/products/views/atmosphere-2.3.0.png" width="100%" alt="Luma OS 2.3.0 Atmosphere — Luma Cloud, Account 1.5, Browser 3.5 и Store 1.5" /></a>

# Luma OS 2.3.1 · Atmosphere

**Настольная оболочка для Windows 10 и 11**　·　LumaCore-RS 4.0

[**Скачать**](#download)　·　[Что нового в 2.3](docs/patch_notes/PATCH_NOTES_2.3.0.md)　·　[GitHub Release](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.3.0)　·　[Дорожная карта](ROADMAP.md)

</div>

Настройте рабочий стол, соберите приложения в библиотеку и перенесите профиль на другой ПК. С Luma ID можно открыть документы на телефоне и продолжить работу с вкладками в браузере на телевизоре.

<a id="download"></a>
## 📥 Скачать

| Для кого | Файл | Размер |
| :-- | :-- | --: |
| **Windows 10/11 x64** · обычный запуск | [Luma OS 2.3.1 Base](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/2.3.1/LumaOS_2.3.1_Base.exe) | 56,62 МиБ |
| **Windows 10/11 x64** · запуск с правами администратора | [Luma OS 2.3.1 Pro](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/2.3.1/LumaOS_2.3.1_Pro.exe) | 56,62 МиБ |
| Windows · отдельный магазин | [Luma Store 1.5.1](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/store-1.5.1/LumaStore.exe) | 50,19 МиБ |
| Windows · отдельный браузер | [Luma Browser 3.5.0](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/builds/browser-3.5.0/LumaBrowser.exe) | 53,80 МиБ |
| Android 9+ · **Preview** | [Store 1.5.3](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/android-preview-1.5.3/LumaStore_Android.apk) · [Browser 3.5.1](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/android-preview-1.5.3/LumaBrowser_Android.apk) · [Luma ID 1.5.1](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/android-preview-1.5.3/LumaID_Android.apk) | 3,03 · 1,65 · 0,34 МиБ |
| Android TV / Google TV 9+ · **Preview** | [Store TV 1.5.3](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/android-preview-1.5.3/LumaStore_TV.apk) · [Browser TV 3.5.1](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/android-preview-1.5.3/LumaBrowser_TV.apk) | 1,99 · 1,65 МиБ |
| Сервер для администратора · Python и SQLite | [Luma Account 1.5 для Bot-Hosting](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/builds/2.3.0/Luma-Account-1.5-Bot-Hosting.zip) | 80 КиБ |

**Приложения в Luma Store**

| Редактор | Windows 2.3.2 | Android |
|---|---|---|
| Office Suite | [EXE](builds/desktop/2.3.2/LumaOffice.exe) · вставка диапазонов и клавиши быстрого доступа | [APK 1.5.0](builds/mobile-1.5.0/LumaOfficeSuite_Android.apk) · шаблоны DOCX, поиск по 258 функциям XLSX, слайды с переходами и таймером |
| Cut Studio | [EXE](builds/desktop/2.3.2/LumaCutStudio.exe) · покадровая навигация, Ctrl+B для разреза | [APK 1.5.0](builds/mobile-1.5.0/LumaCutStudio_Android.apk) · адаптивный предпросмотр, 17 пресетов и цветокоррекция во время показа |
| Code Studio | [EXE](builds/desktop/2.3.2/LumaCodeStudio.exe) · отступы и комментарии для выделенных строк | [APK 1.3.0](builds/mobile-1.3.0/LumaCodeStudio_Android.apk) · TypeScript, MicroPython, терминал, локальный Git и сравнение файлов |

На Android откройте **Luma Store → Проверить обновления**. Для Office Suite и Cut Studio доступна версия 1.5.0. Если вы уже установили тестовую сборку 10500, повторная установка не требуется. [Возможности редакторов и ограничения совместимости](products/mobile/README.md).

На ПК откройте **Luma Store 1.5.1** или встроенный магазин Luma OS 2.3.1. Выберите программу и нажмите «Установить». Все 14 программ запускаются отдельно. Папка Apps нужна только для установки без сети. Для записи и экспорта видео на ПК нужен FFmpeg в PATH.

**Если Android сообщает о разных подписях**, сохраните прежние приложения. В обычном Store 1.4 нажмите **Проверить обновления**, найдите **Luma Store Preview** и нажмите **Установить**. Если карточка ещё не появилась, используйте ссылку из таблицы. В Store Preview выберите **Browser Preview**. При первом переходе войдите в Luma ID заново. Локальные данные останутся в прежних приложениях и автоматически не перенесутся.

Для следующих обновлений откройте **Store Preview → Проверить обновления → Обновить все**. Подтвердите каждую установку в Android. На телефоне доступны также [Office Suite, Cut Studio и Code Studio](products/mobile/README.md). Редакторы обновляются поверх своих предыдущих версий из Luma Store.

<p align="center"><img src="products/views/office-phone.png" width="29%" alt="Luma Office Suite на Android" />　<img src="products/views/cut-phone.png" width="29%" alt="Luma Cut Studio на Android" />　<img src="products/views/code-phone.png" width="29%" alt="Luma Code Studio на Android" /></p>

Контрольные суммы SHA-256　·　[Base и Pro](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/2.3.1/SHA256SUMS)　·　[Store для ПК](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/store-1.5.1/SHA256SUMS)　·　[EXE 2.3.2](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/desktop/2.3.2/SHA256SUMS)　·　[EXE 2.3.1](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/desktop/2.3.1/SHA256SUMS)　·　[Store Preview](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/android-preview-1.5.3/SHA256SUMS)　·　[Office и Cut 1.5.0](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/mobile-1.5.0/SHA256SUMS)　·　[Редакторы 1.3.0](https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/mobile-1.3.0/SHA256SUMS)

Архив SHA-256 версии 2.3.0　·　[Base, Pro и сервер](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/builds/2.3.0/SHA256SUMS)　·　[Browser](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/builds/browser-3.5.0/SHA256SUMS)　·　[Store](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/builds/store-1.5.0/SHA256SUMS)　·　[Все APK](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/builds/android-preview-1.5.0/SHA256SUMS)

**Для первого запуска** выберите Base. Для Pro понадобятся права администратора. На Android и Android TV начните со Store Preview. Приложения Preview устанавливаются рядом с прежними версиями. Войдите в тот же аккаунт заново.

> [!IMPORTANT]
> Для облачных функций нужен [сервер Luma Account 1.5](services/account/README.md). Серверный ZIP предназначен для администратора. Перед обновлением сохраните базу данных.

[Стабильные APK предыдущего выпуска](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.2.3)　·　[Luma Connect 2.0.6 beta для Android](https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/LumaConnect_Android/LumaConnect_H26.12.11.apk)

<a id="studio"></a>
## ✨ Что нового

| Продукт | Возможности |
| :-- | :-- |
| ☁️ **Luma Cloud** | Храните документы и фото. Возвращайте старые версии, открывайте общие папки и создавайте временные ссылки. |
| 👤 **Account 1.5** | Смените аватар один раз и восстановите рабочий стол после переустановки Windows. |
| 🌐 **Browser 3.5** | Переносите группы вкладок и историю, шифруйте копию паролей и сохраняйте текст страниц для чтения без сети. |
| 🛍️ **Store 1.5** | Восстанавливайте библиотеку, отправляйте установки на несколько устройств и закрепляйте версии приложений. |

<p align="center">
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/products/views/cloud-1.5.png" width="45%" alt="Файлы в Luma Cloud" />
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/v2.3.0/products/views/store-1.5-tv-preview.png" width="53%" alt="Store Preview на ТВ" />
</p>

[**Открыть полный патч-ноут 2.3.0 →**](docs/patch_notes/PATCH_NOTES_2.3.0.md)

<details>
<summary>Предыдущие версии и архивные пакеты</summary>

| Архив | Ссылки (включая Store и Browser для ПК / Android / TV) |
| :--- | :--- |
| **Ecosystem 1.3.0** · Предыдущая экосистема | ID 1.0.0: [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/id-1.0.0/LumaID_Android.apk) · Store 1.3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_TV.apk) · Browser 3.3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_ECOSYSTEM_1.3.0.md) |
| **2.2.2** · 14 подписанных `.luma`-дополнений | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.2/LumaOS_2.2.2_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.2/LumaOS_2.2.2_Base.exe) · [SHA-256](builds/2.2.2/SHA256SUMS) · Каталог `.luma` в `builds/2.2.2/apps/` |
| **Store 1.2 + Browser 3.2** · Архив отдельных обновлений | Store 1.2: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_TV.apk) · Browser 3.2: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_TV.apk) · [Store 1.2.0](docs/patch_notes/PATCH_NOTES_STORE_1.2.0.md) · [Browser 3.2.0](docs/patch_notes/PATCH_NOTES_BROWSER_3.2.0.md) |
| **2.2.1** · Комплект браузера `3.1.0` | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaOS_2.2.1_Base.exe) · Store 1.1: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_TV.apk) · Browser 3.1: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.2.1.md) |
| **2.2.0** · Winter Horizon | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Base.exe) · Store 1.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_TV.apk) · Browser 3.0: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser.exe) / [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_Android.apk) / [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_TV.apk) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.2.0.md) |
| **H26.12.13** · Архив бета-канала | [Base](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Base.exe) · [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Pro.exe) · [Browser H26.12.10](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.13.md) |

</details>

Для вывода видео в Cut Studio и Broadcast Studio установите [FFmpeg](https://ffmpeg.org/download.html) с нужными кодеками и добавьте папку с `ffmpeg.exe` в `PATH`.

<a id="start"></a>
## Первый запуск

1. Проверьте наличие [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Запустите одну редакцию Luma OS (`Base` или `Pro`). Переустанавливать Windows не нужно.
2. Откройте **Настройки → Профиль Luma OS**, чтобы войти в **Luma ID** (или отсканировать QR-код с телефона) и загрузить фото-аватар — он автоматически появится в меню «Пуск», **Luma Store** и **Luma Browser**.
3. В **Luma Browser 3.5.0** перейдите в **Настройки → Браузер по умолчанию**, чтобы открывать ссылки из других программ прямо в Luma Browser.
4. Для подключения телефона откройте **Luma Connect → Подключение → Начать сопряжение**, введите IP ПК и восьмизначный код в Android-клиенте и сверьте отпечатки TLS.

> [!IMPORTANT]
> Стабильная и тестовая сборки используют общий профиль. Перед сменой версии закройте Luma OS и скопируйте `%APPDATA%\LumaOS`. EXE-файлы не подписаны Authenticode.

<a id="build"></a>
## Для разработчиков

Исходники и сборки Luma OS `2.3.1` находятся в `main` (ветка каталога `release/2.2` сохранена — **не удаляйте** её, так как опубликованные клиенты и 14 `.luma`-дополнений ссылаются на `products/catalog.json`, `products/windows.json` и `builds/2.2.2/*`). Интерфейс написан на React и TypeScript, системные службы на Go, запуском управляет `LumaCore-RS` на Rust, отдельные клиенты Windows — на C# / `.NET 10`, мобильные и TV-клиенты — на Android Java.

Подробные команды сборки всех продуктов, подписания каталога и запуска тестов собраны в [`products/BUILD.md`](products/BUILD.md) и [`services/account/README.md`](services/account/README.md).

<div align="center">

[Журнал изменений](CHANGELOG.md)　·　[Старые сборки](docs/ARCHIVE.md)　·　[Дорожная карта 2.2–3.0](ROADMAP.md)　·　[Сообщить об ошибке](https://github.com/Tveexty/L_H-3.0/issues)

</div>
