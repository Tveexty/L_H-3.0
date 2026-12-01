import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';

export interface CustomHotkeyBinding {
  id: string;
  label: string;
  description: string;
  combo: string;
  default_combo: string;
  category: string;
}

export interface LumaHotkeysEditorPanelProps {
  isDark: boolean;
  onBindingsUpdated?: (bindings: CustomHotkeyBinding[]) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

function formatKeyEventCombo(e: KeyboardEvent): string | null {
  const ignored = ['Control', 'Alt', 'Shift', 'Meta'];
  if (ignored.includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Win');
  if (parts.length === 0) return null; // require at least one modifier
  const keyName =
    e.code === 'Space'
      ? 'Space'
      : e.code.startsWith('Key')
      ? e.code.slice(3)
      : e.code.startsWith('Digit')
      ? e.code.slice(5)
      : e.key.length === 1
      ? e.key.toUpperCase()
      : e.key;
  parts.push(keyName);
  return parts.join('+');
}

export const LumaHotkeysEditorPanel: React.FC<LumaHotkeysEditorPanelProps> = ({
  isDark,
  onBindingsUpdated,
  onPushToast,
}) => {
  const [bindings, setBindings] = useState<CustomHotkeyBinding[]>([]);
  const [capturingId, setCapturingId] = useState<string | null>(null);

  const load = async () => {
    try {
      const r = await fetch('/api/kernel/hotkeys/custom');
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.bindings)) {
          setBindings(d.bindings);
          onBindingsUpdated?.(d.bindings);
        }
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!capturingId) return;
    const onKey = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingId(null);
        return;
      }
      const combo = formatKeyEventCombo(e);
      if (!combo) return;
      const targetId = capturingId;
      setCapturingId(null);
      try {
        const r = await fetch('/api/kernel/hotkeys/custom', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set', id: targetId, combo }),
        });
        const d = await r.json();
        if (!d?.ok) {
          onPushToast('Конфликт клавиш', d?.error || 'Комбинация уже занята', 'warning');
          return;
        }
        if (Array.isArray(d.bindings)) {
          setBindings(d.bindings);
          onBindingsUpdated?.(d.bindings);
          onPushToast('Комбинация сохранена', `Назначено: ${combo}`, 'success');
        }
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [capturingId, onBindingsUpdated, onPushToast]);

  const resetAll = async () => {
    const r = await fetch('/api/kernel/hotkeys/custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset' }),
    });
    if (r.ok) {
      const d = await r.json();
      if (Array.isArray(d?.bindings)) {
        setBindings(d.bindings);
        onBindingsUpdated?.(d.bindings);
        onPushToast('Горячие клавиши', 'Все комбинации сброшены на стандартные', 'info');
      }
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  return (
    <div className="space-y-4 text-xs pb-6">
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
        <div>
          <div className="text-sm font-extrabold inline-flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-sky-400" /> Редактор комбинаций клавиш Luma OS 2.0
          </div>
          <div className="text-[11px] opacity-65 mt-0.5">
            Нажмите на любую комбинацию, затем зажмите новое сочетание клавиш на клавиатуре (с проверкой конфликтов)
          </div>
        </div>
        <button
          type="button"
          onClick={() => void resetAll()}
          className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Сбросить все
        </button>
      </div>

      <div className={`rounded-2xl border divide-y divide-white/[0.07] ${cardCls}`}>
        {bindings.map((b) => {
          const isCapturing = capturingId === b.id;
          const locked = b.id === 'safe_recovery';
          return (
            <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-[12.5px]">{b.label}</div>
                <div className="text-[11px] opacity-60">{b.description}</div>
              </div>
              <button
                type="button"
                disabled={locked}
                onClick={() => setCapturingId(isCapturing ? null : b.id)}
                className={`px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold border transition shrink-0 ${
                  locked
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300 cursor-not-allowed'
                    : isCapturing
                    ? 'bg-blue-600 border-blue-400 text-white animate-pulse cursor-pointer'
                    : 'bg-black/30 border-white/15 hover:border-sky-400 cursor-pointer'
                }`}
              >
                {isCapturing ? 'Нажмите клавиши… (Esc)' : b.combo}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
