import React, { useEffect, useState } from 'react';
import { Bookmark, Columns2, Columns3, LayoutGrid, Plus, Sparkles, Trash2, X } from 'lucide-react';

export type MultiSnapPresetId = 'split_50_50' | 'split_60_40' | 'three_columns' | 'main_plus_two';

export interface SavedWindowPlacement {
  window_id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  maximized: boolean;
}

export interface SavedSnapLayout {
  id: string;
  name: string;
  created_at: string;
  windows: SavedWindowPlacement[];
}

export interface LumaWindowSnappingBarProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  openWindowIds: string[];
  onApplyPreset: (preset: MultiSnapPresetId) => void;
  onSaveCurrentLayout: (name: string) => Promise<void>;
  onRestoreLayout: (layout: SavedSnapLayout) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

const LOCAL_LAYOUTS_KEY = 'luma_window_snap_layouts_v19';

export const LumaWindowSnappingBar: React.FC<LumaWindowSnappingBarProps> = ({
  open,
  onClose,
  isDark,
  openWindowIds,
  onApplyPreset,
  onSaveCurrentLayout,
  onRestoreLayout,
  onPushToast,
}) => {
  const [savedLayouts, setSavedLayouts] = useState<SavedSnapLayout[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_LAYOUTS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [layoutName, setLayoutName] = useState('');
  const [saving, setSaving] = useState(false);

  const loadLayouts = async () => {
    try {
      const r = await fetch('/api/kernel/snap/layouts');
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.saved)) {
          setSavedLayouts(d.saved);
          localStorage.setItem(LOCAL_LAYOUTS_KEY, JSON.stringify(d.saved));
        }
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    if (open) void loadLayouts();
  }, [open]);

  if (!open) return null;

  const handleSave = async () => {
    if (openWindowIds.length === 0) {
      onPushToast('Тайлинг окон', 'Откройте хотя бы одно окно, чтобы сохранить раскладку', 'warning');
      return;
    }
    setSaving(true);
    try {
      const name = layoutName.trim() || `Раскладка (${openWindowIds.length} ок.)`;
      await onSaveCurrentLayout(name);
      setLayoutName('');
      await loadLayouts();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const r = await fetch('/api/kernel/snap/layouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id }),
      });
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.saved)) {
          setSavedLayouts(d.saved);
          localStorage.setItem(LOCAL_LAYOUTS_KEY, JSON.stringify(d.saved));
          return;
        }
      }
    } catch {
      /* fallback local */
    }
    setSavedLayouts((prev) => {
      const next = prev.filter((x) => x.id !== id);
      localStorage.setItem(LOCAL_LAYOUTS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const presets: { id: MultiSnapPresetId; title: string; sub: string; preview: React.ReactNode }[] = [
    {
      id: 'split_50_50',
      title: '50 / 50',
      sub: '2 равных окна',
      preview: (
        <div className="grid grid-cols-2 gap-1 w-full h-9">
          <div className="rounded-md bg-[var(--luma-accent)]/45 border border-[var(--luma-accent)]/60" />
          <div className="rounded-md bg-[var(--luma-accent)]/25 border border-white/20" />
        </div>
      ),
    },
    {
      id: 'split_60_40',
      title: '60 / 40',
      sub: 'Основное + боковое',
      preview: (
        <div className="grid grid-cols-5 gap-1 w-full h-9">
          <div className="col-span-3 rounded-md bg-[var(--luma-accent)]/45 border border-[var(--luma-accent)]/60" />
          <div className="col-span-2 rounded-md bg-[var(--luma-accent)]/25 border border-white/20" />
        </div>
      ),
    },
    {
      id: 'three_columns',
      title: 'Три колонки',
      sub: '33% / 33% / 33%',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full h-9">
          <div className="rounded-md bg-[var(--luma-accent)]/45 border border-[var(--luma-accent)]/60" />
          <div className="rounded-md bg-[var(--luma-accent)]/30 border border-white/20" />
          <div className="rounded-md bg-[var(--luma-accent)]/20 border border-white/20" />
        </div>
      ),
    },
    {
      id: 'main_plus_two',
      title: 'Основное + 2',
      sub: '60% + 2 стека справа',
      preview: (
        <div className="grid grid-cols-5 gap-1 w-full h-9">
          <div className="col-span-3 rounded-md bg-[var(--luma-accent)]/45 border border-[var(--luma-accent)]/60" />
          <div className="col-span-2 grid grid-rows-2 gap-1">
            <div className="rounded-md bg-[var(--luma-accent)]/28 border border-white/20" />
            <div className="rounded-md bg-[var(--luma-accent)]/20 border border-white/20" />
          </div>
        </div>
      ),
    },
  ];

  const shellCls = isDark
    ? 'bg-zinc-950/82 border-white/18 text-white'
    : 'bg-white/88 border-zinc-900/15 text-zinc-900';
  const tileCls = isDark
    ? 'bg-white/[0.05] hover:bg-white/[0.11] border-white/12'
    : 'bg-black/[0.04] hover:bg-black/[0.08] border-zinc-900/12';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9660] bg-black/35 backdrop-blur-md flex items-start justify-center pt-10 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ backdropFilter: 'blur(32px) saturate(180%)' }}
        className={`w-full max-w-2xl rounded-[28px] border shadow-[0_32px_100px_rgba(0,0,0,0.6)] p-5 space-y-4 luma-glass-edge ${shellCls}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[var(--luma-accent)]/20 border border-[var(--luma-accent)]/40 flex items-center justify-center">
              <Columns3 className="w-4.5 h-4.5 text-[var(--luma-accent)]" />
            </div>
            <div>
              <div className="text-sm font-extrabold flex items-center gap-2">
                Умный тайлинг окон · Liquid Window Snapping
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--luma-accent)]/20 text-[var(--luma-accent)]">
                  1.9
                </span>
              </div>
              <div className="text-xs opacity-65">
                Открыто окон: {openWindowIds.length} · Выберите пресет или сохраните текущую раскладку в 1 клик
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Built-in Multi-Window Presets */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onApplyPreset(p.id);
                onClose();
              }}
              className={`p-3 rounded-2xl border text-left space-y-2 transition cursor-pointer ${tileCls}`}
            >
              {p.preview}
              <div>
                <div className="text-xs font-extrabold">{p.title}</div>
                <div className="text-[10px] opacity-65">{p.sub}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Save current workspace layout */}
        <div className={`p-3 rounded-2xl border space-y-2.5 ${isDark ? 'bg-white/[0.03] border-white/10' : 'bg-black/[0.03] border-black/10'}`}>
          <div className="text-xs font-bold flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-emerald-400" />
            Сохранённые раскладки окон (восстановление в 1 клик)
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSave();
              }}
              placeholder="Название раскладки (например, Работа + Код + ИИ)..."
              className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none ${
                isDark
                  ? 'bg-black/35 border-white/15 text-white placeholder:text-white/40'
                  : 'bg-white border-zinc-900/15 text-zinc-900 placeholder:text-zinc-400'
              }`}
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-3.5 py-2 rounded-xl bg-[var(--luma-accent)] hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Сохранить текущую
            </button>
          </div>

          {savedLayouts.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-44 overflow-y-auto">
              {savedLayouts.map((l) => (
                <div
                  key={l.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${tileCls}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreLayout(l);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-bold truncate flex items-center gap-1.5">
                      <LayoutGrid className="w-3.5 h-3.5 text-[var(--luma-accent)] shrink-0" />
                      <span className="truncate">{l.name}</span>
                    </div>
                    <div className="text-[10px] opacity-60 font-mono">
                      Окон: {l.windows.length} · {l.created_at}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(l.id)}
                    title="Удалить раскладку"
                    className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] opacity-60 flex items-center gap-1.5 pt-0.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--luma-accent)]" />
              Подведите любое окно к краю или углу экрана для магнитной привязки Liquid Glass — или сохраните набор окон выше!
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const SnapHeaderIcon = Columns2;
