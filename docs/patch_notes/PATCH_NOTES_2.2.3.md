<div align="center">

<img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/store-windows.png" width="100%" alt="Luma Store 1.4.0 на Windows — широкая раскладка и новая эмблема" />

# ✨ Luma OS 2.2.3 — Новый Luma Store 1.4, Browser 3.4, Luma ID в профиле и обновлённый OTA

**Дата выпуска:** 25 декабря 2026 года · **Ядро:** `LumaCore-RS 4.0` · **Ветка:** `Horizon` (стабильная `2.2.3`)

Единый релиз **Luma OS `2.2.3`** (`Base` / `Pro`), **Luma Store `1.4.0`** (Windows · Android · Android TV), **Luma Browser `3.4.0`** (Windows · Android · Android TV) и **Luma ID `1.0.1`** (Android). Все 5 APK подписаны единым ключом для автоматического SSO, а `Luma OS`, `Luma Store` и `Luma Browser` на Windows разделяют общую сессию DPAPI (`%LOCALAPPDATA%\Luma\sso_session.dat`).

</div>

---

## 📸 Скриншоты

<p align="center">
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/store-windows.png" width="49%" alt="Luma Store 1.4.0 — Windows (широкая раскладка)" />
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/luma-id-auth.png" width="49%" alt="Обновлённый вход и QR-авторизация Luma ID" />
</p>
<p align="center">
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/store-tv.png" width="49%" alt="Luma Store 1.4.0 — Android TV" />
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/browser-windows.png" width="49%" alt="Luma Browser 3.4.0 — Windows" />
</p>
<p align="center">
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/store-android.png" width="24%" alt="Luma Store 1.4.0 — Android" />
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/luma-id-android.png" width="24%" alt="Luma ID 1.0.1 — Android" />
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/browser-android.png" width="24%" alt="Luma Browser 3.4.0 — Android" />
  <img src="https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/products/views/browser-tv.png" width="24%" alt="Luma Browser 3.4.0 — Android TV" />
</p>

---

## 🛍️ Luma Store 1.4.0 (Windows · Android · Android TV)

