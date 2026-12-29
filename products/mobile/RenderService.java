package os.luma.editors;

import android.app.*;
import android.content.*;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import java.io.*;
import java.lang.ref.WeakReference;
import java.util.*;
import org.json.*;

// A render owns a private staging directory. Only the finished, probed MP4
// is copied to the SAF destination. The WebView need not remain visible.
public final class RenderService extends Service {
  static volatile WeakReference<Editor> editor = new WeakReference<>(null);
  static volatile RenderService active;
  static volatile String latest;
  private volatile Process process;
  private volatile boolean cancelled, finishing;
  private static final int ID = 370;
  private static final String CHANNEL = "cut-export";
  private NotificationManager manager;
  private Notification.Builder builder;
  private long started, updated;
  private File folder;
  private final ArrayDeque<String> logRing = new ArrayDeque<>(16);

  static File directory(Context context, String run) throws IOException {
    if (!run.matches("[a-f0-9-]{36}")) throw new IOException();
    File dir = new File(context.getCacheDir(), "cut-" + run);
    if (!dir.isDirectory() && !dir.mkdir()) throw new IOException();
    return dir;
  }

  static void clean(File dir) {
    File[] files = dir.listFiles();
    if (files != null) for (File file : files) file.delete();
    dir.delete();
  }

  static synchronized void launch(Editor editor, String run, String key) throws IOException {
    if (latest != null) throw new IOException();
    latest = "render:Подготовка видео";
    try {
      editor.startForegroundService(
          new Intent(editor, RenderService.class).putExtra("run", run).putExtra("key", key));
    } catch (RuntimeException e) {
      latest = null;
      throw e;
    }
  }

