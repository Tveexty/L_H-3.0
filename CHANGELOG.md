# Журнал изменений (Changelog) — Luma OS (`L_H-3.0`)

Единая навигация по всем версиям **Luma OS** с прямыми ссылками на подробные патч-ноуты (`docs/patch_notes/`) и сохранённые сборки для быстрого отката (`builds/`).

> [!TIP]
> **Быстрый откат на прошлую версию:** ни один прошлый `.exe` не был удалён. Все **62 исторические сборки** аккуратно разложены в папке [`builds/`](builds/) по веткам, а состояние репозитория перед обновлением `1.9` зафиксировано Git-тегом **`backup-pre-1.9`** (`v1.8.4`).

---

## Ветка `1.9` — **Fluorine · F-10** *(Актуальная)*

| Версия | Описание | Патч-ноут | Сборки (корень) |
| :--- | :--- | :---: | :--- |
| **1.9** | **Luma Spotlight (`Alt + Space`)** с калькулятором, валютами и `/ai`, **Умный буфер (`Win + V`, 30 записей)** + пакетный **Luma Shelf**, **Liquid Window Snapping** (сетки и сохранённые раскладки), **Динамический цикл дня + 4 виджета глубины**, **фоновый Watchdog + Safe Recovery (`Ctrl + Alt + Shift + Backspace`)** и чистая организация репозитория | [PATCH_NOTES_1.9.md](docs/patch_notes/PATCH_NOTES_1.9.md) | [`LumaOS_1.9_Pro.exe`](LumaOS_1.9_Pro.exe) · [`LumaOS_1.9_Base.exe`](LumaOS_1.9_Base.exe) |

---

## Ветка `1.8.x` — **Fluorine · F-9** *(Архив: [`builds/1.8_Fluorine/`](builds/1.8_Fluorine/))*

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.8.4** | Полное отключение виртуальной памяти (0 МБ), опция «Ядро ОС в ОЗУ», центр «Умная оптимизация ОЗУ и отклика» и ускоренный запуск | [PATCH_NOTES_1.8.4.md](docs/patch_notes/PATCH_NOTES_1.8.4.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.4_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.4_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.4.exe) |
| **1.8.3** | Управление проводным интернетом (Ethernet/LAN, DHCP/Static IPv4, DNS), фикс сканера Wi-Fi (2.4/5/6 ГГц + скрытые сети), мгновенный точный трекер загрузок Steam | [PATCH_NOTES_1.8.3.md](docs/patch_notes/PATCH_NOTES_1.8.3.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.3_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.3_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.3.exe) |
| **1.8.2b** | Второй экран Luma AirDisplay Turbo 60 FPS (фикс 5 FPS), высокий битрейт до 60 Мбит/с и 4 пресета чёткости | [PATCH_NOTES_1.8.2b.md](docs/patch_notes/PATCH_NOTES_1.8.2b.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.2b_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.2b_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.2b.exe) |
| **1.8.2** | Универсальный второй экран Luma AirDisplay без Miracast, встроенный Приёмник по QR, удалённое управление и фикс Miracast | [PATCH_NOTES_1.8.2.md](docs/patch_notes/PATCH_NOTES_1.8.2.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.2_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.2_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.2.exe) |
| **1.8.1** | Конструктор Панели управления в стиле One UI 9.0 / Liquid Glass (свободная сетка, ресайз, пресеты), экран блокировки Win+L, MS Office на стол и оптимизация офиса | [PATCH_NOTES_1.8.1.md](docs/patch_notes/PATCH_NOTES_1.8.1.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8.1_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8.1_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.1.exe) |
| **1.8** | Переход на Fluorine, 4 новых 2.5D-обоев, LumaCore 2.0 + плагины, оптический блюр + Fluent Reveal + Monet, +15 виджетов и PowerShell из Поиска | [PATCH_NOTES_1.8.md](docs/patch_notes/PATCH_NOTES_1.8.md) | [`Pro`](builds/1.8_Fluorine/LumaOS_1.8_Pro.exe) · [`Base`](builds/1.8_Fluorine/LumaOS_1.8_Base.exe) · [`OTA`](builds/1.8_Fluorine/LumaOS_1.8.exe) |

---

