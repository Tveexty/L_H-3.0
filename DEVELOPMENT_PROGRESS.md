# Luma Ecosystem — Прогресс разработки

**Ветка базы:** `main` @ `f1edcff` (опубликованы Android Office Suite и Cut Studio `1.5.0` / `versionCode=10500`, Windows `2.3.2`)
**Целевые версии Этапов 1–2:**
- Android **Luma Cut Studio** `1.6.0` (`versionCode=10600`, `os.luma.cut`) — тестовый APK в `build/mobile-1.6.0-test/LumaCutStudio_Android.apk` (16 МБ, SHA-256 `79bb5d71d70cf8c700e30fd9b357383cbe28011eef59fabc619f2429b4df6d2f`, тестовая подпись v3, **не** для публикации)
- Android **Luma Office Suite** `1.6.0` (`versionCode=10600`, `os.luma.office`) — тестовый APK в `build/mobile-1.6.0-test/LumaOfficeSuite_Android.apk` (3.7 МБ, SHA-256 `d48301c7d662215f631dbcac403416042a752eaa0f53eaf09e3cddd3be408902`, тестовая подпись v3, **0** `uses-permission` — 100% офлайн)
- Windows **Luma Cut Studio** `2.4.0` (`cut_studio`) — `build/desktop-2.4.0-test/Apps/LumaCutStudio.exe` (24 МБ, SHA-256 `53ab500efc1f68ae1b5c3dc4cce2f8445eab71e072f029321520675a6f941099`, без подписи `LUMAEXE2`)
- Windows **Luma Office Suite** `2.4.0` (`office_suite`) — `build/desktop-2.4.0-test/Apps/LumaOffice.exe` (12 МБ, SHA-256 `f4f25bdd940a8b75cee8abeb04e0477903d9a0653613b51432330e6f747d84d1`, без подписи `LUMAEXE2`)
- `os.luma.code`, `builds/`, `products/*.json` — **не изменялись**, `git push` — **не выполнялся**

## Статус этапов

### Этап 1 — Luma Cut Studio + HyperMotion (Windows и Android) — ЗАВЕРШЁН И ПРОВЕРЕН
- [x] **Шаг 1**: Синхронизация `f1edcff`, установка `ffmpeg`/`poppler-utils`/`mingw-w64`/`python-docx`/`openpyxl`, `npm ci`, извлечение 4-ABI FFmpeg 8.0.1 `.so` и `COPYING.LGPLv2.1` из `builds/mobile-1.5.0/LumaCutStudio_Android.apk`.
- [x] **Шаг 2**: Исправление ошибок Cut 1.5 и Android-контейнера (`render-plan.js`, `color.js`, `grade-gpu.js`, `sequence.js`, `cut-project.js`, `native-export.js`, `proxy.js`, `common.js`, `transfer.js`, `compositor.js`, `Editor.java`, `RenderService.java`, `manifest.py`, `build.sh`).
- [x] **Шаг 3**: Движок **Luma HyperMotion** (`products/mobile/hypermotion/{schema,engine,templates,editor-ui}.js`, 22 шаблона, чистый XML-парсер, линтер, детерминированный `seekComposition`).
- [x] **Шаг 4**: Pro NLE-модули (`products/mobile/studio/{ai-bridge,vision,color-pro,audio-pro,timeline-ui}.js`, `cut-pro.css`), разделение `cut-core.js` и тонкого Android-входа `cut.js`.
- [x] **Шаг 5**: Единый Windows Cut Studio 2.4.0 (`internal/system/cut_render.go`, расширение `internal/ai/creative.go`, `internal/core/standalone.go`, `internal/core/kernel_main.go`, `rust_kernel/src/proxy.rs`, `src/standalone/cut-bridge.ts`, `src/components/LumaCutStudioWindow.tsx`).
- [x] **Шаг 6**: Автоматизация подписанной сборки и публикации (`.github/workflows/release-cut-office.yml`, `docs/RELEASE_SECRETS.md`).
- [x] **Шаг 7**: Полная верификация пройдена.

