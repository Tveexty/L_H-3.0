import React, { useEffect, useRef, useState } from "react";
import { FolderOpen, Save, Download, Sparkles, Keyboard, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import "../../products/mobile/cut14.css";
import "../../products/mobile/studio/cut-pro.css";
import { mountCutStudio, importClips } from "../../products/mobile/cut-core.js";
import { pack, unpack } from "../../products/mobile/cut-project.js";
import { loadDuskDemoProject } from "../../products/mobile/studio/workspace-ui.js";
import {
  createWindowsCutPlatform,
  ensureCutHostElements,
} from "../standalone/cut-bridge";

export interface LumaCutStudioWindowProps {
  isDark?: boolean;
  lang?: string;
  kernelBase?: string;
  isDarkTheme?: boolean;
  onNotify?: (
    title: string,
    msg: string,
    kind?: "info" | "success" | "warn",
  ) => void;
  onPushToast?: (
    title: string,
    msg: string,
    kind?: "info" | "success" | "warn",
  ) => void;
}

const FRAME_STEP = 1 / 60;

export const LumaCutStudioWindow: React.FC<LumaCutStudioWindowProps> = ({
  isDark = true,
  onNotify,
  onPushToast,
}) => {
  const notify = onNotify || onPushToast;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectRef = useRef<any>({
    title: "Мой фильм",
    clips: [],
    fps: 30,
    quality: 720,
    ratio: "auto",
  });
  const studioRef = useRef<any>(null);
  const [playhead, setPlayhead] = useState(0);
  const [projectTitle, setProjectTitle] = useState("Мой фильм");
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [showHotkeys, setShowHotkeys] = useState(false);

  const stepFrame = (deltaFrames: number) => {
    setPlayhead((prev) => Math.max(0, prev + deltaFrames * FRAME_STEP));
  };

  const remount = (doc: any) => {
    if (!hostRef.current) return;
    ensureCutHostElements();
    studioRef.current?.dispose?.();
    projectRef.current = doc;
    setProjectTitle(doc.title || "Мой фильм");
    setPlayhead(0);
    const platform = createWindowsCutPlatform(notify);
    studioRef.current = mountCutStudio(
      hostRef.current,
      doc,
      () => Promise.resolve(true),
      () => {},
      platform,
    );
  };

  useEffect(() => {
    remount(projectRef.current);
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable)
        return;
      if (e.code === "ArrowLeft") stepFrame(-1);
      else if (e.code === "ArrowRight") stepFrame(1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      studioRef.current?.dispose?.();
      studioRef.current = null;
    };
  }, []);

  const handleNewProject = () => {
    remount({
      title: "Новый фильм",
      clips: [],
      fps: 30,
      quality: 720,
      ratio: "auto",
    });
    notify?.("Luma Cut Studio", "Создан новый проект", "info");
  };

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      const demo = await loadDuskDemoProject(importClips);
      remount(demo);
      notify?.("Luma Cut Studio", "Открыто демо «Закат»", "success");
    } catch (err: any) {
      notify?.("Luma Cut Studio", err?.message || "Не удалось загрузить демо", "warn");
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleOpenProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const reopened = await unpack(file);
      remount(reopened);
      notify?.("Luma Cut Studio", `Открыт проект «${reopened.title}»`, "success");
    } catch (err: any) {
      notify?.("Luma Cut Studio", err?.message || "Не удалось открыть проект", "warn");
    }
  };

  const handleSaveProject = () => {
    try {
      const doc = projectRef.current;
      doc.title = projectTitle.trim() || "Мой фильм";
      const { name, blob } = pack(doc);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      notify?.("Luma Cut Studio", `Проект сохранён: ${name}`, "success");
    } catch (err: any) {
      notify?.("Luma Cut Studio", err?.message || "Ошибка сохранения проекта", "warn");
    }
  };

  const barBg = isDark
    ? "bg-[#121625] border-[#262e46] text-slate-100"
    : "bg-slate-100 border-slate-300 text-slate-900";
  const btnCls = isDark
    ? "bg-[#1f263b] hover:bg-[#2a3350] border border-[#323d5d] text-slate-100"
    : "bg-white hover:bg-slate-200 border border-slate-300 text-slate-900";

  return (
    <div className="relative flex flex-col h-full w-full min-h-0 min-w-0 overflow-hidden bg-[#0d101b] text-slate-100">
      <div className={`flex items-center gap-2 px-3 py-1.5 border-b flex-none flex-wrap ${barBg}`}>
        <input
          value={projectTitle}
          onChange={(e) => {
            setProjectTitle(e.target.value);
            projectRef.current.title = e.target.value || "Мой фильм";
          }}
          aria-label="Название проекта"
          className={`px-2 py-1 text-sm font-semibold rounded-md min-w-0 w-44 ${
            isDark ? "bg-[#0c101c] border border-[#2a334e] text-white" : "bg-white border border-slate-300 text-slate-900"
          }`}
        />
        <button
          type="button"
          onClick={handleNewProject}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md ${btnCls}`}
        >
          <Plus size={14} /> Новый
        </button>
        <button
          type="button"
          onClick={handleLoadDemo}
          disabled={loadingDemo}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md bg-emerald-700/80 hover:bg-emerald-600 border border-emerald-500/60 text-white disabled:opacity-50"
        >
          <Sparkles size={14} /> {loadingDemo ? "Загрузка…" : "Демо «Закат»"}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md ${btnCls}`}
        >
          <FolderOpen size={14} /> Открыть .lumacut
        </button>
        <button
          type="button"
          onClick={handleSaveProject}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md ${btnCls}`}
        >
          <Save size={14} /> Сохранить .lumacut
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".lumacut"
          hidden
          onChange={handleOpenProject}
        />

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            title="Предыдущий кадр (←)"
            onClick={() => stepFrame(-1)}
            className={`px-2 py-1 text-xs rounded-md inline-flex items-center ${btnCls}`}
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-mono text-xs tabular-nums min-w-[60px] text-center">
            {playhead.toFixed(3)}s
          </span>
          <button
            type="button"
            title="Следующий кадр (→)"
            onClick={() => stepFrame(1)}
            className={`px-2 py-1 text-xs rounded-md inline-flex items-center ${btnCls}`}
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            title="Горячие клавиши"
            onClick={() => setShowHotkeys((v) => !v)}
            className={`px-2 py-1 text-xs rounded-md inline-flex items-center gap-1 ${btnCls}`}
          >
            <Keyboard size={14} /> Клавиши
          </button>
          <button
            type="button"
            id="export"
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md bg-violet-600 hover:bg-violet-500 text-white"
          >
            <Download size={14} /> Экспорт MP4
          </button>
        </div>
      </div>
      {showHotkeys && (
        <div className="absolute right-3 top-12 z-50 w-72 rounded-xl border border-[#35405f] bg-[#14192a]/95 p-3 text-xs text-slate-200 shadow-2xl">
          <div className="flex items-center justify-between mb-2">
            <strong className="text-white">Горячие клавиши</strong>
            <button type="button" onClick={() => setShowHotkeys(false)} className="text-slate-400 hover:text-white">✕</button>
          </div>
          <ul className="space-y-1">
            <li><kbd className="px-1 rounded bg-slate-800">Space / K</kbd> — Воспроизведение / пауза</li>
            <li><kbd className="px-1 rounded bg-slate-800">← / →</kbd> — Шаг ±1 кадр</li>
            <li><kbd className="px-1 rounded bg-slate-800">Shift + ← / →</kbd> — Шаг ±5 сек</li>
            <li><kbd className="px-1 rounded bg-slate-800">J / L</kbd> — Перемотка −1с / +1с</li>
            <li><kbd className="px-1 rounded bg-slate-800">Ctrl+B</kbd> — Разрезать клип</li>
            <li><kbd className="px-1 rounded bg-slate-800">Ctrl+Z / Ctrl+Y</kbd> — Отменить / Повторить</li>
            <li><kbd className="px-1 rounded bg-slate-800">M</kbd> — Поставить маркер</li>
            <li><kbd className="px-1 rounded bg-slate-800">I / O</kbd> — Граница входа / выхода</li>
            <li><kbd className="px-1 rounded bg-slate-800">F</kbd> — На весь экран</li>
            <li><kbd className="px-1 rounded bg-slate-800">Ctrl + Колесо</kbd> — Масштаб таймлайна</li>
          </ul>
        </div>
      )}
      <div ref={hostRef} className="flex-1 min-h-0 min-w-0 overflow-hidden" />
    </div>
  );
};