- **Исправлена ошибка «Запустите Luma OS 2.2.2 или новее и повторите попытку»:**
  - `rust_kernel` теперь записывает актуальный порт оболочки в `%LOCALAPPDATA%\Luma\shell_port.json` при запуске и очищает его при выходе.
  - `ShellPackages.cs` динамически находит живую Luma OS (чтение `shell_port.json` + перебор `49216..49240`), отключает зависающие keep-alive сокеты (`Connection: close` / `PooledConnectionLifetime = Zero`), явно передаёт заголовок `X-Luma-Token` и при закрытой ОС проверяет подпись **ECDSA P-256** локально с fallback в `%APPDATA%\LumaOS\packages\`.
- **Широкая раскладка на ПК:** убраны лишние пустые поля слева и справа (`max-width: 1760px`, адаптивная сетка карточек для окон `1440+ px`).
- **Новая иконка-эмблема Store:** многоразмерная `store.ico` (`16–256 px`), векторная иконка Android/TV и градиент «изумруд → бирюза → синий» в шапке, меню «Пуск» и окне магазина.
- **Единые состояния без слова «Скачать»:** карточки и страницы приложений показывают только **«Установить»**, **«Открыть»**, **«Обновить»** и **«Удалить»** (кнопка корзины прямо на карточке установленного `.luma`-дополнения и на странице приложения).
- **Анимированное кольцо загрузки вокруг иконки:** во время установки или обновления вокруг аватарки приложения бежит плавное градиентное SVG-кольцо прогресса (`stroke-dashoffset`).
- **Единый каталог (24 пакета):** все **14 подписанных `.luma`-дополнений** из `2.2.2` сохранены без изменения криптографической подписи и объединены в живом [`products/store_catalog.json`](../../products/store_catalog.json) с `Luma OS 2.2.3`, `Luma Browser 3.4.0`, `Luma Store 1.4.0`, `Luma ID 1.0.1` и `Luma Connect 2.0.6`.

---

## 🌐 Luma Browser 3.4.0 (Windows · Android · Android TV)

- **Кнопка «Сделать браузером по умолчанию»:**
  - **Windows (`DefaultBrowser.cs`):** регистрация `LumaBrowserHTML`, `StartMenuInternet\LumaBrowser` и `RegisteredApplications` в `HKCU`, вызов `SHChangeNotify` и открытие `ms-settings:defaultapps?registeredAppUser=LumaBrowser`.
  - **Android (`Browser.java`):** запрос роли `RoleManager.ROLE_BROWSER` (Android 10+) с fallback на системный экран приложений по умолчанию.
  - **Живое обновление статуса:** при возврате в окно браузера статус автоматически проверяется заново (`Activated` / `onResume`) и переключается на «Luma Browser — браузер по умолчанию».
- **Обновлённая синхронизация Luma ID SSO:** единый профиль и круглый фото-аватар работают одновременно с Luma OS `2.2.3`, Luma Store `1.4.0` и Luma ID `1.0.1`.

---

## 💻 Luma OS 2.2.3 (Base & Pro · `LumaCore-RS 4.0`)

- **Профиль Luma OS с входом в Luma ID и общим фото-аватаром:**
  - В левом верхнем углу **Настроек** карточка **«Профиль Luma OS»** теперь открывает полноценную панель **`LumaIdProfilePanel`** (вход, регистрация, сброс, QR-вход с телефона, список подключённых устройств и отзыв сеансов, подтверждение входа по 10-значному коду, переход к Face ID).
  - Кнопка **«Изменить фото»** сжимает изображение в `192×192` JPEG и мгновенно синхронизирует круглый аватар через общий DPAPI SSO (`%LOCALAPPDATA%\Luma\sso_session.dat`) в **Настройки**, **меню «Пуск»**, **Luma Store**, **Luma Browser** и **Android-приложения**.
  - Встроенный iframe `/luma-store/` теперь также синхронизирует SSO двусторонне через `/api/kernel/luma-id/*` и `postMessage`.
- **Полностью перерисованный раздел «Обновления и откат» (`LumaUpdaterPanel`):**
  - **Одна** главная кнопка **«Проверить обновления»** вместо дублирующих блоков.
  - Чистый переключатель **«Основная ветка» (`2.x.x`)** / **«Бета-ветка» (`H26.12.x`)**.
  - Очищенный вывод заметок релиза — сырой HTML (`<div>`, `<img>`, бейджи) больше никогда не попадает на экран.
  - Сворачиваемый блок **«Откат и архив версий»** и компактная строка диагностики `LumaCore-RS 4.0`.
- **Обновлены данные ядра и интерфейса:** `KernelVersion = "2.2.3"`, `OS_VERSION = "2.2.3"`, `package.json = "2.2.3"`, убраны все устаревшие упоминания `2.0.5`, `2.2.2`, `LumaCore 3.0` и `Luma Browser 3.1.0` в `src/App.tsx`, `kernel_updater_ai.go` и `kernel_browser.go`.

---

## 🛡️ Обновлённый вход и регистрация Luma ID (везде и на всех платформах)

- Новый стеклянный интерфейс с вкладками **«Вход» · «Регистрация» · «Сброс»**, кнопкой показа/скрытия пароля и индикатором надёжности пароля (10+ символов).
- Пошаговая регистрация: **выбор фото профиля прямо на шаге 2** — аватар загружается автоматически сразу после подтверждения почты.
- Выделенная карточка **«Вход по QR-коду»** со встроенным SVG QR-кодом и кодом подтверждения — в **Luma OS**, **Luma Store** (Windows / Android / TV), **Luma Browser** (Windows / Android / TV) и **Luma ID Android `1.0.1`**.
- В `Luma OS` прокси `/api/kernel/luma-id/api` расширен операциями `setup`, `enable`, `inbox`, `sync`, `send`, `dismiss`, а выход сначала отзывает текущее устройство через `/v1/revoke` (с fallback на `/v1/logout`).

---

## 📥 Скачать сборки релиза 2.2.3

| Приложение / Пакет | Платформа | Версия | Размер | Прямая ссылка |
| :--- | :--- | :---: | :---: | :--- |
| **👑 Luma OS 2.2.3 Pro** *(права UAC)* | Windows 10/11 x64 | `2.2.3` | `55.91 МиБ` | [**LumaOS_2.2.3_Pro.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.3/LumaOS_2.2.3_Pro.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.3_Pro.exe) |
| **⬇️ Luma OS 2.2.3 Base** *(без UAC)* | Windows 10/11 x64 | `2.2.3` | `55.91 МиБ` | [**LumaOS_2.2.3_Base.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.3/LumaOS_2.2.3_Base.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_2.2.3_Base.exe) |
| **🛍️ Luma Store 1.4.0** | Windows x64 | `1.4.0` | `49.87 МиБ` | [**LumaStore.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaStore.exe) |
| **🛍️ Luma Store 1.4.0** | Android 9+ | `1.4.0` | `181.7 КиБ` | [**LumaStore_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore_Android.apk) |
| **🛍️ Luma Store 1.4.0** | Android TV / Google TV | `1.4.0` | `181.7 КиБ` | [**LumaStore_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore_TV.apk) |
| **🌐 Luma Browser 3.4.0** | Windows x64 | `3.4.0` | `53.70 МиБ` | [**LumaBrowser.exe**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser.exe) · [зеркало](https://github.com/Tveexty/L_H-3.0/raw/main/LumaBrowser.exe) |
| **🌐 Luma Browser 3.4.0** | Android 9+ | `3.4.0` | `1.63 МиБ` | [**LumaBrowser_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser_Android.apk) |
| **🌐 Luma Browser 3.4.0** | Android TV / Google TV | `3.4.0` | `1.63 МиБ` | [**LumaBrowser_TV.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser_TV.apk) |
| **🛡️ Luma ID 1.0.1** | Android 9+ | `1.0.1` | `181.7 КиБ` | [**LumaID_Android.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/builds/id-1.0.1/LumaID_Android.apk) |
| **📲 Luma Connect** | Android 7.0+ | `2.0.6` | `52.5 КиБ` | [**LumaConnect_H26.12.11.apk**](https://github.com/Tveexty/L_H-3.0/raw/main/LumaConnect_Android/LumaConnect_H26.12.11.apk) |

---

## 🗂️ Матрица Luma Store и Luma Browser (ПК · Android · Android TV) по всем версиям

| Выпуск | Luma Store (Windows / Android / TV) | Luma Browser (Windows / Android / TV) |
| :--- | :--- | :--- |
| **2.2.3** *(актуальная)* | `1.4.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.4.0/LumaStore_TV.apk) | `3.4.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.4.0/LumaBrowser_TV.apk) |
| **Ecosystem 1.3.0** | `1.3.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.3.0/LumaStore_TV.apk) | `3.3.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.3.0/LumaBrowser_TV.apk) |
| **Store 1.2.0 + Browser 3.2.0** | `1.2.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore_TV.apk) | `3.2.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/browser-3.2.0/LumaBrowser_TV.apk) |
| **2.2.2** *(ветка каталога)* | `1.2.0` ([архив](https://github.com/Tveexty/L_H-3.0/raw/main/builds/store-1.2.0/LumaStore.exe)) · 14 подписанных `.luma`-дополнений в `builds/2.2.2/apps/` | [Pro](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.2/LumaOS_2.2.2_Pro.exe) · [Base](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.2/LumaOS_2.2.2_Base.exe) · `3.1.0` (встроено) |
| **2.2.1** | `1.1`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaStore_TV.apk) | `3.1`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.1/LumaBrowser_TV.apk) |
| **2.2.0** | `1.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaStore_TV.apk) | `3.0`: [Win](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser.exe) · [Android](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_Android.apk) · [TV](https://github.com/Tveexty/L_H-3.0/raw/main/builds/2.2.0/LumaBrowser_TV.apk) |

---

## 🔐 Контрольные суммы SHA-256

```text
2975db5f06a8f759c3abd32c309592fcf3fcd9dfd08e6c13c6e516690cea5b52  builds/2.2.3/LumaOS_2.2.3_Base.exe
d3d65aca0e8ade15caed2f908228829bf8781a450f4c7313677d10e40f8888f9  builds/2.2.3/LumaOS_2.2.3_Pro.exe
dbef7e3dd48da438cf50c24d91cff0f98c66592fda1c96f1b871663c4afc1703  builds/store-1.4.0/LumaStore.exe
4f5f4fe287259e8201ec38cad6340961ed39728b040642959d3f1bb7c39f5d81  builds/store-1.4.0/LumaStore_Android.apk
fbc220d74881f93653badac6f15616c10add2561bef9b093f89313e2b884eb86  builds/store-1.4.0/LumaStore_TV.apk
f746cf01cd1a0016621089685fb08f86993a0a29cff2ed63fdeb539459d5df14  builds/browser-3.4.0/LumaBrowser.exe
a53bc79de1a81832ce5af48ccf5c0e67b426177ee7801d82a5dcd1a768d8436c  builds/browser-3.4.0/LumaBrowser_Android.apk
59d254f796b0ad5af471e1e8c5bd55ced556f7411411979058fd60dbd16d93a7  builds/browser-3.4.0/LumaBrowser_TV.apk
034ce40a82dad18223cc95732dfe68e7daced457c870df8b3cb1858fca681a9b  builds/id-1.0.1/LumaID_Android.apk
```

Единый сертификат подписи всех 5 APK (`Luma ID 1.0.1`, `Luma Store 1.4.0`, `Luma Browser 3.4.0`):
`d73018aef1f9d6fe5cf2411e082442c1467c801a5234a0c683009c99b76b2fac`

## 📦 Архив репозитория

- **`builds/`:** **103** `.exe`, **22** `.apk`, **14** подписанных `.luma`-дополнений
- **`beta/`:** **27** `.exe`
- Все прошлые релизы и ветка `release/2.2` сохранены без изменений.

## ✅ Проверено перед публикацией

- `npx tsc --noEmit` — PASS
- `go test ./...` — PASS (включая `TestPublishedPackages` и `TestAddonLifecycle` для всех 14 `.luma`)
- `dotnet publish` — `LumaStore.exe 1.4.0` и `LumaBrowser.exe 3.4.0` — PASS
- `scripts/build-2.2.sh` — `vite build` + `LumaOS_2.2.3_Base.exe` & `Pro.exe` (Rust + Go) — PASS
- `apksigner verify --print-certs` — все 5 APK подписаны одним сертификатом — PASS
- `scripts/test-products.py --views` — Windows (`1440×860`, 18 карточек, кольцо загрузки, 0 «Скачать»), Android TV, Android Phone, Luma ID `1.0.1` — PASS
- `scripts/test-mobile-browser.py --views` (вкл. `setDefaultBrowser` на Android) и `scripts/test-browser-tabs.py --views` (вкл. `setDefaultBrowser` на ПК) — PASS
