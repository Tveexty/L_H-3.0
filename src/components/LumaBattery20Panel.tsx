import React, { useEffect, useState } from 'react';
import { Activity, BatteryCharging, Cpu, Flame, Gauge, Leaf, RefreshCw, Zap } from 'lucide-react';
import type { PowerProfile } from './LumaSettingsExtra';

interface RealBatteryReport {
  present: boolean;
  percent: number;
  charging: boolean;
  ac_online: boolean;
  health_percent: number;
  remaining_capacity_mwh: number;
  design_capacity_mwh: number;
  full_charge_capacity_mwh: number;
  cycle_count: number;
  cycle_supported: boolean;
  power_watts: number;
  voltage_mv: number;
  estimated_minutes: number;
  status_text: string;
  chemistry: string;
  manufacturer?: string;
  data_source?: string;
}

interface LiveProcEnergy {
  pid: number;
  name: string;
  cpu: number;
  ram_mb: number;
  sharePct: number;
}

export interface LumaBattery20PanelProps {
  isDark: boolean;
  batteryPercent: number;
  batteryCharging: boolean;
  batteryPresent: boolean;
  activePowerPlan: PowerProfile;
  onSelectPowerPlan: (p: PowerProfile) => void;
}

function formatMinutesRu(totalMin: number): string {
  if (!totalMin || totalMin <= 0) return 'Вычисляется системой…';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

export const LumaBattery20Panel: React.FC<LumaBattery20PanelProps> = ({
  isDark,
  batteryPercent,
  batteryCharging,
  batteryPresent,
  activePowerPlan,
  onSelectPowerPlan,
}) => {
  const [report, setReport] = useState<RealBatteryReport | null>(null);
  const [topApps, setTopApps] = useState<LiveProcEnergy[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadLiveBatteryAndProcesses = async () => {
    setRefreshing(true);
    try {
      const [battRes, procRes] = await Promise.allSettled([
        fetch('/api/kernel/battery/report').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/kernel/processes').then((r) => (r.ok ? r.json() : null)),
      ]);

      if (battRes.status === 'fulfilled' && battRes.value) {
        const b = battRes.value.battery || battRes.value.details || battRes.value;
        if (typeof b?.present === 'boolean') {
          setReport(b as RealBatteryReport);
        }
      }

      if (procRes.status === 'fulfilled' && procRes.value) {
        const list: any[] = Array.isArray(procRes.value.processes)
          ? procRes.value.processes
          : Array.isArray(procRes.value)
          ? procRes.value
          : [];
        // Aggregate real running Windows processes by name & compute relative energy impact (CPU weight + RAM weight)
        const grouped = new Map<string, { pid: number; name: string; cpu: number; ram_mb: number }>();
        for (const p of list) {
          const rawName = String(p.name || p.Name || '').trim();
          if (!rawName || /^idle$/i.test(rawName) || /^system idle/i.test(rawName)) continue;
          const clean = rawName.replace(/\.exe$/i, '');
          const cpu = Math.max(0, Number(p.cpu_percent ?? p.cpu ?? 0));
          const ram = Math.max(0, Number(p.memory_mb ?? p.ram_mb ?? 0));
          const prev = grouped.get(clean.toLowerCase());
          if (prev) {
            prev.cpu += cpu;
            prev.ram_mb += ram;
          } else {
            grouped.set(clean.toLowerCase(), { pid: Number(p.pid || 0), name: clean, cpu, ram_mb: ram });
          }
        }
        const scored = Array.from(grouped.values())
          .map((item) => ({ ...item, score: item.cpu * 4.5 + item.ram_mb * 0.04 }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 6);
        const totalScore = scored.reduce((acc, x) => acc + x.score, 0) || 1;
        setTopApps(
          scored.map((x) => ({
            pid: x.pid,
            name: x.name,
            cpu: Number(x.cpu.toFixed(1)),
            ram_mb: Math.round(x.ram_mb),
            sharePct: Math.max(1, Math.round((x.score / totalScore) * 100)),
          }))
        );
      }
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadLiveBatteryAndProcesses();
    const id = window.setInterval(() => void loadLiveBatteryAndProcesses(), 8000);
    return () => window.clearInterval(id);
  }, []);

  const present = report ? report.present : batteryPresent;
  const pct = Math.max(0, Math.min(100, Math.round(present ? (report ? report.percent : batteryPercent) : 100)));
  const charging = report ? report.charging : batteryCharging;
  const acOnline = report ? report.ac_online : !present || charging;
  const health = report?.health_percent ?? 0;
  const watts = report?.power_watts ?? 0;
  const estMin = report?.estimated_minutes ?? 0;
  const remMWh = report?.remaining_capacity_mwh ?? 0;
  const fullMWh = report?.full_charge_capacity_mwh ?? 0;
  const designMWh = report?.design_capacity_mwh ?? 0;

  const statusHeading = !present
    ? 'Питание от сети (Настольный ПК · АКБ отсутствует)'
    : report?.status_text || (charging ? 'Заряжается от сети' : acOnline ? 'Подключено к сети' : 'Работа от аккумулятора');

  const subtitleText = !present
    ? 'Прямое питание от БП · без ограничений автономности'
    : charging
    ? estMin > 0
      ? `До полного заряда: ~${formatMinutesRu(estMin)}${watts > 0 ? ` · Мощность зарядки: ${watts.toFixed(1)} Вт` : ''}`
      : watts > 0
      ? `Идёт зарядка · Мощность: ${watts.toFixed(1)} Вт`
      : 'Идёт зарядка от сети'
    : acOnline && pct >= 99
    ? 'Батарея полностью заряжена · питание напрямую от адаптера'
    : estMin > 0
    ? `Осталось работы: ~${formatMinutesRu(estMin)}${watts > 0 ? ` · Расход: ${watts.toFixed(1)} Вт` : ''}`
    : watts > 0
    ? `Текущий расход: ${watts.toFixed(1)} Вт (Windows уточняет остаток времени)`
    : 'Работа от аккумулятора · Win32 Power API';

  const cardCls = isDark
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';
  const pillCls = isDark
    ? 'bg-white/[0.07] border-white/10 text-zinc-200'
    : 'bg-zinc-100 border-zinc-200 text-zinc-800';
  const rowDiv = isDark ? 'divide-white/[0.07]' : 'divide-zinc-200';

  const gaugeColor =
    !present || pct >= 50
      ? 'from-emerald-500 via-green-400 to-lime-400'
      : pct >= 20
      ? 'from-amber-500 via-yellow-400 to-orange-400'
      : 'from-rose-600 via-red-500 to-orange-500';

  return (
    <div className="space-y-5 text-xs pb-2">
      {/* Real Hardware Battery Hero Card */}
      <div className={`rounded-[26px] border p-6 flex flex-col sm:flex-row items-center gap-6 ${cardCls}`}>
        {/* Animated Battery Graphic */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className={`relative w-44 h-22 rounded-[20px] border-[3px] p-1.5 overflow-hidden shadow-[0_0_32px_rgba(16,185,129,0.22)] ${
              isDark ? 'border-emerald-400/70 bg-black/45' : 'border-emerald-600/70 bg-zinc-200'
            }`}
          >
            <div
              style={{ width: `${Math.max(8, pct)}%` }}
              className={`h-full rounded-[13px] bg-gradient-to-r ${gaugeColor} transition-all duration-700 relative overflow-hidden`}
            >
              {charging && (
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-pulse" />
              )}
            </div>
            <div className="absolute inset-0 flex items-center justify-center gap-1.5 font-black text-2xl text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
              {(charging || !present) && <Zap className="w-6 h-6 text-yellow-300 fill-yellow-300" />}
              <span>{present ? `${pct}%` : 'AC'}</span>
            </div>
          </div>
          <div className={`w-2.5 h-9 rounded-r-lg ${isDark ? 'bg-emerald-400/70' : 'bg-emerald-600/70'}`} />
        </div>

        {/* Exact Win32 Hardware Battery Telemetry */}
        <div className="flex-1 space-y-2 text-center sm:text-left min-w-0">
          <div className="flex items-center justify-center sm:justify-between gap-2">
            <div className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <BatteryCharging className="w-5 h-5 text-emerald-500 shrink-0" />
              <span>{statusHeading}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadLiveBatteryAndProcesses()}
              title="Обновить аппаратные датчики батареи"
              className={`p-1.5 rounded-xl border transition cursor-pointer shrink-0 ${pillCls}`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="text-xs sm:text-sm opacity-80">{subtitleText}</div>

          <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
            {present && health > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 font-bold text-[11px]">
                Здоровье АКБ: {health}% ({health >= 85 ? 'Отличное' : health >= 65 ? 'Хорошее' : 'Износ'})
              </span>
            )}
            {present && fullMWh > 0 && (
              <span className={`px-2.5 py-1 rounded-full border text-[11px] font-mono ${pillCls}`}>
                {remMWh > 0 ? `${remMWh} / ${fullMWh} мВт·ч` : `Полная: ${fullMWh} мВт·ч`}
                {designMWh > 0 ? ` (завод: ${designMWh})` : ''}
              </span>
            )}
            {present && report?.cycle_supported && report.cycle_count > 0 && (
              <span className={`px-2.5 py-1 rounded-full border text-[11px] font-mono ${pillCls}`}>
                Циклы: {report.cycle_count}
              </span>
            )}
            {present && watts > 0 && (
              <span className={`px-2.5 py-1 rounded-full border text-[11px] font-mono ${pillCls}`}>
                {watts.toFixed(1)} Вт
              </span>
            )}
            <span className={`px-2.5 py-1 rounded-full border text-[10.5px] opacity-75 ${pillCls}`}>
              {report?.data_source || 'Win32 Power API'}
            </span>
          </div>
        </div>
      </div>

      {/* 3 Performance Profiles */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold opacity-65">Профиль производительности Windows</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              ['saver', 'Энергосбережение', 'Максимальная автономность и тихое охлаждение', <Leaf className="w-5 h-5 text-emerald-500" />],
              ['balanced', 'Сбалансированный', 'Оптимальный баланс плавности и расхода энергии', <Gauge className="w-5 h-5 text-sky-500" />],
              ['performance', 'Максимальная производительность', 'Полная мощность CPU/GPU для игр и монтажа', <Flame className="w-5 h-5 text-orange-500" />],
            ] as [PowerProfile, string, string, React.ReactNode][]
          ).map(([id, title, desc, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPowerPlan(id)}
              className={`p-4 rounded-2xl border text-left space-y-2 transition cursor-pointer ${
                activePowerPlan === id
                  ? 'border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500/50'
                  : cardCls + (isDark ? ' hover:border-white/25' : ' hover:border-zinc-400')
              }`}
            >
              <div>{icon}</div>
              <div className="font-bold text-[13px]">{title}</div>
              <div className="text-[11px] opacity-70 leading-snug">{desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Live Top Energy-Consuming Processes (REAL OS processes, zero mock list!) */}
      <div className="space-y-2">
        <div className="px-1 flex items-center justify-between text-[11px] font-semibold opacity-65">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-500" />
            Активные потребители энергии (реальные процессы ОС)
          </span>
          <span className="font-mono text-[10px]">CPU + RAM Live</span>
        </div>
        <div className={`rounded-2xl border divide-y ${rowDiv} ${cardCls}`}>
          {topApps.length === 0 ? (
            <div className="px-4 py-5 text-center opacity-60">
              Загрузка активных процессов ядра LumaCore 3.0…
            </div>
          ) : (
            topApps.map((item) => (
              <div key={`${item.name}_${item.pid}`} className="px-4 py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[12.5px] truncate flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      <span>{item.name}</span>
                    </div>
                    <div className="text-[11px] opacity-65 font-mono">
                      CPU: {item.cpu.toFixed(1)}% · ОЗУ: {item.ram_mb} МБ
                    </div>
                  </div>
                  <span className="font-mono font-bold text-emerald-500 shrink-0">{item.sharePct}%</span>
                </div>
                <div className={`h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-white/10' : 'bg-zinc-200'}`}>
                  <div
                    style={{ width: `${Math.min(100, Math.max(4, item.sharePct))}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400"
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