  @Override
  public IBinder onBind(Intent i) {
    return null;
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int id) {
    if (intent == null) {
      if (active == null) stopSelf();
      return START_NOT_STICKY;
    }
    if ("stop".equals(intent.getAction())) {
      cancel();
      if (active == null) stopSelf();
      return START_NOT_STICKY;
    }
    if (active != null) return START_NOT_STICKY;
    active = this;
    manager = getSystemService(NotificationManager.class);
    manager.createNotificationChannel(
        new NotificationChannel(CHANNEL, "Экспорт видео", NotificationManager.IMPORTANCE_LOW));
    PendingIntent cancel =
        PendingIntent.getService(
            this,
            0,
            new Intent(this, RenderService.class).setAction("stop"),
            PendingIntent.FLAG_IMMUTABLE);
    builder =
        new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("Luma Cut Studio")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(
                PendingIntent.getActivity(
                    this,
                    0,
                    new Intent(this, Editor.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                    PendingIntent.FLAG_IMMUTABLE))
            .addAction(new Notification.Action.Builder(null, "Отмена", cancel).build());
    startForeground(
        ID, builder.setContentText("Подготовка видео").setProgress(100, 0, true).build());
    new Thread(() -> runJob(intent), "cut-render").start();
    return START_NOT_STICKY;
  }

  void cancel() {
    if (finishing) return;
    cancelled = true;
    Process p = process;
    if (p != null) p.destroyForcibly();
  }

  @Override
  public void onDestroy() {
    cancel();
    if (active == this) {
      active = null;
      if (!finishing) latest = null;
    }
    super.onDestroy();
  }

  private void publish(String msg, boolean done) {
    String s = "render:" + (done ? "done:" : "") + msg;
    latest = done ? null : s;
    Editor e = editor.get();
    if (e != null) e.reply(s);
  }

  private void progress(double ratio) {
    long now = SystemClock.elapsedRealtime();
    if (now - updated < 500) return;
    updated = now;
    int percent = (int) Math.min(99, ratio * 100);
    long eta = (long) ((now - started) * (1 - ratio) / 1000 / Math.max(.001, ratio));
    String text =
        percent + " %" + (percent > 0 && eta > 0 ? " · осталось около " + eta + " с" : "");
    manager.notify(ID, builder.setProgress(100, percent, false).setContentText(text).build());
    publish(text, false);
  }

  private void recordLog(String line) {
    if (line == null || line.isEmpty()) return;
    if (line.startsWith("frame=")
        || line.startsWith("fps=")
        || line.startsWith("stream_")
        || line.startsWith("bitrate=")
        || line.startsWith("total_size=")
        || line.startsWith("out_time")
        || line.startsWith("dup_frames=")
        || line.startsWith("drop_frames=")
        || line.startsWith("speed=")
        || line.startsWith("progress=")) return;
    synchronized (logRing) {
      if (logRing.size() >= 15) logRing.removeFirst();
      logRing.addLast(line.length() > 220 ? line.substring(0, 220) : line);
    }
  }

  private String lastErrorDetail() {
    synchronized (logRing) {
      if (logRing.isEmpty()) return "";
      StringBuilder sb = new StringBuilder();
      for (String l : logRing) {
        if (sb.length() > 0) sb.append(" | ");
        sb.append(l);
      }
      return sb.length() > 280 ? sb.substring(sb.length() - 280) : sb.toString();
    }
  }

  private boolean execute(String tool, List<String> args, double seconds) throws Exception {
    if (cancelled) throw new InterruptedException();
    String path = getApplicationInfo().nativeLibraryDir;
    List<String> cmd = new ArrayList<>();
    cmd.add(path + "/lib" + tool + ".so");
    cmd.addAll(args);
    ProcessBuilder pb = new ProcessBuilder(cmd).directory(folder).redirectErrorStream(true);
    pb.environment().put("LD_LIBRARY_PATH", path);
    Process p = pb.start();
    process = p;
    boolean match = false;
    try (BufferedReader reader = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
      if (cancelled) throw new InterruptedException();
      for (String line; (line = reader.readLine()) != null; ) {
        if (line.matches("[0-9]+")) match = true;
        if (seconds > 0 && line.startsWith("out_time_us=") && line.substring(12).matches("[0-9]+"))
          progress(Double.parseDouble(line.substring(12)) / 1000000 / seconds);
        else recordLog(line);
        if (cancelled) throw new InterruptedException();
      }
      if (p.waitFor() != 0) throw new IOException("Encoder or input error");
      return match;
    } finally {
      p.destroy();
      try {
        p.waitFor();
      } catch (InterruptedException ignored) {
        Thread.currentThread().interrupt();
      }
      process = null;
    }
  }

  private boolean probe(String path, String stream) throws Exception {
    return execute(
        "ffprobe",
        Arrays.asList(
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-select_streams",
            stream,
            "-show_entries",
            "stream=index",
            "-of",
            "csv=p=0",
            path),
        0);
  }

  private void deleteEmptyDestination(String key) {
    if (key == null || !key.matches("[a-f0-9-]{36}")) return;
    try {
      SharedPreferences prefs = getSharedPreferences("documents", 0);
      String raw = prefs.getString("file_" + key, null);
      if (raw == null) return;
      android.net.Uri uri = android.net.Uri.parse(raw);
      androidx.documentfile.provider.DocumentFile doc =
          androidx.documentfile.provider.DocumentFile.fromSingleUri(this, uri);
      if (doc != null && doc.length() == 0) {
        DocumentsContract.deleteDocument(getContentResolver(), uri);
      }
    } catch (Exception ignored) {
    }
  }

  private List<String> buildArgs(
      JSONObject plan, JSONArray inputs, String codec, String pixFmt, double seconds)
      throws Exception {
    List<String> args =
        new ArrayList<>(
            Arrays.asList(
                "-y",
                "-nostdin",
                "-hide_banner",
                "-loglevel",
                "error",
                "-nostats",
                "-progress",
                "pipe:1",
                "-filter_complex_threads",
                "2"));
    for (int n = 0; n < inputs.length(); n++) {
      String type = inputs.getString(n);
      String file = n + ("png".equals(type) ? ".png" : ".bin");
      Collections.addAll(args, "-protocol_whitelist", "file,pipe", "-threads", "2");
      if ("frames".equals(type)) {
        int fps = plan.getInt("fps");
        if (!Arrays.asList(24, 25, 30, 50, 60).contains(fps)) throw new IOException("Invalid FPS");
        Collections.addAll(
            args,
            "-f",
            "image2",
            "-framerate",
            Integer.toString(fps),
            "-start_number",
            "0",
            "-pattern_type",
            "sequence");
        file = n + "_%06d.png";
      }
      if ("png".equals(type)) Collections.addAll(args, "-f", "image2", "-pattern_type", "none");
      Collections.addAll(args, "-i", file);
    }
    Collections.addAll(
        args,
        "-/filter_complex",
        "graph.txt",
        "-map",
        "[video]",
        "-map",
        "[sound]",
        "-c:v",
        codec);
    if (!"mpeg4".equals(codec)) Collections.addAll(args, "-ndk_codec", "1");
    Collections.addAll(
        args,
        "-pix_fmt",
        pixFmt,
        "-b:v",
        plan.getInt("bitrate") + "k",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-t",
        Double.toString(seconds),
        "movie.mp4");
    return args;
  }

  private void runJob(Intent i) {
    String key = i.getStringExtra("key");
    String result =
        "Ошибка экспорта. Проверьте кодек, размер кадра, исходные файлы и свободное место.";
    boolean committed = false;
    try {
      folder = directory(this, i.getStringExtra("run"));
      File planFile = new File(folder, "plan.json");
      if (planFile.length() > 4194304) throw new IOException();
      JSONObject plan =
          new JSONObject(new String(java.nio.file.Files.readAllBytes(planFile.toPath()), "UTF-8"));
      JSONArray inputs = plan.getJSONArray("inputs");
      String graph = plan.getString("graph");
      double seconds = plan.getDouble("duration");
      for (int n = 0; n < inputs.length(); n++) {
        String type = inputs.getString(n);
        String file = n + ("png".equals(type) ? ".png" : ".bin");
        if ("clip".equals(type) && graph.contains("[" + n + ":a]") && !probe(file, "a")) {
          graph = graph.replace("[" + n + ":a]", "anullsrc=r=48000:cl=stereo:d=" + seconds + ",");
        }
      }
      // Use a file for the generated graph to avoid ARG_MAX on long projects.
      java.nio.file.Files.write(new File(folder, "graph.txt").toPath(), graph.getBytes("UTF-8"));
      String codec = plan.getString("codec");
      if (!Arrays.asList("h264_mediacodec", "hevc_mediacodec", "mpeg4").contains(codec))
        throw new IOException();
      started = SystemClock.elapsedRealtime();
      synchronized (logRing) {
        logRing.clear();
      }
      try {
        execute("ffmpeg", buildArgs(plan, inputs, codec, "yuv420p", seconds), seconds);
      } catch (Exception firstErr) {
        if (!cancelled && !"mpeg4".equals(codec)) {
          synchronized (logRing) {
            logRing.clear();
          }
          publish("Повтор экспорта (NV12)…", false);
          execute("ffmpeg", buildArgs(plan, inputs, codec, "nv12", seconds), seconds);
        } else {
          throw firstErr;
        }
      }
      if (!probe("movie.mp4", "v") || !probe("movie.mp4", "a") || cancelled)
        throw new IOException();
      finishing = true;
      publish("Запись MP4…", false);
      new Documents(this).commit(key, new File(folder, "movie.mp4"), true);
      committed = true;
      result = "MP4 сохранён";
    } catch (Exception ex) {
      if (cancelled) {
        result = "Экспорт отменён";
      } else {
        String detail = lastErrorDetail();
        if (!detail.isEmpty()) result = "Ошибка экспорта: " + detail;
      }
    } finally {
      if (!committed) deleteEmptyDestination(key);
      if (folder != null) clean(folder);
      final String message = result;
      new Handler(Looper.getMainLooper())
          .post(
              () -> {
                stopForeground(STOP_FOREGROUND_REMOVE);
                manager.notify(
                    ID,
                    new Notification.Builder(this, CHANNEL)
                        .setContentTitle("Luma Cut Studio")
                        .setContentText(message)
                        .setAutoCancel(true)
                        .setSmallIcon(android.R.drawable.stat_sys_upload_done)
                        .build());
                active = null;
                publish(message, true);
                stopSelf();
              });
    }
  }
}
