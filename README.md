<div align="center">

<a href="docs/patch_notes/PATCH_NOTES_H26.12.11.md"><img src="docs/patch_notes/assets/H26.12.11.png" width="100%" alt="Luma OS · Бета H26.12.11 · Luma Connect" /></a>

# Luma OS

**Настольная оболочка для Windows 10 и 11**

Рабочие столы, окна, виджеты и уведомления в одном интерфейсе. Через Luma Connect можно обмениваться файлами с Android, видеть экран телефона и отвечать на сообщения с компьютера.

[**Скачать**](#download)　·　[**Что нового**](#connect)　·　[**Первый запуск**](#start)　·　[**Сборка**](#build)　·　[**Архив**](docs/ARCHIVE.md)

</div>

<a id="download"></a>
## Скачать

| Канал | Windows x64 | Изменения |
| --- | --- | --- |
| **2.1.2** · Стабильная | [Скачать Base](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Base.exe)　[Скачать Pro](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.1.2_Pro.exe) | [Horizon Autonomy](docs/patch_notes/PATCH_NOTES_2.1.2.md) |
| **H26.12.11** · Бета для 2.2 | [Скачать Base](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.11_Base.exe)　[Скачать Pro](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaOS_H26.12.11_Pro.exe) | [Luma Connect](docs/patch_notes/PATCH_NOTES_H26.12.11.md) · [SHA-256](beta/SHA256SUMS_H26.12.11.txt) |

**Что выбрать?** Для первого знакомства подойдёт стабильная **Base**. Для уведомлений с Android скачайте **H26.12.11 Base** и **APK** ниже. **Pro** запрашивает права администратора при каждом запуске.

| Дополнения | Загрузка |
| --- | --- |
| **Luma Connect** · Android 7.0 и новее | [2.0.6 β · APK](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.11.apk) · [Настройка телефона](LumaConnect_Android/README.md) |
| **Luma Browser** · Отдельный браузер для Windows | [2.2.0 · EXE](https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe) · [2.2.1 β · EXE](https://github.com/Tveexty/L_H-3.0/raw/main/beta/LumaBrowser_H26.12.10.exe) |

<a id="connect"></a>
## В бете H26.12.11 · Сообщения с телефона

<table>
<tr>
<td width="36%" align="center">
<img src="docs/patch_notes/assets/H26.12.11-notifications.png" width="310" alt="Центр уведомлений Luma OS с фильтром Android и примерами карточек Telegram, Signal и WhatsApp" />
</td>
<td valign="top">

### Один центр уведомлений

Нажмите **Alt + N** и выберите **Android**. Поиск находит карточку по отправителю, приложению или фрагменту сообщения.

**Вы сами выбираете источники** на телефоне. Поддерживаются SMS, Telegram, WhatsApp, Discord, VK и Signal.

**Ответ с клавиатуры** доступен, если вы его разрешили и приложение добавило поле ответа в уведомление. Подтверждение означает, что Android передал текст приложению. Доставку собеседнику проверяйте в чате.

**Приватность.** На баннере Android скрыты имя и текст. При блокировке телефона карточки исчезают после обновления состояния. Разрешения на передачу выбранных приложений действуют до конца сеанса.

[**Открыть полный патч-ноут →**](docs/patch_notes/PATCH_NOTES_H26.12.11.md)

<sub>Снимок интерфейса с демонстрационными сообщениями.</sub>

</td>
</tr>
</table>

<a id="start"></a>
## Первый запуск

1. Проверьте наличие [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Запустите одну редакцию Luma OS. Переустанавливать Windows не нужно.
2. Для подключения телефона откройте **Luma Connect → Подключение → Начать сопряжение**. ПК и телефон должны находиться в одной локальной сети.
3. В Android-клиенте введите IP компьютера и восьмизначный код. Сверьте отпечатки TLS на обоих экранах и подтвердите соединение.
4. На телефоне нажмите **Уведомления на ПК**, предоставьте системный доступ и вернитесь в Luma Connect. Выберите приложения. Быстрые ответы включаются отдельно.

> [!IMPORTANT]
> Стабильная и тестовая сборки используют общий профиль. Перед сменой версии закройте Luma OS и скопируйте `%APPDATA%\LumaOS`. Бета-версии EXE не подписаны Authenticode. [Как проверить файлы и откатиться](docs/patch_notes/PATCH_NOTES_H26.12.11.md#rollback).

<details>
<summary><strong>Возможности рабочего стола и горячие клавиши</strong></summary>

| Что нужно | Где найти |
| --- | --- |
| Запустить приложение или найти файл | «Пуск» и поиск по **Alt + Пробел** |
| Перейти в полноэкранный режим | **F11** |
| Закрепить панель задач | Контекстное меню панели → отключить автоскрытие |
| Сделать заметку на снимке экрана | Luma Notes & Canvas |
| Посмотреть сообщения телефона | **Alt + N** или Luma Connect → Экран и Связь → Сообщения |
| Вернуть системную панель Windows | Настройки → Оболочка Windows или **Ctrl + Alt + Shift + W** в работающей оболочке |

</details>

<a id="build"></a>
## Для разработчиков

В `main` находятся стабильные исходники и файлы выпусков. Изменения H26.12.11 собраны в [ветке беты](https://github.com/Tveexty/L_H-3.0/tree/beta/H26.12.11). Интерфейс написан на React и TypeScript, системные службы на Go, запуском управляет LumaCore-RS на Rust.

<details>
<summary><strong>Собрать H26.12.11 для Windows x64</strong></summary>

Для сборки из Linux потребуются Node.js 22, npm, Go 1.22 или новее, Rust с целью `x86_64-pc-windows-gnu` и MinGW-w64 с `gcc-posix` и `windres`. Подписанный APK уже входит в ветку.

```bash
git clone --branch beta/H26.12.11 --single-branch https://github.com/Tveexty/L_H-3.0.git
cd L_H-3.0
npm ci
npm run lint
bash scripts/build-beta.sh
sha256sum -c beta/SHA256SUMS_H26.12.11.txt
```

Скрипт собирает интерфейс, сверяет встроенный APK, запускает тесты Go и создаёт обе редакции в `beta/`. Для самостоятельной сборки приложения телефона см. [инструкцию Android](LumaConnect_Android/README.md).

</details>

<div align="center">

[Журнал изменений](CHANGELOG.md)　·　[Старые сборки](docs/ARCHIVE.md)　·　[Планы проекта](docs/ROADMAP_2.5.0.md)　·　[Сообщить об ошибке](https://github.com/Tveexty/L_H-3.0/issues)

</div>
