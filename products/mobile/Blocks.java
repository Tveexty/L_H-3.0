package os.luma.editors;

import java.util.Base64;

final class Blocks {
  static byte[] decode(String msg) {
    // One 48 KiB chunk at a time. Editor.append() verifies remaining length and active job.
    if (msg == null
        || !msg.startsWith("lab64:")
        || msg.length() <= 6
        || msg.length() > 65542
        || (msg.length() - 6) % 4 != 0) {
      throw new IllegalArgumentException("Bad transfer block");
    }
    return Base64.getDecoder().decode(msg.substring(6));
  }
}
