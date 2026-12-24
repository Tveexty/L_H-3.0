import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Circle,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  Minus,
  Pen,
  Pin,
  Plus,
  Save,
  Square,
  StickyNote,
  Trash2,
  Undo2,
} from 'lucide-react';

interface NoteCanvasItem {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
  color: string;
  images: string[];
  canvas_data_url: string;
  canvas_bg_image: string;
  updated_at: string;
}

type DrawTool = 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'circle' | 'arrow';

export interface LumaNotesCanvasWindowProps {
  isDark: boolean;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

// Serialize mutations across quick close/reopen. Failed edits remain recoverable in this session.
let writes = Promise.resolve();
const drafts = new Map<string, NoteCanvasItem>();
function enqueueNote(body: { action: 'save'; note: NoteCanvasItem } | { action: 'delete'; id: string }) {
  const result = writes.then(async () => {
    const res = await fetch('/api/kernel/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok || !(await res.json()).ok) throw new Error('notes');
    if (body.action === 'save' && drafts.get(body.note.id) === body.note) drafts.delete(body.note.id);
    if (body.action === 'delete') drafts.delete(body.id);
  });
  writes = result.catch(() => {});
  return result;
}

const PEN_COLORS = ['#38bdf8', '#f43f5e', '#f59e0b', '#10b981', '#a855f7', '#ffffff', '#111827'];

export const LumaNotesCanvasWindow: React.FC<LumaNotesCanvasWindowProps> = ({ isDark, onPushToast }) => {
  const [notes, setNotes] = useState<NoteCanvasItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [tab, setTab] = useState<'text' | 'canvas'>('text');
  const [tool, setTool] = useState<DrawTool>('pen');
  const [strokeColor, setStrokeColor] = useState('#38bdf8');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<{ active: boolean; sx: number; sy: number; snap: ImageData | null }>({
    active: false,
    sx: 0,
    sy: 0,
    snap: null,
  });
  const fileRef = useRef<HTMLInputElement>(null);

  const timers = useRef(new Map<string, number>());
  const edited = useRef(new Set<string>());
  const flush = (id: string) => {
    const timer = timers.current.get(id);
    if (timer === undefined) return;
    clearTimeout(timer);
    timers.current.delete(id);
    const note = drafts.get(id);
    if (note)
      void enqueueNote({ action: 'save', note }).catch(() =>
        onPushToast('Luma Notes', 'Не удалось сохранить заметку. Повторите сохранение до выхода из Luma.', 'warning'),
      );
  };

  useEffect(() => {
    let disposed = false;
    async function load() {
      await writes;
      let saved: NoteCanvasItem[] = [];
      try {
        const res = await fetch('/api/kernel/notes', { cache: 'no-store' });
        if (!res.ok) throw new Error();
        const body = await res.json();
        if (!body.ok || !Array.isArray(body.notes)) throw new Error();
        saved = body.notes;
      } catch {
        if (!disposed) onPushToast('Luma Notes', 'Не удалось загрузить заметки с диска', 'warning');
      }
      if (disposed) return;
      setNotes((current) => {
        const merged = new Map(saved.map((n) => [n.id, n]));
        for (const n of drafts.values()) merged.set(n.id, n);
        for (const n of current) if (edited.current.has(n.id)) merged.set(n.id, n);
        return Array.from(merged.values());
      });
    }
    void load();
    const flushAll = () => Array.from(timers.current.keys()).forEach(flush);
    window.addEventListener('pagehide', flushAll);
    return () => {
      disposed = true;
      window.removeEventListener('pagehide', flushAll);
      flushAll();
    };
  }, []);

  const editText = (note: NoteCanvasItem) => {
    edited.current.add(note.id);
    drafts.set(note.id, note);
    setNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)));
    clearTimeout(timers.current.get(note.id));
    timers.current.set(
      note.id,
      window.setTimeout(() => flush(note.id), 350),
    );
  };

  const activeNote = notes.find((n) => n.id === activeId) || notes[0] || null;

  useEffect(() => {
    setUndoStack([]);
    drawingRef.current.active = false;
    const id = activeNote?.id;
    return () => {
      if (id) flush(id);
    };
  }, [activeNote?.id]);

  // Hydrate canvas layer when switching note or tab
  useEffect(() => {
    if (tab !== 'canvas' || !canvasRef.current || !activeNote) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let disposed = false;
    const drawLayer = () => {
      if (!activeNote.canvas_data_url) return;
      const img = new Image();
      img.onload = () => !disposed && ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = activeNote.canvas_data_url;
    };

    if (activeNote.canvas_bg_image) {
      const bg = new Image();
      bg.onload = () => {
        if (disposed) return;
        ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);
        drawLayer();
      };
      bg.src = activeNote.canvas_bg_image;
    } else {
      drawLayer();
    }
    return () => {
      disposed = true;
    };
  }, [tab, activeNote?.id, activeNote?.canvas_bg_image]);

  const saveNoteToBackend = async (updated: NoteCanvasItem, silent = false) => {
    clearTimeout(timers.current.get(updated.id));
    timers.current.delete(updated.id);
    edited.current.add(updated.id);
    drafts.set(updated.id, updated);
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    try {
      await enqueueNote({ action: 'save', note: updated });
      if (!silent) onPushToast('Luma Notes', 'Заметка сохранена', 'success');
    } catch {
      onPushToast('Luma Notes', 'Запись не выполнена. Проверьте свободное место и повторите сохранение.', 'warning');
    }
  };

  const createNote = async () => {
    const fresh: NoteCanvasItem = {
      id: `note_${Date.now()}`,
      title: 'Новая заметка',
      content: '',
      pinned: false,
      color: '#38bdf8',
      images: [],
      canvas_data_url: '',
      canvas_bg_image: '',
      updated_at: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
    };
    setNotes((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    await saveNoteToBackend(fresh, true);
  };

  const deleteNote = async (id: string) => {
    flush(id);
    try {
      await enqueueNote({ action: 'delete', id });
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (activeId === id) setActiveId('');
    } catch {
      onPushToast('Luma Notes', 'Не удалось удалить заметку', 'warning');
    }
  };

  const insertImageIntoNote = (dataUrl: string, setAsCanvasBg = false) => {
    if (!activeNote) return;
    const updated: NoteCanvasItem = {
      ...activeNote,
      images: [dataUrl, ...(activeNote.images || [])],
      canvas_bg_image: setAsCanvasBg ? dataUrl : activeNote.canvas_bg_image || dataUrl,
    };
    void saveNoteToBackend(updated, true);
    if (setAsCanvasBg) setTab('canvas');
    onPushToast('Luma Notes & Canvas', 'Скриншот добавлен — можно рисовать пометки на холсте!', 'success');
  };

  const captureScreenIntoNote = async () => {
    try {
      const r = await fetch('/api/kernel/capture/screen-now?format=jpeg');
      if (r.ok) {
        const d = await r.json();
        if (d?.ok && d?.image_base64) {
          insertImageIntoNote(d.image_base64, true);
          return;
        }
      }
    } catch {
      /* fallback */
    }
    onPushToast('Снимок экрана', 'Вставьте скриншот через Ctrl+V или загрузите изображение с диска', 'info');
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    for (const it of items) {
      if (it.type.startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = () => insertImageIntoNote(String(reader.result || ''), tab === 'canvas');
          reader.readAsDataURL(file);
        }
      }
    }
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => insertImageIntoNote(String(reader.result || ''), tab === 'canvas');
      reader.readAsDataURL(file);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onCanvasDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    setUndoStack((prev) => [...prev.slice(-14), canvas.toDataURL('image/png')]);
    const pt = getCanvasPoint(e);
    drawingRef.current = {
      active: true,
      sx: pt.x,
      sy: pt.y,
      snap: ctx.getImageData(0, 0, canvas.width, canvas.height),
    };
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
    }
  };

  const onCanvasMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = tool === 'highlighter' ? 0.35 : 1;
    ctx.lineWidth = tool === 'highlighter' ? strokeWidth * 3.5 : tool === 'eraser' ? strokeWidth * 4 : strokeWidth;
    ctx.strokeStyle = strokeColor;

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      return;
    }

    if (drawingRef.current.snap) {
      ctx.putImageData(drawingRef.current.snap, 0, 0);
    }
    const { sx, sy } = drawingRef.current;
    ctx.beginPath();
    if (tool === 'line') {
      ctx.moveTo(sx, sy);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else if (tool === 'rect') {
      ctx.strokeRect(sx, sy, pt.x - sx, pt.y - sy);
    } else if (tool === 'circle') {
      const r = Math.hypot(pt.x - sx, pt.y - sy);
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tool === 'arrow') {
      ctx.moveTo(sx, sy);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      const angle = Math.atan2(pt.y - sy, pt.x - sx);
      const head = 14 + strokeWidth;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x - head * Math.cos(angle - Math.PI / 6), pt.y - head * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x - head * Math.cos(angle + Math.PI / 6), pt.y - head * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  const onCanvasUp = () => {
    if (!drawingRef.current.active || !canvasRef.current || !activeNote) return;
    drawingRef.current.active = false;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    void saveNoteToBackend({ ...activeNote, canvas_data_url: dataUrl }, true);
  };

  const handleUndo = () => {
    if (!activeNote || !canvasRef.current || undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      if (canvasRef.current !== canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = last;
    void saveNoteToBackend({ ...activeNote, canvas_data_url: last }, true);
  };

  return (
    <div
      onPaste={handlePaste}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDropFile}
      className="h-full flex text-xs"
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            const rd = new FileReader();
            rd.onload = () => insertImageIntoNote(String(rd.result || ''), tab === 'canvas');
            rd.readAsDataURL(f);
          }
          e.currentTarget.value = '';
        }}
      />

      {/* Left Sidebar: Notes List */}
      <div
        className={`w-56 shrink-0 border-r p-3 flex flex-col gap-2 ${
          isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-zinc-50'
        }`}
      >
        <button
          type="button"
          onClick={() => void createNote()}
          className="w-full py-2 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Новая заметка
        </button>

        <div className="flex-1 overflow-y-auto space-y-1.5 pt-1">
          {notes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setActiveId(n.id)}
              className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
                activeNote?.id === n.id
                  ? 'border-sky-400/60 bg-sky-500/15'
                  : isDark
                    ? 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06]'
                    : 'border-zinc-200 bg-white hover:bg-zinc-100'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold truncate">{n.title || 'Без названия'}</span>
                {n.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
              </div>
              <div className="text-[10.5px] opacity-60 truncate mt-0.5">{n.content || 'Холст / скриншот'}</div>
              <div className="text-[9.5px] opacity-45 mt-1">{n.updated_at}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Right Workspace: Rich Note + Embedded Drawing Canvas */}
      {activeNote ? (
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Toolbar */}
          <div
            className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
              isDark ? 'border-white/10' : 'border-zinc-200'
            }`}
          >
            <input
              value={activeNote.title}
              onChange={(e) => editText({ ...activeNote, title: e.target.value })}
              onBlur={() => flush(activeNote.id)}
              className="flex-1 min-w-[160px] bg-transparent font-extrabold text-sm outline-none"
              placeholder="Заголовок заметки..."
            />
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-xl bg-white/[0.07] p-0.5">
                <button
                  type="button"
                  onClick={() => setTab('text')}
                  className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
                    tab === 'text' ? 'bg-sky-500 text-white' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <StickyNote className="w-3.5 h-3.5" /> Текст и фото
                </button>
                <button
                  type="button"
                  onClick={() => setTab('canvas')}
                  className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
                    tab === 'canvas' ? 'bg-sky-500 text-white' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <Pen className="w-3.5 h-3.5" /> Холст рисования
                </button>
              </div>
              <button
                type="button"
                onClick={() => void captureScreenIntoNote()}
                title="Захватить экран в заметку и открыть на холсте"
                className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" /> Снимок
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title="Вставить изображение"
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/15 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void saveNoteToBackend(activeNote)}
                title="Сохранить"
                className="p-1.5 rounded-xl bg-sky-500 text-white cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void deleteNote(activeNote.id)}
                title="Удалить заметку"
                className="p-1.5 rounded-xl hover:bg-rose-500/20 text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {tab === 'text' ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <textarea
                value={activeNote.content}
                onChange={(e) => editText({ ...activeNote, content: e.target.value })}
                onBlur={() => flush(activeNote.id)}
                className="w-full min-h-[200px] bg-transparent text-[13px] leading-relaxed outline-none resize-none"
              />
              {(activeNote.images || []).length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold opacity-65">
                    Прикреплённые скриншоты (нажмите, чтобы рисовать поверх):
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {activeNote.images.map((src, idx) => (
                      <div
                        key={idx}
                        onClick={() => {
                          void saveNoteToBackend({ ...activeNote, canvas_bg_image: src }, true);
                          setTab('canvas');
                        }}
                        className="group relative rounded-2xl overflow-hidden border border-white/10 cursor-pointer"
                      >
                        <img src={src} alt="" className="w-full h-36 object-cover group-hover:scale-103 transition" />
                        <div className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-black/70 text-white text-[10px] font-bold">
                          Открыть на холсте ✎
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col p-3 gap-2.5 min-h-0">
              {/* Drawing Tools Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-black/30 border border-white/10">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['pen', 'Перо', <Pen className="w-3.5 h-3.5" />],
                      ['highlighter', 'Маркер', <Highlighter className="w-3.5 h-3.5" />],
                      ['arrow', 'Стрелка', <ArrowUpRight className="w-3.5 h-3.5" />],
                      ['line', 'Линия', <Minus className="w-3.5 h-3.5" />],
                      ['rect', 'Прямоугольник', <Square className="w-3.5 h-3.5" />],
                      ['circle', 'Круг', <Circle className="w-3.5 h-3.5" />],
                      ['eraser', 'Ластик', <Eraser className="w-3.5 h-3.5" />],
                    ] as [DrawTool, string, React.ReactNode][]
                  ).map(([id, title, ic]) => (
                    <button
                      key={id}
                      type="button"
                      title={title}
                      onClick={() => setTool(id)}
                      className={`p-2 rounded-xl transition cursor-pointer ${
                        tool === id
                          ? 'bg-sky-500 text-white'
                          : isDark
                            ? 'hover:bg-white/10 text-zinc-300'
                            : 'hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    {PEN_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setStrokeColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-5 h-5 rounded-full cursor-pointer border ${
                          isDark ? 'border-white/25' : 'border-slate-400/50'
                        } ${strokeColor === c ? 'ring-2 ring-sky-400 scale-110' : ''}`}
                      />
                    ))}
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={14}
                    value={strokeWidth}
                    onChange={(e) => setStrokeWidth(Number(e.target.value))}
                    className="w-20 accent-sky-500"
                    title={`Толщина: ${strokeWidth}px`}
                  />
                  <button
                    type="button"
                    onClick={handleUndo}
                    title="Отменить"
                    className={`p-1.5 rounded-lg cursor-pointer transition ${
                      isDark
                        ? 'bg-white/10 hover:bg-white/20 text-white'
                        : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                    }`}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ctx = canvasRef.current?.getContext('2d');
                      if (ctx && canvasRef.current) {
                        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
                        void saveNoteToBackend({ ...activeNote, canvas_data_url: '', canvas_bg_image: '' }, true);
                      }
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      isDark
                        ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                        : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                    }`}
                  >
                    Очистить
                  </button>
                </div>
              </div>

              <div
                className={`flex-1 rounded-2xl overflow-hidden border relative ${
                  isDark ? 'border-white/15 bg-[#0e1017]' : 'border-slate-300 bg-white'
                }`}
              >
                <canvas
                  key={activeNote.id}
                  ref={canvasRef}
                  width={960}
                  height={560}
                  onPointerDown={onCanvasDown}
                  onPointerMove={onCanvasMove}
                  onPointerUp={onCanvasUp}
                  className="w-full h-full touch-none cursor-crosshair"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center opacity-50">Выберите или создайте заметку</div>
      )}
    </div>
  );
};
