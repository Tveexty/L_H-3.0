package os.luma.products;

import android.content.res.AssetManager;
import java.io.*;
import java.util.*;
import java.util.zip.GZIPInputStream;

final class Shield {
  private static volatile Set<String> domains;

  static synchronized void load(AssetManager assets) {
    if (domains != null) return;
    Set<String> rules = new HashSet<>();
    try (BufferedReader reader =
        new BufferedReader(
            new InputStreamReader(new GZIPInputStream(assets.open("domains.gz")), "US-ASCII"))) {
      for (String domain; (domain = reader.readLine()) != null; ) rules.add(domain);
    } catch (IOException e) {
      throw new IllegalStateException("Luma Shield", e);
    }
    domains = rules;
  }

  static boolean blocks(String host) {
    if (host == null) return false;
    host = host.toLowerCase(Locale.ROOT);
    while (host.contains(".")) {
      if (domains.contains(host)) return true;
      host = host.substring(host.indexOf('.') + 1);
    }
    return false;
  }
}
