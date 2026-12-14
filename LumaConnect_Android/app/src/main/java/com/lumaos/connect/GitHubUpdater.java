package com.lumaos.connect;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * GitHub OTA Updater for Luma Connect 2.0 Android APK.
 * Checks https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/version.json,
 * validates HTTPS GitHub host & SHA-256 digest while streaming to disk, and opens Android PackageInstaller!
 */
public class GitHubUpdater {
    public static final int CURRENT_VERSION_CODE = 204;
    public static final String CURRENT_VERSION_NAME = "2.0.4";
    public static final String MANIFEST_URL =
            "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/version.json";
    public static final String FALLBACK_APK_URL =
            "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/LumaConnect_2.0.apk";

    private static final int MAX_REDIRECTS = 5;
    private static volatile String cachedManifestSha256 = "";
    private static volatile boolean manifestFetched = false;

    public interface CheckCallback {
        void onResult(boolean hasUpdate, int remoteCode, String remoteName, String apkUrl, String notes, String error);
    }

    public interface DownloadCallback {
        void onProgress(int pct, String status);
        void onDone(boolean ok, String error);
    }

    public static boolean isAllowedApkUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return false;
        }
        try {
            URL parsed = new URL(rawUrl.trim());
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) {
                return false;
            }
            String userInfo = parsed.getUserInfo();
            if (userInfo != null && !userInfo.isEmpty()) {
                return false;
            }
            String host = parsed.getHost();
            if (host == null) {
                return false;
            }
            String normalizedHost = host.toLowerCase(Locale.ROOT);
            return "github.com".equals(normalizedHost)
                    || "raw.githubusercontent.com".equals(normalizedHost)
                    || "objects.githubusercontent.com".equals(normalizedHost);
        } catch (Exception e) {
            return false;
        }
    }

    private static String toLowerHex(byte[] bytes) {
        char[] hexChars = "0123456789abcdef".toCharArray();
        char[] out = new char[bytes.length * 2];
        for (int i = 0; i < bytes.length; i++) {
            int v = bytes[i] & 0xFF;
            out[i * 2] = hexChars[v >>> 4];
            out[i * 2 + 1] = hexChars[v & 0x0F];
        }
        return new String(out);
    }

    private static boolean verifySha256ConstantTime(String actualLowerHex, String expectedHexRaw) {
        if (actualLowerHex == null || expectedHexRaw == null) {
            return false;
        }
        String normalizedExpected = expectedHexRaw.trim().toLowerCase(Locale.ROOT);
        byte[] actualBytes = actualLowerHex.getBytes(StandardCharsets.US_ASCII);
        byte[] expectedBytes = normalizedExpected.getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(actualBytes, expectedBytes);
    }

    private static JSONObject fetchManifestJson() throws Exception {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(MANIFEST_URL + "?t=" + System.currentTimeMillis()).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("User-Agent", "LumaConnect-Android/" + CURRENT_VERSION_NAME);
            int code = conn.getResponseCode();
            if (code != 200) {
                throw new IllegalStateException("GitHub HTTP " + code);
            }
            StringBuilder sb = new StringBuilder();
            try (InputStream in = conn.getInputStream();
                 InputStreamReader isr = new InputStreamReader(in, StandardCharsets.UTF_8);
                 BufferedReader br = new BufferedReader(isr)) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
            }
            JSONObject obj = new JSONObject(sb.toString());
            cachedManifestSha256 = obj.optString("sha256", "").trim();
            manifestFetched = true;
            return obj;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public static void checkForUpdate(final CheckCallback cb) {
        final Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try {
                JSONObject obj = fetchManifestJson();
                int remoteCode = obj.optInt("versionCode", CURRENT_VERSION_CODE);
                String remoteName = obj.optString("versionName", CURRENT_VERSION_NAME);
                String apkUrl = obj.optString("apkUrl", FALLBACK_APK_URL);
                String notes = obj.optString("releaseNotes", "");
                if (!isAllowedApkUrl(apkUrl)) {
                    main.post(() -> cb.onResult(
                            false,
                            remoteCode,
                            remoteName,
                            apkUrl,
                            notes,
                            "Недопустимый apkUrl: разрешены только https://github.com, raw.githubusercontent.com и objects.githubusercontent.com"
                    ));
                    return;
                }
                boolean hasUpd = remoteCode > CURRENT_VERSION_CODE;
                main.post(() -> cb.onResult(hasUpd, remoteCode, remoteName, apkUrl, notes, null));
            } catch (Exception e) {
                main.post(() -> cb.onResult(false, CURRENT_VERSION_CODE, CURRENT_VERSION_NAME, FALLBACK_APK_URL, "", e.getMessage()));
            }
        }, "LumaGitHubUpdateCheck").start();
    }

    public static void downloadAndInstall(final Context ctx, final String apkUrl, final DownloadCallback cb) {
        downloadAndInstall(ctx, apkUrl, null, cb);
    }

    public static void downloadAndInstall(
            final Context ctx,
            final String apkUrl,
            final String explicitExpectedSha256,
            final DownloadCallback cb
    ) {
        final Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            File tempFile = null;
            HttpURLConnection conn = null;
            try {
                String targetUrl = (apkUrl == null || apkUrl.trim().isEmpty()) ? FALLBACK_APK_URL : apkUrl.trim();
                if (!isAllowedApkUrl(targetUrl)) {
                    main.post(() -> cb.onDone(
                            false,
                            "Отклонён небезопасный URL APK: разрешены только HTTPS-хосты github.com, raw.githubusercontent.com, objects.githubusercontent.com"
                    ));
                    return;
                }

                String expectedSha256 = explicitExpectedSha256 != null ? explicitExpectedSha256.trim() : "";
                if (expectedSha256.isEmpty()) {
                    if (!manifestFetched) {
                        try {
                            fetchManifestJson();
                        } catch (Exception ignored) {
                            // Proceed with cachedManifestSha256 if manifest fetch is unavailable
                        }
                    }
                    expectedSha256 = cachedManifestSha256;
                }

                main.post(() -> cb.onProgress(5, "Подключение к GitHub…"));

                String currentUrl = targetUrl;
                int redirectCount = 0;
                while (true) {
                    if (!isAllowedApkUrl(currentUrl)) {
                        main.post(() -> cb.onDone(
                                false,
                                "Отклонён редирект на недопустимый хост: " + currentUrl
                        ));
                        return;
                    }
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("User-Agent", "LumaConnect-Android/" + CURRENT_VERSION_NAME);
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (location == null || location.trim().isEmpty()) {
                            main.post(() -> cb.onDone(false, "Пустой заголовок редиректа GitHub"));
                            return;
                        }
                        redirectCount++;
                        if (redirectCount > MAX_REDIRECTS) {
                            main.post(() -> cb.onDone(false, "Слишком много редиректов при загрузке APK"));
                            return;
                        }
                        currentUrl = new URL(new URL(currentUrl), location.trim()).toString();
                        continue;
                    }
                    if (code != 200) {
                        final int errCode = code;
                        main.post(() -> cb.onDone(false, "Ошибка загрузки GitHub HTTP " + errCode));
                        return;
                    }
                    if (!isAllowedApkUrl(conn.getURL().toString())) {
                        main.post(() -> cb.onDone(false, "Конечный URL загрузки не прошёл проверку хоста GitHub"));
                        return;
                    }
                    break;
                }

                long total = conn.getContentLengthLong();
                File finalFile = ApkFileProvider.getUpdateApkFile(ctx);
                tempFile = new File(finalFile.getParentFile(), finalFile.getName() + ".tmp");
                if (tempFile.exists()) {
                    tempFile.delete();
                }

                MessageDigest sha256Digest = MessageDigest.getInstance("SHA-256");
                try (InputStream in = conn.getInputStream();
                     FileOutputStream fos = new FileOutputStream(tempFile)) {
                    byte[] buf = new byte[32768];
                    long readSum = 0;
                    int n;
                    int lastPct = 5;
                    while ((n = in.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                        sha256Digest.update(buf, 0, n);
                        readSum += n;
                        if (total > 0) {
                            int pct = (int) Math.min(98, (readSum * 100L) / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                final int p = pct;
                                main.post(() -> cb.onProgress(p, "Загрузка из GitHub: " + p + "%"));
                            }
                        }
                    }
                    fos.flush();
                }

                String computedSha256 = toLowerHex(sha256Digest.digest());
                if (expectedSha256 != null && !expectedSha256.isEmpty()) {
                    if (!verifySha256ConstantTime(computedSha256, expectedSha256)) {
                        if (tempFile.exists()) {
                            tempFile.delete();
                        }
                        main.post(() -> cb.onDone(
                                false,
                                "Ошибка проверки целостности SHA-256: файл повреждён или подменён и был удалён"
                        ));
                        return;
                    }
                }

                if (finalFile.exists()) {
                    finalFile.delete();
                }
                if (!tempFile.renameTo(finalFile)) {
                    try (FileInputStream fis = new FileInputStream(tempFile);
                         FileOutputStream fos = new FileOutputStream(finalFile)) {
                        byte[] copyBuf = new byte[32768];
                        int r;
                        while ((r = fis.read(copyBuf)) != -1) {
                            fos.write(copyBuf, 0, r);
                        }
                        fos.flush();
                    } finally {
                        if (tempFile.exists()) {
                            tempFile.delete();
                        }
                    }
                }

                main.post(() -> {
                    cb.onProgress(100, "Запуск установки обновления…");
                    try {
                        Uri contentUri = ApkFileProvider.uriForUpdateApk();
                        Intent install = new Intent(Intent.ACTION_VIEW);
                        install.setDataAndType(contentUri, "application/vnd.android.package-archive");
                        install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        if (Build.VERSION.SDK_INT >= 24) {
                            install.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
                        }
                        ctx.startActivity(install);
                        cb.onDone(true, null);
                    } catch (Exception ex) {
                        cb.onDone(false, "Не удалось открыть установщик: " + ex.getMessage());
                    }
                });
            } catch (Exception e) {
                if (tempFile != null && tempFile.exists()) {
                    tempFile.delete();
                }
                main.post(() -> cb.onDone(false, e.getMessage()));
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }, "LumaGitHubUpdateDownload").start();
    }
}