### Этап 2 — Luma Office Suite (Word, Excel, PowerPoint — Windows и Android) + Flagship Polish — ЗАВЕРШЁН И ПРОВЕРЕН
- [x] **Android Excel**: сохранены 258 базовых функций (`#catalogFn`), добавлена категория `Excel 365`, RU-алиасы, кириллический токенизатор, `definedNames`, динамические массивы и `#ПЕРЕНОС!`, мультидиаграммы OOXML (`writeCharts`/`readCharts`, **все 11 типов** с `<c:extLst><c:lumaType>` для `histogram`/`waterfall`/`combo`), конструктор сводных таблиц + срезы + `% от итога`, автоопределение `UTF-8 / Windows-1251` для CSV, выделение ссылок, маркер автозаполнения, произвольное закрепление областей, группировка строк, **`#textToCols` (Текст по столбцам)**, **цвет ярлычка листа `#sheetColor` с OOXML `<sheetPr><tabColor>` round-trip** (`formats.js` + `workbook-xml.js`), **`Мин`/`Макс` в `#sheetStatus`**.
- [x] **Android Word**: 10 вкладок ленты сохранены, постраничный просмотр и A3, пресеты стилей таблиц (`#tblBlue`, `#tblGreen`, `#tblPlain`), `#imageTools`, формулы, WordArt, фигуры, водяной знак и колонтитулы, построчный просмотр/принятие/отклонение правок (`diffHunks`/`applyHunkDecision`) с сохранением `"Принять все"` / `"Отклонить все"`, ветки комментариев (ответы + «Решено»), **ГОСТ-диалог `#bibliography`**, **разделители страниц `— Страница N —` в `word-pro.js`**, расширенная ширина `#family` (`148px` — `Times New Roman` без обрезки).
- [x] **Android PowerPoint**: таблицы `<a:tbl>`, диаграммы, фигуры (`star5`, `callout`, `line` и др.), `Shift+клик` мультивыбор, группировка/разгруппировка (`groupId`), маркер поворота и направляющие привязки, `Образец слайдов`, `Таймлайн анимаций`, панель докладчика, сохранение активной вкладки Ribbon при `render()`, **все 11 вкладок + `"Что вы хотите сделать?"` + `"Общий доступ"` в одну строку без обрезки**, **живые миниатюры `.thumbMini` с тёмной подложкой заголовка**, **встроенный инспектор `#objInspector`**, **разнесённые координаты фигур** (звезда не перекрывает подзаголовок и диаграмму).
- [x] **Windows Go OOXML движок** (`internal/core/kernel_office_151.go` + `kernel_office_151_test.go`, чистая stdlib): Windows-1251 CSV, последовательный HTML→DOCX с **настоящими `<w:ins>`, `<w:del>`, `<w:delText>`, `<w:hyperlink>` (с внешними rels), `word/footnotes.xml` (`<w:footnoteReference>`),** таблицами, изображениями, секциями, колонтитулами и ветками комментариев; XLSX с `isStrictExcelNumber`, **`<sheetPr><tabColor>`**, **`<dataValidations>`**, `<mergeCell>`, парсингом комментариев и диаграмм (`ShowLegend`/`ShowLabels`), `freeze_panes`, `definedNames`, `outlineLevel`; PPTX с **`OfficeSlideMaster` (колонтитул и `N / M` на слайдах)**, 18 `prstGeom`, нативными диаграммами, `<p:transition>`, `notesSlides`.
- [x] **Windows React UI** (`src/components/office/{officeTypes.tsx,excelFormulas.ts,LumaExcelEditor.tsx,LumaWordEditor.tsx,LumaPowerPointEditor.tsx}`, `src/components/LumaOfficeSuiteWindow.tsx`):
  - **0 `window.prompt()`**, **0 `Function(` / `eval(`**, **0 импортов `src/App.tsx`**.
  - **Word**: тематическое модальное окно `insertModal` (WordArt с 6 пресетами, фигуры с цветом, гиперссылки с валидацией URL, сноски с живым блоком внизу листа и синхронизацией в DOCX, ГОСТ-библиография, перекрёстные ссылки с живым переходом к заголовку), расширенная галерея из 10 формул + ввод своей формулы, контекстные панели таблиц и рисунков, **нативный DOM-слушатель `beforeinput` для Track Changes (`<ins>`/`<del>`)** с поддержкой кириллицы/IME, компактная лента «Главная» (все 5 групп целиком помещаются на `1280px`), убраны устаревшие строки версий (`Luma Word 1.9`, `1.5.4 Carbon`, `LumaCore 1.4.7`).
  - **Excel**: модальные окна для выпадающих списков, примечаний, переименования листа и «Текст по столбцам», панель «Найти / Заменить» (`Ctrl+F`/`Ctrl+H`), контекстное меню ярлычков листов с цветом (`tabColor`), предпросмотр печати A4, `Мин`/`Макс` в строке состояния, CSP-безопасный `evalSafeArithmetic`, Excel 365 и 10 типов диаграмм.
  - **PowerPoint**: синхронизация `onMasterChange`, сохранение индивидуального фона слайдов при пустом фоне `Slide Master` + кнопка «Сброс», живые миниатюры `renderMiniSlide` в левой рейке и сортировщике, сворачиваемый правый инспектор `Формат объекта` (`w-60`), панель `Область анимации` с Gantt-шкалой и перестановкой, экспорт слайда в PNG `1920×1080`, **пропорциональное масштабирование текста на слайдах через `container-type: inline-size` + `cqw`**.
