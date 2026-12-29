import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDownAZ, ArrowUpZA, BarChart3, Bold,
  Columns, Copy, Eraser, Filter, Italic, Lock, MessageSquare, PieChart, Plus,
  Rows, Search, Sigma, Sparkles, Table2, Trash2, TrendingUp, Underline, Undo2, Unlock, WrapText, X,
} from 'lucide-react';
import {
  CellMeta, colIndexToLetter, ExcelChartDef,
  formatExcelDisplayValue, makeCellKey, OfficePivotConfig, OfficeSheet, RibbonBigBtn, RibbonGroup, RibbonSmallBtn,
} from './officeTypes';
import {
  computeSheetEvaluations, extractFormulaCellRefs, FORMULA_SIGNATURES,
  FormulaCatalogItem, FULL_EXCEL_FORMULA_CATALOG,
} from './excelFormulas';

export type ExcelRibbonTab = 'home' | 'insert' | 'page' | 'formulas' | 'data' | 'review' | 'view';

export interface LumaExcelEditorProps {
  officeDark: boolean;
  sheets: OfficeSheet[];
  activeSheetIdx: number;
  onChangeActiveSheetIdx: (idx: number) => void;
  onChangeSheets: (sheets: OfficeSheet[]) => void;
  onNotify?: (title: string, body: string, level?: 'info' | 'ok' | 'warn' | 'danger') => void;
  tellMeCommand?: { cmd: string; seq: number } | null;
}

const EXCEL_GREEN = '#107C41';

const FILL_COLORS = ['#FFFFFF', '#E6F4EA', '#DBEAFE', '#FEF3C7', '#FEE2E2', '#F3E8FF', '#107C41', '#185ABD', '#1F2937'];
const FONT_COLORS = ['#111827', '#107C41', '#185ABD', '#B91C1C', '#B45309', '#6D28D9', '#FFFFFF'];

const FORMULA_CATEGORIES: ('Все' | FormulaCatalogItem['cat'])[] = [
  'Все', 'Excel 365', 'Математика', 'Статистика', 'Логика', 'Поиск', 'Финансы', 'Текст', 'Дата и время', 'Инженерные',
];

const REF_RING_COLORS = ['#2563EB', '#DC2626', '#9333EA', '#D97706', '#0D9488'];

type CondFmtMode = 'none' | 'databars' | 'colorscale' | 'duplicates' | 'gt_avg';

