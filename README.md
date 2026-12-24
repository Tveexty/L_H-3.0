<div align="center">

<a href="docs/patch_notes/PATCH_NOTES_2.2.0.md"><img src="docs/patch_notes/assets/winter-horizon-2.2.0.png" width="100%" alt="❄️ Luma OS 2.2.0 — Winter Horizon (2027)" /></a>

# ❄️ Luma OS 2.2.0 — Winter Horizon

**Настольная оболочка для Windows 10 и 11 · Новогоднее обновление 2027 · `LumaCore-RS 4.0`**

Единая экосистема: зимнее оформление и Dynamic Island 2.0, **Luma Store 1.0** и **Luma Browser 3.0** для Windows / Android / Android TV, сервер аккаунтов **Luma Account 1.0**, **Widget Studio**, **Face ID v3**, **Cut Studio**, **Broadcast Studio** и мост **Luma Connect Android**.

[**Скачать**](#download)　·　[**Патч-ноут 2.2.0**](docs/patch_notes/PATCH_NOTES_2.2.0.md)　·　[**Релиз v2.2.0**](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.2.0)　·　[**Первый запуск**](#start)　·　[**Сборка**](#build)　·　[**Планы 2.2–3.0**](ROADMAP.md)　·　[**Архив**](docs/ARCHIVE.md)

</div>

<a id="download"></a>
## 📥 Скачать все приложения `2.2.0` (Winter Horizon)

| Приложение / Пакет | Платформа | Версия | Размер | Прямая ссылка |
| :--- | :--- | :---: | :---: | :--- |
| **👑 Luma OS 2.2.0 Pro** *(права UAC)* | Windows 10/11 x64 | `2.2.0` | `56.1 МиБ` | [**LumaOS_2.2.0_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Pro.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.0_Pro.exe) |
| **⬇️ Luma OS 2.2.0 Base** *(без UAC)* | Windows 10/11 x64 | `2.2.0` | `56.1 МиБ` | [**LumaOS_2.2.0_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaOS_2.2.0_Base.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.0_Base.exe) |
| **🛍️ Luma Store** | Windows x64 | `1.0.0` | `49.8 МиБ` | [**LumaStore.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore.exe) |
| **🛍️ Luma Store** | Android 9+ | `1.0.0` | `41 КиБ` | [**LumaStore_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_Android.apk) |
| **🛍️ Luma Store** | Android TV / Google TV | `1.0.0` | `41 КиБ` | [**LumaStore_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_TV.apk) |
| **🌐 Luma Browser 3.0** | Windows x64 | `3.0.0` | `54.4 МиБ` | [**LumaBrowser.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser.exe) |
| **🌐 Luma Browser 3.0** | Android 9+ | `3.0.0` | `41 КиБ` | [**LumaBrowser_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_Android.apk) |
| **🌐 Luma Browser 3.0** | Android TV / Google TV | `3.0.0` | `41 КиБ` | [**LumaBrowser_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_TV.apk) |
| **📲 Luma Connect** | Android 7.0+ | `2.0.6` | `52.5 КиБ` | [**LumaConnect_H26.12.11.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.11.apk) · [настройка](LumaConnect_Android/README.md) |
| **👤 Luma Account 1.0** *(Luma ID)* | Python 3.11+ / SQLite | `1.0` | Сервер | [Инструкция развёртывания](services/account/README.md) |

**Что выбрать?** Для обычной работы скачайте **Luma OS 2.2.0 Base** (без окна UAC). Для глубоких системных настроек Windows — **Pro**. Если нужны только отдельные приложения без оболочки — ставьте **Luma Store 1.0** или **Luma Browser 3.0** для Windows / Android / Android TV. Контрольные суммы всех 8 сборок — в [`builds/2.2.0/SHA256SUMS`](builds/2.2.0/SHA256SUMS).

| Архив | Ссылки |
| :--- | :--- |
| **2.1.2** · Предыдущая стабильная | [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.2_Base.exe) · [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.2_Pro.exe) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_2.1.2.md) |
| **H26.12.13** · Архив бета-канала | [Base](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Base.exe) · [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Pro.exe) · [Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.13.md) |

<a id="studio"></a>
## Главное в **2.2.0 — Winter Horizon** *(258 изменений)*

