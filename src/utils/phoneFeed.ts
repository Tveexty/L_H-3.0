import type { ShadeNotificationItem } from '../components/LumaNotificationShade';
import { useRef, useState } from 'react';
import type { MobileStatus, PhoneNotification } from './mobile';

export function phoneCards(messages: PhoneNotification[], seen: Set<string>, hidden: Set<string>) {
  return messages
    .filter((item) => !hidden.has(item.ID))
    .map((msg): ShadeNotificationItem => {
      const timestamp = msg.Time || Date.now();
      const source = msg.App.toLowerCase();
      return {
        id: 'phone-' + msg.ID,
        phone: msg,
        appName: msg.App,
        source:
          source === 'telegram' || source === 'whatsapp' || source === 'discord'
            ? source
            : source === 'vk'
              ? 'browser'
              : 'system',
        sender: msg.Sender,
        title: msg.App,
        body: msg.Text,
        time: new Date(timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        timestamp,
        unread: !seen.has(msg.ID),
      };
    });
}

// Only live, in-memory cards. Hidden IDs are retained while the same pairing is active.
export function usePhoneFeed() {
  const [cards, setCards] = useState<ShadeNotificationItem[]>([]);
  const read = useRef(new Set<string>());
  const hidden = useRef(new Set<string>());
  const previous = useRef(new Set<string>());
  const snapshot = useRef('');
  const sync = (link?: MobileStatus) => {
    if (link && !link.paired) {
      read.current.clear();
      hidden.current.clear();
      previous.current.clear();
    }
    const messages = link?.online && Array.isArray(link.phone.Messages) ? link.phone.Messages : [];
    const next = JSON.stringify(messages);
    if (snapshot.current === next) return;
    snapshot.current = next;
    const items = phoneCards(messages, read.current, hidden.current);
    setCards(items);
    const fresh = items.find((item) => !previous.current.has(item.id) && Date.now() - (item.timestamp || 0) < 30000);
    if (!link || link.phone.NotificationMode === 'locked') return;
    previous.current = new Set(items.map((item) => item.id));
    return fresh;
  };
  const hide = (id?: string) => {
    for (const item of cards) if (!id || item.id === id) hidden.current.add(item.phone!.ID);
    setCards((items) => items.filter((item) => id && item.id !== id));
  };
  const mark = (id?: string) => {
    for (const item of cards) if (!id || item.id === id) read.current.add(item.phone!.ID);
    setCards((items) => items.map((item) => (!id || item.id === id ? { ...item, unread: false } : item)));
  };
  return { cards, sync, hide, mark };
}
