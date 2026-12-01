package com.lumaos.connect;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Real Android MediaProjection ForegroundService that streams the live smartphone screen
 * over Wi-Fi LAN straight into Luma OS 2.0 on PC!
 */
public class ScreenMirrorService extends Service {
    public static final String ACTION_START = "com.lumaos.connect.START_MIRROR";
    public static final String ACTION_STOP = "com.lumaos.connect.STOP_MIRROR";
    public static final String EXTRA_RESULT_CODE = "result_code";
    public static final String EXTRA_RESULT_DATA = "result_data";
    public static final String EXTRA_BASE_URL = "base_url";
    public static final String EXTRA_PIN = "pin";

    private static final String CHANNEL_ID = "luma_screen_mirror";
    private static final int NOTIF_ID = 2001;

    public static volatile boolean isRunning = false;

    private MediaProjection projection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private final AtomicBoolean sending = new AtomicBoolean(false);
    private volatile long lastSentMs = 0L;
    private String baseUrl = "";
    private String pin = "";

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0);
        Intent resultData = intent.getParcelableExtra(EXTRA_RESULT_DATA);
        baseUrl = intent.getStringExtra(EXTRA_BASE_URL);
        pin = intent.getStringExtra(EXTRA_PIN);
        if (resultData == null || baseUrl == null || baseUrl.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        startMirrorForeground();
        startProjection(resultCode, resultData);
        return START_STICKY;
    }

    private void startMirrorForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Трансляция экрана на ПК", NotificationManager.IMPORTANCE_LOW);
            nm.createNotificationChannel(ch);
        }
        Notification.Builder nb = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        Notification n = nb
                .setSmallIcon(android.R.drawable.ic_menu_camera)
                .setContentTitle("Luma Connect 2.0 · Трансляция экрана")
                .setContentText("Экран смартфона передаётся в Luma OS 2.0 на ПК")
                .setOngoing(true)
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void startProjection(int resultCode, Intent resultData) {
        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            projection = mpm.getMediaProjection(resultCode, resultData);
            if (projection == null) {
                stopSelf();
                return;
            }
            DisplayMetrics dm = new DisplayMetrics();
            WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            wm.getDefaultDisplay().getRealMetrics(dm);

            int targetW = Math.min(720, Math.max(360, dm.widthPixels / 2));
            int targetH = (int) ((long) targetW * dm.heightPixels / Math.max(1, dm.widthPixels));
            if ((targetW & 1) == 1) targetW--;
            if ((targetH & 1) == 1) targetH--;

            captureThread = new HandlerThread("LumaMirrorCapture");
            captureThread.start();
            captureHandler = new Handler(captureThread.getLooper());

            imageReader = ImageReader.newInstance(targetW, targetH, PixelFormat.RGBA_8888, 2);
            final int capW = targetW;
            final int capH = targetH;

            imageReader.setOnImageAvailableListener(reader -> {
                Image img = null;
                try {
                    img = reader.acquireLatestImage();
                    if (img == null) return;
                    long now = System.currentTimeMillis();
                    if (now - lastSentMs < 75 || !sending.compareAndSet(false, true)) {
                        return;
                    }
                    lastSentMs = now;

                    Image.Plane plane = img.getPlanes()[0];
                    ByteBuffer buf = plane.getBuffer();
                    int pixelStride = plane.getPixelStride();
                    int rowStride = plane.getRowStride();
                    int rowPadding = rowStride - pixelStride * capW;

                    Bitmap padded = Bitmap.createBitmap(capW + rowPadding / Math.max(1, pixelStride), capH, Bitmap.Config.ARGB_8888);
                    padded.copyPixelsFromBuffer(buf);
                    Bitmap cropped = Bitmap.createBitmap(padded, 0, 0, capW, capH);
                    if (padded != cropped) padded.recycle();

                    ByteArrayOutputStream baos = new ByteArrayOutputStream(32768);
                    cropped.compress(Bitmap.CompressFormat.JPEG, 64, baos);
                    cropped.recycle();
                    final byte[] jpg = baos.toByteArray();

                    new Thread(() -> {
                        try {
                            uploadFrame(jpg);
                        } finally {
                            sending.set(false);
                        }
                    }).start();
                } catch (Throwable ignored) {
                    sending.set(false);
                } finally {
                    if (img != null) {
                        try { img.close(); } catch (Throwable ignored) {}
                    }
                }
            }, captureHandler);

            virtualDisplay = projection.createVirtualDisplay(
                    "LumaConnectMirror",
                    targetW,
                    targetH,
                    Math.max(160, dm.densityDpi / 2),
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    imageReader.getSurface(),
                    null,
                    captureHandler
            );
            isRunning = true;
        } catch (Throwable e) {
            stopSelf();
        }
    }

    private void uploadFrame(byte[] jpg) {
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(baseUrl + "/api/connect2/phone-frame?pin=" + pin).openConnection();
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(2000);
            conn.setRequestProperty("Content-Type", "image/jpeg");
            conn.setRequestProperty("X-Oxygen-PIN", pin);
            conn.setRequestProperty("X-Luma-Device", Build.MODEL);
            conn.setFixedLengthStreamingMode(jpg.length);
            OutputStream os = conn.getOutputStream();
            os.write(jpg);
            os.flush();
            os.close();
            conn.getResponseCode();
            conn.disconnect();
        } catch (Throwable ignored) {}
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        try { if (virtualDisplay != null) virtualDisplay.release(); } catch (Throwable ignored) {}
        try { if (imageReader != null) imageReader.close(); } catch (Throwable ignored) {}
        try { if (projection != null) projection.stop(); } catch (Throwable ignored) {}
        try { if (captureThread != null) captureThread.quitSafely(); } catch (Throwable ignored) {}
        super.onDestroy();
    }
}
