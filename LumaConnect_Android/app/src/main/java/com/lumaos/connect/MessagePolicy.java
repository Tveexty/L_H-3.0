package com.lumaos.connect;

import java.util.regex.Pattern;

// Selection is local to the paired session. Never forward notifications from unknown packages.
final class MessagePolicy {
  static final String[] NAMES = {"SMS", "Telegram", "WhatsApp", "Discord", "VK", "Signal"};
  private static final Pattern CODE =
      Pattern.compile("(?<![\\p{L}\\p{N}])\\p{Nd}{4,8}(?![\\p{L}\\p{N}])");

  static String source(String pkg, String sms, int mask) {
    int index;
    if (pkg == null) return null;
    if (pkg.equals(sms)) index = 0;
    else
      switch (pkg) {
        case "org.telegram.messenger":
        case "org.telegram.messenger.web":
        case "org.thunderdog.challegram":
          index = 1;
          break;
        case "com.whatsapp":
        case "com.whatsapp.w4b":
          index = 2;
          break;
        case "com.discord":
          index = 3;
          break;
        case "com.vkontakte.android":
        case "com.vk.im":
          index = 4;
          break;
        case "org.thoughtcrime.securesms":
          index = 5;
          break;
        default:
          return null;
      }
    return (mask & (1 << index)) != 0 ? NAMES[index] : null;
  }

  static boolean displayable(String title, String body) {
    return !body.trim().isEmpty() && !CODE.matcher(title).find() && !CODE.matcher(body).find();
  }

  static String clip(String value, int max) {
    if (value.length() <= max) return value;
    return value.substring(0, Character.isHighSurrogate(value.charAt(max - 1)) ? max - 1 : max);
  }
}
