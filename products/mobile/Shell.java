package os.luma.editors;

import android.os.ParcelFileDescriptor;
import java.io.*;
import java.util.zip.*;
import org.json.*;

final class Shell {
  static native long start(String path, int cols, int rows);

  static native void finish(int pid);

  private final Editor host;
  private final int id;
  private final int pid;
  private final File dir;
  private final OutputStream writer;

  Shell(Editor host, File archive, int id, int cols, int rows) throws Exception {
    this.host = host;
    this.id = id;
    System.loadLibrary("terminal");
    dir = new File(host.getCacheDir(), "shell-" + java.util.UUID.randomUUID());
    if (!dir.mkdir()) throw new IOException();
    try (ZipInputStream zip =
        new ZipInputStream(new BufferedInputStream(new FileInputStream(archive)))) {
      ZipEntry item;
      while ((item = zip.getNextEntry()) != null) {
        if (item.isDirectory()) continue;
        File f = new File(dir, item.getName());
        if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath() + "/")) throw new IOException();
        File parent = f.getParentFile();
        if (!parent.isDirectory() && !parent.mkdirs()) throw new IOException();
        try (OutputStream out = new FileOutputStream(f)) {
          Documents.copy(zip, out);
        }
      }
    }
    long data = start(dir.getAbsolutePath(), cols, rows);
    if (data < 0) throw new IOException();
    pid = (int) (data >> 32);
    ParcelFileDescriptor master = ParcelFileDescriptor.adoptFd((int) data);
    writer = new ParcelFileDescriptor.AutoCloseOutputStream(master.dup());
    new Thread(
            () -> {
              try (Reader reader =
                  new InputStreamReader(
                      new ParcelFileDescriptor.AutoCloseInputStream(master), "UTF-8")) {
                char[] buf = new char[4096];
                for (int n; (n = reader.read(buf)) != -1; )
                  host.reply("pty:" + id + ":" + new String(buf, 0, n));
              } catch (IOException ignored) {
              } finally {
                host.reply("pty:" + id + ":\r\n[Сеанс завершён]\r\n");
                close();
              }
            },
            "terminal-" + id)
        .start();
  }

  void write(String s) throws IOException {
    writer.write(s.getBytes("UTF-8"));
    writer.flush();
  }

  private boolean closed;

  synchronized void close() {
    if (closed) return;
    closed = true;
    try {
      writer.close();
    } catch (IOException ignored) {
    }
    new Thread(
            () -> {
              finish(pid);
              try (java.util.stream.Stream<java.nio.file.Path> paths =
                  java.nio.file.Files.walk(dir.toPath())) {
                paths
                    .sorted(java.util.Comparator.reverseOrder())
                    .forEach(path -> path.toFile().delete());
              } catch (IOException ignored) {
              }
            })
        .start();
  }
}
