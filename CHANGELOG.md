# Журнал изменений (Changelog) — Luma OS (`L_H-3.0`)

Единая навигация по всем версиям **Luma OS** с прямыми ссылками на подробные патч-ноуты (`docs/patch_notes/`) и сохранённые сборки для быстрого отката (`builds/`).

> [!TIP]
> **Быстрый откат на прошлую версию:** ни один прошлый `.exe` не был удалён. Все **76 исторических сборок** аккуратно разложены в папке [`builds/`](builds/) по веткам, бета-сборки канала `H26.12.x` хранятся в [`beta/`](beta/), а состояние репозитория перед обновлением `2.0` зафиксировано Git-тегом **`backup-pre-2.0`** (`v1.9`).

---

## Ветка `2.0.x` — **Horizon · LumaCore 3.0** *(Еженедельные стабильные релизы + Бета-канал `H26.12.x`)*

| Версия | Описание | Патч-ноут | Сборки |
| :--- | :--- | :---: | :--- |
| **2.0.5** *(Актуальная стабильная)* | **Бета-тест клиент `H26.12.x`** (переключение каналов в Настройках + `beta_manifest.json`), **полное отделение 21 встроенного приложения от ядра ОС** (`apps/<id>/` + выборочное пакетное обновление 1–3 модулей без смены версии ОС + `LumaModularAppHost`), **полное удаление старого Dynamic Island** (чистая база для переработки в Бета) и **возврат всех отчётов 2.0+** внутри системы | [PATCH_NOTES_2.0.5.md](docs/patch_notes/PATCH_NOTES_2.0.5.md) | [`LumaOS_2.0.5_Pro.exe`](LumaOS_2.0.5_Pro.exe) · [`LumaOS_2.0.5_Base.exe`](LumaOS_2.0.5_Base.exe) |
| **H26.12.6** *(Актуальная Beta)* | **💾 Вечное сохранение всех настроек + Новый дизайн плеера Dynamic Island 2.0 + Исправленные патч-ноуты:** 4-уровневая защита настроек при обновлениях и повторных входах (синхронная предзагрузка с диска до рендера React, живое зеркалирование 35+ ключей `luma_*`, постоянный профиль `--user-data-dir=%APPDATA%\LumaOS\ShellProfile`, по-ключевое слияние и анти-вайп защита `EternalStateStore`); обновлённый визуальный дизайн раскрытого плеера Dynamic Island 2.0 (веб + Rust Win32: полноэкранная обложка 404×228 с адаптивным градиентом, 5-полосный пастельный эквалайзер, чистая строка караоке без рамок, волнистый таймлайн проигранной части + точка + прямая линия и 5-кнопочная нижняя панель); полностью исправлены Патч-ноуты и вкладка «О системе» (компактные чипы версий, фильтры Бета/Стабильные, точный бейдж «УСТАНОВЛЕНА», удаление устаревших текстов 1.9/OXYGEN) | [PATCH_NOTES_H26.12.6.md](docs/patch_notes/PATCH_NOTES_H26.12.6.md) | [`Beta Pro`](beta/LumaOS_H26.12.6_Pro.exe) · [`Beta Base`](beta/LumaOS_H26.12.6_Base.exe) |
| **H26.12.5** *(Архив Beta)* | **🔋 Чистый интерфейс без ореолов + Bluetooth-менеджер в Панели управления + Отключаемое окно BT + Монитор батарей 2.4GHz/BT:** полностью удалены световые ореолы наведения в Dynamic Island 2.0 (веб + Rust Win32) и Настройках; добавлен полноценный менеджер Bluetooth прямо в Панель управления (Подключение / Отключение / Сопряжение / Забыть / Звук через Win32 `bthprops.cpl` + WinRT); добавлено отключение плавающего окна Bluetooth (крестик `×` + Настройки); убран блок Status Bar из настроек Dynamic Island; интегрирован **Монитор батарей беспроводных устройств** (по мотивам `Wireless-Device-Battery-Monitor` — 2.4GHz HID Logitech/Razer/SteelSeries/Ardor/Ajazz/IO/VXE/Scyrox + BT, 4 стиля значка, честное «Неизвестно», «Прежние показания», JSONL-графики 24ч/7д, режимы распознавания и обезличенная диагностика) | [PATCH_NOTES_H26.12.5.md](docs/patch_notes/PATCH_NOTES_H26.12.5.md) | [`Beta Pro`](beta/LumaOS_H26.12.5_Pro.exe) · [`Beta Base`](beta/LumaOS_H26.12.5_Base.exe) |
| **H26.12.4** *(Архив Beta)* | **🦀 Гибридное Rust-ядро `LumaCore-RS 4.0` + Полный аудит (все 6 разделов) + Dynamic Island 2.0:** главный `.exe` переписан на Rust (шлюз безопасности `X-Luma-Token` / `Origin` / `Host`, Watchdog подсистем и нативный интерактивный Win32-оверлей поверх всех приложений Windows), баннер активного трека, пословное караоке (`lrclib.net` + Enhanced LRC), новый стиль плеера «Живая волна» (60 FPS волна вместо линии), сверхплавная 4x пружинная физика, исправлены все 12 критических дыр безопасности, утечки памяти/GDI/Android 14–15, логические баги и удалено >13 МБ мусора | [PATCH_NOTES_H26.12.4.md](docs/patch_notes/PATCH_NOTES_H26.12.4.md) | [`Beta Pro`](beta/LumaOS_H26.12.4_Pro.exe) · [`Beta Base`](beta/LumaOS_H26.12.4_Base.exe) |
| **H26.12.3** *(Архив Beta)* | **🧪 Фикс видимости Dynamic Island 2.0 + Строка состояния + Музыка GSMTC:** исправлено ложное скрытие острова в полноэкранной Luma OS (`SHQueryUserNotificationState` + исключение окна/PID Luma OS), добавлены 3 режима верхней строки состояния (**Всегда видна / При наведении / Всегда скрыта**) и внедрён единый постоянный WinRT SMTC-наблюдатель (1.2с, `<0.05%` ЦП) с поддержкой плееров в трее, приоритетом играющей сессии и кэшем обложек | [PATCH_NOTES_H26.12.3.md](docs/patch_notes/PATCH_NOTES_H26.12.3.md) | [`Beta Pro`](beta/LumaOS_H26.12.3_Pro.exe) · [`Beta Base`](beta/LumaOS_H26.12.3_Base.exe) |
| **H26.12.2** *(Архив Beta)* | **🧪 Новый Dynamic Island 2.0 (`Arusaky v1.7.4`):** Zero-Flicker Win32 Overlay (`640×320` + динамический `WM_NCHITTEST` + шаг `0.5 px`), пружинная физика 60+ FPS (4 пресета + Жидкое раскрытие), Classic Pitch Black + Liquid Glass с курсорным бликом, 7 приоритетов + «Второй пузырь», GSMTC + синхронный текст `lrclib.net`, Таймер/Секундомер/Будильник (дуга сна), Уведомления Inline Reply, Звонки, Загрузки, «Скриншот без острова», Системные события и жесты | [PATCH_NOTES_H26.12.2.md](docs/patch_notes/PATCH_NOTES_H26.12.2.md) | [`Beta Pro`](beta/LumaOS_H26.12.2_Pro.exe) · [`Beta Base`](beta/LumaOS_H26.12.2_Base.exe) |
| **H26.12.1** *(Архив Beta)* | **🧪 Первый Бета-тест клиент (`H26.12.x` = 2026 · 12 месяц · сборка 1):** выделенный канал обновлений `beta_manifest.json`, бейдж `β BETA CLIENT`, 21 автономный модуль, чистая платформа без старого Dynamic Island и 1-клик возврат на `2.0.5` | [PATCH_NOTES_H26.12.1.md](docs/patch_notes/PATCH_NOTES_H26.12.1.md) | [`Beta Pro`](beta/LumaOS_H26.12.1_Pro.exe) · [`Beta Base`](beta/LumaOS_H26.12.1_Base.exe) |
| **2.0.4b** *(Архив)* | **🚨 КРИТИЧЕСКИЙ ФИКС `Win + L`:** полностью удалено кастомное окно блокировки `LumaSystemLockScreen` с запросом несуществующего пароля, убран перехват `Win+L` из Win32-хука и добавлена автоочистка `DisableLockWorkstation` из реестра Windows при каждом запуске + **все 5 обновлённых студий 2.0.4** | [PATCH_NOTES_2.0.4b.md](docs/patch_notes/PATCH_NOTES_2.0.4b.md) | [`Pro`](builds/2.0_Horizon/LumaOS_2.0.4b_Pro.exe) · [`Base`](builds/2.0_Horizon/LumaOS_2.0.4b_Base.exe) |
| **2.0.4** *(Архив · исправлен)* | **Мега-обновление 5 ключевых студий и системных приложений + OTA-обновление прямо в системе:** Luma Broadcast Studio (полный OBS), Luma Cut Studio Pro (18 LUT, Broadcast import, YouTube главы, 2K/4K 120 FPS), Luma VPN Pro (8 протоколов, Double VPN, DoH, Leak Test), Developer SDK Studio v4.0 и Luma Code Studio App Builder (пересобрано с фиксом Win+L) | [PATCH_NOTES_2.0.4.md](docs/patch_notes/PATCH_NOTES_2.0.4.md) | [`Pro`](builds/2.0_Horizon/LumaOS_2.0.4_Pro.exe) · [`Base`](builds/2.0_Horizon/LumaOS_2.0.4_Base.exe) |
| **2.0.3** *(Архив)* | **Нативная интеграция Wallpaper Engine (Steam Workshop)**, **Luma Broadcast Studio с 7 разделами настроек OBS и точной телеметрией**, **исправление обрезки окна погоды**, **скрытие иконки Luma OS с панели задач**, **экспорт/импорт всех настроек**, **«Выйти из системы» -> выход только из Luma OS** и **60–120 FPS GPU-плавность** | [PATCH_NOTES_2.0.3.md](docs/patch_notes/PATCH_NOTES_2.0.3.md) | [`Pro`](builds/2.0_Horizon/LumaOS_2.0.3_Pro.exe) · [`Base`](builds/2.0_Horizon/LumaOS_2.0.3_Base.exe) |
| **2.0.2** *(Архив)* | **Полная двусторонняя интеграция рабочего стола Windows**, **Luma Broadcast Studio** (28 видео/аудио кодеков), **Магазин приложений Luma** (модульные GitHub OTA-обновления), **Luma AI с 2 100+ параметрами**, **упрощённый Luma Connect**, **Часы прямо в обоях** (6 стилей), **Погода на день в панели задач** и **запрет наложения виджетов/иконок** | [PATCH_NOTES_2.0.2.md](docs/patch_notes/PATCH_NOTES_2.0.2.md) | [`Pro`](builds/2.0_Horizon/LumaOS_2.0.2_Pro.exe) · [`Base`](builds/2.0_Horizon/LumaOS_2.0.2_Base.exe) |
| **2.0.1** *(Архив)* | **Переписанный Win32-движок буфера обмена** (выделенный `LockOSThread` + `HWND_MESSAGE` владелец, освобождение буфера `< 0.1 мс`, 600 мс debounce — **полный фикс вылетов Telegram, видимости текста в Microsoft Word и пропажи вставки**) + **мгновенный скриншот `Win + Shift + S` с первого нажатия** | [PATCH_NOTES_2.0.1.md](docs/patch_notes/PATCH_NOTES_2.0.1.md) | [`Pro`](builds/2.0_Horizon/LumaOS_2.0.1_Pro.exe) · [`Base`](builds/2.0_Horizon/LumaOS_2.0.1_Base.exe) |
| **2.0.0** *(Архив)* | **Новое ядро LumaCore 3.0** (GPU-композитинг 60–120 FPS, предзагрузка ресурсов в ОЗУ `< 16 мс`, Watchdog + `Ctrl+Alt+Shift+Backspace`), **новый системный ИИ Luma AI**, **редизайн Luma Glass UI**, **нативный мультимониторный режим**, **Luma Notes & Canvas**, **Панель управления**, **Luma VPN**, **Luma Face ID (Windows DPAPI + Anti-Spoof)** и **Luma Connect** | [PATCH_NOTES_2.0.md](docs/patch_notes/PATCH_NOTES_2.0.md) | [`Pro`](builds/2.0_Horizon/LumaOS_2.0.0_Pro.exe) · [`Base`](builds/2.0_Horizon/LumaOS_2.0.0_Base.exe) |

