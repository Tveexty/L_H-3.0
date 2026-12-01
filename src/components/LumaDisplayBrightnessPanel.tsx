import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronRight,
  Clock,
  Eye,
  Monitor,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { LumaAODConfig } from './LumaAODOverlay';

export interface MonitorDisplayInfo {
  index: number;
  id: string;
  name: string;
  primary: boolean;
  width: number;
  height: number;
  refresh_hz: number;
  role: 'luma' | 'windows';
}

export interface LumaDisplayBrightnessPanelProps {
  isDark: boolean;
  brightness: number;
  hardwareMethod?: string;
  onBrightnessChange: (v: number) => void;
  onToggleDark: () => void;
  eyeCareEnabled: boolean;
  eyeCareWarmth: number;
  onToggleEyeCare: () => void;
  onChangeEyeCareWarmth: (v: number) => void;
  ebookMode: boolean;
  onToggleEbookMode: () => void;
  colorProfile: 'standard' | 'vivid' | 'srgb';
  onChangeColorProfile: (p: 'standard' | 'vivid' | 'srgb') => void;
  smartStayEnabled: boolean;
  smartStayLooking: boolean;
  smartStayStatusText: string;
  onToggleSmartStay: () => void;
  onMonitorModeChanged?: (mode: 'luma_on_1_win_on_2' | 'luma_on_2_win_on_1' | 'luma_all_screens') => void;
  textSizePct: number;
  textWeight: number;
  displayScalePct: number;
  onApplyTypography: (textSize: number, textWeight: number, displayScale: number) => void;
  aodConfig: LumaAODConfig;
  onChangeAodConfig: (next: LumaAODConfig) => void;
  onPreviewAod: () => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaDisplayBrightnessPanel: React.FC<LumaDisplayBrightnessPanelProps> = ({
  isDark,
  brightness,
  hardwareMethod,
  onBrightnessChange,
  onToggleDark,
  eyeCareEnabled,
  eyeCareWarmth,
  onToggleEyeCare,
  onChangeEyeCareWarmth,
  ebookMode,
  onToggleEbookMode,
  colorProfile,
  onChangeColorProfile,
  smartStayEnabled,
  smartStayLooking,
  smartStayStatusText,
  onToggleSmartStay,
  onMonitorModeChanged,
  textSizePct,
  textWeight,
  displayScalePct,
  onApplyTypography,
  aodConfig,
  onChangeAodConfig,
  onPreviewAod,
  onPushToast,
}) => {
  const [autoBrightness, setAutoBrightness] = useState(false);
  const [currentHz, setCurrentHz] = useState<number>(60);
  const [supportedHz, setSupportedHz] = useState<number[]>([60, 120]);
  const [draftTextSize, setDraftTextSize] = useState(textSizePct);
  const [draftTextWeight, setDraftTextWeight] = useState(textWeight);
  const [draftScale, setDraftScale] = useState(displayScalePct);
  const [monitors, setMonitors] = useState<MonitorDisplayInfo[]>([]);
  const [monitorMode, setMonitorMode] = useState<'luma_on_1_win_on_2' | 'luma_on_2_win_on_1' | 'luma_all_screens'>(
    'luma_on_1_win_on_2'
  );
  const [aodOpen, setAodOpen] = useState(false);

  useEffect(() => {
    fetch('/api/kernel/monitors/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.monitors)) setMonitors(d.monitors);
        if (d?.config?.mode) setMonitorMode(d.config.mode);
      })
      .catch(() => {});

    fetch('/api/kernel/display/refresh-rate')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.refresh_hz === 'number' && d.refresh_hz > 0) setCurrentHz(d.refresh_hz);
        if (Array.isArray(d?.supported_hz) && d.supported_hz.length > 0) setSupportedHz(d.supported_hz);
      })
      .catch(() => {});
  }, []);

  const applyMonitorMode = async (mode: 'luma_on_1_win_on_2' | 'luma_on_2_win_on_1' | 'luma_all_screens') => {
    setMonitorMode(mode);
    onMonitorModeChanged?.(mode);
    try {
      const r = await fetch('/api/kernel/monitors/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.monitors)) setMonitors(d.monitors);
        onPushToast(
          'Режим мониторов применён',
          mode === 'luma_all_screens'
            ? 'Luma OS развёрнута на всех дисплеях'
            : mode === 'luma_on_2_win_on_1'
            ? 'Гибридный режим: Luma OS на Экране 2, Windows на Экране 1'
            : 'Гибридный режим: Luma OS на Экране 1, Windows на Экране 2',
          'success'
        );
      }
    } catch {
      /* ignore */
    }
  };

  const applyHardwareHz = async (hz: number) => {
    try {
      const r = await fetch('/api/kernel/display/refresh-rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hz }),
      });
      if (r.ok) {
        const d = await r.json();
        if (typeof d?.refresh_hz === 'number' && d.refresh_hz > 0) setCurrentHz(d.refresh_hz);
        onPushToast('Частота экрана', d?.detail || `Применено: ${hz} Гц`, d?.applied ? 'success' : 'warning');
      }
    } catch {
      /* ignore */
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';
  const rowDivider = isDark ? 'border-white/[0.07]' : 'border-zinc-200';
  const softBtnCls = isDark ? 'bg-white/10 hover:bg-white/20 text-zinc-200' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-800';
  const switchOffCls = isDark ? 'bg-zinc-600' : 'bg-zinc-300';

  const hwBadge =
    hardwareMethod === 'wmi_backlight'
      ? 'Аппаратная подсветка (WMI)'
      : hardwareMethod === 'ddc_ci'
      ? 'Аппаратный монитор (DDC/CI)'
      : hardwareMethod === 'wmi_and_ddc'
      ? 'Подсветка + DDC/CI'
      : 'Системный дисплей (GPU LUT)';

  return (
    <div className="space-y-5 text-xs pb-6">
      {/* Top Visual Preview of Multi-Monitor Setup */}
      <div className="flex flex-col items-center gap-3 pt-1">
        <div className="flex items-end justify-center gap-4">
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 h-28 rounded-xl border-[3px] border-zinc-600 bg-black overflow-hidden relative shadow-2xl">
              <img src="/luma-horizon-blue.jpg" alt="" className="w-full h-full object-cover" />
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-sky-300">
                {monitorMode === 'luma_on_2_win_on_1' && monitors.length >= 2 ? 'Windows' : 'Luma OS'}
              </span>
            </div>
            <div className="w-48 h-1.5 rounded-b-full bg-zinc-500" />
            <span className="text-[11px] opacity-75">
              Экран 1 {monitors[0] ? `(${monitors[0].width}×${monitors[0].height})` : '(Основной)'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <div
              className={`w-40 h-26 rounded-xl border-[3px] overflow-hidden relative shadow-xl ${
                monitorMode === 'luma_on_1_win_on_2'
                  ? 'border-zinc-600 bg-gradient-to-br from-slate-800 to-slate-900'
                  : 'border-sky-500/80 bg-black'
              }`}
            >
              {monitorMode === 'luma_on_1_win_on_2' ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[10px] text-zinc-200">
                  <Monitor className="w-5 h-5 text-sky-400" />
                  <span>Рабочий стол Windows</span>
                </div>
              ) : (
                <img src="/luma-horizon-indigo.jpg" alt="" className="w-full h-full object-cover" />
              )}
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-emerald-300">
                {monitorMode === 'luma_on_1_win_on_2' ? 'Windows' : 'Luma OS'}
              </span>
            </div>
            <div className="w-12 h-1.5 rounded-full bg-zinc-500" />
            <span className="text-[11px] opacity-70">
              Экран 2 ({monitors.length >= 2 ? `${monitors[1].width}×${monitors[1].height}` : 'Не подключён'})
            </span>
          </div>
        </div>

        {/* Multi-Monitor Mode Switcher */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          {(
            [
              ['luma_on_1_win_on_2', 'Luma OS только на Экране 1', 'На Экране 2 — Windows'],
              ['luma_on_2_win_on_1', 'Luma OS только на Экране 2', 'На Экране 1 — Windows'],
              ['luma_all_screens', 'Luma OS на обоих экранах', 'Независимые панели и столы'],
            ] as const
          ).map(([id, title, sub]) => (
            <button
              key={id}
              type="button"
              onClick={() => void applyMonitorMode(id)}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                monitorMode === id
                  ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)] ring-1 ring-[var(--luma-accent)]'
                  : cardCls + (isDark ? ' hover:border-white/25' : ' hover:border-zinc-400')
              }`}
            >
              <div className="font-bold text-[12px]">{title}</div>
              <div className="text-[10.5px] opacity-65 mt-0.5">{sub}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Real Hardware Device Brightness Card */}
      <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
        <div className="px-4 py-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">Яркость экрана устройства</span>
            <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--luma-accent-soft)] text-[var(--luma-accent)] font-mono font-semibold">
              {hwBadge}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Sun className="w-4 h-4 opacity-55 shrink-0" />
            <input
              type="range"
              min={10}
              max={100}
              value={brightness}
              onChange={(e) => onBrightnessChange(Number(e.target.value))}
              className="flex-1 accent-[var(--luma-accent)]"
            />
            <Sun className="w-5 h-5 opacity-85 shrink-0" />
            <span className="w-10 text-right font-mono font-bold">{brightness}%</span>
          </div>
        </div>
        <div className={`px-4 py-3 border-t flex items-center justify-between ${rowDivider}`}>
          <div>
            <div className="font-semibold">Автоматическая регулировка (по времени суток)</div>
            <div className="text-[10.5px] opacity-60">Плавно адаптирует аппаратную яркость экрана утром и вечером</div>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !autoBrightness;
              setAutoBrightness(next);
              if (next) {
                const hr = new Date().getHours();
                const target = hr >= 22 || hr < 7 ? 45 : hr >= 18 ? 70 : 90;
                onBrightnessChange(target);
                onPushToast('Автояркость', `Аппаратная яркость адаптирована под текущее время (${target}%)`, 'info');
              }
            }}
            className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
              autoBrightness ? 'bg-[var(--luma-accent)]' : switchOffCls
            }`}
          >
            <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${autoBrightness ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      </div>

      {/* Режим просмотра (Dark Mode / Real Hardware Eye Care / eBook Mode) */}
      <div className="space-y-1.5">
        <div className="px-1 text-[11px] font-semibold opacity-65">Режим просмотра устройства</div>
        <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
          <button
            type="button"
            onClick={onToggleDark}
            className={`w-full px-4 py-3.5 flex items-center justify-between transition cursor-pointer ${
              isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-black/[0.03]'
            }`}
          >
            <span className="font-semibold inline-flex items-center gap-2">
              <Moon className="w-4 h-4 text-sky-500" />
              Тёмный режим
            </span>
            <span className="inline-flex items-center gap-1 opacity-75">
              {isDark ? 'Включён' : 'Светлая тема'} <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          <div className={`px-4 py-3.5 border-t space-y-2 ${rowDivider}`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold inline-flex items-center gap-2">
                  <Eye className="w-4 h-4 text-amber-500" />
                  Защита зрения (аппаратный фильтр синего GPU LUT)
                </div>
                <div className="text-[10.5px] opacity-60 mt-0.5">
                  Применяет тёплую цветовую температуру ко всему экрану Windows (все приложения)
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleEyeCare}
                className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
                  eyeCareEnabled ? 'bg-[var(--luma-accent)]' : switchOffCls
                }`}
              >
                <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${eyeCareEnabled ? 'translate-x-5' : ''}`} />
              </button>
            </div>
            {eyeCareEnabled && (
              <div className="flex items-center gap-3 pt-1">
                <span className="text-[11px] opacity-70">Тёплый оттенок</span>
                <input
                  type="range"
                  min={10}
                  max={85}
                  value={eyeCareWarmth}
                  onChange={(e) => onChangeEyeCareWarmth(Number(e.target.value))}
                  className="flex-1 accent-amber-500"
                />
                <span className="font-mono text-[11px] font-bold">{eyeCareWarmth}%</span>
              </div>
            )}
          </div>

          <div className={`px-4 py-3.5 border-t flex items-center justify-between ${rowDivider}`}>
            <div>
              <div className="font-semibold inline-flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-zinc-500" />
                Режим электронной книги
              </div>
              <div className="text-[11px] opacity-60 mt-0.5">
                Мягкий бумажный контраст дисплея и ч/б режим для комфортного чтения
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleEbookMode}
              className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
                ebookMode ? 'bg-[var(--luma-accent)]' : switchOffCls
              }`}
            >
              <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${ebookMode ? 'translate-x-5' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Масштаб и шрифт */}
      <div className="space-y-1.5">
        <div className="px-1 text-[11px] font-semibold opacity-65">Масштаб и шрифт</div>
        <div className={`rounded-2xl border p-4 space-y-4 ${cardCls}`}>
          <div className="flex justify-center">
            <div
              style={{
                fontSize: `${Math.round(14 * (draftTextSize / 100))}px`,
                fontWeight: draftTextWeight,
                transform: `scale(${draftScale / 100})`,
              }}
              className={`px-8 py-2.5 rounded-xl transition-all ${isDark ? 'bg-white/[0.10]' : 'bg-zinc-100'}`}
            >
              Образец текста
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-36 font-medium">Размер текста</span>
              <span className="text-xs opacity-60">A</span>
              <input
                type="range"
                min={85}
                max={130}
                value={draftTextSize}
                onChange={(e) => setDraftTextSize(Number(e.target.value))}
                className="flex-1 accent-[var(--luma-accent)]"
              />
              <span className="text-base font-bold opacity-85">A</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="w-36 font-medium">Жирность текста</span>
              <span className="text-xs font-light opacity-60">A</span>
              <input
                type="range"
                min={300}
                max={700}
                step={100}
                value={draftTextWeight}
                onChange={(e) => setDraftTextWeight(Number(e.target.value))}
                className="flex-1 accent-[var(--luma-accent)]"
              />
              <span className="text-sm font-black opacity-90">A</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="w-36 font-medium">Размер отображения</span>
              <span className="text-xs opacity-60">−</span>
              <input
                type="range"
                min={85}
                max={125}
                value={draftScale}
                onChange={(e) => setDraftScale(Number(e.target.value))}
                className="flex-1 accent-[var(--luma-accent)]"
              />
              <span className="text-sm font-bold opacity-85">+</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onApplyTypography(draftTextSize, draftTextWeight, draftScale);
                onPushToast('Масштаб и шрифт', 'Настройки отображения применены', 'success');
              }}
              className="px-4 py-1.5 rounded-xl bg-[var(--luma-accent)] hover:opacity-90 text-white font-bold cursor-pointer"
            >
              Применить
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftTextSize(100);
                setDraftTextWeight(400);
                setDraftScale(100);
                onApplyTypography(100, 400, 100);
              }}
              className={`px-4 py-1.5 rounded-xl font-semibold cursor-pointer ${softBtnCls}`}
            >
              По умолчанию
            </button>
          </div>
        </div>
      </div>

      {/* Screen Hardware Controls + Continuous Smart Stay Camera + Always-On Display (AOD) */}
      <div className="space-y-1.5">
        <div className="px-1 text-[11px] font-semibold opacity-65">Экран и датчики присутствия</div>
        <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
          {/* REAL Continuous Webcam Smart Stay («Экран включён, пока на него смотрят») */}
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold inline-flex items-center gap-2">
                <Camera className={`w-4 h-4 ${smartStayEnabled ? 'text-emerald-500 animate-pulse' : 'text-sky-500'}`} />
                <span>Экран включён, пока на него смотрят (веб-камера)</span>
              </div>
              <div className="text-[11px] opacity-70 mt-0.5 flex items-center gap-1.5">
                {smartStayEnabled && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      smartStayLooking ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-amber-400'
                    }`}
                  />
                )}
                <span>{smartStayStatusText}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleSmartStay}
              className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
                smartStayEnabled ? 'bg-emerald-500' : switchOffCls
              }`}
            >
              <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${smartStayEnabled ? 'translate-x-5' : ''}`} />
            </button>
          </div>

          {/* Hardware Color Profile (real GPU Gamma LUT!) */}
          <div className={`px-4 py-3.5 border-t flex flex-wrap items-center justify-between gap-2 ${rowDivider}`}>
            <div>
              <div className="font-semibold">Цветовой профиль дисплея (GPU LUT)</div>
              <div className="text-[10.5px] opacity-60">Применяется аппаратно ко всему экрану устройства</div>
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  ['standard', 'Обычный'],
                  ['vivid', 'Яркий'],
                  ['srgb', 'sRGB'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeColorProfile(id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    colorProfile === id ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Real Hardware Refresh Rate Switcher (EnumDisplaySettingsW / ChangeDisplaySettingsW!) */}
          <div className={`px-4 py-3.5 border-t flex flex-wrap items-center justify-between gap-2 ${rowDivider}`}>
            <div>
              <div className="font-semibold">Частота обновления экрана ({currentHz} Гц)</div>
              <div className="text-[10.5px] opacity-60">Реальные режимы вашего монитора через Win32 Display API</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {supportedHz.map((hz) => (
                <button
                  key={hz}
                  type="button"
                  onClick={() => void applyHardwareHz(hz)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    currentHz === hz ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                  }`}
                >
                  {hz} Гц
                </button>
              ))}
            </div>
          </div>

          {/* Always-On Display (AOD) */}
          <div className={`px-4 py-3.5 border-t space-y-3 ${rowDivider}`}>
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => setAodOpen((v) => !v)} className="text-left cursor-pointer">
                <div className="font-semibold inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-500" />
                  Always-On Display (Экран при бездействии)
                </div>
                <div className="text-[11px] opacity-65">
                  {aodConfig.enabled
                    ? `Включён · через ${aodConfig.idleMinutes} мин · стиль «${aodConfig.style}»`
                    : 'Выключен · нажмите для настройки часов, уведомлений и защиты от выгорания'}
                </div>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPreviewAod}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${softBtnCls}`}
                >
                  Превью
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAodConfig({ ...aodConfig, enabled: !aodConfig.enabled })}
                  className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                    aodConfig.enabled ? 'bg-[var(--luma-accent)]' : switchOffCls
                  }`}
                >
                  <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${aodConfig.enabled ? 'translate-x-5' : ''}`} />
                </button>
              </div>
            </div>

            {(aodOpen || aodConfig.enabled) && (
              <div
                className={`p-3 rounded-xl border space-y-3 ${
                  isDark ? 'bg-black/25 border-white/10' : 'bg-zinc-50 border-zinc-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="opacity-75 inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Запуск при бездействии:
                  </span>
                  <div className="flex gap-1.5">
                    {([1, 3, 5, 15] as const).map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => onChangeAodConfig({ ...aodConfig, idleMinutes: mins })}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                          aodConfig.idleMinutes === mins ? 'bg-[var(--luma-accent)] text-white' : softBtnCls
                        }`}
                      >
                        {mins} мин
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      ['digital', 'Цифровые часы'],
                      ['analog', 'Аналоговые часы'],
                      ['cosmos', 'Космос Luma'],
                      ['custom', 'Своя картинка / GIF'],
                    ] as const
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onChangeAodConfig({ ...aodConfig, style: st })}
                      className={`py-2 px-2 rounded-xl border font-semibold cursor-pointer ${
                        aodConfig.style === st
                          ? 'border-[var(--luma-accent)] bg-[var(--luma-accent-soft)] text-[var(--luma-accent)]'
                          : isDark
                          ? 'border-white/10 bg-white/5'
                          : 'border-zinc-200 bg-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {aodConfig.style === 'custom' && (
                  <input
                    value={aodConfig.customMediaUrl}
                    onChange={(e) => onChangeAodConfig({ ...aodConfig, customMediaUrl: e.target.value })}
                    placeholder="Ссылка или локальный путь к изображению / GIF..."
                    className={`w-full px-3 py-1.5 rounded-xl border outline-none ${
                      isDark ? 'bg-black/40 border-white/15 text-white' : 'bg-white border-zinc-300 text-zinc-900'
                    }`}
                  />
                )}

                <div className="flex flex-wrap gap-3 text-[11px]">
                  {(
                    [
                      ['showNotifications', 'Уведомления'],
                      ['showMedia', 'Текущий трек'],
                      ['showBattery', 'Процент батареи'],
                      ['wakeOnMouse', 'Пробуждение мышью'],
                      ['burnInShift', 'Защита от выгорания'],
                    ] as const
                  ).map(([key, lbl]) => (
                    <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aodConfig[key]}
                        onChange={(e) => onChangeAodConfig({ ...aodConfig, [key]: e.target.checked })}
                        className="accent-[var(--luma-accent)]"
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
