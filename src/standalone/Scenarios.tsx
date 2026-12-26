import React, { useCallback, useEffect, useRef } from 'react';
import { LumaScenariosWindow } from '../components/LumaScenariosWindow';
import type {
  LumaScenarioRule,
  ScenarioActionStep,
  ScenarioActionType,
  ScenarioTriggerType,
} from '../components/scenarioRules';
import { notify, problem, request, useSaved, type AppProps } from './runtime';

const available: {
  actions: ScenarioActionType[];
  triggers: ScenarioTriggerType[];
} = {
  actions: [
    'notify',
    'set_volume',
    'set_mic_mute',
    'set_mouse_dpi',
    'set_power_plan',
    'take_screenshot',
    'open_url',
    'launch_pc_app',
    'lock_screen',
    'sleep_pc',
    'start_recording',
  ],
  triggers: [
    'manual',
    'app_launch',
    'app_close',
    'cpu_high',
    'ram_high',
    'gpu_hot',
    'time_at',
    'battery_low',
    'battery_full',
    'power_ac',
    'power_battery',
  ],
};
async function step(action: ScenarioActionStep) {
  const text = action.actionParam.trim();
  const number = Number.parseInt(text, 10);
  switch (action.actionType) {
    case 'notify':
      notify('Сценарии', text);
      break;
    case 'set_volume':
      if (!Number.isFinite(number) || number < 0 || number > 100)
        throw Error('Укажите громкость от 0 до 100');
      await request('kernel/audio', { volume: number });
      break;
    case 'set_mouse_dpi':
      if (!Number.isFinite(number) || number <= 0)
        throw Error('Проверьте значение DPI');
      await request('kernel/mouse/dpi', { effective_dpi: number });
      break;
    case 'set_mic_mute':
      await request('kernel/audio/mic-mute', {
        muted: !['off', 'false', '0'].includes(text),
      });
      break;
    case 'set_power_plan':
      await request('kernel/power-plan', { plan: text });
      break;
    case 'take_screenshot':
      await request('kernel/capture/screenshot', {});
      break;
    case 'start_recording': {
      const state = await request('kernel/capture/native-record/status');
      if (state.running) throw Error('Запись уже идёт');
      await request('kernel/capture/native-record/start', {
        fps: 24,
        quality: 85,
        max_width: 1920,
      });
      const seconds = Number.isFinite(number)
        ? Math.min(3600, Math.max(1, number))
        : 30;
      window.setTimeout(
        () =>
          void request('kernel/capture/native-record/stop', {})
            .then(() => notify('Запись', 'Запись сохранена'))
            .catch(problem),
        seconds * 1000,
      );
      break;
    }
    case 'lock_screen':
    case 'sleep_pc':
      if (
        !confirm(
          action.actionType === 'lock_screen'
            ? 'Заблокировать компьютер?'
            : 'Перевести компьютер в спящий режим?',
        )
      )
        throw Error('Отменено');
      await request('kernel/power', {
        action: action.actionType === 'lock_screen' ? 'lock' : 'sleep',
      });
      break;
    case 'open_url':
    case 'launch_pc_app':
      if (action.actionType === 'open_url' && !/^https?:\/\//i.test(text))
        throw Error('Нужен адрес HTTP или HTTPS');
      if (
        action.actionType === 'launch_pc_app' &&
        !confirm('Открыть программу «' + text + '»?')
      )
        throw Error('Отменено');
      await request('kernel/apps/launch', {
        type: 'external',
        target: text,
        name: text,
      });
      break;
    default:
      throw Error('Для этого действия нужна оболочка Luma OS');
  }
}
export default function Scenarios({ isDark }: AppProps) {
  const [items, save] = useSaved<LumaScenarioRule[]>('rules', []);
  const current = useRef(items);
  current.current = items;
  const update = useCallback(
    (list: LumaScenarioRule[]) => {
      current.current = list;
      save(list);
    },
    [save],
  );
  const execute = useCallback(
    async (rule: LumaScenarioRule, auto = false) => {
      try {
        const state = await request('kernel/status');
        const hour = new Date().getHours(),
          night = hour < 7 || hour >= 21;
        const c = rule.conditionType;
        if (
          (c === 'only_at_night' && !night) ||
          (c === 'only_in_day' && night) ||
          (c === 'only_on_battery' &&
            (!state.battery_present || state.battery_charging)) ||
          (c === 'only_on_ac' &&
            state.battery_present &&
            !state.battery_charging) ||
          (c === 'only_if_cpu_high' && state.cpu_percent <= 65)
        ) {
          if (!auto) notify(rule.name, 'Условие не выполнено');
          return false;
        }
        for (const s of [rule, ...(rule.extraActions || [])]) await step(s);
        update(
          current.current.map((r) =>
            r.id === rule.id
              ? {
                  ...r,
                  lastRunAt: new Date().toLocaleTimeString('ru-RU'),
                  runCount: (r.runCount ?? 0) + 1,
                }
              : r,
          ),
        );
        return true;
      } catch (e) {
        problem(e);
        return false;
      }
    },
    [update],
  );
  useEffect(() => {
    let stop = false,
      timer = 0;
    const matched = new Map<string, boolean>();
    const last = new Map<string, number>();
    async function poll() {
      try {
        const rules = current.current.filter(
          (r) => r.enabled && r.triggerType !== 'manual',
        );
        if (rules.length) {
          const status = await request('kernel/status');
          const windows = rules.some((r) => r.triggerType.startsWith('app_'))
            ? (await request('kernel/windows')).windows
            : [];
          for (const r of rules) {
            if (stop) return;
            const param = r.triggerParam.trim().toLowerCase(),
              n = parseInt(param);
            const t = r.triggerType;
            const found = () =>
              windows.some((w: { name: string; title: string }) =>
                (w.name + ' ' + w.title).toLowerCase().includes(param),
              );
            const condition =
              t === 'time_at'
                ? new Date().toTimeString().slice(0, 5) === param
                : t === 'app_launch'
                  ? found()
                  : t === 'app_close'
                    ? !found()
                    : t === 'battery_low'
                      ? status.battery_present && status.battery_percent <= n
                      : t === 'battery_full'
                        ? status.battery_present &&
                          status.battery_percent >= (n || 100)
                        : t === 'power_ac'
                          ? status.battery_present && status.battery_charging
                          : t === 'power_battery'
                            ? status.battery_present && !status.battery_charging
                            : t === 'cpu_high'
                              ? status.cpu_percent >= n
                              : t === 'gpu_hot'
                                ? status.gpu_temp_c >= n
                                : t === 'ram_high' && status.ram_percent >= n;
            const prev = matched.get(r.id);
            matched.set(r.id, !!condition);
            if (
              condition &&
              !prev &&
              (prev !== undefined || t === 'time_at') &&
              Date.now() - (last.get(r.id) || 0) > (r.cooldownSec || 0) * 1000
            ) {
              last.set(r.id, Date.now());
              await execute(r, true);
            }
          }
        }
      } catch (e) {
        if (!stop) problem(e);
      }
      if (!stop) timer = window.setTimeout(poll, 4000);
    }
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [execute]);
  return (
    <LumaScenariosWindow
      isDark={isDark}
      scenarios={items}
      available={available}
      onChangeScenarios={update}
      onExecuteScenario={execute}
    />
  );
}
