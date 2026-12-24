<div align="center">

<a href="docs/patch_notes/PATCH_NOTES_H26.12.13.md"><img src="docs/patch_notes/assets/H26.12.13.png" width="100%" alt="Luma OS · Бета H26.12.13 · Creative Studio" /></a>

# Luma OS

**Настольная оболочка для Windows 10 и 11**

Рабочие столы, окна, виджеты и уведомления в одном интерфейсе. Через Luma Connect можно обмениваться файлами с Android, видеть экран телефона и отвечать на сообщения с компьютера.

[**Скачать**](#download)　·　[**Что нового**](#studio)　·　[**Первый запуск**](#start)　·　[**Сборка**](#build)　·　[**Планы 2.2–3.0**](ROADMAP.md)　·　[**Архив**](docs/ARCHIVE.md)

</div>

<a id="download"></a>
## Скачать

| Канал | Windows x64 | Изменения |
| --- | --- | --- |
| **2.1.2** · Стабильная | [Скачать Base](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Base.exe)　[Скачать Pro](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Pro.exe) | [Horizon Autonomy](docs/patch_notes/PATCH_NOTES_2.1.2.md) |
| **H26.12.13** · Бета для 2.2 | [Скачать Base](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Base.exe)　[Скачать Pro](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.13_Pro.exe) | [Creative Studio](docs/patch_notes/PATCH_NOTES_H26.12.13.md) · [SHA-256](beta/SHA256SUMS_H26.12.13.txt) |

**Что выбрать?** Для первого знакомства подойдёт стабильная **Base**. Для Creative Studio выберите **H26.12.13 Base**. Если подключаете телефон, установите также **APK** из таблицы ниже. **Pro** запрашивает права администратора при каждом запуске.

| Дополнения | Загрузка |
| --- | --- |
| **Luma Connect** · Android 7.0 и новее | [2.0.6 β · APK](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.11.apk) · [Настройка телефона](LumaConnect_Android/README.md) |
| **Luma Browser** · Отдельный браузер для Windows | [2.2.0 · EXE](https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe) · [2.2.1 β · EXE](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe) |

<a id="studio"></a>
## В бете H26.12.13 · Creative Studio

**Смонтируйте поздравление или проведите новогодний эфир.** В обеих студиях есть готовая зимняя сцена. Начните с неё, чтобы проверить качество записи перед работой со своими материалами.

<p align="center">
<img src="docs/patch_notes/assets/H26.12.13-cut.png" width="100%" alt="Luma Cut Studio с зимним интро, дорожками монтажа и параметрами экспорта" />
</p>

### Две студии в одной оболочке

| Открыть | Первый шаг | Что получится |
| --- | --- | --- |
| **Cut Studio** · Alt + Shift + C | Выберите H.264, 1080p и 60 FPS. Нажмите **Экспорт**. | MP4 со звуком. Для монтажа доступны также 1440p, 4K и частота до 120 FPS. |
| **Broadcast Studio** · Alt + Shift + B | Выберите сцену, включите микрофон и нажмите **Начать запись**. Через несколько секунд нажмите **Стоп**. | Файл с композицией сцены. Для прямого эфира укажите сервер и ключ. |

Для вывода нужен [FFmpeg](https://ffmpeg.org/download.html) с поддержкой выбранного кодека. Добавьте папку с `ffmpeg.exe` в `PATH` и перезапустите Luma. Файлы появятся в `%USERPROFILE%\Videos\LumaBroadcastStudio`.

Отделение человека от фона работает локально. Для распознавания речи, перевода и генерации материалов предусмотрены отдельные подключения к Whisper, Ollama и ComfyUI.

[**Патч-ноут и настройка моделей →**](docs/patch_notes/PATCH_NOTES_H26.12.13.md)　·　[Проверка 79 пунктов](docs/AUDIT_H26.12.13.md)　·　[Widget Studio](docs/patch_notes/PATCH_NOTES_H26.12.12.md)

### В планах на 2.2 · Winter Horizon

Luma Store, Luma Account и Luma Browser для Windows, Android и Android TV, независимые обновления приложений и новогоднее оформление 2027 года.

[**Дорожная карта 2.2–3.0**](ROADMAP.md)　·　[Планы на 2.2](ROADMAP.md#v22)　·　[Игровой центр в 2.7](ROADMAP.md#v27)　·　[Исходники будущей 2.2](https://github.com/Tveexty/L_H-3.0/tree/release/2.2)

В ветке разработки 2.2 карту можно открыть без интернета в **Настройки → О системе → Дорожная карта**. Выберите номер версии и разверните интересующий раздел.

<a id="start"></a>
## Первый запуск

1. Проверьте наличие [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Запустите одну редакцию Luma OS. Переустанавливать Windows не нужно.
2. Для подключения телефона откройте **Luma Connect → Подключение → Начать сопряжение**. ПК и телефон должны находиться в одной локальной сети.
3. В Android-клиенте введите IP компьютера и восьмизначный код. Сверьте отпечатки TLS на обоих экранах и подтвердите соединение.
4. На телефоне нажмите **Уведомления на ПК**, предоставьте системный доступ и вернитесь в Luma Connect. Выберите приложения. Быстрые ответы включаются отдельно.

> [!IMPORTANT]
> Стабильная и тестовая сборки используют общий профиль. Перед сменой версии закройте Luma OS и скопируйте `%APPDATA%\LumaOS`. Бета-версии EXE не подписаны Authenticode. [Как проверить файлы и откатиться](docs/patch_notes/PATCH_NOTES_H26.12.13.md#rollback).

<details>
<summary><strong>Возможности рабочего стола и горячие клавиши</strong></summary>

| Что нужно | Где найти |
| --- | --- |
| Запустить приложение или найти файл | «Пуск» и поиск по **Alt + Пробел** |
| Перейти в полноэкранный режим | **F11** |
| Закрепить панель задач | Контекстное меню панели → отключить автоскрытие |
| Открыть монтаж и трансляции | **Alt + Shift + C** и **Alt + Shift + B** |
| Создать виджет | **Alt + J** или Luma AI → Виджет |
| Настроить таймер блокировки | **Alt + Shift + L** |
| Сделать заметку на снимке экрана | Luma Notes & Canvas |
| Посмотреть сообщения телефона | **Alt + N** или Luma Connect → Экран и Связь → Сообщения |
| Вернуть системную панель Windows | Настройки → Оболочка Windows или **Ctrl + Alt + Shift + W** в работающей оболочке |

</details>

<a id="build"></a>
## Для разработчиков

В `main` находятся стабильные исходники и файлы выпусков. Изменения H26.12.13 собраны в [ветке беты](https://github.com/Tveexty/L_H-3.0/tree/beta/H26.12.13). Интерфейс написан на React и TypeScript, системные службы на Go, запуском управляет LumaCore-RS на Rust.

<details>
<summary><strong>Собрать H26.12.13 для Windows x64</strong></summary>

Для сборки из Linux потребуются Node.js 22, npm, Go 1.22 или новее, Rust с целью `x86_64-pc-windows-gnu` и MinGW-w64 с `gcc-posix` и `windres`. Подписанный APK уже входит в ветку.

```bash
git clone --branch beta/H26.12.13 --single-branch https://github.com/Tveexty/L_H-3.0.git
cd L_H-3.0
npm ci
npm run lint
bash scripts/build-beta.sh
sha256sum -c beta/SHA256SUMS_H26.12.13.txt
```

Скрипт собирает интерфейс, сверяет встроенный APK, запускает тесты Go и создаёт обе редакции в `beta/`. Для самостоятельной сборки приложения телефона см. [инструкцию Android](LumaConnect_Android/README.md).

</details>

<div align="center">

[Журнал изменений](CHANGELOG.md)　·　[Старые сборки](docs/ARCHIVE.md)　·　[Дорожная карта 2.2–3.0](ROADMAP.md)　·　[Сообщить об ошибке](https://github.com/Tveexty/L_H-3.0/issues)

</div>
