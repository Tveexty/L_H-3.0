import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Cpu,
  Gauge,
  HardDrive,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';

interface VMemDrive {
  drive: string;
  label: string;
  free_gb: number;
  total_gb: number;
  media_type: string;
  is_ssd: boolean;
}

interface VMemStatus {
  ok: boolean;
  platform: string;
  is_admin: boolean;
  pagefile_disabled: boolean;
  physical_ram_total_gb: number;
  physical_ram_used_gb: number;
  current_pagefile_min_mb: number;
  current_pagefile_max_mb: number;
  current_pagefile_used_mb: number;
  current_pagefile_path: string;
  is_fixed_min_max: boolean;
  memory_compression_enabled: boolean;
  clear_pagefile_at_shutdown: boolean;
  disable_paging_executive: boolean;
  config: {
    disabled: boolean;
    enabled: boolean;
    preset_gb: number;
    drive: string;
    fixed_min_max: boolean;
    memory_compression: boolean;
    clear_pagefile_at_shutdown: boolean;
    disable_paging_executive: boolean;
    ssd_rated_tbw: number;
  };
  drives: VMemDrive[];
  tbw: {
    rated_tbw: number;
    daily_write_gb: number;
    yearly_write_tb: number;
    wear_percent_per_year: number;
    estimated_years: number;
    ssd_friendly_score: number;
    write_reduction_pct: number;
    recommendation: string;
  };
  effective_total_ram_gb: number;
  needs_reboot: boolean;
}

interface OptimizeStatus184 {
  ok: boolean;
  engine: string;
  ram_total_gb: number;
  ram_used_gb: number;
  ram_free_gb: number;
  kernel_heap_mb: number;
  goroutines: number;
  auto_idle_enabled: boolean;
  mode: 'turbo' | 'balanced' | 'eco' | string;
  runs_total: number;
  last_result?: {
    freed_ram_mb?: number;
    trimmed_processes?: number;
    message?: string;
    timestamp?: string;
  };
}

export interface LumaRamOptimizerCardProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaRamOptimizerCard: React.FC<LumaRamOptimizerCardProps> = ({
  isDark,
  surfaceCls,
  btnCls,
  mutedCls,
  onPushToast,
}) => {
  const [optStatus, setOptStatus] = useState<OptimizeStatus184 | null>(null);
  const [running, setRunning] = useState(false);
  const [trimApps, setTrimApps] = useState(true);
  const [flushDns, setFlushDns] = useState(true);
  const [cleanTemp, setCleanTemp] = useState(false);
  const [autoIdle, setAutoIdle] = useState(true);
  const [mode, setMode] = useState<'turbo' | 'balanced' | 'eco'>('turbo');
  const [lastBanner, setLastBanner] = useState<string>('');

  const fetchOptStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/kernel/optimize/status');
      if (r.ok) {
        const d: OptimizeStatus184 = await r.json();
        if (d?.ok) {
          setOptStatus(d);
          setAutoIdle(Boolean(d.auto_idle_enabled));
          if (d.mode === 'turbo' || d.mode === 'balanced' || d.mode === 'eco') {
            setMode(d.mode);
          }
        }
      }
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    void fetchOptStatus();
  }, [fetchOptStatus]);

  const handleRunOptimize = async (overrideMode?: 'turbo' | 'balanced' | 'eco') => {
    const nextMode = overrideMode || mode;
    if (overrideMode) setMode(overrideMode);
    setRunning(true);
    try {
      const r = await fetch('/api/kernel/optimize/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trim_apps: trimApps,
          flush_dns: flushDns,
          clean_temp: cleanTemp,
          auto_idle_gc: autoIdle,
          mode: nextMode,
        }),
      });
      const d = await r.json();
      if (d?.ok) {
        setLastBanner(d.message || 'Оптимизация успешно выполнена');
        onPushToast('Оптимизация 1.9', d.message || 'Память и кэши очищены', 'success');
        void fetchOptStatus();
      }
    } catch {
      onPushToast('Оптимизация 1.9', 'Нет связи с ядром LumaCore 2.1.0', 'warning');
    } finally {
      setRunning(false);
    }
  };

  const toggleAutoIdle = async () => {
    const next = !autoIdle;
    setAutoIdle(next);
    try {
      await fetch('/api/kernel/optimize/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trim_apps: false, flush_dns: false, clean_temp: false, auto_idle_gc: next, mode }),
      });
      void fetchOptStatus();
    } catch {
      /* ignore */
    }
  };

  return (
    <div className={`p-4 rounded-2xl border space-y-3.5 ${surfaceCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-extrabold flex items-center gap-2">
            <Gauge className="w-4 h-4 text-emerald-400" />
            Умная оптимизация ОЗУ и отклика системы · 1.9
          </div>
          <div className={`text-xs ${mutedCls}`}>
            Безопасное освобождение неиспользуемых страниц памяти фоновых процессов без закрытия окон и игр
          </div>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRunOptimize()}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg"
        >
          <Zap className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} />
          {running ? 'Оптимизация...' : 'Освободить ОЗУ (1 клик)'}
        </button>
      </div>

      {optStatus && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
          <div className={`p-2.5 rounded-xl border ${btnCls}`}>
            <div className={mutedCls}>Занято ОЗУ</div>
            <div className="font-bold text-sm">
              {optStatus.ram_used_gb} / {optStatus.ram_total_gb} ГБ
            </div>
          </div>
          <div className={`p-2.5 rounded-xl border ${btnCls}`}>
            <div className={mutedCls}>Свободно ОЗУ</div>
            <div className="font-bold text-sm text-emerald-400">{optStatus.ram_free_gb} ГБ</div>
          </div>
          <div className={`p-2.5 rounded-xl border ${btnCls}`}>
            <div className={mutedCls}>Память ядра Luma</div>
            <div className="font-bold text-sm text-cyan-400">{optStatus.kernel_heap_mb} МБ</div>
          </div>
          <div className={`p-2.5 rounded-xl border ${btnCls}`}>
            <div className={mutedCls}>Потоки / Запуски</div>
            <div className="font-bold text-sm">
              {optStatus.goroutines} · #{optStatus.runs_total}
            </div>
          </div>
        </div>
      )}

      {/* Priority Mode Selector */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        {(
          [
            ['turbo', 'Турбо-отклик', 'Повышенный приоритет оболочки'],
            ['balanced', 'Баланс', 'Стандартный планировщик ОС'],
            ['eco', 'Тихий Эко', 'Минимум фона для ноутбуков'],
          ] as const
        ).map(([id, title, sub]) => (
          <button
            key={id}
            type="button"
            onClick={() => void handleRunOptimize(id)}
            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
              mode === id
                ? 'border-emerald-400/70 bg-emerald-500/15 ring-1 ring-emerald-400/50'
                : btnCls
            }`}
          >
            <div className="font-bold">{title}</div>
            <div className={`text-[10px] mt-0.5 truncate ${mutedCls}`}>{sub}</div>
          </button>
        ))}
      </div>

      {/* Options */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
        {[
          {
            label: 'Сжать фон ОЗУ',
            sub: 'Не трогает активное окно',
            active: trimApps,
            onClick: () => setTrimApps((v) => !v),
          },
          {
            label: 'Сброс кэша DNS',
            sub: 'Ускоряет открытие сайтов',
            active: flushDns,
            onClick: () => setFlushDns((v) => !v),
          },
          {
            label: 'Очистка старого Temp',
            sub: 'Файлы старше 24 часов',
            active: cleanTemp,
            onClick: () => setCleanTemp((v) => !v),
          },
          {
            label: 'Авто-очистка в простое',
            sub: 'При загрузке ОЗУ > 82%',
            active: autoIdle,
            onClick: () => void toggleAutoIdle(),
          },
        ].map((opt) => (
          <button
            key={opt.label}
            type="button"
            onClick={opt.onClick}
            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
              opt.active ? 'border-cyan-400/50 bg-cyan-500/10' : btnCls
            }`}
          >
            <div className="font-bold flex items-center justify-between gap-1">
              <span className="truncate">{opt.label}</span>
              <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${opt.active ? 'text-cyan-400' : 'opacity-30'}`} />
            </div>
            <div className={`text-[10px] mt-0.5 truncate ${mutedCls}`}>{opt.sub}</div>
          </button>
        ))}
      </div>

      {(lastBanner || optStatus?.last_result?.message) && (
        <div
          className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            isDark ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span className="truncate">{lastBanner || optStatus?.last_result?.message}</span>
          {optStatus?.last_result?.timestamp && (
            <span className="text-[10px] font-mono opacity-70 shrink-0">{optStatus.last_result.timestamp}</span>
          )}
        </div>
      )}
    </div>
  );
};

interface LumaVirtualMemoryPanelProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  onElevateAdmin: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaVirtualMemoryPanel: React.FC<LumaVirtualMemoryPanelProps> = ({
  isDark,
  surfaceCls,
  btnCls,
  mutedCls,
  onElevateAdmin,
  onPushToast,
}) => {
  const [status, setStatus] = useState<VMemStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [sizeGB, setSizeGB] = useState<number>(4); // -1 = completely disabled, 0 = auto, 2/4/6/8 = fixed GB
  const [drive, setDrive] = useState<string>('C:');
  const [fixedMinMax, setFixedMinMax] = useState<boolean>(true);
  const [memComp, setMemComp] = useState<boolean>(true);
  const [clearAtShutdown, setClearAtShutdown] = useState<boolean>(false);
  const [disablePagingExec, setDisablePagingExec] = useState<boolean>(false);
  const [ratedTBW, setRatedTBW] = useState<number>(300);

  const loadStatus = async (refresh = false) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/kernel/vmem/status${refresh ? '?refresh=1' : ''}`);
      if (r.ok) {
        const d = (await r.json()) as VMemStatus;
        if (d?.ok) {
          setStatus(d);
          if (d.pagefile_disabled || d.config.disabled || d.config.preset_gb === -1) {
            setSizeGB(-1);
          } else {
            setSizeGB(d.config.enabled ? d.config.preset_gb : d.config.preset_gb || 0);
          }
          setDrive(d.config.drive || d.drives[0]?.drive || 'C:');
          setFixedMinMax(d.config.fixed_min_max ?? true);
          setMemComp(d.config.memory_compression ?? true);
          setClearAtShutdown(Boolean(d.config.clear_pagefile_at_shutdown));
          setDisablePagingExec(Boolean(d.config.disable_paging_executive ?? d.disable_paging_executive));
          setRatedTBW(d.config.ssd_rated_tbw || 300);
        }
      }
    } catch {
      /* offline */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus(false);
  }, []);

  const applyVirtualMemoryConfig = async (targetSizeGB: number, overrideNoPageExec?: boolean) => {
    setApplying(true);
    setSizeGB(targetSizeGB);
    const isDisabling = targetSizeGB === -1;
    const nextNoPageExec =
      typeof overrideNoPageExec === 'boolean'
        ? overrideNoPageExec
        : isDisabling && (status?.physical_ram_total_gb || 16) >= 8
        ? true
        : disablePagingExec;
    if (isDisabling && typeof overrideNoPageExec !== 'boolean' && (status?.physical_ram_total_gb || 16) >= 8) {
      setDisablePagingExec(true);
    }
    try {
      const r = await fetch('/api/kernel/vmem/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          size_gb: targetSizeGB,
          disabled: isDisabling,
          drive,
          fixed_min_max: fixedMinMax,
          memory_compression: memComp,
          clear_pagefile_at_shutdown: clearAtShutdown,
          disable_paging_executive: nextNoPageExec,
          ssd_rated_tbw: ratedTBW,
        }),
      });
      const d = await r.json();
      if (d?.status?.ok) setStatus(d.status);
      if (d?.ok) {
        onPushToast(
          'Виртуальная память',
          d.message || (isDisabling ? 'Виртуальная память полностью отключена (0 МБ)' : 'Настройки применены'),
          d.requires_admin ? 'warning' : 'success'
        );
      } else {
        onPushToast('Виртуальная память', d?.error || 'Не удалось применить настройки', 'warning');
      }
    } catch {
      onPushToast('Виртуальная память', 'Нет связи с ядром LumaCore 2.1.0', 'warning');
    } finally {
      setApplying(false);
    }
  };

  const physGB = status?.physical_ram_total_gb || 16;
  const isDisabledSelected = sizeGB === -1;
  const isCurrentlyDisabled = Boolean(status?.pagefile_disabled);
  const effGB = isDisabledSelected ? +physGB.toFixed(1) : +(physGB + (sizeGB > 0 ? sizeGB : 0)).toFixed(1);
  const selectedDrive = status?.drives.find((x) => x.drive === drive) || status?.drives[0];

  // Live preview of SSD TBW wear as user toggles switches before saving
  const liveDailyGB = (() => {
    if (isDisabledSelected) return 0;
    const base = Math.max(2, sizeGB || 2) * 0.75;
    let d = base;
    if (memComp) d *= 0.42;
    if (fixedMinMax) d *= 0.82;
    if (clearAtShutdown) d += Math.max(2, sizeGB || 2) * 1.25;
    return Math.round(d * 100) / 100;
  })();
  const liveYearlyTB = isDisabledSelected ? 0 : Math.round(((liveDailyGB * 365) / 1024) * 1000) / 1000;
  const liveWearPct = isDisabledSelected ? 0 : Math.round(((liveYearlyTB / Math.max(50, ratedTBW)) * 100) * 1000) / 1000;

  return (
    <div className="space-y-4">
      <div className={`p-4 rounded-2xl border space-y-4 ${surfaceCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-extrabold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--luma-accent)]" />
              Виртуальная память · Полное отключение (0 МБ) и Luma SwapBoost
            </div>
            <div className={`text-xs ${mutedCls}`}>
              Отключение файла подкачки в 1 клик (100% работа в быстрой ОЗУ, 0 износа SSD) или бережные пресеты 2 / 4 / 6 / 8 ГБ
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus(true)}
            className={`px-2.5 py-1.5 rounded-xl border text-xs inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Обновить
          </button>
        </div>

        {/* DEDICATED 1-CLICK COMPLETE VIRTUAL MEMORY DISABLE BANNER (1.8.4) */}
        <div
          className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 transition ${
            isDisabledSelected || isCurrentlyDisabled
              ? isDark
                ? 'bg-rose-500/12 border-rose-400/45'
                : 'bg-rose-50 border-rose-300'
              : isDark
              ? 'bg-white/[0.03] border-white/12'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold flex items-center gap-1.5">
                <PowerOff className="w-4 h-4 text-rose-400 shrink-0" />
                Полное отключение виртуальной памяти (Без файла подкачки)
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                  isCurrentlyDisabled
                    ? 'bg-rose-500 text-white'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                }`}
              >
                {isCurrentlyDisabled ? 'ОТКЛЮЧЕНА · 0 МБ' : 'ПОДКАЧКА АКТИВНА'}
              </span>
            </div>
            <div className={`text-[11px] ${mutedCls}`}>
              Убирает <span className="font-mono">pagefile.sys</span> со всех дисков, освобождает гигабайты места на SSD и исключает любые обращения к диску для подкачки.
            </div>
            {isCurrentlyDisabled && (
              <div className="text-[11px] text-rose-300 font-semibold flex items-center gap-1.5 pt-0.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                Файл подкачки сейчас отключён (0 МБ). Если Windows или приложения выдают ошибки памяти — включите «Авто ОС» ниже и перезагрузите ПК!
              </div>
            )}
            {!isCurrentlyDisabled && isDisabledSelected && physGB < 8 && (
              <div className="text-[11px] text-amber-400 font-semibold flex items-center gap-1.5 pt-0.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                На ПК обнаружено {physGB} ГБ ОЗУ — при полном отключении подкачки следите за свободной памятью в тяжёлых играх.
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={applying}
            onClick={() => void applyVirtualMemoryConfig(isCurrentlyDisabled ? 0 : -1)}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50 ${
              isCurrentlyDisabled
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/25'
            }`}
          >
            {isCurrentlyDisabled ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Включить обратно (Авто ОС)
              </>
            ) : (
              <>
                <Ban className="w-3.5 h-3.5" />
                Отключить виртуальную память
              </>
            )}
          </button>
        </div>

        {/* Physical RAM + Luma SwapBoost Combined Bar */}
        <div className={`p-3.5 rounded-xl border space-y-2 ${isDark ? 'bg-black/25 border-white/10' : 'bg-black/[0.03] border-zinc-900/10'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-mono font-bold">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              <span>ОЗУ: {physGB} ГБ</span>
              {isDisabledSelected ? (
                <span className="text-rose-400">· Подкачка: ВЫКЛ (0 МБ · 100% в ОЗУ)</span>
              ) : (
                <>
                  <span className="text-[var(--luma-accent)]">
                    + {sizeGB > 0 ? `${sizeGB} ГБ SwapBoost` : 'Авто ОС'}
                  </span>
                  <span>= {effGB} ГБ</span>
                </>
              )}
            </div>
            <span className="text-[11px] font-mono opacity-75">
              {status?.pagefile_disabled
                ? 'Текущий pagefile: ОТКЛЮЧЁН (0 МБ)'
                : `Текущий pagefile: ${status?.current_pagefile_min_mb ?? 0}–${status?.current_pagefile_max_mb ?? 0} МБ${
                    status?.is_fixed_min_max ? ' (Фикс.)' : ''
                  }`}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-black/30 overflow-hidden flex">
            <div
              style={{ width: `${(physGB / Math.max(1, effGB)) * 100}%` }}
              className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full transition-all duration-300"
            />
            {!isDisabledSelected && sizeGB > 0 && (
              <div
                style={{ width: `${(sizeGB / Math.max(1, effGB)) * 100}%` }}
                className="bg-gradient-to-r from-violet-500 to-emerald-400 h-full transition-all duration-300"
              />
            )}
          </div>
        </div>

        {/* Size Presets: Disabled (-1) / Auto (0) / 2 GB / 4 GB / 6 GB / 8 GB */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
          {[
            { gb: -1, title: 'Выкл (0 МБ)', sub: 'Без подкачки · 100% ОЗУ', danger: true },
            { gb: 0, title: 'Авто (ОС)', sub: 'Управляет Windows', danger: false },
            { gb: 2, title: '+2 ГБ', sub: '2048 МБ · Эко', danger: false },
            { gb: 4, title: '+4 ГБ', sub: '4096 МБ · Оптим.', danger: false },
            { gb: 6, title: '+6 ГБ', sub: '6144 МБ · Игры', danger: false },
            { gb: 8, title: '+8 ГБ', sub: '8192 МБ · Макс.', danger: false },
          ].map((p) => {
            const active = sizeGB === p.gb;
            return (
              <button
                key={p.gb}
                type="button"
                onClick={() => setSizeGB(p.gb)}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? p.danger
                      ? 'border-rose-400 bg-rose-500/18 ring-1 ring-rose-400'
                      : 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)] ring-1 ring-[var(--luma-accent)]'
                    : btnCls
                }`}
              >
                <div className={`font-extrabold text-sm ${p.danger && active ? 'text-rose-300' : ''}`}>{p.title}</div>
                <div className={`text-[10px] font-mono mt-0.5 ${mutedCls}`}>{p.sub}</div>
              </button>
            );
          })}
        </div>

        {/* Drive Selection & TBW Rating */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs ${isDisabledSelected ? 'opacity-60' : ''}`}>
          <div className="space-y-1.5">
            <label className={`text-[11px] font-mono uppercase ${mutedCls}`}>
              Диск для файла подкачки {isDisabledSelected ? '(отключён на всех дисках)' : ''}
            </label>
            <select
              value={drive}
              disabled={isDisabledSelected}
              onChange={(e) => setDrive(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border font-mono outline-none ${btnCls}`}
            >
              {(
                status?.drives || [
                  { drive: 'C:', label: 'System', free_gb: 64, total_gb: 256, media_type: 'NVMe SSD', is_ssd: true },
                ]
              ).map((d) => (
                <option key={d.drive} value={d.drive}>
                  {d.drive} ({d.media_type} · свободно {d.free_gb} / {d.total_gb} ГБ)
                </option>
              ))}
            </select>
            {selectedDrive && (
              <div className={`text-[10px] flex items-center gap-1.5 ${mutedCls}`}>
                <HardDrive className="w-3 h-3 text-cyan-400" />
                Тип накопителя: <strong>{selectedDrive.media_type}</strong>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className={`text-[11px] font-mono uppercase ${mutedCls}`}>Ресурс SSD (TBW) для расчёта износа</label>
            <div className="flex gap-1.5">
              {[150, 300, 600, 1200].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setRatedTBW(v)}
                  className={`flex-1 py-2 rounded-xl border font-mono font-bold cursor-pointer ${
                    ratedTBW === v ? 'bg-[var(--luma-accent)] border-[var(--luma-accent)] text-white' : btnCls
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4 SSD Care & RAM Speed Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setDisablePagingExec((v) => !v)}
            className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
              disablePagingExec ? 'border-emerald-500/50 bg-emerald-500/10' : btnCls
            }`}
          >
            <div className="font-bold flex items-center justify-between">
              <span>Ядро ОС в ОЗУ</span>
              <CheckCircle2 className={`w-3.5 h-3.5 ${disablePagingExec ? 'text-emerald-400' : 'opacity-30'}`} />
            </div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>Держит драйверы и ядро Windows в быстрой ОЗУ</div>
          </button>

          <button
            type="button"
            onClick={() => setMemComp((v) => !v)}
            className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
              memComp ? 'border-emerald-500/50 bg-emerald-500/10' : btnCls
            }`}
          >
            <div className="font-bold flex items-center justify-between">
              <span>Сжатие памяти</span>
              <CheckCircle2 className={`w-3.5 h-3.5 ${memComp ? 'text-emerald-400' : 'opacity-30'}`} />
            </div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>Экономит физическую ОЗУ без записи на диск</div>
          </button>

          <button
            type="button"
            disabled={isDisabledSelected}
            onClick={() => setFixedMinMax((v) => !v)}
            className={`p-2.5 rounded-xl border text-left cursor-pointer transition disabled:opacity-45 ${
              fixedMinMax && !isDisabledSelected ? 'border-emerald-500/50 bg-emerald-500/10' : btnCls
            }`}
          >
            <div className="font-bold flex items-center justify-between">
              <span>Min == Max</span>
              <CheckCircle2 className={`w-3.5 h-3.5 ${fixedMinMax && !isDisabledSelected ? 'text-emerald-400' : 'opacity-30'}`} />
            </div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>Фиксированный файл без фрагментации SSD</div>
          </button>

          <button
            type="button"
            disabled={isDisabledSelected}
            onClick={() => setClearAtShutdown((v) => !v)}
            className={`p-2.5 rounded-xl border text-left cursor-pointer transition disabled:opacity-45 ${
              !clearAtShutdown ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-amber-500/50 bg-amber-500/10'
            }`}
          >
            <div className="font-bold flex items-center justify-between">
              <span>Без очистки при выкл.</span>
              {!clearAtShutdown ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              )}
            </div>
            <div className={`text-[10px] mt-0.5 ${mutedCls}`}>
              {!clearAtShutdown ? 'Не перезаписывает SSD при выключении' : 'Осторожно: лишний износ SSD!'}
            </div>
          </button>
        </div>

        {/* Live TBW Wear Calculator Summary */}
        <div
          className={`p-3 rounded-xl border text-xs space-y-1.5 ${
            isDisabledSelected
              ? isDark
                ? 'bg-emerald-500/10 border-emerald-400/25'
                : 'bg-emerald-50 border-emerald-200'
              : isDark
              ? 'bg-cyan-500/8 border-cyan-400/20'
              : 'bg-sky-50 border-sky-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-cyan-400 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              Износ SSD от виртуальной памяти ({ratedTBW} TBW):
            </span>
            <span className="font-mono font-bold text-emerald-400">
              {isDisabledSelected
                ? '0 ГБ/день · 0 ТБ/год (0% износа — 100% защита SSD!)'
                : `~${liveDailyGB} ГБ/день · ${liveYearlyTB} ТБ/год (${liveWearPct}%/год)`}
            </span>
          </div>
          <div className={`text-[11px] ${mutedCls}`}>
            {isDisabledSelected
              ? 'Виртуальная память полностью отключена: запись файла подкачки на SSD отсутствует, система держит все программы напрямую в оперативной памяти.'
              : status?.tbw?.recommendation ||
                `При таком профиле ресурс ${ratedTBW} TBW расходуется всего на ${liveWearPct}% в год — безопасно для NVMe/SATA SSD.`}
          </div>
        </div>

        {status?.needs_reboot && (
          <div className="p-2.5 rounded-xl border border-amber-400/40 bg-amber-500/12 text-amber-200 text-xs flex items-center gap-2">
            <Trash2 className="w-3.5 h-3.5 shrink-0 text-amber-300" />
            <span>Настройки виртуальной памяти записаны в систему и окончательно вступят в силу после перезагрузки Windows.</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!status?.is_admin && (
            <button
              type="button"
              onClick={onElevateAdmin}
              className="px-3 py-2 rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Перезапустить с полными правами (UAC)
            </button>
          )}
          <button
            type="button"
            disabled={applying}
            onClick={() => void applyVirtualMemoryConfig(sizeGB)}
            className={`ml-auto px-4 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg ${
              isDisabledSelected ? 'bg-rose-600 hover:bg-rose-500' : 'bg-[var(--luma-accent)]'
            }`}
          >
            {isDisabledSelected ? <Ban className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
            {applying
              ? 'Применение...'
              : isDisabledSelected
              ? 'Применить: Полностью отключить (0 МБ)'
              : `Применить виртуальную память (${sizeGB > 0 ? `+${sizeGB} ГБ` : 'Авто ОС'})`}
          </button>
        </div>
      </div>

      {/* Built-in Luma OS 1.9 Smart RAM & System Optimizer Card */}
      <LumaRamOptimizerCard
        isDark={isDark}
        surfaceCls={surfaceCls}
        btnCls={btnCls}
        mutedCls={mutedCls}
        onPushToast={onPushToast}
      />
    </div>
  );
};
