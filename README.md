<div align="center">

<img src="public/luma-horizon-blue.jpg" alt="Luma OS 2.0.4 (Horizon · LumaCore 3.0 · Base & Pro)" width="100%" style="border-radius: 18px;" />

<br />

# Luma OS 2.0.4 (2.0.4b) — **Horizon · LumaCore 3.0 (`Base` & `Pro`)**

**Критическое исправление `Win + L` (полное удаление кастомного окна блокировки + автоочистка реестра Windows) и мега-обновление 5 ключевых студий: Luma Broadcast Studio с полным функционалом OBS Studio, Luma Cut Studio Pro, Luma VPN Pro, Developer SDK Studio v4.0 и Luma Code Studio с Конструктором собственных приложений ОС.**

<p>
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.4b"><img src="https://img.shields.io/badge/Release-v2.0.4b%20Horizon%20(Base%20%26%20Pro)-2563eb?style=for-the-badge" alt="Release v2.0.4b" /></a>
  <img src="https://img.shields.io/badge/Broadcast-Full%20OBS%20Studio-e11d48?style=for-the-badge" alt="Broadcast Studio" />
  <img src="https://img.shields.io/badge/Cut%20Studio-18%20LUT%20%C2%B7%204K120-8b5cf6?style=for-the-badge" alt="Cut Studio" />
  <img src="https://img.shields.io/badge/Luma%20VPN-8%20Protocols%20%C2%B7%20DoH-10b981?style=for-the-badge" alt="Luma VPN" />
  <img src="https://img.shields.io/badge/Code%20Studio-OS%20App%20Builder-0ea5e9?style=for-the-badge" alt="Code Studio" />
</p>

<h3>
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.4b_Pro.exe">👑 Скачать LumaOS_2.0.4b_Pro.exe (Pro · Полные права)</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.4b_Base.exe">⬇️ Скачать LumaOS_2.0.4b_Base.exe (Base)</a>
  <br />
  <a href="https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.4b">📦 Релиз v2.0.4b</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_2.0.4b.md">📝 Полный патч-ноут 2.0.4 / 2.0.4b</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="docs/patch_notes/PATCH_NOTES_2.0.3.md">📋 Патч-ноут 2.0.3</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="CHANGELOG.md">📜 Полный Changelog</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="LumaConnect_Android/README.md">📱 Luma Connect (Android)</a>
</h3>

</div>

> [!WARNING]
> **⚠️ Нестабильные старые сборки `1.6.4` – `1.6.6b`:**
> Старые сборки ветки `1.6.4`–`1.6.6b` помечены как нестабильные (подробности в [`builds/1.6_Nitrogen/WARNING.md`](builds/1.6_Nitrogen/WARNING.md)). Рекомендуем использовать актуальную **[Luma OS 2.0.4b Pro / Base](https://github.com/Tveexty/L_H-3.0/releases/tag/v2.0.4b)** или стабильную [`1.9`](builds/1.9_Fluorine/LumaOS_1.9_Pro.exe).

---

## Что нового в **Luma OS 2.0.4 (2.0.4b · Horizon · LumaCore 3.0 · `Base` & `Pro`)**

| Функция | Описание |
| :--- | :--- |
| **🚨 Критический фикс `Win + L` (2.0.4b)** | **Полностью удалено кастомное окно блокировки `Win + L`** с запросом несуществующего пароля, убран перехват `Win + L` из хука клавиатуры Windows и добавлено **автоматическое удаление `DisableLockWorkstation` из реестра** при каждом запуске — профиль Windows больше никогда не блокируется сторонним экраном. |
| **🎥 Luma Broadcast Studio — Полный OBS Studio (2.0.4)** | Верхнее меню OBS (`Файл/Правка/Вид/Профиль/Коллекция сцен/Инструменты`), Профили и экспорт/импорт Коллекций сцен JSON, живые **Фильтры источников на холсте** (Цветокоррекция, Crop/Pad, Круглая/скруглённая маска, Прокрутка, Chroma Key), Z-порядок **↑/↓**, дублирование и трансформации (Вписать/Отразить/90°), **Расширенные свойства аудио** (dB, задержка мс, мониторинг, матрица дорожек 1–6), **Мастер автонастройки**, PNG-снимок вывода и живые переходы **Luma Wipe / Stinger**. |
| **🎬 Luma Cut Studio 2.0.4 Pro** | **Прямой импорт записей из Broadcast Studio в 1 клик**, **18 кино-LUT** (+6 новых), **маркеры глав + экспорт таймкодов для YouTube**, живой **Аудиоспектр** на холсте, дублирование клипов, PNG-снимок кадра, ползунок виньетки, 2 новых шаблона и экспорт **2K 1440p / 4K / 120 FPS / 25 Мбит/с**. |
| **🛡️ Luma VPN 2.0.4 Pro** | **8 протоколов** (`WireGuard`, `AmneziaWG`, `OpenVPN`, `VLESS`, `VMess`, `Trojan`, `Shadowsocks`, `Hysteria2`), импорт подписок по URL, **реальный параллельный TCP-пинг** и автовыбор самого быстрого узла, **Double VPN (Multi-Hop)**, зашифрованный **DoH DNS** (`Cloudflare/AdGuard/Quad9`), защита от утечек **WebRTC/IPv6**, **Split Tunneling по приложениям и доменам** и реальный **IP/ISP Leak Test**. |
| **🧪 Developer SDK Studio v4.0 (2.0.4)** | 6 профессиональных вкладок: **Live Kernel REST API Playground** (12+ пресетов, GET/POST, замер мс), **живой монитор FPS/DOM/JS Heap и Event Bus**, Студия тем, Студия плагинов, **Валидатор OTA-манифеста `apps_manifest.json`** и документация `window.LumaAppAPI`. |
| **🚀 Luma Code Studio — Свои приложения для ОС (2.0.4)** | Встроенный визуальный **Конструктор системных приложений ОС** (4 шаблона, подхват открытых вкладок HTML/CSS/JS, live-превью, настройка иконки/размера окна и системный мост `window.LumaAppAPI`) — созданные приложения устанавливаются прямо в **Приложения**, **Пуск** и **Магазин Luma** и открываются в нативных окнах ОС! |
| **🌌 Wallpaper Engine, Бэкап настроек & 120 FPS (2.0.3)** | Нативная интеграция Wallpaper Engine (Steam Workshop + WorkerW), экспорт/импорт всех настроек, чистая панель задач без иконки Luma, идеальное окно погоды и 60–120 FPS GPU-плавность окон. |

---

## Сравнение редакций **Luma OS 2.0.4b `Base` vs `Pro`**

| Возможности | `Luma OS 2.0.4b Base` | `Luma OS 2.0.4b Pro` |
| :--- | :---: | :---: |
| **Фикс `Win+L` + Все 5 обновлённых студий 2.0.4 (Broadcast Studio OBS, Cut Studio Pro, Luma VPN Pro, Developer SDK v4.0, Code Studio App Builder)** | ✅ Полностью | ✅ Полностью |
| **Права в Windows** | Пользователь (без UAC при старте) | **Полные права Администратора (UAC)** |
| **Отключение виртуальной памяти (0 МБ), Ядро в ОЗУ, глубокая оптимизация** | ✅ | ✅ **Полное системное применение** |
| **Провод (Ethernet/LAN), Wi-Fi, Steam-трекер, Второй экран 60 FPS** | ✅ | ✅ **Pro-маршрутизация и ускорение** |
| **Нативная блокировка Windows + Safe Recovery** | ✅ | ✅ **Полная системная интеграция** |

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
