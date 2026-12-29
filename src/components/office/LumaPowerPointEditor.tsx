import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowRight, ArrowUp, BarChart3,
  Bold, ChevronLeft, ChevronRight, Circle, Copy, Eraser, Grid, Highlighter,
  Image as ImageIcon, Italic, Layers, Layout, Maximize2, MessageSquare, PenTool,
  Play, Plus, RotateCw, Sparkles, Square, Star, Table2, Trash2, Type,
  Underline, Undo2, X,
} from 'lucide-react';
import {
  OfficeSlide, OfficeSlideElement, OfficeSlideMaster, RibbonBigBtn, RibbonGroup, RibbonSmallBtn,
  SLIDE_THEMES, SlideAnimKind, SlideShapeKind, SlideTransitionKind,
} from './officeTypes';

export type PptRibbonTab = 'home' | 'insert' | 'draw' | 'design' | 'transitions' | 'animations' | 'slideshow' | 'view';

export interface LumaPowerPointEditorProps {
  officeDark: boolean;
  slides: OfficeSlide[];
  activeSlideIdx: number;
  onChangeActiveSlideIdx: (idx: number) => void;
  onChangeSlides: (slides: OfficeSlide[]) => void;
  onNotify?: (title: string, body: string, level?: 'info' | 'ok' | 'warn' | 'danger') => void;
  tellMeCommand?: { cmd: string; seq: number } | null;
  onMasterChange?: (m: OfficeSlideMaster) => void;
}

const PPT_ORANGE = '#B7472A';

const PPT_KEYFRAMES_CSS = `
@keyframes lumaPptAppear { 0% { opacity: 0; } 100% { opacity: 1; } }
@keyframes lumaPptFadeIn { 0% { opacity: 0; } 100% { opacity: 1; } }
@keyframes lumaPptFlyLeft { 0% { opacity: 0; transform: translateX(-115%); } 100% { opacity: 1; transform: translateX(0); } }
@keyframes lumaPptFlyRight { 0% { opacity: 0; transform: translateX(115%); } 100% { opacity: 1; transform: translateX(0); } }
@keyframes lumaPptFlyUp { 0% { opacity: 0; transform: translateY(115%); } 100% { opacity: 1; transform: translateY(0); } }
@keyframes lumaPptFlyDown { 0% { opacity: 0; transform: translateY(-115%); } 100% { opacity: 1; transform: translateY(0); } }
@keyframes lumaPptFloatIn { 0% { opacity: 0; transform: translateY(28px) scale(0.95); } 100% { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes lumaPptZoomIn { 0% { opacity: 0; transform: scale(0.22); } 100% { opacity: 1; transform: scale(1); } }
@keyframes lumaPptBounce {
  0% { opacity: 0; transform: translateY(-48px) scale(0.84); }
  48% { opacity: 1; transform: translateY(8px) scale(1.04); }
  72% { transform: translateY(-10px) scale(0.98); }
  88% { transform: translateY(3px) scale(1.01); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes lumaPptPulse {
  0% { transform: scale(1); }
  35% { transform: scale(1.12); }
  68% { transform: scale(0.95); }
  100% { transform: scale(1); }
}
@keyframes lumaPptSpin { 0% { opacity: 0; transform: rotate(-360deg) scale(0.35); } 100% { opacity: 1; transform: rotate(0deg) scale(1); } }
@keyframes lumaPptSway {
  0% { transform: rotate(0deg); }
  25% { transform: rotate(-6deg); }
  55% { transform: rotate(5deg); }
  80% { transform: rotate(-2.5deg); }
  100% { transform: rotate(0deg); }
}
@keyframes lumaTrFade { 0% { opacity: 0; } 100% { opacity: 1; } }
@keyframes lumaTrPush { 0% { opacity: 0.3; transform: translateX(38%); } 100% { opacity: 1; transform: translateX(0); } }
@keyframes lumaTrWipe { 0% { clip-path: inset(0 100% 0 0); } 100% { clip-path: inset(0 0 0 0); } }
@keyframes lumaTrSlide { 0% { opacity: 0; transform: translateY(28px); } 100% { opacity: 1; transform: translateY(0); } }
@keyframes lumaTrZoom { 0% { opacity: 0; transform: scale(0.84); } 100% { opacity: 1; transform: scale(1); } }
@keyframes lumaTrFlip { 0% { opacity: 0; transform: perspective(1200px) rotateY(75deg); } 100% { opacity: 1; transform: perspective(1200px) rotateY(0deg); } }
@keyframes lumaTrBlinds { 0% { opacity: 0.2; clip-path: inset(50% 0 50% 0); } 100% { opacity: 1; clip-path: inset(0 0 0 0); } }
@keyframes lumaTrFlash { 0% { opacity: 0.25; filter: brightness(2.6); } 100% { opacity: 1; filter: brightness(1); } }
@keyframes lumaTrMorph { 0% { opacity: 0.35; transform: scale(0.95); filter: blur(4px); } 100% { opacity: 1; transform: scale(1); filter: blur(0); } }
`;

function getElementAnimStyle(anim?: SlideAnimKind, delaySec = 0): React.CSSProperties {
  if (!anim || anim === 'none') return {};
  const map: Record<Exclude<SlideAnimKind, 'none'>, string> = {
    appear: 'lumaPptAppear 0.16s ease-out',
    fade_in: 'lumaPptFadeIn 0.65s ease-out',
    fly_left: 'lumaPptFlyLeft 0.62s cubic-bezier(0.22,1,0.36,1)',
    fly_right: 'lumaPptFlyRight 0.62s cubic-bezier(0.22,1,0.36,1)',
    fly_up: 'lumaPptFlyUp 0.62s cubic-bezier(0.22,1,0.36,1)',
    fly_down: 'lumaPptFlyDown 0.62s cubic-bezier(0.22,1,0.36,1)',
    float_in: 'lumaPptFloatIn 0.72s ease-out',
    zoom_in: 'lumaPptZoomIn 0.56s cubic-bezier(0.16,1,0.3,1)',
    bounce: 'lumaPptBounce 0.82s ease',
    pulse: 'lumaPptPulse 0.75s ease-in-out',
    spin: 'lumaPptSpin 0.72s cubic-bezier(0.22,1,0.36,1)',
    sway: 'lumaPptSway 0.8s ease-in-out',
  };
  const spec = map[anim];
  if (!spec) return {};
  return {
    animation: `${spec} ${delaySec.toFixed(2)}s both`,
  };
}

function getSlideTransitionStyle(transition?: SlideTransitionKind, durationSec = 0.55): React.CSSProperties {
  if (!transition || transition === 'none') return {};
  const dur = Math.max(0.2, Math.min(2.0, durationSec));
  const map: Record<Exclude<SlideTransitionKind, 'none'>, string> = {
    fade: `lumaTrFade ${dur}s ease-out both`,
    push: `lumaTrPush ${dur}s cubic-bezier(0.22,1,0.36,1) both`,
    wipe: `lumaTrWipe ${dur}s ease-out both`,
    slide: `lumaTrSlide ${dur}s cubic-bezier(0.22,1,0.36,1) both`,
    zoom: `lumaTrZoom ${dur}s cubic-bezier(0.16,1,0.3,1) both`,
    flip: `lumaTrFlip ${dur}s cubic-bezier(0.22,1,0.36,1) both`,
    blinds: `lumaTrBlinds ${dur}s ease-out both`,
    flash: `lumaTrFlash ${dur}s ease-out both`,
    morph: `lumaTrMorph ${dur}s ease-out both`,
  };
  return { animation: map[transition] };
}

const SLIDE_LAYOUTS: { id: string; name: string; build: () => OfficeSlideElement[] }[] = [
  {
    id: 'title',
    name: 'Титульный слайд',
    build: () => [
      { id: `e_${Date.now()}_1`, type: 'text', x: 8, y: 26, w: 84, h: 20, text: 'Заголовок презентации', fontSize: 40, bold: true, align: 'center', color: '#1e293b' },
      { id: `e_${Date.now()}_2`, type: 'text', x: 14, y: 50, w: 72, h: 14, text: 'Подзаголовок и имя докладчика', fontSize: 18, align: 'center', color: '#64748b' },
    ],
  },
  {
    id: 'title_content',
    name: 'Заголовок и объект',
    build: () => [
      { id: `e_${Date.now()}_1`, type: 'text', x: 6, y: 7, w: 88, h: 12, text: 'Заголовок слайда', fontSize: 30, bold: true, color: '#1e293b' },
      { id: `e_${Date.now()}_2`, type: 'text', x: 6, y: 24, w: 88, h: 64, text: '• Первый ключевой пункт\n• Второй важный тезис\n• Третий вывод презентации', fontSize: 20, color: '#334155' },
    ],
  },
  {
    id: 'two_content',
    name: 'Два объекта',
    build: () => [
      { id: `e_${Date.now()}_1`, type: 'text', x: 6, y: 7, w: 88, h: 12, text: 'Сравнение двух подходов', fontSize: 28, bold: true, color: '#1e293b' },
      { id: `e_${Date.now()}_2`, type: 'shape', shape: 'rounded', x: 6, y: 24, w: 42, h: 64, text: 'Левая колонка\n• Преимущество 1\n• Преимущество 2', fontSize: 16, bgColor: '#EFF6FF', color: '#1e293b' },
      { id: `e_${Date.now()}_3`, type: 'shape', shape: 'rounded', x: 52, y: 24, w: 42, h: 64, text: 'Правая колонка\n• Преимущество 1\n• Преимущество 2', fontSize: 16, bgColor: '#FFF7ED', color: '#1e293b' },
    ],
  },
  {
    id: 'section',
    name: 'Заголовок раздела',
    build: () => [
      { id: `e_${Date.now()}_1`, type: 'shape', shape: 'rect', x: 6, y: 38, w: 8, h: 2, bgColor: '#B7472A', text: '' },
      { id: `e_${Date.now()}_2`, type: 'text', x: 6, y: 42, w: 88, h: 18, text: 'Раздел 2 · Ключевые результаты', fontSize: 36, bold: true, color: '#1e293b' },
    ],
  },
  {
    id: 'blank',
    name: 'Пустой слайд',
    build: () => [],
  },
];

const SHAPES: { kind: SlideShapeKind; label: string }[] = [
  { kind: 'rect', label: 'Прямоугольник' },
  { kind: 'rounded', label: 'Скруглённый' },
  { kind: 'circle', label: 'Овал / Круг' },
  { kind: 'triangle', label: 'Треугольник' },
  { kind: 'diamond', label: 'Ромб' },
  { kind: 'arrow_right', label: 'Стрелка →' },
  { kind: 'arrow_left', label: 'Стрелка ←' },
  { kind: 'arrow_up', label: 'Стрелка ↑' },
  { kind: 'arrow_down', label: 'Стрелка ↓' },
  { kind: 'star', label: 'Звезда' },
  { kind: 'hexagon', label: 'Шестиугольник' },
  { kind: 'callout', label: 'Выноска' },
  { kind: 'banner', label: 'Лента' },
  { kind: 'badge', label: 'Бейдж' },
  { kind: 'line', label: 'Линия' },
];

const TRANSITIONS: { id: SlideTransitionKind; label: string }[] = [
  { id: 'none', label: 'Нет' },
  { id: 'morph', label: 'Трансформация' },
  { id: 'fade', label: 'Выцветание' },
  { id: 'push', label: 'Сдвиг' },
  { id: 'wipe', label: 'Панорама' },
  { id: 'slide', label: 'Наплыв' },
  { id: 'zoom', label: 'Масштаб' },
  { id: 'flip', label: 'Переворот' },
  { id: 'blinds', label: 'Шторки' },
  { id: 'flash', label: 'Вспышка' },
];

const ANIMATIONS: { id: SlideAnimKind; label: string }[] = [
  { id: 'none', label: 'Нет' },
  { id: 'appear', label: 'Возникновение' },
  { id: 'fade_in', label: 'Выцветание' },
  { id: 'fly_left', label: 'Вылет слева' },
  { id: 'fly_right', label: 'Вылет справа' },
  { id: 'fly_up', label: 'Вылет снизу' },
  { id: 'fly_down', label: 'Вылет сверху' },
  { id: 'float_in', label: 'Всплытие' },
  { id: 'zoom_in', label: 'Масштаб' },
  { id: 'bounce', label: 'Отскок' },
  { id: 'pulse', label: 'Пульсация' },
  { id: 'spin', label: 'Вращение' },
  { id: 'sway', label: 'Качание' },
];