- [x] **Тесты**: `products/mobile/office.test.js` (расширен до 11 типов диаграмм + `tabColor`), `scripts/test-office-16.py`, `scripts/test-desktop-office.py` (новый E2E-скрипт для автономного `LumaOffice.exe`).

## Результаты верификации (Этапы 1, 2 и Flagship Polish Pass)
- Статические проверки: `rg -n "window\.prompt|Function\(|eval\(" src/components/office/ src/components/LumaOfficeSuiteWindow.tsx` → **0 совпадений**; `rg -n "from ['\"].*App['\"]" ...` → **0 совпадений**.
- `node --test products/mobile/editor.test.js products/mobile/render.test.js products/mobile/hypermotion.test.js products/mobile/office.test.js` → **25/25 PASS** (`fail 0`).
- `go test -race ./internal/...` → **PASS** (включая 4/4 `TestOffice*`).
- `npm run lint && npm run build` (`tsc --noEmit` + Vite) → **PASS** (0 ошибок).
- `aapt2 dump badging build/mobile-1.6.0-test/LumaOfficeSuite_Android.apk | grep -E "package:|uses-permission"` → `os.luma.office` `10600` / `1.6.0`, **0 строк `uses-permission`**.
- `LUMA_OUT_DIR=build/mobile-1.6.0-test python3 scripts/test-mobile-14.py` → **PASS**.
- `LUMA_OUT_DIR=build/mobile-1.6.0-test python3 scripts/test-office-16.py` → **PASS** (`ALL OFFICE 1.6.0 CHECKS PASSED`, 0 переполнений на `320×635`, `760×380`, `820×1090`, `1190×760`).
- `LUMA_OUT_DIR=build/mobile-1.6.0-test python3 scripts/test-cut-16.py` → **PASS** (`ALL CUT 1.6.0 CHECKS PASSED`).
- `python3 scripts/build-standalone.py --out build/desktop-2.4.0-test office_suite cut_studio` → **PASS** (`LumaOffice.exe` 12 МБ, `LumaCutStudio.exe` 24 МБ).
- `LUMA_OUT_DIR=build/desktop-2.4.0-test python3 scripts/test-desktop-office.py` → **PASS** (`ALL DESKTOP OFFICE TESTS PASSED`: Word `<w:ins>`/`word/footnotes.xml`/`<w:hyperlink>`, Excel `SEQUENCE`/`<tabColor>`/`<dataValidations>`, PowerPoint инспектор/таймлайн/Slide Master/PPTX).
- `LUMA_SCREENSHOTS=build/desktop-2.4.0-test python3 scripts/test-standalone.py office_suite cut_studio` → **PASS** (`office_suite`, `cut_studio`).
- Визуально проверены все 6 скриншотов:
  - Android: `build/mobile-1.6.0-test/{Word-16.png,Excel-16.png,PowerPoint-16.png}` — чисто, без обрезки и перекрытий.
  - Windows: `build/desktop-2.4.0-test/{desktop-word.png,desktop-excel.png,desktop-ppt.png}` — чисто, без обрезки и перекрытий.
- `git status`: **0** изменений в `builds/`, `products/*.json`, `os.luma.code`; `git push` не выполнялся.

