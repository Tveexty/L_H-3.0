# Luma OS 2.1.0 — Horizon Autonomy (`LumaCore-RS 4.0`)

**Дата релиза:** 21 декабря 2026  
**Канал:** Stable (`2.1.0` · `2.1.0-r1`)  
**Ядро:** Гибридное Rust-ядро `LumaCore-RS 4.0` + нативная оболочка Win32 WebView2  
**Редакции:** `LumaOS_2.1.0_Pro.exe` (полные права Admin) и `LumaOS_2.1.0_Base.exe` (без UAC)  
**Дорожная карта:** [`docs/ROADMAP_2.5.0.md`](../ROADMAP_2.5.0.md)

---

## Что нового в 2.1.0

### 1. Собственный полноценный браузер — **Luma Browser**
- Новый автономный модуль (`luma_browser`, v2.1.0) с вкладками, режимом **Инкогнито**, индикатором загрузки и стартовой страницей **Speed Dial**.
- Умный **Omnibox** (URL или поиск + автоподсказки `/api/kernel/browser/suggest` + выбор поисковика: DuckDuckGo, Google, Яндекс, Bing).
- Персистентные **Закладки** и **История** (`%APPDATA%\LumaOS\luma_browser_state.json`), переключатель **Luma Shield** (косметическая фильтрация рекламы и трекеров).
- Кнопка **Chromium (WebView2)** запускает изолированное нативное окно Chromium с профилем `%APPDATA%\LumaOS\WebView2_LumaBrowser` (настоящий HTTPS origin, без ограничений `X-Frame-Options` и CORS — работают Google, YouTube, Telegram Web, GitHub и Google Lens!).
- Кнопка **«Сделать браузером по умолчанию»** в 1 клик.

### 2. Полная автономность Luma OS (Браузеры, Файлы и Приложения)
- Новый раздел **Настройки → Автономность · Браузеры и файлы** ([`LumaAutonomyPanel`](../../src/components/LumaAutonomyPanel.tsx)):
  - Автоматический поиск установленных на ПК браузеров (**Luma Browser**, Google Chrome, Microsoft Edge, Mozilla Firefox, Яндекс Браузер, Brave, Opera, Opera GX, Vivaldi, Arc + пользовательский `.exe`).
  - Вся маршрутизация `http://` / `https://` в `/api/kernel/launch` подчиняется вашему выбору.
  - Настройка обработчиков файлов (веб-ссылки, изображения, видео, код, документы, папки) между приложениями Luma OS и Windows.
  - Кнопка прямого перехода в системные ассоциации Windows (`ms-settings:defaultapps`).
- **Настоящая автономность приложений:**
  - В `Luma App Store` добавлены модули `luma_browser` и `luma_voice` (23 автономных модуля + 3 системных ядра).
  - Удаление приложения теперь скрывает его сразу из панели задач, **меню Пуск**, списка приложений и автозапуска, а установка/обновление возвращает его обратно без изменения версии ОС.

### 3. Собственный голосовой ассистент — **Luma Voice**
- Новый автономный модуль (`luma_voice`, v2.1.0), глобальный хоткей **`Alt+V`** (в Rust Win32 `hotkeys_win32.rs`) и кнопка микрофона рядом со сферой Luma AI.
- Плавающий Liquid Glass-виджет с **60 FPS** живой звуковой волной (`AudioContext` + `AnalyserNode`), распознаванием речи (`SpeechRecognition`), тумблером фоновой фразы **«Привет, Лума»**, озвучкой ответов (Web Speech API + Windows SAPI5 TTS fallback) и **текстовым вводом команд**.
- Реальные системные команды (RU + EN): открытие приложений, сайтов и поиска в Luma Browser, громкость/без звука, пауза/следующий/предыдущий трек, запуск таймера, **CircleX Search**, восстановление панели задач Windows, время, телеметрия ПК и свободные вопросы через **Luma AI 2.0 (2 100+ параметров)**.

### 4. Критические исправления багов (аудит перед релизом)
- **Панель задач Windows больше НИКОГДА не пропадает при выходе из Luma OS:**
  - Устранена гонка между `exit_luma` (`sleep 300 ms`) и 650 мс keeper-горутиной (`shellShuttingDown atomic.Bool` мгновенно останавливает keeper и post-init горутину).
  - В `restoreWindowsShell()` убрано условие `if wasHidden`: панель задач восстанавливается **безусловно** с `ShowWindow(SW_SHOW)` + `SetWindowPos(SWP_SHOWWINDOW)` + `WM_SETTINGCHANGE` (фикс невидимого XAML taskbar в Windows 11) + гарантированный сброс `SPI_SETWORKAREA`.
  - В Rust-ядре добавлен fail-safe `restore_windows_taskbar_failsafe()` + перехват `SetConsoleCtrlHandler` (`CTRL_CLOSE`/`CTRL_LOGOFF`/`CTRL_SHUTDOWN`) и новый эндпоинт `POST /api/kernel/taskbar/restore`.
- **CircleX Search — стабильная работа со строгими сайтами:**
  - Устранён конфликт блокировки `UserDataFolder` WebView2 (панель переведена на отдельный профиль `LumaOS/WebView2_Browser`).
  - Прокси CircleX отправляет корректные навигационные заголовки, честно распознаёт страницы защиты/ограничений (HTTP 403/429/503, антибот-проверки — без их обхода) и отображает карточку быстрого перехода в **Luma Browser (Chromium WebView2)** или внешний браузер.
  - В JSON `/api/kernel/circlex/lens` добавлено поле `lens_requires_browser`, в интерфейсе — кнопка **«Luma Browser»**.
  - Вынесены регулярные выражения `reBetaVersion` и `reLensLink` на уровень пакета; добавлен `io.LimitReader` на обработчиках `launch`, `apps/launch`, `shell-mode`, `security/scan`; включён `TCP_NODELAY` в Rust-шлюзе.
- **Канал Stable в Rust-ядре:** `LumaCore-RS 4.0` теперь корректно разделяет `channel: "stable"` / `os_version: "2.1.0"` и `beta_version` для проверки единственного экземпляра и телеметрии `/api/kernel/rust/status`.

### 5. Оптимизация производительности
- **Vite Code Splitting:** `manualChunks` выделяет `react-vendor`, `lucide-vendor` и `studio-suite` + `cssCodeSplit: true` и `minify: 'esbuild'`.
- **Умная пауза в фоне:** ключевые `setInterval`-поллеры в `App.tsx` (телеметрия, окна Windows, ping, уведомления, live-sync) пропускают тики при `document.hidden === true`.
- **Снижение нагрузки на ядро:** `snapCache` TTL увеличен с `350 ms` до `1200 ms`, интервал опроса окон Windows увеличен до `3200–4500 ms`, включён `TCP_NODELAY` в Rust-шлюзе.

### 6. Дорожная карта `2.1.0 → 2.5.0`
- Добавлен файл [`docs/ROADMAP_2.5.0.md`](../ROADMAP_2.5.0.md) и визуальная карточка **Дорожной карты** прямо в **Настройки → О системе**.

---

## Архивация и файлы
- Актуальные стабильные сборки: `LumaOS_2.1.0_Pro.exe` и `LumaOS_2.1.0_Base.exe` в корне репозитория.
- Сборки `2.0.5` бережно перенесены в архив `builds/2.0_Horizon/` (**78** архивных сборок в `builds/`, **16** сборок в `beta/` — ничего не удалено).
