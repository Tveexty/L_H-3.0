# Сборка продуктов Luma

Все команды выполняются из корня репозитория. Используйте отдельный каталог вывода для каждого нового выпуска. Опубликованные пути пакетов нужны для проверки подписи и повторной загрузки.

1. Для Windows установите .NET SDK 10. Запустите `bash scripts/build-products-win.sh`. Скрипт собирает Browser и Store и сохраняет ожидаемый SHA-256 браузера для оболочки.
2. Для Android установите Python 3, JDK 17, Android SDK Platform 34 и Build Tools 35.0.0. Задайте `ANDROID_HOME`, `LUMA_KEYSTORE_PATH`, `LUMA_KEY_ALIAS` и `LUMA_KEY_PASSWORD_FILE` для ключа с одинаковыми паролями хранилища и записи. Запустите `bash products/android/build.sh`.
3. Для оболочки на Linux установите Node 22, Go, MinGW x64 POSIX, Rust с целью x86_64-pc-windows-gnu и FFmpeg. Запустите `npm ci`, затем `bash scripts/build-2.2.sh`. Сборки Base и Pro различаются запросом прав Windows.
4. Для каталога нужен Python с cryptography и закрытый ключ P-256 в формате PEM по пути `LUMA_CATALOG_KEY`. Запустите `python3 scripts/sign-catalog.py`. Клиенты сверяют подпись с публичным ключом, встроенным в app.js. Храните резервные копии обоих ключей за пределами Git. Без ключа Android уже установленное приложение нельзя обновить поверх старого. Новый ключ каталога потребует смены доверенного ключа в клиентах.
5. Для проверки установите Chromium и Python Playwright. Запустите `python3 scripts/test-products.py` и `python3 scripts/test-mobile-browser.py`. Второй сценарий читает интерфейс из подписанных APK и подменяет Android-мост в Chromium. Аргумент `--views` обновляет снимки клиентского интерфейса с тестовыми данными. Сформируйте суммы командой `(cd builds/2.2.1 && sha256sum *.apk *.exe > SHA256SUMS)`.

Клиенты используют `https://account.luma-os.download` при первом входе. Личный адрес задаётся в разделе «Сервер Luma ID». Пароли SMTP нужны только серверу.

[Запуск Luma Account](../services/account/README.md). После установки его зависимостей и тестовых библиотек `cryptography`, `playwright` выполните `python3 scripts/test-account.py`. Для сценария не нужны секреты SMTP.

Workflow проверяет изменения по путям. Он использует одноразовый ключ CI и не публикует сборки. Подпись каталога не заменяет Windows Authenticode. Обновление EXE выполняется сохранением файла и заменой закрытой программы. На Android разрешение установки и окончательное подтверждение остаются у системного установщика.

## Комплект Cloud 1.5

Для сборки Shell и браузера в одном каталоге используйте одинаковый `LUMA_OUT_DIR` для обеих команд. При сборке ядро получает SHA-256 локального браузера. В версии 2.3.0 ядро проверяет загруженный Browser 3.5.0 по файлу `internal/core/browser_35.sha256` и распознаёт ранее установленный Browser 3.4.0.

```sh
LUMA_OUT_DIR="$PWD/build/windows" bash scripts/build-products-win.sh
LUMA_OUT_DIR="$PWD/build/windows" bash scripts/build-2.2.sh
LUMA_ANDROID_VARIANT=preview bash products/android/build.sh
python3 scripts/test-store-preview.py
LUMA_OUT_DIR=build/android-preview python3 scripts/test-mobile-browser.py
python3 scripts/package-account.py build/account-1.5.zip
```

### Android Preview

Android Preview устанавливается рядом с обычными версиями. Все пять APK должны быть подписаны одним ключом. Preview использует свои идентификаторы, разрешение SSO и поставщики данных. Store Preview содержит соответствующие APK Browser и ID для телефона, Browser для ТВ. Входите в прежний серверный аккаунт. Локальные профили обычных приложений остаются в них.

Чтобы обновить обычный Android-клиент поверх выпущенной версии, используйте исходный ключ подписи в защищённой среде сборки. Сверяйте идентификатор, растущий versionCode и сертификат через `apksigner verify --print-certs`. Не подставляйте APK Preview и ключи CI в стабильный мобильный канал. Публикуйте только проверенные файлы по новым путям. После этого добавляйте их через `scripts/add-store-app.py --id …`. Параметр `--rebuild-defaults` использует новые Windows-сборки и прежние стабильные APK. Карты блоков для частичных обновлений создаются из реальных файлов.


#### Публикация обновлений Android

У Browser 3.2–3.4 и Store 1.2–1.4 менялись сертификаты подписи. Android запрещает установку поверх такой версии без исходного ключа или действительной цепочки ротации. В старом Store карточки с отдельными идентификаторами `browser_preview`, `store_preview` и `luma_id_preview` позволяют установить новые приложения рядом. Старый подписанный каталог ветки `release/2.2` остаётся отдельным.

Для новой версии измените versionCode и versionName в `products/android/build.sh`, задайте новую папку выпуска и используйте прежние закрытые ключи APK и каталога. В примере показаны пути версии 1.5.3. Не перезаписывайте опубликованные файлы.

```bash
export LUMA_ANDROID_VARIANT=preview
export LUMA_OUT_DIR="$PWD/builds/android-preview-1.5.3"
bash products/android/build.sh
(cd "$LUMA_OUT_DIR" && sha256sum *.apk > SHA256SUMS)
python3 scripts/sign-catalog.py --android-updates
python3 scripts/add-store-app.py --rebuild-defaults
python3 scripts/test-store-preview.py
python3 scripts/test-mobile-browser.py
python3 scripts/test-android-updates.py
python3 scripts/test-products.py
```

При выпуске только редакторов сначала обновите их пути через `scripts/add-store-app.py`, подпишите `--editors` для 1.5.2 и `--android-updates` для новых клиентов с текущей папкой APK Preview. Пересборка Store для онлайн-обновлений редакторов не требуется. Команда `--rebuild-defaults` пересоздаёт весь каталог по значениям из скрипта, включая версии редакторов. Используйте её только после переноса в скрипт всех актуальных карточек.

Публикуйте APK и каталоги вместе. Проверки используют Android SDK Build Tools 35.0.0, читают идентификаторы и версии из манифеста и сверяют сертификаты APK с отпечатками в `products/android/apkmeta.py`. У Connect Beta свой ключ. Для проверки интерфейса тесты запускают содержимое APK в Chromium и имитируют системный установщик.
