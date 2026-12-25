export type ScenarioTriggerType =
  | 'app_launch'
  | 'app_close'
  | 'power_ac'
  | 'power_battery'
  | 'battery_low'
  | 'battery_full'
  | 'time_at'
  | 'time_range'
  | 'cpu_high'
  | 'ram_high'
  | 'gpu_hot'
  | 'wifi_change'
  | 'bt_device'
  | 'theme_change'
  | 'vault_enter'
  | 'system_boot'
  | 'manual';

export type ScenarioConditionType =
  | 'none'
  | 'only_on_battery'
  | 'only_on_ac'
  | 'only_at_night'
  | 'only_in_day'
  | 'only_if_cpu_high'
  | 'only_if_dnd_off';

export type ScenarioActionType =
  | 'set_dnd'
  | 'set_theme'
  | 'set_volume'
  | 'set_brightness'
  | 'set_night_light'
  | 'set_gaming_boost'
  | 'set_mic_mute'
  | 'set_mouse_dpi'
  | 'set_power_plan'
  | 'open_window'
  | 'launch_pc_app'
  | 'open_url'
  | 'run_terminal'
  | 'take_screenshot'
  | 'start_recording'
  | 'optimize_ram'
  | 'notify'
  | 'toggle_island'
  | 'toggle_dual_bar'
  | 'lock_screen'
  | 'sleep_pc'
  | 'clean_trash';

export interface ScenarioActionStep {
  actionType: ScenarioActionType;
  actionParam: string;
}

export interface LumaScenarioRule {
  id: string;
  name: string;
  category?: 'gaming' | 'work' | 'power' | 'privacy' | 'media' | 'custom';
  enabled: boolean;
  triggerType: ScenarioTriggerType;
  triggerParam: string;
  conditionType?: ScenarioConditionType;
  actionType: ScenarioActionType;
  actionParam: string;
  extraActions?: ScenarioActionStep[];
  cooldownSec?: number;
  lastRunAt?: string;
  runCount?: number;
}

export const DEFAULT_SCENARIOS: LumaScenarioRule[] = [
  {
    id: 'sc_gaming_focus',
    name: 'Игровой режим (Steam / CS2 / Valorant)',
    category: 'gaming',
    enabled: true,
    triggerType: 'app_launch',
    triggerParam: 'steam',
    conditionType: 'none',
    actionType: 'set_gaming_boost',
    actionParam: 'on',
    extraActions: [
      { actionType: 'set_dnd', actionParam: 'on' },
      { actionType: 'set_power_plan', actionParam: 'performance' },
    ],
    runCount: 0,
  },
  {
    id: 'sc_low_battery_saver',
    name: 'Энергосбережение при заряде < 25%',
    category: 'power',
    enabled: true,
    triggerType: 'battery_low',
    triggerParam: '25',
    conditionType: 'only_on_battery',
    actionType: 'set_power_plan',
    actionParam: 'powersaver',
    extraActions: [{ actionType: 'set_brightness', actionParam: '45' }],
    runCount: 0,
  },
  {
    id: 'sc_night_theme',
    name: 'Ночной комфорт в 22:00 (Тёмная + Ночной свет)',
    category: 'work',
    enabled: false,
    triggerType: 'time_at',
    triggerParam: '22:00',
    conditionType: 'none',
    actionType: 'set_theme',
    actionParam: 'dark',
    extraActions: [{ actionType: 'set_night_light', actionParam: '40' }],
    runCount: 0,
  },
  {
    id: 'sc_vault_stealth',
    name: 'Полная тишина в Приватном столе',
    category: 'privacy',
    enabled: true,
    triggerType: 'vault_enter',
    triggerParam: '',
    conditionType: 'none',
    actionType: 'set_volume',
    actionParam: '0',
    extraActions: [
      { actionType: 'set_mic_mute', actionParam: 'on' },
      { actionType: 'set_dnd', actionParam: 'on' },
    ],
    runCount: 0,
  },
];
