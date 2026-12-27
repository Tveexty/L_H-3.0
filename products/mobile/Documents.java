package os.luma.editors;

import android.content.*;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.documentfile.provider.DocumentFile;
import java.io.*;
import java.util.*;
import org.json.*;

// Opaque handles are issued only for Android grants. The renderer never supplies a raw Uri.
final class Documents {
  private final Context context;
  private final SharedPreferences grants;
  private final ContentResolver resolver;

  Documents(Context context) {
    this.context = context;
    grants = context.getSharedPreferences("documents", 0);
    resolver = context.getContentResolver();
  }

  static String filename(String name) {
    return name.replaceAll("[/\\\\\\p{Cntrl}]", "_");
  }

  private static void require(boolean condition) throws IOException {
    if (!condition) throw new IOException("Нет доступа к файлу");
  }

  Uri uri(String key) throws IOException {
    String raw = grants.getString("file_" + key, null);
    require(raw != null && key.matches("[a-f0-9-]{36}"));
    return Uri.parse(raw);
  }

  String grant(Uri uri, boolean edit) throws IOException {
    require(
        uri != null
            && "content".equals(uri.getScheme())
            && !(context.getPackageName() + ".files").equals(uri.getAuthority()));
    String key = UUID.nameUUIDFromBytes(uri.toString().getBytes("UTF-8")).toString();
    SharedPreferences.Editor save = grants.edit().putString("file_" + key, uri.toString());
    if (edit) save.putBoolean("write_" + key, true);
    save.apply();
    return key;
  }

  void persist(Uri u, int flags) {
    try {
      resolver.takePersistableUriPermission(
          u,
          flags & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
    } catch (SecurityException ignored) {
    } // Transient ACTION_VIEW grants can still be imported as copies.
  }

  JSONObject entry(DocumentFile doc, String path, boolean edit) throws Exception {
    return new JSONObject()
        .put("name", path)
        .put("size", doc.length())
        .put("type", doc.getType())
        .put("key", grant(doc.getUri(), edit))
        .put("write", edit);
  }

  String view(Uri u) throws Exception {
    DocumentFile f = DocumentFile.fromSingleUri(context, u);
    require(f != null && f.getName() != null);
    return "open:" + entry(f, filename(f.getName()), false);
  }

  String tree(Uri u) throws Exception {
    if (u != null) grants.edit().putString("tree", u.toString()).apply();
    else u = Uri.parse(grants.getString("tree", ""));
    require("content".equals(u.getScheme()));
    DocumentFile root = DocumentFile.fromTreeUri(context, u);
    require(root != null && root.canRead());
    JSONArray entries = new JSONArray();
    walk(root, "", entries, new HashSet<Uri>());
    return "tree:" + new JSONObject().put("name", root.getName()).put("entries", entries);
  }

  private void walk(DocumentFile dir, String prefix, JSONArray out, Set<Uri> visited)
      throws Exception {
    if (!visited.add(dir.getUri())) return;
    if (prefix.length() > 1024 || out.length() > 50000) throw new IOException("Выберите подпапку");
    for (DocumentFile child : dir.listFiles()) {
      String name = child.getName();
      if (name == null
          || name.equals(".git")
          || name.equals("..")
          || name.equals(".")
          || name.contains("/")) continue;
      if (child.isDirectory()) walk(child, prefix + name + "/", out, visited);
      else if (child.isFile()) out.put(entry(child, prefix + name, child.canWrite()));
    }
  }

  InputStream open(String key) throws IOException {
    InputStream in = resolver.openInputStream(uri(key));
    require(in != null);
    return in;
  }

  private File backup(String key) throws IOException {
    uri(key);
    File dir = new File(context.getFilesDir(), "backups");
    require(dir.isDirectory() || dir.mkdirs());
    return new File(dir, key);
  }

  static void copy(InputStream in, OutputStream out) throws IOException {
    byte[] b = new byte[131072];
    for (int n; (n = in.read(b)) != -1; ) out.write(b, 0, n);
  }

  private void replace(Uri u, File src) throws IOException {
    try (InputStream in = new FileInputStream(src);
        OutputStream out = resolver.openOutputStream(u, "wt")) {
      require(out != null);
      copy(in, out);
      out.flush();
    }
  }

  // Providers are not required to support rename. Keep a complete, fsynced
  // local backup before truncating a user file, and roll back on write failure.
  synchronized void commit(String key, File stage, boolean first) throws IOException {
    Uri dest = uri(key);
    require(grants.getBoolean("write_" + key, false));
    File saved = backup(key);
    if (!first) {
      File tmp = File.createTempFile("prev", ".tmp", saved.getParentFile());
      try {
        try (InputStream in = open(key);
            FileOutputStream out = new FileOutputStream(tmp)) {
          copy(in, out);
          out.getFD().sync();
        }
        require(tmp.renameTo(saved));
      } finally {
        tmp.delete();
      }
    }
    try {
      replace(dest, stage);
    } catch (IOException | RuntimeException failure) {
      if (!first && saved.exists()) replace(dest, saved);
      throw failure;
    }
  }

  InputStream previous(String key) throws IOException {
    return new FileInputStream(backup(key));
  }

  Intent share(File file, String name, String type) throws IOException {
    File root = new File(context.getCacheDir(), "share/" + UUID.randomUUID());
    require(root.mkdirs());
    File target = new File(root, filename(name));
    require(file.renameTo(target));
    Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".files", target);
    return Intent.createChooser(
        new Intent(Intent.ACTION_SEND)
            .setType(type)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
        "Поделиться");
  }
}