---

## Ветка `1.9` — **Fluorine · F-10** *(Архив: [`builds/1.9_Fluorine/`](builds/1.9_Fluorine/))*

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.9** | Глобальный быстрый поиск `Alt + Space` (калькулятор, валюты, команды), Умный буфер (`Win + V`, 30 записей) + пакетный Luma Shelf, магнитный тайлинг окон, динамический цикл дня + виджеты глубины, фоновый Watchdog + Safe Recovery и организация репозитория | [PATCH_NOTES_1.9.md](docs/patch_notes/PATCH_NOTES_1.9.md) | [`Pro`](builds/1.9_Fluorine/LumaOS_1.9_Pro.exe) · [`Base`](builds/1.9_Fluorine/LumaOS_1.9_Base.exe) |

---

## Ветка `1.8.x` — **Fluorine · F-9** *(Архив: [`builds/1.8_Fluorine/`](builds/1.8_Fluorine/))*

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.8.4** | Полное отключение виртуальной памяти (0 МБ), опция «Ядро ОС в ОЗУ», центр «Умная оптимизация ОЗУ и отклика» и ускоренный запуск | [PATCH_NOTES_1.8.4.md](docs/patch_notes/PATCH_NOTES_1.8.4.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.4_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.4_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.4.exe) |
| **1.8.3** | Управление проводным интернетом (Ethernet/LAN, DHCP/Static IPv4, DNS), фикс сканера Wi-Fi (2.4/5/6 ГГц + скрытые сети), мгновенный точный трекер загрузок Steam | [PATCH_NOTES_1.8.3.md](docs/patch_notes/PATCH_NOTES_1.8.3.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.3_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.3_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.3.exe) |
| **1.8.2b** | Второй экран Luma Display Link Turbo 60 FPS, высокий битрейт до 60 Мбит/с и 4 пресета чёткости | [PATCH_NOTES_1.8.2b.md](docs/patch_notes/PATCH_NOTES_1.8.2b.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.2b_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.2b_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.2b.exe) |
| **1.8.2** | Универсальный второй экран без Miracast, встроенный Приёмник по QR и удалённое управление | [PATCH_NOTES_1.8.2.md](docs/patch_notes/PATCH_NOTES_1.8.2.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.2_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.2_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.2.exe) |
| **1.8.1** | Конструктор Панели управления Luma Glass, экран блокировки `Win + L`, оптимизация офисного пакета | [PATCH_NOTES_1.8.1.md](docs/patch_notes/PATCH_NOTES_1.8.1.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.1_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.1_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.1.exe) |
| **1.8** | Переход на Fluorine, 4 новых 2.5D-обоев, LumaCore 2.0 + плагины, оптическое стекло и +15 виджетов | [PATCH_NOTES_1.8.md](docs/patch_notes/PATCH_NOTES_1.8.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.exe) |

