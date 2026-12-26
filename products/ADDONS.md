# Пакеты Luma OS для Windows

Оболочка и Luma Store используют один список приложений в `products/addons.json`. Поле `id` определяет имя пакета и маршрут запуска, `alias` сохраняет старые ярлыки, `entry` задаёт экспорт React из `src/components/<entry>.tsx`. Системные окна загружаются из оболочки. Браузер распространяется как EXE.

## Самостоятельные приложения Windows x64 с 2.3.1

Поле `exe` задаёт имя программы, `desktopVersion` задаёт её версию. У каждого приложения собственная точка входа, ресурсы и профиль WebView2. Программы не запускают рабочий стол. Общие обработчики Go подключаются по группам в `internal/core/standalone.go`. Luma Connect и оболочка используют общий локальный сокет для доступа к одному сеансу телефона. Системные окна, терминал и ИИ остаются в оболочке.

### Сборка комплекта

На Linux нужны Go, Node.js, MinGW-w64, Python с Playwright, Chromium и cryptography с поддержкой deterministic_signing. Для магазина нужен .NET 10 SDK, для оболочки нужен Rust с целью x86_64-pc-windows-gnu. Подготовьте зависимости через `npm ci`. Для подписания задайте путь к закрытому ключу издателя в переменной окружения `LUMA_CATALOG_KEY`. Не добавляйте ключ в комплект или Git.

```sh
npm run build
python3 scripts/build-standalone.py --out build/kit --sign
cp build/kit/desktop.json products/desktop.json
dotnet publish products/store/LumaStore.csproj -c Release -r win-x64 -o build/store
cp build/store/LumaStore.exe products/desktop/START-RU.txt build/kit/
LUMA_OUT_DIR=build/kit bash scripts/build-2.2.sh
```

Для локальной разработки можно собрать одно приложение без ключа командой `python3 scripts/build-standalone.py --out build/dev broadcast_studio`. Запускайте его напрямую. Магазин принимает только подписанные файлы. При выпуске обновления измените `desktopVersion` только у изменённой программы и передайте её ID после `--sign` при наличии остальных EXE в комплекте. Скрипт проверяет все программы при формировании каталога. Сохраните старые версии без изменений.

Для автономной установки распакуйте папку `Apps` рядом с магазином или оболочкой. Магазин копирует проверенный EXE в `%LOCALAPPDATA%\Luma\Programs\<id>`. Профиль хранится отдельно в `%LOCALAPPDATA%\Luma\Profiles\<id>`. Перед публикацией каталога для сетевой загрузки разместите файлы в `builds/desktop/<desktopVersion>/<exe>` на основной ветке. Подпись магазина ECDSA покрывает EXE, метаданные, длину и маркер `LUMAEXE2`. Подпись Authenticode в этот процесс не входит.

### Тестирование

```sh
go test ./...
go vet ./...
npm run lint
LUMA_RECORD_TEST=1 python3 scripts/test-standalone.py
LUMA_DESKTOP_BUNDLE=build/kit python3 scripts/test-addons.py
python3 scripts/test-addons.py
```

Тест записи требует FFmpeg и ffprobe в PATH. Сценарии Linux проверяют реальный сервис Go и интерфейсы Chromium. На Windows проверьте ярлыки, запуск из разных профилей, доступ к камере, микрофону и устройствам.

## Совместимость со старыми модулями .luma

Поле `version` относится к модулю оболочки. Для обновления такого модуля выполните следующие шаги.

1. Измените компонент и увеличьте его версию в `products/addons.json`. Существующие файлы версий неизменяемы.
2. После `npm ci` выполните команды в корне репозитория с переменной `LUMA_CATALOG_KEY`, указывающей на закрытый ключ издателя за пределами репозитория. Для подписи каталога нужен Python с библиотекой cryptography 43+.

```sh
node scripts/build-addons.mjs office_suite
python3 scripts/sign-catalog.py --apps
go test ./internal/system
```

3. Проверьте новый пакет с версией оболочки, для которой он предназначен. Обновите `builds/2.2.2/SHA256SUMS`. Публикуйте версионный файл в `builds/2.2.2/apps/` и подписанный `products/windows.json` вместе. Установленная 2.2.2 подхватит новую версию при проверке обновлений. Новые идентификаторы, новые API ядра и изменения общих стилей требуют совместимой сборки оболочки.

## Проверка и хранение

Файл `.luma` содержит 64 байта подписи ECDSA P-256 в формате IEEE P1363, заголовок JSON с переводом строки и модуль ES. Подпись охватывает заголовок и весь код. Модуль выполняется с правами интерфейса оболочки и использует общий React. Устанавливайте только проверенные издателем компоненты.

Магазин проверяет подпись каталога, размер и SHA-256 загрузки. Ядро отдельно проверяет подпись пакета, его идентификатор, формат и версию. После записи временного файла ядро заменяет `%APPDATA%\LumaOS\packages\<id>.luma`. При удалении меняется только этот файл. Папки документов, профили и пользовательские настройки сохраняются.

Для проверки запустите `npm run build`, затем `python3 scripts/test-addons.py` в Linux с Go, Chromium и Playwright. Тест использует временный профиль. Для сборки клиентов без закрытого ключа выполните `bash scripts/build-products-win.sh` с .NET 10. Результат появится в `build/windows/`.