- **🎄 Новогоднее оформление 2027:** обои «Сияние» и «Полярная ночь», снег `0–100%`, праздничная подсветка панели задач и Dynamic Island, обратный отсчёт до 2027 года, новогодние заставка блокировки и сцены в студиях (автопериод: `1 декабря 2026 – 15 января 2027`).
- **🏝️ Dynamic Island 2.0:** увеличенный музыкальный баннер с настоящей обложкой (и передачей в нативный Rust-оверлей поверх сторонних окон), размытый фон, анимированная волна, автосворачивание через `4.2 с` и очищенные от надписей Beta настройки.
- **🛍️ Luma Store 1.0 & 👤 Luma Account 1.0:** три самостоятельных магазина (Windows, Android, Android TV) с каталогом **ECDSA P-256**, очередью загрузок HTTP Range и офлайн-кэшем + сервер учётных записей Luma ID (SQLite, коды подтверждения, 2FA TOTP, QR-привязка ТВ, синхронизация закладок и библиотеки).
- **🌐 Luma Browser 3.0:** настоящее окно инкогнито (`Ctrl+Shift+N`, WebView2 InPrivate), вертикальные и горизонтальные вкладки, папки с поиском и перетаскиванием, расширения (`.zip`/`.crx`), AdBlock Pro + Element Zapper, менеджер Cookie, переводчик до 1 000 блоков, а также самостоятельные клиенты для **Android 9+** и **Android TV** (с пультом с телефона).
- **🤖 Luma AI & 🔐 Face ID v3:** интеграция **Ollama** (потоковые ответы, зрение до 8 МиБ, приватный чат, озвучивание), локальное распознавание лица (68 ориентиров, 128-мерный шаблон под DPAPI) и заставки блокировки («Север», «Заря», «Графит»).
- **📲 Luma Connect & 🔔 Центр уведомлений:** TLS-отпечаток, 8-значный код, очередь до 12 файлов, scrcpy, звонки, быстрые ответы SMS с подтверждением телефона и строгая приватность при блокировке.
- **✨ Widget Studio, 🎬 Cut Studio, 🔴 Broadcast Studio:** виджеты по русскому описанию (`Alt+J`), реальный покадровый экспорт FFmpeg (`720p–4K`, `24–120 FPS`, Whisper + Ollama + MediaPipe + ComfyUI), запись и эфир RTMP/RTMPS/SRT с исправленной синхронизацией звука и видео.

<p align="center">
  <img src="docs/patch_notes/assets/H26.12.13-cut.png" width="100%" alt="Зимняя сцена в Luma Cut Studio" />
</p>

[**Читать полный список из 258 изменений →**](docs/patch_notes/PATCH_NOTES_2.2.0.md)　·　[**Дорожная карта 2.2–3.0**](ROADMAP.md)　·　[Проверка H26.12.13](docs/AUDIT_H26.12.13.md)

Для вывода видео в Cut Studio и Broadcast Studio установите [FFmpeg](https://ffmpeg.org/download.html) с нужными кодеками и добавьте папку с `ffmpeg.exe` в `PATH`.

<a id="start"></a>
## Первый запуск

1. Проверьте наличие [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Запустите одну редакцию Luma OS. Переустанавливать Windows не нужно.
2. Для подключения телефона откройте **Luma Connect → Подключение → Начать сопряжение**. ПК и телефон должны находиться в одной локальной сети.
3. В Android-клиенте введите IP компьютера и восьмизначный код. Сверьте отпечатки TLS на обоих экранах и подтвердите соединение.
4. На телефоне нажмите **Уведомления на ПК**, предоставьте системный доступ и вернитесь в Luma Connect. Выберите приложения. Быстрые ответы включаются отдельно.
5. Для Luma ID разверните свой сервер из [`services/account/README.md`](services/account/README.md) и укажите его адрес на каждом устройстве.

> [!IMPORTANT]
> Стабильная и тестовая сборки используют общий профиль. Перед сменой версии закройте Luma OS и скопируйте `%APPDATA%\LumaOS`. EXE-файлы не подписаны Authenticode.

<details>
<summary><strong>Возможности рабочего стола и горячие клавиши</strong></summary>

| Что нужно | Где найти |
| --- | --- |
| Запустить приложение или найти файл | «Пуск» и поиск по **Alt + Пробел** |
| Новое окно инкогнито (Luma Browser 3.0) | **Ctrl + Shift + N** |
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

Исходники и сборки Luma OS 2.2.0 находятся в `main` (и ветке каталога `release/2.2` — **не удаляйте** её, так как опубликованные клиенты проверяют `products/catalog.json`). Интерфейс написан на React и TypeScript, системные службы на Go, запуском управляет LumaCore-RS на Rust, отдельные клиенты Windows — на C# / `.NET 10`, мобильные и TV клиенты — на Android Java.

Подробные команды сборки всех продуктов, подписания каталога и запуска тестов собраны в [`products/BUILD.md`](products/BUILD.md) и [`services/account/README.md`](services/account/README.md).

<div align="center">

[Журнал изменений](CHANGELOG.md)　·　[Старые сборки](docs/ARCHIVE.md)　·　[Дорожная карта 2.2–3.0](ROADMAP.md)　·　[Сообщить об ошибке](https://github.com/Tveexty/L_H-3.0/issues)

</div>
