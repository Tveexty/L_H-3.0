<div align="center">

<img src="public/luma-horizon-blue.jpg" alt="Luma OS 2.0.3 (Horizon · LumaCore 3.0 · Base & Pro)" width="100%" style="border-radius: 18px;" />

<br />

# Luma OS 2.0.3 — **Horizon · LumaCore 3.0 (`Base` & `Pro`)**

**Флагманская высокоскоростная оболочка нового поколения для Windows 10 / 11 в фирменном стиле Luma Glass UI: нативная интеграция Wallpaper Engine (Steam Workshop), Luma Broadcast Studio с полными настройками OBS Studio и точной реальной телеметрией, чистая панель задач без иконки Luma, не обрезаемое окно погоды, полная интеграция рабочего стола Windows, Магазин приложений с GitHub OTA и Luma AI (2 100+ параметров).**

<p>
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.3"><img src="https://img.shields.io/badge/Release-v2.0.3%20Horizon%20(Base%20%26%20Pro)-2563eb?style=for-the-badge" alt="Release v2.0.3" /></a>
  <img src="https://img.shields.io/badge/Kernel-LumaCore%203.0.0%20%C2%B7%20120%20FPS-0ea5e9?style=for-the-badge" alt="LumaCore 3.0" />
  <img src="https://img.shields.io/badge/Wallpapers-Wallpaper%20Engine-a855f7?style=for-the-badge" alt="Wallpaper Engine" />
  <img src="https://img.shields.io/badge/Studio-OBS%201%3A1%20Settings-e11d48?style=for-the-badge" alt="Broadcast Studio" />
  <img src="https://img.shields.io/badge/Store-GitHub%20App%20OTA-10b981?style=for-the-badge" alt="Luma Store" />
</p>

<h3>
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.3_Pro.exe">👑 Скачать LumaOS_2.0.3_Pro.exe (Pro · Полные права)</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.3_Base.exe">⬇️ Скачать LumaOS_2.0.3_Base.exe (Base)</a>
  <br />
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.3">📦 Релиз v2.0.3</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_2.0.3.md">📝 Патч-ноут 2.0.3</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_2.0.2.md">📋 Патч-ноут 2.0.2</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="CHANGELOG.md">📜 Полный Changelog</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="LumaConnect_Android/README.md">📱 Luma Connect (Android)</a>
</h3>

</div>

> [!WARNING]
> **⚠️ Нестабильные старые сборки `1.6.4` – `1.6.6b`:**
> Старые сборки ветки `1.6.4`–`1.6.6b` помечены как нестабильные (подробности в [`builds/1.6_Nitrogen/WARNING.md`](builds/1.6_Nitrogen/WARNING.md)). Рекомендуем использовать актуальную **[Luma OS 2.0.3 Pro / Base](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.3)** или стабильную [`1.9`](builds/1.9_Fluorine/LumaOS_1.9_Pro.exe).

---

## Что нового в **Luma OS 2.0.3 (Horizon · LumaCore 3.0 · `Base` & `Pro`)**

| Функция | Описание |
| :--- | :--- |
| **🌌 Интеграция Wallpaper Engine (2.0.3)** | Автопоиск Steam-библиотек и подписок Workshop (`431960`) по всем дискам + ручной выбор пути: **видео-обои 60 FPS** и **HTML5/WebGL-обои** рендерятся нативно в Luma OS, **3D-сцены (`.pkg`)** транслируются через живой Win32-мост `WorkerW`, а `wallpaper64.exe` управляется (Пауза/Плей/Звук/Переключение) прямо из Настроек. |
| **🎬 Luma Broadcast Studio — 1:1 OBS Studio (2.0.3)** | **100% реальная телеметрия** (`CPU %`, `RAM ГБ`, реальный `FPS` и время кадра в `мс`, реальный пропуск кадров, живой битрейт `kb/s`, реальные `dBFS` VU-метры `-60..0 дБ` без фейков), **живой двуххолстовый Режим студии** (Предпросмотр + Программа), перетаскивание слоёв мышкой, реальный **Chroma Key**, подхват реальных мониторов/окон/аудиоустройств Windows и **все 7 разделов настроек OBS Studio** (Общие, Трансляция, Вывод Простой/Расширенный + 6 аудиодорожек, Аудио, Видео, Горячие клавиши, Расширенные HDR/сеть). |
| **🌤️ Полностью видимое окно погоды (2.0.3)** | Всплывающее окно погоды переведено на `React Portal` поверх всех слоёв (`z-index: 9999`) с динамическим расчётом позиции и строгим удержанием внутри границ экрана — больше не обрезается справа у края панели задач. |
| **🧼 Скрытие иконки Luma OS из панели задач (2.0.3)** | Нативный Win32-стиль `WS_EX_TOOLWINDOW` (со снятием `WS_EX_APPWINDOW`) + фильтрация собственного процесса Luma в ядре и UI — чёрная иконка `L•` больше не отображается ни на панели задач Windows, ни на панели задач Luma OS. |
| **🖥️ Полная интеграция рабочего стола Windows (2.0.2)** | Двустороннее живое зеркало `%USERPROFILE%\Desktop` и `%PUBLIC%\Desktop` с нативными иконками, миниатюрами, запуском и удалением в Корзину Windows + запрет наложения виджетов и иконок. |
| **🛍️ Магазин приложений Luma + GitHub OTA (2.0.2)** | Каталог встроенных программ с версиями, описаниями, удалением и независимым обновлением отдельных приложений напрямую из GitHub (`apps_manifest.json`). |
| **✨ Luma AI (2 100+ параметров) & Luma Connect (2.0.2)** | Расширенная база знаний (2 140+ параметров) + онлайн-поиск Wikipedia/DuckDuckGo + упрощённый Luma Connect (QR, экран смартфона, защита входа «Это вы?»). |

