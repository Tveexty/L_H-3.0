# Сборка продуктов Luma

Все команды выполняются из корня репозитория. Используйте отдельный каталог вывода для каждого нового выпуска. Опубликованные пути пакетов нужны для проверки подписи и повторной загрузки.

1. Для Windows установите .NET SDK 10. Запустите `bash scripts/build-products-win.sh`. Скрипт собирает Browser и Store и сохраняет ожидаемый SHA-256 браузера для оболочки.
2. Для Android установите Python 3, JDK 17, Android SDK Platform 34 и Build Tools 35.0.0. Задайте `ANDROID_HOME`, `LUMA_KEYSTORE_PATH`, `LUMA_KEY_ALIAS` и `LUMA_KEY_PASSWORD_FILE` для ключа с одинаковыми паролями хранилища и записи. Запустите `bash products/android/build.sh`.
3. Для оболочки на Linux установите Node 22, Go, MinGW x64 POSIX, Rust с целью x86_64-pc-windows-gnu и FFmpeg. Запустите `npm ci`, затем `bash scripts/build-2.2.sh`. Сборки Base и Pro различаются запросом прав Windows.
4. Для каталога нужен Python с cryptography и закрытый ключ P-256 в формате PEM по пути `LUMA_CATALOG_KEY`. Запустите `python3 scripts/sign-catalog.py`. Клиенты сверяют подпись с публичным ключом, встроенным в app.js. Храните резервные копии обоих ключей за пределами Git. Без ключа Android уже установленное приложение нельзя обновить поверх старого. Новый ключ каталога потребует смены доверенного ключа в клиентах.
5. Для проверки установите Chromium и Python Playwright. Запустите `python3 scripts/test-products.py` и `python3 scripts/test-mobile-browser.py`. Второй сценарий читает интерфейс из подписанных APK и подменяет Android-мост в Chromium. Аргумент `--views` обновляет снимки клиентского интерфейса с тестовыми данными. Сформируйте суммы командой `(cd builds/2.2.1 && sha256sum *.apk *.exe > SHA256SUMS)`.

Клиенты используют `https://account.luma-os.download` при первом входе. Личный адрес задаётся в разделе «Сервер Luma ID». Пароли SMTP нужны только серверу.

[Запуск Luma Account](../services/account/README.md). После установки его зависимостей выполните `python3 scripts/test-account.py`. Для сценария не нужны секреты SMTP.

Workflow проверяет изменения по путям. Он использует одноразовый ключ CI и не публикует сборки. Подпись каталога не заменяет Windows Authenticode. Обновление EXE выполняется сохранением файла и заменой закрытой программы. На Android разрешение установки и окончательное подтверждение остаются у системного установщика.
