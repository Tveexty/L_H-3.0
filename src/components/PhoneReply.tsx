import React, { useRef, useState } from 'react';
import { Send, Check, LoaderCircle } from 'lucide-react';
import { replyToPhone, type PhoneNotification } from '../utils/mobile';

export function PhoneReply({ message }: { message: PhoneNotification }) {
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<'idle' | 'pending' | 'accepted' | 'error'>('idle');
  const [error, setError] = useState('');
  const sending = useRef(false);
  if (!message.CanReply) {
    return <p className="mt-2 text-[11px] opacity-65">Только чтение · Ответьте на телефоне</p>;
  }
  const pending = status === 'pending';
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending.current || !draft.trim()) return;
    sending.current = true;
    setStatus('pending');
    try {
      await replyToPhone(message.ID, draft);
      setStatus('accepted');
      setDraft('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Проверьте соединение с телефоном');
      setStatus('error');
    } finally {
      sending.current = false;
    }
  };
  return (
    <form onClick={(e) => e.stopPropagation()} onSubmit={submit} className="mt-2.5 space-y-1.5">
      <div className="flex gap-1.5">
        <input
          className="flex-1 min-w-0 text-xs rounded-xl px-3 py-2 bg-slate-400/15 outline-none focus:ring-2 focus:ring-sky-500/60"
          aria-label={`Ответ для ${message.Sender}`}
          autoComplete="off"
          maxLength={480}
          value={draft}
          disabled={pending}
          placeholder="Ответить через Android…"
          onChange={(e) => {
            setDraft(e.target.value);
            setStatus('idle');
          }}
        />
        <button
          disabled={pending || !draft.trim()}
          aria-label="Отправить ответ"
          className="rounded-xl bg-sky-600 hover:bg-sky-500 text-white px-3 disabled:opacity-40"
        >
          {pending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </div>
      <div role="status" className="text-[11px]">
        {pending && 'Ожидание Android…'}
        {status === 'accepted' && (
          <span className="inline-flex items-center gap-1">
            <Check size={13} />
            Передано приложению на телефоне
          </span>
        )}
        {status === 'error' && <span className="text-rose-500">{error}</span>}
      </div>
    </form>
  );
}
