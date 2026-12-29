import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, BookOpen, CheckCheck,
  Clipboard, Columns, Copy, FilePlus, Highlighter, Image as ImageIcon, IndentDecrease,
  IndentIncrease, Italic, Link2, List, ListOrdered, MessageSquare, Minus, Paintbrush,
  Pilcrow, Plus, Printer, Redo2, RemoveFormatting, Scissors, Search, Sigma, Sparkles,
  Strikethrough, Subscript, Superscript, Table2, Type, Underline, Undo2, Volume2, X,
} from 'lucide-react';
import { DocComment, RibbonBigBtn, RibbonGroup, RibbonSmallBtn, WordPageMeta } from './officeTypes';

export type WordRibbonTab = 'home' | 'insert' | 'design' | 'layout' | 'references' | 'review' | 'view';

export interface LumaWordEditorProps {
  officeDark: boolean;
  docHtml: string;
  onChangeDocHtml: (html: string) => void;
  docTitle: string;
  comments: DocComment[];
  onChangeComments: (comments: DocComment[]) => void;
  onPageMetaChange?: (meta: WordPageMeta) => void;
  onNotify?: (title: string, body: string, level?: 'info' | 'ok' | 'warn' | 'danger') => void;
  onExport?: (format: 'docx' | 'pdf' | 'html' | 'md' | 'rtf' | 'txt') => void;
  tellMeCommand?: { cmd: string; seq: number } | null;
}

const WORD_BLUE = '#185ABD';

const FONTS = [
  'Calibri', 'Times New Roman', 'Arial', 'Cambria', 'Georgia', 'Segoe UI',
  'Verdana', 'Trebuchet MS', 'Tahoma', 'Consolas', 'Courier New', 'Comic Sans MS',
];

const FONT_SIZES = [
  { label: '8', px: 11 }, { label: '9', px: 12 }, { label: '10', px: 13 },
  { label: '11', px: 15 }, { label: '12', px: 16 }, { label: '14', px: 19 },
  { label: '16', px: 21 }, { label: '18', px: 24 }, { label: '20', px: 27 },
  { label: '24', px: 32 }, { label: '28', px: 37 }, { label: '36', px: 48 }, { label: '48', px: 64 },
];

const TEXT_COLORS = [
  '#000000', '#185ABD', '#C00000', '#107C41', '#7030A0', '#D97706',
  '#475569', '#0284C7', '#E11D48', '#059669', '#4F46E5', '#ffffff',
];

const HIGHLIGHT_COLORS = ['#FEF08A', '#BBF7D0', '#BAE6FD', '#FBCFE8', '#FED7AA', '#E9D5FF', 'transparent'];

const WORD_STYLES: { name: string; tag: string; sampleCls: string }[] = [
  { name: 'Обычный', tag: 'p', sampleCls: 'text-[11px] font-normal' },
  { name: 'Заголовок 1', tag: 'h1', sampleCls: 'text-[13px] font-bold text-[#185ABD]' },
  { name: 'Заголовок 2', tag: 'h2', sampleCls: 'text-[12px] font-bold text-[#2B579A]' },
  { name: 'Заголовок 3', tag: 'h3', sampleCls: 'text-[11px] font-semibold text-[#1F4E79]' },
  { name: 'Цитата', tag: 'blockquote', sampleCls: 'text-[11px] italic text-slate-600 border-l-2 border-[#185ABD] pl-1' },
  { name: 'Код', tag: 'pre', sampleCls: 'text-[10px] font-mono bg-slate-100 px-1 rounded' },
];

const EQUATIONS = [
  { label: 'Квадратное ур.', html: '<span style="font-family:Cambria,serif;font-style:italic;padding:2px 6px;background:#f1f5f9;border-radius:4px">x = (−b ± √(b² − 4ac)) / 2a</span>&nbsp;' },
  { label: 'Теорема Пифагора', html: '<span style="font-family:Cambria,serif;font-style:italic;padding:2px 6px;background:#f1f5f9;border-radius:4px">a² + b² = c²</span>&nbsp;' },
  { label: 'Сумма ряда', html: '<span style="font-family:Cambria,serif;padding:2px 6px;background:#f1f5f9;border-radius:4px">∑<sub>i=1</sub><sup>n</sup> x<sub>i</sub></span>&nbsp;' },
  { label: 'Интеграл', html: '<span style="font-family:Cambria,serif;padding:2px 6px;background:#f1f5f9;border-radius:4px">∫<sub>a</sub><sup>b</sup> f(x) dx</span>&nbsp;' },
  { label: 'Площадь круга', html: '<span style="font-family:Cambria,serif;font-style:italic;padding:2px 6px;background:#f1f5f9;border-radius:4px">S = π · r²</span>&nbsp;' },
  { label: 'Энергия E=mc²', html: '<span style="font-family:Cambria,serif;font-style:italic;padding:2px 6px;background:#f1f5f9;border-radius:4px">E = mc²</span>&nbsp;' },
  { label: 'Предел', html: '<span style="font-family:Cambria,serif;padding:2px 6px;background:#f1f5f9;border-radius:4px">lim<sub>n→∞</sub> (1 + 1/n)<sup>n</sup> = e</span>&nbsp;' },
  { label: 'Бином Ньютона', html: '<span style="font-family:Cambria,serif;padding:2px 6px;background:#f1f5f9;border-radius:4px">(a + b)<sup>n</sup> = ∑ C<sub>n</sub><sup>k</sup> a<sup>n−k</sup> b<sup>k</sup></span>&nbsp;' },
  { label: 'Дисперсия', html: '<span style="font-family:Cambria,serif;padding:2px 6px;background:#f1f5f9;border-radius:4px">σ² = (1/N) ∑ (x<sub>i</sub> − μ)²</span>&nbsp;' },
  { label: 'Формула Эйлера', html: '<span style="font-family:Cambria,serif;font-style:italic;padding:2px 6px;background:#f1f5f9;border-radius:4px">e<sup>iπ</sup> + 1 = 0</span>&nbsp;' },
];

const WORDART_PRESETS = [
  { id: 'blue3d', name: 'Синий объём', style: 'color:#185ABD;text-shadow:2px 2px 6px rgba(24,90,189,0.38);letter-spacing:0.03em;font-weight:900;font-size:28px' },
  { id: 'indigo', name: 'Индиго', style: 'color:#4F46E5;text-shadow:0 3px 8px rgba(79,70,229,0.35);letter-spacing:0.05em;font-weight:800;font-size:28px' },
  { id: 'emerald', name: 'Изумруд', style: 'color:#047857;text-shadow:1px 2px 0 rgba(4,120,87,0.22);letter-spacing:0.02em;font-weight:900;font-size:28px' },
  { id: 'crimson', name: 'Бордо', style: 'color:#991B1B;text-shadow:2px 2px 4px rgba(153,27,27,0.28);letter-spacing:0.04em;font-weight:900;font-size:28px' },
  { id: 'amber', name: 'Золотой', style: 'color:#B45309;text-shadow:1px 2px 5px rgba(217,119,6,0.4);letter-spacing:0.03em;font-weight:900;font-size:28px' },
  { id: 'outline', name: 'Контур', style: 'color:#0F172A;border-bottom:3px solid #185ABD;display:inline-block;padding-bottom:2px;letter-spacing:0.06em;font-weight:900;font-size:26px' },
];

const TABLE_STYLE_PRESETS = [
  { id: 'blue', label: 'Синяя', hdr: '#185ABD', zebra: '#EFF6FF' },
  { id: 'green', label: 'Зелёная', hdr: '#107C41', zebra: '#ECFDF5' },
  { id: 'orange', label: 'Оранжевая', hdr: '#B7472A', zebra: '#FFF7ED' },
  { id: 'plain', label: 'Строгая', hdr: '#334155', zebra: '#F8FAFC' },
];

const escWordHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const SPECIAL_SYMBOLS = ['©', '®', '™', '§', '°', '±', '×', '÷', '≠', '≈', '≤', '≥', '∞', 'π', '√', '∑', '∫', 'Δ', '€', '₽', '$', '—', '«', '»', '•', '→', '✓', '★'];

const DOC_THEMES = [
  { id: 'office', name: 'Офис (Синий)', accent: '#185ABD', bg: '#ffffff', text: '#111827' },
  { id: 'classic', name: 'Классика (Бордо)', accent: '#991B1B', bg: '#fffefb', text: '#1c1917' },
  { id: 'emerald', name: 'Изумруд', accent: '#047857', bg: '#ffffff', text: '#064e3b' },
  { id: 'slate', name: 'Графит Про', accent: '#334155', bg: '#f8fafc', text: '#0f172a' },
  { id: 'sepia', name: 'Тёплая бумага', accent: '#92400E', bg: '#fefce8', text: '#292524' },
  { id: 'night', name: 'Тёмный лист', accent: '#60A5FA', bg: '#18181b', text: '#f4f4f5' },
];

