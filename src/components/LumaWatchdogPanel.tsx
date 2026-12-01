import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';

interface WatchdogEvent {
  timestamp: string;
  kind: string;
  detail: string;
  pid: number;
}

interface WatchdogStatus {
  ok: boolean;
  active: boolean;
  monitor_pid: number;
  main_pid: number;
  recovered_session: boolean;
  last_heartbeat_ago_ms: number;
  ui_alive: boolean;
  restart_count: number;
  config: {
    enabled: boolean;
    auto_restart_on_crash: boolean;
    auto_restart_on_freeze: boolean;
    freeze_timeout_sec: number;
  };
  recent_events: WatchdogEvent[];
}

export interface LumaWatchdogPanelProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaWatchdogPanel: React.FC<LumaWatchdogPanelProps> = ({
  isDark,
  surfaceCls,
  btnCls,
  mutedCls,
  onPushToast,
}) => {
  const [status, setStatus] = useState<WatchdogStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/kernel/watchdog/status');
      if (r.ok) {
        const d = (await r.json()) as WatchdogStatus;
        if (d?.ok) setStatus(d);
      }
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const updateConfig = async (patch: Partial<WatchdogStatus['config']>) => {
    setBusy(true);
    try {
      const r = await fetch('/api/kernel/watchdog/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (r.ok) {
        const d = (await r.json()) as WatchdogStatus;
        if (d?.ok) {
          setStatus(d);
          onPushToast('Watchdog 1.9', 'Настройки защитного наблюдателя сохранены', 'success');
        }
      }
    } catch {
      onPushToast('Watchdog 1.9', 'Не удалось обновить конфигурацию Watchdog', 'warning');
    } finally {
      setBusy(false);
    }
  };

  const triggerRestart = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/kernel/watchdog/restart', { method: 'POST' });
      const d = await r.json();
      onPushToast('Безопасный перезапуск', d?.message || 'Оболочка перезапускается...', 'info');
    } catch {
      onPushToast('Безопасный перезапуск', 'Нет связи с ядром LumaCore 2.1', 'warning');
    } finally {
      setBusy(false);
    }
  };

  const cfg = status?.config ?? {
    enabled: true,
    auto_restart_on_crash: true,
    auto_restart_on_freeze: true,
    freeze_timeout_sec: 22,
  };

  return (
    <div className={`p-4 rounded-2xl border space-y-4 ${surfaceCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Аварийный Go Watchdog и Safe Recovery экрана блокировки · 1.9
          </div>
          <div className={`text-xs ${mutedCls}`}>
            Фоновый наблюдатель автоматически перезапускает оболочку за 1–2 сек при краше или зависании UI
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadStatus()}
            className={`px-2.5 py-1.5 rounded-xl border text-xs inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Обновить
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerRestart()}
            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Перезапустить оболочку
          </button>
        </div>
      </div>

      {/* Live status cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
        <div className={`p-2.5 rounded-xl border ${btnCls}`}>
          <div className={mutedCls}>Статус Watchdog</div>
          <div className={`font-bold text-xs mt-0.5 flex items-center gap-1 ${cfg.enabled ? 'text-emerald-400' : 'text-zinc-400'}`}>
            <Activity className="w-3.5 h-3.5" />
            {status?.active ? `Активен (PID ${status.monitor_pid})` : cfg.enabled ? 'Готов (Windows)' : 'Отключён'}
          </div>
        </div>
        <div className={`p-2.5 rounded-xl border ${btnCls}`}>
          <div className={mutedCls}>Отклик UI (Heartbeat)</div>
          <div className="font-bold text-xs mt-0.5 text-cyan-400">
            {status ? `${Math.max(0, Math.round(status.last_heartbeat_ago_ms / 100) / 10)} с назад` : '—'}
          </div>
        </div>
        <div className={`p-2.5 rounded-xl border ${btnCls}`}>
          <div className={mutedCls}>Восстановлений</div>
          <div className="font-bold text-xs mt-0.5">{status?.restart_count ?? 0}</div>
        </div>
        <div className={`p-2.5 rounded-xl border ${btnCls}`}>
          <div className={mutedCls}>PID оболочки</div>
          <div className="font-bold text-xs mt-0.5">{status?.main_pid ?? '—'}</div>
        </div>
      </div>

      {/* Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        {[
          {
            label: 'Фоновый Watchdog',
            sub: 'Авто-перезапуск при краше (1–2с)',
            active: cfg.enabled,
            onClick: () => void updateConfig({ enabled: !cfg.enabled }),
          },
          {
            label: 'Защита от зависаний UI',
            sub: `Перезапуск если UI не отвечает >${cfg.freeze_timeout_sec}с`,
            active: cfg.auto_restart_on_freeze,
            onClick: () => void updateConfig({ auto_restart_on_freeze: !cfg.auto_restart_on_freeze }),
          },
          {
            label: 'Восстановление при краше',
            sub: 'Сначала возвращает панель Windows',
            active: cfg.auto_restart_on_crash,
            onClick: () => void updateConfig({ auto_restart_on_crash: !cfg.auto_restart_on_crash }),
          },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={busy}
            onClick={item.onClick}
            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
              item.active ? 'border-emerald-400/50 bg-emerald-500/12' : btnCls
            }`}
          >
            <div className="font-bold flex items-center justify-between gap-1">
              <span>{item.label}</span>
              <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${item.active ? 'text-emerald-400' : 'opacity-30'}`} />
            </div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>{item.sub}</div>
          </button>
        ))}
      </div>

      {/* Safe Recovery for Lock Screen (Win + L) */}
      <div
        className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'bg-amber-500/10 border-amber-400/30' : 'bg-amber-50 border-amber-300'
        }`}
      >
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="text-xs font-extrabold flex items-center gap-1.5 text-amber-300">
            <KeyRound className="w-4 h-4 shrink-0" />
            Аварийный выход с экрана блокировки (Safe Recovery · Win + L)
          </div>
          <div className={`text-[11px] ${mutedCls}`}>
            Комбинация <span className="font-mono font-bold text-amber-300">Ctrl + Alt + Shift + Backspace</span> работает
            на уровне Windows даже при зависании UI: мгновенно выгружает экран блокировки Luma OS, возвращает политику Win+L и запускает стандартный <span className="font-mono">LogonUI.exe</span>.
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-black/30 border border-amber-400/35 font-mono text-[11px] font-bold text-amber-300 shrink-0">
          Ctrl+Alt+Shift+⌫
        </span>
      </div>

      {/* Recent recovery events */}
      {status && status.recent_events && status.recent_events.length > 0 && (
        <div className="space-y-1.5">
          <div className={`text-[11px] font-mono uppercase ${mutedCls}`}>Журнал Watchdog и Safe Recovery</div>
          <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
            {status.recent_events.slice(0, 6).map((ev, idx) => (
              <div
                key={`${ev.timestamp}_${idx}`}
                className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${btnCls}`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">{ev.detail}</span>
                </span>
                <span className="font-mono opacity-60 shrink-0">{ev.timestamp}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
