package com.lumaos.connect;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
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
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/**
 * Luma Connect β — Native Android Ecosystem Application for Luma OS H26.12.11 (Horizon). Features:
 * 1. Live PC Screen Viewer + Touch/Click/Keyboard/Volume/Media Control 2. Real Phone -> PC Screen
 * Mirroring via Android MediaProjection (ScreenMirrorService) 3. Background Phone Unlock Guard
 * ("Это вы? Да / Нет") via UnlockGuardService
 */
public class MainActivity extends Activity {
  private static final int REQ_MEDIA_PROJECTION = 3001;
  private static final int REQ_PICK_FILE = 3002;
  private static final int REQ_NOTIF_PERM = 3003;

  private EditText ipEdit;
  private EditText pinEdit;
  private Button btnStartPcView;
  private JSONObject saving;
  private Switch callSwitch;
  private Button sourcesButton;
  private final Runnable refresh =
      new Runnable() {
        public void run() {
          MobileLink link = MobileLink.current;
          if (link != null)
            statusTxt.setText((link.online() ? "Подключено · " : "Ожидание ПК · ") + link.base);
          else if (statusTxt.getText().toString().contains("https://")) {
            statusTxt.setText("Сеанс завершён");

            callSwitch.setChecked(false);
            stopPcScreenLoop();
            pcScreenView.setImageDrawable(null);
            btnStartPcView.setText("Смотреть экран ПК");
          }
          int selected = link == null ? 0 : Integer.bitCount(link.sources);
          sourcesButton.setText(
              selected == 0
                  ? "Уведомления на ПК · Выбрать приложения"
                  : "Уведомления на ПК · "
                      + selected
                      + (link.allowReply ? " · С ответами" : " · Только чтение"));
          boolean active = ScreenMirrorService.isRunning;
          mirrorStatusTxt.setText(active ? "Захват экрана активен" : "Захват экрана выключен");
          mirrorToggleBtn.setText(active ? "Остановить трансляцию" : "Транслировать экран на ПК");
          mainHandler.postDelayed(this, 1000);
        }
      };
  private TextView statusTxt;
  private ImageView pcScreenView;
  private TextView mirrorStatusTxt;
  private Button mirrorToggleBtn;
  private Switch guardSwitch;

  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private final AtomicBoolean livePcScreenOn = new AtomicBoolean(false);
  private PcScreenLoopTask pcScreenLoopTask;
  private Thread pcScreenLoopThread;
  private volatile int currentVolume = 50;
  private int dp;

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    dp = Math.max(1, (int) getResources().getDisplayMetrics().density);

