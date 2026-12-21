<div align="center">

<img src="public/luma-horizon-blue.jpg" alt="Luma OS 2.0.5 (Horizon · LumaCore 3.0 · Base & Pro)" width="100%" style="border-radius: 18px;" />

<br />

# Luma OS 2.0.5 — **Horizon · LumaCore 3.0 (`Base` & `Pro`) + Бета-тест клиент `H26.12.x`**

**Новый двухканальный цикл релизов (еженедельные стабильные `2.x.x` + Бета-тест клиент `H26.12.x`), полное отделение всех 21 встроенных приложений от ядра ОС с независимым выборочным обновлением без смены версии системы, полное удаление старого Dynamic Island (для переработки с нуля в Бета) и возврат всех отчётов 2.0+.**

<p>
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.5"><img src="https://img.shields.io/badge/Stable-v2.0.5%20Horizon%20(Weekly)-2563eb?style=for-the-badge" alt="Release v2.0.5" /></a>
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/vH26.12.8"><img src="https://img.shields.io/badge/Beta%20Client-H26.12.8%20%C2%B7%20Rust%20LumaCore--RS%204.0-ea580c?style=for-the-badge" alt="Beta H26.12.8" /></a>
  <img src="https://img.shields.io/badge/Apps-21%20Standalone%20Modules-10b981?style=for-the-badge" alt="21 Standalone Apps" />
  <img src="https://img.shields.io/badge/Kernel-LumaCore--RS%204.0%20(Rust)-0ea5e9?style=for-the-badge" alt="LumaCore-RS 4.0" />
</p>

<h3>
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.5_Pro.exe">👑 Скачать LumaOS_2.0.5_Pro.exe (Pro · Стабильная)</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.5_Base.exe">⬇️ Скачать LumaOS_2.0.5_Base.exe (Base)</a>
  <br />
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.8_Pro.exe">🦀 Бета-клиент H26.12.8 Pro (Оболочка поверх Windows + AlwaysOnTop + 100% CircleX Search WebView2)</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.8_Base.exe">🦀 Бета-клиент H26.12.8 Base</a>
  <br />
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.5">📦 Релиз v2.0.5</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_2.0.5.md">📝 Патч-ноут 2.0.5</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_H26.12.8.md">🦀 Патч-ноут Beta H26.12.8</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="CHANGELOG.md">📜 Полный Changelog</a>
</h3>

</div>

> [!WARNING]
> **⚠️ Нестабильные старые сборки `1.6.4` – `1.6.6b`:**
> Старые сборки ветки `1.6.4`–`1.6.6b` помечены как нестабильные (подробности в [`builds/1.6_Nitrogen/WARNING.md`](builds/1.6_Nitrogen/WARNING.md)). Рекомендуем использовать актуальную **[Luma OS 2.0.5 Pro / Base](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.5)** или стабильную [`1.9`](builds/1.9_Fluorine/LumaOS_1.9_Pro.exe).

---

## Что нового в **Luma OS 2.0.5 + Бета-тест клиент `H26.12.8`**

| Функция | Описание |
| :--- | :--- |
| **🪟 Полная оболочка поверх Windows + `AlwaysOnTop` (Beta `H26.12.8`)** | Под Rust-ядром `LumaCore-RS 4.0` вновь работает нативное Win32 **WebView2**-окно оболочки: безрамочный `WS_POPUP` Fullscreen, надёжный `AlwaysOnTop` (`HWND_TOPMOST` + Z-order хранитель поверх всех окон), скрытие панели задач Windows (`Shell_TrayWnd` + `SPI_SETWORKAREA`), полный глобальный хук `WH_KEYBOARD_LL` (`Win` / `Alt+Tab` / `Win+D` / `Win+V` / `Alt+Space` / `Ctrl+Shift+C` / `Ctrl+Alt+Shift+W`), жесты тачпада и Per-Monitor DPI v2. |
| **🔍 100% рабочий CircleX Search с нативным Google Lens WebView2 (Beta `H26.12.8`)** | Живые координаты рисования (`getBoundingClientRect` + `ResizeObserver`), быстрый JPEG-захват (~50 мс) + кнопка **«Окна Windows»** для снимка окон за Luma OS, 32 МБ лимит в Rust-шлюзе, стартовая вкладка **«Результаты и Lens»** с живыми карточками веб-поиска (DuckDuckGo + Wikipedia) / WinRT OCR + автопереводом / Luma AI и **настоящее нативное окно WebView2 для Google Lens** без ошибок CORS и `X-Frame-Options`, плюс Multi-QR сканер и Instant Search Bar. |
| **⌃ Область скрытых значков в системном трее (Beta `H26.12.7+`)** | Аккуратная маленькая кнопка `^` в системном трее панели задач (все 4 положения): реальные фоновые и трей-приложения Windows с нативными `.ico`, ЛКМ фокус, ПКМ действия, службы Luma OS и 1-клик `NotifyIconOverflowWindow`. |
| **💾 Вечное 4-уровневое сохранение всех настроек (Beta `H26.12.6+`)** | Все настройки (`shell_state` + 35+ ключей `luma_*`) гарантированно сохраняются между обновлениями и перезапусками (`EternalStateStore` + постоянный профиль WebView2). |
| **🎵 Dynamic Island 2.0 + Монитор батарей 2.4GHz/BT + Bluetooth-менеджер (Beta `H26.12.4–H26.12.6`)** | Нативный Rust Win32-оверлей Dynamic Island 2.0 поверх всех окон с полноэкранной обложкой, караоке и волнистым таймлайном, Bluetooth-менеджер в Панели управления и Монитор батарей 2.4GHz/BT. |
| **📦 21 автономное приложение-дополнение (`apps/<id>/`)** | Все 21 встроенных приложения отделены от ядра ОС: выбирайте 1–3 модуля в **Магазине приложений Luma** и обновляйте из GitHub **без смены версии Luma OS (`2.0.5`)**. |

