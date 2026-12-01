# Архив устаревших прототипов и legacy-кода

В этой папке бережно сохранены ранние прототипы и неиспользуемые модули Luma OS, которые больше не участвуют в сборке актуальной версии **Luma OS 1.9 (Fluorine · F-10)**:

- `old_protatips/` — ранние прототипы (`launcher_hab2.4`, `LauncherHab3.0_CSharp`, ранний `Luma_Core`).
- `backend_dotnet/` — ранний экспериментальный C# прототип Miracast (полностью заменён встроенным нативным Go-движком `Luma AirDisplay` и модулем `internal/system/miracast*.go`).

Все актуальные модули ядра организованы в пакетах:
- `internal/core/` — центральное ядро LumaCore 2.1, HTTP/RPC сервер, WebView2, LumaShield, OTA/Откат, плагины;
- `internal/system/` — системные драйверы ОС, Watchdog, Safe Recovery экрана блокировки, сеть/Ethernet, виртуальная память, оптимизатор ОЗУ;
- `internal/ai/` — быстрый калькулятор, конвертер единиц/валют и AI-маршрутизация Spotlight;
- `internal/ui_bridge/` — умный буфер обмена (30 записей), полка Luma Shelf, пресеты и сохранение раскладок тайлинга окон.