## Найденные и исправленные ошибки во время проверки
### Flagship Office Polish Pass
1. `internal/core/kernel_office_151.go`: добавлены поля `ShowLegend`/`ShowLabels` в `OfficeExcelChart` (не компилировалось после расширения `parseXLSXChartXML`) и теги `a|sup` в `htmlInlineTok` (без них `<w:hyperlink>` и `<w:footnoteReference>` не попадали в DOCX).
2. `src/components/office/officeTypes.tsx` / `LumaPowerPointEditor.tsx`: добавлены `merges?: string[]` в `OfficeSheet` и заменён `el.src` → `el.imageSrc` в `renderMiniSlide`.
3. `products/mobile/workbook-xml.js`: добавлено явное расширение `./formulas.js` для совместимости с Node ESM-тестом.
4. `src/components/office/LumaWordEditor.tsx`: синтетический React `onBeforeInput` не перехватывал ввод кириллицы в Chromium `contentEditable` — переведено на нативный `el.addEventListener('beforeinput', ...)`.
5. `src/components/office/LumaPowerPointEditor.tsx`: фон `Slide Master` по умолчанию был `#ffffff` и перетирал тёмный градиент слайдов — изменено на `""` (пусто = сохранять фон слайдов) с кнопкой «Сброс»; добавлен внутренний `container-type: inline-size` + `cqw` для пропорционального масштабирования текста слайда при открытых панелях.
6. `products/mobile/ribbon.css` и `office.js`: расширен `#family` (`148px`), ужаты вкладки PowerPoint для размещения всех 11 вкладок + поиск + «Общий доступ» в одну строку, добавлена подложка под заголовками миниатюр, разнесены координаты фигур (`nObj >= 2 → x:0.58, y:0.05`).

### Этап 2 (базовый проход Luma Office Suite)
1. `word-ribbon.js`/`word.js`: `d.__syncOverlays` заменено на `WeakMap`-хелпер `syncWordOverlays(doc)` (исправлен `DataCloneError` в IndexedDB).
2. `word-pro.js`: защита `editor.isDestroyed` + `try/catch` в таймере `blur`.
3. `formulas.js`: подмена RU-алиасов только перед `(` или для `ИСТИНА`/`ЛОЖЬ`.
4. `sheets.js`: показ `display(id)` при фокусе на пустую spill-ячейку.
5. `excelFormulas.ts`/`officeTypes.tsx`: `Function(...)` заменён на CSP-безопасный `evalSafeArithmetic`.
6. `office.js`/`ribbon.css`/`charts-ui.js`/`slide-pro.js`: сохранение вкладки Ribbon, горизонтальные кнопки карточек диаграмм, SVG `100%` для диаграмм PPT, разнесены координаты таблицы и диаграммы.

### Этап 1 (Luma Cut Studio)
1. `cut-project.js`, `studio/timeline-ui.js`, `internal/system/cut_render.go`, `products/mobile/common.js`, `products/addons.json` (возвращён к `HEAD`).

## Известные ограничения / что требует проверки на реальном железе
- Тесты Android проводились в Chromium с имитацией WebMessagePort-моста (необходима проверка на физическом Android 9+ устройстве / эмуляторе: `h264_mediacodec`/`nv12`, DeX, стилус, `RECORD_AUDIO`, фоновый экспорт, открытие/сохранение файлов в MS Word / Excel / PowerPoint).
- Боевая подпись APK/EXE и публикация в `main` / Luma Store требуют подтверждения пользователя и настройки GitHub Secrets из `docs/RELEASE_SECRETS.md`.