---

## Сравнение редакций **Luma OS 2.0.3 `Base` vs `Pro`**

| Возможности | `Luma OS 2.0.3 Base` | `Luma OS 2.0.3 Pro` |
| :--- | :---: | :---: |
| **Все новинки 2.0.3 (Wallpaper Engine, Broadcast Studio 1:1 OBS + точная телеметрия, чистое окно погоды, скрытие Luma на панели задач, Рабочий стол Windows, Магазин приложений, Luma AI 2 100+)** | ✅ Полностью | ✅ Полностью |
| **Права в Windows** | Пользователь (без UAC при старте) | **Полные права Администратора (UAC)** |
| **Отключение виртуальной памяти (0 МБ), Ядро в ОЗУ, глубокая оптимизация** | ✅ | ✅ **Полное системное применение** |
| **Провод (Ethernet/LAN), Wi-Fi, Steam-трекер, Второй экран 60 FPS** | ✅ | ✅ **Pro-маршрутизация и ускорение** |
| **Экран блокировки `Win+L` + Luma Face ID + Safe Recovery** | ✅ | ✅ **Полная системная интеграция** |

---

## Скачать актуальную версию (`2.0.3`)

Файлы полностью автономны (установка не требуется — просто скачайте и запустите):

| Редакция | Описание | Прямая ссылка |
| :--- | :--- | :--- |
| **👑 Luma OS 2.0.3 Pro (Рекомендуем)** | Полные права Администратора (UAC) и максимум системных модулей | [**LumaOS_2.0.3_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.3_Pro.exe) |
| **⬇️ Luma OS 2.0.3 Base** | Обычная версия без окна UAC при старте со всеми новыми функциями `2.0.3` | [**LumaOS_2.0.3_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.3_Base.exe) |

<details>
<summary><strong>Архив версий для отката (все 70 прошлых сборок сохранены в <code>builds/</code>)</strong></summary>

<br />

> Все прошлые сборки сохранены без удалений — вы можете в любой момент скачать нужную версию или откатиться внутри самой Luma OS через **Настройки → Обновления и откат**.

### Ветка `2.0_Horizon` (`builds/2.0_Horizon/` — 6 сборок)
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

## Структура репозитория (`2.0.1`)

```text
L_H-3.0/
├── LumaOS_2.0.1_Pro.exe      # Актуальная Pro-сборка (полные права)
├── LumaOS_2.0.1_Base.exe     # Актуальная Base-сборка (без UAC)
├── LumaConnect_2.0.apk       # Нативный Android-клиент Luma Connect 2.0 (GitHub OTA)
├── main.go                   # Точка входа ядра LumaCore 3.0 (embed dist + sources)
├── internal/
│   ├── core/                 # LumaCore 3.0, GPU WebView2-хост, RAM Preload, OTA-обновления
│   ├── ai/                   # Новый Luma AI 2.0, SystemBridge команд ОС, быстрый поиск
│   ├── system/               # Мультимониторность, Luma VPN, Luma Face ID (DPAPI), Notes, Explorer 2.0, Connect 2.0, Watchdog
│   └── ui_bridge/            # Потокобезопасный Win32-буфер (30 записей), Luma Shelf, Liquid Snap Layouts
├── src/                      # Интерфейс React + TypeScript + Tailwind (Luma Glass UI 2.0)
├── public/                   # Космические 4K-обои Luma Horizon 2.0 и коллекция обоев
├── builds/                   # Архив всех 66 прошлых .exe по веткам (для мгновенного отката)
├── docs/patch_notes/         # Все патч-ноуты (1.6.1 – 2.0.1)
├── _archive/legacy_code/     # Старые прототипы и архивный код
├── LumaConnect_Android/      # Мобильный компаньон Luma Connect 2.0 для Android
├── CHANGELOG.md              # Единый журнал изменений с навигацией
└── README.md
```

---

## Сборка редакций `Base` и `Pro` из исходников

```bash
npm install
npm run build

# Редакция Pro (полные права Администратора)
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w -H=windowsgui -X main.KernelEdition=pro" -o LumaOS_2.0.1_Pro.exe .

# Редакция Base (без окна UAC при старте)
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w -H=windowsgui -X main.KernelEdition=base" -o LumaOS_2.0.1_Base.exe .
```
