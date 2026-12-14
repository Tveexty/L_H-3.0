package com.lumaos.connect;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import android.content.ContentResolver;

import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Luma Connect 2.0 — Native Android Ecosystem Application for Luma OS 2.0 (Horizon).
 * Features:
 *   1. Live PC Screen Viewer + Touch/Click/Keyboard/Volume/Media Control
 *   2. Real Phone -> PC Screen Mirroring via Android MediaProjection (ScreenMirrorService)
 *   3. Background Phone Unlock Guard ("Это вы? Да / Нет") via UnlockGuardService
 *   4. Native GitHub OTA Auto-Updater (Tveexty/L_H-3.0) with 1-tap APK install
 */
public class MainActivity extends Activity {
    private static final int REQ_MEDIA_PROJECTION = 3001;
    private static final int REQ_PICK_FILE = 3002;
    private static final int REQ_NOTIF_PERM = 3003;

    private EditText ipEdit;
    private EditText pinEdit;
    private TextView statusTxt;
    private ImageView pcScreenView;
    private TextView mirrorStatusTxt;
    private Button mirrorToggleBtn;
    private Switch guardSwitch;
    private TextView updateInfoTxt;
    private ProgressBar updateProgress;
    private Button updateActionBtn;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean livePcScreenOn = new AtomicBoolean(false);
    private PcScreenLoopTask pcScreenLoopTask;
    private Thread pcScreenLoopThread;
    private volatile int currentVolume = 50;
    private volatile String pendingApkUrl = GitHubUpdater.FALLBACK_APK_URL;
    private int dp;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        dp = Math.max(1, (int) getResources().getDisplayMetrics().density);

        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERM);
            }
        }

        ScrollView scroll = new ScrollView(this);
        GradientDrawable rootBg = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.parseColor("#040915"), Color.parseColor("#0B162C"), Color.parseColor("#050B18")}
        );
        scroll.setBackground(rootBg);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(16 * dp, 28 * dp, 16 * dp, 36 * dp);
        scroll.addView(root);

        // Header
        TextView hdr = new TextView(this);
        hdr.setText("Luma Connect 2.0");
        hdr.setTextColor(Color.WHITE);
        hdr.setTextSize(24f);
        root.addView(hdr);

        TextView sub = new TextView(this);
        sub.setText("Экосистема Luma OS 2.0 · Экран ПК · Трансляция · Защита входа · GitHub OTA");
        sub.setTextColor(Color.parseColor("#7DD3FC"));
        sub.setTextSize(12f);
        sub.setPadding(0, 2 * dp, 0, 14 * dp);
        root.addView(sub);

        SharedPreferences prefs = getSharedPreferences("luma_connect_20", MODE_PRIVATE);
        currentVolume = Math.max(0, Math.min(100, prefs.getInt("pc_volume", 50)));

        // CARD 1: PC Pairing & Connection
        LinearLayout connCard = makeGlassCard();
        addCardTitle(connCard, "Подключение к ПК (LAN :49218)");

        ipEdit = makeInput("IP компьютера (напр. 192.168.1.42)", prefs.getString("pc_ip", "192.168.1."));
        pinEdit = makeInput("6-значный PIN с экрана Luma OS", prefs.getString("pc_pin", ""));
        connCard.addView(ipEdit);
        connCard.addView(pinEdit);

        statusTxt = new TextView(this);
        statusTxt.setText("Статус: введите IP и PIN из Суперустройства на ПК");
        statusTxt.setTextColor(Color.parseColor("#94A3B8"));
        statusTxt.setTextSize(12f);
        statusTxt.setPadding(0, 4 * dp, 0, 10 * dp);
        connCard.addView(statusTxt);

        Button connectBtn = makeButton("Подключиться и сохранить", "#0284C7", "#2563EB");
        connectBtn.setOnClickListener(v -> saveAndConnect());
        connCard.addView(connectBtn);
        root.addView(connCard);

        // CARD 2: Live PC Screen Viewer & Remote Control
        LinearLayout pcCard = makeGlassCard();
        addCardTitle(pcCard, "Живой экран ПК (просмотр и управление)");

        pcScreenView = new ImageView(this);
        pcScreenView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        pcScreenView.setBackgroundColor(Color.parseColor("#020617"));
        LinearLayout.LayoutParams imgLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 210 * dp
        );
        imgLp.bottomMargin = 10 * dp;
        pcScreenView.setLayoutParams(imgLp);
        pcScreenView.setOnTouchListener((v, ev) -> {
            if (ev.getAction() == MotionEvent.ACTION_UP) {
                sendPcControl("lclick", 0, 0, "");
                Toast.makeText(this, "Клик отправлен на ПК", Toast.LENGTH_SHORT).show();
            }
            return true;
        });
        pcCard.addView(pcScreenView);

        LinearLayout pcBtns = new LinearLayout(this);
        pcBtns.setOrientation(LinearLayout.HORIZONTAL);
        Button btnStartPcView = makeButton("Смотреть экран ПК", "#0EA5E9", "#0284C7");
        btnStartPcView.setOnClickListener(v -> {
            if (livePcScreenOn.get()) {
                stopPcScreenLoop();
            } else {
                startPcScreenLoop();
            }
            btnStartPcView.setText(livePcScreenOn.get() ? "Остановить экран ПК" : "Смотреть экран ПК");
        });
        LinearLayout.LayoutParams b1 = new LinearLayout.LayoutParams(0, 44 * dp, 1f);
        b1.rightMargin = 6 * dp;
        btnStartPcView.setLayoutParams(b1);

        Button btnClip = makeButton("Буфер -> ПК", "#4F46E5", "#4338CA");
        btnClip.setOnClickListener(v -> syncClipboardToPc());
        LinearLayout.LayoutParams b2 = new LinearLayout.LayoutParams(0, 44 * dp, 1f);
        b2.leftMargin = 6 * dp;
        btnClip.setLayoutParams(b2);

        pcBtns.addView(btnStartPcView);
        pcBtns.addView(btnClip);
        pcCard.addView(pcBtns);

        LinearLayout mediaRow = new LinearLayout(this);
        mediaRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams mrLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        mrLp.topMargin = 8 * dp;
        mediaRow.setLayoutParams(mrLp);
        String[][] ctrls = {
                {"Громк -", "volume_down"}, {"Пауза", "media_play"}, {"Громк +", "volume_up"}, {"Заблок. ПК", "lock"}
        };
        for (String[] c : ctrls) {
            Button cb = makeSmallBtn(c[0]);
            final String act = c[1];
            cb.setOnClickListener(v -> {
                if ("volume_down".equals(act)) adjustPcVolume(-5);
                else if ("volume_up".equals(act)) adjustPcVolume(5);
                else sendPcControl(act, 0, 0, "");
            });
            LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(0, 38 * dp, 1f);
            clp.setMargins(3 * dp, 0, 3 * dp, 0);
            cb.setLayoutParams(clp);
            mediaRow.addView(cb);
        }
        pcCard.addView(mediaRow);
        root.addView(pcCard);

        // CARD 3: Phone -> PC Live Screen Mirroring (MediaProjection)
        LinearLayout mirrorCard = makeGlassCard();
        addCardTitle(mirrorCard, "Экран смартфона на ПК (MediaProjection)");
        mirrorStatusTxt = new TextView(this);
        mirrorStatusTxt.setText(ScreenMirrorService.isRunning ? "Трансляция на ПК активна" : "Нажмите, чтобы вывести экран телефона в окно Суперустройства на ПК");
        mirrorStatusTxt.setTextColor(Color.parseColor("#CBD5E1"));
        mirrorStatusTxt.setTextSize(12f);
        mirrorStatusTxt.setPadding(0, 0, 0, 10 * dp);
        mirrorCard.addView(mirrorStatusTxt);

        mirrorToggleBtn = makeButton(
                ScreenMirrorService.isRunning ? "Остановить трансляцию экрана" : "Транслировать экран на ПК",
                "#10B981", "#059669"
        );
        mirrorToggleBtn.setOnClickListener(v -> togglePhoneMirror());
        mirrorCard.addView(mirrorToggleBtn);
        root.addView(mirrorCard);

        // CARD 4: Phone Unlock Guard ("Это вы? Да / Нет")
        LinearLayout guardCard = makeGlassCard();
        addCardTitle(guardCard, "Защита разблокировки ПК («Это вы? Да / Нет»)");
        TextView gDesc = new TextView(this);
        gDesc.setText("Пока защита включена, при попытке разблокировать ПК на телефоне мгновенно всплывёт окно подтверждения. «Нет» — полностью блокирует доступ к компьютеру.");
        gDesc.setTextColor(Color.parseColor("#CBD5E1"));
        gDesc.setTextSize(12f);
        gDesc.setPadding(0, 0, 0, 10 * dp);
        guardCard.addView(gDesc);

        guardSwitch = new Switch(this);
        guardSwitch.setText("Фоновая защита разблокировки ПК");
        guardSwitch.setTextColor(Color.WHITE);
        guardSwitch.setChecked(UnlockGuardService.isRunning || prefs.getBoolean("guard_on", true));
        guardSwitch.setOnCheckedChangeListener((btn, checked) -> {
            prefs.edit().putBoolean("guard_on", checked).apply();
            if (checked) startUnlockGuardService();
            else stopService(new Intent(this, UnlockGuardService.class));
        });
        guardCard.addView(guardSwitch);

        Button sendFileBtn = makeButton("Отправить фото / файл на рабочий стол ПК", "#6366F1", "#4F46E5");
        LinearLayout.LayoutParams sfLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 44 * dp
        );
        sfLp.topMargin = 10 * dp;
        sendFileBtn.setLayoutParams(sfLp);
        sendFileBtn.setOnClickListener(v -> {
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.setType("*/*");
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(Intent.createChooser(pick, "Отправить в Luma OS 2.0"), REQ_PICK_FILE);
        });
        guardCard.addView(sendFileBtn);
        root.addView(guardCard);

        // CARD 5: GitHub OTA Self-Updater
        LinearLayout updCard = makeGlassCard();
        addCardTitle(updCard, "Обновление через GitHub (Tveexty/L_H-3.0)");
        updateInfoTxt = new TextView(this);
        updateInfoTxt.setText("Текущая версия: Luma Connect v" + GitHubUpdater.CURRENT_VERSION_NAME + " (build " + GitHubUpdater.CURRENT_VERSION_CODE + ")");
        updateInfoTxt.setTextColor(Color.parseColor("#CBD5E1"));
        updateInfoTxt.setTextSize(12f);
        updateInfoTxt.setPadding(0, 0, 0, 8 * dp);
        updCard.addView(updateInfoTxt);

        updateProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        updateProgress.setMax(100);
        updateProgress.setVisibility(View.GONE);
        updCard.addView(updateProgress);

        LinearLayout updRow = new LinearLayout(this);
        updRow.setOrientation(LinearLayout.HORIZONTAL);
        Button checkBtn = makeButton("Проверить GitHub", "#334155", "#1E293B");
        LinearLayout.LayoutParams u1 = new LinearLayout.LayoutParams(0, 44 * dp, 1f);
        u1.rightMargin = 6 * dp;
        checkBtn.setLayoutParams(u1);
        checkBtn.setOnClickListener(v -> checkGitHubUpdate());

        updateActionBtn = makeButton("Скачать и установить", "#0EA5E9", "#6366F1");
        LinearLayout.LayoutParams u2 = new LinearLayout.LayoutParams(0, 44 * dp, 1f);
        u2.leftMargin = 6 * dp;
        updateActionBtn.setLayoutParams(u2);
        updateActionBtn.setOnClickListener(v -> runGitHubInstall());

        updRow.addView(checkBtn);
        updRow.addView(updateActionBtn);
        updCard.addView(updRow);
        root.addView(updCard);

        setContentView(scroll);

        if (guardSwitch.isChecked() && !prefs.getString("pc_ip", "").isEmpty()) {
            startUnlockGuardService();
        }
    }

    private String getBaseUrl() {
        String ip = ipEdit.getText().toString().trim();
        if (ip.isEmpty()) return "";
        if (ip.startsWith("http://") || ip.startsWith("https://")) return ip;
        return "http://" + ip + ":49218";
    }

    private String getPin() {
        return pinEdit.getText().toString().trim();
    }

    private void saveAndConnect() {
        String ip = ipEdit.getText().toString().trim();
        String pin = getPin();
        getSharedPreferences("luma_connect_20", MODE_PRIVATE).edit()
                .putString("pc_ip", ip)
                .putString("pc_pin", pin)
                .apply();
        if (ip.isEmpty() || pin.isEmpty()) {
            statusTxt.setText("Введите IP и 6-значный PIN с ПК");
            return;
        }
        statusTxt.setText("Подключение к " + ip + "…");
        new Thread(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(getBaseUrl() + "/api/connect2/status?pin=" + pin).openConnection();
                conn.setConnectTimeout(3500);
                conn.setReadTimeout(3500);
                conn.setRequestProperty("X-Oxygen-PIN", pin);
                conn.setRequestProperty("X-Luma-Device", Build.MODEL);
                int code = conn.getResponseCode();
                conn.disconnect();
                mainHandler.post(() -> {
                    if (code == 200) {
                        statusTxt.setTextColor(Color.parseColor("#34D399"));
                        statusTxt.setText("Подключено к Luma OS 2.0 (" + ip + ") · Защита активна");
                        if (guardSwitch.isChecked()) startUnlockGuardService();
                    } else {
                        statusTxt.setTextColor(Color.parseColor("#FB7185"));
                        statusTxt.setText("Ошибка подключения (HTTP " + code + ") — проверьте PIN и Wi-Fi");
                    }
                });
            } catch (Exception e) {
                mainHandler.post(() -> {
                    statusTxt.setTextColor(Color.parseColor("#FB7185"));
                    statusTxt.setText("Нет связи с ПК: " + e.getMessage());
                });
            }
        }).start();
    }

    private void startUnlockGuardService() {
        Intent svc = new Intent(this, UnlockGuardService.class);
        svc.setAction(UnlockGuardService.ACTION_START);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
        else startService(svc);
    }

    private void togglePhoneMirror() {
        if (ScreenMirrorService.isRunning) {
            stopService(new Intent(this, ScreenMirrorService.class));
            mirrorStatusTxt.setText("Трансляция остановлена");
            mirrorToggleBtn.setText("Транслировать экран на ПК");
            return;
        }
        if (getBaseUrl().isEmpty() || getPin().isEmpty()) {
            Toast.makeText(this, "Сначала введите IP и PIN ПК", Toast.LENGTH_SHORT).show();
            return;
        }
        MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        startActivityForResult(mpm.createScreenCaptureIntent(), REQ_MEDIA_PROJECTION);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_MEDIA_PROJECTION && resultCode == RESULT_OK && data != null) {
            Intent svc = new Intent(this, ScreenMirrorService.class);
            svc.setAction(ScreenMirrorService.ACTION_START);
            svc.putExtra(ScreenMirrorService.EXTRA_RESULT_CODE, resultCode);
            svc.putExtra(ScreenMirrorService.EXTRA_RESULT_DATA, data);
            svc.putExtra(ScreenMirrorService.EXTRA_BASE_URL, getBaseUrl());
            svc.putExtra(ScreenMirrorService.EXTRA_PIN, getPin());
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
            else startService(svc);
            mirrorStatusTxt.setText("Идёт живая трансляция экрана на ПК!");
            mirrorToggleBtn.setText("Остановить трансляцию экрана");
        } else if (requestCode == REQ_PICK_FILE && resultCode == RESULT_OK && data != null && data.getData() != null) {
            uploadUriToPc(data.getData());
        }
    }

    private synchronized void stopPcScreenLoop() {
        livePcScreenOn.set(false);
        if (pcScreenLoopTask != null) {
            pcScreenLoopTask.cancel();
            pcScreenLoopTask = null;
        }
        if (pcScreenLoopThread != null) {
            pcScreenLoopThread.interrupt();
            pcScreenLoopThread = null;
        }
    }

    private synchronized void startPcScreenLoop() {
        stopPcScreenLoop();
        final String base = getBaseUrl();
        final String pin = getPin();
        if (base.isEmpty() || pin.isEmpty()) {
            livePcScreenOn.set(false);
            return;
        }
        livePcScreenOn.set(true);
        pcScreenLoopTask = new PcScreenLoopTask(this, base, pin, livePcScreenOn);
        pcScreenLoopThread = new Thread(pcScreenLoopTask, "LumaPcScreenLoop");
        pcScreenLoopThread.setDaemon(true);
        pcScreenLoopThread.start();
    }

    private static final class PcScreenLoopTask implements Runnable {
        private final WeakReference<MainActivity> activityRef;
        private final String baseUrl;
        private final String pin;
        private final AtomicBoolean activeFlag;
        private volatile boolean cancelled = false;

        PcScreenLoopTask(MainActivity activity, String baseUrl, String pin, AtomicBoolean activeFlag) {
            this.activityRef = new WeakReference<>(activity);
            this.baseUrl = baseUrl;
            this.pin = pin;
            this.activeFlag = activeFlag;
        }

        void cancel() {
            cancelled = true;
        }

        @Override
        public void run() {
            while (!cancelled && activeFlag.get() && !Thread.currentThread().isInterrupted()) {
                MainActivity act = activityRef.get();
                if (act == null || act.isFinishing() || act.isDestroyed()) {
                    activeFlag.set(false);
                    break;
                }
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(baseUrl + "/api/pc/screen.jpg?t=" + System.currentTimeMillis()).openConnection();
                    conn.setConnectTimeout(2000);
                    conn.setReadTimeout(2500);
                    conn.setRequestProperty("X-Luma-Pin", pin);
                    conn.setRequestProperty("X-Oxygen-PIN", pin);
                    if (conn.getResponseCode() == 200) {
                        try (InputStream is = conn.getInputStream()) {
                            final Bitmap bmp = BitmapFactory.decodeStream(is);
                            if (bmp != null && !cancelled && activeFlag.get()) {
                                MainActivity target = activityRef.get();
                                if (target != null && !target.isFinishing() && !target.isDestroyed()) {
                                    target.mainHandler.post(() -> {
                                        MainActivity ui = activityRef.get();
                                        if (ui != null && !ui.isFinishing() && !ui.isDestroyed() && ui.pcScreenView != null) {
                                            ui.pcScreenView.setImageBitmap(bmp);
                                        }
                                    });
                                }
                            }
                        }
                    }
                } catch (Throwable ignored) {
                } finally {
                    if (conn != null) conn.disconnect();
                }
                try {
                    Thread.sleep(110);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
    }

    private void adjustPcVolume(final int delta) {
        final int nextVol = Math.max(0, Math.min(100, currentVolume + delta));
        currentVolume = nextVol;
        getSharedPreferences("luma_connect_20", MODE_PRIVATE).edit().putInt("pc_volume", nextVol).apply();
        final String base = getBaseUrl();
        final String pin = getPin();
        if (base.isEmpty() || pin.isEmpty()) return;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject j = new JSONObject();
                j.put("action", "volume");
                j.put("delta", delta);
                j.put("value", nextVol);
                byte[] b = j.toString().getBytes(StandardCharsets.UTF_8);
                conn = (HttpURLConnection) new URL(base + "/api/control").openConnection();
                conn.setConnectTimeout(3000);
                conn.setReadTimeout(3000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("X-Luma-Pin", pin);
                conn.setRequestProperty("X-Oxygen-PIN", pin);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(b);
                }
                conn.getResponseCode();
            } catch (Throwable ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void sendPcControl(final String action, final int dx, final int dy, final String text) {
        final String base = getBaseUrl();
        final String pin = getPin();
        if (base.isEmpty() || pin.isEmpty()) return;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject j = new JSONObject();
                j.put("action", action);
                j.put("dx", dx);
                j.put("dy", dy);
                if ("volume".equals(action)) j.put("value", Integer.parseInt(text));
                else j.put("text", text);
                byte[] b = j.toString().getBytes(StandardCharsets.UTF_8);
                conn = (HttpURLConnection) new URL(base + "/api/control").openConnection();
                conn.setConnectTimeout(3000);
                conn.setReadTimeout(3000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("X-Luma-Pin", pin);
                conn.setRequestProperty("X-Oxygen-PIN", pin);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(b);
                }
                conn.getResponseCode();
            } catch (Throwable ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void syncClipboardToPc() {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm == null || !cm.hasPrimaryClip()) return;
        ClipData.Item item = cm.getPrimaryClip().getItemAt(0);
        final String txt = item.coerceToText(this).toString();
        final String base = getBaseUrl();
        final String pin = getPin();
        if (base.isEmpty() || pin.isEmpty()) return;
        final WeakReference<MainActivity> selfRef = new WeakReference<>(this);
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject j = new JSONObject();
                j.put("text", txt);
                byte[] b = j.toString().getBytes(StandardCharsets.UTF_8);
                conn = (HttpURLConnection) new URL(base + "/api/clipboard").openConnection();
                conn.setConnectTimeout(3000);
                conn.setReadTimeout(3000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("X-Luma-Pin", pin);
                conn.setRequestProperty("X-Oxygen-PIN", pin);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(b);
                }
                conn.getResponseCode();
                mainHandler.post(() -> {
                    MainActivity act = selfRef.get();
                    if (act != null && !act.isFinishing()) {
                        Toast.makeText(act, "Буфер отправлен на ПК", Toast.LENGTH_SHORT).show();
                    }
                });
            } catch (Throwable ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void uploadUriToPc(final Uri uri) {
        final String base = getBaseUrl();
        final String pin = getPin();
        if (base.isEmpty() || pin.isEmpty()) return;
        final ContentResolver resolver = getApplicationContext().getContentResolver();
        final WeakReference<MainActivity> selfRef = new WeakReference<>(this);
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String boundary = "----LumaConnectBoundary" + System.currentTimeMillis();
                byte[] headerBytes = ("--" + boundary + "\r\n" +
                        "Content-Disposition: form-data; name=\"file\"; filename=\"phone_upload_" + System.currentTimeMillis() + ".bin\"\r\n" +
                        "Content-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8);
                byte[] footerBytes = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);

                try (InputStream is = resolver.openInputStream(uri)) {
                    if (is == null) return;
                    conn = (HttpURLConnection) new URL(base + "/api/upload").openConnection();
                    conn.setConnectTimeout(6000);
                    conn.setReadTimeout(60000);
                    conn.setRequestMethod("POST");
                    conn.setDoOutput(true);
                    conn.setChunkedStreamingMode(65536);
                    conn.setRequestProperty("X-Luma-Pin", pin);
                    conn.setRequestProperty("X-Oxygen-PIN", pin);
                    conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);

                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(headerBytes);
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = is.read(buf)) != -1) {
                            os.write(buf, 0, n);
                        }
                        os.write(footerBytes);
                        os.flush();
                    }
                    final int code = conn.getResponseCode();
                    mainHandler.post(() -> {
                        MainActivity act = selfRef.get();
                        if (act != null && !act.isFinishing()) {
                            Toast.makeText(act, code == 200 ? "Файл отправлен на ПК!" : "Ошибка отправки: " + code, Toast.LENGTH_SHORT).show();
                        }
                    });
                }
            } catch (Throwable e) {
                final String msg = e.getMessage();
                mainHandler.post(() -> {
                    MainActivity act = selfRef.get();
                    if (act != null && !act.isFinishing()) {
                        Toast.makeText(act, "Ошибка: " + msg, Toast.LENGTH_SHORT).show();
                    }
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }, "LumaFileUpload").start();
    }

    private void checkGitHubUpdate() {
        updateInfoTxt.setText("Проверка GitHub Tveexty/L_H-3.0…");
        GitHubUpdater.checkForUpdate((hasUpd, rCode, rName, apkUrl, notes, err) -> {
            pendingApkUrl = apkUrl;
            if (err != null) {
                updateInfoTxt.setText("Ошибка проверки GitHub: " + err);
            } else if (hasUpd) {
                updateInfoTxt.setText("Доступно обновление v" + rName + " (build " + rCode + ")!\n" + notes);
            } else {
                updateInfoTxt.setText("Установлена актуальная версия v" + GitHubUpdater.CURRENT_VERSION_NAME + " (GitHub: v" + rName + ")");
            }
        });
    }

    private void runGitHubInstall() {
        updateProgress.setVisibility(View.VISIBLE);
        updateProgress.setProgress(5);
        updateActionBtn.setEnabled(false);
        GitHubUpdater.downloadAndInstall(this, pendingApkUrl, new GitHubUpdater.DownloadCallback() {
            @Override
            public void onProgress(int pct, String status) {
                updateProgress.setProgress(pct);
                updateInfoTxt.setText(status);
            }

            @Override
            public void onDone(boolean ok, String error) {
                updateActionBtn.setEnabled(true);
                if (!ok) {
                    updateInfoTxt.setText("Ошибка обновления: " + error);
                } else {
                    updateInfoTxt.setText("Обновление загружено — подтвердите установку Android");
                }
            }
        });
    }

    private LinearLayout makeGlassCard() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(16 * dp, 16 * dp, 16 * dp, 16 * dp);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.bottomMargin = 14 * dp;
        card.setLayoutParams(lp);
        GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#2438BDF8"), Color.parseColor("#140F172A")}
        );
        bg.setCornerRadius(22 * dp);
        bg.setStroke(dp, Color.parseColor("#38FFFFFF"));
        card.setBackground(bg);
        return card;
    }

    private void addCardTitle(LinearLayout parent, String title) {
        TextView tv = new TextView(this);
        tv.setText(title);
        tv.setTextColor(Color.WHITE);
        tv.setTextSize(15f);
        tv.setPadding(0, 0, 0, 10 * dp);
        parent.addView(tv);
    }

    private EditText makeInput(String hint, String value) {
        EditText et = new EditText(this);
        et.setHint(hint);
        et.setText(value);
        et.setTextColor(Color.WHITE);
        et.setHintTextColor(Color.parseColor("#64748B"));
        et.setTextSize(14f);
        et.setPadding(12 * dp, 10 * dp, 12 * dp, 10 * dp);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#33000000"));
        bg.setCornerRadius(14 * dp);
        bg.setStroke(dp, Color.parseColor("#28FFFFFF"));
        et.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.bottomMargin = 8 * dp;
        et.setLayoutParams(lp);
        return et;
    }

    private Button makeButton(String text, String c1, String c2) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setAllCaps(false);
        b.setTextSize(13.5f);
        b.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor(c1), Color.parseColor(c2)}
        );
        g.setCornerRadius(15 * dp);
        b.setBackground(g);
        return b;
    }

    private Button makeSmallBtn(String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setAllCaps(false);
        b.setTextSize(11.5f);
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.parseColor("#26FFFFFF"));
        g.setCornerRadius(12 * dp);
        b.setBackground(g);
        return b;
    }

    @Override
    protected void onDestroy() {
        stopPcScreenLoop();
        super.onDestroy();
    }
}