## Исправление багов по отзыву пользователя (Word многостраничность + Excel размеры ячеек)
- [x] **Word (Windows) — многостраничная вёрстка без выхода текста за листы** (`src/components/office/LumaWordEditor.tsx`): добавлены `pageStackRef`/`headerRef`/`footnotesRef`/`layoutParamsRef`, очистка временных отступов `cleanPaginationHtml()` (не попадают в `docHtml`/DOCX), детерминированный `paginateAndMeasure()` с выталкиванием блоков из зоны нижнего колонтитула и межстраничного разрыва (включая ручные разрывы), `ResizeObserver` + `document.fonts.ready`, строго целочисленная высота стека `totalSheetHeight = pageCount * pageHeightPx + (pageCount - 1) * pageGapPx`.
- [x] **Word (Android) — синхронизация листов и разделителей** (`products/mobile/office/word-pro.js`, `word.js`, `ribbon.css`): замер натуральной высоты с привязкой `paper.style.minHeight` к целому числу страниц, защищённый `ResizeObserver` (`lastAppliedH`/`lastWidth`), `syncWordOverlays(d)` при каждом `editor.on("update")`, вывод `· N стр.` в `#stats`, обновлённый стиль полосы `.paperPageBreakMarker`.
- [x] **Excel (Windows + Go OOXML) — изменение ширины столбцов и высоты строк** (`src/components/office/LumaExcelEditor.tsx`, `src/components/LumaOfficeSuiteWindow.tsx`, `internal/core/kernel_office_151.go`, `kernel_office_151_test.go`): явный `<colgroup>` + ширина `<table>`, Pointer Events маркеры `data-col-resize`/`data-row-resize` с двойным кликом для автоподбора и `resizeGuardRef`, кнопка «Размер» и модальное окно `cellSize` (без `window.prompt()`), поле `RowHeights` в `OfficeSheet`, парсинг и сериализация `<col customWidth="1">` и `<row ht="..." customHeight="1">` с round-trip тестом в Go.
- [x] **Excel (Android) — поколоночная ширина и построчная высота** (`products/mobile/sheets.js`, `sheet-ribbon.js`, `workbook-xml.js`, `formats.js`, `style.css`, `ribbon.css`, `office.test.js`): `<colgroup>`, O(customKeys)-смещения `colW`/`rowH`/`colOffset`/`rowOffset`/`colAtX`/`rowAtY` (виртуализация `XFD1048576` сохранена), Pointer Events `.colResize`/`.rowResize` с живым предпросмотром и двойным кликом для автоподбора, CSS `--r-h` для высоты `<input>`, обновлённые диалоги «Размеры» / «Автоподбор ширины» / «Сбросить размеры», чистые ESM-хелперы `writeColsXML`/`readSheetDims` + `<row ht customHeight="1">` и модульный тест round-trip.
- **Проверка**: `CLEAN_PROMPT_EVAL`, `CLEAN_APP_IMPORT`, `node --test` **26/26 PASS**, `go test -race ./internal/...` **PASS**, `npm run lint && npm run build` **PASS**, `aapt2 dump badging` → **0 `uses-permission`**, `test-standalone.py office_suite` **PASS**, `test-desktop-office.py` **PASS** (4 листа Word / 0 overflowers / 0 gap crossers, Excel resize `108→198w` / `26→71h` + `cellSize` + XLSX), `test-mobile-14.py` **PASS**, `test-office-16.py` **PASS** (Word multi-page 2 стр. / 1 маркер, Excel resize + XLSX). Скриншоты `desktop-word-multipage.png`, `desktop-word.png`, `desktop-excel.png`, `Word-16.png`, `Excel-16.png` визуально проверены.

## Luma Cut Studio 1.6.3 (Android `os.luma.cut` + Windows `LumaCutStudio.exe`) — ЗАВЕРШЕНО И ПРОВЕРЕНО (ЛОКАЛЬНЫЕ ТЕСТОВЫЕ СБОРКИ)
- **Артефакты (без `git push` и без GitHub Release):**
  - Android Cut Studio `1.6.3` (`versionCode=10603`, `os.luma.cut`, тестовая подпись v3): `build/mobile-1.6.3-test/LumaCutStudio_Android.apk` (17 МБ, SHA-256 `69da1a2a7735cb4ddbb9b00078e045d611735b9873f7d93e25dc9f6b294f9433`, содержит `assets/dusk.webm` 978 835 Б и `assets/cover.jpg` 45 986 Б).
  - Android Office Suite `1.6.3` (`versionCode=10603`, `os.luma.office`, тестовая подпись v3): `build/mobile-1.6.3-test/LumaOfficeSuite_Android.apk` (3.7 МБ, SHA-256 `e5022b4ca16933c436841ae50b7343927e5c583066a3c6ebe5367e1800b6a4bc`, **0** `uses-permission`, **без** демо-видео).
  - Windows Cut Studio (`cut_studio`, PE32+ GUI x86-64, без подписи `LUMAEXE2`): `build/desktop-2.4.0-test/Apps/LumaCutStudio.exe` (25 МБ, SHA-256 `edf1db52cecfde45b79ae2672e2ade37149c865b7175747091b1204c0c2b0374`, встроенный `/cut-demo/dusk.webm`).

