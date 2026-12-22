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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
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
    private MediaProjection.Callback projectionCallback;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private ExecutorService uploadExecutor;
    private final AtomicBoolean frameBusy = new AtomicBoolean(false);
    private volatile long lastSentMs = 0L;
    private volatile String baseUrl = "";
    private volatile String pin = "";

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
        String nextBaseUrl = intent.getStringExtra(EXTRA_BASE_URL);
        String nextPin = intent.getStringExtra(EXTRA_PIN);
        if (resultData == null || nextBaseUrl == null || nextBaseUrl.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        baseUrl = nextBaseUrl;
        pin = nextPin == null ? "" : nextPin;

        startMirrorForeground();
        startProjection(resultCode, resultData);
        return START_NOT_STICKY;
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

    private synchronized ExecutorService ensureUploadExecutor() {
        if (uploadExecutor == null || uploadExecutor.isShutdown()) {
            uploadExecutor = Executors.newSingleThreadExecutor(r -> {
                Thread t = new Thread(r, "LumaMirrorFrameUpload");
                t.setDaemon(true);
                return t;
            });
        }
        return uploadExecutor;
    }

    private synchronized void releaseDisplayAndReader() {
        if (virtualDisplay != null) {
            try {
                virtualDisplay.release();
            } catch (Throwable ignored) {}
            virtualDisplay = null;
        }
        if (imageReader != null) {
            try {
                imageReader.setOnImageAvailableListener(null, null);
            } catch (Throwable ignored) {}
            try {
                imageReader.close();
            } catch (Throwable ignored) {}
            imageReader = null;
        }
    }

    private synchronized void releaseProjectionResources() {
        releaseDisplayAndReader();
        if (projection != null) {
            if (projectionCallback != null) {
                try {
                    projection.unregisterCallback(projectionCallback);
                } catch (Throwable ignored) {}
                projectionCallback = null;
            }
            try {
                projection.stop();
            } catch (Throwable ignored) {}
            projection = null;
        }
        if (captureThread != null) {
            try {
                captureThread.quitSafely();
            } catch (Throwable ignored) {}
            captureThread = null;
            captureHandler = null;
        }
        frameBusy.set(false);
    }

    private synchronized void startProjection(int resultCode, Intent resultData) {
        releaseProjectionResources();
        ensureUploadExecutor();
        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (mpm == null) {
                stopSelf();
                return;
            }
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
                boolean acquiredBusy = false;
                boolean handedOff = false;
                try {
                    img = reader.acquireLatestImage();
                    if (img == null) return;
                    long now = System.currentTimeMillis();
                    if (now - lastSentMs < 75 || !frameBusy.compareAndSet(false, true)) {
                        return;
                    }
                    acquiredBusy = true;
                    lastSentMs = now;

                    Image.Plane plane = img.getPlanes()[0];
                    ByteBuffer buf = plane.getBuffer();
                    int pixelStride = plane.getPixelStride();
                    int rowStride = plane.getRowStride();
                    int rowPadding = rowStride - pixelStride * capW;

                    Bitmap padded = Bitmap.createBitmap(capW + rowPadding / Math.max(1, pixelStride), capH, Bitmap.Config.ARGB_8888);
                    padded.copyPixelsFromBuffer(buf);
                    Bitmap cropped = (padded.getWidth() == capW)
                            ? padded
                            : Bitmap.createBitmap(padded, 0, 0, capW, capH);
                    if (padded != cropped) padded.recycle();

                    ByteArrayOutputStream baos = new ByteArrayOutputStream(32768);
                    cropped.compress(Bitmap.CompressFormat.JPEG, 64, baos);
                    cropped.recycle();
                    final byte[] jpg = baos.toByteArray();

                    ExecutorService exec = uploadExecutor;
                    if (exec != null && !exec.isShutdown()) {
                        exec.execute(() -> {
                            try {
                                uploadFrame(jpg);
                            } finally {
                                frameBusy.set(false);
                            }
                        });
                        handedOff = true;
                    }
                } catch (Throwable ignored) {
                } finally {
                    if (acquiredBusy && !handedOff) {
                        frameBusy.set(false);
                    }
                    if (img != null) {
                        try { img.close(); } catch (Throwable ignored) {}
                    }
                }
            }, captureHandler);

            // Android 14/15 requirement: register MediaProjection.Callback BEFORE createVirtualDisplay
            projectionCallback = new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    isRunning = false;
                    releaseDisplayAndReader();
                    stopSelf();
                }
            };
            projection.registerCallback(projectionCallback, captureHandler);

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
            isRunning = false;
            releaseProjectionResources();
            stopSelf();
        }
    }

    private void uploadFrame(byte[] jpg) {
        HttpURLConnection conn = null;
        try {
            if(MobileLink.current==null){stopSelf();return;}
            String currentBase = baseUrl;
            String currentPin = pin;
            conn = MobileLink.open(currentBase + "/api/connect2/phone-frame");
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(2000);
            conn.setRequestProperty("Content-Type", "image/jpeg");
            conn.setRequestProperty("X-Luma-Pin", currentPin);
            conn.setRequestProperty("X-Oxygen-PIN", currentPin);
            conn.setRequestProperty("X-Luma-Device", Build.MODEL);
            conn.setFixedLengthStreamingMode(jpg.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(jpg);
                os.flush();
            }
            if(conn.getResponseCode()==401)stopSelf();
        } catch (Throwable ignored) {
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        releaseProjectionResources();
        synchronized (this) {
            if (uploadExecutor != null) {
                try {
                    uploadExecutor.shutdownNow();
                } catch (Throwable ignored) {}
                uploadExecutor = null;
            }
        }
        super.onDestroy();
    }
}
