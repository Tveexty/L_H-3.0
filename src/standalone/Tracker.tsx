import React, { useEffect, useRef, useState } from 'react';
import { LumaTrackerWindow } from '../components/LumaTrackerWindow';
import type { HostWindowInfo } from '../data/launcherData';
import { notify, problem, request, useSaved, type AppProps } from './runtime';

type Usage = Record<
  string,
  { name: string; category: string; seconds: number }
>;
const today = () => new Date().toISOString().slice(0, 10);
const closeWindow = async (pid: number) => {
  if (
    !confirm(
      'Закрыть это приложение? Сохраните открытые документы перед продолжением.',
    )
  )
    return;
  try {
    await request('kernel/processes/kill', { pid, force: false });
  } catch (e) {
    problem(e);
  }
};
export default function Tracker(props: AppProps) {
  const [state, save] = useSaved<{
    day: string;
    usage: Usage;
    days: Record<string, number>;
  }>('activity', { day: today(), usage: {}, days: {} });
  const [limits, saveLimits] = useSaved<Record<string, number>>('limits', {});
  const [strict, setStrict] = useSaved('strict', false);
  const [wins, setWins] = useState<HostWindowInfo[]>([]);
  const latest = useRef(state);
  const warned = useRef(new Set<string>());
  useEffect(() => {
    let stop = false,
      timer = 0,
      mark = Date.now();
    async function update() {
      try {
        const data = await request('kernel/windows');
        if (stop) return;
        setWins(data.windows);
        const live: HostWindowInfo | undefined = data.windows.find(
          (w: HostWindowInfo) => w.pid === data.foreground_pid && !w.is_self,
        );
        const day = today();
        const prior = latest.current;
        const usage: Usage = day === prior.day ? { ...prior.usage } : {};
        if (day !== prior.day) warned.current.clear();
        const elapsed = Math.min(5, Math.floor((Date.now() - mark) / 1000));
        mark = Date.now();
        if (live && elapsed > 0) {
          const name = (live.friendly_name || live.name).trim();
          const key = name.toLowerCase();
          const seconds = (usage[key]?.seconds || 0) + elapsed;
          usage[key] = { name, seconds, category: 'Windows' };
          if (
            limits[key] > 0 &&
            seconds >= 60 * limits[key] &&
            !warned.current.has(key)
          ) {
            warned.current.add(key);
            notify(name, 'Дневной лимит исчерпан', 'warning');
            if (strict) void closeWindow(live.pid);
          }
        }
        const days = {
          ...prior.days,
          [day]: Math.round(
            Object.values(usage).reduce((a, v) => a + v.seconds, 0) / 60,
          ),
        };
        for (const key of Object.keys(days).sort().slice(0, -30))
          delete days[key];
        latest.current = { day, usage, days };
        save(latest.current);
      } catch (e) {
        if (!stop) problem(e);
      }
      if (!stop) timer = window.setTimeout(update, 2500);
    }
    void update();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [limits, strict, save]);
  function setLimit(key: string, minutes: number) {
    warned.current.delete(key);
    saveLimits({ ...limits, [key]: minutes });
  }
  return (
    <LumaTrackerWindow
      {...props}
      apps={[]}
      hostWindows={wins}
      hostUsageSeconds={state.usage}
      hostLimitsMinutes={limits}
      dailyHistoryMinutes={state.days}
      strictFocusLock={strict}
      onToggleStrictLock={() => setStrict(!strict)}
      onChangeHostLimit={setLimit}
      onChangeAppLimit={setLimit}
      onKillHostPid={closeWindow}
      onStopLumaApp={(id) => {
        const target = wins.find((w) => w.name === id);
        if (target) void closeWindow(target.pid);
      }}
      onPushToast={notify}
    />
  );
}
