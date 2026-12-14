# Luma OS Beta H26.12.4 — Патч-ноут (Бета-тест клиент · Декабрь 2026)

> **Канал:** Бета-тест клиент (`H26.12.x`) · **Версия:** `H26.12.4` (26 год · 12 месяц · сборка 4) · **Дата:** 14 декабря 2026  
> **База стабильной ОС:** `2.0.5` (стабильный релиз `LumaOS_2.0.5_Pro.exe` / `LumaOS_2.0.5_Base.exe` не изменялся)  
> **Сборки бета-клиента:** `beta/LumaOS_H26.12.4_Pro.exe` и `beta/LumaOS_H26.12.4_Base.exe`

---

## 🦀 1. Гибридное ядро на языке Rust (`LumaCore-RS 4.0`)

Главный исполняемый файл Luma OS (`LumaOS_H26.12.4_Pro.exe` и `LumaOS_H26.12.4_Base.exe`) переписан на **Rust (`rust_kernel/`, Rust 1.100, Release LTO, без окна консоли `windows_subsystem = "windows"`)**:

- **Главный процесс и шлюз безопасности на `127.0.0.1:49216`:** каждый HTTP-запрос проходит проверку в Rust до попадания в подсистемы (анти-DNS-rebinding `Host`, строгий `Origin`, `POST + application/json`, лимит тела запроса и криптографический сессионный токен `X-Luma-Token`).
- **256-битный CSPRNG-токен сессии (`BCryptGenRandom` на Windows):** генерируется при каждом запуске, автоматически внедряется в `<meta name="luma-session-token">` и cookie `HttpOnly; SameSite=Strict` и проверяется в постоянном времени (constant-time compare).
- **Встроенный Rust Watchdog подсистем:** автоматически извлекает встроенный движок подсистем по SHA-256 в `%LOCALAPPDATA%\LumaOS\core_bin\`, запускает его на внутреннем loopback `127.0.0.1:49217` с флагом `LUMA_SUPERVISOR=rust` и автоматически перезапускает при сбое.
- **Новый эндпоинт диагностики Rust-ядра:** `GET /api/kernel/rust/status` возвращает телеметрию `LumaCore-RS 4.0 (Rust)`, статус шлюза безопасности и состояние нативного Win32-оверлея Dynamic Island 2.0.

---

## 🏝️ 2. Dynamic Island 2.0 — Баннер трека, Пословное караоке, Живая волна и Поверх всех окон

- **Баннер активного трека в плеере (`track_banner_enabled`):** в настройках Dynamic Island 2.0 добавлен тумблер «Баннер активного трека» — отображает живую полосу `СЕЙЧАС ИГРАЕТ · Название · Источник` с мягкой подсветкой в доминантный цвет обложки.
- **Пословная караоке-подсветка текста песен (`lyrics_word_highlight`):** движок `lrclib.net` теперь поддерживает Enhanced LRC (`<mm:ss.xx>`) и умную весовую синхронизацию по словам/знакам препинания (точность часов 60 мс), подсвечивая **именно то слово, которое поётся в данную секунду** с плавным бегущим акцентом!
- **Новый стиль плеера «Живая волна» (`flow_wave`) и анимированная волна таймлайна (`wave_seekbar_enabled`):** вместо плоской линии прогресса в плеере и мини-капсуле теперь плавно движется 60 FPS живая аудиоволна с интерактивной перемоткой кликом/перетягиванием и фоновыми волнами в цвет обложки.
- **Сверхплавные анимации:** пружинный движок `SpringPhysicsAnimator` обновлён до **4x sub-stepped semi-implicit Euler** с сохранением скорости, интегрированным каналом видимости и удалением конфликтующих CSS-переходов (`transition-transform`).
- **Полноценная работа поверх всех приложений Windows (`rust_kernel/src/island_win32.rs`):** нативный Win32 topmost-оверлей на Rust (`WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED`) с фиксированным 32-битным BGRA DIB-буфером без миганий DWM и динамическим `WM_NCHITTEST` теперь рендерит и **компактную капсулу**, и **раскрытую карточку** (с баннером трека, караоке по словам, 60 FPS живой волной, кликабельными кнопками `⏮ ⏯ ⏭`, перемоткой по волне, свайпами влево/вправо/вверх/вниз и эффектом Liquid Glass) поверх **Chrome, Telegram, Discord, VS Code, Проводника и рабочего стола Windows**, не перехватывая фокус окна!

---

## 🔧 3. Полное исправление всех 6 разделов аудита

### Раздел 1 — Фронтенд: утечки памяти, ресурсов и лишняя нагрузка
1. **`App.tsx` (`pushToast`):** убрано создание нового `AudioContext` на каждый тост — внедрён переиспользуемый синглтон `playSingletonToastBeep`.
2. **`LumaCutStudioWindow.tsx`:** добавлен трекинг всех `URL.createObjectURL` через `Set` с отзывом при замене/экспорте/размонтировании, очистка `mediaElementsRef` при удалении клипов и корректная остановка старого `audioElRef` (`pause()` + очистка `src`).
3. **`LumaBroadcastStudioWindow.tsx`:** добавлен отзыв blob URL после скачивания записи, закрытие `desktopAudioCtxRef` и остановка треков `displayStreamRef` в обработчике `ended`.
4. **`LumaBroadcastStudioWindow.tsx` (аудиометры):** 60-мс интервал теперь запускается только при активном аудиопотоке и переиспользует один `Float32Array` в `useRef`.
5. **`IslandProviders.ts`:** убран `downloads` из массива зависимостей `useEffect` (интервал больше не пересоздаётся каждые 850 мс) + корректное закрытие `AudioContext` сигнала таймера.
6. **`App.tsx` и `DexWindow.tsx`:** тикающие каждую секунду часы вынесены из корня `App.tsx` в изолированный компонент `<LumaLiveClockPreview />`, колбэки окон стабилизированы через `useCallback`, а `React.memo` в `DexWindow` усилен кастомным компаратором и ref-колбэками.

### Раздел 2 — Go-подсистемы: гонки данных, утечки ресурсов и нагрузка
1. **`vpn.go` и `app_store.go`:** устранены гонки данных записи/инициализации под `RLock()` — переведено на `Lock()` с глубоким копированием всех слайсов до `Unlock()`.
2. **`kernel_main.go` (`/api/kernel/location`):** чтение `kernel.location.Detected` защищено `kernel.mu.RLock()/RUnlock()`.
3. **`kernel_island_overlay_win.go`:** добавлен кэш `cachedDIBSurface` для GDI `memDC` и `CreateDIBSection` (пересоздаются только при смене размеров и освобождаются при остановке).
4. **`system_windows_pro.go`:** кэширование `screenCaptureCache` (единый пиксельный буфер, `RGBA`, `memDC` и `hBmp` на разрешение вместо аллокации ~33 МБ/кадр на 4K).
5. **`kernel_second_screen_182.go`:** заменён `http.DefaultClient` без таймаута на выделенный `http.Client` с `DialTimeout: 5s` и `ResponseHeaderTimeout: 5s`.
6. **`connect20_comms.go`:** заменён 33-мс busy-тикер MJPEG на событийный `sync.Cond` с `context.AfterFunc` (нулевая нагрузка ЦП без новых кадров).
7. **Ограничение тел запросов:** обёрнуты `r.Body` в `http.MaxBytesReader` / `io.LimitReader` в `kernel_main.go`, `faceid.go`, `connect20_comms.go`, `vpn.go` (защита от OOM).

### Раздел 3 — Android (`LumaConnect_Android/`)
1. **`ScreenMirrorService.java`:** зарегистрирован `MediaProjection.Callback` до `createVirtualDisplay` (фикс краша `IllegalStateException` на Android 14/15), заменён `new Thread` на один `ExecutorService` с пропуском кадра при занятости, освобождение старых `VirtualDisplay`/`ImageReader` при повторном `onStartCommand` и в `onDestroy`.
2. **`MainActivity.java` (файлы):** потоковая отправка чанками (`setChunkedStreamingMode(65536)` + `try-with-resources`, без загрузки видео целиком в RAM).
3. **`MainActivity.java` (цикл экрана ПК):** `WeakReference<MainActivity>` + `stopPcScreenLoop()` перед повторным запуском и в `onDestroy()`.
4. **`GitHubUpdater.java`:** строгое закрытие соединений (`conn.disconnect()` в `finally`), проверка HTTPS-домена GitHub и потоковая проверка SHA-256.
5. **`MainActivity.java` (громкость):** относительное изменение громкости (`delta: -5 / +5`) вместо жёстких 35 и 85.
6. **`UnlockGuardService.java`:** переход на Long-Polling (`?wait_ms=12000`) с экспоненциальным backoff и передачей PIN строго в заголовке `X-Luma-Pin` (не в URL).
7. **Синхронизация и безопасность сборки:** синхронизированы `build.gradle.kts`, `AndroidManifest.xml`, `version.json` (`com.lumaos.connect`, v`2.0.4`), удалён осиротевший `MainActivity.kt`, удалён закоммиченный `luma_connect_release.jks`, а `build_apk.sh` читает секреты из переменных окружения.

### Раздел 4 — Логические баги и сломанная функциональность
1. **`LumaAutoTranslator.ts`:** добавлена `lastTranslatedTextMap` и поддержка `data-no-translate` — `MutationObserver` больше не перезаписывает обновляющиеся `%` батареи/ЦП и таймеры старым переводом.
2. **`kernel_updater_ai.go`:** `regexp.MustCompile` вынесен на уровень пакета; исправлен `compareSemver` по SemVer 2.0.0 (`2.0.5` новее `2.0.5-beta`).
3. **`LumaDesktopCanvas.tsx`:** исправлен план питания `'powersaver'` → `'saver'`.
4. **`LumaCodeStudioWindow.tsx`:** добавлена транспиляция TypeScript перед выполнением и запуск пользовательского JS/TS в изолированном Web Worker.
5. **`App.tsx`:** исправлен `handleToggleDynamicIsland` (`prev => !prev`) + синхронизация через `luma-island-v2-external-toggle`.
6. **`kernel_main.go` (`copyPathRecursive`):** защита от копирования каталога внутрь самого себя (`filepath.Rel`), пропуск симлинков (`os.Lstat`) и лимит глубины.
7. **`kernel_main.go` (`sourceAliasMap`):** исправлена ссылка на `internal/ai/luma_ai_20.go`.
8. **`vpn.go`:** убрана фейковая подстановка `Connected = true` и `VirtualIP = "10.66.0.2"` без системного VPN-движка — добавлена реальная проверка `sing-box`/`wireguard`/`openvpn` в `PATH` и честный статус `profile_manager_only`.

### Раздел 5 — Критические уязвимости безопасности и защита данных (все 12 пунктов)
1. **HTTP `:49216` и TCP `:49215`:** криптографический сессионный токен `X-Luma-Token`, проверка `Host`/`Origin`, строгий `POST + application/json` на `/exec`, `/launch`, `/power`, `/vault/auth`, `/fs`, `/vfs`, и авторизация токеном на TCP `:49215`.
2. **Private Vault (`kernel_carbon_15.go`):** проверка `old_password` перед сменой/отключением защиты, атомарная перешифровка всех блобов через temp+`Sync()`+`Rename` до смены `v.key`, удаление исходника строго после проверки записи и размера на диске, `subtle.ConstantTimeCompare` и блокировка после 5 неудачных попыток.
3. **Ключи VFS и HMAC (`kernel_main.go`):** 512-битная генерация через `crypto/rand`, хранение в `vfs_master.key` под Windows DPAPI / `0600` с бесшовной одноразовой миграцией старых хранилищ.
4. **Face ID (`faceid.go`):** проверка `X-Luma-Token` на `/enroll`, `/config`, `/delete` + серверная проверка разнообразия кадров и защита от повтора статичного вектора.
5. **App Store (`app_store.go`):** экранирование `html.EscapeString` (фикс XSS), валидация `^[a-zA-Z0-9_-]{1,64}$` и проверка `filepath.Rel` перед `os.RemoveAll` (фикс удаления `..`).
6. **Wallpaper Engine (`wallpaper_engine.go`):** строгий `isWithinBaseDir` через `filepath.Rel` (устранён обход соседних каталогов с общим префиксом).
7. **`/api/kernel/fs/raw`:** белый список пользовательских каталогов, требование сессионного токена и `Content-Security-Policy: sandbox` + `X-Content-Type-Options: nosniff` + `attachment` для `.svg`.
8. **Second Screen (`kernel_second_screen_182.go`):** добавлена проверка `verifyPIN` и убран `Access-Control-Allow-Origin: *` на `handlePushIncomingFrame`.
9. **Luma Connect 2.0 (`connect20_comms.go`):** строгий `ConstantTimeCompare` для `ChallengeID` + проверка PIN/токена; убрано автоматическое `Paired = true` в `PhoneFrame`.
10. **Устранение `new Function` и shell-инъекции:** в `LumaCalculatorWindow` внедрён безопасный рекурсивный математический парсер; пользовательский JS в `LumaCodeStudioWindow`, `LumaCustomWidgetBuilder` и `LumaDesktopCanvas` выполняется в изолированном Web Worker; скрипты в `/api/kernel/exec` передаются структурированно `{ program, args }` без shell-кавычек.
11. **`LumaModularAppHost.tsx`:** удалён `allow-same-origin` из `sandbox` iframe (полная изоляция origin + обмен через `postMessage`).
12. **Секреты Android:** удалён закоммиченный `luma_connect_release.jks`, `*.jks`/`*.keystore` добавлены в `.gitignore`, `build_apk.sh` читает пароли только из переменных окружения.

### Раздел 6 — Очистка мёртвого кода и лишнего веса (>13 МБ)
- Удалены неиспользуемые компоненты `LumaGrid20x30Window.tsx` (включая `go:embed` в `main.go`), `TileGridHome30.tsx`, `LumaSystemLockScreen.tsx`, `LumaSuperDeviceWindow.tsx`.
- Удалены 4 вшитых `.zip` архива из `public/` (~8.2 МБ), 2 лишние копии `LumaConnect_2.0.apk`, 7 дубликатов обоев из `src/assets/` (~4.9 МБ) и 21 одинаковый файл-заглушка `apps/*/bundle.html`.