---

## Ветка `1.7.x` *(Архив: [`builds/1.7/`](builds/1.7/))*

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.7.5** | Классический дизайн Пуска/Поиска/трея, настройка расположения кнопки «Пуск», скрытие модульной панели и Miracast | [PATCH_NOTES_1.7.5.md](docs/patch_notes/PATCH_NOTES_1.7.5.md) | [`Pro`](builds/1.7/LumaOS_1.7.5_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.5_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.5.exe) |
| **1.7.4** | Чистые иконки приложений, скрытие модульной панели и беспроводной 2-й экран Miracast | [PATCH_NOTES_1.7.4.md](docs/patch_notes/PATCH_NOTES_1.7.4.md) | [`Pro`](builds/1.7/LumaOS_1.7.4_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.4_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.4.exe) |
| **1.7.3** | Гибкая панель задач с перетаскиванием и выносом плиток на рабочий стол, 120 Гц анимации и свои обои | [PATCH_NOTES_1.7.3.md](docs/patch_notes/PATCH_NOTES_1.7.3.md) | [`Pro`](builds/1.7/LumaOS_1.7.3_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.3_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.3.exe) |
| **1.7.2B** | Исправление визуального поиска по экрану, Luma Photo Studio 4K и фикс `Alt + Tab` | [PATCH_NOTES_1.7.2B.md](docs/patch_notes/PATCH_NOTES_1.7.2B.md) | [`Pro`](builds/1.7/LumaOS_1.7.2B_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.2B_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.2B.exe) |
| **1.7.2** | Разделение на редакции `Base` и `Pro`, Luma Photo Studio 4K, модульная панель и Суперустройство | [PATCH_NOTES_1.7.2.md](docs/patch_notes/PATCH_NOTES_1.7.2.md) | [`Pro`](builds/1.7/LumaOS_1.7.2_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.2_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.2.exe) |
| **1.7.1** | Волна передачи файлов, ускоренный тачпад и упрощённый мобильный интерфейс | [PATCH_NOTES_1.7.1.md](docs/patch_notes/PATCH_NOTES_1.7.1.md) | [`LumaOS_1.7.1.exe`](builds/1.7/LumaOS_1.7.1.exe) |
| **1.7** | Полка Drag & Drop, умный буфер, правила окон, по-приложечный звук и компаньон смартфона | [PATCH_NOTES_1.7.md](docs/patch_notes/PATCH_NOTES_1.7.md) | [`LumaOS_1.7.exe`](builds/1.7/LumaOS_1.7.exe) |