    if (Build.VERSION.SDK_INT >= 33) {
      if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
          != PackageManager.PERMISSION_GRANTED) {
        requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERM);
      }
    }

    ScrollView scroll = new ScrollView(this);
    GradientDrawable rootBg =
        new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] {
              Color.parseColor("#040915"), Color.parseColor("#0B162C"), Color.parseColor("#050B18")
            });
    scroll.setBackground(rootBg);

    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setPadding(16 * dp, 28 * dp, 16 * dp, 36 * dp);
    scroll.addView(root);

    // Header
    TextView hdr = new TextView(this);
    hdr.setText("Luma Connect β");
    hdr.setTextColor(Color.WHITE);
    hdr.setTextSize(24f);
    root.addView(hdr);

    TextView sub = new TextView(this);
    sub.setText("Экосистема Luma OS H26.12.11 · Экран ПК · Трансляция · Защита входа");
    sub.setTextColor(Color.parseColor("#7DD3FC"));
    sub.setTextSize(12f);
    sub.setPadding(0, 2 * dp, 0, 14 * dp);
    root.addView(sub);

    SharedPreferences prefs = getSharedPreferences("luma_connect_20", MODE_PRIVATE);
    currentVolume = Math.max(0, Math.min(100, prefs.getInt("pc_volume", 50)));

    // CARD 1: PC Pairing & Connection
    LinearLayout connCard = makeGlassCard();
    addCardTitle(connCard, "Подключение к ПК · Wi-Fi");

    ipEdit =
        makeInput("IP компьютера (напр. 192.168.1.42)", prefs.getString("pc_ip", "192.168.1."));
    pinEdit = makeInput("Одноразовый код с экрана Luma OS", "");
    ipEdit.setSingleLine(true);
    pinEdit.setSingleLine(true);
    pinEdit.setInputType(
        android.text.InputType.TYPE_CLASS_NUMBER
            | android.text.InputType.TYPE_NUMBER_VARIATION_PASSWORD);
    connCard.addView(ipEdit);
    connCard.addView(pinEdit);

    statusTxt = new TextView(this);
    statusTxt.setText("Введите IP и одноразовый код из Luma Connect на ПК");
    statusTxt.setTextColor(Color.parseColor("#94A3B8"));
    statusTxt.setTextSize(12f);
    statusTxt.setPadding(0, 4 * dp, 0, 10 * dp);
    connCard.addView(statusTxt);

    Button connectBtn = makeButton("Проверить ПК и подключиться", "#0284C7", "#2563EB");
    connectBtn.setOnClickListener(v -> saveAndConnect());
    connCard.addView(connectBtn);
    Button stop = makeSmallBtn("Разорвать соединение");
    stop.setOnClickListener(
        v -> {
          stopPcScreenLoop();
          stopService(new Intent(this, ScreenMirrorService.class));
          stopService(new Intent(this, UnlockGuardService.class));
          if (MobileLink.current != null) MobileLink.current.disconnect();

          callSwitch.setChecked(false);
          statusTxt.setText("Отключено");
        });
    connCard.addView(stop);
    callSwitch = new Switch(this);
    callSwitch.setText("Управление звонками с ПК");
    callSwitch.setTextColor(Color.WHITE);
    callSwitch.setChecked(MobileLink.calls);
    callSwitch.setOnCheckedChangeListener(
        (v, on) -> {
          MobileLink.calls = false;
          if (!on) return;
          if (Build.VERSION.SDK_INT < 26) {
            v.setChecked(false);
            notice("Нужен Android 8 или новее");
            return;
          }
          requestPermissions(
              new String[] {
                Manifest.permission.READ_PHONE_STATE, Manifest.permission.ANSWER_PHONE_CALLS
              },
              3010);
        });
    connCard.addView(callSwitch);
    sourcesButton = makeSmallBtn("Уведомления на ПК · Выбрать приложения");
    sourcesButton.setOnClickListener(v -> configureNotifications());
    connCard.addView(sourcesButton);
    TextView privacy = new TextView(this);
    privacy.setText(
        "Только для текущего подключения. При блокировке телефона передача сообщений"
            + " приостанавливается.");
    privacy.setTextColor(Color.parseColor("#94A3B8"));
    privacy.setTextSize(12f);
    connCard.addView(privacy);
    root.addView(connCard);

    // CARD 2: Live PC Screen Viewer & Remote Control
    LinearLayout pcCard = makeGlassCard();
    addCardTitle(pcCard, "Живой экран ПК (просмотр и управление)");

    pcScreenView = new ImageView(this);
    pcScreenView.setScaleType(ImageView.ScaleType.FIT_CENTER);
    pcScreenView.setBackgroundColor(Color.parseColor("#020617"));
    LinearLayout.LayoutParams imgLp =
        new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 210 * dp);
    imgLp.bottomMargin = 10 * dp;
    pcScreenView.setLayoutParams(imgLp);
    pcScreenView.setOnTouchListener(
        (v, ev) -> {
          if (ev.getAction() == MotionEvent.ACTION_UP
              && livePcScreenOn.get()
              && pcScreenView.getDrawable() != null) {
            android.graphics.Matrix inverse = new android.graphics.Matrix();
            if (!pcScreenView.getImageMatrix().invert(inverse)) return true;
            float[] point = {ev.getX(), ev.getY()};
            inverse.mapPoints(point);
            float x = point[0] / pcScreenView.getDrawable().getIntrinsicWidth(),
                y = point[1] / pcScreenView.getDrawable().getIntrinsicHeight();
            if (x >= 0 && x <= 1 && y >= 0 && y <= 1)
              sendPcControl("tap", Math.round(10000 * x), Math.round(10000 * y), "");
          }
          return true;
        });
    pcCard.addView(pcScreenView);

    LinearLayout pcBtns = new LinearLayout(this);
    pcBtns.setOrientation(LinearLayout.HORIZONTAL);
    btnStartPcView = makeButton("Смотреть экран ПК", "#0EA5E9", "#0284C7");
    btnStartPcView.setOnClickListener(
        v -> {
          if (livePcScreenOn.get()) {
            stopPcScreenLoop();
          } else {
            startPcScreenLoop();
          }
          btnStartPcView.setText(
              livePcScreenOn.get() ? "Остановить экран ПК" : "Смотреть экран ПК");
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
    EditText keyboard = makeInput("Ввести текст в активное окно ПК", "");
    Button type = makeSmallBtn("Вставить на ПК через буфер");
    type.setOnClickListener(
        v -> {
          if (MobileLink.current == null) {
            notice("Сначала подключитесь к ПК");
            return;
          }
          String text = keyboard.getText().toString();
          if (text.length() > 0 && text.length() <= 1000) sendPcControl("type", 0, 0, text);
          else notice("Введите от 1 до 1000 символов");
        });
    pcCard.addView(keyboard);
    pcCard.addView(type);

    LinearLayout mediaRow = new LinearLayout(this);
    mediaRow.setOrientation(LinearLayout.HORIZONTAL);
    LinearLayout.LayoutParams mrLp =
        new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    mrLp.topMargin = 8 * dp;
    mediaRow.setLayoutParams(mrLp);
    String[][] ctrls = {
      {"Громк -", "volume_down"},
      {"Пауза", "media_play"},
      {"Громк +", "volume_up"},
      {"Заблок. ПК", "lock"}
    };
    for (String[] c : ctrls) {
      Button cb = makeSmallBtn(c[0]);
      final String act = c[1];
      cb.setOnClickListener(
          v -> {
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
    mirrorStatusTxt.setText(
        ScreenMirrorService.isRunning
            ? "Трансляция на ПК активна"
            : "Нажмите, чтобы вывести экран телефона в окно Суперустройства на ПК");
    mirrorStatusTxt.setTextColor(Color.parseColor("#CBD5E1"));
    mirrorStatusTxt.setTextSize(12f);
    mirrorStatusTxt.setPadding(0, 0, 0, 10 * dp);
    mirrorCard.addView(mirrorStatusTxt);

    mirrorToggleBtn =
        makeButton(
            ScreenMirrorService.isRunning
                ? "Остановить трансляцию экрана"
                : "Транслировать экран на ПК",
            "#10B981",
            "#059669");
    mirrorToggleBtn.setOnClickListener(v -> togglePhoneMirror());
    mirrorCard.addView(mirrorToggleBtn);
    root.addView(mirrorCard);

    // CARD 4: Phone Unlock Guard ("Это вы? Да / Нет")
    LinearLayout guardCard = makeGlassCard();
    addCardTitle(guardCard, "Защита разблокировки ПК («Это вы? Да / Нет»)");
    TextView gDesc = new TextView(this);
    gDesc.setText(
        "Пока защита включена, при попытке разблокировать ПК на телефоне мгновенно всплывёт окно"
            + " подтверждения. «Нет» — полностью блокирует доступ к компьютеру.");
    gDesc.setTextColor(Color.parseColor("#CBD5E1"));
    gDesc.setTextSize(12f);
    gDesc.setPadding(0, 0, 0, 10 * dp);
    guardCard.addView(gDesc);

    guardSwitch = new Switch(this);
    guardSwitch.setText("Фоновая защита разблокировки ПК");
    guardSwitch.setTextColor(Color.WHITE);
    guardSwitch.setChecked(prefs.getBoolean("guard_on", false));
    guardSwitch.setOnCheckedChangeListener(
        (btn, checked) -> {
          prefs.edit().putBoolean("guard_on", checked).apply();
        });
    guardCard.addView(guardSwitch);

    Button sendFileBtn = makeButton("Отправить фото или файл на ПК", "#6366F1", "#4F46E5");
    LinearLayout.LayoutParams sfLp =
        new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 44 * dp);
    sfLp.topMargin = 10 * dp;
    sendFileBtn.setLayoutParams(sfLp);
    sendFileBtn.setOnClickListener(
        v -> {
          Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
          pick.setType("*/*");
          pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
          pick.addCategory(Intent.CATEGORY_OPENABLE);
          startActivityForResult(
              Intent.createChooser(pick, "Отправить в Luma OS H26.12.11"), REQ_PICK_FILE);
        });
    guardCard.addView(sendFileBtn);
    Button receive = makeSmallBtn("Получить файл с ПК");
    receive.setOnClickListener(
        v -> {
          org.json.JSONArray items = MobileLink.files;
          if (items.length() == 0) {
            notice("Очередь пуста");
            return;
          }
          String[] names = new String[items.length()];
          for (int i = 0; i < names.length; i++)
            names[i] = items.optJSONObject(i).optString("Name");
          new android.app.AlertDialog.Builder(this)
              .setTitle("Файлы с ПК")
              .setItems(
                  names,
                  (d, i) -> {
                    saving = items.optJSONObject(i);
                    startActivityForResult(
                        new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .setType("*/*")
                            .addCategory(Intent.CATEGORY_OPENABLE)
                            .putExtra(Intent.EXTRA_TITLE, names[i]),
                        3011);
                  })
              .show();
        });
    guardCard.addView(receive);
    root.addView(guardCard);

    setContentView(scroll);
  }

  private void notice(String text) {
    Toast.makeText(this, text, Toast.LENGTH_LONG).show();
  }

  @Override
  public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] answers) {
    super.onRequestPermissionsResult(requestCode, permissions, answers);
    if (requestCode == 3010) {
      MobileLink.calls =
          answers.length == 2
              && answers[0] == PackageManager.PERMISSION_GRANTED
              && answers[1] == PackageManager.PERMISSION_GRANTED
              && callSwitch.isChecked();
      callSwitch.setChecked(MobileLink.calls);
    }
  }

  private String getBaseUrl() {
    MobileLink link = MobileLink.current;
    return link == null ? "" : link.base;
  }

  private String getPin() {
    return MobileLink.current == null ? "" : "paired";
  }

  private void configureNotifications() {
    MobileLink link = MobileLink.current;
    if (link == null) {
      notice("Сначала подключитесь к своему ПК");
      return;
    }
    if (SmsReplies.listener == null) {
      new android.app.AlertDialog.Builder(this)
          .setTitle("Доступ к уведомлениям")
          .setMessage(
              "Android предоставляет доступ ко всем уведомлениям. После выдачи доступа вернитесь"
                  + " сюда и выберите приложения. На сопряжённый ПК будут переданы имена и тексты"
                  + " их активных уведомлений.")
          .setNegativeButton("Отмена", null)
          .setPositiveButton(
              "Настройки",
              (d, i) ->
                  startActivity(
                      new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")))
          .show();
      return;
    }
    String[] choices = java.util.Arrays.copyOf(MessagePolicy.NAMES, MessagePolicy.NAMES.length + 1);
    int last = choices.length - 1;
    choices[last] = "Разрешить быстрые ответы с ПК";
    boolean[] flags = new boolean[choices.length];
    for (int i = 0; i < last; i++) flags[i] = (link.sources & (1 << i)) != 0;
    flags[last] = link.allowReply;
    new android.app.AlertDialog.Builder(this)
        .setTitle("Показывать имя и текст на ПК")
        .setMultiChoiceItems(choices, flags, (d, i, checked) -> flags[i] = checked)
        .setNegativeButton("Отмена", null)
        .setNeutralButton("Отключить все", (d, i) -> link.selectSources(0, false))
        .setPositiveButton(
            "Применить",
            (d, which) -> {
              if (link != MobileLink.current || SmsReplies.listener == null) {
                notice("Подключитесь заново и проверьте доступ");
                return;
              }
              int mask = 0;
              for (int i = 0; i < last; i++) if (flags[i]) mask |= 1 << i;
              link.selectSources(mask, flags[last]);
            })
        .show();
  }

  private void saveAndConnect() {
    if (MobileLink.current != null) {
      notice("Сначала отключите текущий ПК");
      return;
    }
    if (Build.VERSION.SDK_INT >= 33
        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
      notice("Для видимого подключения разрешите уведомления");
      requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERM);
      return;
    }
    String ip = ipEdit.getText().toString().trim(), code = pinEdit.getText().toString().trim();
    if (!code.matches("[0-9]{8}")) {
      notice("Введите 8 цифр из Luma Connect на ПК");
      return;
    }
    statusTxt.setText("Проверка ПК…");
    new Thread(
            () -> {
              try {
                MobileLink link = new MobileLink(ip);
                mainHandler.post(
                    () -> {
                      if (isFinishing() || isDestroyed()) return;
                      new android.app.AlertDialog.Builder(this)
                          .setTitle("Сравните отпечаток с ПК")
                          .setMessage(
                              link.fingerprint
                                  + "\n"
                                  + "Подключайтесь только при полном совпадении. ПК получит доступ"
                                  + " к выбранным функциям на срок до 4 часов.")
                          .setNegativeButton("Отмена", null)
                          .setPositiveButton(
                              "Совпадает",
                              (d, i) ->
                                  new Thread(
                                          () -> {
                                            try {
                                              link.pair(code);
                                              mainHandler.post(
                                                  () -> {
                                                    getSharedPreferences(
                                                            "luma_connect_20", MODE_PRIVATE)
                                                        .edit()
                                                        .putString("pc_ip", ip)
                                                        .apply();
                                                    pinEdit.setText("");
                                                    startUnlockGuardService();
                                                  });
                                            } catch (Exception e) {
                                              mainHandler.post(
                                                  () ->
                                                      statusTxt.setText(
                                                          "Ошибка сопряжения: " + e.getMessage()));
                                            }
                                          })
                                      .start())
                          .show();
                    });
              } catch (Exception e) {
                mainHandler.post(
                    () -> statusTxt.setText("Проверьте IP и доступ к ПК: " + e.getMessage()));
              }
            })
        .start();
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
      Toast.makeText(this, "Сначала подключитесь к ПК", Toast.LENGTH_SHORT).show();
      return;
    }
    MediaProjectionManager mpm =
        (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
    startActivityForResult(mpm.createScreenCaptureIntent(), REQ_MEDIA_PROJECTION);
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode == 3011
        && resultCode == RESULT_OK
        && data != null
        && data.getData() != null
        && saving != null) {
      final JSONObject file = saving;
      saving = null;
      final MobileLink link = MobileLink.current;
      new Thread(
              () -> {
                try {
                  link.download(this, data.getData(), file);
                  mainHandler.post(() -> notice("Файл сохранён"));
                } catch (Exception e) {
                  mainHandler.post(() -> notice("Ошибка получения: " + e.getMessage()));
                }
              })
          .start();
      return;
    }
    if (requestCode == REQ_MEDIA_PROJECTION && resultCode == RESULT_OK && data != null) {
      Intent svc = new Intent(this, ScreenMirrorService.class);
      svc.setAction(ScreenMirrorService.ACTION_START);
      svc.putExtra(ScreenMirrorService.EXTRA_RESULT_CODE, resultCode);
      svc.putExtra(ScreenMirrorService.EXTRA_RESULT_DATA, data);
      svc.putExtra(ScreenMirrorService.EXTRA_BASE_URL, getBaseUrl());
      svc.putExtra(ScreenMirrorService.EXTRA_PIN, getPin());
      if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
      else startService(svc);
      mirrorStatusTxt.setText("Запуск трансляции…");
      mirrorToggleBtn.setText("Остановить трансляцию экрана");
    } else if (requestCode == REQ_PICK_FILE && resultCode == RESULT_OK && data != null) {
      ClipData list = data.getClipData();
      if (list != null) {
        if (list.getItemCount() > 12) {
          notice("Выберите до 12 файлов");
          return;
        }
        for (int i = 0; i < list.getItemCount(); i++) uploadUriToPc(list.getItemAt(i).getUri());
      } else if (data.getData() != null) uploadUriToPc(data.getData());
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
          conn = MobileLink.open(baseUrl + "/api/pc/screen.jpg?t=" + System.currentTimeMillis());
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
                  target.mainHandler.post(
                      () -> {
                        MainActivity ui = activityRef.get();
                        if (!cancelled
                            && activeFlag.get()
                            && ui != null
                            && !ui.isFinishing()
                            && !ui.isDestroyed()
                            && ui.pcScreenView != null) {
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
    getSharedPreferences("luma_connect_20", MODE_PRIVATE)
        .edit()
        .putInt("pc_volume", nextVol)
        .apply();
    final String base = getBaseUrl();
    final String pin = getPin();
    if (base.isEmpty() || pin.isEmpty()) return;
    new Thread(
            () -> {
              HttpURLConnection conn = null;
              try {
                JSONObject j = new JSONObject();
                j.put("action", "volume");
                j.put("delta", delta);
                j.put("value", nextVol);
                byte[] b = j.toString().getBytes(StandardCharsets.UTF_8);
                conn = MobileLink.open(base + "/api/control");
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
            })
        .start();
  }

  private void sendPcControl(final String action, final int dx, final int dy, final String text) {
    final String base = getBaseUrl();
    final String pin = getPin();
    if (base.isEmpty() || pin.isEmpty()) return;
    new Thread(
            () -> {
              HttpURLConnection conn = null;
              try {
                JSONObject j = new JSONObject();
                j.put("action", action);
                j.put("dx", dx);
                j.put("dy", dy);
                if ("volume".equals(action)) j.put("value", Integer.parseInt(text));
                else j.put("text", text);
                byte[] b = j.toString().getBytes(StandardCharsets.UTF_8);
                conn = MobileLink.open(base + "/api/control");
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
            })
        .start();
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
    new Thread(
            () -> {
              HttpURLConnection conn = null;
              try {
                JSONObject j = new JSONObject();
                j.put("text", txt);
                byte[] b = j.toString().getBytes(StandardCharsets.UTF_8);
                conn = MobileLink.open(base + "/api/clipboard");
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
                int result = conn.getResponseCode();
                mainHandler.post(
                    () -> {
                      MainActivity act = selfRef.get();
                      if (act != null && !act.isFinishing()) {
                        Toast.makeText(
                                act,
                                result == 200 ? "Буфер отправлен на ПК" : "Ошибка копирования",
                                Toast.LENGTH_SHORT)
                            .show();
                      }
                    });
              } catch (Throwable ignored) {
              } finally {
                if (conn != null) conn.disconnect();
              }
            })
        .start();
  }

  private final java.util.concurrent.ExecutorService uploads =
      java.util.concurrent.Executors.newSingleThreadExecutor();

  private void uploadUriToPc(final Uri uri) {
    final String base = getBaseUrl();
    final String pin = getPin();
    if (base.isEmpty() || pin.isEmpty()) return;
    final ContentResolver resolver = getApplicationContext().getContentResolver();
    final WeakReference<MainActivity> selfRef = new WeakReference<>(this);
    uploads.execute(
        () -> {
          HttpURLConnection conn = null;
          try {
            String name = "photo_" + System.currentTimeMillis() + ".bin";
            try (android.database.Cursor rows =
                resolver.query(
                    uri,
                    new String[] {android.provider.OpenableColumns.DISPLAY_NAME},
                    null,
                    null,
                    null)) {
              if (rows != null && rows.moveToFirst() && !rows.isNull(0))
                name =
                    rows.getString(0)
                        .replace('"', '_')
                        .replace('/', '_')
                        .replace((char) 92, '_')
                        .replace((char) 10, '_')
                        .replace((char) 13, '_');
            }
            String boundary = "----LumaConnectBoundary" + System.currentTimeMillis();
            byte[] headerBytes =
                ("--"
                        + boundary
                        + "\r\n"
                        + "Content-Disposition: form-data; name=\"file\"; filename=\""
                        + name
                        + "\"\r\n"
                        + "Content-Type: application/octet-stream\r\n\r\n")
                    .getBytes(StandardCharsets.UTF_8);
            byte[] footerBytes = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);

            try (InputStream is = resolver.openInputStream(uri)) {
              if (is == null) return;
              conn = MobileLink.open(base + "/api/upload");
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
              mainHandler.post(
                  () -> {
                    MainActivity act = selfRef.get();
                    if (act != null && !act.isFinishing()) {
                      Toast.makeText(
                              act,
                              code == 200 ? "Файл отправлен на ПК!" : "Ошибка отправки: " + code,
                              Toast.LENGTH_SHORT)
                          .show();
                    }
                  });
            }
          } catch (Throwable e) {
            final String msg = e.getMessage();
            mainHandler.post(
                () -> {
                  MainActivity act = selfRef.get();
                  if (act != null && !act.isFinishing()) {
                    Toast.makeText(act, "Ошибка: " + msg, Toast.LENGTH_SHORT).show();
                  }
                });
          } finally {
            if (conn != null) conn.disconnect();
          }
        });
  }

  @Override
  protected void onStart() {
    super.onStart();
    mainHandler.post(refresh);
  }

  @Override
  protected void onStop() {
    mainHandler.removeCallbacks(refresh);
    stopPcScreenLoop();
    pcScreenView.setImageDrawable(null);
    btnStartPcView.setText("Смотреть экран ПК");
    super.onStop();
  }

  private LinearLayout makeGlassCard() {
    LinearLayout card = new LinearLayout(this);
    card.setOrientation(LinearLayout.VERTICAL);
    card.setPadding(16 * dp, 16 * dp, 16 * dp, 16 * dp);
    LinearLayout.LayoutParams lp =
        new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    lp.bottomMargin = 14 * dp;
    card.setLayoutParams(lp);
    GradientDrawable bg =
        new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[] {Color.parseColor("#2438BDF8"), Color.parseColor("#140F172A")});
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
    LinearLayout.LayoutParams lp =
        new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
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
    GradientDrawable g =
        new GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            new int[] {Color.parseColor(c1), Color.parseColor(c2)});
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
    uploads.shutdown();
    super.onDestroy();
  }
}
