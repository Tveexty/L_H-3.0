<div align="center">

<img src="public/luma-horizon-blue.jpg" alt="Luma OS 2.1.2 (Horizon Autonomy · LumaCore-RS 4.0 · Base & Pro)" width="100%" style="border-radius: 18px;" />

<br />

# Luma OS 2.1.2 — **Horizon Autonomy · `LumaCore-RS 4.0` (`Base` & `Pro`)**

<a href="docs/patch_notes/PATCH_NOTES_H26.12.10.md"><img src="docs/patch_notes/assets/H26.12.10.png" alt="Luma OS Beta H26.12.10 · System Stability" width="100%" /></a>

**Бета H26.12.10 для будущей Luma OS 2.2** · Панель задач, сохранение окон, заметки и календарь

[Base x64](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.10_Base.exe) · [Pro x64](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.10_Pro.exe) · [Browser 2.2.1-beta](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe)

[Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.10.md) · [SHA-256](beta/SHA256SUMS_H26.12.10.txt) · [Исходники беты](https://github.com/Tveexty/L_H-3.0/tree/beta/H26.12.10) · [Android β 2.0.5](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.9.apk)

**Обновлённый отдельный браузер Luma Browser `2.2.0` (`LumaBrowser.exe` — вертикальные вкладки слева, единая кнопка трея сверху, папки вкладок, менеджер расширений `.zip`/`.crx`, удаление базы данных, 10 тем и кастомизация, AdBlock Pro + Element Zapper, управление Cookie, автопереводчик страниц на 14 языков и крупная обновлённая иконка), работающий независимо от Luma OS `2.1.2` (всегда сгруппированная папка «Luma» и статичные перетаскиваемые закреплённые приложения на панели задач).**

<p>
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.1.2"><img src="https://img.shields.io/badge/Stable%20OS-v2.1.2%20Horizon%20Autonomy-2563eb?style=for-the-badge" alt="Release v2.1.2" /></a>
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/browser-v2.2.0"><img src="https://img.shields.io/badge/Browser-LumaBrowser%202.2.0%20Standalone-06b6d4?style=for-the-badge" alt="Luma Browser 2.2.0" /></a>
  <a href="docs/ROADMAP_2.5.0.md"><img src="https://img.shields.io/badge/Roadmap-2.1.2%20%E2%86%92%202.5.0-7c3aed?style=for-the-badge" alt="Roadmap 2.5.0" /></a>
  <img src="https://img.shields.io/badge/Kernel-LumaCore--RS%204.0%20(Rust)-0ea5e9?style=for-the-badge" alt="LumaCore-RS 4.0" />
</p>

<h3>
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Pro.exe">👑 Скачать LumaOS_2.1.2_Pro.exe (Pro · Стабильная)</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Base.exe">⬇️ Скачать LumaOS_2.1.2_Base.exe (Base)</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe">🌐 LumaBrowser.exe (2.2.0)</a>
  <br />
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/browser-v2.2.0">🌐 Релиз Browser 2.2.0</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_BROWSER_2.2.0.md">📝 Патч-ноут Browser 2.2.0</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.1.2">📦 Релиз OS v2.1.2</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_2.1.2.md">📝 Патч-ноут OS 2.1.2</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="CHANGELOG.md">📜 Полный Changelog</a>
</h3>

</div>

> [!WARNING]
> **⚠️ Нестабильные старые сборки `1.6.4` – `1.6.6b`:**
> Старые сборки ветки `1.6.4`–`1.6.6b` помечены как нестабильные (подробности в [`builds/1.6_Nitrogen/WARNING.md`](builds/1.6_Nitrogen/WARNING.md)). Рекомендуем использовать актуальную **[Luma OS 2.1.2 Pro / Base](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.1.2)**. Предыдущие стабильные `2.1.1`, `2.1.0` и `2.0.5` сохранены в [`builds/2.1_Horizon/`](builds/2.1_Horizon/) и [`builds/2.0_Horizon/`](builds/2.0_Horizon/) (всего в архиве **82** сборки).

---

## Что нового в **Luma OS 2.1.2 — Horizon Autonomy**

| Функция | Описание |
| :--- | :--- |
| **❌ Закрытие вкладок через `×`** | В `LumaBrowser.exe` на каждой вкладке появилась кнопка закрытия `×` (всегда видна на активной, мягко появляется при наведении на фоновых; плюс колёсико, двойной клик и `Ctrl+W`). |
| **📥 Импорт Chrome & Яндекс + Пароли (DPAPI/CSV)** | Полный перенос данных из **Google Chrome**, **Яндекс Браузера**, Chrome Beta и Chromium: открытые/последние вкладки (`SNSS`), закладки, история SQLite (`-wal`/`-shm`), Top Sites, автозаполнение (`Web Data`), сайты/логины аккаунтов (`Login Data`) и поисковик. Плюс встроенное хранилище **«Пароли и аккаунты» (`Ctrl+Shift+P`)** с шифрованием **Windows DPAPI**, импортом/экспортом CSV и автоподстановкой в 1 клик. |
| **✨ Кнопка-звезда → Gemini / любая нейросеть** | Нажатие на сияющую звезду в левом верхнем углу браузера открывает **Google Gemini** (или ChatGPT, Claude, Perplexity, DeepSeek, Grok, Алису или свой URL из **Настройки → Основные → Нейросеть**). ПКМ открывает выбор нейросети. |
| **📁 Всегда сгруппированная папка «Luma»** | Переключатель «Сжать системные приложения в папку» удалён из Настроек, меню ПКМ и самой папки — системные окна всегда аккуратно собраны в «Luma». |
| **📌 Статичная перетаскиваемая панель задач** | Закреплённые приложения стоят на фиксированных местах, не дублируются при запуске и не прыгают при смене фокуса. Поддерживается перетаскивание мышью на горизонтальной и вертикальной панелях, кнопки `▲`/`▼` в Настройках и ПКМ «Закрепить / Открепить на панели задач». |
| **🎙 Luma Voice (голосовой ассистент)** | Глобальный хоткей **`Alt+V`** (Rust Win32) и кнопка микрофона рядом со сферой Luma AI: 60 FPS звуковая волна, STT (`SpeechRecognition`), TTS (Web Speech + Windows SAPI5), фраза «Привет, Лума», текстовый ввод и реальные команды ОС + **Luma AI 2.0 (2 100+ параметров)**. |
| **🛡️ Неразрушимое восстановление панели задач Windows** | Полностью устранено исчезновение панели задач при выходе: флаг `shellShuttingDown` блокирует keeper-горутину, безусловное восстановление `Shell_TrayWnd`/`Shell_SecondaryTrayWnd` через `ShowWindow(SW_SHOW)` + `SetWindowPos(SWP_SHOWWINDOW)` + `WM_SETTINGCHANGE` + `SPI_SETWORKAREA`, Rust fail-safe (`SetConsoleCtrlHandler`) и `POST /api/kernel/taskbar/restore`. |
| **🔍 Стабильный CircleX Search** | Изолированный профиль `WebView2_Browser`, честная детекция защищённых сайтов и антибот-страниц (без обхода) с кнопками быстрого перехода в **Luma Browser (Chromium)** или выбранный браузер. |
| **⚡ Оптимизация & Roadmap 2.5.0** | Vite `manualChunks` (`react-vendor`, `lucide-vendor`, `studio-suite`), умная пауза поллеров при `document.hidden`, `snapCache` TTL `1200 мс`, `TCP_NODELAY` в Rust-шлюзе и официальная дорожная карта [`docs/ROADMAP_2.5.0.md`](docs/ROADMAP_2.5.0.md). |

---

## Сравнение редакций **Luma OS `2.1.2`**

| Возможности | `Luma OS 2.1.2 Base` | `Luma OS 2.1.2 Pro` | `Beta H26.12.8 (Архив)` |
| :--- | :---: | :---: | :---: |
| **Цикл обновлений** | Стабильный `2.x.x` | Стабильный `2.x.x` | Архивная бета `H26.12.x` |
| **Rust-ядро `LumaCore-RS 4.0` + Оболочка WebView2 + CircleX + Трей + DI 2.0** | ✅ Полностью | ✅ Полностью | ✅ |
| **Luma Browser 2.2.0 (вертикальные вкладки, папки, расширения, AdBlock Pro, Cookie, переводчик) + Статичная панель задач** | **✅ Полностью** | **✅ Полностью** | — |
| **23 автономных приложения (обновляются без ОС)** | ✅ Полностью | ✅ Полностью | 21 модуль |
| **Права в Windows** | Пользователь (без UAC) | **Полные права Администратора (UAC)** | Base или Pro |

---

## Скачать актуальную версию (`2.1.2`) и `Luma Browser 2.2.0`

Файлы полностью автономны (установка не требуется — просто скачайте и запустите):

| Сборка | Описание | Прямая ссылка |
| :--- | :--- | :--- |
| **👑 Luma OS 2.1.2 Pro (Стабильная · Рекомендуем)** | Полные права Администратора (UAC), статичная панель задач, всегда сгруппированная папка «Luma» | [**LumaOS_2.1.2_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Pro.exe) |
| **⬇️ Luma OS 2.1.2 Base (Стабильная)** | Версия без окна UAC при старте со всеми возможностями `2.1.2` | [**LumaOS_2.1.2_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Base.exe) |
| **🌐 Luma Browser 2.2.0 (Отдельное обновление)** | Вертикальные вкладки, единый трей, папки, расширения (`.zip`/`.crx`), удаление БД, 10 тем, AdBlock Pro + Element Zapper, Cookie, автопереводчик и новая иконка ([Патч-ноут](docs/patch_notes/PATCH_NOTES_BROWSER_2.2.0.md)) | [**LumaBrowser.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe) |
| **Beta H26.12.10** | **System Stability** · [Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.10.md) | [Base x64](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.10_Base.exe) · [Pro x64](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.10_Pro.exe) · [Browser 2.2.1-beta](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe) |
| **Beta H26.12.9** *(Архив Beta)* | Тест функций Luma OS 2.2 · [Патч-ноут](docs/patch_notes/PATCH_NOTES_H26.12.9.md) | [Base x64](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.9_Base.exe) · [Pro x64](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.9_Pro.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.9.apk) |
| **🦀 Beta H26.12.8 Pro (Архив Beta)** | Архивный бета-клиент `H26.12.x` с полным режимом оболочки поверх Windows и CircleX Search WebView2 | [**beta/LumaOS_H26.12.8_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.8_Pro.exe) |
| **🦀 Beta H26.12.8 Base (Архив Beta)** | Архивный бета-клиент `H26.12.x` без UAC | [**beta/LumaOS_H26.12.8_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.8_Base.exe) |

<details>
<summary><strong>Архив версий для отката (все 82 прошлых сборки сохранены в <code>builds/</code>)</strong></summary>

<br />

> Все прошлые сборки сохранены без удалений — вы можете в любой момент скачать нужную версию или откатиться внутри самой Luma OS через **Настройки → Обновления и откат**.

### Ветка `2.1_Horizon` (`builds/2.1_Horizon/` — 4 сборки)
- **2.1.1:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.1_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.1_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.1.1.md))
- **2.1.0:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.0_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.1_Horizon/LumaOS_2.1.0_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.1.0.md))

### Ветка `2.0_Horizon` (`builds/2.0_Horizon/` — 14 сборок)
- **2.0.5:** [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.5_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.0_Horizon/LumaOS_2.0.5_Base.exe) ([Патч-ноут](docs/patch_notes/PATCH_NOTES_2.0.5.md))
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

## Структура репозитория (`2.1.2` + Beta `H26.12.10`)

```text
L_H-3.0/
├── LumaOS_2.0.5_Pro.exe      # Актуальная стабильная Pro-сборка (полные права)
├── LumaOS_2.0.5_Base.exe     # Актуальная стабильная Base-сборка (без UAC)
├── beta/                     # Бета-тест сборки канала H26.12.x (H26.12.1 – H26.12.10)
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
├── docs/patch_notes/         # Все патч-ноуты (1.6.1 – 2.0.5 и H26.12.1 – H26.12.10)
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