## Ветка `1.7.x` — **Oxygen · O-8** *(Архив: [`builds/1.7/`](builds/1.7/))*

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.7.5** | Классический дизайн Пуска/Поиска/трея, настройка «Пуск слева / по центру», скрытие модульной панели и Miracast | [PATCH_NOTES_1.7.5.md](docs/patch_notes/PATCH_NOTES_1.7.5.md) | [`Pro`](builds/1.7/LumaOS_1.7.5_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.5_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.5.exe) |
| **1.7.4** | Чистые иконки приложений, скрытие модульной панели и беспроводной 2-й экран Miracast | [PATCH_NOTES_1.7.4.md](docs/patch_notes/PATCH_NOTES_1.7.4.md) | [`Pro`](builds/1.7/LumaOS_1.7.4_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.4_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.4.exe) |
| **1.7.3** | Гибкая панель задач с перетаскиванием и выносом плиток на рабочий стол, меню ПКМ у курсора, 120 Гц анимации и свои обои | [PATCH_NOTES_1.7.3.md](docs/patch_notes/PATCH_NOTES_1.7.3.md) | [`Pro`](builds/1.7/LumaOS_1.7.3_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.3_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.3.exe) |
| **1.7.2B** | Исправление Circle to Search (без чёрного экрана ПК + Телефон), Luma Photo Studio 4K и фикс Alt+Tab | [PATCH_NOTES_1.7.2B.md](docs/patch_notes/PATCH_NOTES_1.7.2B.md) | [`Pro`](builds/1.7/LumaOS_1.7.2B_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.2B_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.2B.exe) |
| **1.7.2** | Разделение на редакции `Base` и `Pro`, Luma Photo Studio 4K, модульная панель и Суперустройство | [PATCH_NOTES_1.7.2.md](docs/patch_notes/PATCH_NOTES_1.7.2.md) | [`Pro`](builds/1.7/LumaOS_1.7.2_Pro.exe) · [`Base`](builds/1.7/LumaOS_1.7.2_Base.exe) · [`OTA`](builds/1.7/LumaOS_1.7.2.exe) |
| **1.7.1** | Волна передачи файлов, быстрый тачпад и 1-Тап интерфейс телефона | [PATCH_NOTES_1.7.1.md](docs/patch_notes/PATCH_NOTES_1.7.1.md) | [`LumaOS_1.7.1.exe`](builds/1.7/LumaOS_1.7.1.exe) |
| **1.7** | Старт ветки Oxygen: полка Drag & Drop, умный буфер, правила окон, по-приложечный звук и Oxygen Connect | [PATCH_NOTES_1.7.md](docs/patch_notes/PATCH_NOTES_1.7.md) | [`LumaOS_1.7.exe`](builds/1.7/LumaOS_1.7.exe) |

---

## Ветка `1.6.x` — **Nitrogen · N-7** *(Архив: [`builds/1.6_Nitrogen/`](builds/1.6_Nitrogen/))*

> [!WARNING]
> Сборки **`1.6.4` – `1.6.6b`** работают нестабильно — подробнее в [`builds/1.6_Nitrogen/WARNING.md`](builds/1.6_Nitrogen/WARNING.md). Для отката внутри ветки `1.6.x` используйте финальную стабильную сборку **`1.6.7`**.