export const LumaWordEditor: React.FC<LumaWordEditorProps> = ({
  officeDark,
  docHtml,
  onChangeDocHtml,
  docTitle,
  comments,
  onChangeComments,
  onPageMetaChange,
  onNotify,
  onExport,
  tellMeCommand,
}) => {
  const [tab, setTab] = useState<WordRibbonTab>('home');
  const [fontFamily, setFontFamily] = useState('Calibri');
  const [fontSizePx, setFontSizePx] = useState(15);
  const [lineHeight, setLineHeight] = useState(1.5);
  const [columns, setColumns] = useState<1 | 2 | 3>(1);
  const [margins, setMargins] = useState<'normal' | 'narrow' | 'wide'>('normal');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [paperSize, setPaperSize] = useState<'A4' | 'A3' | 'A5' | 'Letter'>('A4');
  const [watermark, setWatermark] = useState('');
  const [pageBg, setPageBg] = useState('#ffffff');
  const [pageText, setPageText] = useState('#111827');
  const [pageBorder, setPageBorder] = useState<'none' | 'thin' | 'double' | 'accent'>('none');
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [showPageNum, setShowPageNum] = useState(true);
  const [showRuler, setShowRuler] = useState(true);
  const [firstIndentPx, setFirstIndentPx] = useState(0);
  const [leftIndentPx, setLeftIndentPx] = useState(0);
  const [showNavPane, setShowNavPane] = useState(true);
  const [showComments, setShowComments] = useState(false);
  const [showRevisions, setShowRevisions] = useState(false);
  const [revTick, setRevTick] = useState(0);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [showNonPrinting, setShowNonPrinting] = useState(false);
  const [readMode, setReadMode] = useState(false);
  const [viewMode, setViewMode] = useState<'print' | 'read' | 'web'>('print');
  const [focusMode, setFocusMode] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [trackChanges, setTrackChanges] = useState(false);
  const [formatPainterStyle, setFormatPainterStyle] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [miniBar, setMiniBar] = useState<{ x: number; y: number } | null>(null);
  const [dictating, setDictating] = useState(false);
  const speechRecRef = useRef<any>(null);

  // Popovers & bars
  const [tableGridOpen, setTableGridOpen] = useState(false);
  const [tableHover, setTableHover] = useState({ r: 3, c: 4 });
  const [symbolsOpen, setSymbolsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [spellIssues, setSpellIssues] = useState<string[] | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [customEq, setCustomEq] = useState('');
  const [activeTableEl, setActiveTableEl] = useState<HTMLTableElement | null>(null);
  const [activeImgEl, setActiveImgEl] = useState<HTMLImageElement | null>(null);
  const [insertModal, setInsertModal] = useState<
    | null
    | { kind: 'wordart'; text: string; preset: string }
    | { kind: 'shape'; text: string; shape: 'pill' | 'callout' | 'banner' | 'badge' | 'quote'; color: string }
    | { kind: 'hyperlink'; text: string; url: string }
    | { kind: 'footnote'; text: string }
    | { kind: 'bibliography'; author: string; title: string; year: string; publisher: string }
    | { kind: 'xref' }
  >(null);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const scrollCanvasRef = useRef<HTMLDivElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const lastExternalHtmlRef = useRef(docHtml);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pageStackRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const footnotesRef = useRef<HTMLDivElement | null>(null);
  const paginatingRef = useRef(false);
  const layoutParamsRef = useRef({
    viewMode: 'print' as 'print' | 'web' | 'read',
    columns: 1,
    zoom: 100,
    effectivePadTop: 64,
    pageHeightPx: 1123,
    pageGapPx: 28,
    pageStridePx: 1151,
  });

  const footnotesList = useMemo(() => {
    const out: string[] = [];
    const re = /data-footnote\s*=\s*"([^"]*)"/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(docHtml)) !== null) {
      const txt = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
      if (txt) out.push(txt);
    }
    return out;
  }, [docHtml]);

  useEffect(() => {
    onPageMetaChange?.({ paperSize, orientation, margins, headerText, footerText, watermark, footnotes: footnotesList });
  }, [paperSize, orientation, margins, headerText, footerText, watermark, footnotesList, onPageMetaChange]);

  const captureSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    } else {
      savedRangeRef.current = null;
    }
  };

  const restoreAndInsertHtml = (html: string) => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (savedRangeRef.current && sel && editorRef.current?.contains(savedRangeRef.current.startContainer)) {
      try {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      } catch {}
    }
    savedRangeRef.current = null;
    try {
      document.execCommand('insertHTML', false, html);
    } catch {
      if (editorRef.current) editorRef.current.innerHTML += html;
    }
    syncFromDom();
  };
  const [measuredContentH, setMeasuredContentH] = useState(1122);
  const [currentPage, setCurrentPage] = useState(1);

  const cleanPaginationHtml = (root: HTMLElement): string => {
    const clone = root.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-luma-pg-spacer]').forEach((node) => {
      const h = node as HTMLElement;
      const orig = h.getAttribute('data-luma-orig-mt') || '';
      h.style.marginTop = orig;
      if (!h.getAttribute('style')?.trim()) h.removeAttribute('style');
      h.removeAttribute('data-luma-pg-spacer');
      h.removeAttribute('data-luma-orig-mt');
    });
    return clone.innerHTML;
  };

  const paginateAndMeasure = () => {
    const el = editorRef.current;
    if (!el || paginatingRef.current) return;
    paginatingRef.current = true;
    try {
      const lp = layoutParamsRef.current;
      const scale = Math.max(0.25, lp.zoom / 100);
      const stack = pageStackRef.current;

      // Reset any previous pagination push-down margins cleanly
      el.querySelectorAll('[data-luma-pg-spacer]').forEach((node) => {
        const h = node as HTMLElement;
        const orig = h.getAttribute('data-luma-orig-mt') || '';
        h.style.marginTop = orig;
        if (!h.getAttribute('style')?.trim()) h.removeAttribute('style');
        h.removeAttribute('data-luma-pg-spacer');
        h.removeAttribute('data-luma-orig-mt');
      });

      const applyPush = (node: HTMLElement, extraPx: number) => {
        if (extraPx <= 0.5) return;
        const curMt = parseFloat(window.getComputedStyle(node).marginTop) || 0;
        if (!node.hasAttribute('data-luma-pg-spacer')) {
          node.setAttribute('data-luma-orig-mt', node.style.marginTop || '');
          node.setAttribute('data-luma-pg-spacer', '1');
        }
        node.style.marginTop = `${Math.round(curMt + extraPx)}px`;
      };

      // Real block-level pagination: push blocks out of footer zones & across page gaps
      if (lp.viewMode !== 'web' && lp.columns === 1 && stack) {
        const blocks: HTMLElement[] =
          el.children.length === 1 && el.firstElementChild?.hasAttribute('data-docx-fidelity')
            ? (Array.from(el.firstElementChild.children) as HTMLElement[])
            : (Array.from(el.children) as HTMLElement[]);

        const footerReservePx = Math.max(54, Math.min(lp.effectivePadTop, 68));
        const usableBodyH = Math.max(200, lp.pageHeightPx - lp.effectivePadTop - footerReservePx);
        const stackTop = stack.getBoundingClientRect().top;
        let prevWasManualBreak = false;
        let prevBreakBottomY = 0;
        const limit = Math.min(blocks.length, 2000);

        for (let i = 0; i < limit; i++) {
          const blk = blocks[i];
          if (!blk || blk.offsetHeight === 0 && !blk.matches('[data-page-break="1"], .luma-word-page-break')) {
            continue;
          }
          let r = blk.getBoundingClientRect();
          let topY = (r.top - stackTop) / scale;
          let botY = (r.bottom - stackTop) / scale;
          let h = botY - topY;

          if (prevWasManualBreak) {
            const breakPage = Math.max(0, Math.floor(prevBreakBottomY / lp.pageStridePx));
            const targetTop = (breakPage + 1) * lp.pageStridePx + lp.effectivePadTop;
            if (topY < targetTop - 1) {
              applyPush(blk, Math.ceil(targetTop - topY));
              r = blk.getBoundingClientRect();
              topY = (r.top - stackTop) / scale;
              botY = (r.bottom - stackTop) / scale;
              h = botY - topY;
            }
          }

          if (blk.matches('[data-page-break="1"], .luma-word-page-break')) {
            prevWasManualBreak = true;
            prevBreakBottomY = botY;
            continue;
          }
          prevWasManualBreak = false;

          const p = Math.max(0, Math.floor(topY / lp.pageStridePx));
          const pageBodyTop = p * lp.pageStridePx + lp.effectivePadTop;
          const pageSafeBottom = p * lp.pageStridePx + lp.pageHeightPx - footerReservePx;
          const nextPageBodyTop = (p + 1) * lp.pageStridePx + lp.effectivePadTop;

          if (p > 0 && topY < pageBodyTop - 1) {
            applyPush(blk, Math.ceil(pageBodyTop - topY));
            r = blk.getBoundingClientRect();
            topY = (r.top - stackTop) / scale;
            botY = (r.bottom - stackTop) / scale;
            h = botY - topY;
          }

          if (topY >= pageSafeBottom - 1) {
            applyPush(blk, Math.ceil(nextPageBodyTop - topY));
          } else if (botY > pageSafeBottom && h <= usableBodyH) {
            applyPush(blk, Math.ceil(nextPageBodyTop - topY));
          }
        }
      }

      // Measure exact rendered bottom relative to stackTop (in unscaled px)
      const prevMinH = el.style.minHeight;
      el.style.minHeight = '0px';
      const stackTop = stack ? stack.getBoundingClientRect().top : el.getBoundingClientRect().top;
      const elRect = el.getBoundingClientRect();
      const editorBottom = (elRect.bottom - stackTop) / scale;
      const editorScrollBottom = (elRect.top - stackTop) / scale + el.scrollHeight;
      let lastChildBottom = 0;
      const lastRoot =
        el.children.length === 1 && el.firstElementChild?.hasAttribute('data-docx-fidelity')
          ? el.firstElementChild.lastElementChild
          : el.lastElementChild;
      if (lastRoot) {
        lastChildBottom = (lastRoot.getBoundingClientRect().bottom - stackTop) / scale + 56;
      }
      el.style.minHeight = prevMinH;

      const footnotesBottom = footnotesRef.current
        ? (footnotesRef.current.getBoundingClientRect().bottom - stackTop) / scale + 48
        : 0;

      const actualBottom = Math.max(
        lp.pageHeightPx - 1,
        Math.ceil(Math.max(editorBottom, editorScrollBottom, lastChildBottom, footnotesBottom))
      );
      setMeasuredContentH((prev) => (Math.abs(prev - actualBottom) >= 2 ? actualBottom : prev));
    } finally {
      paginatingRef.current = false;
    }
  };

  const measureEditorHeight = paginateAndMeasure;

  const toggleDictation = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify?.('Word · Диктовка', 'Голосовой ввод недоступен в текущей среде', 'warn');
      return;
    }
    if (dictating && speechRecRef.current) {
      try { speechRecRef.current.stop(); } catch {}
      setDictating(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'ru-RU';
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (ev: any) => {
        const res = ev.results?.[ev.results.length - 1]?.[0]?.transcript;
        if (res) exec('insertText', `${res} `);
      };
      rec.onend = () => setDictating(false);
      rec.onerror = () => setDictating(false);
      speechRecRef.current = rec;
      rec.start();
      setDictating(true);
      onNotify?.('Word · Диктовка', 'Говорите — текст будет печататься прямо на лист', 'ok');
    } catch {
      setDictating(false);
    }
  };

  // Sync external html loads (file import / template switch) cleanly into contentEditable without cursor jumping
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !trackChanges || readMode) return;
    const onNativeBeforeInput = (ne: InputEvent) => {
      if ((ne.inputType === 'insertText' || ne.inputType === 'insertCompositionText') && ne.data) {
        ne.preventDefault();
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!el.contains(range.startContainer)) return;
        if (!range.collapsed) {
          const del = document.createElement('del');
          del.dataset.revId = `r_${Date.now()}_d`;
          del.dataset.author = 'Пользователь';
          del.dataset.time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
          del.appendChild(range.extractContents());
          range.insertNode(del);
          range.setStartAfter(del);
          range.collapse(true);
        }
        const parentIns =
          range.startContainer instanceof HTMLElement
            ? range.startContainer.closest('ins')
            : range.startContainer.parentElement?.closest('ins');
        if (parentIns && el.contains(parentIns)) {
          const tn = document.createTextNode(ne.data);
          range.insertNode(tn);
          range.setStartAfter(tn);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          const ins = document.createElement('ins');
          ins.dataset.revId = `r_${Date.now()}_i`;
          ins.dataset.author = 'Пользователь';
          ins.dataset.time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
          ins.textContent = ne.data;
          range.insertNode(ins);
          range.setStartAfter(ins);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        syncFromDom();
        setRevTick((t) => t + 1);
      }
    };
    el.addEventListener('beforeinput', onNativeBeforeInput);
    return () => el.removeEventListener('beforeinput', onNativeBeforeInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackChanges, readMode]);

  useEffect(() => {
    if (editorRef.current && docHtml !== lastExternalHtmlRef.current) {
      if (cleanPaginationHtml(editorRef.current) !== docHtml) {
        editorRef.current.innerHTML = docHtml;
      }
      lastExternalHtmlRef.current = docHtml;
      requestAnimationFrame(() => paginateAndMeasure());
      window.setTimeout(() => paginateAndMeasure(), 140);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docHtml]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML === '') {
      el.innerHTML = docHtml;
    }
    requestAnimationFrame(() => paginateAndMeasure());
    const fontsReady = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
    if (fontsReady) {
      fontsReady.then(() => {
        if (editorRef.current) requestAnimationFrame(() => paginateAndMeasure());
      });
    }

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (!paginatingRef.current) {
          requestAnimationFrame(() => paginateAndMeasure());
        }
      });
      ro.observe(el);
    }
    const onImgLoad = () => requestAnimationFrame(() => paginateAndMeasure());
    el.addEventListener('load', onImgLoad, true);
    return () => {
      if (ro) ro.disconnect();
      el.removeEventListener('load', onImgLoad, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-measure and paginate whenever layout/typography parameters change
  useEffect(() => {
    requestAnimationFrame(() => paginateAndMeasure());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontFamily, fontSizePx, lineHeight, columns, margins, orientation, paperSize, viewMode, headerText, footnotesList.length, zoom]);

  // Respond to Tell Me search bar commands
  useEffect(() => {
    if (!tellMeCommand) return;
    const c = tellMeCommand.cmd;
    if (c === 'find') setFindOpen(true);
    if (c === 'table') { setTab('insert'); setTableGridOpen(true); }
    if (c === 'watermark') { setTab('design'); setWatermark(watermark ? '' : 'КОНФИДЕНЦИАЛЬНО'); }
    if (c === 'toc') { setTab('references'); insertTOC(); }
    if (c === 'spell') { setTab('review'); runSpellCheck(); }
    if (c === 'comment') { setTab('review'); setShowComments(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tellMeCommand]);

  const syncFromDom = () => {
    if (!editorRef.current) return;
    const next = cleanPaginationHtml(editorRef.current);
    lastExternalHtmlRef.current = next;
    onChangeDocHtml(next);
    requestAnimationFrame(() => paginateAndMeasure());
  };

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand(cmd, false, val);
    } catch {
      /* ignore */
    }
    syncFromDom();
  };

  const insertHtml = (html: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand('insertHTML', false, html);
    } catch {
      if (editorRef.current) editorRef.current.innerHTML += html;
    }
    syncFromDom();
  };

  const insertTable = (rows: number, cols: number) => {
    let html = '<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:14px"><tbody>';
    for (let r = 0; r < rows; r++) {
      html += '<tr>';
      for (let c = 0; c < cols; c++) {
        if (r === 0) {
          html += `<th style="border:1px solid #94a3b8;padding:6px 8px;background:#EFF6FF;text-align:left;font-weight:700">Столбец ${c + 1}</th>`;
        } else {
          html += '<td style="border:1px solid #cbd5e1;padding:6px 8px">Данные</td>';
        }
      }
      html += '</tr>';
    }
    html += '</tbody></table><p></p>';
    insertHtml(html);
    setTableGridOpen(false);
    onNotify?.('Word · Таблица', `Вставлена таблица ${rows}×${cols}`, 'ok');
  };

  const insertTOC = () => {
    const tmp = document.createElement('div');
    tmp.innerHTML = docHtml;
    const hs = Array.from(tmp.querySelectorAll('h1, h2, h3'));
    if (hs.length === 0) {
      onNotify?.('Оглавление', 'Добавьте хотя бы один Заголовок 1–3, чтобы собрать авто-оглавление.', 'warn');
      return;
    }
    const items = hs
      .map((h, i) => {
        const indent = h.tagName === 'H1' ? 0 : h.tagName === 'H2' ? 16 : 32;
        return `<div style="padding-left:${indent}px;margin:3px 0;display:flex;justify-content:space-between;border-bottom:1px dotted #cbd5e1"><span>${h.textContent?.trim() || `Раздел ${i + 1}`}</span><span style="color:#64748b">${i + 1}</span></div>`;
      })
      .join('');
    insertHtml(`<div style="border:1px solid #cbd5e1;background:#f8fafc;padding:12px 16px;border-radius:6px;margin:10px 0"><div style="font-weight:700;color:#185ABD;margin-bottom:6px">ОГЛАВЛЕНИЕ</div>${items}</div><p></p>`);
    onNotify?.('Word · Оглавление', `Сформировано из ${hs.length} заголовков`, 'ok');
  };

  const changeCase = (mode: 'upper' | 'lower' | 'title') => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      onNotify?.('Регистр', 'Выделите текст для смены регистра', 'info');
      return;
    }
    const txt = sel.toString();
    const out =
      mode === 'upper'
        ? txt.toUpperCase()
        : mode === 'lower'
        ? txt.toLowerCase()
        : txt.replace(/(^|\s)\S/g, (m) => m.toUpperCase());
    exec('insertText', out);
  };

  const handleFormatPainter = () => {
    if (formatPainterStyle) {
      setFormatPainterStyle(null);
      return;
    }
    const sel = window.getSelection();
    const node = sel?.anchorNode?.parentElement;
    if (!node) {
      onNotify?.('Формат по образцу', 'Поставьте курсор на оформленный текст, затем выделите целевой фрагмент.', 'info');
      return;
    }
    const cs = window.getComputedStyle(node);
    const styleStr = `font-weight:${cs.fontWeight};font-style:${cs.fontStyle};color:${cs.color};background-color:${cs.backgroundColor};font-family:${cs.fontFamily};`;
    setFormatPainterStyle(styleStr);
    onNotify?.('Формат по образцу', 'Стиль скопирован — выделите текст на листе, чтобы применить.', 'ok');
  };

  const handleEditorMouseUp = () => {
    const sel = window.getSelection();
    if (formatPainterStyle) {
      if (sel && !sel.isCollapsed) {
        const txt = sel.toString();
        insertHtml(`<span style="${formatPainterStyle}">${txt}</span>`);
        setFormatPainterStyle(null);
      }
      setMiniBar(null);
      return;
    }
    if (!readMode && sel && !sel.isCollapsed && sel.toString().trim().length > 0 && editorRef.current?.contains(sel.anchorNode)) {
      try {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.width > 0) {
          setMiniBar({
            x: Math.max(24, Math.min(window.innerWidth - 280, rect.left + rect.width / 2 - 120)),
            y: Math.max(54, rect.top - 44),
          });
          return;
        }
      } catch {}
    }
    setMiniBar(null);
  };

  const runFindReplace = (replaceAll: boolean) => {
    const q = findTerm;
    if (!q.trim()) return;
    const container = document.createElement('div');
    container.innerHTML = editorRef.current ? editorRef.current.innerHTML : docHtml;

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const countRe = new RegExp(escaped, 'gi');
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let cur = walker.nextNode();
    while (cur) {
      textNodes.push(cur as Text);
      cur = walker.nextNode();
    }

    let totalMatches = 0;
    for (const tn of textNodes) {
      const m = (tn.nodeValue || '').match(countRe);
      if (m) totalMatches += m.length;
    }

    if (totalMatches === 0) {
      onNotify?.('Поиск', `Фрагмент «${q}» не найден`, 'warn');
      return;
    }

    if (replaceTerm !== '' || replaceAll) {
      let replacedCount = 0;
      for (const tn of textNodes) {
        const val = tn.nodeValue || '';
        if (!val) continue;
        if (replaceAll) {
          const matches = val.match(countRe);
          if (matches && matches.length > 0) {
            replacedCount += matches.length;
            tn.nodeValue = val.replace(countRe, () => replaceTerm);
          }
        } else if (replacedCount === 0) {
          const singleRe = new RegExp(escaped, 'i');
          if (singleRe.test(val)) {
            tn.nodeValue = val.replace(singleRe, () => replaceTerm);
            replacedCount = 1;
            break;
          }
        }
      }
      const next = container.innerHTML;
      if (editorRef.current) editorRef.current.innerHTML = next;
      lastExternalHtmlRef.current = next;
      onChangeDocHtml(next);
      onNotify?.('Замена', replaceAll ? `Заменено совпадений: ${replacedCount}` : 'Заменено 1 совпадение', 'ok');
    } else {
      onNotify?.('Поиск', `Найдено совпадений: ${totalMatches}`, 'info');
    }
  };

  const runSpellCheck = () => {
    const tmp = document.createElement('div');
    tmp.innerHTML = editorRef.current ? editorRef.current.innerHTML : docHtml;
    const text = tmp.textContent || '';
    const issues: string[] = [];
    if (/  +/.test(text)) issues.push('Обнаружены двойные пробелы — рекомендуется автоочистка.');
    if (/\b(\S+)\s+\1\b/i.test(text)) issues.push('Найдены повторяющиеся подряд слова.');
    if (/ ,| \.| !| \?/.test(text)) issues.push('Найдены лишние пробелы перед знаками препинания.');
    if (/"[^"]+"/.test(text)) issues.push('Прямые кавычки "..." можно заменить на типографские «ёлочки».');
    if (issues.length === 0) issues.push('Ошибок пунктуации, повторов и типографики не найдено!');
    setSpellIssues(issues);
  };

  const autoFixTypography = () => {
    const container = document.createElement('div');
    container.innerHTML = editorRef.current ? editorRef.current.innerHTML : docHtml;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const val = node.nodeValue || '';
      if (val) {
        node.nodeValue = val
          .replace(/ {2,}/g, ' ')
          .replace(/ ([.,!?;:])/g, '$1')
          .replace(/ - /g, ' — ')
          .replace(/"([^"]+)"/g, '«$1»');
      }
      node = walker.nextNode();
    }
    const next = container.innerHTML;
    if (editorRef.current) editorRef.current.innerHTML = next;
    lastExternalHtmlRef.current = next;
    onChangeDocHtml(next);
    setSpellIssues(['Типографика, кавычки «ёлочки», пробелы и длинные тире «—» приведены к стандарту!']);
    onNotify?.('Word · Правописание', 'Типографика документа улучшена', 'ok');
  };

  const toggleReadAloud = () => {
    if (!('speechSynthesis' in window)) {
      onNotify?.('Чтение вслух', 'Синтез речи недоступен в текущей среде', 'warn');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const tmp = document.createElement('div');
    tmp.innerHTML = docHtml;
    const txt = (tmp.textContent || '').trim();
    if (!txt) return;
    const u = new SpeechSynthesisUtterance(txt.slice(0, 3000));
    u.lang = 'ru-RU';
    u.onend = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        insertHtml(`<p><img src="${reader.result}" style="max-width:100%;border-radius:6px;margin:8px 0" /></p>`);
        onNotify?.('Word · Рисунок', `Вставлено изображение: ${f.name}`, 'ok');
      }
    };
    reader.readAsDataURL(f);
    e.target.value = '';
  };

  const pageWidthPx =
    viewMode === 'web'
      ? 980
      : orientation === 'landscape'
      ? paperSize === 'A3' ? 1120 : 980
      : paperSize === 'A3' ? 920 : paperSize === 'A5' ? 560 : 794;
  const pageHeightPx =
    orientation === 'landscape'
      ? paperSize === 'A3' ? 840 : 760
      : paperSize === 'A3' ? 1260 : paperSize === 'A5' ? 794 : 1123;
  const pageGapPx = 28;
  const pageStridePx = pageHeightPx + pageGapPx;

  // Detect high-fidelity imported DOCX metadata (exact Word page margins)
  const docxMeta = useMemo(() => {
    const isDocx = docHtml.includes('data-docx-fidelity="1"');
    let marTop: number | null = null;
    let marLR: number | null = null;
    if (isDocx) {
      const mT = docHtml.match(/data-pg-mar-top="(\d+)"/);
      const mLR = docHtml.match(/data-pg-mar-lr="(\d+)"/);
      if (mT) marTop = Math.max(24, Math.min(120, Number(mT[1])));
      if (mLR) marLR = Math.max(24, Math.min(120, Number(mLR[1])));
    }
    return { isDocx, marTop, marLR };
  }, [docHtml]);

  const paddingPx = margins === 'narrow' ? 32 : margins === 'wide' ? 92 : 64;
  const effectivePadTop = docxMeta.isDocx && margins === 'normal' && docxMeta.marTop ? docxMeta.marTop : paddingPx;
  const effectivePadLR = docxMeta.isDocx && margins === 'normal' && docxMeta.marLR ? docxMeta.marLR : paddingPx;

  layoutParamsRef.current = {
    viewMode,
    columns,
    zoom,
    effectivePadTop,
    pageHeightPx,
    pageGapPx,
    pageStridePx,
  };

  // Document live stats, real height-based multi-page count & headings tree
  const stats = useMemo(() => {
    const tmp = document.createElement('div');
    tmp.innerHTML = docHtml;
    const txt = (tmp.textContent || '').trim();
    const words = txt ? txt.split(/\s+/).filter(Boolean).length : 0;
    const chars = txt.length;
    const charsNoSpace = txt.replace(/\s/g, '').length;
    const paragraphs = Math.max(1, tmp.querySelectorAll('p, h1, h2, h3, li, blockquote').length);
    const readMin = Math.max(1, Math.ceil(words / 200));
    const manualBreaks = tmp.querySelectorAll('[data-page-break="1"], .luma-word-page-break').length;
    const contentEnd = Math.max(1, measuredContentH);
    let pagesByHeight = 1;
    if (contentEnd > pageHeightPx - 12) {
      const idx = Math.floor((contentEnd - 1) / pageStridePx);
      const offsetInPage = contentEnd - idx * pageStridePx;
      pagesByHeight = offsetInPage > pageHeightPx - 12 ? idx + 2 : idx + 1;
    }
    const pages = Math.max(1, pagesByHeight, manualBreaks + 1);
    const headings = Array.from(tmp.querySelectorAll('h1, h2, h3')).map((h, i) => ({
      id: i,
      level: Number(h.tagName[1]),
      text: h.textContent?.trim() || `Заголовок ${i + 1}`,
    }));
    return { words, chars, charsNoSpace, paragraphs, readMin, pages, headings };
  }, [docHtml, measuredContentH, pageHeightPx, pageStridePx]);

  const ribbonBg = officeDark ? 'bg-[#252526] border-white/10 text-zinc-100' : 'bg-[#F3F2F1] border-[#D1D1D1] text-[#242424]';
  const tabBarBg = officeDark ? 'bg-[#1E1E1E] border-white/10' : 'bg-white border-[#E1DFDD]';
  const canvasBg = officeDark ? 'bg-[#161618]' : 'bg-[#E6E6E6]';

  const TABS: { id: WordRibbonTab; label: string }[] = [
    { id: 'home', label: 'Главная' },
    { id: 'insert', label: 'Вставка' },
    { id: 'design', label: 'Конструктор' },
    { id: 'layout', label: 'Макет' },
    { id: 'references', label: 'Ссылки' },
    { id: 'review', label: 'Рецензирование' },
    { id: 'view', label: 'Вид' },
  ];

  return (
    <div className="flex flex-col flex-1 min-h-0 select-none relative">
      <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageFile} />

      {/* AUTHENTIC MS WORD RIBBON TABS */}
      {!focusMode && (
      <div className={`flex items-center gap-0.5 px-3 pt-1 border-b text-xs overflow-x-auto ${tabBarBg}`}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-t-md font-medium transition cursor-pointer relative whitespace-nowrap ${
                active
                  ? officeDark
                    ? 'bg-[#252526] text-[#60A5FA] font-bold'
                    : 'bg-[#F3F2F1] text-[#185ABD] font-bold'
                  : officeDark
                  ? 'text-zinc-300 hover:bg-white/5'
                  : 'text-[#323130] hover:bg-[#F3F2F1]'
              }`}
            >
              {t.label}
              {active && <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-[#185ABD]" />}
            </button>
          );
        })}
        <button
          type="button"
          onClick={toggleDictation}
          title="Голосовая диктовка Microsoft Word"
          className={`ml-auto px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition ${
            dictating
              ? 'bg-rose-600 text-white animate-pulse'
              : officeDark
              ? 'hover:bg-white/10 text-sky-300'
              : 'hover:bg-[#EFF6FF] text-[#185ABD]'
          }`}
        >
          <Volume2 className="w-3.5 h-3.5" /> {dictating ? 'Диктовка...' : 'Диктовка'}
        </button>
        {formatPainterStyle && (
          <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold animate-pulse">
            Кисть формата активна — выделите текст
          </span>
        )}
      </div>
      )}

      {/* AUTHENTIC MS WORD RIBBON GROUPS */}
      {!focusMode && (
      <div className={`relative flex items-stretch overflow-x-auto border-b px-1.5 py-0.5 ${ribbonBg}`}>
        {tab === 'home' && (
          <>
            <RibbonGroup label="Буфер обмена" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Clipboard className="w-5 h-5 text-[#185ABD]" />}
                label="Вставить"
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={async () => {
                  try {
                    const txt = await navigator.clipboard.readText();
                    if (txt) exec('insertText', txt);
                  } catch {
                    exec('paste');
                  }
                }}
              />
              <div className="flex flex-col gap-0.5">
                <RibbonSmallBtn icon={<Scissors className="w-3.5 h-3.5" />} label="Вырезать" isDark={officeDark} onClick={() => exec('cut')} />
                <RibbonSmallBtn icon={<Copy className="w-3.5 h-3.5" />} label="Копировать" isDark={officeDark} onClick={() => exec('copy')} />
                <RibbonSmallBtn
                  icon={<Paintbrush className="w-3.5 h-3.5 text-amber-500" />}
                  label="Формат"
                  active={Boolean(formatPainterStyle)}
                  accent={WORD_BLUE}
                  isDark={officeDark}
                  title="Формат по образцу"
                  onClick={handleFormatPainter}
                />
              </div>
            </RibbonGroup>

            <RibbonGroup label="Шрифт" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <select
                    value={fontFamily}
                    onChange={(e) => {
                      setFontFamily(e.target.value);
                      exec('fontName', e.target.value);
                    }}
                    className={`h-6 px-1.5 rounded border text-[11px] w-28 outline-none ${
                      officeDark ? 'bg-[#1e1e1e] border-white/15 text-white' : 'bg-white border-[#C8C6C4]'
                    }`}
                  >
                    {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <select
                    value={fontSizePx}
                    onChange={(e) => {
                      const px = Number(e.target.value);
                      setFontSizePx(px);
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed && editorRef.current?.contains(sel.anchorNode)) {
                        const range = sel.getRangeAt(0);
                        const span = document.createElement('span');
                        span.style.fontSize = `${px}px`;
                        try {
                          range.surroundContents(span);
                        } catch {
                          const frag = range.extractContents();
                          span.appendChild(frag);
                          range.insertNode(span);
                        }
                        syncFromDom();
                      }
                    }}
                    className={`h-6 px-1 rounded border text-[11px] w-14 outline-none ${
                      officeDark ? 'bg-[#1e1e1e] border-white/15 text-white' : 'bg-white border-[#C8C6C4]'
                    }`}
                  >
                    {FONT_SIZES.map((s) => <option key={s.label} value={s.px}>{s.label}</option>)}
                  </select>
                  <RibbonSmallBtn
                    icon={<span className="font-bold text-xs">А↑</span>}
                    isDark={officeDark}
                    title="Увеличить размер"
                    onClick={() => {
                      const nextPx = Math.min(64, fontSizePx + 2);
                      setFontSizePx(nextPx);
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed && editorRef.current?.contains(sel.anchorNode)) {
                        const range = sel.getRangeAt(0);
                        const span = document.createElement('span');
                        span.style.fontSize = `${nextPx}px`;
                        try {
                          range.surroundContents(span);
                        } catch {
                          span.appendChild(range.extractContents());
                          range.insertNode(span);
                        }
                        syncFromDom();
                      }
                    }}
                  />
                  <RibbonSmallBtn
                    icon={<span className="font-bold text-[10px]">А↓</span>}
                    isDark={officeDark}
                    title="Уменьшить размер"
                    onClick={() => {
                      const nextPx = Math.max(10, fontSizePx - 2);
                      setFontSizePx(nextPx);
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed && editorRef.current?.contains(sel.anchorNode)) {
                        const range = sel.getRangeAt(0);
                        const span = document.createElement('span');
                        span.style.fontSize = `${nextPx}px`;
                        try {
                          range.surroundContents(span);
                        } catch {
                          span.appendChild(range.extractContents());
                          range.insertNode(span);
                        }
                        syncFromDom();
                      }
                    }}
                  />
                  <RibbonSmallBtn icon={<span className="text-[11px] font-bold">АА</span>} isDark={officeDark} title="ВСЕ ПРОПИСНЫЕ" onClick={() => changeCase('upper')} />
                  <RibbonSmallBtn icon={<span className="text-[11px]">аа</span>} isDark={officeDark} title="все строчные" onClick={() => changeCase('lower')} />
                  <RibbonSmallBtn icon={<RemoveFormatting className="w-3.5 h-3.5 text-rose-500" />} isDark={officeDark} title="Очистить форматирование" onClick={() => exec('removeFormat')} />
                </div>
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<Bold className="w-3.5 h-3.5" />} isDark={officeDark} title="Полужирный (Ctrl+B)" onClick={() => exec('bold')} />
                  <RibbonSmallBtn icon={<Italic className="w-3.5 h-3.5" />} isDark={officeDark} title="Курсив (Ctrl+I)" onClick={() => exec('italic')} />
                  <RibbonSmallBtn icon={<Underline className="w-3.5 h-3.5" />} isDark={officeDark} title="Подчёркнутый (Ctrl+U)" onClick={() => exec('underline')} />
                  <RibbonSmallBtn icon={<Strikethrough className="w-3.5 h-3.5" />} isDark={officeDark} title="Зачёркнутый" onClick={() => exec('strikeThrough')} />
                  <RibbonSmallBtn icon={<Subscript className="w-3.5 h-3.5" />} isDark={officeDark} title="Подстрочный знак" onClick={() => exec('subscript')} />
                  <RibbonSmallBtn icon={<Superscript className="w-3.5 h-3.5" />} isDark={officeDark} title="Надстрочный знак" onClick={() => exec('superscript')} />
                  <div className="h-4 w-px bg-zinc-400/30 mx-1" />
                  <span className="inline-flex items-center gap-0.5" title="Цвет выделения (маркер)">
                    <Highlighter className="w-3.5 h-3.5 text-amber-500 mr-0.5" />
                    {HIGHLIGHT_COLORS.slice(0, 5).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => exec('hiliteColor', c)}
                        className="w-3.5 h-3.5 rounded-sm border border-black/20 cursor-pointer"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </span>
                  <div className="h-4 w-px bg-zinc-400/30 mx-1" />
                  <span className="inline-flex items-center gap-0.5" title="Цвет шрифта">
                    {TEXT_COLORS.slice(0, 6).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => exec('foreColor', c)}
                        className="w-3.5 h-3.5 rounded-full border border-black/20 cursor-pointer"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </span>
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Абзац" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<List className="w-3.5 h-3.5" />} isDark={officeDark} title="Маркированный список" onClick={() => exec('insertUnorderedList')} />
                  <RibbonSmallBtn icon={<ListOrdered className="w-3.5 h-3.5" />} isDark={officeDark} title="Нумерованный список" onClick={() => exec('insertOrderedList')} />
                  <RibbonSmallBtn icon={<IndentDecrease className="w-3.5 h-3.5" />} isDark={officeDark} title="Уменьшить отступ" onClick={() => exec('outdent')} />
                  <RibbonSmallBtn icon={<IndentIncrease className="w-3.5 h-3.5" />} isDark={officeDark} title="Увеличить отступ" onClick={() => exec('indent')} />
                  <RibbonSmallBtn
                    icon={<Pilcrow className="w-3.5 h-3.5" />}
                    active={showNonPrinting}
                    accent={WORD_BLUE}
                    isDark={officeDark}
                    title="Показать непечатаемые знаки ¶"
                    onClick={() => setShowNonPrinting((v) => !v)}
                  />
                </div>
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<AlignLeft className="w-3.5 h-3.5" />} isDark={officeDark} title="По левому краю" onClick={() => exec('justifyLeft')} />
                  <RibbonSmallBtn icon={<AlignCenter className="w-3.5 h-3.5" />} isDark={officeDark} title="По центру" onClick={() => exec('justifyCenter')} />
                  <RibbonSmallBtn icon={<AlignRight className="w-3.5 h-3.5" />} isDark={officeDark} title="По правому краю" onClick={() => exec('justifyRight')} />
                  <RibbonSmallBtn icon={<AlignJustify className="w-3.5 h-3.5" />} isDark={officeDark} title="По ширине" onClick={() => exec('justifyFull')} />
                  <select
                    value={lineHeight}
                    onChange={(e) => setLineHeight(Number(e.target.value))}
                    title="Межстрочный интервал"
                    className={`h-6 px-1 rounded border text-[10px] outline-none ml-0.5 ${
                      officeDark ? 'bg-[#1e1e1e] border-white/15 text-white' : 'bg-white border-[#C8C6C4]'
                    }`}
                  >
                    <option value={1.0}>1.0</option>
                    <option value={1.15}>1.15</option>
                    <option value={1.5}>1.5</option>
                    <option value={2.0}>2.0</option>
                    <option value={2.5}>2.5</option>
                  </select>
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Стили" isDark={officeDark}>
              <div className="flex items-center gap-1">
                {WORD_STYLES.map((st) => (
                  <button
                    key={st.name}
                    type="button"
                    onClick={() => exec('formatBlock', st.tag)}
                    className={`px-1 py-1.5 rounded border text-left transition cursor-pointer h-[52px] min-w-[48px] flex flex-col justify-between ${
                      officeDark
                        ? 'bg-[#1E1E1E] border-white/12 hover:border-[#60A5FA]'
                        : 'bg-white border-[#D1D1D1] hover:border-[#185ABD] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    <span className={`truncate ${st.sampleCls}`}>АаБбВв</span>
                    <span className="text-[9px] text-zinc-500 truncate">{st.name}</span>
                  </button>
                ))}
              </div>
            </RibbonGroup>

            <RibbonGroup label="Редактирование" isDark={officeDark}>
              <div className="flex flex-col gap-0.5">
                <RibbonSmallBtn icon={<Search className="w-3.5 h-3.5 text-[#185ABD]" />} label="Найти" title="Найти и заменить (Ctrl+F)" active={findOpen} accent={WORD_BLUE} isDark={officeDark} onClick={() => setFindOpen((v) => !v)} />
                <RibbonSmallBtn icon={<Undo2 className="w-3.5 h-3.5" />} label="Отменить" isDark={officeDark} onClick={() => exec('undo')} />
                <RibbonSmallBtn icon={<Redo2 className="w-3.5 h-3.5" />} label="Повторить" isDark={officeDark} onClick={() => exec('redo')} />
              </div>
            </RibbonGroup>
          </>
        )}

        {tab === 'insert' && (
          <>
            <RibbonGroup label="Страницы" isDark={officeDark}>
              <RibbonBigBtn
                icon={<FilePlus className="w-5 h-5 text-[#185ABD]" />}
                label="Титульная страница"
                isDark={officeDark}
                onClick={() =>
                  insertHtml(
                    `<div style="border-bottom:3px solid #185ABD;padding:36px 20px;margin-bottom:24px;text-align:center"><div style="font-size:12px;letter-spacing:2px;color:#64748b">LUMA OFFICE</div><h1 style="font-size:32px;color:#185ABD;margin:10px 0">${docTitle}</h1><p style="color:#475569">${new Date().toLocaleDateString('ru-RU')}</p></div><p></p>`
                  )
                }
              />
              <RibbonBigBtn
                icon={<Minus className="w-5 h-5" />}
                label="Разрыв страницы"
                isDark={officeDark}
                onClick={() => insertHtml('<hr style="border:none;border-top:2px dashed #94a3b8;margin:24px 0" /><p></p>')}
              />
            </RibbonGroup>

            <RibbonGroup label="Таблицы" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Table2 className="w-5 h-5 text-[#185ABD]" />}
                label="Таблица ▾"
                active={tableGridOpen}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setTableGridOpen((v) => !v)}
              />
            </RibbonGroup>

            <RibbonGroup label="Иллюстрации" isDark={officeDark}>
              <RibbonBigBtn icon={<ImageIcon className="w-5 h-5 text-emerald-600" />} label="Рисунок с ПК" isDark={officeDark} onClick={() => imgInputRef.current?.click()} />
              <RibbonBigBtn
                icon={<Sparkles className="w-5 h-5 text-amber-500" />}
                label="Выноска (Блок)"
                isDark={officeDark}
                onClick={() =>
                  insertHtml('<div style="border-left:4px solid #185ABD;background:#EFF6FF;padding:10px 14px;border-radius:0 6px 6px 0;margin:10px 0"><strong>Важное примечание:</strong> Введите ключевой тезис здесь.</div><p></p>')
                }
              />
              <RibbonBigBtn
                icon={<Type className="w-5 h-5 text-indigo-500" />}
                label="Надпись"
                isDark={officeDark}
                onClick={() =>
                  insertHtml('<div style="border:1.5px solid #185ABD;padding:10px 14px;border-radius:6px;margin:10px 0;background:#ffffff">Текстовый блок (Надпись)</div><p></p>')
                }
              />
              <RibbonBigBtn
                icon={<Type className="w-5 h-5 text-amber-600" />}
                label="WordArt"
                isDark={officeDark}
                onClick={() => {
                  captureSelection();
                  setInsertModal({ kind: 'wordart', text: window.getSelection()?.toString().trim() || 'Ключевая идея', preset: 'blue3d' });
                }}
              />
              <RibbonBigBtn
                icon={<Plus className="w-5 h-5 text-emerald-600" />}
                label="Фигура"
                isDark={officeDark}
                onClick={() => {
                  captureSelection();
                  setInsertModal({ kind: 'shape', text: window.getSelection()?.toString().trim() || 'Важный акцент', shape: 'pill', color: '#185ABD' });
                }}
              />
              <div className="flex flex-col gap-0.5 text-[10px]">
                <span className="opacity-65">Стиль таблицы:</span>
                <div className="flex gap-1">
                  {TABLE_STYLE_PRESETS.slice(0, 3).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        const root = editorRef.current;
                        if (!root) return;
                        const sel = window.getSelection();
                        let tbl: HTMLTableElement | null = null;
                        if (sel?.anchorNode) {
                          const el = sel.anchorNode.nodeType === 1 ? (sel.anchorNode as HTMLElement) : sel.anchorNode.parentElement;
                          tbl = el?.closest('table') || null;
                        }
                        tbl = tbl || activeTableEl || root.querySelector('table');
                        if (!tbl) {
                          onNotify?.('Word · Таблица', 'Сначала вставьте таблицу или поставьте курсор в неё', 'info');
                          return;
                        }
                        tbl.querySelectorAll('tr').forEach((tr, ri) => {
                          tr.querySelectorAll('th,td').forEach((cell) => {
                            const h = cell as HTMLElement;
                            h.style.border = '1px solid #CBD5E1';
                            h.style.padding = '6px 10px';
                            if (ri === 0) {
                              h.style.background = st.hdr;
                              h.style.color = '#FFFFFF';
                              h.style.fontWeight = '700';
                            } else {
                              h.style.background = ri % 2 === 0 ? st.zebra : '#FFFFFF';
                              h.style.color = '#0F172A';
                            }
                          });
                        });
                        syncFromDom();
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Ссылки и Колонтитулы" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Link2 className="w-5 h-5 text-sky-600" />}
                label="Гиперссылка"
                isDark={officeDark}
                onClick={() => {
                  captureSelection();
                  const selTxt = window.getSelection()?.toString().trim() || '';
                  setInsertModal({ kind: 'hyperlink', text: selTxt, url: 'https://' });
                }}
              />
              <div className="flex flex-col gap-1">
                <input
                  value={headerText}
                  onChange={(e) => setHeaderText(e.target.value)}
                  placeholder="Верхний колонтитул..."
                  className={`h-6 px-2 rounded border text-[11px] w-40 outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                />
                <input
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="Нижний колонтитул..."
                  className={`h-6 px-2 rounded border text-[11px] w-40 outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                />
              </div>
              <RibbonBigBtn
                icon={<span className="font-mono font-bold text-sm">#1</span>}
                label="Номера страниц"
                active={showPageNum}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setShowPageNum((v) => !v)}
              />
            </RibbonGroup>

            <RibbonGroup label="Уравнения и Символы" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Sigma className="w-5 h-5 text-violet-600" />}
                label="Формула Ω"
                active={symbolsOpen}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setSymbolsOpen((v) => !v)}
              />
              <RibbonBigBtn
                icon={<Plus className="w-5 h-5" />}
                label="Дата и время"
                isDark={officeDark}
                onClick={() => exec('insertText', new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }))}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'design' && (
          <>
            <RibbonGroup label="Темы документа" isDark={officeDark}>
              <div className="flex items-center gap-1.5">
                {DOC_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      setPageBg(th.bg);
                      setPageText(th.text);
                      onNotify?.('Word · Конструктор', `Применена тема «${th.name}»`, 'ok');
                    }}
                    className={`px-2.5 py-1.5 rounded border text-left cursor-pointer h-[52px] min-w-[82px] flex flex-col justify-between transition ${
                      pageBg === th.bg ? 'border-[#185ABD] ring-1 ring-[#185ABD]' : officeDark ? 'border-white/15' : 'border-[#D1D1D1]'
                    }`}
                    style={{ backgroundColor: th.bg, color: th.text }}
                  >
                    <span className="text-[11px] font-bold" style={{ color: th.accent }}>Aa</span>
                    <span className="text-[9px] truncate opacity-85">{th.name}</span>
                  </button>
                ))}
              </div>
            </RibbonGroup>

            <RibbonGroup label="Подложка (Водяной знак)" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  {['', 'ОБРАЗЕЦ', 'ЧЕРНОВИК', 'КОНФИДЕНЦИАЛЬНО'].map((wm) => (
                    <button
                      key={wm || 'none'}
                      type="button"
                      onClick={() => setWatermark(wm)}
                      className={`px-2 py-1 rounded border text-[10px] font-semibold cursor-pointer ${
                        watermark === wm
                          ? 'bg-[#185ABD] text-white border-[#185ABD]'
                          : officeDark
                          ? 'bg-[#1e1e1e] border-white/15 hover:bg-white/10'
                          : 'bg-white border-[#C8C6C4] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      {wm || 'Нет'}
                    </button>
                  ))}
                </div>
                <input
                  value={watermark}
                  onChange={(e) => setWatermark(e.target.value)}
                  placeholder="Свой текст подложки..."
                  className={`h-6 px-2 rounded border text-[11px] outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                />
              </div>
            </RibbonGroup>

            <RibbonGroup label="Границы страницы" isDark={officeDark}>
              {(['none', 'thin', 'double', 'accent'] as const).map((b) => (
                <RibbonSmallBtn
                  key={b}
                  icon={<span className="w-3.5 h-3.5 inline-block border border-current rounded-xs" />}
                  label={b === 'none' ? 'Нет' : b === 'thin' ? 'Рамка' : b === 'double' ? 'Двойная' : 'Синяя'}
                  active={pageBorder === b}
                  accent={WORD_BLUE}
                  isDark={officeDark}
                  onClick={() => setPageBorder(b)}
                />
              ))}
            </RibbonGroup>
          </>
        )}

        {tab === 'layout' && (
          <>
            <RibbonGroup label="Поля страницы" isDark={officeDark}>
              {(['normal', 'narrow', 'wide'] as const).map((m) => (
                <RibbonBigBtn
                  key={m}
                  icon={<BookOpen className="w-4 h-4 text-[#185ABD]" />}
                  label={m === 'normal' ? 'Обычные' : m === 'narrow' ? 'Узкие' : 'Широкие'}
                  active={margins === m}
                  accent={WORD_BLUE}
                  isDark={officeDark}
                  onClick={() => setMargins(m)}
                />
              ))}
            </RibbonGroup>

            <RibbonGroup label="Ориентация" isDark={officeDark}>
              <RibbonBigBtn
                icon={<div className="w-4 h-5 border-2 border-current rounded-xs" />}
                label="Книжная"
                active={orientation === 'portrait'}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setOrientation('portrait')}
              />
              <RibbonBigBtn
                icon={<div className="w-5 h-4 border-2 border-current rounded-xs" />}
                label="Альбомная"
                active={orientation === 'landscape'}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setOrientation('landscape')}
              />
            </RibbonGroup>

            <RibbonGroup label="Размер листа" isDark={officeDark}>
              {(['A4', 'A3', 'A5', 'Letter'] as const).map((sz) => (
                <RibbonSmallBtn
                  key={sz}
                  icon={<span className="font-mono text-[10px] font-bold">{sz}</span>}
                  active={paperSize === sz}
                  accent={WORD_BLUE}
                  isDark={officeDark}
                  onClick={() => setPaperSize(sz)}
                />
              ))}
            </RibbonGroup>

            <RibbonGroup label="Колонки" isDark={officeDark}>
              {([1, 2, 3] as const).map((c) => (
                <RibbonBigBtn
                  key={c}
                  icon={<Columns className="w-4 h-4 text-[#185ABD]" />}
                  label={`${c} ${c === 1 ? 'колонка' : 'колонки'}`}
                  active={columns === c}
                  accent={WORD_BLUE}
                  isDark={officeDark}
                  onClick={() => setColumns(c)}
                />
              ))}
            </RibbonGroup>
          </>
        )}

        {tab === 'references' && (
          <>
            <RibbonGroup label="Оглавление" isDark={officeDark}>
              <RibbonBigBtn icon={<List className="w-5 h-5 text-[#185ABD]" />} label="Авто-оглавление" isDark={officeDark} onClick={insertTOC} />
              <RibbonBigBtn
                icon={<BookOpen className="w-5 h-5 text-sky-600" />}
                label="Навигация"
                active={showNavPane}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setShowNavPane((v) => !v)}
              />
            </RibbonGroup>
            <RibbonGroup label="Сноски и Источники" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Superscript className="w-5 h-5 text-violet-600" />}
                label="Вставить сноску"
                isDark={officeDark}
                onClick={() => {
                  captureSelection();
                  setInsertModal({ kind: 'footnote', text: '' });
                }}
              />
              <RibbonBigBtn
                icon={<Link2 className="w-5 h-5 text-[#185ABD]" />}
                label="Перекр. ссылка"
                isDark={officeDark}
                onClick={() => {
                  captureSelection();
                  setInsertModal({ kind: 'xref' });
                }}
              />
              <RibbonBigBtn
                icon={<Plus className="w-5 h-5" />}
                label="Список литературы"
                isDark={officeDark}
                onClick={() => {
                  captureSelection();
                  setInsertModal({ kind: 'bibliography', author: 'ГОСТ Р 7.0.5–2008', title: 'Библиографическая ссылка', year: '2026', publisher: 'Стандартинформ' });
                }}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'review' && (
          <>
            <RibbonGroup label="Правописание" isDark={officeDark}>
              <RibbonBigBtn icon={<CheckCheck className="w-5 h-5 text-emerald-600" />} label="Проверить текст" isDark={officeDark} onClick={runSpellCheck} />
              <RibbonBigBtn icon={<Sparkles className="w-5 h-5 text-amber-500" />} label="Авто-типографика" isDark={officeDark} onClick={autoFixTypography} />
              <RibbonBigBtn
                icon={<Volume2 className={`w-5 h-5 ${speaking ? 'text-rose-500 animate-pulse' : 'text-sky-600'}`} />}
                label={speaking ? 'Стоп озвучки' : 'Прочесть вслух'}
                active={speaking}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={toggleReadAloud}
              />
            </RibbonGroup>
            <RibbonGroup label="Примечания" isDark={officeDark}>
              <RibbonBigBtn
                icon={<MessageSquare className="w-5 h-5 text-[#185ABD]" />}
                label={`Примечания (${comments.length})`}
                active={showComments}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setShowComments((v) => !v)}
              />
            </RibbonGroup>
            <RibbonGroup label="Исправления" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Paintbrush className="w-5 h-5 text-rose-500" />}
                label="Режим правок"
                active={trackChanges}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => {
                  setTrackChanges((v) => !v);
                  onNotify?.('Режим исправлений', !trackChanges ? 'Ввод записывается как <ins>, удаление как <del>' : 'Режим исправлений выключен', 'info');
                }}
              />
              <RibbonBigBtn
                icon={<CheckCheck className="w-5 h-5 text-[#185ABD]" />}
                label="Панель правок"
                active={showRevisions}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => { setShowRevisions((v) => !v); setRevTick((t) => t + 1); }}
              />
              <div className="flex flex-col gap-0.5">
                <RibbonSmallBtn
                  icon={<span className="text-emerald-600 font-bold">✓</span>}
                  label="Принять все"
                  isDark={officeDark}
                  onClick={() => {
                    const root = editorRef.current;
                    if (!root) return;
                    root.querySelectorAll('ins').forEach((el) => { el.replaceWith(...Array.from(el.childNodes)); });
                    root.querySelectorAll('del').forEach((el) => el.remove());
                    syncFromDom();
                    setRevTick((t) => t + 1);
                  }}
                />
                <RibbonSmallBtn
                  icon={<span className="text-rose-600 font-bold">✕</span>}
                  label="Отклонить все"
                  isDark={officeDark}
                  onClick={() => {
                    const root = editorRef.current;
                    if (!root) return;
                    root.querySelectorAll('del').forEach((el) => { el.replaceWith(...Array.from(el.childNodes)); });
                    root.querySelectorAll('ins').forEach((el) => el.remove());
                    syncFromDom();
                    setRevTick((t) => t + 1);
                  }}
                />
              </div>
            </RibbonGroup>
          </>
        )}

        {tab === 'view' && (
          <>
            <RibbonGroup label="Режимы просмотра" isDark={officeDark}>
              <RibbonBigBtn
                icon={<BookOpen className="w-5 h-5 text-[#185ABD]" />}
                label="Разметка A4"
                active={!readMode && viewMode === 'print'}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => {
                  setReadMode(false);
                  setViewMode('print');
                }}
              />
              <RibbonBigBtn
                icon={<BookOpen className="w-5 h-5 text-sky-600" />}
                label="Режим чтения"
                active={readMode}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => {
                  setReadMode((v) => {
                    const next = !v;
                    setViewMode(next ? 'read' : 'print');
                    return next;
                  });
                }}
              />
              <RibbonBigBtn
                icon={<Columns className="w-5 h-5 text-emerald-600" />}
                label="Веб-документ"
                active={!readMode && viewMode === 'web'}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => {
                  setReadMode(false);
                  setViewMode('web');
                }}
              />
              <RibbonBigBtn
                icon={<Sparkles className="w-5 h-5 text-indigo-500" />}
                label="Фокус"
                active={focusMode}
                accent={WORD_BLUE}
                isDark={officeDark}
                onClick={() => setFocusMode((v) => !v)}
              />
              <RibbonBigBtn icon={<Printer className="w-5 h-5" />} label="Печать" isDark={officeDark} onClick={() => window.print()} />
            </RibbonGroup>
            <RibbonGroup label="Отображение" isDark={officeDark}>
              <RibbonSmallBtn icon={<Minus className="w-3.5 h-3.5" />} label="Линейка" active={showRuler} accent={WORD_BLUE} isDark={officeDark} onClick={() => setShowRuler((v) => !v)} />
              <RibbonSmallBtn icon={<List className="w-3.5 h-3.5" />} label="Область навигации" active={showNavPane} accent={WORD_BLUE} isDark={officeDark} onClick={() => setShowNavPane((v) => !v)} />
            </RibbonGroup>
            <RibbonGroup label="Масштаб" isDark={officeDark}>
              {[75, 100, 125, 150].map((z) => (
                <RibbonSmallBtn key={z} icon={<span className="font-mono text-[10px]">{z}%</span>} active={zoom === z} accent={WORD_BLUE} isDark={officeDark} onClick={() => setZoom(z)} />
              ))}
            </RibbonGroup>
          </>
        )}
      </div>
      )}
      {focusMode && (
        <div className="px-3 py-1 bg-[#185ABD] text-white text-[11px] flex items-center justify-between">
          <span className="font-semibold">Режим фокусировки Word — чистый лист без отвлечений</span>
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            className="px-2.5 py-0.5 rounded bg-white/15 hover:bg-white/25 font-semibold cursor-pointer"
          >
            Показать ленту (Esc)
          </button>
        </div>
      )}

      {/* INTERACTIVE 10×8 TABLE PICKER POPOVER (JUST LIKE MS WORD!) */}
      {tableGridOpen && (
        <div
          className={`px-4 py-3 border-b flex flex-wrap items-center gap-4 text-xs ${
            officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-white border-[#D1D1D1] text-slate-900 shadow-sm'
          }`}
        >
          <div>
            <div className="font-bold text-[11px] mb-1.5 text-[#185ABD]">
              Вставка таблицы: {tableHover.c} × {tableHover.r} (наведите и кликните)
            </div>
            <div className="inline-grid grid-cols-10 gap-1 p-1.5 rounded border border-zinc-400/30">
              {Array.from({ length: 6 * 10 }).map((_, idx) => {
                const r = Math.floor(idx / 10) + 1;
                const c = (idx % 10) + 1;
                const lit = r <= tableHover.r && c <= tableHover.c;
                return (
                  <button
                    key={idx}
                    type="button"
                    onMouseEnter={() => setTableHover({ r, c })}
                    onClick={() => insertTable(r, c)}
                    className={`w-4 h-4 rounded-[2px] border cursor-pointer transition ${
                      lit ? 'bg-[#185ABD]/30 border-[#185ABD]' : 'border-zinc-400/40 bg-transparent'
                    }`}
                  />
                );
              })}
            </div>
          </div>
          <button type="button" onClick={() => setTableGridOpen(false)} className="ml-auto p-1.5 rounded hover:bg-zinc-500/15 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* EQUATIONS & SYMBOLS POPOVER */}
      {symbolsOpen && (
        <div
          className={`px-4 py-2.5 border-b space-y-2 text-xs ${
            officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-white border-[#D1D1D1] text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#185ABD]">Уравнения и специальные символы</span>
            <button type="button" onClick={() => setSymbolsOpen(false)} className="p-1 rounded hover:bg-zinc-500/15 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {EQUATIONS.map((eq) => (
              <button
                key={eq.label}
                type="button"
                onClick={() => insertHtml(eq.html)}
                className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${officeDark ? 'border-white/15 hover:bg-white/10' : 'border-zinc-300 hover:bg-[#EFF6FF]'}`}
              >
                {eq.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={customEq}
              onChange={(e) => setCustomEq(e.target.value)}
              placeholder="Своя формула (напр. f(x) = ax² + bx + c)"
              className={`flex-1 max-w-sm h-7 px-2 rounded border text-[11px] font-serif italic outline-none ${officeDark ? 'bg-black/30 border-white/15 text-white' : 'bg-white border-zinc-300'}`}
            />
            <button
              type="button"
              onClick={() => {
                if (!customEq.trim()) return;
                insertHtml(`<span style="font-family:Cambria,serif;font-style:italic;padding:2px 8px;background:#f1f5f9;border-radius:4px;border:1px solid #e2e8f0">${escWordHtml(customEq.trim())}</span>&nbsp;`);
                setCustomEq('');
              }}
              className="px-2.5 py-1 rounded bg-[#185ABD] text-white font-semibold cursor-pointer"
            >
              Вставить формулу
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {SPECIAL_SYMBOLS.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => exec('insertText', sym)}
                className={`w-7 h-7 rounded border font-mono text-sm cursor-pointer ${officeDark ? 'border-white/15 hover:bg-white/10' : 'border-zinc-300 hover:bg-[#EFF6FF]'}`}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CONTEXTUAL TABLE BAR */}
      {activeTableEl && activeTableEl.isConnected && !readMode && (
        <div
          data-testid="word-table-context-bar"
          className={`px-3 py-1.5 border-b flex flex-wrap items-center gap-1.5 text-[11px] ${
            officeDark ? 'bg-[#1b2838] border-[#185ABD]/40 text-sky-100' : 'bg-[#EFF6FF] border-[#93C5FD] text-[#1E3A8A]'
          }`}
        >
          <span className="font-bold mr-1">Работа с таблицей:</span>
          <button
            type="button"
            onClick={() => {
              const rows = activeTableEl.querySelectorAll('tr');
              const cols = rows[0]?.children.length || 2;
              const tr = document.createElement('tr');
              for (let c = 0; c < cols; c++) {
                const td = document.createElement('td');
                td.style.border = '1px solid #cbd5e1';
                td.style.padding = '6px 8px';
                td.textContent = 'Данные';
                tr.appendChild(td);
              }
              (activeTableEl.querySelector('tbody') || activeTableEl).appendChild(tr);
              syncFromDom();
            }}
            className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer font-medium"
          >
            + Строка
          </button>
          <button
            type="button"
            onClick={() => {
              activeTableEl.querySelectorAll('tr').forEach((tr, ri) => {
                const el = document.createElement(ri === 0 ? 'th' : 'td');
                el.style.border = '1px solid #cbd5e1';
                el.style.padding = '6px 8px';
                if (ri === 0) {
                  el.style.background = '#EFF6FF';
                  el.style.fontWeight = '700';
                  el.textContent = `Стлб. ${tr.children.length + 1}`;
                } else {
                  el.textContent = 'Данные';
                }
                tr.appendChild(el);
              });
              syncFromDom();
            }}
            className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer font-medium"
          >
            + Столбец
          </button>
          <button
            type="button"
            onClick={() => {
              const rows = activeTableEl.querySelectorAll('tr');
              if (rows.length > 1) {
                rows[rows.length - 1].remove();
                syncFromDom();
              }
            }}
            className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer"
          >
            − Строка
          </button>
          <button
            type="button"
            onClick={() => {
              const rows = activeTableEl.querySelectorAll('tr');
              if ((rows[0]?.children.length || 0) > 1) {
                rows.forEach((tr) => tr.lastElementChild?.remove());
                syncFromDom();
              }
            }}
            className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer"
          >
            − Столбец
          </button>
          <span className="opacity-40 mx-0.5">|</span>
          {TABLE_STYLE_PRESETS.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                activeTableEl.querySelectorAll('tr').forEach((tr, ri) => {
                  tr.querySelectorAll('th,td').forEach((cell) => {
                    const h = cell as HTMLElement;
                    h.style.border = '1px solid #CBD5E1';
                    h.style.padding = '6px 10px';
                    if (ri === 0) {
                      h.style.background = st.hdr;
                      h.style.color = '#FFFFFF';
                      h.style.fontWeight = '700';
                    } else {
                      h.style.background = ri % 2 === 0 ? st.zebra : '#FFFFFF';
                      h.style.color = '#0F172A';
                    }
                  });
                });
                syncFromDom();
              }}
              className="px-2 py-0.5 rounded text-white font-semibold cursor-pointer"
              style={{ background: st.hdr }}
            >
              {st.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              activeTableEl.remove();
              setActiveTableEl(null);
              syncFromDom();
            }}
            className="ml-auto px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
          >
            Удалить таблицу
          </button>
        </div>
      )}

      {/* CONTEXTUAL IMAGE BAR */}
      {activeImgEl && activeImgEl.isConnected && !readMode && (
        <div
          data-testid="word-image-context-bar"
          className={`px-3 py-1.5 border-b flex flex-wrap items-center gap-1.5 text-[11px] ${
            officeDark ? 'bg-[#1a2e22] border-emerald-500/40 text-emerald-100' : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}
        >
          <span className="font-bold mr-1">Рисунок:</span>
          {['25%', '50%', '75%', '100%'].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                activeImgEl.style.width = w;
                activeImgEl.style.maxWidth = '100%';
                activeImgEl.style.height = 'auto';
                syncFromDom();
              }}
              className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer font-mono"
            >
              {w}
            </button>
          ))}
          <span className="opacity-40 mx-0.5">|</span>
          {[
            { label: 'В тексте', css: { cssFloat: 'none', display: 'inline-block', margin: '4px 0' } },
            { label: 'Слева', css: { cssFloat: 'left', display: 'block', margin: '4px 12px 6px 0' } },
            { label: 'По центру', css: { cssFloat: 'none', display: 'block', margin: '8px auto' } },
            { label: 'Справа', css: { cssFloat: 'right', display: 'block', margin: '4px 0 6px 12px' } },
          ].map((wp) => (
            <button
              key={wp.label}
              type="button"
              onClick={() => {
                activeImgEl.style.cssFloat = wp.css.cssFloat;
                activeImgEl.style.display = wp.css.display;
                activeImgEl.style.margin = wp.css.margin;
                syncFromDom();
              }}
              className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer"
            >
              {wp.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              activeImgEl.style.borderRadius = activeImgEl.style.borderRadius === '14px' ? '0px' : '14px';
              syncFromDom();
            }}
            className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer"
          >
            Скругление
          </button>
          <button
            type="button"
            onClick={() => {
              activeImgEl.style.border = activeImgEl.style.border ? '' : '3px solid #185ABD';
              syncFromDom();
            }}
            className="px-2 py-0.5 rounded border border-current/25 bg-white/80 text-slate-900 hover:bg-white cursor-pointer"
          >
            Рамка
          </button>
          <button
            type="button"
            onClick={() => {
              activeImgEl.remove();
              setActiveImgEl(null);
              syncFromDom();
            }}
            className="ml-auto px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
          >
            Удалить
          </button>
        </div>
      )}

      {/* FIND & REPLACE BAR */}
      {findOpen && (
        <div
          className={`px-4 py-2 border-b flex flex-wrap items-center gap-2 text-xs ${
            officeDark ? 'bg-[#1E1E1E] border-white/10 text-white' : 'bg-[#EFF6FF] border-[#BFDBFE] text-slate-900'
          }`}
        >
          <Search className="w-3.5 h-3.5 text-[#185ABD]" />
          <input
            value={findTerm}
            onChange={(e) => setFindTerm(e.target.value)}
            placeholder="Найти текст..."
            className={`px-2 py-1 rounded border text-xs w-44 outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
          <input
            value={replaceTerm}
            onChange={(e) => setReplaceTerm(e.target.value)}
            placeholder="Заменить на..."
            className={`px-2 py-1 rounded border text-xs w-44 outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
          <button type="button" onClick={() => runFindReplace(false)} className="px-2.5 py-1 rounded bg-[#185ABD] text-white font-semibold cursor-pointer">
            Заменить
          </button>
          <button type="button" onClick={() => runFindReplace(true)} className="px-2.5 py-1 rounded bg-slate-700 text-white font-semibold cursor-pointer">
            Заменить все
          </button>
          <button type="button" onClick={() => setFindOpen(false)} className="ml-auto p-1 rounded hover:bg-black/10 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* SPELLCHECK BANNER */}
      {spellIssues && (
        <div className="px-4 py-2 border-b bg-emerald-500/10 border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            {spellIssues.map((iss, i) => (
              <div key={i} className="font-medium">• {iss}</div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={autoFixTypography} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer">
              Исправить типографику
            </button>
            <button type="button" onClick={() => setSpellIssues(null)} className="p-1 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      )}

      {/* MAIN MS WORD WORKSPACE: Navigation Pane + Centimeter Ruler + Paper Sheet + Comments Pane */}
      <div className={`flex-1 min-h-0 flex overflow-hidden ${canvasBg}`}>
        {/* Left Navigation Pane (Heading Tree) */}
        {showNavPane && (
          <div
            className={`w-56 shrink-0 border-r p-3 overflow-y-auto text-xs space-y-2 ${
              officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-200' : 'bg-white border-[#D1D1D1] text-slate-800'
            }`}
          >
            <div className="flex items-center justify-between font-bold text-[#185ABD]">
              <span>Навигация</span>
              <button type="button" onClick={() => setShowNavPane(false)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
            {stats.headings.length === 0 ? (
              <div className="text-[11px] opacity-60">Используйте стили «Заголовок 1–3» на вкладке «Главная», чтобы здесь появилось дерево документа.</div>
            ) : (
              stats.headings.map((h) => (
                <div
                  key={h.id}
                  onClick={() => {
                    const hs = editorRef.current?.querySelectorAll('h1, h2, h3');
                    const target = hs?.[h.id] as HTMLElement | undefined;
                    if (target) {
                      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      const prevBg = target.style.backgroundColor;
                      target.style.backgroundColor = 'rgba(24,90,189,0.18)';
                      window.setTimeout(() => {
                        target.style.backgroundColor = prevBg;
                      }, 900);
                    }
                  }}
                  style={{ paddingLeft: `${(h.level - 1) * 12}px` }}
                  className="py-1 px-1.5 rounded hover:bg-[#185ABD]/10 cursor-pointer truncate font-medium"
                >
                  {h.text}
                </div>
              ))
            )}
          </div>
        )}

        {/* Center Scrollable Multi-Page A4 Word Canvas (True Page-by-Page Layout for Large Documents!) */}
        <div
          id="luma-word-scroll-canvas"
          ref={scrollCanvasRef}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            const step = Math.max(120, Math.round((pageStridePx * zoom) / 100));
            const pg = Math.max(1, Math.min(stats.pages, Math.floor((top + step * 0.35) / step) + 1));
            setCurrentPage((prev) => (prev === pg ? prev : pg));
          }}
          className="flex-1 min-w-0 overflow-auto flex flex-col items-center py-4 px-4"
        >
          <style>{`
            .luma-word-page-break {
              display: flex;
              align-items: center;
              justify-content: center;
              margin: 22px 0;
              border-top: 2px dashed rgba(100,116,139,0.5);
              position: relative;
              height: 16px;
              user-select: none;
            }
            .luma-word-page-break span {
              background: #f1f5f9;
              color: #475569;
              font-size: 10px;
              font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
              padding: 1px 8px;
              border-radius: 999px;
              margin-top: -16px;
              border: 1px solid #cbd5e1;
            }
            .luma-docx-canvas .luma-docx-fidelity p { margin-top: 0; }
            .luma-docx-canvas .luma-docx-fidelity table { border-collapse: collapse; border-spacing: 0; }
            .luma-docx-canvas .luma-docx-fidelity td,
            .luma-docx-canvas .luma-docx-fidelity th { box-sizing: border-box; }
            .luma-docx-canvas .luma-docx-fidelity img { display: inline-block; max-width: 100%; margin: 0; }
            .luma-docx-canvas .luma-docx-fidelity a { text-decoration: none; color: inherit; }
            .luma-docx-canvas .luma-docx-fidelity a:hover { text-decoration: underline; }
          `}</style>

          {/* Quick Page Navigator Bar + Manual Page Break (Ctrl+Enter) */}
          <div
            style={{ width: `${Math.round((pageWidthPx * zoom) / 100)}px` }}
            className={`mb-2 px-3 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-[11px] select-none shrink-0 ${
              officeDark ? 'bg-[#252526] border-white/10 text-zinc-300' : 'bg-white border-[#D1D1D1] text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2 font-mono">
              <span className="font-bold text-[#185ABD]">Листы {paperSize}:</span>
              <span className="px-1.5 py-0.5 rounded bg-[#185ABD]/15 text-[#185ABD] font-bold">
                {Math.min(currentPage, stats.pages)} / {Math.max(1, stats.pages)} стр.
              </span>
              <span className="opacity-65 hidden sm:inline">· {stats.words} слов</span>
            </div>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: Math.min(10, Math.max(1, stats.pages)) }).map((_, pIdx) => {
                const isCurPg = pIdx + 1 === Math.min(currentPage, stats.pages);
                return (
                  <button
                    key={pIdx}
                    type="button"
                    onClick={() => {
                      const el = scrollCanvasRef.current || document.getElementById('luma-word-scroll-canvas');
                      if (el) {
                        const pageStep = Math.round((pageStridePx * zoom) / 100);
                        el.scrollTo({ top: pIdx * pageStep, behavior: 'smooth' });
                        setCurrentPage(pIdx + 1);
                      }
                    }}
                    title={`Перейти на страницу ${pIdx + 1}`}
                    className={`w-6 h-5 rounded text-[10px] font-mono font-bold border transition cursor-pointer ${
                      isCurPg
                        ? 'bg-[#185ABD] text-white border-[#185ABD]'
                        : officeDark
                        ? 'border-white/15 hover:bg-[#185ABD] hover:text-white'
                        : 'border-slate-300 hover:bg-[#185ABD] hover:text-white'
                    }`}
                  >
                    {pIdx + 1}
                  </button>
                );
              })}
              {stats.pages > 10 && <span className="text-[10px] opacity-60">…{stats.pages}</span>}
              {!readMode && (
                <button
                  type="button"
                  onClick={() => {
                    editorRef.current?.focus();
                    document.execCommand(
                      'insertHTML',
                      false,
                      '<div class="luma-word-page-break" contenteditable="false" data-page-break="1"><span>— Разрыв страницы —</span></div><p><br/></p>'
                    );
                    syncFromDom();
                  }}
                  title="Вставить разрыв страницы (Ctrl + Enter)"
                  className="ml-1 px-2 py-0.5 rounded bg-[#185ABD] hover:bg-[#144ca0] text-white text-[10px] font-semibold cursor-pointer"
                >
                  + Разрыв стр.
                </button>
              )}
            </div>
          </div>

          {/* Authentic Interactive Centimeter Top Ruler with Draggable Indent Markers */}
          {showRuler && !readMode && (
            <div
              ref={rulerRef}
              style={{ width: `${Math.round((pageWidthPx * zoom) / 100)}px` }}
              className={`relative h-6 mb-2 rounded-sm border flex items-end justify-between px-4 text-[9px] font-mono select-none shrink-0 ${
                officeDark ? 'bg-[#252526] border-white/10 text-zinc-400' : 'bg-white border-[#D1D1D1] text-slate-500'
              }`}
            >
              {Array.from({ length: 17 }).map((_, cm) => (
                <span key={cm} className="flex flex-col items-center">
                  <span>{cm}</span>
                  <span className="w-px h-1.5 bg-current opacity-50" />
                </span>
              ))}
              {/* First-line indent marker (top triangle) */}
              <span
                title={`Отступ первой строки: ${firstIndentPx} px (перетащите)`}
                style={{ left: `${Math.max(4, Math.min(Math.round((pageWidthPx * zoom) / 100) - 16, 16 + Math.round(((leftIndentPx + firstIndentPx) * zoom) / 100)))}px` }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  const startX = e.clientX;
                  const orig = firstIndentPx;
                  const onMove = (ev: MouseEvent) => {
                    const next = Math.max(-40, Math.min(200, Math.round(orig + ((ev.clientX - startX) * 100) / zoom)));
                    setFirstIndentPx(next);
                    const sel = window.getSelection();
                    let node: Node | null = sel?.anchorNode || null;
                    while (node && node !== editorRef.current && !(node instanceof HTMLElement && /^(P|DIV|H1|H2|H3|LI|BLOCKQUOTE)$/.test(node.tagName))) {
                      node = node.parentNode;
                    }
                    if (node instanceof HTMLElement && node !== editorRef.current) {
                      node.style.textIndent = `${next}px`;
                    }
                  };
                  const onUp = () => {
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                    syncFromDom();
                  };
                  window.addEventListener('mousemove', onMove);
                  window.addEventListener('mouseup', onUp);
                }}
                className="absolute top-0 w-0 h-0 border-l-[5px] border-r-[5px] border-t-[7px] border-l-transparent border-r-transparent border-t-[#185ABD] cursor-ew-resize z-20"
              />
              {/* Left block indent marker (bottom triangle) */}
              <span
                title={`Левый отступ: ${leftIndentPx} px (перетащите)`}
                style={{ left: `${Math.max(4, Math.min(Math.round((pageWidthPx * zoom) / 100) - 16, 16 + Math.round((leftIndentPx * zoom) / 100)))}px` }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  const startX = e.clientX;
                  const orig = leftIndentPx;
                  const onMove = (ev: MouseEvent) => {
                    const next = Math.max(0, Math.min(240, Math.round(orig + ((ev.clientX - startX) * 100) / zoom)));
                    setLeftIndentPx(next);
                    const sel = window.getSelection();
                    let node: Node | null = sel?.anchorNode || null;
                    while (node && node !== editorRef.current && !(node instanceof HTMLElement && /^(P|DIV|H1|H2|H3|LI|BLOCKQUOTE)$/.test(node.tagName))) {
                      node = node.parentNode;
                    }
                    if (node instanceof HTMLElement && node !== editorRef.current) {
                      node.style.paddingLeft = `${next}px`;
                    }
                  };
                  const onUp = () => {
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                    syncFromDom();
                  };
                  window.addEventListener('mousemove', onMove);
                  window.addEventListener('mouseup', onUp);
                }}
                className="absolute bottom-0 w-0 h-0 border-l-[5px] border-r-[5px] border-b-[7px] border-l-transparent border-r-transparent border-b-[#185ABD] cursor-ew-resize z-20"
              />
            </div>
          )}

          {/* True Dynamic Multi-Page A4 Sheet Stack (Automatically spawns Page 2, 3, 4... with crisp paper sheets & zoom-accurate scroll height!) */}
          {(() => {
            const pageCount = Math.max(1, stats.pages);
            const totalSheetHeight = pageCount * pageHeightPx + (pageCount - 1) * pageGapPx;
            const scaledOuterW = Math.round((pageWidthPx * zoom) / 100);
            const scaledOuterH = Math.round((totalSheetHeight * zoom) / 100);
            const sheetBorderStyle =
              pageBorder === 'thin'
                ? '1px solid #334155'
                : pageBorder === 'double'
                ? '4px double #185ABD'
                : pageBorder === 'accent'
                ? '3px solid #185ABD'
                : '1px solid rgba(0,0,0,0.14)';

            return (
              <div
                style={{
                  width: `${scaledOuterW}px`,
                  minHeight: `${scaledOuterH}px`,
                }}
                className="relative shrink-0 mb-8"
              >
                <div
                  ref={pageStackRef}
                  style={{
                    width: `${pageWidthPx}px`,
                    minHeight: `${totalSheetHeight}px`,
                    transform: `scale(${zoom / 100})`,
                    transformOrigin: 'top left',
                    color: pageText,
                  }}
                  className="relative flex flex-col select-text"
                >
                  {/* Individual Crisp A4 Paper Sheets for EVERY Page (Zero empty void after Page 1!) */}
                  <div className="pointer-events-none absolute inset-0 z-0">
                    {Array.from({ length: pageCount }).map((_, idx) => (
                      <div
                        key={`sheet_${idx}`}
                        data-testid="word-paper-sheet"
                        style={{
                          top: `${idx * pageStridePx}px`,
                          height: `${pageHeightPx}px`,
                          backgroundColor: pageBg,
                          border: sheetBorderStyle,
                        }}
                        className="absolute inset-x-0 rounded-[2px] shadow-[0_8px_28px_rgba(0,0,0,0.2)] overflow-hidden"
                      >
                        {watermark && (
                          <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                            <span className="text-6xl font-black tracking-widest opacity-[0.07] -rotate-35 uppercase select-none">
                              {watermark}
                            </span>
                          </div>
                        )}
                        <div
                          style={{ left: `${effectivePadLR}px`, right: `${effectivePadLR}px`, bottom: '12px' }}
                          className="absolute flex items-center justify-between text-[10px] font-mono text-slate-400/90 border-t border-slate-300/60 pt-1 select-none"
                        >
                          <span>{footerText || 'Luma Word'}</span>
                          {showPageNum && (
                            <span>
                              Страница {idx + 1} из {pageCount}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Header */}
                  {headerText && (
                    <div
                      ref={headerRef}
                      style={{ paddingTop: `${Math.max(16, effectivePadTop - 24)}px`, paddingLeft: `${effectivePadLR}px`, paddingRight: `${effectivePadLR}px` }}
                      className="relative z-10 text-[11px] text-slate-400 border-b border-slate-200 pb-2 flex justify-between"
                    >
                      <span>{headerText}</span>
                      <span>{docTitle}</span>
                    </div>
                  )}

                  {/* Editable Document Body (Full 1:1 DOCX Fidelity + Unlimited Dynamic Multi-Page Flow!) */}
                  <div
                    ref={editorRef}
                    data-testid="word-editor-body"
                    contentEditable={!readMode}
                    suppressContentEditableWarning
                    onInput={syncFromDom}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        if (focusMode) setFocusMode(false);
                        setMiniBar(null);
                        return;
                      }
                      if (trackChanges && !readMode && (e.key === 'Backspace' || e.key === 'Delete')) {
                        const sel = window.getSelection();
                        if (sel && !sel.isCollapsed && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
                          const range = sel.getRangeAt(0);
                          const txt = range.toString();
                          if (txt.length > 0) {
                            e.preventDefault();
                            const del = document.createElement('del');
                            del.dataset.revId = `r_${Date.now()}_d`;
                            del.dataset.author = 'Пользователь';
                            del.dataset.time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
                            del.appendChild(range.extractContents());
                            range.insertNode(del);
                            range.setStartAfter(del);
                            range.collapse(true);
                            sel.removeAllRanges();
                            sel.addRange(range);
                            syncFromDom();
                            setRevTick((t) => t + 1);
                            return;
                          }
                        }
                      }
                      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
                        e.preventDefault();
                        setFindOpen(true);
                        return;
                      }
                      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyS') {
                        e.preventDefault();
                        if (onExport) {
                          onExport('docx');
                        } else {
                          onNotify?.('Luma Word', 'Документ сохранён локально', 'ok');
                        }
                        return;
                      }
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
                        e.preventDefault();
                        window.print();
                        return;
                      }
                      if (!readMode && (e.ctrlKey || e.metaKey)) {
                        const k = e.key.toLowerCase();
                        if (k === 'e') { e.preventDefault(); exec('justifyCenter'); return; }
                        if (k === 'l') { e.preventDefault(); exec('justifyLeft'); return; }
                        if (k === 'r') { e.preventDefault(); exec('justifyRight'); return; }
                        if (k === 'j') { e.preventDefault(); exec('justifyFull'); return; }
                      }
                      if (e.key === 'Tab' && !readMode) {
                        e.preventDefault();
                        exec('insertHTML', '&nbsp;&nbsp;&nbsp;&nbsp;');
                        return;
                      }
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !readMode) {
                        e.preventDefault();
                        document.execCommand(
                          'insertHTML',
                          false,
                          '<div class="luma-word-page-break" contenteditable="false" data-page-break="1"><span>— Разрыв страницы —</span></div><p><br/></p>'
                        );
                        syncFromDom();
                      }
                    }}
                    onClick={(e) => {
                      const t = e.target as HTMLElement | null;
                      if (!t || !editorRef.current) return;
                      const xref = t.closest('[data-xref-heading]') as HTMLElement | null;
                      if (xref && editorRef.current.contains(xref)) {
                        const idx = Number(xref.dataset.xrefHeading);
                        const hs = editorRef.current.querySelectorAll('h1, h2, h3');
                        const target = Number.isFinite(idx) ? (hs[idx] as HTMLElement | undefined) : undefined;
                        if (target) {
                          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          const prevBg = target.style.backgroundColor;
                          target.style.backgroundColor = 'rgba(24,90,189,0.18)';
                          window.setTimeout(() => { target.style.backgroundColor = prevBg; }, 900);
                        }
                      }
                      const tbl = t.closest('table');
                      setActiveTableEl(tbl && editorRef.current.contains(tbl) ? tbl : null);
                      setActiveImgEl(t instanceof HTMLImageElement && editorRef.current.contains(t) ? t : null);
                    }}
                    onKeyUp={() => {
                      const sel = window.getSelection();
                      const node = sel?.anchorNode;
                      const el = node ? (node.nodeType === 1 ? (node as HTMLElement) : node.parentElement) : null;
                      const tbl = el?.closest('table');
                      setActiveTableEl(tbl && editorRef.current?.contains(tbl) ? tbl : null);
                    }}
                    onMouseUp={handleEditorMouseUp}
                    style={{
                      fontFamily: docxMeta.isDocx ? 'Arial, Calibri, sans-serif' : fontFamily,
                      fontSize: docxMeta.isDocx ? '11pt' : `${fontSizePx}px`,
                      lineHeight: docxMeta.isDocx ? 1.15 : lineHeight,
                      columnCount: columns,
                      columnGap: '28px',
                      paddingTop: `${effectivePadTop}px`,
                      paddingLeft: `${effectivePadLR}px`,
                      paddingRight: `${effectivePadLR}px`,
                      paddingBottom: footnotesList.length > 0 ? '20px' : '56px',
                      minHeight: `${pageHeightPx - 24}px`,
                      cursor: formatPainterStyle ? 'crosshair' : 'text',
                    }}
                    className={`relative z-10 outline-none max-w-none [&_ins]:bg-emerald-100 [&_ins]:text-emerald-800 [&_ins]:underline [&_del]:bg-rose-100 [&_del]:text-rose-700 [&_del]:line-through ${
                      docxMeta.isDocx
                        ? 'luma-docx-canvas'
                        : 'prose [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[#185ABD] [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:my-3 [&_table]:w-full [&_table]:border-collapse'
                    } ${trackChanges ? 'caret-rose-600' : ''} ${
                      showNonPrinting ? '[&_p]:after:content-["¶"] [&_p]:after:text-sky-400/60 [&_p]:after:ml-1' : ''
                    }`}
                  />
                  {footnotesList.length > 0 && (
                    <div
                      ref={footnotesRef}
                      data-testid="word-footnotes-block"
                      style={{ marginLeft: `${effectivePadLR}px`, marginRight: `${effectivePadLR}px`, marginBottom: '48px' }}
                      className="relative z-10 border-t border-slate-300 pt-2 mt-2 space-y-0.5 text-[11px] text-slate-600 select-text"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Сноски</div>
                      {footnotesList.map((fn, fi) => (
                        <div key={fi} className="leading-snug">
                          <sup className="text-[#185ABD] font-bold mr-1">[{fi + 1}]</sup>
                          <span>{fn}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Right Revisions Panel (Per-hunk Accept / Reject) */}
        {showRevisions && (() => {
          const revNodes = editorRef.current
            ? Array.from(editorRef.current.querySelectorAll('ins, del')) as HTMLElement[]
            : [];
          void revTick;
          return (
            <div
              className={`w-64 shrink-0 border-l p-3 overflow-y-auto text-xs space-y-2.5 ${
                officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-200' : 'bg-white border-[#D1D1D1] text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-[#185ABD]">
                <span>Правки ({revNodes.length})</span>
                <button type="button" onClick={() => setShowRevisions(false)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
              </div>
              {revNodes.length === 0 ? (
                <div className="text-[11px] opacity-60">Нет активных исправлений. Включите «Режим правок», чтобы фиксировать вставки и удаления.</div>
              ) : (
                revNodes.map((node, i) => {
                  const isIns = node.tagName.toLowerCase() === 'ins';
                  const author = node.dataset.author || 'Пользователь';
                  const time = node.dataset.time || '';
                  return (
                    <div key={`${node.dataset.revId || i}_${revTick}`} className={`p-2 rounded-lg border space-y-1.5 ${isIns ? (officeDark ? 'bg-emerald-950/30 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200') : (officeDark ? 'bg-rose-950/30 border-rose-500/30' : 'bg-rose-50 border-rose-200')}`}>
                      <div className="flex items-center justify-between text-[10px] opacity-75">
                        <span className="font-bold">{isIns ? '+ Вставка' : '− Удаление'} · {author}</span>
                        <span>{time}</span>
                      </div>
                      <div className={`text-[11px] break-words ${isIns ? 'text-emerald-700' : 'text-rose-700 line-through'}`}>
                        {(node.textContent || '').slice(0, 120) || '∅'}
                      </div>
                      <div className="flex gap-2 pt-0.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            if (isIns) node.replaceWith(...Array.from(node.childNodes));
                            else node.remove();
                            syncFromDom();
                            setRevTick((t) => t + 1);
                          }}
                          className="text-emerald-600 font-semibold hover:underline cursor-pointer"
                        >
                          Принять
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isIns) node.remove();
                            else node.replaceWith(...Array.from(node.childNodes));
                            syncFromDom();
                            setRevTick((t) => t + 1);
                          }}
                          className="text-rose-600 font-semibold hover:underline cursor-pointer"
                        >
                          Отклонить
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          );
        })()}

        {/* Right Comments Pane */}
        {showComments && (
          <div
            className={`w-64 shrink-0 border-l p-3 overflow-y-auto text-xs space-y-2.5 ${
              officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-200' : 'bg-white border-[#D1D1D1] text-slate-800'
            }`}
          >
            <div className="flex items-center justify-between font-bold text-[#185ABD]">
              <span>Примечания ({comments.length})</span>
              <button type="button" onClick={() => setShowComments(false)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
            <div className="flex gap-1">
              <input
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newCommentText.trim()) {
                    onChangeComments([
                      { id: `c_${Date.now()}`, author: 'Вы', text: newCommentText.trim(), time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) },
                      ...comments,
                    ]);
                    setNewCommentText('');
                  }
                }}
                placeholder="Новое примечание..."
                className={`flex-1 px-2 py-1.5 rounded border text-xs outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-slate-50 border-zinc-300'}`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!newCommentText.trim()) return;
                  onChangeComments([
                    { id: `c_${Date.now()}`, author: 'Вы', text: newCommentText.trim(), time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) },
                    ...comments,
                  ]);
                  setNewCommentText('');
                }}
                className="px-2 rounded bg-[#185ABD] text-white font-bold cursor-pointer"
              >
                +
              </button>
            </div>
            {comments.map((c) => (
              <div key={c.id} className={`p-2.5 rounded-lg border space-y-1.5 ${officeDark ? 'bg-white/5 border-white/10' : 'bg-[#EFF6FF] border-[#BFDBFE]'}`}>
                <div className="flex items-center justify-between text-[10px] opacity-75">
                  <span className="font-bold">{c.author}</span>
                  <span>{c.time}</span>
                </div>
                <div className={c.resolved ? 'line-through opacity-55' : ''}>{c.text}</div>
                {Array.isArray(c.replies) && c.replies.length > 0 && (
                  <div className={`pl-2 border-l-2 space-y-1 ${officeDark ? 'border-white/15' : 'border-[#93C5FD]'}`}>
                    {c.replies.map((rp) => (
                      <div key={rp.id} className="text-[10px] leading-snug">
                        <span className="font-bold">{rp.author}</span> <span className="opacity-60">{rp.time}</span>: {rp.text}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-1 pt-0.5">
                  <input
                    value={replyDrafts[c.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      const val = (replyDrafts[c.id] || '').trim();
                      if (e.key === 'Enter' && val) {
                        onChangeComments(comments.map((x) => (x.id === c.id ? {
                          ...x,
                          replies: [...(x.replies || []), { id: `rp_${Date.now()}`, author: 'Вы', text: val, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }],
                        } : x)));
                        setReplyDrafts((prev) => ({ ...prev, [c.id]: '' }));
                      }
                    }}
                    placeholder="Ответить..."
                    className={`flex-1 min-w-0 px-1.5 py-0.5 rounded border text-[10px] outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = (replyDrafts[c.id] || '').trim();
                      if (!val) return;
                      onChangeComments(comments.map((x) => (x.id === c.id ? {
                        ...x,
                        replies: [...(x.replies || []), { id: `rp_${Date.now()}`, author: 'Вы', text: val, time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }],
                      } : x)));
                      setReplyDrafts((prev) => ({ ...prev, [c.id]: '' }));
                    }}
                    className="px-1.5 rounded bg-[#185ABD] text-white text-[10px] font-bold cursor-pointer"
                    title="Отправить ответ"
                  >
                    ↵
                  </button>
                </div>
                <div className="flex gap-2 pt-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onChangeComments(comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)))}
                    className="text-[#185ABD] hover:underline cursor-pointer"
                  >
                    {c.resolved ? 'Открыть' : 'Решено'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeComments(comments.filter((x) => x.id !== c.id))}
                    className="text-rose-500 hover:underline cursor-pointer"
                  >
                    Удалить
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* AUTHENTIC MS WORD FLOATING SELECTION MINI-TOOLBAR */}
      {miniBar && !readMode && (
        <div
          style={{ left: `${miniBar.x}px`, top: `${miniBar.y}px` }}
          onMouseDown={(e) => e.preventDefault()}
          className={`fixed z-[1150] flex items-center gap-0.5 px-1.5 py-1 rounded-lg border shadow-xl ${
            officeDark ? 'bg-[#252526] border-white/15 text-white' : 'bg-white border-[#C8C6C4] text-slate-800'
          }`}
        >
          <button type="button" onClick={() => exec('bold')} className="p-1.5 rounded hover:bg-[#185ABD]/15 cursor-pointer" title="Жирный (Ctrl+B)"><Bold className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => exec('italic')} className="p-1.5 rounded hover:bg-[#185ABD]/15 cursor-pointer" title="Курсив (Ctrl+I)"><Italic className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => exec('underline')} className="p-1.5 rounded hover:bg-[#185ABD]/15 cursor-pointer" title="Подчёркнутый (Ctrl+U)"><Underline className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => exec('hiliteColor', '#FEF08A')} className="p-1.5 rounded hover:bg-[#185ABD]/15 cursor-pointer" title="Выделить маркером"><Highlighter className="w-3.5 h-3.5 text-amber-500" /></button>
          <button type="button" onClick={() => exec('foreColor', '#185ABD')} className="px-1.5 py-0.5 rounded hover:bg-[#185ABD]/15 text-xs font-bold text-[#185ABD] cursor-pointer" title="Синий Word">A</button>
          <button type="button" onClick={() => exec('foreColor', '#C00000')} className="px-1.5 py-0.5 rounded hover:bg-[#185ABD]/15 text-xs font-bold text-[#C00000] cursor-pointer" title="Красный">A</button>
          <button
            type="button"
            onClick={() => {
              setShowComments(true);
              setMiniBar(null);
            }}
            className="p-1.5 rounded hover:bg-[#185ABD]/15 cursor-pointer"
            title="Добавить примечание"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#185ABD]" />
          </button>
          <button type="button" onClick={() => setMiniBar(null)} className="p-1 rounded hover:bg-black/10 cursor-pointer"><X className="w-3 h-3" /></button>
        </div>
      )}

      {/* IN-APP THEMED INSERT MODAL (WordArt, Shape, Hyperlink, Footnote, Bibliography, Cross-Ref) */}
      {insertModal && (
        <div
          className="absolute inset-0 z-[1150] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setInsertModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid={`word-modal-${insertModal.kind}`}
            className={`w-full max-w-md rounded-xl border shadow-2xl p-4 text-xs space-y-3 ${
              officeDark ? 'bg-[#252526] border-white/15 text-zinc-100' : 'bg-white border-[#C8C6C4] text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-2 border-current/10">
              <span className="font-bold text-[#185ABD] text-sm">
                {insertModal.kind === 'wordart' && 'Вставка WordArt'}
                {insertModal.kind === 'shape' && 'Вставка фигуры / выноски'}
                {insertModal.kind === 'hyperlink' && 'Вставка гиперссылки'}
                {insertModal.kind === 'footnote' && `Вставка сноски [${footnotesList.length + 1}]`}
                {insertModal.kind === 'bibliography' && 'Добавить источник в список литературы'}
                {insertModal.kind === 'xref' && 'Перекрёстная ссылка на заголовок'}
              </span>
              <button type="button" onClick={() => setInsertModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            {insertModal.kind === 'wordart' && (
              <>
                <input
                  autoFocus
                  value={insertModal.text}
                  onChange={(e) => setInsertModal({ ...insertModal, text: e.target.value })}
                  placeholder="Текст WordArt..."
                  className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {WORDART_PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => setInsertModal({ ...insertModal, preset: pr.id })}
                      className={`px-2 py-2 rounded border text-center cursor-pointer truncate ${
                        insertModal.preset === pr.id ? 'border-[#185ABD] ring-1 ring-[#185ABD] bg-[#EFF6FF] text-slate-900' : officeDark ? 'border-white/15' : 'border-zinc-200 bg-slate-50 text-slate-900'
                      }`}
                    >
                      <span style={{ ...Object.fromEntries(pr.style.split(';').map((p) => { const [k, v] = p.split(':'); return [k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]; })), fontSize: '15px' }}>
                        {pr.name}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setInsertModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                  <button
                    type="button"
                    onClick={() => {
                      const pr = WORDART_PRESETS.find((x) => x.id === insertModal.preset) || WORDART_PRESETS[0];
                      const txt = insertModal.text.trim();
                      if (txt) restoreAndInsertHtml(`<h1 style="${pr.style}">${escWordHtml(txt)}</h1><p></p>`);
                      setInsertModal(null);
                    }}
                    className="px-3 py-1.5 rounded bg-[#185ABD] text-white font-semibold cursor-pointer"
                  >
                    Вставить
                  </button>
                </div>
              </>
            )}

            {insertModal.kind === 'shape' && (
              <>
                <input
                  autoFocus
                  value={insertModal.text}
                  onChange={(e) => setInsertModal({ ...insertModal, text: e.target.value })}
                  placeholder="Подпись фигуры..."
                  className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                />
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { id: 'pill', label: 'Капсула' },
                    { id: 'callout', label: 'Выноска' },
                    { id: 'banner', label: 'Лента' },
                    { id: 'badge', label: 'Бейдж' },
                    { id: 'quote', label: 'Цитата' },
                  ] as const).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => setInsertModal({ ...insertModal, shape: sh.id })}
                      className={`px-2.5 py-1 rounded border cursor-pointer ${
                        insertModal.shape === sh.id ? 'bg-[#185ABD] text-white border-[#185ABD]' : officeDark ? 'border-white/15' : 'border-zinc-300'
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="opacity-70">Цвет:</span>
                  {['#185ABD', '#107C41', '#B7472A', '#7C3AED', '#D97706', '#334155'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setInsertModal({ ...insertModal, color: c })}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full cursor-pointer border-2 ${insertModal.color === c ? 'border-slate-900 scale-110' : 'border-transparent'}`}
                    />
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setInsertModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                  <button
                    type="button"
                    onClick={() => {
                      const txt = escWordHtml(insertModal.text.trim() || 'Акцент');
                      const c = insertModal.color;
                      const htmlMap = {
                        pill: `<div style="display:inline-block;padding:10px 20px;border-radius:999px;background:${c};color:#FFFFFF;font-weight:700;margin:8px 0">${txt}</div><p></p>`,
                        callout: `<div style="border-left:5px solid ${c};background:#F8FAFC;padding:12px 16px;border-radius:0 8px 8px 0;color:#0F172A;font-weight:600;margin:10px 0">${txt}</div><p></p>`,
                        banner: `<div style="background:${c};color:#FFFFFF;padding:12px 20px;border-radius:6px;text-align:center;font-weight:800;letter-spacing:0.04em;margin:10px 0">${txt}</div><p></p>`,
                        badge: `<span style="display:inline-block;padding:4px 12px;border-radius:6px;background:${c};color:#FFFFFF;font-weight:700;font-size:12px;margin:4px 2px">${txt}</span>&nbsp;`,
                        quote: `<blockquote style="border-left:4px solid ${c};padding:8px 16px;font-style:italic;color:#334155;margin:10px 0">«${txt}»</blockquote><p></p>`,
                      };
                      restoreAndInsertHtml(htmlMap[insertModal.shape]);
                      setInsertModal(null);
                    }}
                    className="px-3 py-1.5 rounded bg-[#185ABD] text-white font-semibold cursor-pointer"
                  >
                    Вставить
                  </button>
                </div>
              </>
            )}

            {insertModal.kind === 'hyperlink' && (() => {
              const u = insertModal.url.trim();
              const valid = /^https?:\/\/.+|^mailto:.+/i.test(u);
              return (
                <>
                  <label className="block space-y-1">
                    <span className="opacity-75">Отображаемый текст:</span>
                    <input
                      value={insertModal.text}
                      onChange={(e) => setInsertModal({ ...insertModal, text: e.target.value })}
                      placeholder="Например: Портал Luma"
                      className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="opacity-75">URL (https://, http:// или mailto:):</span>
                    <input
                      autoFocus
                      value={insertModal.url}
                      onChange={(e) => setInsertModal({ ...insertModal, url: e.target.value })}
                      placeholder="https://example.org"
                      className={`w-full px-2.5 py-1.5 rounded border outline-none font-mono ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                    />
                  </label>
                  {!valid && u.length > 0 && u !== 'https://' && (
                    <div className="text-[11px] text-rose-500">Адрес должен начинаться с https://, http:// или mailto:</div>
                  )}
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setInsertModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                    <button
                      type="button"
                      disabled={!valid}
                      onClick={() => {
                        const label = escWordHtml(insertModal.text.trim() || u);
                        restoreAndInsertHtml(`<a href="${escWordHtml(u)}" target="_blank" rel="noopener noreferrer" style="color:#185ABD;text-decoration:underline">${label}</a>&nbsp;`);
                        setInsertModal(null);
                      }}
                      className="px-3 py-1.5 rounded bg-[#185ABD] disabled:opacity-40 text-white font-semibold cursor-pointer"
                    >
                      Вставить ссылку
                    </button>
                  </div>
                </>
              );
            })()}

            {insertModal.kind === 'footnote' && (
              <>
                <textarea
                  autoFocus
                  rows={3}
                  value={insertModal.text}
                  onChange={(e) => setInsertModal({ ...insertModal, text: e.target.value })}
                  placeholder="Введите текст сноски (будет виден внизу листа и сохранён в word/footnotes.xml)..."
                  className={`w-full px-2.5 py-1.5 rounded border outline-none resize-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setInsertModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                  <button
                    type="button"
                    disabled={!insertModal.text.trim()}
                    onClick={() => {
                      const nextIdx = footnotesList.length + 1;
                      const note = escWordHtml(insertModal.text.trim());
                      restoreAndInsertHtml(`<sup data-footnote="${note}" class="text-[#185ABD] font-bold cursor-help" title="${note}">[${nextIdx}]</sup>&nbsp;`);
                      setInsertModal(null);
                    }}
                    className="px-3 py-1.5 rounded bg-[#185ABD] disabled:opacity-40 text-white font-semibold cursor-pointer"
                  >
                    Вставить сноску
                  </button>
                </div>
              </>
            )}

            {insertModal.kind === 'bibliography' && (
              <>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    value={insertModal.author}
                    onChange={(e) => setInsertModal({ ...insertModal, author: e.target.value })}
                    placeholder="Автор / стандарт (напр. Иванов И. И.)"
                    className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                  />
                  <input
                    value={insertModal.title}
                    onChange={(e) => setInsertModal({ ...insertModal, title: e.target.value })}
                    placeholder="Название книги или статьи"
                    className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={insertModal.publisher}
                      onChange={(e) => setInsertModal({ ...insertModal, publisher: e.target.value })}
                      placeholder="Издательство / источник"
                      className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                    />
                    <input
                      value={insertModal.year}
                      onChange={(e) => setInsertModal({ ...insertModal, year: e.target.value })}
                      placeholder="Год"
                      className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setInsertModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                  <button
                    type="button"
                    onClick={() => {
                      const entry = `${escWordHtml(insertModal.author.trim())}. ${escWordHtml(insertModal.title.trim())}. — ${escWordHtml(insertModal.publisher.trim())}, ${escWordHtml(insertModal.year.trim())}.`;
                      restoreAndInsertHtml(`<h2>Список использованной литературы</h2><ol><li>${entry}</li></ol><p></p>`);
                      setInsertModal(null);
                    }}
                    className="px-3 py-1.5 rounded bg-[#185ABD] text-white font-semibold cursor-pointer"
                  >
                    Добавить по ГОСТ
                  </button>
                </div>
              </>
            )}

            {insertModal.kind === 'xref' && (
              <>
                {stats.headings.length === 0 ? (
                  <div className="opacity-70">В документе пока нет заголовков (Заголовок 1–3). Примените стиль заголовка на вкладке «Главная».</div>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1">
                    {stats.headings.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          restoreAndInsertHtml(`<span style="color:#185ABD;text-decoration:underline;cursor:pointer" data-xref-heading="${h.id}">см. раздел «${escWordHtml(h.text)}»</span>&nbsp;`);
                          setInsertModal(null);
                        }}
                        style={{ paddingLeft: `${8 + (h.level - 1) * 12}px` }}
                        className="w-full text-left py-1.5 pr-2 rounded border border-transparent hover:border-[#185ABD]/40 hover:bg-[#EFF6FF] hover:text-slate-900 cursor-pointer truncate"
                      >
                        {h.text}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex justify-end">
                  <button type="button" onClick={() => setInsertModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Закрыть</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MS WORD CLICKABLE STATISTICS DIALOG */}
      {showStatsModal && (
        <div
          className="absolute inset-0 z-[1140] bg-black/35 flex items-center justify-center p-4"
          onClick={() => setShowStatsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-72 rounded-xl border shadow-2xl p-4 text-xs space-y-2.5 ${
              officeDark ? 'bg-[#252526] border-white/15 text-white' : 'bg-white border-[#C8C6C4] text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-2 border-current/10">
              <span className="font-bold text-[#185ABD] text-sm">Статистика документа</span>
              <button type="button" onClick={() => setShowStatsModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-1.5 font-mono">
              <div className="flex justify-between"><span className="opacity-70">Страниц ({paperSize}):</span><span className="font-bold">{stats.pages}</span></div>
              <div className="flex justify-between"><span className="opacity-70">Слов:</span><span className="font-bold">{stats.words}</span></div>
              <div className="flex justify-between"><span className="opacity-70">Знаков (без пробелов):</span><span className="font-bold">{stats.charsNoSpace}</span></div>
              <div className="flex justify-between"><span className="opacity-70">Знаков (с пробелами):</span><span className="font-bold">{stats.chars}</span></div>
              <div className="flex justify-between"><span className="opacity-70">Абзацев:</span><span className="font-bold">{stats.paragraphs}</span></div>
              <div className="flex justify-between"><span className="opacity-70">Время чтения:</span><span className="font-bold">~{stats.readMin} мин</span></div>
            </div>
            <button
              type="button"
              onClick={() => setShowStatsModal(false)}
              className="w-full py-1.5 rounded-lg bg-[#185ABD] text-white font-semibold cursor-pointer"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}

      {/* AUTHENTIC MICROSOFT WORD BLUE STATUS BAR */}
      <div className="h-7 px-3 bg-[#185ABD] text-white text-[11px] flex items-center justify-between shrink-0 gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="whitespace-nowrap">Страница {Math.min(currentPage, stats.pages)} из {stats.pages}</span>
          <button
            type="button"
            onClick={() => setShowStatsModal(true)}
            title="Нажмите, чтобы открыть полную статистику Word"
            className="hover:bg-white/15 px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap font-medium"
          >
            Слов: {stats.words}
          </button>
          <span className="hidden md:inline opacity-85 whitespace-nowrap">Русский (Россия)</span>
          <span className="hidden lg:inline opacity-75 whitespace-nowrap">Ctrl+S · Ctrl+F · Ctrl+Enter</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setFocusMode((v) => !v)}
            className={`px-1.5 py-0.5 rounded cursor-pointer ${focusMode ? 'bg-white/25 font-bold' : 'hover:bg-white/15'}`}
            title="Режим фокусировки"
          >
            Фокус
          </button>
          <button
            type="button"
            onClick={() => {
              setReadMode(true);
              setViewMode('read');
            }}
            className={`px-1.5 py-0.5 rounded cursor-pointer ${readMode ? 'bg-white/25 font-bold' : 'hover:bg-white/15'}`}
          >
            Чтение
          </button>
          <button
            type="button"
            onClick={() => {
              setReadMode(false);
              setViewMode('print');
            }}
            className={`px-1.5 py-0.5 rounded cursor-pointer ${!readMode && viewMode === 'print' ? 'bg-white/25 font-bold' : 'hover:bg-white/15'}`}
          >
            Разметка
          </button>
          <button
            type="button"
            onClick={() => {
              setReadMode(false);
              setViewMode('web');
            }}
            className={`px-1.5 py-0.5 rounded cursor-pointer hidden sm:inline ${!readMode && viewMode === 'web' ? 'bg-white/25 font-bold' : 'hover:bg-white/15'}`}
          >
            Веб
          </button>
          <span className="opacity-40">|</span>
          <button type="button" onClick={() => setZoom((z) => Math.max(50, z - 10))} className="px-1 hover:bg-white/15 rounded cursor-pointer">−</button>
          <input
            type="range"
            min={50}
            max={200}
            step={10}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-16 accent-white cursor-pointer"
          />
          <button type="button" onClick={() => setZoom((z) => Math.min(200, z + 10))} className="px-1 hover:bg-white/15 rounded cursor-pointer">+</button>
          <span className="font-mono w-9 text-right">{zoom}%</span>
        </div>
      </div>
    </div>
  );
};