function renderShapeClipPath(shape?: SlideShapeKind): React.CSSProperties {
  switch (shape) {
    case 'circle': return { borderRadius: '9999px' };
    case 'rounded': return { borderRadius: '14px' };
    case 'badge': return { borderRadius: '9999px' };
    case 'triangle': return { clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)' };
    case 'diamond': return { clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' };
    case 'arrow_right': return { clipPath: 'polygon(0% 25%, 65% 25%, 65% 0%, 100% 50%, 65% 100%, 65% 75%, 0% 75%)' };
    case 'arrow_left': return { clipPath: 'polygon(35% 0%, 35% 25%, 100% 25%, 100% 75%, 35% 75%, 35% 100%, 0% 50%)' };
    case 'arrow_up': return { clipPath: 'polygon(50% 0%, 100% 35%, 75% 35%, 75% 100%, 25% 100%, 25% 35%, 0% 35%)' };
    case 'arrow_down': return { clipPath: 'polygon(25% 0%, 75% 0%, 75% 65%, 100% 65%, 50% 100%, 0% 65%, 25% 65%)' };
    case 'star': return { clipPath: 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)' };
    case 'hexagon': return { clipPath: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)' };
    case 'callout': return { borderRadius: '14px 14px 14px 2px' };
    case 'banner': return { clipPath: 'polygon(0% 0%, 100% 0%, 92% 50%, 100% 100%, 0% 100%, 8% 50%)' };
    default: return { borderRadius: '4px' };
  }
}

export const LumaPowerPointEditor: React.FC<LumaPowerPointEditorProps> = ({
  officeDark,
  slides,
  activeSlideIdx,
  onChangeActiveSlideIdx,
  onChangeSlides,
  onNotify,
  tellMeCommand,
  onMasterChange,
}) => {
  const slide = slides[activeSlideIdx] || slides[0];
  const [tab, setTab] = useState<PptRibbonTab>('home');
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingElId, setEditingElId] = useState<string | null>(null);
  const [aspect, setAspect] = useState<'16:9' | '4:3'>('16:9');
  const [viewMode, setViewMode] = useState<'normal' | 'sorter'>('normal');
  const [showNotes, setShowNotes] = useState(true);
  const [showGuides, setShowGuides] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [showAnimPane, setShowAnimPane] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [masterModalOpen, setMasterModalOpen] = useState(false);
  const [slideMaster, setSlideMaster] = useState<OfficeSlideMaster>({
    background: '',
    fontFamily: 'Inter, Arial, sans-serif',
    footerText: '',
    showSlideNumbers: false,
  });
  useEffect(() => {
    onMasterChange?.(slideMaster);
  }, [slideMaster, onMasterChange]);
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  const [shapesPickerOpen, setShapesPickerOpen] = useState(false);
  const [animPreviewTick, setAnimPreviewTick] = useState(0);
  const [singlePreviewElId, setSinglePreviewElId] = useState<string | null>(null);
  const [transitionPreviewTick, setTransitionPreviewTick] = useState(0);
  const [undoStack, setUndoStack] = useState<OfficeSlide[][]>([]);

  // Freehand drawing tool state
  const [drawTool, setDrawTool] = useState<'select' | 'pen' | 'highlighter' | 'eraser'>('select');
  const [drawColor, setDrawColor] = useState('#E11D48');
  const [drawWidth, setDrawWidth] = useState(3);
  const drawingActiveRef = useRef<string | null>(null);

  // Slideshow & Presenter Mode (F5)
  const [presenting, setPresenting] = useState(false);
  const [presenterView, setPresenterView] = useState(false);
  const [presentIdx, setPresentIdx] = useState(0);
  const [presentTool, setPresentTool] = useState<'none' | 'laser' | 'pen' | 'highlighter'>('laser');
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const [screenMask, setScreenMask] = useState<'none' | 'black' | 'white'>('none');
  const [presentSec, setPresentSec] = useState(0);

  const editorRoot = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);

  const selectedEl = slide?.elements.find((e) => e.id === selectedElId) || null;

  const pushUndoSnapshot = () => {
    setUndoStack((prev) => {
      const snap = JSON.parse(JSON.stringify(slides)) as OfficeSlide[];
      return [...prev.slice(-24), snap];
    });
  };

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      onChangeSlides(last);
      return prev.slice(0, -1);
    });
  };

  useEffect(() => {
    if (!presenting) {
      setPresentSec(0);
      setScreenMask('none');
      return;
    }
    const timer = window.setInterval(() => setPresentSec((s) => s + 1), 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenting(false);
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setPresentIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setPresentIdx((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'b') setScreenMask((m) => (m === 'black' ? 'none' : 'black'));
      else if (e.key.toLowerCase() === 'w') setScreenMask((m) => (m === 'white' ? 'none' : 'white'));
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [presenting, slides.length]);

  // Editor hotkeys: F5 / Shift+F5 slideshow, Delete selected object, Ctrl+Z Undo
  useEffect(() => {
    if (presenting) return;
    const onEditorKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !editorRoot.current?.contains(target)) return;
      const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === 'F5') {
        e.preventDefault();
        startSlideshow(e.shiftKey ? activeSlideIdx : 0, false);
        return;
      }
      if (inField) return;
      if ((e.ctrlKey || e.metaKey) && ['KeyD', 'KeyM'].includes(e.code)) {
        e.preventDefault();
        if (e.code === 'KeyD') duplicateSlide(activeSlideIdx);
        else addSlideWithLayout(SLIDE_LAYOUTS[1].id);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElId && !editingElId) {
        e.preventDefault();
        updateSlide((s) => ({ ...s, elements: s.elements.filter((x) => x.id !== selectedElId) }));
        setSelectedElId(null);
      }
    };
    window.addEventListener('keydown', onEditorKey);
    return () => window.removeEventListener('keydown', onEditorKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenting, activeSlideIdx, selectedElId, editingElId, slides]);

  useEffect(() => {
    if (!tellMeCommand) return;
    const c = tellMeCommand.cmd;
    if (c === 'play') startSlideshow(0, false);
    if (c === 'shape') { setTab('insert'); setShapesPickerOpen(true); }
    if (c === 'anim') setTab('animations');
    if (c === 'theme') setTab('design');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tellMeCommand]);

  const updateSlide = (updater: (s: OfficeSlide) => OfficeSlide, recordUndo = true) => {
    if (recordUndo) pushUndoSnapshot();
    onChangeSlides(slides.map((s, i) => (i === activeSlideIdx ? updater(s) : s)));
  };

  const updateSelectedEl = (patch: Partial<OfficeSlideElement>, recordUndo = true) => {
    if (!selectedElId) return;
    updateSlide((s) => ({
      ...s,
      elements: s.elements.map((el) => (el.id === selectedElId ? { ...el, ...patch } : el)),
    }), recordUndo);
  };

  const addElement = (el: OfficeSlideElement) => {
    updateSlide((s) => ({ ...s, elements: [...s.elements, el] }));
    setSelectedElId(el.id);
    setDrawTool('select');
  };

  const addSlideWithLayout = (layoutId: string) => {
    const layout = SLIDE_LAYOUTS.find((l) => l.id === layoutId) || SLIDE_LAYOUTS[1];
    const next: OfficeSlide = {
      id: `sl_${Date.now()}`,
      title: `Слайд ${slides.length + 1}`,
      background: slide?.background || '#ffffff',
      transition: slide?.transition || 'fade',
      transitionDuration: 0.5,
      notes: '',
      elements: layout.build(),
    };
    const nextSlides = [...slides];
    nextSlides.splice(activeSlideIdx + 1, 0, next);
    onChangeSlides(nextSlides);
    onChangeActiveSlideIdx(activeSlideIdx + 1);
    setLayoutPickerOpen(false);
    setSelectedElId(null);
  };

  const duplicateSlide = (idx: number) => {
    const src = slides[idx];
    if (!src) return;
    const copy: OfficeSlide = {
      ...src,
      id: `sl_${Date.now()}`,
      title: `${src.title} (копия)`,
      elements: src.elements.map((e, i) => ({ ...e, id: `el_${Date.now()}_${i}` })),
    };
    const next = [...slides];
    next.splice(idx + 1, 0, copy);
    onChangeSlides(next);
    onChangeActiveSlideIdx(idx + 1);
  };

  const deleteSlide = (idx: number) => {
    if (slides.length <= 1) return;
    const next = slides.filter((_, i) => i !== idx);
    onChangeSlides(next);
    onChangeActiveSlideIdx(Math.max(0, Math.min(idx, next.length - 1)));
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeSlides(next);
    onChangeActiveSlideIdx(target);
  };

  const startSlideshow = (startAt: number, withPresenter: boolean) => {
    setPresentIdx(startAt);
    setPresenterView(withPresenter);
    setPresenting(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      if (typeof r.result === 'string') {
        addElement({
          id: `img_${Date.now()}`,
          type: 'image',
          x: 20, y: 18, w: 60, h: 62,
          imageSrc: r.result,
          borderRadius: 10,
        });
        onNotify?.('PowerPoint · Рисунок', `Добавлено фото: ${f.name}`, 'ok');
      }
    };
    r.readAsDataURL(f);
    e.target.value = '';
  };

  // Group / Ungroup helpers
  const groupSelected = () => {
    const ids = selectedIds.size >= 2 ? Array.from(selectedIds) : [];
    if (ids.length < 2) {
      onNotify?.('PowerPoint · Группа', 'Выберите минимум 2 объекта с Shift+клик', 'info');
      return;
    }
    const gid = `grp_${Date.now()}`;
    updateSlide((s) => ({
      ...s,
      elements: s.elements.map((item) => (ids.includes(item.id) ? { ...item, groupId: gid } : item)),
    }));
    onNotify?.('PowerPoint · Группа', `Сгруппировано объектов: ${ids.length}`, 'ok');
  };

  const ungroupSelected = () => {
    const activeGroup = selectedEl?.groupId;
    const ids = new Set<string>(selectedIds);
    if (selectedElId) ids.add(selectedElId);
    if (!activeGroup && ids.size === 0) return;
    updateSlide((s) => ({
      ...s,
      elements: s.elements.map((item) =>
        (activeGroup && item.groupId === activeGroup) || ids.has(item.id)
          ? { ...item, groupId: undefined }
          : item
      ),
    }));
    onNotify?.('PowerPoint · Группа', 'Группа расформирована', 'info');
  };

  // Drag / Resize / Rotate handlers on percentage coordinates
  const startDragEl = (e: React.MouseEvent, el: OfficeSlideElement) => {
    if (drawTool !== 'select' || editingElId === el.id) return;
    e.stopPropagation();

    let nextSel = new Set<string>(selectedIds);
    if (e.shiftKey) {
      if (nextSel.has(el.id)) nextSel.delete(el.id);
      else nextSel.add(el.id);
      setSelectedIds(nextSel);
      setSelectedElId(el.id);
    } else if (el.groupId) {
      nextSel = new Set(slide.elements.filter((x) => x.groupId === el.groupId).map((x) => x.id));
      setSelectedIds(nextSel);
      setSelectedElId(el.id);
    } else if (!nextSel.has(el.id)) {
      nextSel = new Set([el.id]);
      setSelectedIds(nextSel);
      setSelectedElId(el.id);
    } else {
      setSelectedElId(el.id);
    }

    const dragIds = new Set<string>(nextSel);
    dragIds.add(el.id);
    if (el.groupId) {
      slide.elements.filter((x) => x.groupId === el.groupId).forEach((x) => dragIds.add(x.id));
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origPositions = new Map<string, { x: number; y: number }>();
    slide.elements.forEach((item) => {
      if (dragIds.has(item.id)) origPositions.set(item.id, { x: item.x, y: item.y });
    });
    const origX = el.x;
    const origY = el.y;
    let moved = false;
    const onMove = (ev: MouseEvent) => {
      if (!moved) {
        moved = true;
        pushUndoSnapshot();
      }
      let dxPct = ((ev.clientX - startX) / rect.width) * 100;
      let dyPct = ((ev.clientY - startY) / rect.height) * 100;
      let nx = origX + dxPct;
      let ny = origY + dyPct;
      let snapX: number | null = null;
      let snapY: number | null = null;
      for (const target of [0, 50, 100]) {
        if (Math.abs(nx - target) < 1.5) { nx = target; snapX = target; break; }
        if (Math.abs(nx + el.w / 2 - target) < 1.5) { nx = target - el.w / 2; snapX = target; break; }
        if (Math.abs(nx + el.w - target) < 1.5) { nx = target - el.w; snapX = target; break; }
      }
      for (const target of [0, 50, 100]) {
        if (Math.abs(ny - target) < 1.5) { ny = target; snapY = target; break; }
        if (Math.abs(ny + el.h / 2 - target) < 1.5) { ny = target - el.h / 2; snapY = target; break; }
        if (Math.abs(ny + el.h - target) < 1.5) { ny = target - el.h; snapY = target; break; }
      }
      dxPct = nx - origX;
      dyPct = ny - origY;
      setSnapGuides({ x: snapX, y: snapY });
      updateSlide((s) => ({
        ...s,
        elements: s.elements.map((item) => {
          const op = origPositions.get(item.id);
          if (!op) return item;
          return {
            ...item,
            x: Math.max(-10, Math.min(95, op.x + dxPct)),
            y: Math.max(-10, Math.min(95, op.y + dyPct)),
          };
        }),
      }), false);
    };
    const onUp = () => {
      setSnapGuides({ x: null, y: null });
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startRotateEl = (e: React.MouseEvent, el: OfficeSlideElement) => {
    e.stopPropagation();
    const target = (e.currentTarget as HTMLElement).parentElement;
    if (!target) return;
    const r = target.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let rotated = false;
    const onMove = (ev: MouseEvent) => {
      if (!rotated) {
        rotated = true;
        pushUndoSnapshot();
      }
      const deg = Math.round(((Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90 + 360) % 360);
      updateSlide((s) => ({
        ...s,
        elements: s.elements.map((item) => (item.id === el.id ? { ...item, rotate: deg } : item)),
      }), false);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeEl = (e: React.MouseEvent, el: OfficeSlideElement, handle: 'se' | 'sw' | 'ne' | 'nw' | 'e' | 's') => {
    e.stopPropagation();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const { x: ox, y: oy, w: ow, h: oh } = el;
    let resized = false;
    const onMove = (ev: MouseEvent) => {
      if (!resized) {
        resized = true;
        pushUndoSnapshot();
      }
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      let x = ox, y = oy, w = ow, h = oh;
      if (handle.includes('e')) w = Math.max(6, ow + dx);
      if (handle.includes('s')) h = Math.max(5, oh + dy);
      if (handle.includes('w')) { x = ox + dx; w = Math.max(6, ow - dx); }
      if (handle.includes('n')) { y = oy + dy; h = Math.max(5, oh - dy); }
      updateSlide((s) => ({
        ...s,
        elements: s.elements.map((item) => (item.id === el.id ? { ...item, x, y, w, h } : item)),
      }), false);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Freehand slide drawing
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (drawTool === 'select') {
      setSelectedElId(null);
      setSelectedIds(new Set());
      setEditingElId(null);
      return;
    }
    if (drawTool === 'eraser') {
      updateSlide((s) => ({ ...s, drawings: (s.drawings || []).slice(0, -1) }));
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * 1000;
    const py = ((e.clientY - rect.top) / rect.height) * 562;
    const id = `stk_${Date.now()}`;
    drawingActiveRef.current = id;
    updateSlide((s) => ({
      ...s,
      drawings: [
        ...(s.drawings || []),
        {
          id,
          color: drawTool === 'highlighter' ? '#FACC15' : drawColor,
          width: drawTool === 'highlighter' ? 16 : drawWidth * 2,
          opacity: drawTool === 'highlighter' ? 0.42 : 1,
          points: [{ x: px, y: py }],
        },
      ],
    }));
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (!drawingActiveRef.current) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * 1000;
    const py = ((e.clientY - rect.top) / rect.height) * 562;
    const sid = drawingActiveRef.current;
    updateSlide((s) => ({
      ...s,
      drawings: (s.drawings || []).map((st) => (st.id === sid ? { ...st, points: [...st.points, { x: px, y: py }] } : st)),
    }), false);
  };

  // Element renderer (reused in Main Canvas, Thumbnails, and Fullscreen Slideshow!)
  const renderElementBody = (el: OfficeSlideElement, interactive: boolean) => {
    if (el.type === 'image') {
      return (
        <img
          src={el.imageSrc}
          alt=""
          draggable={false}
          style={{ borderRadius: el.borderRadius ?? 8 }}
          className="w-full h-full object-cover pointer-events-none"
        />
      );
    }

    if (el.type === 'table') {
      const rows = el.rows || [['Заголовок 1', 'Заголовок 2'], ['Данные 1', 'Данные 2']];
      return (
        <table className="w-full h-full border-collapse text-xs" style={{ color: el.color || '#0f172a' }}>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    contentEditable={interactive}
                    suppressContentEditableWarning
                    onBlur={(ev) => {
                      if (!interactive) return;
                      const nextRows = rows.map((r, rIdx) => r.map((v, cIdx) => (rIdx === ri && cIdx === ci ? ev.currentTarget.textContent || '' : v)));
                      updateSlide((s) => ({ ...s, elements: s.elements.map((x) => (x.id === el.id ? { ...x, rows: nextRows } : x)) }));
                    }}
                    style={{
                      backgroundColor: ri === 0 ? PPT_ORANGE : ri % 2 === 0 ? '#FFF7ED' : '#ffffff',
                      color: ri === 0 ? '#ffffff' : '#0f172a',
                    }}
                    className="border border-slate-300 px-2 py-1 font-medium outline-none"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if (el.type === 'smartart') {
      const items = el.smartArtItems || ['Шаг 1', 'Шаг 2', 'Шаг 3', 'Шаг 4'];
      const layout = el.smartArtLayout || 'process';
      return (
        <div
          className={`w-full h-full flex items-center justify-center gap-2 p-2 ${
            layout === 'hierarchy' || layout === 'pyramid' ? 'flex-col' : layout === 'matrix' ? 'grid grid-cols-2' : 'flex-row'
          }`}
        >
          {items.map((txt, idx) => (
            <React.Fragment key={idx}>
              <div
                style={{
                  backgroundColor: el.bgColor || PPT_ORANGE,
                  color: el.color || '#ffffff',
                  width: layout === 'pyramid' ? `${45 + idx * 18}%` : undefined,
                }}
                className="flex-1 min-w-0 h-full max-h-24 rounded-xl px-2.5 py-2 flex items-center justify-center text-center font-bold text-xs shadow-md"
              >
                {txt}
              </div>
              {layout === 'process' && idx < items.length - 1 && <ArrowRight className="w-4 h-4 shrink-0 text-[#B7472A]" />}
            </React.Fragment>
          ))}
        </div>
      );
    }

    if (el.type === 'chart') {
      const data = el.chartData || [{ label: 'Q1', value: 30 }, { label: 'Q2', value: 55 }, { label: 'Q3', value: 42 }, { label: 'Q4', value: 80 }];
      const maxV = Math.max(1, ...data.map((d) => d.value));
      const palette = ['#B7472A', '#185ABD', '#107C41', '#F59E0B', '#7C3AED'];
      return (
        <div className="w-full h-full rounded-xl p-3 flex flex-col border border-black/10" style={{ backgroundColor: el.bgColor || '#f8fafc', color: el.color || '#0f172a' }}>
          <div className="text-xs font-bold mb-2 text-center">{el.chartTitle || 'Диаграмма'}</div>
          <div className="flex-1 flex items-end gap-2.5 pt-2">
            {data.map((d, i) => (
              <div key={i} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-mono font-bold">{d.value}</span>
                <div className="w-full flex-1 flex items-end">
                  <div className="w-full rounded-t-md" style={{ height: `${Math.max(10, (d.value / maxV) * 100)}%`, backgroundColor: palette[i % palette.length] }} />
                </div>
                <span className="text-[10px] font-semibold truncate">{d.label}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // Text, Shape, WordArt
    const isShape = el.type === 'shape';
    const isWordArt = el.type === 'wordart';
    const shapeStyle = isShape ? renderShapeClipPath(el.shape) : undefined;

    return (
      <div
        style={{
          ...shapeStyle,
          backgroundColor: isShape ? (el.bgColor || '#B7472A') : el.bgColor || 'transparent',
          border: el.borderColor ? `${el.borderWidth || 2}px solid ${el.borderColor}` : undefined,
          color: el.color || '#1e293b',
          fontSize: `clamp(9px, ${((el.fontSize || 20) / 8.8).toFixed(3)}cqw, ${Math.round((el.fontSize || 20) * 1.5)}px)`,
          fontFamily: el.fontFamily || 'Calibri, Segoe UI, sans-serif',
          fontWeight: el.bold || isWordArt ? 800 : 400,
          fontStyle: el.italic ? 'italic' : undefined,
          textDecoration: el.underline ? 'underline' : undefined,
          textAlign: el.align || (isShape || isWordArt ? 'center' : 'left'),
          textShadow: isWordArt || el.textShadow ? '0 3px 12px rgba(0,0,0,0.35)' : undefined,
          boxShadow: el.shadow ? '0 10px 26px rgba(0,0,0,0.28)' : undefined,
        }}
        className={`w-full h-full flex flex-col justify-center px-2.5 py-1.5 whitespace-pre-wrap leading-snug overflow-hidden ${
          isWordArt ? 'tracking-tight uppercase' : ''
        }`}
      >
        {interactive && editingElId === el.id ? (
          <textarea
            autoFocus
            value={el.text || ''}
            onChange={(ev) => updateSelectedEl({ text: ev.target.value })}
            onBlur={() => setEditingElId(null)}
            onClick={(ev) => ev.stopPropagation()}
            style={{ textAlign: el.align || 'left', color: el.color || '#1e293b' }}
            className="w-full h-full bg-transparent outline-none resize-none"
          />
        ) : (
          <span>{el.text}</span>
        )}
      </div>
    );
  };

  const ribbonBg = officeDark ? 'bg-[#252526] border-white/10 text-zinc-100' : 'bg-[#F3F2F1] border-[#D1D1D1] text-[#242424]';
  const tabBarBg = officeDark ? 'bg-[#1E1E1E] border-white/10' : 'bg-white border-[#E1DFDD]';

  const TABS: { id: PptRibbonTab; label: string }[] = [
    { id: 'home', label: 'Главная' },
    { id: 'insert', label: 'Вставка' },
    { id: 'draw', label: 'Рисование' },
    { id: 'design', label: 'Конструктор' },
    { id: 'transitions', label: 'Переходы' },
    { id: 'animations', label: 'Анимации' },
    { id: 'slideshow', label: 'Слайд-шоу' },
    { id: 'view', label: 'Вид' },
  ];

  const renderSlideCanvas = (targetSlide: OfficeSlide, interactive: boolean, slideKeySuffix = '') => {
    const playTransition = !interactive || transitionPreviewTick > 0;
    const transitionStyle = playTransition
      ? getSlideTransitionStyle(targetSlide.transition, targetSlide.transitionDuration || 0.55)
      : {};
    const slideAnimKey = interactive
      ? `edit_${targetSlide.id}_tr${transitionPreviewTick}`
      : `show_${targetSlide.id}_${slideKeySuffix}`;

    return (
      <div
        key={slideAnimKey}
        ref={interactive ? canvasRef : undefined}
        onMouseDown={interactive ? handleCanvasMouseDown : undefined}
        onMouseMove={interactive ? handleCanvasMouseMove : undefined}
        onMouseUp={() => { drawingActiveRef.current = null; }}
        style={{
          background: targetSlide.background,
          aspectRatio: aspect === '16:9' ? '16 / 9' : '4 / 3',
          cursor: interactive && drawTool !== 'select' ? 'crosshair' : 'default',
          ...transitionStyle,
        }}
        className="relative h-full max-h-[518px] max-w-full shadow-[0_12px_40px_rgba(0,0,0,0.28)] rounded-[3px] overflow-hidden select-none"
      >
        <div style={{ containerType: 'inline-size' }} className="absolute inset-0">
        {/* Alignment Guides */}
        {interactive && showGuides && (
          <div className="pointer-events-none absolute inset-0 z-10">
            <div className="absolute inset-y-0 left-1/2 w-px border-l border-dashed border-[#B7472A]/50" />
            <div className="absolute inset-x-0 top-1/2 h-px border-t border-dashed border-[#B7472A]/50" />
          </div>
        )}
        {/* Live Magnetic Snap Guides */}
        {interactive && snapGuides.x !== null && (
          <div
            style={{ left: `${snapGuides.x}%` }}
            className="pointer-events-none absolute inset-y-0 w-px bg-rose-500 z-40 shadow-[0_0_4px_rgba(244,63,94,0.8)]"
          />
        )}
        {interactive && snapGuides.y !== null && (
          <div
            style={{ top: `${snapGuides.y}%` }}
            className="pointer-events-none absolute inset-x-0 h-px bg-rose-500 z-40 shadow-[0_0_4px_rgba(244,63,94,0.8)]"
          />
        )}

        {/* Slide Elements */}
        {targetSlide.elements.map((el) => {
          const isSel = interactive && el.id === selectedElId;
          const isMultiSel = interactive && selectedIds.has(el.id);
          const hasAnim = Boolean(el.anim && el.anim !== 'none');
          const shouldAnimate =
            hasAnim &&
            (!interactive ||
              (animPreviewTick > 0 && (!singlePreviewElId || singlePreviewElId === el.id)));
          const orderIdx = Math.max(1, el.animOrder || 1);
          const delaySec =
            singlePreviewElId === el.id
              ? 0
              : Math.max(0, (el.animDelay ?? (orderIdx - 1) * 0.32));
          const innerAnimStyle = shouldAnimate ? getElementAnimStyle(el.anim, delaySec) : {};
          const innerAnimKey = shouldAnimate
            ? `${el.id}_anim_${interactive ? animPreviewTick : slideKeySuffix}`
            : `${el.id}_static`;

          return (
            <div
              key={el.id}
              onMouseDown={(e) => interactive && startDragEl(e, el)}
              onDoubleClick={(e) => {
                if (!interactive) return;
                e.stopPropagation();
                setSelectedElId(el.id);
                if (el.type === 'text' || el.type === 'shape' || el.type === 'wordart') setEditingElId(el.id);
              }}
              style={{
                left: `${el.x}%`,
                top: `${el.y}%`,
                width: `${el.w}%`,
                height: `${el.h}%`,
                opacity: el.opacity ?? 1,
                fontFamily: slideMaster.fontFamily || undefined,
                transform: el.rotate ? `rotate(${el.rotate}deg)` : undefined,
              }}
              className={`absolute ${interactive ? 'cursor-move' : ''} ${
                isSel ? 'ring-2 ring-[#B7472A] z-20' : isMultiSel ? 'ring-2 ring-sky-500 ring-dashed z-20' : 'z-10'
              }`}
            >
              {/* Separate inner wrapper keeps @keyframes transform independent of outer rotate() */}
              <div key={innerAnimKey} style={innerAnimStyle} className="w-full h-full">
                {renderElementBody(el, interactive)}
              </div>

              {/* Animation order badge when on Animations tab */}
              {interactive && tab === 'animations' && hasAnim && (
                <span className="absolute -top-2.5 -left-2.5 w-5 h-5 rounded-full bg-[#B7472A] text-white text-[10px] font-bold flex items-center justify-center shadow z-30">
                  {orderIdx}
                </span>
              )}

              {/* Rotate Handle + 6 Resize Handles like real MS PowerPoint */}
              {isSel && (
                <>
                  <span
                    title="Повернуть объект"
                    onMouseDown={(ev) => startRotateEl(ev, el)}
                    className="absolute -top-6 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[#B7472A] border-2 border-white shadow flex items-center justify-center text-white cursor-grab z-30"
                  >
                    <RotateCw className="w-2.5 h-2.5" />
                  </span>
                  <span className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 w-px h-2 bg-[#B7472A] z-20" />
                  {(['nw', 'ne', 'sw', 'se', 'e', 's'] as const).map((h) => {
                    const posCls =
                      h === 'nw' ? '-top-1.5 -left-1.5 cursor-nwse-resize' :
                      h === 'ne' ? '-top-1.5 -right-1.5 cursor-nesw-resize' :
                      h === 'sw' ? '-bottom-1.5 -left-1.5 cursor-nesw-resize' :
                      h === 'se' ? '-bottom-1.5 -right-1.5 cursor-nwse-resize' :
                      h === 'e' ? 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' :
                      '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize';
                    return (
                      <span
                        key={h}
                        onMouseDown={(ev) => startResizeEl(ev, el, h)}
                        className={`absolute w-2.5 h-2.5 rounded-full bg-white border-2 border-[#B7472A] shadow z-30 ${posCls}`}
                      />
                    );
                  })}
                </>
              )}
            </div>
          );
        })}

        {/* Slide Master Footer / Slide Number Overlay */}
        {(slideMaster.footerText || slideMaster.showSlideNumbers) && (
          <div className="pointer-events-none absolute bottom-1.5 inset-x-4 flex items-center justify-between text-[10px] opacity-70 z-10" style={{ fontFamily: slideMaster.fontFamily || undefined }}>
            <span>{slideMaster.footerText || ''}</span>
            {slideMaster.showSlideNumbers && (
              <span className="font-mono">{Math.max(1, slides.findIndex((s) => s.id === targetSlide.id) + 1)} / {slides.length}</span>
            )}
          </div>
        )}

        {/* Freehand Vector Drawings Layer */}
        {(targetSlide.drawings || []).length > 0 && (
          <svg viewBox="0 0 1000 562" className="pointer-events-none absolute inset-0 w-full h-full z-[25]">
            {targetSlide.drawings!.map((st) => (
              <polyline
                key={st.id}
                fill="none"
                stroke={st.color}
                strokeWidth={st.width}
                strokeOpacity={st.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={st.points.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            ))}
          </svg>
        )}
        </div>
      </div>
    );
  };

  const renderMiniSlide = (sl: OfficeSlide) => (
    <div
      className="relative w-full h-full overflow-hidden pointer-events-none select-none"
      style={{ background: sl.background, fontFamily: slideMaster.fontFamily || undefined }}
    >
      {sl.elements.map((el) => (
        <div
          key={el.id}
          style={{
            position: 'absolute',
            left: `${el.x}%`,
            top: `${el.y}%`,
            width: `${el.w}%`,
            height: `${el.h}%`,
            opacity: el.opacity ?? 1,
            transform: el.rotate ? `rotate(${el.rotate}deg)` : undefined,
            overflow: 'hidden',
          }}
        >
          {el.type === 'image' && el.imageSrc ? (
            <img src={el.imageSrc} alt="" className="w-full h-full object-cover" />
          ) : el.type === 'table' ? (
            <div className="w-full h-full grid gap-[1px] bg-slate-300" style={{ gridTemplateRows: `repeat(${(el.rows || [['']]).length}, 1fr)` }}>
              {(el.rows || [['']]).slice(0, 5).map((r, ri) => (
                <div key={ri} className="w-full h-full" style={{ background: ri === 0 ? PPT_ORANGE : ri % 2 === 0 ? '#FFF7ED' : '#fff' }} />
              ))}
            </div>
          ) : el.type === 'chart' ? (
            <div className="w-full h-full bg-white/95 rounded-[2px] flex items-end gap-[2px] p-[2px]">
              {(el.chartData || [{ label: '1', value: 40 }, { label: '2', value: 75 }, { label: '3', value: 55 }]).slice(0, 6).map((d, di) => (
                <div key={di} className="flex-1 rounded-t-[1px]" style={{ height: `${Math.max(15, d.value)}%`, background: ['#B7472A', '#185ABD', '#107C41', '#F59E0B'][di % 4] }} />
              ))}
            </div>
          ) : el.type === 'smartart' ? (
            <div className="w-full h-full flex items-center gap-[2px]">
              {(el.smartArtItems || ['1', '2', '3']).slice(0, 4).map((_, si) => (
                <div key={si} className="flex-1 h-2/3 rounded-[2px]" style={{ background: el.bgColor || PPT_ORANGE }} />
              ))}
            </div>
          ) : (
            <div
              style={{
                ...(el.type === 'shape' ? renderShapeClipPath(el.shape) : undefined),
                background: el.type === 'shape' ? (el.bgColor || PPT_ORANGE) : el.bgColor || 'transparent',
                color: el.color || '#1e293b',
                fontSize: `${Math.max(3, (el.fontSize || 18) * 0.22)}px`,
                fontWeight: el.bold || el.type === 'wordart' ? 800 : 400,
                textAlign: el.align || (el.type === 'shape' || el.type === 'wordart' ? 'center' : 'left'),
                lineHeight: 1.15,
              }}
              className="w-full h-full flex items-center justify-center px-[2px] truncate"
            >
              {(el.text || '').slice(0, 60)}
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const exportSlidePNG = () => {
    const W = 1920, H = aspect === '16:9' ? 1080 : 1440;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    if (slide.background.startsWith('linear-gradient')) {
      const cols = slide.background.match(/#[0-9a-f]{3,8}|rgba?\([^)]+\)/gi) || ['#1e293b', '#0f172a'];
      const g = ctx.createLinearGradient(0, 0, W, H);
      cols.forEach((c, i) => g.addColorStop(cols.length > 1 ? i / (cols.length - 1) : 0, c));
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = slide.background || '#ffffff';
    }
    ctx.fillRect(0, 0, W, H);

    for (const el of slide.elements) {
      const x = (el.x / 100) * W;
      const y = (el.y / 100) * H;
      const w = (el.w / 100) * W;
      const h = (el.h / 100) * H;
      ctx.save();
      ctx.globalAlpha = el.opacity ?? 1;
      if (el.rotate) {
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate((el.rotate * Math.PI) / 180);
        ctx.translate(-(x + w / 2), -(y + h / 2));
      }
      if (el.type === 'shape') {
        ctx.fillStyle = el.bgColor || PPT_ORANGE;
        ctx.beginPath();
        if (el.shape === 'circle') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        else if (el.shape === 'diamond') {
          ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h / 2); ctx.lineTo(x + w / 2, y + h); ctx.lineTo(x, y + h / 2); ctx.closePath();
        } else if (el.shape === 'triangle') {
          ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
        } else ctx.rect(x, y, w, h);
        ctx.fill();
        if (el.borderColor) {
          ctx.strokeStyle = el.borderColor;
          ctx.lineWidth = (el.borderWidth || 2) * 2;
          ctx.stroke();
        }
      } else if (el.type === 'table' && el.rows?.length) {
        const rh = h / el.rows.length;
        el.rows.forEach((row, ri) => {
          const cw = w / Math.max(1, row.length);
          row.forEach((cell, ci) => {
            ctx.fillStyle = ri === 0 ? PPT_ORANGE : ri % 2 === 0 ? '#FFF7ED' : '#ffffff';
            ctx.fillRect(x + ci * cw, y + ri * rh, cw, rh);
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + ci * cw, y + ri * rh, cw, rh);
            ctx.fillStyle = ri === 0 ? '#ffffff' : '#0f172a';
            ctx.font = `${ri === 0 ? 'bold ' : ''}28px Arial, sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(cell), x + ci * cw + 14, y + ri * rh + rh / 2, cw - 20);
          });
        });
      } else if (el.type === 'chart' && el.chartData?.length) {
        ctx.fillStyle = el.bgColor || '#f8fafc';
        ctx.fillRect(x, y, w, h);
        const maxV = Math.max(1, ...el.chartData.map((d) => d.value));
        const bw = (w - 80) / el.chartData.length;
        const pal = ['#B7472A', '#185ABD', '#107C41', '#F59E0B', '#7C3AED'];
        el.chartData.forEach((d, di) => {
          const bh = (d.value / maxV) * (h - 140);
          ctx.fillStyle = pal[di % pal.length];
          ctx.fillRect(x + 40 + di * bw + bw * 0.15, y + h - 60 - bh, bw * 0.7, bh);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 26px Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(d.label, x + 40 + di * bw + bw / 2, y + h - 26);
        });
      } else if (el.bgColor && el.bgColor !== 'transparent') {
        ctx.fillStyle = el.bgColor;
        ctx.fillRect(x, y, w, h);
      }
      if (el.text && el.type !== 'table' && el.type !== 'chart') {
        const fs = Math.round((el.fontSize || 20) * 2.1);
        ctx.fillStyle = el.color || '#1e293b';
        ctx.font = `${el.italic ? 'italic ' : ''}${el.bold || el.type === 'wordart' ? 'bold ' : ''}${fs}px ${el.fontFamily || 'Arial, sans-serif'}`;
        ctx.textAlign = el.align || (el.type === 'shape' || el.type === 'wordart' ? 'center' : 'left');
        ctx.textBaseline = 'middle';
        const tx = ctx.textAlign === 'center' ? x + w / 2 : ctx.textAlign === 'right' ? x + w - 20 : x + 20;
        const lines = el.text.split('\n');
        lines.forEach((ln, li) => {
          ctx.fillText(ln, tx, y + h / 2 + (li - (lines.length - 1) / 2) * fs * 1.2, w - 32);
        });
      }
      ctx.restore();
    }

    if (slideMaster.footerText || slideMaster.showSlideNumbers) {
      ctx.fillStyle = '#64748b';
      ctx.font = '24px Arial, sans-serif';
      if (slideMaster.footerText) {
        ctx.textAlign = 'left';
        ctx.fillText(slideMaster.footerText, 48, H - 30);
      }
      if (slideMaster.showSlideNumbers) {
        ctx.textAlign = 'right';
        ctx.fillText(`${activeSlideIdx + 1} / ${slides.length}`, W - 48, H - 30);
      }
    }

    const url = cv.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(slide.title || `slide_${activeSlideIdx + 1}`).replace(/[^\wа-яА-ЯёЁ-]+/g, '_')}.png`;
    a.click();
    onNotify?.('PowerPoint · Экспорт', 'Слайд сохранён в PNG (1920×1080)', 'ok');
  };

  return (
    <div ref={editorRoot} tabIndex={-1} className="flex flex-col flex-1 min-h-0 select-none">
      <style>{PPT_KEYFRAMES_CSS}</style>
      <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

      {/* AUTHENTIC MS POWERPOINT RIBBON TABS */}
      <div className={`flex items-center gap-0.5 px-3 pt-1 border-b text-xs overflow-x-auto ${tabBarBg}`}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTab(t.id); if (t.id !== 'draw') setDrawTool('select'); }}
              className={`px-3 py-1.5 rounded-t-md font-medium transition cursor-pointer relative whitespace-nowrap ${
                active
                  ? officeDark
                    ? 'bg-[#252526] text-[#FB923C] font-bold'
                    : 'bg-[#F3F2F1] text-[#B7472A] font-bold'
                  : officeDark
                  ? 'text-zinc-300 hover:bg-white/5'
                  : 'text-[#323130] hover:bg-[#F3F2F1]'
              }`}
            >
              {t.label}
              {active && <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-[#B7472A]" />}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => startSlideshow(activeSlideIdx, false)}
          className="ml-auto my-1 px-3 py-1 rounded bg-[#B7472A] hover:brightness-110 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <Play className="w-3 h-3" /> Показ (F5)
        </button>
      </div>

      {/* AUTHENTIC MS POWERPOINT RIBBON GROUPS */}
      <div className={`flex items-stretch overflow-x-auto border-b px-1.5 py-0.5 ${ribbonBg}`}>
        {tab === 'home' && (
          <>
            <RibbonGroup label="Отмена и Слайды" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Undo2 className="w-5 h-5 text-sky-600" />}
                label="Отменить"
                disabled={undoStack.length === 0}
                accent={PPT_ORANGE}
                isDark={officeDark}
                onClick={handleUndo}
              />
              <RibbonBigBtn icon={<Plus className="w-5 h-5 text-[#B7472A]" />} label="Создать слайд" accent={PPT_ORANGE} isDark={officeDark} onClick={() => setLayoutPickerOpen((v) => !v)} />
              <div className="flex flex-col gap-0.5">
                <RibbonSmallBtn icon={<Layout className="w-3.5 h-3.5" />} label="Макеты" active={layoutPickerOpen} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setLayoutPickerOpen((v) => !v)} />
                <RibbonSmallBtn icon={<Copy className="w-3.5 h-3.5" />} label="Дублировать" isDark={officeDark} onClick={() => duplicateSlide(activeSlideIdx)} />
                <RibbonSmallBtn icon={<Trash2 className="w-3.5 h-3.5 text-rose-500" />} label="Удалить" disabled={slides.length <= 1} isDark={officeDark} onClick={() => deleteSlide(activeSlideIdx)} />
              </div>
            </RibbonGroup>

            <RibbonGroup label="Шрифт (выделенный объект)" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <select
                    disabled={!selectedEl}
                    value={selectedEl?.fontSize || 20}
                    onChange={(e) => updateSelectedEl({ fontSize: Number(e.target.value) })}
                    className={`h-6 px-1 rounded border text-[11px] w-16 outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                  >
                    {[12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 60].map((s) => <option key={s} value={s}>{s} pt</option>)}
                  </select>
                  <RibbonSmallBtn icon={<Bold className="w-3.5 h-3.5" />} disabled={!selectedEl} active={selectedEl?.bold} accent={PPT_ORANGE} isDark={officeDark} onClick={() => updateSelectedEl({ bold: !selectedEl?.bold })} />
                  <RibbonSmallBtn icon={<Italic className="w-3.5 h-3.5" />} disabled={!selectedEl} active={selectedEl?.italic} accent={PPT_ORANGE} isDark={officeDark} onClick={() => updateSelectedEl({ italic: !selectedEl?.italic })} />
                  <RibbonSmallBtn icon={<Underline className="w-3.5 h-3.5" />} disabled={!selectedEl} active={selectedEl?.underline} accent={PPT_ORANGE} isDark={officeDark} onClick={() => updateSelectedEl({ underline: !selectedEl?.underline })} />
                </div>
                <div className="flex items-center gap-1">
                  <RibbonSmallBtn icon={<AlignLeft className="w-3.5 h-3.5" />} disabled={!selectedEl} active={selectedEl?.align === 'left'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => updateSelectedEl({ align: 'left' })} />
                  <RibbonSmallBtn icon={<AlignCenter className="w-3.5 h-3.5" />} disabled={!selectedEl} active={selectedEl?.align === 'center'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => updateSelectedEl({ align: 'center' })} />
                  <RibbonSmallBtn icon={<AlignRight className="w-3.5 h-3.5" />} disabled={!selectedEl} active={selectedEl?.align === 'right'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => updateSelectedEl({ align: 'right' })} />
                  <div className="h-4 w-px bg-zinc-400/30 mx-0.5" />
                  {['#ffffff', '#0f172a', '#B7472A', '#185ABD', '#107C41', '#F59E0B'].map((c) => (
                    <button key={c} type="button" disabled={!selectedEl} onClick={() => updateSelectedEl({ color: c })} className="w-3.5 h-3.5 rounded-full border border-black/25 cursor-pointer disabled:opacity-40" style={{ backgroundColor: c }} title="Цвет текста" />
                  ))}
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Рисование и Упорядочить" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Type className="w-5 h-5 text-[#B7472A]" />}
                label="Надпись"
                isDark={officeDark}
                onClick={() => addElement({ id: `tx_${Date.now()}`, type: 'text', x: 15, y: 35, w: 70, h: 16, text: 'Дважды кликните для ввода текста', fontSize: 22, color: '#1e293b' })}
              />
              <RibbonBigBtn icon={<Square className="w-5 h-5 text-sky-600" />} label="Фигуры ▾" active={shapesPickerOpen} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setShapesPickerOpen((v) => !v)} />
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-0.5">
                  <span className="text-[9px] opacity-65">Заливка:</span>
                  {['transparent', '#B7472A', '#185ABD', '#107C41', '#F59E0B', '#EFF6FF'].map((c) => (
                    <button key={c} type="button" disabled={!selectedEl} onClick={() => updateSelectedEl({ bgColor: c })} className="w-3.5 h-3.5 rounded-xs border border-black/25 cursor-pointer" style={{ backgroundColor: c === 'transparent' ? '#e2e8f0' : c }} />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <RibbonSmallBtn
                    icon={<RotateCw className="w-3 h-3" />}
                    label="+15°"
                    disabled={!selectedEl}
                    isDark={officeDark}
                    onClick={() => updateSelectedEl({ rotate: ((selectedEl?.rotate || 0) + 15) % 360 })}
                  />
                  <RibbonSmallBtn
                    icon={<Copy className="w-3 h-3" />}
                    label="Копия"
                    disabled={!selectedEl}
                    isDark={officeDark}
                    onClick={() => selectedEl && addElement({ ...selectedEl, id: `el_${Date.now()}`, x: Math.min(82, selectedEl.x + 4), y: Math.min(82, selectedEl.y + 4) })}
                  />
                  <RibbonSmallBtn
                    icon={<Layers className="w-3 h-3 text-[#B7472A]" />}
                    label="Сгруппировать"
                    disabled={selectedIds.size < 2}
                    isDark={officeDark}
                    onClick={groupSelected}
                  />
                  <RibbonSmallBtn
                    icon={<Layers className="w-3 h-3 opacity-70" />}
                    label="Разгруппировать"
                    disabled={!selectedEl?.groupId}
                    isDark={officeDark}
                    onClick={ungroupSelected}
                  />
                  <RibbonSmallBtn
                    icon={<Trash2 className="w-3 h-3 text-rose-500" />}
                    label="Удалить"
                    disabled={!selectedEl}
                    isDark={officeDark}
                    onClick={() => {
                      updateSlide((s) => ({ ...s, elements: s.elements.filter((x) => x.id !== selectedElId) }));
                      setSelectedElId(null);
                    }}
                  />
                </div>
              </div>
            </RibbonGroup>
          </>
        )}

        {tab === 'insert' && (
          <>
            <RibbonGroup label="Иллюстрации" isDark={officeDark}>
              <RibbonBigBtn icon={<ImageIcon className="w-5 h-5 text-emerald-600" />} label="Рисунок с ПК" isDark={officeDark} onClick={() => imgInputRef.current?.click()} />
              <RibbonBigBtn icon={<Square className="w-5 h-5 text-[#B7472A]" />} label="Фигуры (15+)" active={shapesPickerOpen} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setShapesPickerOpen((v) => !v)} />
              <RibbonBigBtn
                icon={<Layers className="w-5 h-5 text-indigo-500" />}
                label="SmartArt"
                isDark={officeDark}
                onClick={() =>
                  addElement({
                    id: `sa_${Date.now()}`, type: 'smartart', smartArtLayout: 'process',
                    x: 8, y: 32, w: 84, h: 32, smartArtItems: ['Идея', 'План', 'Реализация', 'Результат'], bgColor: PPT_ORANGE, color: '#ffffff',
                  })
                }
              />
              <RibbonBigBtn
                icon={<BarChart3 className="w-5 h-5 text-sky-600" />}
                label="Диаграмма"
                isDark={officeDark}
                onClick={() =>
                  addElement({
                    id: `ch_${Date.now()}`, type: 'chart', chartType: 'bar', chartTitle: 'Показатели',
                    x: 15, y: 20, w: 60, h: 62,
                    chartData: [{ label: '2023', value: 35 }, { label: '2024', value: 52 }, { label: '2025', value: 74 }, { label: '2026', value: 96 }],
                  })
                }
              />
            </RibbonGroup>

            <RibbonGroup label="Таблицы и Текст" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Table2 className="w-5 h-5 text-[#B7472A]" />}
                label="Таблица 3×3"
                isDark={officeDark}
                onClick={() =>
                  addElement({
                    id: `tb_${Date.now()}`, type: 'table', x: 15, y: 26, w: 70, h: 44,
                    rows: [['Параметр', 'План', 'Факт'], ['Скорость', '100%', '135%'], ['Качество', '95%', '99%']],
                  })
                }
              />
              <RibbonBigBtn
                icon={<Type className="w-5 h-5" />}
                label="Надпись"
                isDark={officeDark}
                onClick={() => addElement({ id: `tx_${Date.now()}`, type: 'text', x: 15, y: 40, w: 70, h: 16, text: 'Новая надпись', fontSize: 24, color: '#1e293b' })}
              />
              <RibbonBigBtn
                icon={<Sparkles className="w-5 h-5 text-amber-500" />}
                label="WordArt"
                isDark={officeDark}
                onClick={() => addElement({ id: `wa_${Date.now()}`, type: 'wordart', x: 12, y: 34, w: 76, h: 20, text: 'ЭФФЕКТНЫЙ ЗАГОЛОВОК', fontSize: 42, bold: true, align: 'center', color: PPT_ORANGE })}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'draw' && (
          <RibbonGroup label="Инструменты рисования прямо на слайде" isDark={officeDark}>
            <RibbonBigBtn icon={<Square className="w-4 h-4" />} label="Курсор" active={drawTool === 'select'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setDrawTool('select')} />
            <RibbonBigBtn icon={<PenTool className="w-5 h-5 text-rose-500" />} label="Перо" active={drawTool === 'pen'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setDrawTool('pen')} />
            <RibbonBigBtn icon={<Highlighter className="w-5 h-5 text-amber-400" />} label="Маркер" active={drawTool === 'highlighter'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setDrawTool('highlighter')} />
            <RibbonBigBtn icon={<Eraser className="w-5 h-5" />} label="Ластик" active={drawTool === 'eraser'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setDrawTool('eraser')} />
            <div className="flex flex-col gap-1 px-2">
              <div className="flex items-center gap-1">
                {['#E11D48', '#185ABD', '#107C41', '#F59E0B', '#0f172a', '#ffffff'].map((c) => (
                  <button key={c} type="button" onClick={() => { setDrawColor(c); setDrawTool('pen'); }} className={`w-4 h-4 rounded-full border cursor-pointer ${drawColor === c ? 'ring-2 ring-[#B7472A]' : 'border-black/25'}`} style={{ backgroundColor: c }} />
                ))}
              </div>
              <div className="flex items-center gap-1 text-[10px]">
                <span>Толщина:</span>
                <input type="range" min={1} max={10} value={drawWidth} onChange={(e) => setDrawWidth(Number(e.target.value))} className="w-20" />
                <button type="button" onClick={() => updateSlide((s) => ({ ...s, drawings: [] }))} className="text-rose-500 font-bold ml-1 cursor-pointer">Очистить</button>
              </div>
            </div>
          </RibbonGroup>
        )}

        {tab === 'design' && (
          <>
            <RibbonGroup label="Темы оформления (12 тем)" isDark={officeDark}>
              <div className="flex items-center gap-1.5">
                {SLIDE_THEMES.map((th) => (
                  <button
                    key={th.name}
                    type="button"
                    onClick={() => {
                      updateSlide((s) => ({
                        ...s,
                        background: th.bg,
                        elements: s.elements.map((el) => (el.type === 'text' ? { ...el, color: th.text } : el)),
                      }));
                      onNotify?.('PowerPoint · Тема', `Применена тема «${th.name}»`, 'ok');
                    }}
                    style={{ background: th.bg, color: th.text }}
                    className="w-20 h-[52px] rounded border border-black/20 p-1.5 flex flex-col justify-between text-left cursor-pointer hover:scale-105 transition shrink-0"
                  >
                    <span className="text-[11px] font-black leading-none" style={{ color: th.accent }}>Aa</span>
                    <span className="text-[8px] truncate opacity-90">{th.name}</span>
                  </button>
                ))}
              </div>
            </RibbonGroup>
            <RibbonGroup label="Размер слайда" isDark={officeDark}>
              <RibbonBigBtn icon={<span className="font-mono font-bold text-xs">16:9</span>} label="Широкий" active={aspect === '16:9'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setAspect('16:9')} />
              <RibbonBigBtn icon={<span className="font-mono font-bold text-xs">4:3</span>} label="Стандарт" active={aspect === '4:3'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setAspect('4:3')} />
            </RibbonGroup>
            <RibbonGroup label="Образец" isDark={officeDark}>
              <RibbonBigBtn icon={<Layout className="w-5 h-5 text-[#B7472A]" />} label="Образец слайдов" active={masterModalOpen} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setMasterModalOpen(true)} />
            </RibbonGroup>
          </>
        )}

        {tab === 'transitions' && (
          <>
            <RibbonGroup label="Просмотр" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Play className="w-5 h-5 text-emerald-600" />}
                label="Просмотр"
                isDark={officeDark}
                onClick={() => setTransitionPreviewTick((v) => v + 1)}
              />
            </RibbonGroup>
            <RibbonGroup label="Переход к этому слайду (10 эффектов)" isDark={officeDark}>
              <div className="flex items-center gap-1">
                {TRANSITIONS.map((trItem) => (
                  <RibbonBigBtn
                    key={trItem.id}
                    icon={<Sparkles className="w-4 h-4 text-[#B7472A]" />}
                    label={trItem.label}
                    active={slide.transition === trItem.id}
                    accent={PPT_ORANGE}
                    isDark={officeDark}
                    onClick={() => {
                      updateSlide((s) => ({ ...s, transition: trItem.id }));
                      setTransitionPreviewTick((v) => v + 1);
                    }}
                  />
                ))}
              </div>
            </RibbonGroup>
            <RibbonGroup label="Время" isDark={officeDark}>
              <div className="flex flex-col gap-1 px-1">
                <label className="text-[10px] opacity-75">Длит. (сек):</label>
                <select
                  value={slide.transitionDuration || 0.55}
                  onChange={(e) => {
                    updateSlide((s) => ({ ...s, transitionDuration: Number(e.target.value) }));
                    setTransitionPreviewTick((v) => v + 1);
                  }}
                  className={`h-6 px-1.5 rounded border text-[11px] outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                >
                  {[0.3, 0.55, 0.8, 1.2, 1.6].map((d) => <option key={d} value={d}>{d} с</option>)}
                </select>
              </div>
              <RibbonBigBtn
                icon={<Copy className="w-4 h-4" />}
                label="Ко всем слайдам"
                isDark={officeDark}
                onClick={() => {
                  pushUndoSnapshot();
                  onChangeSlides(slides.map((s) => ({ ...s, transition: slide.transition, transitionDuration: slide.transitionDuration })));
                  onNotify?.('Переходы', 'Переход применён ко всем слайдам', 'ok');
                }}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'animations' && (
          <>
            <RibbonGroup label="Просмотр" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Play className="w-5 h-5 text-emerald-600" />}
                label="Воспроизвести"
                isDark={officeDark}
                onClick={() => {
                  setSinglePreviewElId(null);
                  setAnimPreviewTick((v) => v + 1);
                }}
              />
            </RibbonGroup>
            <RibbonGroup label={selectedEl ? 'Анимация выделенного объекта (12 эффектов)' : 'Кликните объект на слайде для анимации'} isDark={officeDark}>
              {ANIMATIONS.map((an) => (
                <RibbonBigBtn
                  key={an.id}
                  icon={<Star className="w-4 h-4 text-emerald-500" />}
                  label={an.label}
                  disabled={!selectedEl}
                  active={selectedEl?.anim === an.id}
                  accent={PPT_ORANGE}
                  isDark={officeDark}
                  onClick={() => {
                    if (!selectedEl) return;
                    const maxOrder = slide.elements.reduce((acc, x) => Math.max(acc, x.anim && x.anim !== 'none' ? (x.animOrder || 1) : 0), 0);
                    const nextOrder = an.id === 'none' ? undefined : (selectedEl.animOrder || maxOrder + 1);
                    updateSelectedEl({ anim: an.id, animOrder: nextOrder });
                    setSinglePreviewElId(selectedEl.id);
                    setAnimPreviewTick((v) => v + 1);
                  }}
                />
              ))}
            </RibbonGroup>
            <RibbonGroup label="Порядок показа" isDark={officeDark}>
              <div className="flex flex-col gap-1 px-1">
                <div className="flex items-center gap-1 text-[10px]">
                  <span className="opacity-70">Порядок:</span>
                  <select
                    disabled={!selectedEl || !selectedEl.anim || selectedEl.anim === 'none'}
                    value={selectedEl?.animOrder || 1}
                    onChange={(e) => {
                      updateSelectedEl({ animOrder: Number(e.target.value) });
                      setSinglePreviewElId(null);
                      setAnimPreviewTick((v) => v + 1);
                    }}
                    className={`h-5 px-1 rounded border text-[10px] outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>#{n}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-1 text-[10px]">
                  <span className="opacity-70">Задержка:</span>
                  <select
                    disabled={!selectedEl || !selectedEl.anim || selectedEl.anim === 'none'}
                    value={selectedEl?.animDelay ?? 0}
                    onChange={(e) => {
                      updateSelectedEl({ animDelay: Number(e.target.value) });
                      setSinglePreviewElId(null);
                      setAnimPreviewTick((v) => v + 1);
                    }}
                    className={`h-5 px-1 rounded border text-[10px] outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                  >
                    {[0, 0.25, 0.5, 0.8, 1.2, 1.8].map((d) => <option key={d} value={d}>{d} с</option>)}
                  </select>
                </div>
              </div>
              <RibbonBigBtn
                icon={<Layers className="w-5 h-5 text-[#B7472A]" />}
                label="Область анимации"
                active={showAnimPane}
                accent={PPT_ORANGE}
                isDark={officeDark}
                onClick={() => setShowAnimPane((v) => !v)}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'slideshow' && (
          <RibbonGroup label="Начать показ слайдов и экспорт" isDark={officeDark}>
            <RibbonBigBtn icon={<Play className="w-5 h-5 text-[#B7472A]" />} label="С начала (F5)" isDark={officeDark} onClick={() => startSlideshow(0, false)} />
            <RibbonBigBtn icon={<Maximize2 className="w-5 h-5 text-sky-600" />} label="С текущего" isDark={officeDark} onClick={() => startSlideshow(activeSlideIdx, false)} />
            <RibbonBigBtn icon={<MessageSquare className="w-5 h-5 text-indigo-500" />} label="Режим докладчика" isDark={officeDark} onClick={() => startSlideshow(activeSlideIdx, true)} />
            <RibbonBigBtn icon={<ImageIcon className="w-5 h-5 text-emerald-600" />} label="Сохранить слайд (PNG)" isDark={officeDark} onClick={exportSlidePNG} />
          </RibbonGroup>
        )}

        {tab === 'view' && (
          <RibbonGroup label="Режимы просмотра презентации" isDark={officeDark}>
            <RibbonBigBtn icon={<Layout className="w-5 h-5 text-[#B7472A]" />} label="Обычный" active={viewMode === 'normal'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setViewMode('normal')} />
            <RibbonBigBtn icon={<Grid className="w-5 h-5 text-sky-600" />} label="Сортировщик" active={viewMode === 'sorter'} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setViewMode('sorter')} />
            <RibbonBigBtn icon={<MessageSquare className="w-5 h-5" />} label="Заметки" active={showNotes} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setShowNotes((v) => !v)} />
            <RibbonBigBtn icon={<Circle className="w-5 h-5" />} label="Направляющие" active={showGuides} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setShowGuides((v) => !v)} />
            <RibbonBigBtn icon={<Sparkles className="w-5 h-5 text-amber-500" />} label="Инспектор" active={showInspector} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setShowInspector((v) => !v)} />
            <RibbonBigBtn icon={<Layout className="w-5 h-5 text-[#B7472A]" />} label="Образец слайдов" active={masterModalOpen} accent={PPT_ORANGE} isDark={officeDark} onClick={() => setMasterModalOpen(true)} />
          </RibbonGroup>
        )}
      </div>

      {/* INLINE QUICK EDITOR FOR SELECTED SMARTART OR CHART ELEMENT */}
      {selectedEl && selectedEl.type === 'smartart' && (
        <div className={`px-4 py-1.5 border-b flex flex-wrap items-center gap-2 text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-[#FFF7ED] border-[#FED7AA] text-slate-900'}`}>
          <span className="font-bold text-[#B7472A]">SmartArt:</span>
          <select
            value={selectedEl.smartArtLayout || 'process'}
            onChange={(e) => updateSelectedEl({ smartArtLayout: e.target.value as OfficeSlideElement['smartArtLayout'] })}
            className={`px-2 py-0.5 rounded border text-xs outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          >
            <option value="process">Процесс →</option>
            <option value="hierarchy">Список / Иерархия</option>
            <option value="matrix">Матрица 2×2</option>
            <option value="pyramid">Пирамида</option>
          </select>
          <span className="opacity-70">Пункты (через «;»):</span>
          <input
            value={(selectedEl.smartArtItems || []).join('; ')}
            onChange={(e) =>
              updateSelectedEl({
                smartArtItems: e.target.value.split(';').map((s) => s.trim()).filter(Boolean),
              })
            }
            className={`flex-1 min-w-[200px] px-2 py-0.5 rounded border text-xs outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
        </div>
      )}

      {selectedEl && selectedEl.type === 'chart' && (
        <div className={`px-4 py-1.5 border-b flex flex-wrap items-center gap-2 text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-[#EFF6FF] border-[#BFDBFE] text-slate-900'}`}>
          <span className="font-bold text-sky-600">Диаграмма:</span>
          <input
            value={selectedEl.chartTitle || ''}
            onChange={(e) => updateSelectedEl({ chartTitle: e.target.value })}
            placeholder="Заголовок..."
            className={`w-36 px-2 py-0.5 rounded border text-xs outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
          <span className="opacity-70">Данные («Метка:Число» через «;»):</span>
          <input
            value={(selectedEl.chartData || []).map((d) => `${d.label}:${d.value}`).join('; ')}
            onChange={(e) => {
              const parsed = e.target.value
                .split(';')
                .map((p) => p.trim())
                .filter(Boolean)
                .map((p) => {
                  const [lbl, valStr] = p.split(':');
                  const num = Number((valStr || '0').trim().replace(',', '.'));
                  return { label: (lbl || '').trim() || 'Item', value: Number.isNaN(num) ? 0 : num };
                });
              if (parsed.length > 0) updateSelectedEl({ chartData: parsed });
            }}
            className={`flex-1 min-w-[220px] px-2 py-0.5 rounded border font-mono text-xs outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
        </div>
      )}

      {/* SLIDE LAYOUTS PICKER POPOVER */}
      {layoutPickerOpen && (
        <div className={`px-4 py-2.5 border-b flex flex-wrap items-center gap-2 text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-white' : 'bg-white border-[#D1D1D1]'}`}>
          <span className="font-bold text-[#B7472A] mr-2">Выберите макет нового слайда:</span>
          {SLIDE_LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => addSlideWithLayout(l.id)}
              className={`px-3 py-1.5 rounded border font-semibold cursor-pointer ${officeDark ? 'border-white/15 hover:bg-white/10' : 'border-zinc-300 hover:bg-[#FFF7ED] hover:border-[#B7472A]'}`}
            >
              {l.name}
            </button>
          ))}
          <button type="button" onClick={() => setLayoutPickerOpen(false)} className="ml-auto cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* SHAPES GALLERY POPOVER */}
      {shapesPickerOpen && (
        <div className={`px-4 py-2.5 border-b flex flex-wrap items-center gap-1.5 text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-white' : 'bg-white border-[#D1D1D1]'}`}>
          <span className="font-bold text-[#B7472A] mr-2">Фигуры:</span>
          {SHAPES.map((sh) => (
            <button
              key={sh.kind}
              type="button"
              onClick={() => {
                addElement({
                  id: `sh_${Date.now()}`, type: 'shape', shape: sh.kind,
                  x: 34, y: 34, w: 28, h: sh.kind === 'line' ? 2 : 24,
                  text: sh.kind === 'line' ? '' : sh.label, fontSize: 14, bold: true, color: '#ffffff', bgColor: PPT_ORANGE,
                });
                setShapesPickerOpen(false);
              }}
              className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${officeDark ? 'border-white/15 hover:bg-white/10' : 'border-zinc-300 hover:bg-[#FFF7ED]'}`}
            >
              {sh.label}
            </button>
          ))}
          <button type="button" onClick={() => setShapesPickerOpen(false)} className="ml-auto cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* MAIN POWERPOINT WORKSPACE: Left Slide Thumbnails + Center 16:9 Stage + Notes + Right Inspector OR Slide Sorter Grid */}
      {viewMode === 'sorter' ? (
        <div className={`flex-1 overflow-auto p-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 ${officeDark ? 'bg-[#161618]' : 'bg-[#E6E6E6]'}`}>
          {slides.map((sl, idx) => (
            <div
              key={sl.id}
              onClick={() => { onChangeActiveSlideIdx(idx); setViewMode('normal'); }}
              className={`rounded-lg border-2 p-2 cursor-pointer transition space-y-1.5 ${
                idx === activeSlideIdx ? 'border-[#B7472A] bg-[#B7472A]/10' : officeDark ? 'border-white/10 bg-[#252526]' : 'border-zinc-300 bg-white'
              }`}
            >
              <div className="aspect-video w-full rounded overflow-hidden pointer-events-none border border-black/10">
                {renderMiniSlide(sl)}
              </div>
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="truncate">{idx + 1}. {sl.title}</span>
                <span className="text-[9px] opacity-60 uppercase">{sl.transition}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`flex-1 min-h-0 flex overflow-hidden ${officeDark ? 'bg-[#161618]' : 'bg-[#E6E6E6]'}`}>
          {/* Left Numbered Slide Thumbnails Rail */}
          <div className={`w-48 shrink-0 border-r p-2.5 overflow-y-auto space-y-2.5 ${officeDark ? 'bg-[#1E1E1E] border-white/10' : 'bg-[#F3F2F1] border-[#D1D1D1]'}`}>
            {slides.map((sl, idx) => {
              const active = idx === activeSlideIdx;
              return (
                <div key={sl.id} className="group flex items-start gap-1.5">
                  <span className={`text-[10px] font-mono w-4 text-right pt-1 ${active ? 'text-[#B7472A] font-bold' : 'opacity-60'}`}>{idx + 1}</span>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div
                      onClick={() => { onChangeActiveSlideIdx(idx); setSelectedElId(null); }}
                      className={`aspect-video w-full rounded border-2 overflow-hidden cursor-pointer transition ${
                        active ? 'border-[#B7472A] ring-2 ring-[#B7472A]/30 shadow' : 'border-black/15 hover:border-[#B7472A]/60'
                      }`}
                    >
                      {renderMiniSlide(sl)}
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 flex items-center justify-end gap-1 transition">
                      <button type="button" onClick={() => moveSlide(idx, -1)} className="p-0.5 rounded hover:bg-black/10 cursor-pointer" title="Выше"><ArrowUp className="w-3 h-3" /></button>
                      <button type="button" onClick={() => moveSlide(idx, 1)} className="p-0.5 rounded hover:bg-black/10 cursor-pointer" title="Ниже"><ArrowDown className="w-3 h-3" /></button>
                      <button type="button" onClick={() => duplicateSlide(idx)} className="p-0.5 rounded hover:bg-black/10 cursor-pointer" title="Дублировать"><Copy className="w-3 h-3" /></button>
                      <button type="button" onClick={() => deleteSlide(idx)} className="p-0.5 rounded hover:bg-rose-500/20 text-rose-500 cursor-pointer" title="Удалить"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => addSlideWithLayout('title_content')}
              className="w-full py-2 rounded-lg border border-dashed border-[#B7472A]/50 text-[#B7472A] text-xs font-bold hover:bg-[#B7472A]/10 cursor-pointer"
            >
              + Новый слайд
            </button>
          </div>

          {/* Center Slide Canvas + Animation Timeline Drawer + Collapsible Speaker Notes */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-4">
              {renderSlideCanvas(slide, true)}
            </div>

            {showAnimPane && (() => {
              const animEls = slide.elements
                .filter((el) => el.anim && el.anim !== 'none')
                .sort((a, b) => (a.animOrder || 1) - (b.animOrder || 1));
              const maxEnd = Math.max(2, ...animEls.map((e) => (e.animDelay ?? 0) + 0.8));
              return (
                <div
                  data-testid="ppt-animation-timeline"
                  className={`h-32 shrink-0 border-t px-3 py-1.5 flex flex-col gap-1 text-[11px] ${
                    officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-200' : 'bg-[#FFF7ED] border-[#FED7AA] text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#B7472A]">Область анимации ({animEls.length})</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => { setSinglePreviewElId(null); setAnimPreviewTick((v) => v + 1); }}
                        className="px-2 py-0.5 rounded bg-[#B7472A] text-white font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" /> Воспроизвести все
                      </button>
                      <button type="button" onClick={() => setShowAnimPane(false)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto space-y-1">
                    {animEls.length === 0 ? (
                      <div className="opacity-65 py-2">Выберите объект на слайде и задайте анимацию на вкладке «Анимации».</div>
                    ) : animEls.map((el, ai) => {
                      const d = el.animDelay ?? 0;
                      const leftPct = Math.min(82, (d / maxEnd) * 100);
                      const widthPct = Math.max(12, (0.7 / maxEnd) * 100);
                      return (
                        <div key={el.id} className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#B7472A] text-white text-[10px] font-bold flex items-center justify-center shrink-0">{ai + 1}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedElId(el.id)}
                            className="w-28 truncate text-left font-medium hover:underline cursor-pointer shrink-0"
                          >
                            {el.text?.slice(0, 18) || el.type}
                          </button>
                          <div className="flex-1 h-4 rounded bg-black/10 relative overflow-hidden">
                            <div
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className="absolute inset-y-0.5 rounded bg-gradient-to-r from-[#B7472A] to-amber-500 text-white text-[9px] font-mono flex items-center justify-center truncate px-1"
                            >
                              {el.anim}
                            </div>
                          </div>
                          <select
                            value={d}
                            onChange={(e) => {
                              const nextD = Number(e.target.value);
                              updateSlide((s) => ({ ...s, elements: s.elements.map((x) => (x.id === el.id ? { ...x, animDelay: nextD } : x)) }));
                            }}
                            className="h-5 px-1 rounded border border-zinc-300 bg-white text-slate-900 text-[10px]"
                          >
                            {[0, 0.25, 0.5, 0.8, 1.2, 1.8].map((v) => <option key={v} value={v}>{v}с</option>)}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (ai === 0) return;
                              const prev = animEls[ai - 1];
                              const prevOrd = prev.animOrder || ai;
                              const curOrd = el.animOrder || ai + 1;
                              updateSlide((s) => ({
                                ...s,
                                elements: s.elements.map((x) =>
                                  x.id === el.id ? { ...x, animOrder: Math.max(1, prevOrd) } : x.id === prev.id ? { ...x, animOrder: Math.max(2, curOrd) } : x,
                                ),
                              }));
                            }}
                            className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            title="Раньше"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (ai >= animEls.length - 1) return;
                              const nxt = animEls[ai + 1];
                              const nxtOrd = nxt.animOrder || ai + 2;
                              const curOrd = el.animOrder || ai + 1;
                              updateSlide((s) => ({
                                ...s,
                                elements: s.elements.map((x) =>
                                  x.id === el.id ? { ...x, animOrder: nxtOrd } : x.id === nxt.id ? { ...x, animOrder: curOrd } : x,
                                ),
                              }));
                            }}
                            className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            title="Позже"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {showNotes && (
              <div className={`h-16 shrink-0 border-t px-4 py-1.5 flex flex-col ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-200' : 'bg-white border-[#D1D1D1] text-slate-800'}`}>
                <span className="text-[10px] font-bold uppercase opacity-60 mb-1">Заметки к слайду {activeSlideIdx + 1}</span>
                <textarea
                  value={slide.notes}
                  onChange={(e) => updateSlide((s) => ({ ...s, notes: e.target.value }))}
                  placeholder="Нажмите, чтобы добавить заметки докладчика для режима показа..."
                  className="flex-1 bg-transparent outline-none resize-none text-xs"
                />
              </div>
            )}
          </div>

          {/* Collapsible Right Properties Inspector (Формат объекта) */}
          {showInspector && (
            <div
              data-testid="ppt-inspector"
              className={`w-60 shrink-0 border-l p-3 overflow-y-auto space-y-3 text-xs ${
                officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-[#F3F2F1] border-[#D1D1D1] text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-[#B7472A]">
                <span>Формат объекта</span>
                <button type="button" onClick={() => setShowInspector(false)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
              </div>
              {!selectedEl ? (
                <div className="text-[11px] opacity-65">Кликните по элементу на слайде, чтобы настроить позицию, размер, цвет и порядок слоёв.</div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-[10px] font-mono uppercase opacity-60">Тип: {selectedEl.type}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([
                      ['X %', 'x'], ['Y %', 'y'], ['W %', 'w'], ['H %', 'h'],
                    ] as const).map(([lbl, key]) => (
                      <label key={key} className="flex flex-col gap-0.5 text-[10px]">
                        <span className="opacity-70">{lbl}</span>
                        <input
                          type="number"
                          value={Math.round(selectedEl[key])}
                          onChange={(e) => updateSelectedEl({ [key]: Number(e.target.value) })}
                          className={`px-1.5 py-1 rounded border font-mono text-[11px] outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                        />
                      </label>
                    ))}
                  </div>
                  <label className="flex flex-col gap-0.5 text-[10px]">
                    <span className="flex justify-between"><span className="opacity-70">Поворот</span><span className="font-mono">{Math.round(selectedEl.rotate || 0)}°</span></span>
                    <input type="range" min={-180} max={180} value={selectedEl.rotate || 0} onChange={(e) => updateSelectedEl({ rotate: Number(e.target.value) }, false)} className="accent-[#B7472A]" />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px]">
                    <span className="flex justify-between"><span className="opacity-70">Прозрачность</span><span className="font-mono">{Math.round((selectedEl.opacity ?? 1) * 100)}%</span></span>
                    <input type="range" min={0.1} max={1} step={0.05} value={selectedEl.opacity ?? 1} onChange={(e) => updateSelectedEl({ opacity: Number(e.target.value) }, false)} className="accent-[#B7472A]" />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10px]">
                      <span className="opacity-70">Заливка</span>
                      <input type="color" value={selectedEl.bgColor?.startsWith('#') ? selectedEl.bgColor : '#B7472A'} onChange={(e) => updateSelectedEl({ bgColor: e.target.value })} className="w-full h-7 rounded border cursor-pointer" />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px]">
                      <span className="opacity-70">Рамка</span>
                      <input type="color" value={selectedEl.borderColor?.startsWith('#') ? selectedEl.borderColor : '#334155'} onChange={(e) => updateSelectedEl({ borderColor: e.target.value, borderWidth: selectedEl.borderWidth || 2 })} className="w-full h-7 rounded border cursor-pointer" />
                    </label>
                  </div>
                  <label className="flex flex-col gap-0.5 text-[10px]">
                    <span className="opacity-70">Толщина рамки: {selectedEl.borderWidth || 0} px</span>
                    <input type="range" min={0} max={10} value={selectedEl.borderWidth || 0} onChange={(e) => updateSelectedEl({ borderWidth: Number(e.target.value) }, false)} className="accent-[#B7472A]" />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-current/10">
                    <button
                      type="button"
                      onClick={() => updateSlide((s) => {
                        const rest = s.elements.filter((x) => x.id !== selectedEl.id);
                        return { ...s, elements: [...rest, selectedEl] };
                      })}
                      className="py-1 rounded border border-zinc-400/50 hover:bg-black/5 cursor-pointer text-[11px]"
                    >
                      Вперёд
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSlide((s) => {
                        const rest = s.elements.filter((x) => x.id !== selectedEl.id);
                        return { ...s, elements: [selectedEl, ...rest] };
                      })}
                      className="py-1 rounded border border-zinc-400/50 hover:bg-black/5 cursor-pointer text-[11px]"
                    >
                      Назад
                    </button>
                    <button
                      type="button"
                      onClick={() => addElement({ ...selectedEl, id: `el_${Date.now()}`, x: Math.min(82, selectedEl.x + 4), y: Math.min(82, selectedEl.y + 4) })}
                      className="py-1 rounded border border-zinc-400/50 hover:bg-black/5 cursor-pointer text-[11px]"
                    >
                      Копия
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSlide((s) => ({ ...s, elements: s.elements.filter((x) => x.id !== selectedEl.id) }));
                        setSelectedElId(null);
                      }}
                      className="py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer text-[11px]"
                    >
                      Удалить
                    </button>
                  </div>

                  {selectedEl.type === 'table' && (
                    <div className="pt-2 border-t border-current/10 space-y-1.5">
                      <div className="font-bold text-[10px] text-[#B7472A]">Таблица</div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const rows = selectedEl.rows || [['A', 'B']];
                            const cols = rows[0]?.length || 2;
                            updateSelectedEl({ rows: [...rows, Array(cols).fill('—')] });
                          }}
                          className="py-1 rounded border border-zinc-400/50 cursor-pointer text-[10px]"
                        >
                          + Строка
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rows = selectedEl.rows || [['A', 'B']];
                            updateSelectedEl({ rows: rows.map((r, ri) => [...r, ri === 0 ? `Стлб ${r.length + 1}` : '—']) });
                          }}
                          className="py-1 rounded border border-zinc-400/50 cursor-pointer text-[10px]"
                        >
                          + Столбец
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rows = selectedEl.rows || [];
                            if (rows.length > 1) updateSelectedEl({ rows: rows.slice(0, -1) });
                          }}
                          className="py-1 rounded border border-zinc-400/50 cursor-pointer text-[10px]"
                        >
                          − Строка
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rows = selectedEl.rows || [];
                            if ((rows[0]?.length || 0) > 1) updateSelectedEl({ rows: rows.map((r) => r.slice(0, -1)) });
                          }}
                          className="py-1 rounded border border-zinc-400/50 cursor-pointer text-[10px]"
                        >
                          − Столбец
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedEl.type === 'chart' && (
                    <div className="pt-2 border-t border-current/10 space-y-1">
                      <div className="font-bold text-[10px] text-[#B7472A]">Тип диаграммы</div>
                      <select
                        value={selectedEl.chartType || 'bar'}
                        onChange={(e) => updateSelectedEl({ chartType: e.target.value as OfficeSlideElement['chartType'] })}
                        className={`w-full px-1.5 py-1 rounded border text-[11px] ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                      >
                        <option value="bar">Столбчатая</option>
                        <option value="line">Линейная</option>
                        <option value="pie">Круговая</option>
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AUTHENTIC MS POWERPOINT ORANGE-RED STATUS BAR */}
      <div className="h-6 px-3 bg-[#B7472A] text-white text-[11px] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <span>Слайд {activeSlideIdx + 1} из {slides.length}</span>
          <span className="hidden sm:inline">Переход: {TRANSITIONS.find((t) => t.id === slide.transition)?.label}</span>
          <span className="hidden md:inline">Формат: {aspect}</span>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setShowInspector((v) => !v)} className={`hover:underline cursor-pointer ${showInspector ? 'font-bold underline' : ''}`}>Инспектор</button>
          <button type="button" onClick={() => setShowNotes((v) => !v)} className="hover:underline cursor-pointer">Заметки</button>
          <button type="button" onClick={() => setViewMode(viewMode === 'normal' ? 'sorter' : 'normal')} className="hover:underline cursor-pointer">
            {viewMode === 'normal' ? 'Сортировщик' : 'Обычный'}
          </button>
          <button type="button" onClick={() => startSlideshow(activeSlideIdx, false)} className="font-bold hover:underline cursor-pointer inline-flex items-center gap-1">
            <Play className="w-3 h-3" /> Показ
          </button>
        </div>
      </div>

      {/* SLIDE MASTER MODAL */}
      {masterModalOpen && (
        <div
          className="fixed inset-0 z-[9700] bg-black/45 flex items-center justify-center p-4"
          onClick={() => setMasterModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-xl border shadow-2xl p-4 space-y-3 text-xs ${
              officeDark ? 'bg-[#252526] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between font-bold text-[#B7472A] text-sm">
              <span>Образец слайдов (Slide Master)</span>
              <button type="button" onClick={() => setMasterModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <label className="block space-y-1">
              <span className="font-semibold">Фон всех слайдов:</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={slideMaster.background?.startsWith('#') ? slideMaster.background : '#ffffff'}
                  onChange={(e) => setSlideMaster((m) => ({ ...m, background: e.target.value }))}
                  className="w-8 h-7 rounded border cursor-pointer"
                />
                <input
                  value={slideMaster.background || ''}
                  onChange={(e) => setSlideMaster((m) => ({ ...m, background: e.target.value }))}
                  placeholder="Оставьте пустым, чтобы сохранить фон каждого слайда"
                  className={`flex-1 px-2 py-1 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-slate-50 border-zinc-300'}`}
                />
                {slideMaster.background && (
                  <button
                    type="button"
                    onClick={() => setSlideMaster((m) => ({ ...m, background: '' }))}
                    className={`px-2 py-1 rounded border cursor-pointer text-[11px] ${officeDark ? 'border-white/15 hover:bg-white/10' : 'border-zinc-300 hover:bg-slate-100'}`}
                  >
                    Сброс
                  </button>
                )}
              </div>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Основной шрифт презентации:</span>
              <select
                value={slideMaster.fontFamily || 'Inter, Arial, sans-serif'}
                onChange={(e) => setSlideMaster((m) => ({ ...m, fontFamily: e.target.value }))}
                className={`w-full px-2 py-1.5 rounded border outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-zinc-300'}`}
              >
                <option value="Inter, Arial, sans-serif">Inter / Arial</option>
                <option value="Calibri, Arial, sans-serif">Calibri</option>
                <option value="Georgia, serif">Georgia</option>
                <option value="Times New Roman, serif">Times New Roman</option>
                <option value="JetBrains Mono, monospace">JetBrains Mono</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Общий нижний колонтитул:</span>
              <input
                value={slideMaster.footerText || ''}
                onChange={(e) => setSlideMaster((m) => ({ ...m, footerText: e.target.value }))}
                placeholder="Например: Компания Luma · 2026"
                className={`w-full px-2 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-slate-50 border-zinc-300'}`}
              />
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(slideMaster.showSlideNumbers)}
                onChange={(e) => setSlideMaster((m) => ({ ...m, showSlideNumbers: e.target.checked }))}
              />
              <span>Показывать номера слайдов (1 / N)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-black/10">
              <button
                type="button"
                onClick={() => setMasterModalOpen(false)}
                className={`px-3 py-1.5 rounded border cursor-pointer ${officeDark ? 'border-white/15 hover:bg-white/10' : 'border-zinc-300 hover:bg-slate-100'}`}
              >
                Закрыть
              </button>
              <button
                type="button"
                onClick={() => {
                  pushUndoSnapshot();
                  onChangeSlides(slides.map((sl) => ({
                    ...sl,
                    background: slideMaster.background?.trim() ? slideMaster.background.trim() : sl.background,
                  })));
                  setMasterModalOpen(false);
                  onNotify?.('PowerPoint · Образец', `Образец применён ко всем слайдам (${slides.length})`, 'ok');
                }}
                className="px-3 py-1.5 rounded bg-[#B7472A] hover:bg-[#9c3b22] text-white font-semibold cursor-pointer"
              >
                Применить ко всем слайдам
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN F5 SLIDESHOW & PRESENTER VIEW OVERLAY (Laser Pointer + Blackout + Notes!) */}
      {presenting && (
        <div
          onMouseMove={(e) => setLaserPos({ x: e.clientX, y: e.clientY })}
          className="fixed inset-0 z-[9800] bg-black text-white flex flex-col"
        >
          <div className="flex-1 min-h-0 flex items-center justify-center p-4 gap-4 relative overflow-hidden">
            {screenMask !== 'none' ? (
              <div
                onClick={() => setScreenMask('none')}
                className={`absolute inset-0 z-30 flex items-center justify-center cursor-pointer ${screenMask === 'black' ? 'bg-black text-white/40' : 'bg-white text-black/40'}`}
              >
                <span className="text-xs font-mono">Экран скрыт ({screenMask === 'black' ? 'B' : 'W'}) — кликните для возврата</span>
              </div>
            ) : null}

            <div className={`${presenterView ? 'w-2/3' : 'w-full'} h-full flex items-center justify-center`}>
              {renderSlideCanvas(slides[presentIdx] || slides[0], false, String(presentIdx))}
            </div>

            {presenterView && (
              <div className="w-1/3 h-full bg-zinc-900 rounded-2xl border border-white/10 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between text-xs font-mono text-amber-400">
                  <span>РЕЖИМ ДОКЛАДЧИКА</span>
                  <span>{String(Math.floor(presentSec / 60)).padStart(2, '0')}:{String(presentSec % 60).padStart(2, '0')}</span>
                </div>
                <div className="text-xs opacity-60">Следующий слайд:</div>
                <div className="rounded-lg border border-white/15 p-3 bg-black/40 text-xs">
                  {slides[presentIdx + 1] ? `${presentIdx + 2}. ${slides[presentIdx + 1].title}` : 'Конец презентации'}
                </div>
                <div className="text-xs opacity-60 mt-2">Заметки докладчика:</div>
                <div className="flex-1 overflow-y-auto text-sm leading-relaxed bg-black/30 rounded-xl p-3 border border-white/10">
                  {slides[presentIdx]?.notes || 'Заметок для этого слайда нет.'}
                </div>
              </div>
            )}

            {/* Real-time Red Laser Pointer */}
            {presentTool === 'laser' && laserPos && (
              <div
                style={{ left: laserPos.x - 8, top: laserPos.y - 8 }}
                className="pointer-events-none fixed w-4 h-4 rounded-full bg-rose-500 shadow-[0_0_18px_6px_rgba(244,63,94,0.9)] z-50"
              />
            )}
          </div>

          <div className="h-12 px-5 bg-zinc-950/90 border-t border-white/10 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPresentIdx((i) => Math.max(0, i - 1))} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
              <span className="font-mono px-2">Слайд {presentIdx + 1} / {slides.length}</span>
              <button type="button" onClick={() => setPresentIdx((i) => Math.min(slides.length - 1, i + 1))} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPresentTool(presentTool === 'laser' ? 'none' : 'laser')} className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${presentTool === 'laser' ? 'bg-rose-600 text-white' : 'bg-white/10'}`}>
                Лазерная указка
              </button>
              <button type="button" onClick={() => setPresenterView((v) => !v)} className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${presenterView ? 'bg-[#B7472A] text-white' : 'bg-white/10'}`}>
                Докладчик
              </button>
              <button type="button" onClick={() => setScreenMask(screenMask === 'black' ? 'none' : 'black')} className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer">
                Чёрный экран (B)
              </button>
              <button type="button" onClick={() => setPresenting(false)} className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 font-bold cursor-pointer">
                Завершить (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
