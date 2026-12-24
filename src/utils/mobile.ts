export interface MobileStatus {
  ip: string;
  code: string;
  fingerprint: string;
  paired: boolean;
  online: boolean;
  phone: {
    Device: string;
    Battery: number;
    Call: string;
    CallID: string;
    Result: string;
    NotificationMode?: string;
    Messages: PhoneNotification[] | null;
  };
  receipt?: { ID: string; State: string };
  files: { ID: string; Name: string; Size: number }[] | null;
}

export async function mobile(Kind?: string, Target = '', Text = ''): Promise<MobileStatus> {
  const r = await fetch(
    '/api/kernel/mobile',
    // Use a bounded wait for a disconnected gateway.
    Kind
      ? {
          signal: AbortSignal.timeout(6500),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ Kind, Target, Text }),
        }
      : { cache: 'no-store', signal: AbortSignal.timeout(4500) },
  );
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export interface PhoneNotification {
  ID: string;
  App: string;
  Sender: string;
  Text: string;
  Time: number;
  CanReply: boolean;
}

export function messageMode(mode?: string) {
  switch (mode) {
    case 'locked':
      return 'Телефон заблокирован. Разблокируйте его, чтобы увидеть сообщения.';
    case 'permission':
      return 'Разрешите Luma Connect доступ к уведомлениям в настройках Android.';
    case 'read':
      return 'Только чтение. Для ответа включите «Разрешить быстрые ответы с ПК» на телефоне.';
    case 'reply':
      return 'Ответ доступен, если приложение добавило его в уведомление.';
    case 'off':
      return 'На телефоне нажмите «Уведомления на ПК» и выберите приложения.';
    case 'unavailable':
      return 'Android не вернул список уведомлений. Проверьте доступ на телефоне.';
    default:
      return 'Для просмотра уведомлений мессенджеров обновите Luma Connect до 2.0.6 β.';
  }
}

// A successful POST means enqueued. Never resend a text automatically after a timeout.
export async function replyToPhone(id: string, text: string) {
  return waitForPhone(await mobile('reply',id,text.trim()),false);
}
export async function waitForPhone(request:MobileStatus,call=true){
  const ticket = request.receipt?.ID;
  const deadline = Date.now() + 9200;
  while (ticket && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const status = await mobile();
    if (status.receipt?.ID !== ticket) break;
    if (status.receipt.State === 'accepted') return;
    if (status.receipt.State === 'rejected') {
      throw new Error(call?'Android отклонил запрос управления звонком.':'Android отклонил ответ. Проверьте разрешения и наличие сообщения.');
    }
    if (status.receipt.State !== 'pending') break;
    if (!status.online) break;
  }
  throw new Error(call?'Телефон не подтвердил команду. Проверьте вызов на телефоне.':'Нет подтверждения. Перед повтором проверьте чат на телефоне.');
}
