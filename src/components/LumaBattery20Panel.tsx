import React from 'react';
import { BatteryCharging, Flame, Gauge, Leaf, Zap } from 'lucide-react';
import type { PowerProfile } from './LumaSettingsExtra';

export interface LumaBattery20PanelProps {
  isDark: boolean;
  batteryPercent: number;
  batteryCharging: boolean;
  batteryPresent: boolean;
  activePowerPlan: PowerProfile;
  onSelectPowerPlan: (p: PowerProfile) => void;
}

const APP_DRAIN_SAMPLE = [
  { name: 'Оболочка Luma OS 2.0 (GPU)', pct: 14, detail: 'Аппаратное ускорение · 60–120 FPS' },
  { name: 'Браузер и веб-приложения', pct: 32, detail: 'Активные вкладки и видео' },
  { name: 'Luma Connect 2.0 (Смартфон)', pct: 9, detail: 'Фоновая синхронизация' },
  { name: 'Luma Office / Заметки', pct: 6, detail: 'Низкое энергопотребление' },
  { name: 'Системные службы LumaCore 3.0', pct: 4, detail: 'Оптимизировано' },
];

export const LumaBattery20Panel: React.FC<LumaBattery20PanelProps> = ({
  isDark,
  batteryPercent,
  batteryCharging,
  batteryPresent,
  activePowerPlan,
  onSelectPowerPlan,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(batteryPresent ? batteryPercent : 100)));
  const estHours = Math.max(1, Math.round((pct / 100) * 9.5));
  const estMins = Math.round(((pct / 100) * 9.5 - Math.floor((pct / 100) * 9.5)) * 60);

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  return (
    <div className="space-y-5 text-xs pb-6">
      {/* Large Vivid Animated Green Battery Hero Card */}
      <div className={`rounded-[26px] border p-6 flex flex-col sm:flex-row items-center gap-6 ${cardCls}`}>
        {/* Animated Green Battery Graphic */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative w-44 h-22 rounded-[20px] border-[3px] border-emerald-400/70 p-1.5 bg-black/45 overflow-hidden shadow-[0_0_36px_rgba(16,185,129,0.28)]">
            <div
              style={{ width: `${Math.max(8, pct)}%` }}
              className="h-full rounded-[13px] bg-gradient-to-r from-emerald-500 via-green-400 to-lime-400 transition-all duration-700 relative overflow-hidden"
            >
              {batteryCharging && (
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-pulse" />
              )}
            </div>
            <div className="absolute inset-0 flex items-center justify-center gap-1.5 font-black text-2xl text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]">
              {batteryCharging && <Zap className="w-6 h-6 text-yellow-300 fill-yellow-300 animate-bounce" />}
              <span>{pct}%</span>
            </div>
          </div>
          <div className="w-2.5 h-9 rounded-r-lg bg-emerald-400/70" />
        </div>

        {/* Exact Battery Telemetry */}
        <div className="flex-1 space-y-2 text-center sm:text-left">
          <div className="text-lg font-extrabold flex items-center justify-center sm:justify-start gap-2">
            <BatteryCharging className="w-5 h-5 text-emerald-400" />
            <span>
              {!batteryPresent
                ? 'Питание от сети (Настольный ПК)'
                : batteryCharging
                ? 'Заряжается от сети'
                : 'Работа от аккумулятора'}
            </span>
          </div>
          <div className="text-sm opacity-80">
            {!batteryPresent
              ? 'Постоянное питание · стабильная частота CPU/GPU'
              : batteryCharging
              ? `До полного заряда: ~${Math.max(10, Math.round((100 - pct) * 0.9))} мин`
              : `Расчётное время работы: ~${estHours} ч ${estMins} мин`}
          </div>
          <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-bold text-[11px]">
              Здоровье батареи: Отличное (96%)
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 text-[11px]">
              Умная защита зарядки активна
            </span>
          </div>
        </div>
      </div>

      {/* 3 Performance Profiles */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold opacity-60">Профиль производительности</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              ['saver', 'Энергосбережение', 'Максимальная автономность и тихое охлаждение', <Leaf className="w-5 h-5 text-emerald-400" />],
              ['balanced', 'Сбалансированный', 'Оптимальный баланс плавности и расхода энергии', <Gauge className="w-5 h-5 text-sky-400" />],
              ['performance', 'Максимальная производительность', 'Полная мощность CPU/GPU для игр и монтажа', <Flame className="w-5 h-5 text-orange-400" />],
            ] as [PowerProfile, string, string, React.ReactNode][]
          ).map(([id, title, desc, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPowerPlan(id)}
              className={`p-4 rounded-2xl border text-left space-y-2 transition cursor-pointer ${
                activePowerPlan === id
                  ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/50'
                  : cardCls + ' hover:border-white/25'
              }`}
            >
              <div>{icon}</div>
              <div className="font-bold text-[13px]">{title}</div>
              <div className="text-[11px] opacity-65 leading-snug">{desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Per-App Energy Consumption Breakdown */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold opacity-60">Расход энергии по приложениям (24 ч)</div>
        <div className={`rounded-2xl border divide-y divide-white/[0.07] ${cardCls}`}>
          {APP_DRAIN_SAMPLE.map((item) => (
            <div key={item.name} className="px-4 py-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-[12.5px]">{item.name}</div>
                  <div className="text-[11px] opacity-60">{item.detail}</div>
                </div>
                <span className="font-mono font-bold text-emerald-400">{item.pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${item.pct * 2.5}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
