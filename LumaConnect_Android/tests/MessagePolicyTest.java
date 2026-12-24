package com.lumaos.connect;

public final class MessagePolicyTest {
  public static void main(String[] args) {
    String[] packages = {
      "sms.app", "org.telegram.messenger", "com.whatsapp", "com.discord",
      "com.vkontakte.android", "org.thoughtcrime.securesms"
    };
    for (int i=0; i<packages.length;i++) {
      for (int mask=0;mask<64;mask++) {
        String actual = MessagePolicy.source(packages[i],"sms.app",mask);
        String expected = (mask & (1<<i))==0 ? null : MessagePolicy.NAMES[i];
        if (!java.util.Objects.equals(expected,actual)) throw new AssertionError(packages[i]);
      }
    }
    if (MessagePolicy.source("com.example.other",null,63)!=null ||
        MessagePolicy.displayable("Код 4981","Новый вход") ||
        MessagePolicy.displayable("Контакт","Тест 012345") ||
        MessagePolicy.displayable("Контакт","  ") ||
        !MessagePolicy.displayable("Оля","Увидимся в 18:30?") ||
        !MessagePolicy.clip("Привет 👋",8).equals("Привет ")) throw new AssertionError();
  }
}