---

## Сравнение каналов и редакций **Luma OS `2.0.5` & Beta `H26.12.8`**

| Возможности | `Luma OS 2.0.5 Base` | `Luma OS 2.0.5 Pro` | `Beta H26.12.8 (Base/Pro)` |
| :--- | :---: | :---: | :---: |
| **Цикл обновлений** | Еженедельный стабильный `2.x.x` | Еженедельный стабильный `2.x.x` | Личные тестовые задачи `H26.12.x` |
| **Rust-ядро `LumaCore-RS 4.0` + Оболочка WebView2 поверх Windows + CircleX Search + Трей + DI 2.0** | — (чистая стабильная база) | — (чистая стабильная база) | **✅ Полностью (Rust + Win32 Shell + CircleX WebView2 + DI 2.0)** |
| **21 автономное приложение (обновляются без ОС)** | ✅ Полностью | ✅ Полностью | ✅ Полностью |
| **Права в Windows** | Пользователь (без UAC) | **Полные права Администратора (UAC)** | Base или Pro на выбор |

---

## Скачать актуальную версию (`2.0.5`) и Бета-клиент (`H26.12.8`)

Файлы полностью автономны (установка не требуется — просто скачайте и запустите):

| Сборка | Описание | Прямая ссылка |
| :--- | :--- | :--- |
| **👑 Luma OS 2.0.5 Pro (Стабильная · Рекомендуем)** | Полные права Администратора (UAC), 21 автономный модуль, Бета-переключатель | [**LumaOS_2.0.5_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.5_Pro.exe) |
| **⬇️ Luma OS 2.0.5 Base (Стабильная)** | Версия без окна UAC при старте со всеми возможностями `2.0.5` | [**LumaOS_2.0.5_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.5_Base.exe) |
| **🦀 Beta H26.12.8 Pro (Оболочка поверх Windows + CircleX WebView2 + Rust)** | Актуальный бета-клиент с полным режимом оболочки поверх Windows, AlwaysOnTop, 100% рабочим CircleX Search WebView2, скрытыми значками трея и UAC | [**beta/LumaOS_H26.12.8_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.8_Pro.exe) |
| **🦀 Beta H26.12.8 Base (Оболочка поверх Windows + CircleX WebView2 + Rust)** | Актуальный бета-клиент с полным режимом оболочки поверх Windows, AlwaysOnTop, 100% рабочим CircleX Search WebView2 и скрытыми значками трея без UAC | [**beta/LumaOS_H26.12.8_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.8_Base.exe) |

<details>
<summary><strong>Архив версий для отката (все 76 прошлых сборок сохранены в <code>builds/</code>)</strong></summary>

<br />

> Все прошлые сборки сохранены без удалений — вы можете в любой момент скачать нужную версию или откатиться внутри самой Luma OS через **Настройки → Обновления и откат**.

### Ветка `2.0_Horizon` (`builds/2.0_Horizon/` — 12 сборок)
- **2.0.4b:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.4b_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.4b_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.4b.md))
- **2.0.4:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.4_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.4_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.4.md))
- **2.0.3:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.3_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.3_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.3.md))
- **2.0.2:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.2_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.2_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.2.md))
- **2.0.1:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.1_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.1_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.1.md))
- **2.0.0:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.0_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.0_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.md))

### Ветка `1.9_Fluorine` (`builds/1.9_Fluorine/` — 2 сборки)
- **1.9:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.9_Fluorine/LumaOS_1.9_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.9_Fluorine/LumaOS_1.9_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.9.md))

### Ветка `1.8_Fluorine` (`builds/1.8_Fluorine/` — 18 сборок)
- **1.8.4:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.4_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.4_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.4.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.8.4.md))
- **1.8.3:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.3_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.3_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.3.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.8.3.md))
- **1.8.2b:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.2b_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.2b_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.2b.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.8.2b.md))
- **1.8.2:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.2_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.2_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.2.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.8.2.md))
- **1.8.1:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.1_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.1_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.1.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.8.1.md))
- **1.8:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.8_Fluorine/LumaOS_1.8.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_1.8.md))

