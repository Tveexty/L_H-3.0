# Luma OS 2.0.1 — Horizon · Патч-ноут (Исправление буфера обмена и Win+Shift+S)

**Дата релиза:** 2026-12-04  
**Ядро:** `LumaCore 3.0.0` · **Защита:** `LumaShield 3.5`  
**Редакции:** `LumaOS_2.0.1_Pro.exe` (Полные права UAC) и `LumaOS_2.0.1_Base.exe` (без UAC)

---

## Что исправлено в 2.0.1

### 1. Полная перепись движка буфера обмена Windows (фикс Telegram, Microsoft Word и вставки текста)
- **Выделенный Win32-поток с окном-владельцем (`HWND_MESSAGE`) и нативным `GetMessageW`-циклом**: все вызовы `OpenClipboard`, `SetClipboardData`, `GetClipboardData` и `CloseClipboard` перенесены в один выделенный поток `runtime.LockOSThread()` с корректным ненулевым `HWND`-владельцем и мгновенной обработкой системных сообщений (`WM_DESTROYCLIPBOARD` / OLE `SendMessage`), что устраняет причину, по которой **Microsoft Word** не видел текст, а **Telegram Desktop** крашился при копировании/вставке.
- **Мгновенное освобождение буфера (`< 0.1 мс`)**: тяжёлое сжатие скриншотов в PNG (`dibBytesToPNGDataURL`) и запись JSON-истории на диск теперь выполняются строго **после** `CloseClipboard()` в отдельной фоновой горутине — буфер Windows больше никогда не «зависает» при `Ctrl+C` и скриншотах.
- **Защита от конфликта с Word / Excel / Telegram (`600 мс` debounce)**: наблюдатель ждёт `600 мс` стабилизации `GetClipboardSequenceNumber()`, отпускания клавиш `Ctrl`/`C`/`X`/`V`/`Win`, проверяет `GetOpenClipboardWindow() == 0` и никогда не запрашивает `CF_DIB` поверх текстового или файлового буфера, полностью исключая конфликт с отложенным рендерингом (`WM_RENDERFORMAT`).
- **Убран двойной конфликт записи/опроса во фронтенде**: синхронизация буфера Luma Island переведена на чтение кеша истории `/api/kernel/clipboard/history` без лишних вызовов `OpenClipboard`, а копирование из Luma OS больше не запускает параллельно WebView2 и Go-запись.

### 2. Мгновенный скриншот `Win + Shift + S` с первого нажатия
- **Исправлен перехватчик клавиатуры `WH_KEYBOARD_LL`**: убран преждевременный сброс флага `kbdLWinDown` через `GetAsyncKeyState` внутри хука и добавлено синхронное отслеживание `Shift` (ранее при быстром нажатии `Win + Shift + S` или `Shift + Win + S` Luma ошибочно принимала отпускание `Win` за одиночное нажатие, посылала маску `0xE8` и перехватывала фокус окном Luma, сбрасывая оверлей Ножниц Windows).
- **Явный приоритет Ножниц Windows (`Win + Shift + S` и `PrintScreen`)**: комбинация мгновенно пропускается напрямую в Windows (включая защиту хоткея остановки записи экрана), фоновый опрос буфера обмена ставится на паузу на `2.8 с`, а верхняя капсула Luma Island автоматически скрывается на время работы `ScreenClippingHost.exe` / `SnippingTool.exe`, не перекрывая панель Ножниц вверху экрана.

---

## Скачать Luma OS 2.0.1

- 👑 **[LumaOS_2.0.1_Pro.exe](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.1_Pro.exe)** — полные права Администратора (рекомендуется)
- ⬇️ **[LumaOS_2.0.1_Base.exe](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.0.1_Base.exe)** — обычная версия без окна UAC при старте
- 📱 **[LumaConnect_2.0.apk](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_2.0.apk)** — нативный Android-компаньон экосистемы