### Ключевые доработки и новые возможности
- **HyperMotion (`products/mobile/hypermotion/{engine,templates,editor-ui}.js`)**: расширено до **52 шаблонов в 8 категориях** (включая 18 шаблонов «Движение» из CutLab и 12 новых Pro-шаблонов), **24 детерминированных `HYPER_TRANSFORMS`**, тип графика `equalizer`, поиск `#hmSearch`, троттлинг превью 65 мс с пропуском скрытых карточек и `sourceOffset`/клампинг по длительности `V1`.
- **14 реальных переходов (`products/mobile/transitions.js`, `compositor.js`, `native-export.js`, `src/standalone/cut-bridge.ts`)**: `none`, `dissolve`, `dipBlack`, `flash`, `wipe`, `wipeUp`, `slide`, `push`, `zoom`, `zoomOut`, `spin`, `blur`, `iris`, `split` — паритет предпросмотра и FFmpeg-экспорта (PNG frame sequence), селектор `#transition` + чипы `#trGrid`.
- **Кинетический текст (`products/mobile/motion.js`, `motion-tools.js`)**: **22 анимации текста**, **10 пресетов `TEXT_PRESETS`**, **6 шрифтов с кириллицей `TEXT_FONTS`**, скруглённые плашки, градиент, обводка, свечение, межбуквенный интервал, `uppercase`.
- **Монотонная тональная кривая (`products/mobile/color.js`, `grade-controls.js`)**: `toneKeys`, `toneCurve(settings)`, `toneStats(source)`, `toneAuto(stats)`, интеграция в `makeLut()`, панель с `−1`/`+1`, 5 пресетами (`Мягкий`/`Кино`/`Чёткий`/`Тени`/`Света`), кнопкой `Авто` по кадру и раскрываемой гистограммой/кривой `Точная настройка`.
- **Траектория камеры и стилус (`products/mobile/studio/{camera-math,camera-path,gestures,workspace-ui}.js`, `ink.js`, `common.js`)**: **16 пресетов камеры** + рисование «Свой путь» (до 9 ключевых кадров), мультитач-жесты/пинч/скраббинг, настройки доступности (`luma.cut.prefs`), полноэкранный плеер с транспортом `#fsTransport`, **7 инструментов стилуса** (`pen`, `marker`, `rubber`, `line`, `arrow`, `rect`, `ellipse`) с сохранением API `drawInk` для Word.
- **Аудио, V2+ и совместимость (`render-plan.js`, `audio-layers.js`, `timeline-ui.js`, `cut-core.js`, `Blocks.java`, `WebSupport.java`, `compat.js`, `Editor.java`, `transfer.js`, `bundle.sh`, `build.sh`)**: `atrim` для вторичных аудиодорожек в FFmpeg, живой WebAudio 5-полосный EQ / `solo` / `mute` / `gainDb` / ducking, пики волны `OfflineAudioContext` на `A1+`, пул `v2Pool`, режимы `Roll` и `Slip`, `V1→V2`, демо «Закат» через статический ресурс (без base64 в JS), совместимость Android 9 / WebView 66 (`--target=chrome66`, fallback `lab:text` / `lab64:`).

### Найденные и исправленные ошибки во время финального аудита и QA
1. **`scripts/desktop-ui.mjs`**: строка 41 перезаписывала `web/app.css`, стирая скомпилированные esbuild стили `cut14.css` и `cut-pro.css` (из-за чего настольный `LumaCutStudio.exe` открывался без сетки и оформления). Исправлено сохранением и добавлением `extraCss`.
2. **`internal/core/standalone.go`**: статический обработчик `appHandler` возвращал `404` для `/cut-demo/dusk.webm` (разрешался только `/segment/`). Добавлен префикс `/cut-demo/` и модульные тесты в `internal/core/standalone_test.go`.
3. **`products/mobile/studio/workspace-ui.js` (два бага)**:
   - Определена очередность URL демо-файла по платформе (`editor.luma.invalid` → `./assets/dusk.webm`, desktop → `/cut-demo/dusk.webm`), чтобы не было лишних `404` в консоли.
   - Исправлена гонка асинхронного `requestFullscreen()` в `enterCutFullscreen` через слушатель `fullscreenchange` (при быстром выходе по `KeyF` или `Escape` плеер больше не застревает в нативном полноэкранном режиме).
