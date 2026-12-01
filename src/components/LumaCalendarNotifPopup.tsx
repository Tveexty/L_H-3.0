import React, { useMemo, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Inbox,
  Send,
  Settings,
  Smartphone,
  Trash2,
} from 'lucide-react';

export interface PopupNotificationItem {
  id: string;
  app: string;
  title: string;
  body: string;
  time: string;
  fromPhone?: boolean;
  phoneNumber?: string;
}

export interface LumaCalendarNotifPopupProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  notifications: PopupNotificationItem[];
  onClearAll: () => void;
  onQuickReply?: (notif: PopupNotificationItem, text: string) => void;
  onOpenNotificationSettings: () => void;
  onOpenDateTimeSettings: () => void;
}

const WEEKDAYS_RU = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
const MONTHS_RU = [
  'янв.', 'февр.', 'март', 'апр.', 'май', 'июнь',
  'июль', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.',
];

export const LumaCalendarNotifPopup: React.FC<LumaCalendarNotifPopupProps> = ({
  open,
  onClose,
  isDark,
  notifications,
  onClearAll,
  onQuickReply,
  onOpenNotificationSettings,
  onOpenDateTimeSettings,
}) => {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [calendarCollapsed, setCalendarCollapsed] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = first.getDay(); // 0=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const out: { day: number; inMonth: boolean; isToday: boolean }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      out.push({ day: prevMonthDays - i, inMonth: false, isToday: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday =
        d === today.getDate() && viewMonth === today.getMonth() && viewYear === today.getFullYear();
      out.push({ day: d, inMonth: true, isToday });
    }
    while (out.length < 42) {
      out.push({ day: out.length - (startWeekday + daysInMonth) + 1, inMonth: false, isToday: false });
    }
    return out;
  }, [viewYear, viewMonth, today]);

  if (!open) return null;

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const cardCls = isDark
    ? 'bg-[#1c1e24]/94 border-white/[0.11] text-zinc-100'
    : 'bg-white/95 border-zinc-900/10 text-zinc-900';

  return (
    <div
      className="fixed right-3 bottom-16 z-[510] w-[356px] max-w-[calc(100vw-24px)] flex flex-col gap-3 select-none luma-animate-in"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (replyingId) setReplyingId(null);
        else onClose();
      }}
    >
      {/* TOP SEPARATE ROUNDED BLOCK: Панель уведомлений */}
      <div
        style={{ backdropFilter: 'blur(32px) saturate(175%)' }}
        className={`rounded-[24px] border shadow-[0_20px_60px_rgba(0,0,0,0.48)] overflow-hidden flex flex-col ${cardCls}`}
      >
        <div
          className={`px-4 py-3.5 flex items-center justify-between border-b ${
            isDark ? 'border-white/[0.06]' : 'border-zinc-200'
          }`}
        >
          <span className="text-[14px] font-bold tracking-tight">Панель уведомлений</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNotificationSettings();
              }}
              title="Настройки уведомлений"
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClearAll}
              disabled={notifications.length === 0}
              title="Очистить все уведомления"
              className={`p-1.5 rounded-xl transition cursor-pointer disabled:opacity-35 ${
                isDark ? 'hover:bg-white/10 text-zinc-300' : 'hover:bg-black/5 text-zinc-700'
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[270px] overflow-y-auto p-3">
          {notifications.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2.5 opacity-55">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${isDark ? 'bg-white/[0.06]' : 'bg-black/[0.05]'}`}>
                <Inbox className="w-6 h-6" />
              </div>
              <span className="text-[13px] font-medium">Нет уведомлений</span>
            </div>
          ) : (
            <div className="space-y-2">
              {notifications.slice(0, 12).map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-2xl border space-y-1.5 ${
                    isDark ? 'bg-white/[0.045] border-white/[0.07]' : 'bg-black/[0.035] border-black/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold inline-flex items-center gap-1.5 text-[var(--luma-accent)]">
                      {n.fromPhone ? <Smartphone className="w-3 h-3" /> : <Bell className="w-3 h-3" />}
                      {n.app}
                    </span>
                    <span className="opacity-55">{n.time}</span>
                  </div>
                  <div className="text-[12.5px] font-semibold leading-snug">{n.title}</div>
                  {n.body && <div className="text-[11.5px] opacity-75 leading-snug">{n.body}</div>}

                  {n.fromPhone && onQuickReply && (
                    <div className="pt-1">
                      {replyingId === n.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            autoFocus
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && replyText.trim()) {
                                onQuickReply(n, replyText.trim());
                                setReplyText('');
                                setReplyingId(null);
                              }
                            }}
                            placeholder="Быстрый ответ..."
                            className={`flex-1 px-2.5 py-1 rounded-xl border text-xs outline-none ${
                              isDark ? 'bg-black/30 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!replyText.trim()) return;
                              onQuickReply(n, replyText.trim());
                              setReplyText('');
                              setReplyingId(null);
                            }}
                            className="p-1.5 rounded-xl bg-sky-500 text-white cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReplyingId(n.id)}
                          className="text-[11px] font-bold text-sky-400 hover:underline cursor-pointer"
                        >
                          Ответить
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM SEPARATE ROUNDED BLOCK: Календарь */}
      <div
        style={{ backdropFilter: 'blur(32px) saturate(175%)' }}
        className={`rounded-[24px] border shadow-[0_20px_60px_rgba(0,0,0,0.62)] overflow-hidden ${cardCls}`}
      >
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              title="Предыдущий месяц"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[13.5px] font-bold capitalize min-w-[106px] text-center">
              {MONTHS_RU[viewMonth]} {viewYear} г.
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              title="Следующий месяц"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCalendarCollapsed((v) => !v)}
            className="text-[11px] opacity-65 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{calendarCollapsed ? 'Развернуть' : 'Свернуть'}</span>
            {calendarCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {!calendarCollapsed && (
          <div className="px-3.5 pb-2">
            <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-semibold opacity-55 mb-1.5">
              {WEEKDAYS_RU.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {cells.map((c, idx) => (
                <div
                  key={idx}
                  className={`h-8 w-8 mx-auto rounded-full flex items-center justify-center text-[12.5px] font-medium transition ${
                    c.isToday
                      ? 'bg-blue-600 text-white font-bold shadow-[0_0_16px_rgba(37,99,235,0.65)]'
                      : c.inMonth
                      ? isDark
                        ? 'text-zinc-100 hover:bg-white/10'
                        : 'text-zinc-900 hover:bg-black/5'
                      : 'opacity-30'
                  }`}
                >
                  {c.day}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="px-4 py-2.5 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDateTimeSettings();
            }}
            className="text-[12px] font-medium opacity-75 hover:opacity-100 hover:text-sky-400 transition cursor-pointer"
          >
            Настройки даты и времени
          </button>
        </div>
      </div>
    </div>
  );
};
