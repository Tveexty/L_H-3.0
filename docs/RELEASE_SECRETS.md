# Настройка секретов подписи для публикации Luma Cut Studio и Luma Office Suite

> [!CAUTION]
> **Никогда не создавайте новые ключи подписи для уже опубликованных приложений!**
> Luma Store и Android отклонят обновление поверх `1.5.0` / `2.3.2`, если сертификат APK или ключ издателя `products/web/trust.txt` изменится.
> Никогда не помещайте файлы `.jks`, `.keystore`, `.pem` или пароли в репозиторий Git.

Автоматический workflow: [`.github/workflows/release-cut-office.yml`](../.github/workflows/release-cut-office.yml).

## 1. Какие секреты нужно добавить в GitHub

Перейдите в репозиторий на GitHub: **Settings → Secrets and variables → Actions → New repository secret**.

| Имя секрета | Содержимое |
|---|---|
| `LUMA_ANDROID_KEYSTORE_B64` | Существующий Android keystore (`.jks` / `.keystore`), закодированный в одну строку Base64 |
| `LUMA_KEY_ALIAS` | Alias ключа подписи Android внутри keystore |
| `LUMA_KEY_PASSWORD` | Пароль от keystore и ключа (файл `LUMA_KEY_PASSWORD_FILE` без перевода строки в конце) |
| `LUMA_CATALOG_KEY_PEM` | Приватный ECDSA P-256 PEM-ключ издателя, публичная часть которого совпадает с `products/web/trust.txt` |

### Ожидаемые отпечатки существующих ключей

- **Android APK (`os.luma.office`, `os.luma.cut`, `os.luma.preview.*`):**
  `a415514220e35d94f699e4ce1eba9dee91c7fff39a0f506d59520423f86d0d82` (проверяется в `products/android/apkmeta.py`; `os.luma.code` `1.3.0` временно сохраняет `LEGACY_CODE`: `c633f965c615b9c05425d1b85146eca49208d6707d1a1c821ed9ad91ad3a6000`).
- **Ключ каталога и Windows EXE (`LUMAEXE2`):**
  SPKI Base64 в файле `products/web/trust.txt`.

Workflow автоматически останавливается с ошибкой, если хотя бы один секрет отсутствует или его отпечаток не совпадает с боевыми якорями доверия.

## 2. Как закодировать ключи на своём компьютере

**Linux / macOS:**

```bash
base64 -w0 path/to/release.jks   # вставить в LUMA_ANDROID_KEYSTORE_B64
cat path/to/catalog-private.pem  # вставить в LUMA_CATALOG_KEY_PEM
```

**Windows (PowerShell):**

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\release.jks")) | Set-Clipboard
Get-Content -Raw "C:\path\to\catalog-private.pem" | Set-Clipboard
```

## 3. Как запустить сборку и публикацию

1. Откройте **Actions → Release Luma Cut & Office (Signed) → Run workflow**.
2. Выберите параметры:
   - `targets`: `office_all` (Android + Windows Office Suite), `office_android`, `office_windows`, `cut_all` (Android + Windows Cut Studio), `cut_android`, `cut_windows` или `all`.
   - `mobile_version`: например `1.6.0`.
   - `mobile_code`: например `10600` (должен быть строго больше `10500`).
   - `desktop_version`: например `2.4.0` (строго больше `2.3.2`).
   - `publish`:
     - **`false` (рекомендуется для первого прогона)** — собирает, подписывает, прогоняет все тесты и прикладывает артефакты без изменения ветки `main`.
     - **`true`** — после прохождения всех тестов и проверок подписей публикует бинарники и подписанные каталоги (`products/store_catalog.json`, `products/editors.json`, `products/android-updates.json`, `products/desktop.json`, `products/addons.json`) напрямую в `main` **без создания GitHub Release**.

## 4. Как проверить, что Luma Store видит обновление

После публикации в `main`:

```bash
python3 scripts/test-android-updates.py
python3 scripts/test-store-android-live.py
```

Также проверьте прямые ссылки `https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/mobile-1.6.0/LumaCutStudio_Android.apk` и `builds/desktop/2.4.0/LumaCutStudio.exe`.