export const LumaExcelEditor: React.FC<LumaExcelEditorProps> = ({
  officeDark,
  sheets,
  activeSheetIdx,
  onChangeActiveSheetIdx,
  onChangeSheets,
  onNotify,
  tellMeCommand,
}) => {
  const sheet = sheets[activeSheetIdx] || sheets[0];
  const [tab, setTab] = useState<ExcelRibbonTab>('home');
  const [selStart, setSelStart] = useState({ col: 0, row: 0 });
  const [selEnd, setSelEnd] = useState({ col: 0, row: 0 });
  const [draggingSel, setDraggingSel] = useState(false);
  const [fillDragging, setFillDragging] = useState(false);
  const [editingCell, setEditingCell] = useState<string | null>(null);
  const [showGridlines, setShowGridlines] = useState(true);
  const [showHeaders, setShowHeaders] = useState(true);
  const [showFormulaBar, setShowFormulaBar] = useState(true);
  const [showFormulasMode, setShowFormulasMode] = useState(false);
  const [condFmt, setCondFmt] = useState<CondFmtMode>('none');
  const [filterEnabled, setFilterEnabled] = useState(false);
  const [filterCol, setFilterCol] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [fxWizardOpen, setFxWizardOpen] = useState(false);
  const [fxSearch, setFxSearch] = useState('');
  const [fxCategory, setFxCategory] = useState<'Все' | FormulaCatalogItem['cat']>('Все');
  const [formulaFocused, setFormulaFocused] = useState(false);
  const [nameMgrOpen, setNameMgrOpen] = useState(false);
  const [newNameKey, setNewNameKey] = useState('');
  const [newNameVal, setNewNameVal] = useState('');
  const [pivotModalOpen, setPivotModalOpen] = useState(false);
  const [pivotDraft, setPivotDraft] = useState<OfficePivotConfig>({
    sourceSheet: sheet.name, rowCol: 0, valCol: 1, op: 'sum', pctOfTotal: true,
  });
  const [editingChartId, setEditingChartId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [clipboardRange, setClipboardRange] = useState<{ cells: Record<string, string>; w: number; h: number } | null>(null);
  const [undoStack, setUndoStack] = useState<OfficeSheet[][]>([]);
  const [excelModal, setExcelModal] = useState<
    | null
    | { kind: 'validation'; value: string }
    | { kind: 'note'; value: string }
    | { kind: 'rename'; idx: number; value: string }
    | { kind: 'textToCols'; delim: ',' | ';' | '\t' | ' ' }
    | { kind: 'cellSize'; colWidth: string; rowHeight: string }
  >(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findIdx, setFindIdx] = useState(0);
  const [tabMenu, setTabMenu] = useState<{ idx: number; x: number; y: number } | null>(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const gridWrapRef = useRef<HTMLDivElement | null>(null);
  const formulaInputRef = useRef<HTMLInputElement | null>(null);
  const resizeGuardRef = useRef(false);

  useEffect(() => {
    if (!tellMeCommand) return;
    const c = tellMeCommand.cmd;
    if (c === 'formula') { setTab('formulas'); setFxWizardOpen(true); }
    if (c === 'chart') { setTab('insert'); addChart('bar'); }
    if (c === 'filter') { setTab('data'); setFilterEnabled(true); }
    if (c === 'pivot') { setTab('insert'); buildPivotSheet(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tellMeCommand]);

  const pushUndoSnapshot = () => {
    setUndoStack((prev) => {
      const snap = JSON.parse(JSON.stringify(sheets)) as OfficeSheet[];
      return [...prev.slice(-24), snap];
    });
  };

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      onChangeSheets(last);
      return prev.slice(0, -1);
    });
  };

  const updateSheet = (updater: (s: OfficeSheet) => OfficeSheet, recordUndo = true) => {
    if (recordUndo) pushUndoSnapshot();
    onChangeSheets(sheets.map((s, i) => (i === activeSheetIdx ? updater(s) : s)));
  };

  const activeKey = makeCellKey(selStart.col, selStart.row);
  const activeRaw = sheet.cells[activeKey] || '';
  const activeStyle = sheet.styles?.[activeKey] || {};

  const selBounds = useMemo(() => {
    const r1 = Math.min(selStart.row, selEnd.row);
    const r2 = Math.max(selStart.row, selEnd.row);
    const c1 = Math.min(selStart.col, selEnd.col);
    const c2 = Math.max(selStart.col, selEnd.col);
    return { r1, r2, c1, c2 };
  }, [selStart, selEnd]);

  const selectedKeys = useMemo(() => {
    const out: string[] = [];
    for (let r = selBounds.r1; r <= selBounds.r2; r++) {
      for (let c = selBounds.c1; c <= selBounds.c2; c++) {
        out.push(makeCellKey(c, r));
      }
    }
    return out;
  }, [selBounds]);

  const nameBoxLabel =
    selBounds.r1 === selBounds.r2 && selBounds.c1 === selBounds.c2
      ? activeKey
      : `${makeCellKey(selBounds.c1, selBounds.r1)}:${makeCellKey(selBounds.c2, selBounds.r2)}`;

  const setCellRaw = (key: string, val: string, recordUndo = true) => {
    if (sheet.protected) {
      onNotify?.('Excel · Защита листа', 'Лист защищён. Снимите защиту на вкладке «Рецензирование».', 'warn');
      return;
    }
    updateSheet((s) => {
      const nextCells = { ...s.cells };
      if (val === '') delete nextCells[key];
      else nextCells[key] = val;
      return { ...s, cells: nextCells };
    }, recordUndo);
  };

  const applyStyleToSelection = (patch: Partial<CellMeta>) => {
    if (sheet.protected) return;
    updateSheet((s) => {
      const nextStyles = { ...(s.styles || {}) };
      for (const k of selectedKeys) {
        nextStyles[k] = { ...(nextStyles[k] || {}), ...patch };
      }
      return { ...s, styles: nextStyles };
    });
  };

  // Evaluate all displayed values including cross-sheet refs, definedNames, and Excel 365 dynamic array spills
  const evalResult = useMemo(() => computeSheetEvaluations(sheet, sheets), [sheet, sheets]);
  const evaluatedMap = evalResult.values;
  const spillOwners = evalResult.spillOwners;

  const formulaToken = useMemo(() => {
    if (!activeRaw.trim().startsWith('=')) return '';
    const m = /([A-Za-zА-Яа-яЁё_.]+)$/.exec(activeRaw);
    return m ? m[1].toUpperCase() : '';
  }, [activeRaw]);

  const formulaSuggestions = useMemo(() => {
    if (!formulaFocused || !formulaToken) return [];
    return FULL_EXCEL_FORMULA_CATALOG.filter(
      (f) => f.ru.toUpperCase().startsWith(formulaToken) || f.en.toUpperCase().startsWith(formulaToken),
    ).slice(0, 6);
  }, [formulaFocused, formulaToken]);

  const activeFormulaSig = useMemo(() => {
    if (!formulaFocused || !activeRaw.trim().startsWith('=')) return '';
    const calls = [...activeRaw.matchAll(/([A-Za-zА-Яа-яЁё_.]+)\(/g)];
    const last = calls.at(-1)?.[1]?.toUpperCase();
    if (!last) return '';
    const cat = FULL_EXCEL_FORMULA_CATALOG.find((f) => f.en === last || f.ru === last);
    const enKey = cat?.en || last;
    return FORMULA_SIGNATURES[enKey] || '';
  }, [formulaFocused, activeRaw]);

  const activeRefColorMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!formulaFocused || !activeRaw.trim().startsWith('=')) return map;
    const refs = extractFormulaCellRefs(activeRaw);
    refs.forEach((tok, idx) => {
      const clr = REF_RING_COLORS[idx % REF_RING_COLORS.length];
      if (tok.includes(':')) {
        const [a, b] = tok.split(':');
        const m1 = /^([A-Z]+)(\d+)$/.exec(a), m2 = /^([A-Z]+)(\d+)$/.exec(b);
        if (m1 && m2) {
          const cA = m1[1].split('').reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1;
          const cB = m2[1].split('').reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1;
          const rA = Number(m1[2]) - 1, rB = Number(m2[2]) - 1;
          for (let r = Math.min(rA, rB); r <= Math.min(Math.max(rA, rB), rA + 60); r++) {
            for (let c = Math.min(cA, cB); c <= Math.min(Math.max(cA, cB), cA + 20); c++) {
              map.set(makeCellKey(c, r), clr);
            }
          }
        }
      } else {
        map.set(tok, clr);
      }
    });
    return map;
  }, [formulaFocused, activeRaw]);

  const filteredFormulaCatalog = useMemo(() => {
    const q = fxSearch.trim().toLowerCase();
    return FULL_EXCEL_FORMULA_CATALOG.filter((f) => {
      if (fxCategory !== 'Все' && f.cat !== fxCategory) return false;
      if (!q) return true;
      return (
        f.ru.toLowerCase().includes(q) ||
        f.en.toLowerCase().includes(q) ||
        f.desc.toLowerCase().includes(q) ||
        f.cat.toLowerCase().includes(q)
      );
    });
  }, [fxSearch, fxCategory]);

  // Live Excel Status Bar stats for currently selected range (Min / Max / Average / Count / Sum!)
  const selectionStats = useMemo(() => {
    const nums: number[] = [];
    let nonEmpty = 0;
    for (const k of selectedKeys) {
      const v = evaluatedMap[k] ?? '';
      if (v.trim() !== '') {
        nonEmpty++;
        const n = Number(v.replace(/\s/g, '').replace(',', '.'));
        if (!Number.isNaN(n)) nums.push(n);
      }
    }
    const sum = nums.reduce((a, b) => a + b, 0);
    const avg = nums.length ? sum / nums.length : 0;
    const min = nums.length ? Math.min(...nums) : 0;
    const max = nums.length ? Math.max(...nums) : 0;
    return { count: nonEmpty, numCount: nums.length, sum, avg, min, max };
  }, [selectedKeys, evaluatedMap]);

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [] as { key: string; col: number; row: number }[];
    const hits: { key: string; col: number; row: number }[] = [];
    for (let r = 0; r < sheet.rows; r++) {
      for (let c = 0; c < sheet.cols; c++) {
        const k = makeCellKey(c, r);
        const raw = (sheet.cells[k] || '').toLowerCase();
        const ev = (evaluatedMap[k] || '').toLowerCase();
        if (raw.includes(q) || ev.includes(q)) hits.push({ key: k, col: c, row: r });
      }
    }
    return hits;
  }, [findQuery, sheet.rows, sheet.cols, sheet.cells, evaluatedMap]);

  const jumpToFindMatch = (nextIdx: number) => {
    if (findMatches.length === 0) return;
    const i = ((nextIdx % findMatches.length) + findMatches.length) % findMatches.length;
    setFindIdx(i);
    const m = findMatches[i];
    setSelStart({ col: m.col, row: m.row });
    setSelEnd({ col: m.col, row: m.row });
  };

  const replaceCurrentMatch = () => {
    if (!findQuery.trim() || findMatches.length === 0 || sheet.protected) return;
    const i = ((findIdx % findMatches.length) + findMatches.length) % findMatches.length;
    const m = findMatches[i];
    const orig = sheet.cells[m.key] ?? evaluatedMap[m.key] ?? '';
    const escRe = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const updated = orig.replace(new RegExp(escRe, 'i'), () => replaceQuery);
    setCellRaw(m.key, updated);
    onNotify?.('Excel · Замена', `Ячейка ${m.key} обновлена`, 'ok');
  };

  const replaceAllMatches = () => {
    if (!findQuery.trim() || findMatches.length === 0 || sheet.protected) return;
    const escRe = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escRe, 'gi');
    let count = 0;
    updateSheet((s) => {
      const nc = { ...s.cells };
      for (const m of findMatches) {
        const orig = nc[m.key] || '';
        if (re.test(orig)) {
          re.lastIndex = 0;
          nc[m.key] = orig.replace(re, () => replaceQuery);
          count++;
        }
      }
      return { ...s, cells: nc };
    });
    onNotify?.('Excel · Замена', `Заменено ячеек: ${count}`, 'ok');
  };

  // Numeric stats across sheet for Conditional Formatting (Data Bars / Color Scale / Duplicates)
  const sheetCondStats = useMemo(() => {
    const freq = new Map<string, number>();
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let cnt = 0;
    for (const v of Object.values(evaluatedMap)) {
      const t = v.trim();
      if (!t) continue;
      freq.set(t.toLowerCase(), (freq.get(t.toLowerCase()) || 0) + 1);
      const n = Number(t.replace(/\s/g, '').replace(',', '.'));
      if (!Number.isNaN(n)) {
        if (n < min) min = n;
        if (n > max) max = n;
        sum += n;
        cnt++;
      }
    }
    return { freq, min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 100, avg: cnt ? sum / cnt : 0 };
  }, [evaluatedMap]);

  // Smart AutoSum (sums contiguous numbers above or left of active cell)
  const runAutoSum = (fnName: 'СУММ' | 'СРЗНАЧ' | 'СЧЁТ' | 'МАКС' | 'МИН' = 'СУММ') => {
    const { col, row } = selStart;
    if (selBounds.r1 !== selBounds.r2 || selBounds.c1 !== selBounds.c2) {
      const targetKey = makeCellKey(selBounds.c1, selBounds.r2 + 1);
      setCellRaw(targetKey, `=${fnName}(${makeCellKey(selBounds.c1, selBounds.r1)}:${makeCellKey(selBounds.c2, selBounds.r2)})`);
      setSelStart({ col: selBounds.c1, row: selBounds.r2 + 1 });
      setSelEnd({ col: selBounds.c1, row: selBounds.r2 + 1 });
      return;
    }
    let startR = row - 1;
    while (startR >= 0 && (sheet.cells[makeCellKey(col, startR)] || '').trim() !== '') startR--;
    startR++;
    if (startR < row) {
      setCellRaw(activeKey, `=${fnName}(${makeCellKey(col, startR)}:${makeCellKey(col, row - 1)})`);
    } else {
      setCellRaw(activeKey, `=${fnName}(B2:B7)`);
    }
  };

  // Smart Fill Handle Down/Right with number increment & formula relative row shift!
  const performFillTo = (targetCol: number, targetRow: number) => {
    if (sheet.protected) return;
    const baseRaw = sheet.cells[activeKey] || '';
    if (!baseRaw) return;
    updateSheet((s) => {
      const nextCells = { ...s.cells };
      const nextStyles = { ...(s.styles || {}) };
      const baseStyle = s.styles?.[activeKey];
      const baseNum = Number(baseRaw.replace(',', '.'));
      const isNum = !baseRaw.startsWith('=') && !Number.isNaN(baseNum) && baseRaw.trim() !== '';

      const rEnd = Math.max(selStart.row, targetRow);
      const cEnd = Math.max(selStart.col, targetCol);
      for (let r = selStart.row; r <= rEnd; r++) {
        for (let c = selStart.col; c <= cEnd; c++) {
          if (r === selStart.row && c === selStart.col) continue;
          const k = makeCellKey(c, r);
          const dr = r - selStart.row;
          const dc = c - selStart.col;
          if (isNum) {
            nextCells[k] = String(baseNum + dr + dc);
          } else if (baseRaw.startsWith('=')) {
            nextCells[k] = baseRaw.replace(/([A-Za-z]+)(\d+)/g, (_m, colStr: string, rowStr: string) => {
              const newRow = Math.max(1, parseInt(rowStr, 10) + dr);
              return `${colStr}${newRow}`;
            });
          } else {
            nextCells[k] = baseRaw;
          }
          if (baseStyle) nextStyles[k] = { ...baseStyle };
        }
      }
      return { ...s, cells: nextCells, styles: nextStyles };
    });
    setSelEnd({ col: Math.max(selStart.col, targetCol), row: Math.max(selStart.row, targetRow) });
  };

  // Format as Table preset
  const applyTableStyle = (headerBg: string, stripeBg: string) => {
    updateSheet((s) => {
      const nextStyles = { ...(s.styles || {}) };
      const r1 = selBounds.r1;
      const r2 = Math.max(selBounds.r2, r1 + 6);
      const c1 = selBounds.c1;
      const c2 = Math.max(selBounds.c2, c1 + 4);
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const k = makeCellKey(c, r);
          if (r === r1) {
            nextStyles[k] = { ...(nextStyles[k] || {}), bold: true, bg: headerBg, color: '#ffffff', border: 'all' };
          } else {
            nextStyles[k] = { ...(nextStyles[k] || {}), bg: (r - r1) % 2 === 0 ? stripeBg : '#ffffff', color: '#111827', border: 'all' };
          }
        }
      }
      return { ...s, styles: nextStyles };
    });
    onNotify?.('Excel · Формат таблицы', 'Применён стиль таблицы Excel к диапазону', 'ok');
  };

  // Sort rows by active column (preserving row 1 header!)
  const sortByActiveCol = (asc: boolean) => {
    if (sheet.protected) return;
    const col = selStart.col;
    const populatedRows: number[] = [];
    for (let r = 1; r < sheet.rows; r++) {
      let hasData = false;
      for (let c = 0; c < sheet.cols; c++) {
        if ((sheet.cells[makeCellKey(c, r)] || '').trim() !== '') {
          hasData = true;
          break;
        }
      }
      if (hasData) populatedRows.push(r);
    }
    const rowData = populatedRows.map((r) => {
      const vals: string[] = [];
      const sts: (CellMeta | undefined)[] = [];
      for (let c = 0; c < sheet.cols; c++) {
        const k = makeCellKey(c, r);
        vals.push(sheet.cells[k] || '');
        sts.push(sheet.styles?.[k]);
      }
      return { sortVal: evaluatedMap[makeCellKey(col, r)] || '', vals, sts };
    });
    rowData.sort((a, b) => {
      const na = Number(a.sortVal.replace(',', '.'));
      const nb = Number(b.sortVal.replace(',', '.'));
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return asc ? na - nb : nb - na;
      return asc ? a.sortVal.localeCompare(b.sortVal, 'ru') : b.sortVal.localeCompare(a.sortVal, 'ru');
    });
    updateSheet((s) => {
      const nextCells = { ...s.cells };
      const nextStyles = { ...(s.styles || {}) };
      populatedRows.forEach((origRow, i) => {
        for (let c = 0; c < s.cols; c++) {
          const k = makeCellKey(c, origRow);
          const v = rowData[i].vals[c];
          if (v) nextCells[k] = v;
          else delete nextCells[k];
          if (rowData[i].sts[c]) nextStyles[k] = rowData[i].sts[c]!;
        }
      });
      return { ...s, cells: nextCells, styles: nextStyles };
    });
    onNotify?.('Excel · Сортировка', `Столбец ${colIndexToLetter(col)} отсортирован (${asc ? 'А→Я' : 'Я→А'})`, 'ok');
  };

  // Remove duplicate rows
  const removeDuplicates = () => {
    const seen = new Set<string>();
    let removed = 0;
    updateSheet((s) => {
      const nextCells = { ...s.cells };
      for (let r = 1; r < s.rows; r++) {
        const sig = Array.from({ length: s.cols }, (_, c) => (s.cells[makeCellKey(c, r)] || '').trim()).join('|');
        if (sig.replace(/\|/g, '') === '') continue;
        if (seen.has(sig.toLowerCase())) {
          removed++;
          for (let c = 0; c < s.cols; c++) delete nextCells[makeCellKey(c, r)];
        } else {
          seen.add(sig.toLowerCase());
        }
      }
      return { ...s, cells: nextCells };
    });
    onNotify?.('Excel · Дубликаты', removed > 0 ? `Удалено дубликатов строк: ${removed}` : 'Повторяющихся строк не найдено', 'ok');
  };

  const computePivotCells = (cfg: OfficePivotConfig) => {
    const srcSheet = sheets.find((s) => s.name === cfg.sourceSheet) || sheet;
    const srcEval = computeSheetEvaluations(srcSheet, sheets).values;
    const allowed = cfg.selectedFilters?.length ? new Set(cfg.selectedFilters) : null;
    const groups = new Map<string, { nums: number[]; count: number }>();
    const colKeys = new Set<string>();
    const rowKeys = new Set<string>();
    for (let r = 1; r < srcSheet.rows; r++) {
      const k1 = (srcEval[makeCellKey(cfg.rowCol, r)] || '').trim();
      if (!k1 || k1.toUpperCase() === 'ИТОГО' || k1.toUpperCase() === 'ОБЩИЙ ИТОГ') continue;
      if (cfg.filterCol != null && allowed) {
        const fv = (srcEval[makeCellKey(cfg.filterCol, r)] || '').trim();
        if (!allowed.has(fv)) continue;
      }
      const k2 = cfg.rowCol2 != null ? (srcEval[makeCellKey(cfg.rowCol2, r)] || '').trim() : '';
      const rk = k2 ? `${k1} / ${k2}` : k1;
      const ck = cfg.colCol != null ? (srcEval[makeCellKey(cfg.colCol, r)] || '—').trim() || '—' : '__ALL__';
      rowKeys.add(rk);
      colKeys.add(ck);
      const rawV = (srcEval[makeCellKey(cfg.valCol, r)] || '').replace(/\s/g, '').replace(/[₽$€%]/g, '').replace(',', '.');
      const num = Number(rawV);
      const bKey = `${rk}\x00${ck}`;
      const b = groups.get(bKey) || { nums: [], count: 0 };
      b.count++;
      if (rawV !== '' && !Number.isNaN(num)) b.nums.push(num);
      groups.set(bKey, b);
    }
    const agg = (b?: { nums: number[]; count: number }): number => {
      if (!b) return 0;
      if (cfg.op === 'count') return b.count;
      if (!b.nums.length) return 0;
      if (cfg.op === 'sum') return b.nums.reduce((a, x) => a + x, 0);
      if (cfg.op === 'avg') return Math.round((b.nums.reduce((a, x) => a + x, 0) / b.nums.length) * 100) / 100;
      if (cfg.op === 'min') return Math.min(...b.nums);
      return Math.max(...b.nums);
    };
    const sortedCols = cfg.colCol != null ? [...colKeys].sort((a, b) => a.localeCompare(b, 'ru')) : ['__ALL__'];
    const opLabel = { sum: 'Сумма', count: 'Кол-во', avg: 'Среднее', min: 'Мин', max: 'Макс' }[cfg.op];
    const pivotCells: Record<string, string> = {};
    const pivotStyles: Record<string, CellMeta> = {};
    pivotCells['A1'] = srcEval[makeCellKey(cfg.rowCol, 0)] || 'Группа';
    pivotStyles['A1'] = { bold: true, bg: '#107C41', color: '#FFFFFF' };
    sortedCols.forEach((ck, ci) => {
      const k = makeCellKey(ci + 1, 0);
      pivotCells[k] = cfg.colCol != null ? `${ck} (${opLabel})` : opLabel;
      pivotStyles[k] = { bold: true, bg: '#107C41', color: '#FFFFFF' };
    });
    const totColIdx = sortedCols.length + 1;
    if (cfg.colCol != null) {
      pivotCells[makeCellKey(totColIdx, 0)] = 'Итого';
      pivotStyles[makeCellKey(totColIdx, 0)] = { bold: true, bg: '#107C41', color: '#FFFFFF' };
    }
    const pctColIdx = cfg.colCol != null ? totColIdx + 1 : totColIdx;
    if (cfg.pctOfTotal) {
      pivotCells[makeCellKey(pctColIdx, 0)] = '% от итога';
      pivotStyles[makeCellKey(pctColIdx, 0)] = { bold: true, bg: '#107C41', color: '#FFFFFF' };
    }
    let grandSum = 0;
    const rowSums: number[] = [];
    const rList = [...rowKeys];
    rList.forEach((rk) => {
      const rs = sortedCols.reduce((s, ck) => s + agg(groups.get(`${rk}\x00${ck}`)), 0);
      rowSums.push(rs);
      grandSum += rs;
    });
    rList.forEach((rk, ri) => {
      const rowNum = ri + 1;
      pivotCells[makeCellKey(0, rowNum)] = rk;
      sortedCols.forEach((ck, ci) => {
        const k = makeCellKey(ci + 1, rowNum);
        pivotCells[k] = String(agg(groups.get(`${rk}\x00${ck}`)));
        pivotStyles[k] = { format: 'number' };
      });
      if (cfg.colCol != null) {
        pivotCells[makeCellKey(totColIdx, rowNum)] = String(rowSums[ri]);
        pivotStyles[makeCellKey(totColIdx, rowNum)] = { bold: true, format: 'number' };
      }
      if (cfg.pctOfTotal) {
        pivotCells[makeCellKey(pctColIdx, rowNum)] = grandSum ? `${Math.round((rowSums[ri] / grandSum) * 1000) / 10}%` : '0%';
      }
    });
    const lastR = rList.length + 1;
    pivotCells[makeCellKey(0, lastR)] = 'ОБЩИЙ ИТОГ';
    pivotStyles[makeCellKey(0, lastR)] = { bold: true, bg: '#E6F4EA' };
    sortedCols.forEach((_, ci) => {
      const colL = colIndexToLetter(ci + 1);
      const k = makeCellKey(ci + 1, lastR);
      pivotCells[k] = lastR > 1 ? `=SUM(${colL}2:${colL}${lastR})` : '0';
      pivotStyles[k] = { bold: true, bg: '#E6F4EA', format: 'number' };
    });
    return { pivotCells, pivotStyles, rows: Math.max(25, lastR + 6), cols: Math.max(8, pctColIdx + 2), groupCount: rList.length };
  };

  // Open Interactive Pivot Builder modal
  const buildPivotSheet = () => {
    setPivotDraft({
      sourceSheet: sheet.name,
      rowCol: selBounds.c1,
      valCol: Math.min(sheet.cols - 1, selBounds.c1 + 1),
      op: 'sum',
      pctOfTotal: true,
    });
    setPivotModalOpen(true);
  };

  const createPivotFromDraft = () => {
    const built = computePivotCells(pivotDraft);
    const newSheet: OfficeSheet = {
      name: `Сводная ${sheets.length + 1}`,
      rows: built.rows,
      cols: built.cols,
      freezeHeader: true,
      cells: built.pivotCells,
      styles: built.pivotStyles,
      pivotConfig: { ...pivotDraft },
    };
    onChangeSheets([...sheets, newSheet]);
    onChangeActiveSheetIdx(sheets.length);
    setPivotModalOpen(false);
    onNotify?.('Excel · Сводная таблица', `Создана сводная по ${built.groupCount} группам`, 'ok');
  };

  const refreshActivePivot = (overrideCfg?: OfficePivotConfig) => {
    const cfg = overrideCfg || sheet.pivotConfig;
    if (!cfg) return;
    const built = computePivotCells(cfg);
    updateSheet((s) => ({
      ...s,
      cells: built.pivotCells,
      styles: built.pivotStyles,
      pivotConfig: cfg,
    }));
  };

  const groupSelectedRows = () => {
    if (selBounds.r2 <= selBounds.r1) {
      onNotify?.('Excel · Группировка', 'Выделите диапазон из 2+ строк', 'info');
      return;
    }
    updateSheet((s) => ({
      ...s,
      rowGroups: [...(s.rowGroups || []), { start: selBounds.r1, end: selBounds.r2, collapsed: false }],
    }));
    onNotify?.('Excel · Группировка', `Сгруппированы строки ${selBounds.r1 + 1}–${selBounds.r2 + 1}`, 'ok');
  };

  const ungroupSelectedRows = () => {
    updateSheet((s) => ({
      ...s,
      rowGroups: (s.rowGroups || []).filter((g) => !(g.start >= selBounds.r1 && g.end <= selBounds.r2)),
    }));
  };

  const toggleRowGroup = (start: number) => {
    updateSheet((s) => ({
      ...s,
      rowGroups: (s.rowGroups || []).map((g) => (g.start === start ? { ...g, collapsed: !g.collapsed } : g)),
    }), false);
  };

  // Add Live Chart (supports 10 types + multi-series)
  const addChart = (type: ExcelChartDef['type']) => {
    const valCol = selBounds.c2 > selBounds.c1 ? selBounds.c1 + 1 : Math.min(sheet.cols - 1, selBounds.c1 + 1);
    const seriesCols: number[] = [];
    for (let c = valCol; c <= Math.max(valCol, selBounds.c2); c++) seriesCols.push(c);
    const id = `ch_${Date.now()}`;
    const newChart: ExcelChartDef = {
      id,
      type,
      title: `Диаграмма (${type.toUpperCase()})`,
      labelCol: selBounds.c1,
      valueCol: valCol,
      seriesCols,
      startRow: Math.max(1, selBounds.r1 === 0 ? 1 : selBounds.r1),
      endRow: Math.max(5, selBounds.r2),
      showLegend: true,
      showLabels: true,
    };
    updateSheet((s) => ({ ...s, charts: [...(s.charts || []), newChart] }));
    onNotify?.('Excel · Диаграмма', 'Диаграмма добавлена справа от таблицы', 'ok');
  };

  // Filtered visible row indices (honoring rowGroups collapse!)
  const hiddenByGroup = useMemo(() => {
    const set = new Set<number>();
    for (const g of sheet.rowGroups || []) {
      if (g.collapsed) {
        for (let r = g.start + 1; r <= g.end; r++) set.add(r);
      }
    }
    return set;
  }, [sheet.rowGroups]);

  const visibleRows = useMemo(() => {
    const out: number[] = [];
    const q = filterText.trim().toLowerCase();
    for (let r = 0; r < sheet.rows; r++) {
      if (hiddenByGroup.has(r)) continue;
      if (!filterEnabled || r === 0 || !q) {
        out.push(r);
      } else {
        const val = (evaluatedMap[makeCellKey(filterCol, r)] || '').toLowerCase();
        if (val.includes(q)) out.push(r);
      }
    }
    return out;
  }, [sheet.rows, filterEnabled, filterCol, filterText, evaluatedMap, hiddenByGroup]);

  const getColWidth = (c: number) => Math.max(36, Math.min(600, Number(sheet.colWidths?.[c]) || (c === 0 ? 170 : 108)));
  const getRowHeight = (r: number) => Math.max(18, Math.min(400, Number(sheet.rowHeights?.[r]) || 26));
  const colLeftOffset = (c: number) => {
    let off = 0;
    for (let i = 0; i < c; i++) off += getColWidth(i);
    return off;
  };
  const rowTopOffset = (r: number) => {
    let off = 0;
    for (let i = 0; i < r; i++) off += getRowHeight(i);
    return off;
  };
  const autoFitCol = (c: number) => {
    let maxLen = 4;
    for (let r = 0; r < sheet.rows; r++) {
      const val = String(evaluatedMap[makeCellKey(c, r)] ?? '');
      for (const ln of val.split('\n')) {
        if (ln.length > maxLen) maxLen = ln.length;
      }
    }
    const nextW = Math.max(56, Math.min(420, Math.round(maxLen * 8 + 24)));
    updateSheet((s) => ({ ...s, colWidths: { ...(s.colWidths || {}), [c]: nextW } }));
  };
  const autoFitRow = (r: number) => {
    let maxLines = 1;
    let maxFont = 12;
    for (let c = 0; c < sheet.cols; c++) {
      const key = makeCellKey(c, r);
      const val = String(evaluatedMap[key] ?? '');
      const meta = sheet.styles?.[key];
      let lines = val.split('\n').length;
      if (meta?.wrap && val.length > 0) {
        const charsPerLine = Math.max(8, Math.floor((getColWidth(c) - 14) / 7.2));
        lines = Math.max(lines, Math.ceil(val.length / charsPerLine));
      }
      if (lines > maxLines) maxLines = lines;
      if (meta?.bold) maxFont = Math.max(maxFont, 13);
    }
    const nextH = Math.max(24, Math.min(260, Math.round(maxLines * (maxFont + 7) + 8)));
    updateSheet((s) => ({ ...s, rowHeights: { ...(s.rowHeights || {}), [r]: nextH } }));
  };

  const ribbonBg = officeDark ? 'bg-[#252526] border-white/10 text-zinc-100' : 'bg-[#F3F2F1] border-[#D1D1D1] text-[#242424]';
  const tabBarBg = officeDark ? 'bg-[#1E1E1E] border-white/10' : 'bg-white border-[#E1DFDD]';

  const TABS: { id: ExcelRibbonTab; label: string }[] = [
    { id: 'home', label: 'Главная' },
    { id: 'insert', label: 'Вставка' },
    { id: 'page', label: 'Разметка страницы' },
    { id: 'formulas', label: 'Формулы' },
    { id: 'data', label: 'Данные' },
    { id: 'review', label: 'Рецензирование' },
    { id: 'view', label: 'Вид' },
  ];

  const CHART_COLORS = ['#107C41', '#185ABD', '#F59E0B', '#E11D48', '#7C3AED', '#0EA5E9', '#14B8A6'];

  return (
    <div
      className="flex flex-col flex-1 min-h-0 select-none"
      onMouseUp={() => {
        setDraggingSel(false);
        setFillDragging(false);
      }}
    >
      {/* AUTHENTIC MS EXCEL RIBBON TABS */}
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
                    ? 'bg-[#252526] text-[#34D399] font-bold'
                    : 'bg-[#F3F2F1] text-[#107C41] font-bold'
                  : officeDark
                  ? 'text-zinc-300 hover:bg-white/5'
                  : 'text-[#323130] hover:bg-[#F3F2F1]'
              }`}
            >
              {t.label}
              {active && <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-[#107C41]" />}
            </button>
          );
        })}
        {sheet.protected && (
          <span className="ml-auto px-2 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
            <Lock className="w-3 h-3" /> Лист защищён
          </span>
        )}
      </div>

      {/* AUTHENTIC MS EXCEL RIBBON GROUPS */}
      <div className={`flex items-stretch overflow-x-auto border-b px-1.5 py-0.5 ${ribbonBg}`}>
        {tab === 'home' && (
          <>
            <RibbonGroup label="Буфер и Отмена" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Undo2 className="w-5 h-5 text-sky-600" />}
                label="Отменить"
                disabled={undoStack.length === 0}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={handleUndo}
              />
              <RibbonBigBtn
                icon={<Copy className="w-5 h-5 text-[#107C41]" />}
                label="Копировать"
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => {
                  const data: Record<string, string> = {};
                  for (let r = selBounds.r1; r <= selBounds.r2; r++) {
                    for (let c = selBounds.c1; c <= selBounds.c2; c++) {
                      data[`${c - selBounds.c1}:${r - selBounds.r1}`] = sheet.cells[makeCellKey(c, r)] || '';
                    }
                  }
                  setClipboardRange({ cells: data, w: selBounds.c2 - selBounds.c1 + 1, h: selBounds.r2 - selBounds.r1 + 1 });
                  onNotify?.('Excel', 'Диапазон скопирован', 'info');
                }}
              />
              <RibbonBigBtn
                icon={<Table2 className="w-5 h-5" />}
                label="Вставить"
                disabled={!clipboardRange}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => {
                  if (!clipboardRange) return;
                  updateSheet((s) => {
                    const next = { ...s.cells };
                    for (const [rel, val] of Object.entries(clipboardRange.cells)) {
                      const [dc, dr] = rel.split(':').map(Number);
                      const k = makeCellKey(selStart.col + dc, selStart.row + dr);
                      if (val) next[k] = val;
                      else delete next[k];
                    }
                    return { ...s, cells: next };
                  });
                }}
              />
            </RibbonGroup>

            <RibbonGroup label="Шрифт и Границы" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<Bold className="w-3.5 h-3.5" />} active={activeStyle.bold} accent={EXCEL_GREEN} isDark={officeDark} title="Полужирный" onClick={() => applyStyleToSelection({ bold: !activeStyle.bold })} />
                  <RibbonSmallBtn icon={<Italic className="w-3.5 h-3.5" />} active={activeStyle.italic} accent={EXCEL_GREEN} isDark={officeDark} title="Курсив" onClick={() => applyStyleToSelection({ italic: !activeStyle.italic })} />
                  <RibbonSmallBtn icon={<Underline className="w-3.5 h-3.5" />} active={activeStyle.underline} accent={EXCEL_GREEN} isDark={officeDark} title="Подчёркнутый" onClick={() => applyStyleToSelection({ underline: !activeStyle.underline })} />
                  <div className="h-4 w-px bg-zinc-400/30 mx-0.5" />
                  <RibbonSmallBtn icon={<span className="text-[10px] font-bold">⊞</span>} label="Границы" active={activeStyle.border === 'all'} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => applyStyleToSelection({ border: activeStyle.border === 'all' ? 'none' : 'all' })} />
                  <RibbonSmallBtn icon={<span className="text-[10px] font-bold">▁</span>} title="Нижняя граница" active={activeStyle.border === 'bottom'} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => applyStyleToSelection({ border: activeStyle.border === 'bottom' ? 'none' : 'bottom' })} />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[9px] opacity-60">Фон:</span>
                  {FILL_COLORS.slice(0, 7).map((c) => (
                    <button key={c} type="button" onClick={() => applyStyleToSelection({ bg: c })} className="w-3.5 h-3.5 rounded-xs border border-black/25 cursor-pointer" style={{ backgroundColor: c }} />
                  ))}
                  <span className="text-[9px] opacity-60 ml-1">Текст:</span>
                  {FONT_COLORS.slice(0, 5).map((c) => (
                    <button key={c} type="button" onClick={() => applyStyleToSelection({ color: c })} className="w-3.5 h-3.5 rounded-full border border-black/25 cursor-pointer" style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Выравнивание" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<AlignLeft className="w-3.5 h-3.5" />} active={activeStyle.align === 'left'} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => applyStyleToSelection({ align: 'left' })} />
                  <RibbonSmallBtn icon={<AlignCenter className="w-3.5 h-3.5" />} active={activeStyle.align === 'center'} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => applyStyleToSelection({ align: 'center' })} />
                  <RibbonSmallBtn icon={<AlignRight className="w-3.5 h-3.5" />} active={activeStyle.align === 'right'} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => applyStyleToSelection({ align: 'right' })} />
                </div>
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<WrapText className="w-3.5 h-3.5" />} label="Перенос" active={activeStyle.wrap} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => applyStyleToSelection({ wrap: !activeStyle.wrap })} />
                  <RibbonSmallBtn
                    icon={<Columns className="w-3.5 h-3.5" />}
                    label="Объед."
                    active={(activeStyle.colSpan || 1) > 1}
                    accent={EXCEL_GREEN}
                    isDark={officeDark}
                    onClick={() => {
                      const span = Math.max(1, selBounds.c2 - selBounds.c1 + 1);
                      applyStyleToSelection({ colSpan: (activeStyle.colSpan || 1) > 1 ? 1 : Math.max(2, span), align: 'center' });
                    }}
                  />
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Число" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <select
                  value={activeStyle.format || 'general'}
                  onChange={(e) => applyStyleToSelection({ format: e.target.value as CellMeta['format'] })}
                  className={`h-6 px-1.5 rounded border text-[11px] w-28 outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                >
                  <option value="general">Общий</option>
                  <option value="number">Числовой</option>
                  <option value="currency">Денежный (₽)</option>
                  <option value="usd">Доллар ($)</option>
                  <option value="eur">Евро (€)</option>
                  <option value="percent">Процентный (%)</option>
                  <option value="text">Текстовый</option>
                </select>
                <div className="flex items-center gap-0.5">
                  <RibbonSmallBtn icon={<span className="font-bold text-[11px]">₽</span>} isDark={officeDark} title="Денежный ₽" onClick={() => applyStyleToSelection({ format: 'currency' })} />
                  <RibbonSmallBtn icon={<span className="font-bold text-[11px]">%</span>} isDark={officeDark} title="Процентный" onClick={() => applyStyleToSelection({ format: 'percent' })} />
                  <RibbonSmallBtn icon={<span className="font-mono text-[10px]">.00↑</span>} isDark={officeDark} title="Увеличить разрядность" onClick={() => applyStyleToSelection({ decimals: Math.min(4, (activeStyle.decimals ?? 2) + 1) })} />
                  <RibbonSmallBtn icon={<span className="font-mono text-[10px]">.0↓</span>} isDark={officeDark} title="Уменьшить разрядность" onClick={() => applyStyleToSelection({ decimals: Math.max(0, (activeStyle.decimals ?? 2) - 1) })} />
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Стили и Усл. формат" isDark={officeDark}>
              <div className="flex flex-col gap-1">
                <select
                  value={condFmt}
                  onChange={(e) => setCondFmt(e.target.value as CondFmtMode)}
                  className={`h-6 px-1.5 rounded border text-[10px] outline-none ${officeDark ? 'bg-[#1e1e1e] border-white/15' : 'bg-white border-[#C8C6C4]'}`}
                >
                  <option value="none">Усл. форматирование: Выкл</option>
                  <option value="databars">Гистограммы в ячейках</option>
                  <option value="colorscale">Цветовая шкала (Зелёный-Красный)</option>
                  <option value="gt_avg">Подсветить выше среднего</option>
                  <option value="duplicates">Подсветить дубликаты</option>
                </select>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => applyTableStyle('#107C41', '#E6F4EA')} className="px-1.5 py-0.5 rounded bg-[#107C41] text-white text-[9px] font-bold cursor-pointer">Табл. Зел.</button>
                  <button type="button" onClick={() => applyTableStyle('#185ABD', '#EFF6FF')} className="px-1.5 py-0.5 rounded bg-[#185ABD] text-white text-[9px] font-bold cursor-pointer">Табл. Син.</button>
                  <button type="button" onClick={() => applyTableStyle('#B7472A', '#FFF7ED')} className="px-1.5 py-0.5 rounded bg-[#B7472A] text-white text-[9px] font-bold cursor-pointer">Табл. Оранж.</button>
                </div>
              </div>
            </RibbonGroup>

            <RibbonGroup label="Ячейки и Автосумма" isDark={officeDark}>
              <RibbonBigBtn icon={<Sigma className="w-5 h-5 text-[#107C41]" />} label="Автосумма" accent={EXCEL_GREEN} isDark={officeDark} onClick={() => runAutoSum('СУММ')} />
              <div className="flex flex-col gap-0.5">
                <RibbonSmallBtn icon={<Rows className="w-3.5 h-3.5" />} label="+Строки" isDark={officeDark} onClick={() => updateSheet((s) => ({ ...s, rows: s.rows + 10 }))} />
                <RibbonSmallBtn icon={<Columns className="w-3.5 h-3.5" />} label="+Столбцы" isDark={officeDark} onClick={() => updateSheet((s) => ({ ...s, cols: Math.min(26, s.cols + 4) }))} />
                <span data-testid="excel-btn-cell-size" className="contents">
                  <RibbonSmallBtn
                    icon={<span className="font-mono text-[10px] font-bold">↔↕</span>}
                    label="Размер"
                    isDark={officeDark}
                    title="Ширина столбца и высота строки"
                    onClick={() =>
                      setExcelModal({
                        kind: 'cellSize',
                        colWidth: String(getColWidth(selStart.col)),
                        rowHeight: String(getRowHeight(selStart.row)),
                      })
                    }
                  />
                </span>
                <RibbonSmallBtn
                  icon={<Search className="w-3.5 h-3.5 text-[#107C41]" />}
                  label="Найти / Зам."
                  active={findOpen}
                  accent={EXCEL_GREEN}
                  isDark={officeDark}
                  onClick={() => setFindOpen((v) => !v)}
                />
                <RibbonSmallBtn
                  icon={<Eraser className="w-3.5 h-3.5 text-rose-500" />}
                  label="Очистить"
                  isDark={officeDark}
                  onClick={() => {
                    updateSheet((s) => {
                      const nc = { ...s.cells };
                      const ns = { ...(s.styles || {}) };
                      selectedKeys.forEach((k) => { delete nc[k]; delete ns[k]; });
                      return { ...s, cells: nc, styles: ns };
                    });
                  }}
                />
              </div>
            </RibbonGroup>
          </>
        )}

        {tab === 'insert' && (
          <>
            <RibbonGroup label="Сводные таблицы" isDark={officeDark}>
              <RibbonBigBtn icon={<Table2 className="w-5 h-5 text-[#107C41]" />} label="Сводная таблица" isDark={officeDark} onClick={buildPivotSheet} />
            </RibbonGroup>
            <RibbonGroup label="Диаграммы (10 типов)" isDark={officeDark}>
              <RibbonBigBtn icon={<BarChart3 className="w-5 h-5 text-[#107C41]" />} label="Гистограмма" isDark={officeDark} onClick={() => addChart('bar')} />
              <RibbonBigBtn icon={<BarChart3 className="w-5 h-5 rotate-90 text-sky-600" />} label="Линейчатая" isDark={officeDark} onClick={() => addChart('hbar')} />
              <RibbonBigBtn icon={<TrendingUp className="w-5 h-5 text-indigo-500" />} label="График" isDark={officeDark} onClick={() => addChart('line')} />
              <RibbonBigBtn icon={<TrendingUp className="w-5 h-5 text-emerald-500" />} label="С областями" isDark={officeDark} onClick={() => addChart('area')} />
              <RibbonBigBtn icon={<PieChart className="w-5 h-5 text-amber-500" />} label="Круговая" isDark={officeDark} onClick={() => addChart('pie')} />
              <RibbonBigBtn icon={<PieChart className="w-5 h-5 text-rose-500" />} label="Кольцевая" isDark={officeDark} onClick={() => addChart('donut')} />
              <RibbonSmallBtn icon={<Sparkles className="w-3.5 h-3.5 text-cyan-600" />} label="Точечная" isDark={officeDark} onClick={() => addChart('scatter')} />
              <RibbonSmallBtn icon={<BarChart3 className="w-3.5 h-3.5 text-violet-600" />} label="Комбо" isDark={officeDark} onClick={() => addChart('combo')} />
              <RibbonSmallBtn icon={<BarChart3 className="w-3.5 h-3.5 text-amber-600" />} label="Частоты" isDark={officeDark} onClick={() => addChart('histogram')} />
              <RibbonSmallBtn icon={<PieChart className="w-3.5 h-3.5 text-teal-600" />} label="Лепестк." isDark={officeDark} onClick={() => addChart('radar')} />
            </RibbonGroup>
          </>
        )}

        {tab === 'page' && (
          <RibbonGroup label="Параметры листа и печать" isDark={officeDark}>
            <RibbonBigBtn icon={<Table2 className="w-5 h-5 text-[#107C41]" />} label="Сетка" active={showGridlines} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => setShowGridlines((v) => !v)} />
            <RibbonBigBtn icon={<span className="font-mono font-bold text-sm">A/1</span>} label="Заголовки" active={showHeaders} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => setShowHeaders((v) => !v)} />
            <RibbonBigBtn icon={<Table2 className="w-5 h-5 text-sky-600" />} label="Предпросмотр печати" isDark={officeDark} onClick={() => setPrintPreviewOpen(true)} />
          </RibbonGroup>
        )}

        {tab === 'formulas' && (
          <>
            <RibbonGroup label="Библиотека функций (155+)" isDark={officeDark}>
              <RibbonBigBtn icon={<span className="font-serif italic font-black text-lg text-[#107C41]">fx</span>} label="Вставить функцию" active={fxWizardOpen} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => setFxWizardOpen((v) => !v)} />
              <RibbonBigBtn icon={<Sigma className="w-5 h-5 text-[#107C41]" />} label="СУММ" isDark={officeDark} onClick={() => runAutoSum('СУММ')} />
              <RibbonBigBtn icon={<span className="font-mono text-xs font-bold">AVG</span>} label="СРЗНАЧ" isDark={officeDark} onClick={() => runAutoSum('СРЗНАЧ')} />
              <RibbonBigBtn icon={<span className="font-mono text-xs font-bold">MAX</span>} label="МАКС" isDark={officeDark} onClick={() => runAutoSum('МАКС')} />
              <RibbonBigBtn icon={<span className="font-mono text-xs font-bold">MIN</span>} label="МИН" isDark={officeDark} onClick={() => runAutoSum('МИН')} />
              <RibbonBigBtn icon={<Sparkles className="w-5 h-5 text-violet-500" />} label="Все формулы" isDark={officeDark} onClick={() => setFxWizardOpen(true)} />
            </RibbonGroup>
            <RibbonGroup label="Имена и Зависимости" isDark={officeDark}>
              <RibbonBigBtn
                icon={<span className="font-mono font-bold text-xs">Nm</span>}
                label="Диспетчер имён"
                active={nameMgrOpen}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => setNameMgrOpen((v) => !v)}
              />
              <RibbonBigBtn
                icon={<span className="font-mono font-bold text-xs">=fx</span>}
                label="Показать формулы"
                active={showFormulasMode}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => setShowFormulasMode((v) => !v)}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'data' && (
          <>
            <RibbonGroup label="Сортировка и фильтр" isDark={officeDark}>
              <RibbonBigBtn icon={<ArrowDownAZ className="w-5 h-5 text-[#107C41]" />} label="Сорт. А→Я" isDark={officeDark} onClick={() => sortByActiveCol(true)} />
              <RibbonBigBtn icon={<ArrowUpZA className="w-5 h-5 text-sky-600" />} label="Сорт. Я→А" isDark={officeDark} onClick={() => sortByActiveCol(false)} />
              <RibbonBigBtn
                icon={<Filter className="w-5 h-5 text-amber-500" />}
                label="Автофильтр"
                active={filterEnabled}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => {
                  setFilterCol(selStart.col);
                  setFilterEnabled((v) => !v);
                }}
              />
            </RibbonGroup>
            <RibbonGroup label="Работа с данными" isDark={officeDark}>
              <RibbonBigBtn icon={<Trash2 className="w-5 h-5 text-rose-500" />} label="Удалить дубликаты" isDark={officeDark} onClick={removeDuplicates} />
              <RibbonBigBtn
                icon={<Columns className="w-5 h-5 text-sky-600" />}
                label="Текст по столбцам"
                isDark={officeDark}
                onClick={() => setExcelModal({ kind: 'textToCols', delim: ',' })}
              />
              <RibbonBigBtn
                icon={<Sparkles className="w-5 h-5 text-indigo-500" />}
                label="Список в ячейке"
                isDark={officeDark}
                onClick={() => setExcelModal({ kind: 'validation', value: (activeStyle.validationList || ['В норме', 'Перерасход', 'Срочно', 'Готово']).join(', ') })}
              />
              <RibbonBigBtn icon={<Rows className="w-5 h-5 text-[#107C41]" />} label="Сгруппировать" isDark={officeDark} onClick={groupSelectedRows} />
              <RibbonSmallBtn icon={<X className="w-3.5 h-3.5" />} label="Разгруппировать" isDark={officeDark} onClick={ungroupSelectedRows} />
            </RibbonGroup>
          </>
        )}

        {tab === 'review' && (
          <>
            <RibbonGroup label="Примечания" isDark={officeDark}>
              <RibbonBigBtn
                icon={<MessageSquare className="w-5 h-5 text-amber-500" />}
                label="Примечание к ячейке"
                isDark={officeDark}
                onClick={() => setExcelModal({ kind: 'note', value: activeStyle.note || '' })}
              />
            </RibbonGroup>
            <RibbonGroup label="Защита" isDark={officeDark}>
              <RibbonBigBtn
                icon={sheet.protected ? <Unlock className="w-5 h-5 text-amber-500" /> : <Lock className="w-5 h-5 text-[#107C41]" />}
                label={sheet.protected ? 'Снять защиту' : 'Защитить лист'}
                active={sheet.protected}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => updateSheet((s) => ({ ...s, protected: !s.protected }))}
              />
            </RibbonGroup>
          </>
        )}

        {tab === 'view' && (
          <>
            <RibbonGroup label="Окно · Закрепить" isDark={officeDark}>
              <RibbonBigBtn
                icon={<Rows className="w-5 h-5 text-[#107C41]" />}
                label="Закрепить шапку"
                active={Boolean(sheet.freezeHeader)}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => updateSheet((s) => ({ ...s, freezeHeader: !s.freezeHeader, freezeRows: !s.freezeHeader ? Math.max(1, s.freezeRows || 1) : 0 }))}
              />
              <RibbonBigBtn
                icon={<Columns className="w-5 h-5 text-sky-600" />}
                label="Закрепить 1 стлб."
                active={Boolean(sheet.freezeFirstCol)}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => updateSheet((s) => ({ ...s, freezeFirstCol: !s.freezeFirstCol, freezeCols: !s.freezeFirstCol ? Math.max(1, s.freezeCols || 1) : 0 }))}
              />
              <RibbonBigBtn
                icon={<Table2 className="w-5 h-5 text-indigo-600" />}
                label={(sheet.freezeRows || 0) > 0 || (sheet.freezeCols || 0) > 0 ? 'Снять закрепление' : 'Закрепить здесь'}
                active={(sheet.freezeRows || 0) > 0 || (sheet.freezeCols || 0) > 0}
                accent={EXCEL_GREEN}
                isDark={officeDark}
                onClick={() => {
                  const has = (sheet.freezeRows || 0) > 0 || (sheet.freezeCols || 0) > 0;
                  if (has) updateSheet((s) => ({ ...s, freezeRows: 0, freezeCols: 0, freezeHeader: false, freezeFirstCol: false }));
                  else updateSheet((s) => ({ ...s, freezeRows: selStart.row, freezeCols: selStart.col, freezeHeader: selStart.row > 0, freezeFirstCol: selStart.col > 0 }));
                }}
              />
            </RibbonGroup>
            <RibbonGroup label="Отображение" isDark={officeDark}>
              <RibbonSmallBtn icon={<span className="font-serif italic font-bold">fx</span>} label="Строка формул" active={showFormulaBar} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => setShowFormulaBar((v) => !v)} />
              <RibbonSmallBtn icon={<Table2 className="w-3.5 h-3.5" />} label="Сетка" active={showGridlines} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => setShowGridlines((v) => !v)} />
            </RibbonGroup>
            <RibbonGroup label="Масштаб" isDark={officeDark}>
              {[80, 100, 120, 140].map((z) => (
                <RibbonSmallBtn key={z} icon={<span className="font-mono text-[10px]">{z}%</span>} active={zoom === z} accent={EXCEL_GREEN} isDark={officeDark} onClick={() => setZoom(z)} />
              ))}
            </RibbonGroup>
          </>
        )}
      </div>

      {/* SEARCHABLE 140+ FORMULA WIZARD POPOVER */}
      {fxWizardOpen && (
        <div className={`px-4 py-2.5 border-b text-xs space-y-2 ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-[#F0FDF4] border-[#BBF7D0] text-slate-900'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#107C41]">
              Мастер функций Excel (140+ формул RU + EN) — вставка в {activeKey}
            </span>
            <div className="flex items-center gap-2">
              <div className={`flex items-center gap-1.5 px-2 py-1 rounded border ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-emerald-300'}`}>
                <Search className="w-3.5 h-3.5 opacity-60" />
                <input
                  value={fxSearch}
                  onChange={(e) => setFxSearch(e.target.value)}
                  placeholder="Поиск (ВПР, ПЛТ, XLOOKUP, КОРРЕЛ...)"
                  className="bg-transparent outline-none text-[11px] w-52"
                />
              </div>
              <button type="button" onClick={() => setFxWizardOpen(false)} className="cursor-pointer p-1 hover:bg-black/10 rounded"><X className="w-3.5 h-3.5" /></button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {FORMULA_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFxCategory(cat)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer transition ${
                  fxCategory === cat
                    ? 'bg-[#107C41] text-white'
                    : officeDark
                    ? 'bg-white/10 text-zinc-300 hover:bg-white/15'
                    : 'bg-white text-slate-700 border border-emerald-200 hover:bg-emerald-50'
                }`}
              >
                {cat}
              </button>
            ))}
            <span className="ml-auto text-[10px] opacity-65">Показано: {filteredFormulaCatalog.length}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 max-h-48 overflow-y-auto pr-1">
            {filteredFormulaCatalog.map((f) => (
              <button
                key={`${f.cat}_${f.ru}_${f.en}`}
                type="button"
                onClick={() => {
                  setCellRaw(activeKey, f.template);
                  setFxWizardOpen(false);
                }}
                className={`p-1.5 rounded border text-left cursor-pointer transition ${
                  officeDark ? 'bg-white/5 border-white/12 hover:border-emerald-400' : 'bg-white border-emerald-200 hover:border-[#107C41]'
                }`}
              >
                <div className="font-mono font-bold text-[10px] text-[#107C41] truncate">{f.ru} / {f.en}</div>
                <div className="text-[9px] opacity-70 truncate">{f.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* AUTOFILTER BAR */}
      {filterEnabled && (
        <div className={`px-3 py-1.5 border-b flex items-center gap-2 text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-white' : 'bg-amber-50 border-amber-200 text-slate-800'}`}>
          <Filter className="w-3.5 h-3.5 text-amber-600" />
          <span className="font-semibold">Фильтр по столбцу:</span>
          <select
            value={filterCol}
            onChange={(e) => setFilterCol(Number(e.target.value))}
            className={`px-2 py-0.5 rounded border text-xs ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          >
            {Array.from({ length: sheet.cols }).map((_, c) => (
              <option key={c} value={c}>{colIndexToLetter(c)} — {sheet.cells[makeCellKey(c, 0)] || `Столбец ${c + 1}`}</option>
            ))}
          </select>
          <input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Содержит текст..."
            className={`px-2 py-0.5 rounded border text-xs w-48 outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
          <span className="text-[11px] opacity-70">Показано строк: {Math.max(0, visibleRows.length - 1)}</span>
          <button type="button" onClick={() => { setFilterText(''); setFilterEnabled(false); }} className="ml-auto text-rose-500 font-semibold cursor-pointer">Сбросить</button>
        </div>
      )}

      {/* AUTHENTIC EXCEL NAME BOX + fx FORMULA BAR + AUTOCOMPLETE + SYNTAX HINT */}
      {showFormulaBar && (
        <div className="relative z-30">
          <div className={`flex items-center gap-1.5 px-2 py-1 border-b text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-white border-[#D1D1D1] text-slate-900'}`}>
            <div className={`px-2.5 py-1 rounded border font-mono font-bold text-center min-w-[74px] ${officeDark ? 'bg-[#252526] border-white/15' : 'bg-[#F3F2F1] border-[#C8C6C4]'}`}>
              {nameBoxLabel}
            </div>
            <button
              type="button"
              onClick={() => setFxWizardOpen((v) => !v)}
              title="Вставить функцию (155+ формул RU + EN + Excel 365)"
              className={`px-2 py-1 rounded border font-serif italic font-black text-sm cursor-pointer ${officeDark ? 'border-white/15 hover:bg-white/10 text-emerald-400' : 'border-[#C8C6C4] hover:bg-[#E6F4EA] text-[#107C41]'}`}
            >
              fx
            </button>
            <input
              ref={formulaInputRef}
              value={activeRaw}
              onFocus={() => setFormulaFocused(true)}
              onBlur={() => window.setTimeout(() => setFormulaFocused(false), 180)}
              onChange={(e) => setCellRaw(activeKey, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && formulaSuggestions.length > 0) {
                  e.preventDefault();
                  const sug = formulaSuggestions[0];
                  const next = activeRaw.replace(/([A-Za-zА-Яа-яЁё_.]+)$/, sug.ru + '(');
                  setCellRaw(activeKey, next);
                  return;
                }
                if (e.key === 'Enter') {
                  setFormulaFocused(false);
                  setSelStart((s) => ({ ...s, row: Math.min(sheet.rows - 1, s.row + 1) }));
                  setSelEnd((s) => ({ ...s, row: Math.min(sheet.rows - 1, s.row + 1) }));
                  gridWrapRef.current?.focus({ preventScroll: true });
                }
              }}
              placeholder="Введите значение или формулу: =СУММ(B2:B7), =ПОСЛЕД(5;1;10;5), =ФИЛЬТР(...), =ПУСТЬ(x;5;x*2)"
              className={`flex-1 px-2.5 py-1 rounded border font-mono text-xs outline-none ${
                officeDark ? 'bg-[#141414] border-white/15 text-white focus:border-[#107C41]' : 'bg-white border-[#C8C6C4] focus:border-[#107C41]'
              }`}
            />
          </div>
          {(formulaSuggestions.length > 0 || activeFormulaSig) && (
            <div className="absolute left-24 right-2 top-full mt-0.5 rounded-lg border shadow-xl bg-white text-slate-900 border-slate-200 p-1.5 flex flex-wrap items-center gap-1.5 text-[11px] z-40">
              {activeFormulaSig && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono">{activeFormulaSig}</span>
              )}
              {formulaSuggestions.map((f) => (
                <button
                  key={`${f.en}_${f.ru}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const next = activeRaw.replace(/([A-Za-zА-Яа-яЁё_.]+)$/, f.ru + '(');
                    setCellRaw(activeKey, next);
                    formulaInputRef.current?.focus();
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-[#107C41] border border-emerald-200 font-semibold cursor-pointer"
                  title={f.desc}
                >
                  {f.ru} <span className="opacity-65 font-normal">({f.en})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FIND & REPLACE BAR */}
      {findOpen && (
        <div
          data-testid="excel-find-bar"
          className={`px-3 py-1.5 border-b flex flex-wrap items-center gap-2 text-xs ${
            officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-[#ECFDF5] border-[#A7F3D0] text-slate-900'
          }`}
        >
          <Search className="w-3.5 h-3.5 text-[#107C41]" />
          <input
            autoFocus
            value={findQuery}
            onChange={(e) => { setFindQuery(e.target.value); setFindIdx(0); }}
            onKeyDown={(e) => { if (e.key === 'Enter') jumpToFindMatch(findIdx + 1); if (e.key === 'Escape') setFindOpen(false); }}
            placeholder="Найти в ячейках..."
            className={`px-2 py-1 rounded border text-xs w-44 outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
          <input
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Заменить на..."
            className={`px-2 py-1 rounded border text-xs w-40 outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
          />
          <span className="font-mono text-[11px] opacity-75">
            {findQuery.trim() ? `${findMatches.length ? ((findIdx % findMatches.length) + 1) : 0} из ${findMatches.length}` : '0 из 0'}
          </span>
          <button type="button" onClick={() => jumpToFindMatch(findIdx + 1)} className="px-2 py-1 rounded border border-[#107C41]/40 hover:bg-[#107C41]/10 font-semibold cursor-pointer">
            Найти далее
          </button>
          <button type="button" onClick={replaceCurrentMatch} className="px-2 py-1 rounded bg-[#107C41] text-white font-semibold cursor-pointer">
            Заменить
          </button>
          <button type="button" onClick={replaceAllMatches} className="px-2 py-1 rounded bg-slate-700 text-white font-semibold cursor-pointer">
            Заменить все
          </button>
          <button type="button" onClick={() => setFindOpen(false)} className="ml-auto p-1 rounded hover:bg-black/10 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* INTERACTIVE PIVOT SLICER BAR (when viewing a Pivot sheet) */}
      {sheet.pivotConfig && (() => {
        const cfg = sheet.pivotConfig;
        const srcSheet = sheets.find((s) => s.name === cfg.sourceSheet);
        const vals: string[] = [];
        if (srcSheet && cfg.filterCol != null) {
          const seen = new Set<string>();
          for (let r = 1; r < srcSheet.rows; r++) {
            const v = (srcSheet.cells[makeCellKey(cfg.filterCol, r)] || '').trim();
            if (v && !seen.has(v)) { seen.add(v); vals.push(v); }
          }
          vals.sort((a, b) => a.localeCompare(b, 'ru'));
        }
        const activeSet = new Set(cfg.selectedFilters || []);
        return (
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-b bg-emerald-50 border-emerald-200 text-emerald-950 text-[11px]">
            <span className="font-bold">Сводная ({cfg.sourceSheet}):</span>
            {vals.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => refreshActivePivot({ ...cfg, selectedFilters: [] })}
                  className={`px-2 py-0.5 rounded-full border cursor-pointer ${activeSet.size === 0 ? 'bg-[#107C41] text-white border-[#107C41]' : 'bg-white border-emerald-300'}`}
                >
                  Все
                </button>
                {vals.slice(0, 12).map((v) => {
                  const on = activeSet.has(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        const next = new Set(activeSet);
                        if (on) next.delete(v); else next.add(v);
                        refreshActivePivot({ ...cfg, selectedFilters: [...next] });
                      }}
                      className={`px-2 py-0.5 rounded-full border cursor-pointer ${on ? 'bg-[#107C41] text-white border-[#107C41]' : 'bg-white border-emerald-300'}`}
                    >
                      {v}
                    </button>
                  );
                })}
              </>
            )}
            <button
              type="button"
              onClick={() => refreshActivePivot()}
              className="ml-auto px-2.5 py-0.5 rounded bg-[#107C41] text-white font-semibold cursor-pointer"
            >
              ↻ Обновить
            </button>
          </div>
        );
      })()}

      {/* MAIN SPREADSHEET GRID + LIVE CHARTS DOCK */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div
          ref={gridWrapRef}
          onCopy={(e) => {
            if (editingCell) return;
            const rows: string[] = [];
            for (let r = selBounds.r1; r <= selBounds.r2; r++) {
              const values: string[] = [];
              for (let c = selBounds.c1; c <= selBounds.c2; c++) {
                values.push(sheet.cells[makeCellKey(c, r)] || '');
              }
              rows.push(values.join('\t'));
            }
            e.clipboardData.setData('text/plain', rows.join('\n'));
            e.preventDefault();
          }}
          onPaste={(e) => {
            if (editingCell) return;
            const text = e.clipboardData.getData('text/plain');
            if (!text) return;
            e.preventDefault();
            const rows = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(row => row.split('\t'));
            const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
            if (selStart.row + rows.length > sheet.rows || selStart.col + width > sheet.cols) {
              onNotify?.('Excel', 'Для вставки добавьте строки или столбцы. Лист не изменён.', 'info');
              return;
            }
            updateSheet(s => {
              const cells = { ...s.cells };
              rows.forEach((row, dr) => row.forEach((value, dc) => {
                const key = makeCellKey(selStart.col + dc, selStart.row + dr);
                if (value) cells[key] = value;
                else delete cells[key];
              }));
              return { ...s, cells };
            });
            setSelEnd({ col: selStart.col + width - 1, row: selStart.row + rows.length - 1 });
          }}
          tabIndex={0}
          onKeyDown={(e) => {
            if (editingCell) return;
            if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
              e.preventDefault();
              setFindOpen(true);
              return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
              e.preventDefault();
              handleUndo();
              return;
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
              const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
              if (e.shiftKey) {
                setSelEnd((cur) => ({
                  col: Math.max(0, Math.min(sheet.cols - 1, cur.col + dc)),
                  row: Math.max(0, Math.min(sheet.rows - 1, cur.row + dr)),
                }));
              } else {
                const next = {
                  col: Math.max(0, Math.min(sheet.cols - 1, selStart.col + dc)),
                  row: Math.max(0, Math.min(sheet.rows - 1, selStart.row + dr)),
                };
                setSelStart(next);
                setSelEnd(next);
              }
              return;
            }
            if (e.key === 'Tab') {
              e.preventDefault();
              const nextCol = Math.max(0, Math.min(sheet.cols - 1, selStart.col + (e.shiftKey ? -1 : 1)));
              setSelStart({ col: nextCol, row: selStart.row });
              setSelEnd({ col: nextCol, row: selStart.row });
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              const nextRow = Math.max(0, Math.min(sheet.rows - 1, selStart.row + (e.shiftKey ? -1 : 1)));
              setSelStart({ col: selStart.col, row: nextRow });
              setSelEnd({ col: selStart.col, row: nextRow });
              return;
            }
            if (e.key === 'F2') {
              e.preventDefault();
              setEditingCell(activeKey);
              return;
            }
            if (e.key === 'Delete' || e.key === 'Backspace') {
              e.preventDefault();
              if (!sheet.protected) {
                updateSheet((s) => {
                  const nc = { ...s.cells };
                  selectedKeys.forEach((k) => delete nc[k]);
                  return { ...s, cells: nc };
                });
              }
              return;
            }
            // Instant type-to-edit just like real MS Excel!
            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              setCellRaw(activeKey, e.key);
              setEditingCell(activeKey);
            }
          }}
          className={`flex-1 min-w-0 overflow-auto outline-none ${officeDark ? 'bg-[#18181A]' : 'bg-white'}`}
        >
          {(() => {
            const totalTableWidth =
              (showHeaders ? 44 : 0) +
              Array.from({ length: sheet.cols }).reduce((acc: number, _, c) => acc + getColWidth(c), 0);
            return (
              <table
                style={{
                  fontSize: `${Math.round((12 * zoom) / 100)}px`,
                  width: `${totalTableWidth}px`,
                }}
                className="border-collapse table-fixed"
              >
                <colgroup>
                  {showHeaders && <col style={{ width: '44px' }} />}
                  {Array.from({ length: sheet.cols }).map((_, c) => (
                    <col key={c} style={{ width: `${getColWidth(c)}px` }} />
                  ))}
                </colgroup>
                {showHeaders && (
                  <thead className={sheet.freezeHeader ? 'sticky top-0 z-20' : ''}>
                    <tr>
                      <th
                        style={{ width: '44px' }}
                        className={`h-6 border text-[10px] font-mono ${officeDark ? 'bg-[#252526] border-white/12 text-zinc-400' : 'bg-[#F3F2F1] border-[#D1D1D1] text-slate-600'}`}
                      >
                        ◢
                      </th>
                      {Array.from({ length: sheet.cols }).map((_, c) => {
                        const colActive = c >= selBounds.c1 && c <= selBounds.c2;
                        const wPx = getColWidth(c);
                        return (
                          <th
                            key={c}
                            style={{ width: `${wPx}px` }}
                            onClick={() => {
                              if (resizeGuardRef.current) {
                                resizeGuardRef.current = false;
                                return;
                              }
                              setSelStart({ col: c, row: 0 });
                              setSelEnd({ col: c, row: sheet.rows - 1 });
                              gridWrapRef.current?.focus({ preventScroll: true });
                            }}
                            className={`relative h-6 border text-[11px] font-semibold cursor-pointer select-none ${
                              colActive
                                ? officeDark
                                  ? 'bg-[#107C41]/30 border-[#107C41] text-emerald-300'
                                  : 'bg-[#D3F0E0] border-[#107C41] text-[#107C41]'
                                : officeDark
                                ? 'bg-[#252526] border-white/12 text-zinc-300'
                                : 'bg-[#F3F2F1] border-[#D1D1D1] text-slate-700'
                            }`}
                          >
                            {colIndexToLetter(c)}
                            {/* Column Resize Handle (Pointer Events + double-click auto-fit) */}
                            <span
                              data-col-resize={c}
                              title="Потяните для изменения ширины (двойной клик — автоподбор)"
                              onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const target = e.currentTarget;
                                const pid = e.pointerId;
                                try { target.setPointerCapture(pid); } catch {}
                                const startX = e.clientX;
                                const origW = wPx;
                                let moved = false;
                                const onMove = (ev: PointerEvent) => {
                                  if (ev.pointerId !== pid) return;
                                  if (Math.abs(ev.clientX - startX) > 2) moved = true;
                                  const nextW = Math.max(36, Math.min(600, Math.round(origW + (ev.clientX - startX))));
                                  updateSheet((s) => ({ ...s, colWidths: { ...(s.colWidths || {}), [c]: nextW } }), false);
                                };
                                const onEnd = (ev: PointerEvent) => {
                                  if (ev.pointerId !== pid) return;
                                  target.removeEventListener('pointermove', onMove);
                                  target.removeEventListener('pointerup', onEnd);
                                  target.removeEventListener('pointercancel', onEnd);
                                  try { target.releasePointerCapture(pid); } catch {}
                                  if (moved) {
                                    resizeGuardRef.current = true;
                                    window.setTimeout(() => { resizeGuardRef.current = false; }, 120);
                                  }
                                };
                                target.addEventListener('pointermove', onMove);
                                target.addEventListener('pointerup', onEnd);
                                target.addEventListener('pointercancel', onEnd);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                autoFitCol(c);
                              }}
                              className="absolute -right-1 top-0 bottom-0 w-2.5 cursor-col-resize z-20 hover:bg-[#107C41]/70 touch-none"
                            />
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {visibleRows.map((r) => {
                    const effFreezeRows = sheet.freezeRows ?? (sheet.freezeHeader ? 1 : 0);
                    const effFreezeCols = sheet.freezeCols ?? (sheet.freezeFirstCol ? 1 : 0);
                    const rowGrp = (sheet.rowGroups || []).find((g) => g.start === r);
                    const isFrozenRow = effFreezeRows > 0 && r < effFreezeRows;
                    const rH = getRowHeight(r);
                    return (
                    <tr
                      key={r}
                      style={{ height: `${rH}px`, ...(isFrozenRow ? { top: `${24 + rowTopOffset(r)}px` } : {}) }}
                      className={isFrozenRow ? 'sticky z-10' : ''}
                    >
                      {showHeaders && (
                        <td
                          style={{ width: '44px', height: `${rH}px` }}
                          onClick={() => {
                            if (resizeGuardRef.current) {
                              resizeGuardRef.current = false;
                              return;
                            }
                            setSelStart({ col: 0, row: r });
                            setSelEnd({ col: sheet.cols - 1, row: r });
                            gridWrapRef.current?.focus({ preventScroll: true });
                          }}
                          className={`relative border text-center text-[10px] font-mono cursor-pointer whitespace-nowrap select-none ${
                            r >= selBounds.r1 && r <= selBounds.r2
                              ? officeDark
                                ? 'bg-[#107C41]/30 border-[#107C41] text-emerald-300 font-bold'
                                : 'bg-[#D3F0E0] border-[#107C41] text-[#107C41] font-bold'
                              : officeDark
                              ? 'bg-[#252526] border-white/12 text-zinc-400'
                              : 'bg-[#F3F2F1] border-[#D1D1D1] text-slate-600'
                          }`}
                        >
                          {rowGrp && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); toggleRowGroup(rowGrp.start); }}
                              className="mr-0.5 px-1 rounded bg-slate-200 text-slate-800 text-[9px] leading-none cursor-pointer"
                            >
                              {rowGrp.collapsed ? '+' : '−'}
                            </button>
                          )}
                          {r + 1}
                          {/* Row Resize Handle (Pointer Events + double-click auto-fit) */}
                          <span
                            data-row-resize={r}
                            title="Потяните для изменения высоты (двойной клик — автоподбор)"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const target = e.currentTarget;
                              const pid = e.pointerId;
                              try { target.setPointerCapture(pid); } catch {}
                              const startY = e.clientY;
                              const origH = rH;
                              let moved = false;
                              const onMove = (ev: PointerEvent) => {
                                if (ev.pointerId !== pid) return;
                                if (Math.abs(ev.clientY - startY) > 2) moved = true;
                                const nextH = Math.max(18, Math.min(400, Math.round(origH + (ev.clientY - startY))));
                                updateSheet((s) => ({ ...s, rowHeights: { ...(s.rowHeights || {}), [r]: nextH } }), false);
                              };
                              const onEnd = (ev: PointerEvent) => {
                                if (ev.pointerId !== pid) return;
                                target.removeEventListener('pointermove', onMove);
                                target.removeEventListener('pointerup', onEnd);
                                target.removeEventListener('pointercancel', onEnd);
                                try { target.releasePointerCapture(pid); } catch {}
                                if (moved) {
                                  resizeGuardRef.current = true;
                                  window.setTimeout(() => { resizeGuardRef.current = false; }, 120);
                                }
                              };
                              target.addEventListener('pointermove', onMove);
                              target.addEventListener('pointerup', onEnd);
                              target.addEventListener('pointercancel', onEnd);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              autoFitRow(r);
                            }}
                            className="absolute left-0 right-0 -bottom-1 h-2 cursor-row-resize z-20 hover:bg-[#107C41]/70 touch-none"
                          />
                        </td>
                      )}
                      {Array.from({ length: sheet.cols }).map((_, c) => {
                        const key = makeCellKey(c, r);
                        const meta = sheet.styles?.[key] || {};
                        const rawVal = sheet.cells[key] || '';
                        const evalVal = evaluatedMap[key] ?? '';
                        const isSpill = Boolean(spillOwners[key]);
                        const refRing = activeRefColorMap.get(key);
                        const displayVal = showFormulasMode ? (rawVal || (isSpill ? evalVal : '')) : formatExcelDisplayValue(evalVal, meta);
                        const isPrimary = c === selStart.col && r === selStart.row;
                        const inSelection = c >= selBounds.c1 && c <= selBounds.c2 && r >= selBounds.r1 && r <= selBounds.r2;
                        const isEditing = editingCell === key;
                        const isBottomRightOfSel = c === selBounds.c2 && r === selBounds.r2;
                        const isFrozenCol = effFreezeCols > 0 && c < effFreezeCols;

                        // Conditional formatting overlay
                        let condBg = meta.bg || '';
                        let dataBarPct = 0;
                        const numVal = Number(evalVal.replace(/\s/g, '').replace(',', '.'));
                        const hasNum = evalVal.trim() !== '' && !Number.isNaN(numVal);
                        if (condFmt === 'databars' && hasNum && sheetCondStats.max > sheetCondStats.min) {
                          dataBarPct = Math.max(4, Math.min(100, Math.round(((numVal - sheetCondStats.min) / (sheetCondStats.max - sheetCondStats.min)) * 100)));
                        } else if (condFmt === 'colorscale' && hasNum && sheetCondStats.max > sheetCondStats.min) {
                          const ratio = (numVal - sheetCondStats.min) / (sheetCondStats.max - sheetCondStats.min);
                          condBg = ratio > 0.66 ? '#DCFCE7' : ratio > 0.33 ? '#FEF9C3' : '#FEE2E2';
                        } else if (condFmt === 'gt_avg' && hasNum && numVal > sheetCondStats.avg) {
                          condBg = '#BBF7D0';
                        } else if (condFmt === 'duplicates' && evalVal.trim() && (sheetCondStats.freq.get(evalVal.trim().toLowerCase()) || 0) > 1) {
                          condBg = '#FECACA';
                        }

                        return (
                          <td
                            key={key}
                            title={isSpill ? `Динамический массив из ${spillOwners[key]}` : meta.note ? `Примечание: ${meta.note}` : undefined}
                            onMouseDown={(e) => {
                              if (formulaFocused && activeRaw.trim().startsWith('=') && /[=(;,+\-*/:]$/.test(activeRaw.trim())) {
                                e.preventDefault();
                                setCellRaw(activeKey, activeRaw + key);
                                formulaInputRef.current?.focus();
                                return;
                              }
                              setEditingCell(null);
                              setSelStart({ col: c, row: r });
                              setSelEnd({ col: c, row: r });
                              setDraggingSel(true);
                              gridWrapRef.current?.focus({ preventScroll: true });
                            }}
                            onMouseEnter={() => {
                              if (fillDragging) performFillTo(c, r);
                              else if (draggingSel) setSelEnd({ col: c, row: r });
                            }}
                            onDoubleClick={() => setEditingCell(key)}
                            style={{
                              height: `${rH}px`,
                              backgroundColor: condBg || (isSpill ? (officeDark ? 'rgba(16,185,129,0.12)' : '#ECFDF5') : inSelection && !isPrimary ? (officeDark ? 'rgba(16,124,65,0.22)' : 'rgba(16,124,65,0.12)') : undefined),
                              boxShadow: refRing ? `inset 0 0 0 2px ${refRing}` : undefined,
                              left: isFrozenCol ? `${44 + colLeftOffset(c)}px` : undefined,
                              color: meta.color || (condBg && condBg.startsWith('#F') ? '#111827' : undefined),
                              fontWeight: meta.bold ? 700 : undefined,
                              fontStyle: meta.italic ? 'italic' : undefined,
                              textDecoration: meta.underline ? 'underline' : undefined,
                              textAlign: meta.align || (hasNum ? 'right' : 'left'),
                              whiteSpace: meta.wrap ? 'normal' : 'nowrap',
                              borderBottom: meta.border === 'bottom' ? '2px solid #111827' : undefined,
                              borderColor: meta.border === 'all' ? '#475569' : undefined,
                            }}
                            className={`relative px-1.5 overflow-hidden text-ellipsis cursor-cell ${
                              showGridlines
                                ? officeDark
                                  ? 'border border-white/10 text-zinc-100'
                                  : 'border border-[#E2E8F0] text-slate-900'
                                : 'border border-transparent'
                            } ${isPrimary ? 'outline-2 -outline-offset-2 outline-[#107C41] z-10' : ''} ${
                              isSpill ? 'border-l-2 border-l-[#107C41] border-dashed' : ''
                            } ${
                              isFrozenCol ? 'sticky z-10' : ''
                            }`}
                          >
                        {/* In-Cell Data Bar */}
                        {dataBarPct > 0 && (
                          <div
                            className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-xs bg-[#107C41]/25"
                            style={{ width: `${dataBarPct}%` }}
                          />
                        )}

                        {/* Classic Excel Red Corner Triangle for Cell Note */}
                        {meta.note && (
                          <span className="pointer-events-none absolute top-0 right-0 w-0 h-0 border-t-[6px] border-t-rose-600 border-l-[6px] border-l-transparent" />
                        )}

                        {isEditing ? (
                          meta.validationList && meta.validationList.length > 0 ? (
                            <select
                              autoFocus
                              value={rawVal}
                              onChange={(e) => {
                                setCellRaw(key, e.target.value);
                                setEditingCell(null);
                              }}
                              onBlur={() => setEditingCell(null)}
                              className="w-full h-full bg-white text-slate-900 outline-none text-xs"
                            >
                              <option value="">— Выбрать —</option>
                              {meta.validationList.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              autoFocus
                              value={rawVal}
                              onChange={(e) => setCellRaw(key, e.target.value)}
                              onBlur={() => setEditingCell(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  setEditingCell(null);
                                  setSelStart({ col: c, row: Math.min(sheet.rows - 1, r + 1) });
                                  setSelEnd({ col: c, row: Math.min(sheet.rows - 1, r + 1) });
                                } else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  setEditingCell(null);
                                  setSelStart({ col: Math.min(sheet.cols - 1, c + 1), row: r });
                                  setSelEnd({ col: Math.min(sheet.cols - 1, c + 1), row: r });
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null);
                                }
                              }}
                              className="w-full h-full bg-transparent outline-none font-mono text-xs"
                            />
                          )
                        ) : (
                          <span className="relative z-10">{displayVal}</span>
                        )}

                        {/* Classic MS Excel Green Fill Handle Square! */}
                        {isBottomRightOfSel && !isEditing && (
                          <span
                            title="Потяните за уголок для автозаполнения (Fill Handle)"
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setFillDragging(true);
                            }}
                            className="absolute -bottom-[2px] -right-[2px] w-2 h-2 bg-[#107C41] border border-white cursor-crosshair z-20"
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
                );
              })}
            </tbody>
              </table>
            );
          })()}
        </div>

        {/* LIVE EXCEL CHARTS PANEL (10 Types + Multi-Series + Inline Editor) */}
        {(sheet.charts || []).length > 0 && (
          <div
            className={`w-80 shrink-0 border-l p-3 overflow-y-auto space-y-3 ${
              officeDark ? 'bg-[#1E1E1E] border-white/10 text-zinc-100' : 'bg-[#F8FAFC] border-[#D1D1D1] text-slate-900'
            }`}
          >
            <div className="text-xs font-bold text-[#107C41] flex items-center justify-between">
              <span>Диаграммы листа ({sheet.charts!.length})</span>
            </div>
            {sheet.charts!.map((ch) => {
              const serCols = ch.seriesCols?.length ? ch.seriesCols : [ch.valueCol];
              const labels: string[] = [];
              for (let r = ch.startRow; r <= ch.endRow; r++) {
                labels.push(evaluatedMap[makeCellKey(ch.labelCol, r)] || `Стр ${r + 1}`);
              }
              const series = serCols.map((sc, si) => {
                const vals: number[] = [];
                for (let r = ch.startRow; r <= ch.endRow; r++) {
                  const n = Number((evaluatedMap[makeCellKey(sc, r)] || '0').replace(/\s/g, '').replace(/[₽$€%]/g, '').replace(',', '.'));
                  vals.push(Number.isNaN(n) ? 0 : n);
                }
                return { col: sc, name: evaluatedMap[makeCellKey(sc, 0)] || `Ряд ${si + 1}`, vals, color: CHART_COLORS[si % CHART_COLORS.length] };
              });
              const pts = labels.map((label, i) => ({ label, value: Math.abs(series[0]?.vals[i] || 0) })).filter((p) => p.value > 0);
              const allVals = series.flatMap((s) => s.vals.map(Math.abs));
              const maxV = Math.max(1, ...allVals);
              const totalV = Math.max(1, pts.reduce((a, b) => a + b.value, 0));
              const isEditingCh = editingChartId === ch.id;

              return (
                <div key={ch.id} className={`rounded-lg border p-2.5 space-y-2 ${officeDark ? 'bg-[#252526] border-white/10' : 'bg-white border-zinc-200 shadow-xs'}`}>
                  <div className="flex items-center justify-between gap-1.5">
                    <input
                      value={ch.title}
                      onChange={(e) =>
                        updateSheet((s) => ({
                          ...s,
                          charts: (s.charts || []).map((x) => (x.id === ch.id ? { ...x, title: e.target.value } : x)),
                        }))
                      }
                      className="text-xs font-bold bg-transparent outline-none flex-1 truncate"
                    />
                    <button
                      type="button"
                      title="Настроить диаграмму"
                      onClick={() => setEditingChartId(isEditingCh ? null : ch.id)}
                      className="px-1 text-[11px] rounded hover:bg-zinc-200/50 cursor-pointer"
                    >
                      ⚙
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSheet((s) => ({ ...s, charts: (s.charts || []).filter((x) => x.id !== ch.id) }))}
                      className="text-zinc-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isEditingCh && (
                    <div className="p-2 rounded border border-slate-200 bg-slate-50 text-slate-900 space-y-1.5 text-[10px]">
                      <div className="flex items-center gap-1.5">
                        <span className="w-10">Тип:</span>
                        <select
                          value={ch.type}
                          onChange={(e) =>
                            updateSheet((s) => ({
                              ...s,
                              charts: (s.charts || []).map((x) => (x.id === ch.id ? { ...x, type: e.target.value as ExcelChartDef['type'] } : x)),
                            }))
                          }
                          className="flex-1 px-1 py-0.5 rounded border border-slate-300 bg-white"
                        >
                          <option value="bar">Гистограмма</option>
                          <option value="hbar">Линейчатая</option>
                          <option value="line">Линейная</option>
                          <option value="area">С областями</option>
                          <option value="pie">Круговая</option>
                          <option value="donut">Кольцевая</option>
                          <option value="scatter">Точечная</option>
                          <option value="combo">Комбинированная</option>
                          <option value="histogram">Частоты</option>
                          <option value="radar">Лепестковая</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span>Строки:</span>
                        <input type="number" min={1} value={ch.startRow + 1} onChange={(e) => updateSheet((s) => ({ ...s, charts: (s.charts || []).map((x) => x.id === ch.id ? { ...x, startRow: Math.max(0, Number(e.target.value) - 1) } : x) }))} className="w-12 px-1 py-0.5 rounded border border-slate-300 bg-white" />
                        <span>–</span>
                        <input type="number" min={1} value={ch.endRow + 1} onChange={(e) => updateSheet((s) => ({ ...s, charts: (s.charts || []).map((x) => x.id === ch.id ? { ...x, endRow: Math.max(x.startRow, Number(e.target.value) - 1) } : x) }))} className="w-12 px-1 py-0.5 rounded border border-slate-300 bg-white" />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from({ length: Math.min(sheet.cols, 8) }).map((_, ci) => {
                          if (ci === ch.labelCol) return null;
                          const checked = serCols.includes(ci);
                          return (
                            <label key={ci} className="inline-flex items-center gap-0.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked ? serCols.filter((x) => x !== ci) : [...serCols, ci].sort((a, b) => a - b);
                                  if (!next.length) return;
                                  updateSheet((s) => ({
                                    ...s,
                                    charts: (s.charts || []).map((x) => x.id === ch.id ? { ...x, valueCol: next[0], seriesCols: next } : x),
                                  }));
                                }}
                              />
                              {colIndexToLetter(ci)}
                            </label>
                          );
                        })}
                      </div>
                      <div className="flex gap-3">
                        <label className="inline-flex items-center gap-1"><input type="checkbox" checked={ch.showLegend !== false} onChange={(e) => updateSheet((s) => ({ ...s, charts: (s.charts || []).map((x) => x.id === ch.id ? { ...x, showLegend: e.target.checked } : x) }))} />Легенда</label>
                        <label className="inline-flex items-center gap-1"><input type="checkbox" checked={ch.showLabels !== false} onChange={(e) => updateSheet((s) => ({ ...s, charts: (s.charts || []).map((x) => x.id === ch.id ? { ...x, showLabels: e.target.checked } : x) }))} />Подписи</label>
                      </div>
                    </div>
                  )}

                  {allVals.every((v) => v === 0) ? (
                    <div className="text-[10px] opacity-60 py-6 text-center">Заполните числовые ячейки для отображения диаграммы</div>
                  ) : ch.type === 'pie' || ch.type === 'donut' ? (
                    <div className="flex items-center gap-2">
                      <svg viewBox="0 0 100 100" className="w-28 h-28 shrink-0">
                        {(() => {
                          let cum = 0;
                          return pts.map((p, i) => {
                            const frac = p.value / totalV;
                            const startA = cum * 2 * Math.PI - Math.PI / 2;
                            cum += frac;
                            const endA = cum * 2 * Math.PI - Math.PI / 2;
                            const x1 = 50 + 42 * Math.cos(startA);
                            const y1 = 50 + 42 * Math.sin(startA);
                            const x2 = 50 + 42 * Math.cos(endA);
                            const y2 = 50 + 42 * Math.sin(endA);
                            return <path key={i} d={`M 50 50 L ${x1} ${y1} A 42 42 0 ${frac > 0.5 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={CHART_COLORS[i % CHART_COLORS.length]} />;
                          });
                        })()}
                        {ch.type === 'donut' && <circle cx="50" cy="50" r="22" fill={officeDark ? '#252526' : '#ffffff'} />}
                      </svg>
                      <div className="space-y-1 text-[10px] min-w-0 flex-1">
                        {pts.slice(0, 6).map((p, i) => (
                          <div key={i} className="flex items-center gap-1.5 truncate">
                            <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                            <span className="truncate">{p.label}</span>
                            <span className="ml-auto font-mono opacity-75">{Math.round((p.value / totalV) * 100)}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : ch.type === 'radar' ? (
                    <svg viewBox="0 0 180 150" className="w-full h-36">
                      {(() => {
                        const cx = 90, cy = 74, R = 52;
                        const n = Math.max(3, labels.length);
                        const ring = (frac: number) => Array.from({ length: n }, (_, i) => {
                          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
                          return `${cx + R * frac * Math.cos(a)},${cy + R * frac * Math.sin(a)}`;
                        }).join(' ');
                        return (
                          <>
                            {[0.33, 0.66, 1].map((f) => <polygon key={f} points={ring(f)} fill="none" stroke="#94a3b8" strokeWidth="0.6" opacity="0.5" />)}
                            {labels.map((l, i) => {
                              const a = (i / n) * Math.PI * 2 - Math.PI / 2;
                              return <text key={i} x={cx + (R + 12) * Math.cos(a)} y={cy + (R + 12) * Math.sin(a)} textAnchor="middle" fontSize="7" fill="currentColor">{l.slice(0, 6)}</text>;
                            })}
                            {series.map((s, si) => {
                              const poly = s.vals.map((v, i) => {
                                const a = (i / n) * Math.PI * 2 - Math.PI / 2;
                                const r = (Math.abs(v) / maxV) * R;
                                return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
                              }).join(' ');
                              return <polygon key={si} points={poly} fill={`${s.color}33`} stroke={s.color} strokeWidth="1.8" />;
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  ) : ch.type === 'scatter' ? (
                    <svg viewBox="0 0 260 120" className="w-full h-32">
                      <line x1="20" y1="100" x2="246" y2="100" stroke="#94a3b8" strokeWidth="0.8" />
                      <line x1="20" y1="12" x2="20" y2="100" stroke="#94a3b8" strokeWidth="0.8" />
                      {series.map((s, si) => s.vals.map((v, i) => {
                        const x = 24 + (labels.length > 1 ? (i / (labels.length - 1)) * 214 : 107);
                        const y = 98 - (Math.abs(v) / maxV) * 80;
                        return <circle key={`${si}_${i}`} cx={x} cy={y} r="4" fill={s.color} opacity="0.85" />;
                      }))}
                    </svg>
                  ) : ch.type === 'histogram' ? (
                    <svg viewBox="0 0 260 120" className="w-full h-32">
                      {(() => {
                        const nums = series[0]?.vals || [];
                        const mn = Math.min(...nums), mx = Math.max(...nums);
                        const bins = 5;
                        const span = Math.max(1e-6, mx - mn);
                        const counts = Array(bins).fill(0);
                        nums.forEach((v) => { counts[Math.min(bins - 1, Math.floor(((v - mn) / span) * bins))]++; });
                        const maxC = Math.max(1, ...counts);
                        return counts.map((c, i) => {
                          const bh = (c / maxC) * 78;
                          const bx = 20 + i * 44;
                          return (
                            <g key={i}>
                              <rect x={bx} y={98 - bh} width="40" height={bh} fill="#107C41" rx="2" />
                              <text x={bx + 20} y={112} textAnchor="middle" fontSize="7" fill="currentColor">{Math.round(mn + (i * span) / bins)}</text>
                              <text x={bx + 20} y={Math.max(12, 94 - bh)} textAnchor="middle" fontSize="8" fill="currentColor">{c}</text>
                            </g>
                          );
                        });
                      })()}
                    </svg>
                  ) : ch.type === 'combo' ? (
                    <svg viewBox="0 0 260 120" className="w-full h-32">
                      {labels.map((l, i) => {
                        const bw = 220 / Math.max(1, labels.length);
                        const bh = (Math.abs(series[0]?.vals[i] || 0) / maxV) * 82;
                        return (
                          <g key={i}>
                            <rect x={20 + i * bw + bw * 0.18} y={100 - bh} width={Math.max(6, bw * 0.64)} height={bh} fill={series[0]?.color || '#107C41'} rx="2" />
                            <text x={20 + i * bw + bw / 2} y="114" textAnchor="middle" fontSize="7" fill="currentColor">{l.slice(0, 6)}</text>
                          </g>
                        );
                      })}
                      {(series[1] || series[0]) && (() => {
                        const s = series[1] || series[0];
                        const bw = 220 / Math.max(1, labels.length);
                        const d = s.vals.map((v, i) => `${i ? 'L' : 'M'} ${20 + i * bw + bw / 2} ${100 - (Math.abs(v) / maxV) * 82}`).join(' ');
                        return <path d={d} fill="none" stroke="#185ABD" strokeWidth="2.4" />;
                      })()}
                    </svg>
                  ) : ch.type === 'line' || ch.type === 'area' ? (
                    <svg viewBox="0 0 260 120" className="w-full h-32">
                      {series.map((s, si) => {
                        const coords = s.vals.map((v, i) => ({
                          x: 16 + (labels.length > 1 ? (i / (labels.length - 1)) * 228 : 114),
                          y: 100 - (Math.abs(v) / maxV) * 82,
                        }));
                        const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
                        return (
                          <g key={si}>
                            {ch.type === 'area' && <path d={`${lineD} L ${coords[coords.length - 1].x} 100 L ${coords[0].x} 100 Z`} fill={`${s.color}33`} />}
                            <path d={lineD} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinecap="round" />
                            {coords.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r="3" fill={s.color} />)}
                          </g>
                        );
                      })}
                      {labels.map((l, i) => (
                        <text key={i} x={16 + (labels.length > 1 ? (i / (labels.length - 1)) * 228 : 114)} y="114" textAnchor="middle" fontSize="7" fill="currentColor" opacity="0.7">{l.slice(0, 6)}</text>
                      ))}
                    </svg>
                  ) : ch.type === 'hbar' ? (
                    <div className="space-y-1.5">
                      {pts.slice(0, 6).map((p, i) => (
                        <div key={i} className="space-y-0.5 text-[10px]">
                          <div className="flex justify-between">
                            <span className="truncate">{p.label}</span>
                            {ch.showLabels !== false && <span className="font-mono font-bold">{p.value.toLocaleString('ru-RU')}</span>}
                          </div>
                          <div className="h-2.5 rounded bg-zinc-500/15 overflow-hidden">
                            <div className="h-full rounded" style={{ width: `${(p.value / maxV) * 100}%`, backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="h-32 flex items-end gap-1.5 pt-3 px-1">
                      {labels.slice(0, 8).map((l, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0">
                          {ch.showLabels !== false && <span className="text-[8px] font-mono opacity-70 truncate">{Math.round(series[0]?.vals[i] || 0)}</span>}
                          <div className="w-full flex-1 flex items-end gap-0.5">
                            {series.map((s, si) => (
                              <div key={si} className="flex-1 rounded-t" style={{ height: `${Math.max(4, (Math.abs(s.vals[i] || 0) / maxV) * 100)}%`, backgroundColor: s.color }} />
                            ))}
                          </div>
                          <span className="text-[8px] truncate w-full text-center opacity-75">{l.slice(0, 6)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {ch.showLegend !== false && series.length > 1 && (
                    <div className="flex flex-wrap gap-2 text-[9px] opacity-80 pt-1">
                      {series.map((s, si) => (
                        <span key={si} className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: s.color }} />
                          {s.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PIVOT BUILDER MODAL */}
      {pivotModalOpen && (
        <div className="fixed inset-0 z-[1200] bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white text-slate-900 border border-slate-200 shadow-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between font-bold text-sm text-[#107C41]">
              <span>Конструктор сводной таблицы</span>
              <button type="button" onClick={() => setPivotModalOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span>Строки 1</span>
                <select value={pivotDraft.rowCol} onChange={(e) => setPivotDraft({ ...pivotDraft, rowCol: Number(e.target.value) })} className="w-full border rounded px-2 py-1">
                  {Array.from({ length: Math.min(sheet.cols, 12) }).map((_, c) => <option key={c} value={c}>{colIndexToLetter(c)} — {sheet.cells[makeCellKey(c, 0)] || `Колонка ${c + 1}`}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span>Строки 2 (необяз.)</span>
                <select value={pivotDraft.rowCol2 ?? -1} onChange={(e) => setPivotDraft({ ...pivotDraft, rowCol2: Number(e.target.value) < 0 ? undefined : Number(e.target.value) })} className="w-full border rounded px-2 py-1">
                  <option value={-1}>Нет</option>
                  {Array.from({ length: Math.min(sheet.cols, 12) }).map((_, c) => <option key={c} value={c}>{colIndexToLetter(c)} — {sheet.cells[makeCellKey(c, 0)] || `Колонка ${c + 1}`}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span>Столбцы (кросс)</span>
                <select value={pivotDraft.colCol ?? -1} onChange={(e) => setPivotDraft({ ...pivotDraft, colCol: Number(e.target.value) < 0 ? undefined : Number(e.target.value) })} className="w-full border rounded px-2 py-1">
                  <option value={-1}>Нет</option>
                  {Array.from({ length: Math.min(sheet.cols, 12) }).map((_, c) => <option key={c} value={c}>{colIndexToLetter(c)} — {sheet.cells[makeCellKey(c, 0)] || `Колонка ${c + 1}`}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span>Значения</span>
                <select value={pivotDraft.valCol} onChange={(e) => setPivotDraft({ ...pivotDraft, valCol: Number(e.target.value) })} className="w-full border rounded px-2 py-1">
                  {Array.from({ length: Math.min(sheet.cols, 12) }).map((_, c) => <option key={c} value={c}>{colIndexToLetter(c)} — {sheet.cells[makeCellKey(c, 0)] || `Колонка ${c + 1}`}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span>Операция</span>
                <select value={pivotDraft.op} onChange={(e) => setPivotDraft({ ...pivotDraft, op: e.target.value as OfficePivotConfig['op'] })} className="w-full border rounded px-2 py-1">
                  <option value="sum">Сумма</option>
                  <option value="count">Количество</option>
                  <option value="avg">Среднее</option>
                  <option value="min">Минимум</option>
                  <option value="max">Максимум</option>
                </select>
              </label>
              <label className="space-y-1">
                <span>Срез / фильтр</span>
                <select value={pivotDraft.filterCol ?? -1} onChange={(e) => setPivotDraft({ ...pivotDraft, filterCol: Number(e.target.value) < 0 ? undefined : Number(e.target.value) })} className="w-full border rounded px-2 py-1">
                  <option value={-1}>Нет</option>
                  {Array.from({ length: Math.min(sheet.cols, 12) }).map((_, c) => <option key={c} value={c}>{colIndexToLetter(c)} — {sheet.cells[makeCellKey(c, 0)] || `Колонка ${c + 1}`}</option>)}
                </select>
              </label>
            </div>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={Boolean(pivotDraft.pctOfTotal)} onChange={(e) => setPivotDraft({ ...pivotDraft, pctOfTotal: e.target.checked })} />
              Добавить вычисляемый столбец «% от итога»
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPivotModalOpen(false)} className="px-3 py-1.5 rounded border cursor-pointer">Отмена</button>
              <button type="button" onClick={createPivotFromDraft} className="px-3 py-1.5 rounded bg-[#107C41] text-white font-bold cursor-pointer">Создать сводную</button>
            </div>
          </div>
        </div>
      )}

      {/* NAMED RANGES MANAGER MODAL */}
      {nameMgrOpen && (
        <div className="fixed inset-0 z-[1200] bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white text-slate-900 border border-slate-200 shadow-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between font-bold text-sm text-[#107C41]">
              <span>Диспетчер имён</span>
              <button type="button" onClick={() => setNameMgrOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1">
              {Object.entries(sheet.definedNames || {}).length === 0 ? (
                <div className="opacity-60">Именованные диапазоны ещё не заданы</div>
              ) : Object.entries(sheet.definedNames || {}).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 border">
                  <span className="font-mono font-bold text-[#107C41]">{k}</span>
                  <span className="font-mono">{v}</span>
                  <button type="button" onClick={() => updateSheet((s) => { const next = { ...(s.definedNames || {}) }; delete next[k]; return { ...s, definedNames: next }; })} className="text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input value={newNameKey} onChange={(e) => setNewNameKey(e.target.value)} placeholder="Имя (напр. НДС)" className="flex-1 px-2 py-1 border rounded" />
              <input value={newNameVal} onChange={(e) => setNewNameVal(e.target.value)} placeholder="0.2 или =SUM(B2:B5)" className="flex-1 px-2 py-1 border rounded font-mono" />
              <button
                type="button"
                onClick={() => {
                  const k = newNameKey.trim().replace(/\s+/g, '_');
                  if (!k || !newNameVal.trim()) return;
                  updateSheet((s) => ({ ...s, definedNames: { ...(s.definedNames || {}), [k]: newNameVal.trim() } }));
                  setNewNameKey('');
                  setNewNameVal('');
                }}
                className="px-3 py-1 rounded bg-[#107C41] text-white font-bold cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHEET TABS BAR (Authentic Bottom Excel Sheet Tabs with Tab Colors & Context Menu) */}
      <div className={`h-7 px-2 border-t flex items-center gap-1 overflow-x-auto text-xs ${officeDark ? 'bg-[#1E1E1E] border-white/10' : 'bg-[#F3F2F1] border-[#D1D1D1]'}`}>
        {sheets.map((s, idx) => {
          const active = idx === activeSheetIdx;
          const tabClr = s.tabColor || (active ? EXCEL_GREEN : 'transparent');
          return (
            <div
              key={idx}
              style={{ borderBottomColor: tabClr }}
              onContextMenu={(e) => {
                e.preventDefault();
                setTabMenu({ idx, x: Math.min(window.innerWidth - 210, e.clientX), y: Math.max(8, e.clientY - 220) });
              }}
              className={`inline-flex items-center rounded-t border-b-[3px] transition whitespace-nowrap ${
                active
                  ? officeDark
                    ? 'bg-[#252526] text-emerald-400 shadow-xs'
                    : 'bg-white text-[#107C41] shadow-xs'
                  : officeDark
                  ? 'text-zinc-400 hover:bg-white/5'
                  : 'text-slate-600 hover:bg-white/60'
              }`}
            >
              <button
                type="button"
                onClick={() => onChangeActiveSheetIdx(idx)}
                onDoubleClick={() => setExcelModal({ kind: 'rename', idx, value: s.name })}
                className="pl-2.5 pr-1.5 py-1 text-[11px] font-semibold cursor-pointer"
              >
                {s.name}
              </button>
              <button
                type="button"
                title="Действия с листом"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setTabMenu({ idx, x: Math.min(window.innerWidth - 210, r.left), y: Math.max(8, r.top - 220) });
                }}
                className="pr-1.5 py-1 text-[9px] opacity-65 hover:opacity-100 cursor-pointer"
              >
                ▾
              </button>
            </div>
          );
        })}
        <button
          type="button"
          title="Добавить новый лист"
          onClick={() => {
            const next: OfficeSheet = { name: `Лист${sheets.length + 1}`, rows: 35, cols: 12, cells: {}, styles: {} };
            onChangeSheets([...sheets, next]);
            onChangeActiveSheetIdx(sheets.length);
          }}
          className="w-6 h-6 rounded-full hover:bg-[#107C41]/15 text-[#107C41] flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* SHEET TAB CONTEXT MENU */}
      {tabMenu && (
        <div
          className="fixed inset-0 z-[1240]"
          onClick={() => setTabMenu(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: tabMenu.x, top: tabMenu.y }}
            data-testid="excel-tab-menu"
            className={`fixed w-52 rounded-xl border shadow-2xl p-2 text-xs space-y-1.5 ${
              officeDark ? 'bg-[#252526] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-slate-900'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                const s = sheets[tabMenu.idx];
                if (s) setExcelModal({ kind: 'rename', idx: tabMenu.idx, value: s.name });
                setTabMenu(null);
              }}
              className="w-full text-left px-2 py-1 rounded hover:bg-[#107C41]/10 cursor-pointer font-medium"
            >
              Переименовать
            </button>
            <button
              type="button"
              onClick={() => {
                const src = sheets[tabMenu.idx];
                if (src) {
                  const copy = JSON.parse(JSON.stringify(src)) as OfficeSheet;
                  copy.name = `${src.name} (копия)`;
                  const next = [...sheets];
                  next.splice(tabMenu.idx + 1, 0, copy);
                  onChangeSheets(next);
                  onChangeActiveSheetIdx(tabMenu.idx + 1);
                }
                setTabMenu(null);
              }}
              className="w-full text-left px-2 py-1 rounded hover:bg-[#107C41]/10 cursor-pointer font-medium"
            >
              Дублировать лист
            </button>
            <div className="px-2 pt-1 border-t border-current/10">
              <div className="text-[10px] opacity-65 mb-1">Цвет ярлычка:</div>
              <div className="flex items-center gap-1.5">
                {['#107C41', '#185ABD', '#B7472A', '#D97706', '#7C3AED'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    onClick={() => {
                      onChangeSheets(sheets.map((x, i) => (i === tabMenu.idx ? { ...x, tabColor: c } : x)));
                      setTabMenu(null);
                    }}
                    style={{ backgroundColor: c }}
                    className="w-5 h-5 rounded-full border border-black/20 cursor-pointer hover:scale-110 transition"
                  />
                ))}
                <button
                  type="button"
                  title="Без цвета"
                  onClick={() => {
                    onChangeSheets(sheets.map((x, i) => (i === tabMenu.idx ? { ...x, tabColor: undefined } : x)));
                    setTabMenu(null);
                  }}
                  className="px-1.5 py-0.5 text-[9px] rounded border border-zinc-400/50 cursor-pointer"
                >
                  Сброс
                </button>
              </div>
            </div>
            {sheets.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next = sheets.filter((_, i) => i !== tabMenu.idx);
                  onChangeSheets(next);
                  onChangeActiveSheetIdx(Math.max(0, Math.min(activeSheetIdx, next.length - 1)));
                  setTabMenu(null);
                }}
                className="w-full text-left px-2 py-1 rounded text-rose-600 hover:bg-rose-500/10 cursor-pointer font-medium border-t border-current/10"
              >
                Удалить лист
              </button>
            )}
          </div>
        </div>
      )}

      {/* IN-APP EXCEL MODALS (Validation, Cell Note, Rename Sheet, Text to Columns) */}
      {excelModal && (
        <div className="fixed inset-0 z-[1250] bg-black/40 flex items-center justify-center p-4" onClick={() => setExcelModal(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid={`excel-modal-${excelModal.kind}`}
            className={`w-full max-w-md rounded-xl border shadow-2xl p-4 space-y-3 text-xs ${
              officeDark ? 'bg-[#252526] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between font-bold text-sm text-[#107C41]">
              <span>
                {excelModal.kind === 'validation' && `Выпадающий список (${activeKey})`}
                {excelModal.kind === 'note' && `Примечание к ячейке ${activeKey}`}
                {excelModal.kind === 'rename' && 'Переименовать лист'}
                {excelModal.kind === 'textToCols' && `Текст по столбцам (${colIndexToLetter(selStart.col)})`}
                {excelModal.kind === 'cellSize' &&
                  `Размер ячеек (${colIndexToLetter(selBounds.c1)}${selBounds.c2 > selBounds.c1 ? `–${colIndexToLetter(selBounds.c2)}` : ''}, стр. ${selBounds.r1 + 1}${selBounds.r2 > selBounds.r1 ? `–${selBounds.r2 + 1}` : ''})`}
              </span>
              <button type="button" onClick={() => setExcelModal(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            {excelModal.kind === 'cellSize' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-[11px] opacity-75 block">Ширина столбца (px)</span>
                    <input
                      data-testid="excel-input-col-width"
                      type="number"
                      min={36}
                      max={600}
                      value={excelModal.colWidth}
                      onChange={(e) => setExcelModal({ ...excelModal, colWidth: e.target.value })}
                      className={`w-full px-2.5 py-1.5 rounded border outline-none font-mono ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] opacity-75 block">Высота строки (px)</span>
                    <input
                      data-testid="excel-input-row-height"
                      type="number"
                      min={18}
                      max={400}
                      value={excelModal.rowHeight}
                      onChange={(e) => setExcelModal({ ...excelModal, rowHeight: e.target.value })}
                      className={`w-full px-2.5 py-1.5 rounded border outline-none font-mono ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        for (let c = selBounds.c1; c <= selBounds.c2; c++) autoFitCol(c);
                        for (let r = selBounds.r1; r <= selBounds.r2; r++) autoFitRow(r);
                        setExcelModal(null);
                      }}
                      className="px-2.5 py-1.5 rounded border border-emerald-500/50 text-[#107C41] font-semibold cursor-pointer"
                    >
                      Автоподбор
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSheet((s) => {
                          const cw = { ...(s.colWidths || {}) };
                          const rh = { ...(s.rowHeights || {}) };
                          for (let c = selBounds.c1; c <= selBounds.c2; c++) delete cw[c];
                          for (let r = selBounds.r1; r <= selBounds.r2; r++) delete rh[r];
                          return { ...s, colWidths: cw, rowHeights: rh };
                        });
                        setExcelModal(null);
                      }}
                      className="px-2.5 py-1.5 rounded border border-zinc-300 cursor-pointer"
                    >
                      Сбросить
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setExcelModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                    <button
                      type="button"
                      data-testid="excel-btn-apply-size"
                      onClick={() => {
                        const w = Math.max(36, Math.min(600, Math.round(Number(excelModal.colWidth) || 108)));
                        const h = Math.max(18, Math.min(400, Math.round(Number(excelModal.rowHeight) || 26)));
                        updateSheet((s) => {
                          const cw = { ...(s.colWidths || {}) };
                          const rh = { ...(s.rowHeights || {}) };
                          for (let c = selBounds.c1; c <= selBounds.c2; c++) cw[c] = w;
                          for (let r = selBounds.r1; r <= selBounds.r2; r++) rh[r] = h;
                          return { ...s, colWidths: cw, rowHeights: rh };
                        });
                        setExcelModal(null);
                      }}
                      className="px-3 py-1.5 rounded bg-[#107C41] text-white font-bold cursor-pointer"
                    >
                      Применить
                    </button>
                  </div>
                </div>
              </>
            )}

            {excelModal.kind === 'validation' && (
              <>
                <div className="flex flex-wrap gap-1">
                  {['Да, Нет', 'В норме, Перерасход, Срочно, Готово', 'Низкий, Средний, Высокий'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExcelModal({ kind: 'validation', value: preset })}
                      className="px-2 py-1 rounded border border-[#107C41]/30 hover:bg-[#107C41]/10 text-[10px] cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  autoFocus
                  value={excelModal.value}
                  onChange={(e) => setExcelModal({ ...excelModal, value: e.target.value })}
                  placeholder="Варианты через запятую..."
                  className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                />
                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      applyStyleToSelection({ validationList: undefined });
                      setExcelModal(null);
                    }}
                    className="px-2.5 py-1.5 rounded border border-rose-400/50 text-rose-600 cursor-pointer"
                  >
                    Удалить список
                  </button>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setExcelModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                    <button
                      type="button"
                      onClick={() => {
                        const list = excelModal.value.split(',').map((s) => s.trim()).filter(Boolean);
                        applyStyleToSelection({ validationList: list.length ? list : undefined });
                        if (list.length) onNotify?.('Excel · Проверка данных', `Добавлен выпадающий список (${list.length} знач.)`, 'ok');
                        setExcelModal(null);
                      }}
                      className="px-3 py-1.5 rounded bg-[#107C41] text-white font-bold cursor-pointer"
                    >
                      Применить
                    </button>
                  </div>
                </div>
              </>
            )}

            {excelModal.kind === 'note' && (
              <>
                <textarea
                  autoFocus
                  rows={3}
                  value={excelModal.value}
                  onChange={(e) => setExcelModal({ ...excelModal, value: e.target.value })}
                  placeholder="Текст примечания..."
                  className={`w-full px-2.5 py-1.5 rounded border outline-none resize-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                />
                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      applyStyleToSelection({ note: undefined });
                      setExcelModal(null);
                    }}
                    className="px-2.5 py-1.5 rounded border border-rose-400/50 text-rose-600 cursor-pointer"
                  >
                    Удалить
                  </button>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setExcelModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                    <button
                      type="button"
                      onClick={() => {
                        applyStyleToSelection({ note: excelModal.value.trim() || undefined });
                        setExcelModal(null);
                      }}
                      className="px-3 py-1.5 rounded bg-[#107C41] text-white font-bold cursor-pointer"
                    >
                      Сохранить
                    </button>
                  </div>
                </div>
              </>
            )}

            {excelModal.kind === 'rename' && (
              <>
                <input
                  autoFocus
                  value={excelModal.value}
                  onChange={(e) => setExcelModal({ ...excelModal, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && excelModal.value.trim()) {
                      onChangeSheets(sheets.map((x, i) => (i === excelModal.idx ? { ...x, name: excelModal.value.trim() } : x)));
                      setExcelModal(null);
                    }
                  }}
                  className={`w-full px-2.5 py-1.5 rounded border outline-none ${officeDark ? 'bg-black/30 border-white/15' : 'bg-white border-zinc-300'}`}
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setExcelModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                  <button
                    type="button"
                    onClick={() => {
                      if (excelModal.value.trim()) {
                        onChangeSheets(sheets.map((x, i) => (i === excelModal.idx ? { ...x, name: excelModal.value.trim() } : x)));
                      }
                      setExcelModal(null);
                    }}
                    className="px-3 py-1.5 rounded bg-[#107C41] text-white font-bold cursor-pointer"
                  >
                    Сохранить
                  </button>
                </div>
              </>
            )}

            {excelModal.kind === 'textToCols' && (() => {
              const delim = excelModal.delim;
              const previewRows: string[][] = [];
              for (let r = selBounds.r1; r <= Math.min(sheet.rows - 1, selBounds.r1 + 2); r++) {
                const raw = sheet.cells[makeCellKey(selStart.col, r)] || '';
                previewRows.push(raw.split(delim).map((p) => p.trim()));
              }
              return (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { d: ',' as const, label: 'Запятая (,)' },
                      { d: ';' as const, label: 'Точка с запятой (;)' },
                      { d: '\t' as const, label: 'Табуляция' },
                      { d: ' ' as const, label: 'Пробел' },
                    ]).map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setExcelModal({ kind: 'textToCols', delim: opt.d })}
                        className={`px-2.5 py-1 rounded border cursor-pointer ${
                          delim === opt.d ? 'bg-[#107C41] text-white border-[#107C41]' : 'border-zinc-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="rounded border border-zinc-300/60 p-2 space-y-1 font-mono text-[11px] bg-black/5">
                    <div className="text-[10px] opacity-65 font-sans">Предпросмотр первых строк:</div>
                    {previewRows.map((pr, i) => (
                      <div key={i} className="flex gap-1.5 overflow-x-auto">
                        {pr.map((cell, ci) => (
                          <span key={ci} className="px-1.5 py-0.5 rounded bg-white text-slate-900 border border-zinc-200 whitespace-nowrap">{cell || '∅'}</span>
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setExcelModal(null)} className="px-3 py-1.5 rounded border border-zinc-300 cursor-pointer">Отмена</button>
                    <button
                      type="button"
                      onClick={() => {
                        const rEnd = selBounds.r2 > selBounds.r1 ? selBounds.r2 : sheet.rows - 1;
                        let maxCols = sheet.cols;
                        let splitCount = 0;
                        updateSheet((s) => {
                          const nc = { ...s.cells };
                          for (let r = selBounds.r1; r <= rEnd; r++) {
                            const k = makeCellKey(selStart.col, r);
                            const raw = nc[k] || '';
                            if (!raw || !raw.includes(delim)) continue;
                            const parts = raw.split(delim).map((p) => p.trim());
                            parts.forEach((p, idx) => {
                              nc[makeCellKey(selStart.col + idx, r)] = p;
                            });
                            maxCols = Math.max(maxCols, selStart.col + parts.length);
                            splitCount++;
                          }
                          return { ...s, cols: Math.min(26, maxCols), cells: nc };
                        });
                        setExcelModal(null);
                        onNotify?.('Excel · Текст по столбцам', `Разделено строк: ${splitCount}`, 'ok');
                      }}
                      className="px-3 py-1.5 rounded bg-[#107C41] text-white font-bold cursor-pointer"
                    >
                      Разделить
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* PRINT PREVIEW MODAL */}
      {printPreviewOpen && (
        <div className="fixed inset-0 z-[1260] bg-black/55 flex items-center justify-center p-4" onClick={() => setPrintPreviewOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            data-testid="excel-print-preview"
            className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl bg-zinc-200 text-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-[#107C41] text-white flex items-center justify-between text-xs font-bold">
              <span>Предпросмотр печати (A4) — {sheet.name}</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => window.print()} className="px-3 py-1 rounded bg-white text-[#107C41] cursor-pointer">
                  Печать / PDF
                </button>
                <button type="button" onClick={() => setPrintPreviewOpen(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6 flex justify-center">
              <div className="w-[794px] min-h-[540px] bg-white shadow-lg p-8 text-[11px]">
                <div className="flex justify-between border-b border-slate-300 pb-2 mb-4">
                  <span className="font-bold text-[#107C41]">{sheet.name}</span>
                  <span className="text-slate-400">Страница 1</span>
                </div>
                <table className="w-full border-collapse">
                  <tbody>
                    {visibleRows.slice(0, 32).map((r) => {
                      const hasAny = Array.from({ length: Math.min(sheet.cols, 10) }).some((_, c) => (evaluatedMap[makeCellKey(c, r)] || '').trim() !== '');
                      if (!hasAny) return null;
                      return (
                        <tr key={r}>
                          {Array.from({ length: Math.min(sheet.cols, 10) }).map((_, c) => {
                            const k = makeCellKey(c, r);
                            const st = sheet.styles?.[k] || {};
                            return (
                              <td
                                key={c}
                                style={{ fontWeight: st.bold || r === 0 ? 700 : 400, background: st.bg || (r === 0 ? '#E6F4EA' : undefined), color: st.color || '#0F172A' }}
                                className="border border-slate-300 px-2 py-1"
                              >
                                {formatExcelDisplayValue(evaluatedMap[k] || '', st)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AUTHENTIC MS EXCEL GREEN STATUS BAR WITH LIVE SELECTION MIN / MAX / SUM / AVG / COUNT! */}
      <div className="h-6 px-3 bg-[#107C41] text-white text-[11px] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <span>Готово</span>
          <span className="opacity-80 hidden sm:inline">Лист: {sheet.name}</span>
        </div>
        <div className="flex items-center gap-3 font-mono">
          {selectionStats.numCount > 0 && (
            <>
              <span className="hidden lg:inline">Мин: {selectionStats.min.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</span>
              <span className="hidden lg:inline">Макс: {selectionStats.max.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</span>
              <span>Среднее: {selectionStats.avg.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</span>
              <span>Количество: {selectionStats.count}</span>
              <span className="font-bold">Сумма: {selectionStats.sum.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</span>
            </>
          )}
          <div className="flex items-center gap-1.5">
            <input type="range" min={70} max={150} step={10} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-16 accent-white cursor-pointer" />
            <span className="w-8 text-right">{zoom}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