---

## Ветка `1.6.x` *(Архив: [`builds/1.6_Nitrogen/`](builds/1.6_Nitrogen/))*

> [!WARNING]
> Сборки **`1.6.4` – `1.6.6b`** работают нестабильно — подробнее в [`builds/1.6_Nitrogen/WARNING.md`](builds/1.6_Nitrogen/WARNING.md). Для отката внутри ветки `1.6.x` используйте финальную стабильную сборку **`1.6.7`**.

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.6.7** *(Рекоменд. для 1.6)* | Фикс курсора и кликов верхней капсулы, быстрый выбор файлов в антивирусе | [PATCH_NOTES_1.6.7.md](docs/patch_notes/PATCH_NOTES_1.6.7.md) | [`LumaOS_1.6.7.exe`](builds/1.6_Nitrogen/LumaOS_1.6.7.exe) |
| ~~1.6.6b~~ – ~~1.6.4~~ | *Нестабильные промежуточные сборки (используйте `2.0` или `1.6.7`)* | [1.6.6b](docs/patch_notes/PATCH_NOTES_1.6.6b.md) · [1.6.6](docs/patch_notes/PATCH_NOTES_1.6.6.md) · [1.6.5](docs/patch_notes/PATCH_NOTES_1.6.5.md) · [1.6.4](docs/patch_notes/PATCH_NOTES_1.6.4.md) | [`1.6.6b`](builds/1.6_Nitrogen/LumaOS_1.6.6b.exe) · [`1.6.6`](builds/1.6_Nitrogen/LumaOS_1.6.6.exe) · [`1.6.5`](builds/1.6_Nitrogen/LumaOS_1.6.5.exe) · [`1.6.4`](builds/1.6_Nitrogen/LumaOS_1.6.4.exe) |
| **1.6.3** | Стоп-зарядка батареи, сенсор и стилус, окна поверх всех | [PATCH_NOTES_1.6.3.md](docs/patch_notes/PATCH_NOTES_1.6.3.md) | [`LumaOS_1.6.3.exe`](builds/1.6_Nitrogen/LumaOS_1.6.3.exe) |
| **1.6.2b** | Встроенные пикеры Wi-Fi и Bluetooth, настройка горячих клавиш | [PATCH_NOTES_1.6.2b.md](docs/patch_notes/PATCH_NOTES_1.6.2b.md) | [`LumaOS_1.6.2b.exe`](builds/1.6_Nitrogen/LumaOS_1.6.2b.exe) |
| **1.6.2** | Визуальный поиск по экрану, жесты и спецвозможности | [PATCH_NOTES_1.6.2.md](docs/patch_notes/PATCH_NOTES_1.6.2.md) | [`LumaOS_1.6.2.exe`](builds/1.6_Nitrogen/LumaOS_1.6.2.exe) |
| **1.6.1** | Сверхчистая панель, 2.5D-обои и компактный режим Luma Glass | [PATCH_NOTES_1.6.1.md](docs/patch_notes/PATCH_NOTES_1.6.1.md) | [`LumaOS_1.6.1.exe`](builds/1.6_Nitrogen/LumaOS_1.6.1.exe) |
| **1.6** | Gamepad Studio, Deep Uninstaller, Luma Peek и Smart Dock | — | [`LumaOS_1.6.exe`](builds/1.6_Nitrogen/LumaOS_1.6.exe) |