| Версия | Ключевые изменения | Патч-ноут | Архив сборок |
| :--- | :--- | :---: | :--- |
| **1.6.7** *(Рекоменд. для 1.6)* | Фикс курсора и кликов Dynamic Island, быстрый выбор файлов в антивирусе | [PATCH_NOTES_1.6.7.md](docs/patch_notes/PATCH_NOTES_1.6.7.md) | [`LumaOS_1.6.7.exe`](builds/1.6_Nitrogen/LumaOS_1.6.7.exe) |
| ~~1.6.6b~~ – ~~1.6.4~~ | *Нестабильные промежуточные сборки (используйте `1.9` или `1.6.7`)* | [1.6.6b](docs/patch_notes/PATCH_NOTES_1.6.6b.md) · [1.6.6](docs/patch_notes/PATCH_NOTES_1.6.6.md) · [1.6.5](docs/patch_notes/PATCH_NOTES_1.6.5.md) · [1.6.4](docs/patch_notes/PATCH_NOTES_1.6.4.md) | [`1.6.6b`](builds/1.6_Nitrogen/LumaOS_1.6.6b.exe) · [`1.6.6`](builds/1.6_Nitrogen/LumaOS_1.6.6.exe) · [`1.6.5`](builds/1.6_Nitrogen/LumaOS_1.6.5.exe) · [`1.6.4`](builds/1.6_Nitrogen/LumaOS_1.6.4.exe) |
| **1.6.3** | Luma AI Nitrogen, стоп-зарядка батареи, сенсор и стилус, окна поверх всех | [PATCH_NOTES_1.6.3.md](docs/patch_notes/PATCH_NOTES_1.6.3.md) | [`LumaOS_1.6.3.exe`](builds/1.6_Nitrogen/LumaOS_1.6.3.exe) |
| **1.6.2b** | Встроенные пикеры Wi-Fi и Bluetooth, настройка горячих клавиш | [PATCH_NOTES_1.6.2b.md](docs/patch_notes/PATCH_NOTES_1.6.2b.md) | [`LumaOS_1.6.2b.exe`](builds/1.6_Nitrogen/LumaOS_1.6.2b.exe) |
| **1.6.2** | Luma AI 5.0 Nexus, Circle to Search, жесты и спецвозможности | [PATCH_NOTES_1.6.2.md](docs/patch_notes/PATCH_NOTES_1.6.2.md) | [`LumaOS_1.6.2.exe`](builds/1.6_Nitrogen/LumaOS_1.6.2.exe) |
| **1.6.1** | Сверхчистая панель, Luma AI 4.0, 2.5D-обои и режим Luma Nova | [PATCH_NOTES_1.6.1.md](docs/patch_notes/PATCH_NOTES_1.6.1.md) | [`LumaOS_1.6.1.exe`](builds/1.6_Nitrogen/LumaOS_1.6.1.exe) |
| **1.6** | Gamepad Studio, Deep Uninstaller, Luma Peek и Smart Dock | — | [`LumaOS_1.6.exe`](builds/1.6_Nitrogen/LumaOS_1.6.exe) |

---

## Ветки `1.0 – 1.5` — **Classic / Helium / Lithium / Beryllium / Boron / Carbon** *(Архив: [`builds/1.0-1.5_Carbon/`](builds/1.0-1.5_Carbon/))*

- **1.5.x Carbon (`C-6`):** [`1.5.4`](builds/1.0-1.5_Carbon/LumaOS_1.5.4.exe) · [`1.5.3`](builds/1.0-1.5_Carbon/LumaOS_1.5.3.exe) · [`1.5.2`](builds/1.0-1.5_Carbon/LumaOS_1.5.2.exe) · [`1.5.1`](builds/1.0-1.5_Carbon/LumaOS_1.5.1.exe) · [`1.5`](builds/1.0-1.5_Carbon/LumaOS_1.5.exe) — Шторка уведомлений, Office / Code / Cut Studio, Приватный сейф и 4K-обои.
- **1.4 Boron (`B-5`):** [`1.4`](builds/1.0-1.5_Carbon/LumaOS_1.4.exe) — Календарь, настройки мыши и DPI, прозрачность виджетов.
- **1.3.x Beryllium (`Be-4`):** [`1.3.1`](builds/1.0-1.5_Carbon/LumaOS_1.3.1.exe) · [`1.3`](builds/1.0-1.5_Carbon/LumaOS_1.3.exe) — Заряд 2.4GHz-мышек, мониторинг VRAM и мгновенная раскладка.
- **1.2.x Lithium (`Li-3`):** [`1.2.3B`](builds/1.0-1.5_Carbon/LumaOS_1.2.3B.exe) · [`1.2.3`](builds/1.0-1.5_Carbon/LumaOS_1.2.3.exe) · [`1.2.2`](builds/1.0-1.5_Carbon/LumaOS_1.2.2.exe) · [`1.2.1`](builds/1.0-1.5_Carbon/LumaOS_1.2.1.exe) · [`1.2.0`](builds/1.0-1.5_Carbon/LumaOS_1.2.0.exe) — Виртуальные столы, 120+ языков, автоскрытие панели, откат версий.
- **1.1.0 Helium (`He-2`):** [`1.1.0`](builds/1.0-1.5_Carbon/LumaOS_1.1.0.exe) — Локальный антивирус и система автообновления.
- **1.0.x Classic:** [`1.0.4`](builds/1.0-1.5_Carbon/LumaOS_1.0.4.exe) · [`1.0.3`](builds/1.0-1.5_Carbon/LumaOS_1.0.3.exe) · [`1.0.2b`](builds/1.0-1.5_Carbon/LumaOS_1.0.2b.exe) — Первые релизы рабочего стола Luma OS.
