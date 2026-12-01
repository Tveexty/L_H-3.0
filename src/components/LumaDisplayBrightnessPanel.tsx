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
  onBrightnessChange: (v: number) => void;
  onToggleDark: () => void;
  eyeCareEnabled: boolean;
  eyeCareWarmth: number;
  onToggleEyeCare: () => void;
  onChangeEyeCareWarmth: (v: number) => void;
  ebookMode: boolean;
  onToggleEbookMode: () => void;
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
  onBrightnessChange,
  onToggleDark,
  eyeCareEnabled,
  eyeCareWarmth,
  onToggleEyeCare,
  onChangeEyeCareWarmth,
  ebookMode,
  onToggleEbookMode,
  textSizePct,
  textWeight,
  displayScalePct,
  onApplyTypography,
  aodConfig,
  onChangeAodConfig,
  onPreviewAod,
  onPushToast,
}) => {
  const [autoBrightness, setAutoBrightness] = useState(true);
  const [screenAttention, setScreenAttention] = useState(true);
  const [colorProfile, setColorProfile] = useState<'standard' | 'vivid' | 'srgb'>('vivid');
  const [refreshMode, setRefreshMode] = useState<'auto' | '60' | '120'>('120');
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
  }, []);

  const applyMonitorMode = async (mode: 'luma_on_1_win_on_2' | 'luma_on_2_win_on_1' | 'luma_all_screens') => {
    setMonitorMode(mode);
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

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  const rowDivider = isDark ? 'border-white/[0.07]' : 'border-zinc-200';

  return (
    <div className="space-y-5 text-xs pb-6">
      {/* Top Visual Preview of Laptop / Multi-Monitor Setup strictly matching image_8.png */}
      <div className="flex flex-col items-center gap-3 pt-1">
        <div className="flex items-end justify-center gap-4">
          {/* Primary Display Preview */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-44 h-28 rounded-xl border-[3px] border-zinc-600 bg-black overflow-hidden relative shadow-2xl">
              <img src="/luma-horizon-blue.jpg" alt="" className="w-full h-full object-cover" />
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-sky-300">
                {monitorMode === 'luma_on_2_win_on_1' && monitors.length >= 2 ? 'Windows' : 'Luma OS'}
              </span>
            </div>
            <div className="w-48 h-1.5 rounded-b-full bg-zinc-600" />
            <span className="text-[11px] opacity-70">Это устройство (Экран 1)</span>
          </div>

          {/* Second Display Preview (always configurable for hybrid multi-monitor) */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              className={`w-40 h-26 rounded-xl border-[3px] overflow-hidden relative shadow-xl ${
                monitorMode === 'luma_on_1_win_on_2'
                  ? 'border-zinc-700 bg-gradient-to-br from-slate-800 to-slate-900'
                  : 'border-sky-500/80 bg-black'
              }`}
            >
              {monitorMode === 'luma_on_1_win_on_2' ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[10px] text-zinc-300">
                  <Monitor className="w-5 h-5 text-sky-400" />
                  <span>Рабочий стол Windows</span>
                </div>
              ) : (
                <img src="/luma-horizon-indigo.jpg" alt="" className="w-full h-full object-cover" />
              )}
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-emerald-300">
                {monitorMode === 'luma_on_1_win_on_2' ? 'Windows' : 'Luma OS'}
              </span>
            </div>
            <div className="w-12 h-1.5 rounded-full bg-zinc-700" />
            <span className="text-[11px] opacity-65">
              Экран 2 ({monitors.length >= 2 ? `${monitors[1].width}×${monitors[1].height}` : 'Подключение'})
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
                  ? 'border-blue-500 bg-blue-500/15 ring-1 ring-blue-500/50'
                  : cardCls + ' hover:border-white/25'
              }`}
            >
              <div className="font-bold text-[12px]">{title}</div>
              <div className="text-[10.5px] opacity-65 mt-0.5">{sub}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Brightness & Auto Brightness Card */}
      <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
        <div className="px-4 py-3.5 flex items-center gap-4">
          <span className="w-28 font-semibold">Яркость</span>
          <Sun className="w-4 h-4 opacity-55 shrink-0" />
          <input
            type="range"
            min={10}
            max={100}
            value={brightness}
            onChange={(e) => onBrightnessChange(Number(e.target.value))}
            className="flex-1 accent-blue-500"
          />
          <Sun className="w-5 h-5 opacity-85 shrink-0" />
          <span className="w-9 text-right font-mono font-bold">{brightness}%</span>
        </div>
        <div className={`px-4 py-3 border-t flex items-center justify-between ${rowDivider}`}>
          <span className="font-semibold">Автоматическая регулировка</span>
          <button
            type="button"
            onClick={() => setAutoBrightness((v) => !v)}
            className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
              autoBrightness ? 'bg-blue-600' : 'bg-zinc-600'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                autoBrightness ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Режим просмотра (Dark Mode / Eye Comfort / eBook Mode) */}
      <div className="space-y-1.5">
        <div className="px-1 text-[11px] font-semibold opacity-60">Режим просмотра</div>
        <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
          <button
            type="button"
            onClick={onToggleDark}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/[0.04] transition cursor-pointer"
          >
            <span className="font-semibold inline-flex items-center gap-2">
              <Moon className="w-4 h-4 text-sky-400" />
              Тёмный режим
            </span>
            <span className="inline-flex items-center gap-1 opacity-70">
              {isDark ? 'Весь день' : 'Выключено'} <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          <div className={`px-4 py-3.5 border-t space-y-2 ${rowDivider}`}>
            <div className="flex items-center justify-between">
              <span className="font-semibold inline-flex items-center gap-2">
                <Eye className="w-4 h-4 text-amber-400" />
                Защита зрения (фильтр синего цвета)
              </span>
              <button
                type="button"
                onClick={onToggleEyeCare}
                className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                  eyeCareEnabled ? 'bg-blue-600' : 'bg-zinc-600'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    eyeCareEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {eyeCareEnabled && (
              <div className="flex items-center gap-3 pt-1">
                <span className="text-[11px] opacity-65">Тёплый оттенок</span>
                <input
                  type="range"
                  min={10}
                  max={80}
                  value={eyeCareWarmth}
                  onChange={(e) => onChangeEyeCareWarmth(Number(e.target.value))}
                  className="flex-1 accent-amber-400"
                />
                <span className="font-mono text-[11px]">{eyeCareWarmth}%</span>
              </div>
            )}
          </div>

          <div className={`px-4 py-3.5 border-t flex items-center justify-between ${rowDivider}`}>
            <div>
              <div className="font-semibold inline-flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-zinc-400" />
                Режим электронной книги
              </div>
              <div className="text-[11px] opacity-60 mt-0.5">
                Перевод экрана в монохромный ч/б режим для комфортного чтения
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleEbookMode}
              className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                ebookMode ? 'bg-blue-600' : 'bg-zinc-600'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform ${
                  ebookMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Масштаб и шрифт strictly matching image_8.png (Образец текста + 3 sliders + Применить / По умолчанию) */}
      <div className="space-y-1.5">
        <div className="px-1 text-[11px] font-semibold opacity-60">Масштаб и шрифт</div>
        <div className={`rounded-2xl border p-4 space-y-4 ${cardCls}`}>
          <div className="flex justify-center">
            <div
              style={{
                fontSize: `${Math.round(14 * (draftTextSize / 100))}px`,
                fontWeight: draftTextWeight,
                transform: `scale(${draftScale / 100})`,
              }}
              className="px-8 py-2.5 rounded-xl bg-white/[0.12] transition-all"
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
                className="flex-1 accent-blue-500"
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
                className="flex-1 accent-blue-500"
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
                className="flex-1 accent-blue-500"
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
              className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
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
              className="px-4 py-1.5 rounded-xl bg-white/12 hover:bg-white/20 font-semibold cursor-pointer"
            >
              По умолчанию
            </button>
          </div>
        </div>
      </div>

      {/* Screen Extras + Always-On Display (AOD) */}
      <div className="space-y-1.5">
        <div className="px-1 text-[11px] font-semibold opacity-60">Экран</div>
        <div className={`rounded-2xl border overflow-hidden ${cardCls}`}>
          <div className="px-4 py-3.5 flex items-center justify-between">
            <span className="font-semibold inline-flex items-center gap-2">
              <Camera className="w-4 h-4 text-sky-400" />
              Экран включён, пока на него смотрят (веб-камера)
            </span>
            <button
              type="button"
              onClick={() => setScreenAttention((v) => !v)}
              className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                screenAttention ? 'bg-blue-600' : 'bg-zinc-600'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white transition-transform ${
                  screenAttention ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className={`px-4 py-3.5 border-t flex items-center justify-between ${rowDivider}`}>
            <span className="font-semibold">Цветовой профиль</span>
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
                  onClick={() => setColorProfile(id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    colorProfile === id ? 'bg-blue-600 text-white' : 'bg-white/10 opacity-75'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className={`px-4 py-3.5 border-t flex items-center justify-between ${rowDivider}`}>
            <span className="font-semibold">Частота обновления экрана</span>
            <div className="flex gap-1.5">
              {(
                [
                  ['auto', 'Динамическая'],
                  ['60', '60 Гц'],
                  ['120', '120 Гц (Высокая)'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRefreshMode(id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    refreshMode === id ? 'bg-blue-600 text-white' : 'bg-white/10 opacity-75'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Always-On Display (AOD) expandable section */}
          <div className={`px-4 py-3.5 border-t space-y-3 ${rowDivider}`}>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setAodOpen((v) => !v)}
                className="text-left cursor-pointer"
              >
                <div className="font-semibold inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  Always-On Display (Экран при бездействии)
                </div>
                <div className="text-[11px] opacity-60">
                  {aodConfig.enabled
                    ? `Включён · через ${aodConfig.idleMinutes} мин · стиль «${aodConfig.style}»`
                    : 'Выключен · нажмите для настройки часов, уведомлений и защиты от выгорания'}
                </div>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPreviewAod}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold cursor-pointer"
                >
                  Превью
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAodConfig({ ...aodConfig, enabled: !aodConfig.enabled })}
                  className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                    aodConfig.enabled ? 'bg-blue-600' : 'bg-zinc-600'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      aodConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {(aodOpen || aodConfig.enabled) && (
              <div className="p-3 rounded-xl bg-black/25 border border-white/10 space-y-3">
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
                          aodConfig.idleMinutes === mins ? 'bg-blue-600 text-white' : 'bg-white/10'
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
                          ? 'border-blue-500 bg-blue-500/20 text-sky-300'
                          : 'border-white/10 bg-white/5'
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
                    className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 outline-none"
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
                        className="accent-blue-500"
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