### Ветка `1.7` (`builds/1.7/` — 17 сборок)
- **1.7.5:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.5_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.5_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.5.exe)
- **1.7.4:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.4_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.4_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.4.exe)
- **1.7.3:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.3_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.3_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.3.exe)
- **1.7.2B:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.2B_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.2B_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.2B.exe)
- **1.7.2:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.2_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.2_Base.exe) · [OTA](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.2.exe)
- **1.7.1:** [LumaOS_1.7.1.exe](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.1.exe) · **1.7:** [LumaOS_1.7.exe](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.7/LumaOS_1.7.exe)

### Ветка `1.6_Nitrogen` (`builds/1.6_Nitrogen/` — 10 сборок · см. [`WARNING.md`](builds/1.6_Nitrogen/WARNING.md))
- **1.6.7 *(рекомендуем для 1.6)*:** [LumaOS_1.6.7.exe](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.7.exe)
- **Нестабильные (не рекомендуются):** ~~[1.6.6b](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.6b.exe)~~ · ~~[1.6.6](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.6.exe)~~ · ~~[1.6.5](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.5.exe)~~ · ~~[1.6.4](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.4.exe)~~
- **Ранние стабильные 1.6:** [1.6.3](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.3.exe) · [1.6.2b](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.2b.exe) · [1.6.2](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.2.exe) · [1.6.1](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.1.exe) · [1.6](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.6_Nitrogen/LumaOS_1.6.exe)

### Ветки `1.0 – 1.5_Carbon` (`builds/1.0-1.5_Carbon/` — 17 сборок)
- **Carbon (1.5.x):** [1.5.4](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.5.4.exe) · [1.5.3](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.5.3.exe) · [1.5.2](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.5.2.exe) · [1.5.1](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.5.1.exe) · [1.5](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.5.exe)
- **Boron & Beryllium:** [1.4](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.4.exe) · [1.3.1](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.3.1.exe) · [1.3](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.3.exe)
- **Lithium, Helium & Classic:** [1.2.3B](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.2.3B.exe) · [1.2.3](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.2.3.exe) · [1.2.2](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.2.2.exe) · [1.2.1](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.2.1.exe) · [1.2.0](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.2.0.exe) · [1.1.0](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.1.0.exe) · [1.0.4](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.0.4.exe) · [1.0.3](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.0.3.exe) · [1.0.2b](https://github.com/Tveexty/L_H-3.0/raw/main/builds/1.0-1.5_Carbon/LumaOS_1.0.2b.exe)

</details>

---

## Структура репозитория (`2.0.5` + Beta `H26.12.8`)

```text
L_H-3.0/
├── LumaOS_2.0.5_Pro.exe      # Актуальная стабильная Pro-сборка (полные права)
├── LumaOS_2.0.5_Base.exe     # Актуальная стабильная Base-сборка (без UAC)
├── beta/                     # Бета-тест сборки канала H26.12.x (H26.12.1 – H26.12.8)
├── rust_kernel/              # Гибридное Rust-ядро LumaCore-RS 4.0 (Security Gateway, Watchdog, Win32 Dynamic Island 2.0, Global Hotkeys)
├── apps/                     # 21 автономный модуль приложений с независимым GitHub OTA-обновлением
├── main.go                   # Точка входа подсистем LumaCore 3.0 (embed dist + sources)
├── internal/
│   ├── core/                 # LumaCore 3.0, CircleX Search, Трей скрытых значков, EternalStateStore, OTA-обновления
│   ├── ai/                   # Luma AI 2.0, SystemBridge команд ОС, быстрый поиск
│   ├── system/               # Мультимониторность, Luma VPN, Face ID (DPAPI), Notes, Explorer 2.0, Connect, Watchdog, App Store
│   └── ui_bridge/            # Потокобезопасный Win32-буфер (30 записей), Luma Shelf, Liquid Snap Layouts
├── src/                      # Интерфейс React + TypeScript + Tailwind (Luma Glass UI, CircleX Search, Dynamic Island 2.0)
├── public/                   # 4K-обои Luma Horizon и системные ресурсы
├── builds/                   # Архив всех 76 прошлых .exe по веткам (для мгновенного отката)
├── docs/patch_notes/         # Все патч-ноуты (1.6.1 – 2.0.5 и H26.12.1 – H26.12.8)
├── LumaConnect_Android/      # Мобильный компаньон Luma Connect для Android
├── beta_manifest.json        # Манифест бета-канала H26.12.x
├── CHANGELOG.md              # Единый журнал изменений с навигацией
└── README.md
```

---

## Сборка редакций `Base` и `Pro` из исходников

```bash
npm install
npm run build

# Стабильная редакция Pro (полные права Администратора)
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w -H=windowsgui -X main.KernelEdition=pro" -o LumaOS_2.0.5_Pro.exe .

# Стабильная редакция Base (без окна UAC при старте)
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w -H=windowsgui -X main.KernelEdition=base" -o LumaOS_2.0.5_Base.exe .
```