4. **`products/mobile/motion-tools.js`**: дублировался `id="captionStyle"` с `<select id="captionStyle">` в `compositor.js:178`. Кнопка пакетного оформления и её обработчик переименованы в `captionStyleAll`.
5. **`products/mobile/video-layers.js`**: дублировался `id="layerStart"` с кнопкой `<button id="layerStart">` в `compositor.js:149`. Поле начала слоя в модальном окне переименовано в `vLayerStart`.
6. **`products/mobile/studio/cut-pro.css`**: добавлены `color-scheme: dark;`, `--accent: #c4a7ff;`, явная отрисовка тёмных треков ползунков `::-webkit-slider-runnable-track` (ранее на десктопном Chromium треки исчезали на тёмном фоне) и отступ `.mt-zoom-wrap` (`gap: 6px; white-space: nowrap; flex-shrink: 0;`).
7. **`products/mobile/cut-project.js`**: исправлена дедупликация LUT (хэш-бакет + полное поэлементное сравнение) и ограничены числовые границы в `unpack()`.
8. **`products/mobile/hypermotion.test.js` / `camera-math.js`**: чистая математика траекторий выделена в `camera-math.js` без импорта `common.js` для прямого прогона под Node ESM.
9. **Сборка Android (`products/mobile/build.sh`)**: повторный прогон без `LUMA_MOBILE_VERSION=1.6.3 LUMA_MOBILE_VERSION_CODE=10603` откатывал APK к `1.6.0`/`10600`; финальная сборка явно проверена через `aapt2 dump badging`.

### Результаты финальной проверки
- `node --test products/mobile/editor.test.js products/mobile/render.test.js products/mobile/office.test.js products/mobile/hypermotion.test.js` → **29/29 PASS**.
- `go test -race ./internal/...` → **PASS** (включая `/cut-demo/dusk.webm` = 200, `/secret.txt` = 404).
- `npm run lint` → **PASS** (`tsc --noEmit`).
- `python3 scripts/test-standalone.py cut_studio` → **PASS** (`PASS cut_studio`).
- `python3 scripts/test-desktop-cut.py` → **PASS** (`ALL DESKTOP CUT STUDIO 1.6.3 CHECKS PASSED`: загрузка `dusk.webm`, 52 шаблона, 14 переходов, кривая тона, 11 стилей текста, 16 пресетов камеры, горячие клавиши, `KeyF` с проверкой выхода из нативного fullscreen, 3-колоночный CSS grid, 0 HTTP 4xx/5xx/console/page errors).
- `LUMA_OUT_DIR=build/mobile-1.6.3-test python3 scripts/test-cut-16.py` → **PASS** (`ALL CUT 1.6.3 CHECKS PASSED`: 52 шаблона, кривая тона, 11 стилей текста + `captionStyleAll`, 16 пресетов камеры, 7 инструментов стилуса, настройки, полноэкранный режим `#fsClose`, 14 переходов + `iris`, детерминированный MP4-экспорт 60 кадров, проверка overflow и доков, загрузка `Демо · Закат` из `assets/dusk.webm`). Примечание: в логе mock-теста присутствует одно некритичное `net::ERR_FAILED` от отклонённого маршрутом запроса.
- `LUMA_OUT_DIR=build/mobile-1.6.3-test python3 scripts/test-mobile-14.py` → **PASS** (полный регресс Word/Excel/PPTX/Cut 1.4).
- `LUMA_OUT_DIR=build/mobile-1.6.3-test python3 scripts/test-office-16.py` → **PASS** (`ALL OFFICE 1.6.0 CHECKS PASSED`).
- Визуальный QA скриншотов выполнен (`cut-pc-desktop.png`, `cut-android-tablet.png`, `cut-android-phone.png`): чистая 3-панельная десктопная раскладка, видимые треки ползунков, читаемые русские подписи, корректные дорожки `V2 / M1 / ADJ / V1 / A1`, без переполнения и обрезки.

### Ограничения
- Все UI-проверки Android и Windows выполнялись в Chromium с имитацией Android-моста и через Go standalone-сервер с реальным FFmpeg; **физическое устройство Android 9+ / WebView 66 и Windows WebView2 не проверялись** (`h264_mediacodec`, запись микрофона `RECORD_AUDIO`, стилус, DeX, фоновая служба экспорта требуют теста на реальном железе).
- Использована тестовая подпись APK (`LUMA_TEST_SIGNER=1`), EXE без боевой подписи `LUMAEXE2`; каталоги `products/*.json` и `builds/` не изменялись.

## Следующий шаг
Ожидание проверки локальных тестовых сборок `LumaCutStudio_Android.apk` и `LumaCutStudio.exe` пользователем. После подтверждения — подписанная релизная сборка, обновление `products/*.json` / `builds/` и публикация в `main` / Luma Store.