---

## Ветки `1.0 – 1.5` — **Classic / Helium / Lithium / Beryllium / Boron / Carbon** *(Архив: [`builds/1.0-1.5_Carbon/`](builds/1.0-1.5_Carbon/))*

- **1.5.x Carbon (`C-6`):** [`1.5.4`](builds/1.0-1.5_Carbon/LumaOS_1.5.4.exe) · [`1.5.3`](builds/1.0-1.5_Carbon/LumaOS_1.5.3.exe) · [`1.5.2`](builds/1.0-1.5_Carbon/LumaOS_1.5.2.exe) · [`1.5.1`](builds/1.0-1.5_Carbon/LumaOS_1.5.1.exe) · [`1.5`](builds/1.0-1.5_Carbon/LumaOS_1.5.exe) — Шторка уведомлений, Office / Code / Cut Studio, Приватный сейф и 4K-обои.
- **1.4 Boron (`B-5`):** [`1.4`](builds/1.0-1.5_Carbon/LumaOS_1.4.exe) — Календарь, настройки мыши и DPI, прозрачность виджетов.
- **1.3.x Beryllium (`Be-4`):** [`1.3.1`](builds/1.0-1.5_Carbon/LumaOS_1.3.1.exe) · [`1.3`](builds/1.0-1.5_Carbon/LumaOS_1.3.exe) — Заряд 2.4GHz-мышек, мониторинг VRAM и мгновенная раскладка.
- **1.2.x Lithium (`Li-3`):** [`1.2.3B`](builds/1.0-1.5_Carbon/LumaOS_1.2.3B.exe) · [`1.2.3`](builds/1.0-1.5_Carbon/LumaOS_1.2.3.exe) · [`1.2.2`](builds/1.0-1.5_Carbon/LumaOS_1.2.2.exe) · [`1.2.1`](builds/1.0-1.5_Carbon/LumaOS_1.2.1.exe) · [`1.2.0`](builds/1.0-1.5_Carbon/LumaOS_1.2.0.exe) — Виртуальные столы, 120+ языков, автоскрытие панели, откат версий.
- **1.1.0 Helium (`He-2`):** [`1.1.0`](builds/1.0-1.5_Carbon/LumaOS_1.1.0.exe) — Локальный антивирус и система автообновления.
- **1.0.x Classic:** [`1.0.4`](builds/1.0-1.5_Carbon/LumaOS_1.0.4.exe) · [`1.0.3`](builds/1.0-1.5_Carbon/LumaOS_1.0.3.exe) · [`1.0.2b`](builds/1.0-1.5_Carbon/LumaOS_1.0.2b.exe) — Первые релизы рабочего стола Luma OS.
