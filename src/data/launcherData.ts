export type ThemeKey = 'dark' | 'amoled' | 'light' | 'purple' | 'spring' | string;
export type ClockStyleKey =
  | 'android_vertical'
  | 'stacked'
  | 'standard'
  | 'pill_glass'
  | 'split_flip'
  | 'cyber_mono'
  | 'minimal'
  | 'compact_badge'
  | 'nothing_dot'
  | 'ios_standby'
  | 'samsung_oneui'
  | 'neon_synthwave'
  | 'retro_casio'
  | 'macos_sonoma'
  | 'futuristic_hud'
  | 'analog_hybrid'
  | 'vertical_neon_bar'
  | 'material_expressive';
export type GlassIntensity = 'light' | 'medium' | 'strong';
export type AppType = 'app' | 'web' | 'system' | 'plugin';

export interface CustomThemeConfig {
  id: string;
  name: string;
  description?: string;
  isDark: boolean;
  bgGradient: string;
  surfaceRgba: string;
  surfaceRgb?: string;
  cardRgb?: string;
  barRgb?: string;
  cardHex: string;
  accent: string;
  accentHex: string;
  accentHoverHex?: string;
  custom?: boolean;
}

export interface HostWindowInfo {
  pid: number;
  hwnd?: number;
  name: string;
  friendly_name?: string;
  title: string;
  mem_mb: number;
  exe_path?: string;
  icon_url?: string;
  is_self?: boolean;
  mru?: number;
  topmost?: boolean;
}

export interface HostProcessInfo {
  pid: number;
  name: string;
  friendly_name?: string;
  title?: string;
  description?: string;
  category?: 'app' | 'background' | 'system';
  has_window: boolean;
  status: string;
  cpu_pct: number;
  mem_mb: number;
  private_mb?: number;
  threads?: number;
  exe_path?: string;
  is_self?: boolean;
}

export interface AppItem {
  id: string;
  name: string;
  package: string;
  category: string;
  icon: string;
  iconUrl?: string;
  url: string;
  args?: string;
  type: AppType;
  installed: boolean;
  favorite: boolean;
  custom?: boolean;
  monthMinutes: number;
  weekMinutes: number;
  todayMinutes: number;
  elapsedSeconds: number;
  dailyLimitMinutes: number;
  detoxGroup: string;
  isRunning?: boolean;
  pluginId?: string;
  sizeMb?: number;
  installedAt?: string;
  version?: string;
}

export interface DetoxGroup {
  name: string;
  dailyLimitMinutes: number;
  enabled: boolean;
}

export interface PluginItem {
  id: string;
  name: string;
  version: string;
  apiVersion?: string;
  author?: string;
  category?: string;
  icon?: string;
  description: string;
  enabled: boolean;
  file: string;
  hooks: string[];
  permissions?: string[];
  actionId?: string;
  showInLauncher?: boolean;
  customIntervalSec?: number;
  notificationsEnabled?: boolean;
}

export interface CatalogPluginItem {
  id: string;
  name: string;
  version: string;
  apiVersion?: string;
  author: string;
  category: string;
  icon: string;
  description: string;
  file: string;
  hooks: string[];
  permissions?: string[];
  actionId?: string;
}

export interface WorkspacePreset {
  id: string;
  name: string;
  hotkey: string;
  closeProcesses: string[];
  launchApps: string[];
}

export interface BackupRecord {
  id: string;
  filename: string;
  createdAt: string;
  sizeKb: string;
}

export interface LiveDiskMetric {
  mount: string;
  label: string;
  used_gb: number;
  total_gb: number;
  free_gb: number;
  percent: number;
}

export interface LiveMediaSessionItem {
  id: string;
  source_app: string;
  display_name: string;
  title: string;
  artist: string;
  is_playing: boolean;
  is_current: boolean;
  position_sec?: number;
  duration_sec?: number;
}

export interface LiveMediaSession {
  available: boolean;
  is_playing: boolean;
  title: string;
  artist: string;
  source_app: string;
  updated_at: number;
  sessions?: LiveMediaSessionItem[];
}

export interface LiveLocationInfo {
  detected: boolean;
  city: string;
  region: string;
  country: string;
  timezone: string;
  latitude: number;
  longitude: number;
  ip: string;
  source: string;
}

export interface LiveSystemTelemetry {
  version?: string;
  stable_version?: string;
  channel?: 'stable' | 'beta' | string;
  is_beta?: boolean;
  beta_version?: string;
  hostname: string;
  device_model?: string;
  manufacturer?: string;
  kernel_engine_version?: string;
  os_name: string;
  arch: string;
  cpu_model: string;
  cpu_cores: number;
  cpu_percent: number;
  gpu_name: string;
  gpu_percent: number;
  gpu_vram_used_mb?: number;
  gpu_vram_total_mb?: number;
  gpu_vram_percent?: number;
  gpu_source?: string;
  gpu_temp_c: number;
  ram_used_gb: number;
  ram_total_gb: number;
  ram_percent: number;
  battery_present: boolean;
  battery_percent: number;
  battery_charging: boolean;
  net_down_mbps: number;
  net_up_mbps: number;
  active_kbd_tag?: string;
  active_kbd_short?: string;
  disks: LiveDiskMetric[];
  media: LiveMediaSession;
  location: LiveLocationInfo;
  real_telemetry: boolean;
}

export const THEMES: Record<string, CustomThemeConfig> = {
  nothing_mono: {
    id: 'nothing_mono',
    name: 'Luma Carbon',
    description: 'Графитовый монохром, глубокий чёрный и сигнальный красный',
    isDark: true,
    bgGradient:
      'radial-gradient(ellipse 75% 55% at 15% 10%, rgba(225, 29, 42, 0.08), transparent 55%), linear-gradient(160deg, #09090c 0%, #0e0e13 55%, #0a0a0d 100%)',
    surfaceRgba: 'rgba(18, 18, 22, 0.92)',
    surfaceRgb: '18, 18, 22',
    cardRgb: '23, 23, 28',
    barRgb: '12, 12, 16',
    cardHex: '#151519',
    accent: 'red',
    accentHex: '#e11d2a',
    accentHoverHex: '#be1420',
  },
  nothing_paper: {
    id: 'nothing_paper',
    name: 'Luma Paper',
    description: 'Спокойная матовая бумага без слепящего белого и тёплый камень',
    isDark: false,
    bgGradient:
      'radial-gradient(ellipse 70% 55% at 85% 15%, rgba(200, 30, 40, 0.06), transparent 55%), linear-gradient(155deg, #dadad3 0%, #d1d1c9 55%, #c8c8bf 100%)',
    surfaceRgba: 'rgba(230, 230, 223, 0.92)',
    surfaceRgb: '230, 230, 223',
    cardRgb: '236, 236, 230',
    barRgb: '220, 220, 213',
    cardHex: '#e4e4dc',
    accent: 'red',
    accentHex: '#c81e28',
    accentHoverHex: '#a5161f',
  },
  m3_expressive: {
    id: 'm3_expressive',
    name: 'Luma Indigo Depth',
    description: 'Глубокий вечерний индиго с мягким кобальтовым стеклом',
    isDark: true,
    bgGradient:
      'radial-gradient(circle at 14% 12%, rgba(99, 102, 241, 0.24), transparent 44%), radial-gradient(circle at 86% 84%, rgba(56, 189, 248, 0.14), transparent 46%), linear-gradient(155deg, #090d1b 0%, #101730 55%, #0d1327 100%)',
    surfaceRgba: 'rgba(19, 26, 48, 0.90)',
    surfaceRgb: '19, 26, 48',
    cardRgb: '24, 33, 60',
    barRgb: '13, 18, 34',
    cardHex: '#18213c',
    accent: 'indigo',
    accentHex: '#6366f1',
    accentHoverHex: '#4f46e5',
  },
  dark: {
    id: 'dark',
    name: 'Luma Nordic Slate',
    description: 'Скандинавский сине-графитовый фон и ледяной голубой акцент',
    isDark: true,
    bgGradient:
      'radial-gradient(circle at 18% 14%, rgba(56, 189, 248, 0.16), transparent 44%), radial-gradient(circle at 84% 82%, rgba(59, 130, 246, 0.12), transparent 46%), linear-gradient(155deg, #0b111c 0%, #111a29 55%, #0e1624 100%)',
    surfaceRgba: 'rgba(20, 29, 44, 0.90)',
    surfaceRgb: '20, 29, 44',
    cardRgb: '25, 36, 54',
    barRgb: '13, 20, 31',
    cardHex: '#192436',
    accent: 'blue',
    accentHex: '#38bdf8',
    accentHoverHex: '#0ea5e9',
  },
  amoled: {
    id: 'amoled',
    name: 'Luma Pure Obsidian',
    description: 'Истинный OLED-чёрный с благородным изумрудным акцентом',
    isDark: true,
    bgGradient:
      'radial-gradient(circle at 20% 15%, rgba(16, 185, 129, 0.12), transparent 42%), linear-gradient(160deg, #020305 0%, #05080d 60%, #030508 100%)',
    surfaceRgba: 'rgba(11, 15, 20, 0.94)',
    surfaceRgb: '11, 15, 20',
    cardRgb: '15, 21, 27',
    barRgb: '6, 9, 12',
    cardHex: '#0f151b',
    accent: 'emerald',
    accentHex: '#10b981',
    accentHoverHex: '#059669',
  },
  light: {
    id: 'light',
    name: 'Luma Mist Stone',
    description: 'Прохладный дымчато-серый камень и глубокий кобальт',
    isDark: false,
    bgGradient:
      'radial-gradient(circle at 18% 14%, rgba(37, 99, 235, 0.11), transparent 46%), radial-gradient(circle at 82% 86%, rgba(14, 165, 233, 0.09), transparent 46%), linear-gradient(150deg, #d2d9e4 0%, #c8d1df 55%, #bec9d9 100%)',
    surfaceRgba: 'rgba(222, 228, 237, 0.92)',
    surfaceRgb: '222, 228, 237',
    cardRgb: '229, 234, 242',
    barRgb: '211, 218, 229',
    cardHex: '#dde3ec',
    accent: 'indigo',
    accentHex: '#2563eb',
    accentHoverHex: '#1d4ed8',
  },
  purple: {
    id: 'purple',
    name: 'Luma Velvet Amethyst',
    description: 'Глубокий аметистовый бархат и мягкое фиолетовое свечение',
    isDark: true,
    bgGradient:
      'radial-gradient(circle at 20% 16%, rgba(168, 85, 247, 0.24), transparent 46%), radial-gradient(circle at 82% 80%, rgba(232, 121, 249, 0.14), transparent 46%), linear-gradient(150deg, #0f0a1e 0%, #191132 55%, #120c26 100%)',
    surfaceRgba: 'rgba(27, 19, 50, 0.90)',
    surfaceRgb: '27, 19, 50',
    cardRgb: '34, 24, 62',
    barRgb: '18, 13, 34',
    cardHex: '#22183e',
    accent: 'purple',
    accentHex: '#a855f7',
    accentHoverHex: '#9333ea',
  },
  spring: {
    id: 'spring',
    name: 'Luma Rose Quartz',
    description: 'Приглушённый пыльно-розовый кварц и ягодный акцент без бликов',
    isDark: false,
    bgGradient:
      'radial-gradient(circle at 20% 16%, rgba(190, 24, 93, 0.11), transparent 46%), radial-gradient(circle at 82% 84%, rgba(219, 39, 119, 0.08), transparent 46%), linear-gradient(150deg, #dfd2d6 0%, #d6c6cb 55%, #ccb9bf 100%)',
    surfaceRgba: 'rgba(233, 223, 226, 0.92)',
    surfaceRgb: '233, 223, 226',
    cardRgb: '238, 230, 232',
    barRgb: '223, 211, 215',
    cardHex: '#e6dade',
    accent: 'pink',
    accentHex: '#be185d',
    accentHoverHex: '#9d174d',
  },
};

export const CLOCK_STYLE_OPTIONS: {
  id: ClockStyleKey;
  label: string;
  sample: string;
  description: string;
  isNew25?: boolean;
}[] = [
  {
    id: 'android_vertical',
    label: 'Luma Вертикальный (HH / MM)',
    sample: '14 / 32',
    description: 'Крупный двухстрочный вертикальный циферблат с акцентом минут',
  },
  {
    id: 'stacked',
    label: 'Luma Двухэтажный Компакт',
    sample: '14 : 32',
    description: 'Компактные часы в два этажа с датой и днём недели сбоку',
  },
  {
    id: 'standard',
    label: 'Luma Классический',
    sample: '14:32:08',
    description: 'Чёткие цифровые часы с секундами и датой снизу',
  },
  {
    id: 'pill_glass',
    label: 'Luma Стеклянная Капсула',
    sample: '14:32 • Пн, 02.11',
    description: 'Выразительная капсула в одну строку с иконкой и датой',
  },
  {
    id: 'split_flip',
    label: 'Luma Перекидные Карточки',
    sample: '[14] [32] [08]',
    description: 'Часы, минуты и секунды на раздельных объемных карточках',
  },
  {
    id: 'cyber_mono',
    label: 'Luma Терминал Моно',
    sample: '[ 14 : 32 : 08 ]',
    description: 'Моноширинный технический стиль в квадратных скобках',
  },
  {
    id: 'minimal',
    label: 'Luma Чистый Минимал',
    sample: '14:32',
    description: 'Максимально лёгкое отображение времени без лишних рамок',
  },
  {
    id: 'compact_badge',
    label: 'Luma Бейдж Дня',
    sample: 'Пн • 14:32',
    description: 'Акцентная плашка дня недели рядом с текущим временем',
  },
  {
    id: 'nothing_dot',
    label: 'Luma Точечная Матрица',
    sample: '::14 · 32 · 08::',
    description: 'Индустриальный точечно-матричный стиль с мягким ритмом',
    isNew25: true,
  },
  {
    id: 'ios_standby',
    label: 'Luma Ночной Док (Aura)',
    sample: '14:32 AURA',
    description: 'Контрастные ночные часы для комфортного чтения в темноте',
    isNew25: true,
  },
  {
    id: 'samsung_oneui',
    label: 'Luma Дуо-Блок',
    sample: '14 / 32 DUO',
    description: 'Выразительный двойной блок с выделением минут цветом темы',
    isNew25: true,
  },
  {
    id: 'neon_synthwave',
    label: 'Luma Неон Волна',
    sample: '⚡ 14:32:08',
    description: 'Ретро-футуристичный циферблат с мягким неоновым ореолом',
    isNew25: true,
  },
  {
    id: 'retro_casio',
    label: 'Luma Кварц Ретро',
    sample: "LCD 14:32'08",
    description: 'Классический кварцевый ЖК-индикатор с миллиметровой точностью',
    isNew25: true,
  },
  {
    id: 'macos_sonoma',
    label: 'Luma Горизонт',
    sample: '14:32 Горизонт',
    description: 'Чистая воздушная типографика в стиле рабочего стола Luma',
    isNew25: true,
  },
  {
    id: 'futuristic_hud',
    label: 'Luma Тактический HUD',
    sample: 'SYS//14:32.08',
    description: 'Телеметрический циферблат ядра с системным префиксом',
    isNew25: true,
  },
  {
    id: 'analog_hybrid',
    label: 'Luma Хронограф',
    sample: '◔ 14:32:08',
    description: 'Сочетание символа хронографа и точного цифрового блока',
    isNew25: true,
  },
  {
    id: 'vertical_neon_bar',
    label: 'Luma Неоновая Вертикаль',
    sample: '14 ┃ 32',
    description: 'Вертикальная колонка с яркой акцентной линией сбоку',
    isNew25: true,
  },
  {
    id: 'material_expressive',
    label: 'Luma Скульпт Expressive',
    sample: '14 / 32 Luma',
    description: 'Фирменный выразительный стиль Luma OS 1.0.1 Material 3 Expressive',
    isNew25: true,
  },
];

// All apps start at 0 minutes / 0 seconds. Timer starts counting in real time when launched!
export const INITIAL_APPS: AppItem[] = [
  {
    id: 'steam',
    name: 'Steam',
    package: 'steam',
    category: 'Games',
    icon: 'Gamepad2',
    iconUrl: '/api/kernel/app-icon?name=steam',
    url: 'steam://',
    type: 'app',
    installed: true,
    favorite: true,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 180,
    detoxGroup: 'Игры',
    isRunning: false,
  },
  {
    id: 'chrome',
    name: 'Chrome',
    package: 'chrome',
    category: 'Browser',
    icon: 'Globe',
    iconUrl: '/api/kernel/app-icon?name=chrome',
    url: 'https://google.com',
    type: 'web',
    installed: true,
    favorite: true,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 240,
    detoxGroup: 'Браузеры',
    isRunning: false,
  },
  {
    id: 'telegram',
    name: 'Telegram',
    package: 'telegram',
    category: 'Social',
    icon: 'MessageSquare',
    iconUrl: '/api/kernel/app-icon?name=telegram',
    url: 'tg://',
    type: 'app',
    installed: true,
    favorite: true,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 60,
    detoxGroup: 'Соцсети и мессенджеры',
    isRunning: false,
  },
  {
    id: 'vk',
    name: 'VK',
    package: 'vk',
    category: 'Social',
    icon: 'Users',
    url: 'https://vk.com',
    type: 'web',
    installed: true,
    favorite: true,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 60,
    detoxGroup: 'Соцсети и мессенджеры',
    isRunning: false,
  },
  {
    id: 'vkgames',
    name: 'VK Play / Игры',
    package: 'vkgames',
    category: 'Games',
    icon: 'Trophy',
    url: 'https://games.vk.com',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 180,
    detoxGroup: 'Игры',
    isRunning: false,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    package: 'youtube',
    category: 'Media',
    icon: 'Play',
    url: 'https://youtube.com',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 90,
    detoxGroup: 'Медиа',
    isRunning: false,
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    package: 'vlc',
    category: 'Media',
    icon: 'Film',
    iconUrl: '/api/kernel/app-icon?name=vlc',
    url: 'vlc://',
    type: 'app',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 180,
    detoxGroup: 'Медиа',
    isRunning: false,
  },
  {
    id: 'vkmusic',
    name: 'VK Музыка',
    package: 'vkmusic',
    category: 'Music',
    icon: 'Music',
    url: 'https://vk.com/music',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 180,
    detoxGroup: 'Медиа',
    isRunning: false,
  },
  {
    id: 'yandexmusic',
    name: 'Яндекс Музыка',
    package: 'yandexmusic',
    category: 'Music',
    icon: 'Headphones',
    url: 'https://music.yandex.ru',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 180,
    detoxGroup: 'Медиа',
    isRunning: false,
  },
  {
    id: 'firefox',
    name: 'Firefox',
    package: 'firefox',
    category: 'Browser',
    icon: 'Compass',
    iconUrl: '/api/kernel/app-icon?name=firefox',
    url: 'https://mozilla.org',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 240,
    detoxGroup: 'Браузеры',
    isRunning: false,
  },
  {
    id: 'calc',
    name: 'Калькулятор',
    package: 'calc',
    category: 'System',
    icon: 'Calculator',
    iconUrl: '/api/kernel/app-icon?name=calc',
    url: 'calc',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
  {
    id: 'explorer',
    name: 'Проводник',
    package: 'explorer',
    category: 'System',
    icon: 'FolderOpen',
    iconUrl: '/api/kernel/app-icon?name=explorer',
    url: 'explorer',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
  {
    id: 'taskmgr',
    name: 'Диспетчер задач',
    package: 'taskmgr',
    category: 'System',
    icon: 'Activity',
    iconUrl: '/api/kernel/app-icon?name=taskmgr',
    url: 'taskmgr',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
  {
    id: 'cmd',
    name: 'Командная строка',
    package: 'cmd',
    category: 'System',
    icon: 'Terminal',
    iconUrl: '/api/kernel/app-icon?name=cmd',
    url: 'cmd',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
  {
    id: 'winword',
    name: 'Microsoft Word',
    package: 'winword',
    category: 'Office',
    icon: 'FileText',
    iconUrl: '/api/kernel/app-icon?name=winword',
    url: 'winword',
    type: 'app',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Работа',
    isRunning: false,
  },
  {
    id: 'yandexdisk',
    name: 'Яндекс Диск',
    package: 'yandexdisk',
    category: 'Cloud',
    icon: 'Cloud',
    url: 'https://disk.yandex.ru',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Работа',
    isRunning: false,
  },
  {
    id: 'discord',
    name: 'Discord',
    package: 'discord',
    category: 'Social',
    icon: 'MessageSquare',
    iconUrl: '/api/kernel/app-icon?name=discord',
    url: 'https://discord.com/app',
    type: 'app',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 120,
    detoxGroup: 'Соцсети и мессенджеры',
    isRunning: false,
  },
  {
    id: 'vscode',
    name: 'Visual Studio Code',
    package: 'code',
    category: 'Development',
    icon: 'Terminal',
    iconUrl: '/api/kernel/app-icon?name=code',
    url: 'vscode://',
    type: 'app',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 360,
    detoxGroup: 'Работа',
    isRunning: false,
  },
  {
    id: 'github',
    name: 'GitHub Desktop',
    package: 'github',
    category: 'Development',
    icon: 'Globe',
    iconUrl: '/api/kernel/app-icon?name=github',
    url: 'https://github.com/Tveexty/L_H-3.0',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 360,
    detoxGroup: 'Работа',
    isRunning: false,
  },
  {
    id: 'notion',
    name: 'Notion Workspace',
    package: 'notion',
    category: 'Office',
    icon: 'FileText',
    iconUrl: '/api/kernel/app-icon?name=notion',
    url: 'https://notion.so',
    type: 'web',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Работа',
    isRunning: false,
  },
  {
    id: 'msedge',
    name: 'Microsoft Edge',
    package: 'msedge',
    category: 'Browser',
    icon: 'Globe',
    iconUrl: '/api/kernel/app-icon?name=msedge',
    url: 'msedge',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 240,
    detoxGroup: 'Браузеры',
    isRunning: false,
  },
  {
    id: 'notepad',
    name: 'Блокнот',
    package: 'notepad',
    category: 'System',
    icon: 'FileText',
    iconUrl: '/api/kernel/app-icon?name=notepad',
    url: 'notepad',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
  {
    id: 'mspaint',
    name: 'Paint',
    package: 'mspaint',
    category: 'System',
    icon: 'Image',
    iconUrl: '/api/kernel/app-icon?name=mspaint',
    url: 'mspaint',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
  {
    id: 'powershell',
    name: 'PowerShell',
    package: 'powershell',
    category: 'System',
    icon: 'Terminal',
    iconUrl: '/api/kernel/app-icon?name=powershell',
    url: 'powershell',
    type: 'system',
    installed: true,
    favorite: false,
    monthMinutes: 0,
    weekMinutes: 0,
    todayMinutes: 0,
    elapsedSeconds: 0,
    dailyLimitMinutes: 300,
    detoxGroup: 'Система',
    isRunning: false,
  },
];

export const INITIAL_DETOX_GROUPS: DetoxGroup[] = [
  { name: 'Игры', dailyLimitMinutes: 180, enabled: true },
  { name: 'Соцсети и мессенджеры', dailyLimitMinutes: 90, enabled: true },
  { name: 'Медиа', dailyLimitMinutes: 120, enabled: true },
  { name: 'Браузеры', dailyLimitMinutes: 240, enabled: false },
];

export const INITIAL_PLUGINS: PluginItem[] = [
  {
    id: 'session_tracker_plugin',
    name: 'Luma Session Tracker 2.0',
    version: '2.0.1',
    apiVersion: '2.0',
    author: 'Luma Core Team',
    category: 'Аналитика и Детокс',
    icon: 'BarChart3',
    description:
      'Учёт времени с 00:00 для приложений, живой снимок телеметрии ядра и контроль лимитов цифрового баланса.',
    enabled: true,
    file: 'luma_kernel_main.go',
    hooks: ['OnInitialize', 'OnAppLaunched', 'OnTick', 'OnKernelAPIv2'],
    permissions: ['sys.telemetry', 'ui.badge'],
    actionId: 'sys.snapshot',
    showInLauncher: true,
    customIntervalSec: 1,
    notificationsEnabled: true,
  },
  {
    id: 'focus_mode_plugin',
    name: 'Luma Focus Flow 2.0 (Помидор)',
    version: '2.0.1',
    apiVersion: '2.0',
    author: 'Luma Core Team',
    category: 'Продуктивность',
    icon: 'Clock',
    description:
      'Режим глубокой концентрации с таймером Помидор, приглушением уведомлений и мгновенным переключением в фокус.',
    enabled: true,
    file: 'luma_kernel_main.go',
    hooks: ['OnInitialize', 'OnFocusToggle', 'OnKernelAPIv2'],
    permissions: ['notifications.dnd', 'ui.island'],
    actionId: 'focus.enable',
    showInLauncher: true,
    customIntervalSec: 60,
    notificationsEnabled: true,
  },
  {
    id: 'smart_music_controller',
    name: 'Luma Media Controller 2.0',
    version: '2.0.0',
    apiVersion: '2.0',
    author: 'Luma Core Team',
    category: 'Медиа',
    icon: 'Music',
    description: 'Нативный контроллер медиасессии Luma HAL: чтение текущего трека, переключение музыки и буфер аудио.',
    enabled: true,
    file: 'system_windows.go',
    hooks: ['OnInitialize', 'OnMediaControl', 'OnKernelAPIv2'],
    permissions: ['media.control', 'audio.volume'],
    actionId: 'sys.snapshot',
    showInLauncher: true,
    customIntervalSec: 3,
    notificationsEnabled: true,
  },
  {
    id: 'battery_guard_plugin',
    name: 'Luma Battery Health Guard',
    version: '2.0.0',
    apiVersion: '2.0',
    author: 'Luma Core Team',
    category: 'Питание',
    icon: 'Activity',
    description: 'Прямой опрос Win32_Battery, ACPI WMI и BatteryReport XML: проверка износа, циклов и состояния зарядки.',
    enabled: true,
    file: 'system_windows.go',
    hooks: ['OnInitialize', 'OnPowerChange', 'OnKernelAPIv2'],
    permissions: ['power.read', 'battery.wmi'],
    actionId: 'battery.health',
    showInLauncher: true,
    customIntervalSec: 30,
    notificationsEnabled: true,
  },
  {
    id: 'shield_audit_plugin',
    name: 'LumaShield 1.2 Live Auditor',
    version: '2.0.0',
    apiVersion: '2.0',
    author: 'Luma Security',
    category: 'Безопасность',
    icon: 'Shield',
    description: 'Мгновенная проверка статуса ядра LumaShield, журнала аудита, карантина и совместимости с Windows Defender.',
    enabled: true,
    file: 'kernel_security.go',
    hooks: ['OnInitialize', 'OnSecurityAudit', 'OnKernelAPIv2'],
    permissions: ['security.read', 'audit.log'],
    actionId: 'shield.audit',
    showInLauncher: true,
    customIntervalSec: 60,
    notificationsEnabled: true,
  },
  {
    id: 'idea_notebook_plugin',
    name: 'Luma Notes & Clipboard Sync',
    version: '2.0.0',
    apiVersion: '2.0',
    author: 'Luma Core Team',
    category: 'Утилиты',
    icon: 'FileText',
    description: 'Быстрые заметки AES-256-GCM и живая проверка системного буфера обмена Windows через API v2.0.',
    enabled: true,
    file: 'luma_kernel_main.go',
    hooks: ['OnInitialize', 'OnVfsSync', 'OnClipboard', 'OnKernelAPIv2'],
    permissions: ['vfs.crypto', 'clipboard.read'],
    actionId: 'clipboard.stats',
    showInLauncher: true,
    customIntervalSec: 60,
    notificationsEnabled: true,
  },
];

export const PLUGIN_CATALOG: CatalogPluginItem[] = [
  {
    id: 'system_cleaner_plugin',
    name: 'Luma Cleaner & Temp Sweeper',
    version: '2.0.2',
    apiVersion: '2.0',
    author: 'Luma Store',
    category: 'Система',
    icon: 'Activity',
    description: 'Безопасная очистка устаревших файлов из системного каталога Temp в 1 клик через Plugin API v2.0.',
    file: 'luma_kernel_main.go',
    hooks: ['OnInitialize', 'OnTempClean', 'OnKernelAPIv2'],
    permissions: ['fs.temp', 'storage.clean'],
    actionId: 'temp.clean',
  },
  {
    id: 'ram_optimizer_plugin',
    name: 'Luma RAM & GC Optimizer',
    version: '2.0.1',
    apiVersion: '2.0',
    author: 'Luma Store',
    category: 'Система',
    icon: 'Cpu',
    description: 'Мгновенная сборка мусора ядра LumaCore, сброс кэша и отчёт о свободной оперативной памяти.',
    file: 'luma_kernel_main.go',
    hooks: ['OnInitialize', 'OnMemoryTrim', 'OnKernelAPIv2'],
    permissions: ['memory.gc', 'sys.telemetry'],
    actionId: 'ram.optimize',
  },
  {
    id: 'game_booster_plugin',
    name: 'Luma GPU & Game Booster Pro',
    version: '2.0.1',
    apiVersion: '2.0',
    author: 'Luma Store',
    category: 'Игры',
    icon: 'Gamepad2',
    description: 'Переключение плана питания на максимальную производительность и снижение задержек графического конвейера.',
    file: 'system_windows.go',
    hooks: ['OnInitialize', 'OnGpuBoost', 'OnKernelAPIv2'],
    permissions: ['power.plan', 'gpu.profile'],
    actionId: 'gpu.boost',
  },
  {
    id: 'net_latency_guard_plugin',
    name: 'Luma NetPing Monitor',
    version: '2.0.0',
    apiVersion: '2.0',
    author: 'Luma Store',
    category: 'Сеть',
    icon: 'Globe',
    description: 'Живая проверка задержки (TCP ping) до Cloudflare 1.1.1.1 и диагностика стабильности канала связи.',
    file: 'luma_kernel_main.go',
    hooks: ['OnInitialize', 'OnNetProbe', 'OnKernelAPIv2'],
    permissions: ['net.ping'],
    actionId: 'net.ping',
  },
  {
    id: 'github_ota_watcher_plugin',
    name: 'Luma GitHub OTA Watcher',
    version: '2.0.0',
    apiVersion: '2.0',
    author: 'Luma Store',
    category: 'Обновления',
    icon: 'Search',
    description: 'Моментальная проверка новых версий Luma OS на GitHub с определением типа обновления (Глобальное / Версия / Патч).',
    file: 'kernel_updater_ai.go',
    hooks: ['OnInitialize', 'OnDailyUpdateCheck', 'OnKernelAPIv2'],
    permissions: ['net.github', 'ota.check'],
    actionId: 'update.check',
  },
];

export const INITIAL_WORKSPACES: WorkspacePreset[] = [
  {
    id: 'gaming',
    name: 'Игровой режим Luma',
    hotkey: 'ctrl+shift+g',
    closeProcesses: ['chrome', 'browser', 'discord'],
    launchApps: ['steam', 'telegram'],
  },
  {
    id: 'dev',
    name: 'Режим разработчика Luma',
    hotkey: 'ctrl+shift+d',
    closeProcesses: [],
    launchApps: ['vscode', 'cmd', 'github'],
  },
  {
    id: 'focus',
    name: 'Фокус и Баланс',
    hotkey: 'ctrl+shift+f',
    closeProcesses: ['steam', 'vk', 'telegram', 'discord'],
    launchApps: ['notion', 'winword'],
  },
];

export interface IslandMediaPlayer {
  id: string;
  name: string;
  color: string;
  accent: string;
  track: string;
  artist: string;
  playlist?: { track: string; artist: string }[];
  trackIndex?: number;
}

export type IslandPlayerItem = IslandMediaPlayer;

export interface WindowsNotificationItem {
  id: string;
  app: string;
  title: string;
  message: string;
  time: string;
  icon: string;
  color?: string;
  unread: boolean;
  read?: boolean;
}

export type IslandNotificationItem = WindowsNotificationItem;

export const INITIAL_ISLAND_PLAYERS: IslandMediaPlayer[] = [
  {
    id: 'luma_system_media',
    name: 'Luma Media Hub (Системный поток)',
    color: '#6366f1',
    accent: '#6366f1',
    track: 'Ожидание активного медиапотока...',
    artist: 'Luma Audio Engine • Реальный контроль треков',
    trackIndex: 0,
    playlist: [
      { track: 'Synthwave Night Drive', artist: 'Luma Audio Session' },
      { track: 'Midnight City (Extended)', artist: 'M83 • Luma Stream' },
      { track: 'Nightcall', artist: 'Kavinsky • Outrun Mix' },
      { track: 'Resonance', artist: 'HOME • Ambient Synth' },
      { track: 'Memory Reboot', artist: 'VØJ & Narvent' },
    ],
  },
  {
    id: 'yandex_music',
    name: 'Яндекс Музыка',
    color: '#f59e0b',
    accent: '#f59e0b',
    track: 'Моя Волна • Поток',
    artist: 'Яндекс Музыка HQ',
    trackIndex: 0,
    playlist: [
      { track: 'Моя Волна • Поток', artist: 'Яндекс Музыка HQ' },
      { track: 'После полуночи', artist: 'Инди-Волна' },
      { track: 'Неоновый рассвет', artist: 'Электронный поток' },
      { track: 'Фокус и Код', artist: 'Lo-Fi Beats' },
    ],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    color: '#10b981',
    accent: '#10b981',
    track: 'Midnight City (Lo-Fi Mix)',
    artist: 'Spotify Connect',
    trackIndex: 0,
    playlist: [
      { track: 'Midnight City (Lo-Fi Mix)', artist: 'Spotify Connect' },
      { track: 'Blinding Lights (Instrumental)', artist: 'Synth Club' },
      { track: 'Veridis Quo', artist: 'Daft Punk' },
      { track: 'Instant Crush', artist: 'Daft Punk & Julian Casablancas' },
    ],
  },
  {
    id: 'vk_music',
    name: 'VK Музыка',
    color: '#60a5fa',
    accent: '#60a5fa',
    track: 'Ночной Плейлист',
    artist: 'VK Audio',
    trackIndex: 0,
    playlist: [
      { track: 'Ночной Плейлист', artist: 'VK Audio' },
      { track: 'Тёплый синт', artist: 'VK Mix' },
      { track: 'Пульс города', artist: 'VK Beats' },
    ],
  },
  {
    id: 'telegram_audio',
    name: 'Telegram Аудио',
    color: '#38bdf8',
    accent: '#38bdf8',
    track: 'Аудиопоток / Подкаст',
    artist: 'Telegram Плеер',
    trackIndex: 0,
    playlist: [
      { track: 'Аудиопоток / Подкаст', artist: 'Telegram Плеер' },
      { track: 'Tech Deep Dive #42', artist: 'Luma Podcast' },
      { track: 'Утренний брифинг', artist: 'Telegram Audio' },
    ],
  },
];

export const INITIAL_WINDOWS_NOTIFICATIONS: WindowsNotificationItem[] = [
  {
    id: 'luma_notif_1',
    app: 'Luma OS 1.0.2 • Flagship Edition',
    title: 'Обновление 1.0.2 активно — интерфейс и ядро ускорены',
    message: 'Новая двухъярусная шапка без наложений, командная палитра Luma Quick Search (Ctrl+K), встроенный медиа-пульт на Luma Island и обновлённый дизайн M3 Expressive.',
    time: 'Сейчас',
    icon: '🚀',
    color: '#10b981',
    unread: true,
    read: false,
  },
  {
    id: 'luma_notif_2',
    app: 'LumaGuard Криптоядро 1.0.2',
    title: 'Контейнер AES-256-GCM + PBKDF2-SHA512 проверен',
    message: 'Угроз не обнаружено. Шина IPC 127.0.0.1:49215 защищена подписью HMAC-SHA256.',
    time: '1 мин назад',
    icon: '🛡️',
    color: '#6366f1',
    unread: true,
    read: false,
  },
  {
    id: 'luma_notif_3',
    app: 'Оболочка Luma Shell (2 Окна)',
    title: 'Окно 1 (По группам) и Окно 2 (Матрица 20×30) синхронизированы',
    message: '18 фирменных виджетов Luma Pulse, Luma Aura и Luma Core готовы к работе.',
    time: '2 мин назад',
    icon: '🪟',
    color: '#a855f7',
    unread: true,
    read: false,
  },
];

export const PYTHON_PROJECT_FILES: { path: string; title: string; badge: string; summary: string }[] = [
  {
    path: 'luma_kernel_main.go',
    title: 'luma_kernel_main.go (Ядро Luma OS 1.0.2)',
    badge: 'LUMA CORE 1.0.2',
    summary:
      'Главный модуль ядра LumaOS_1.0.2.exe: TCP JSON-RPC 2.0 (127.0.0.1:49215), HTTP IPC (49216), реальная телеметрия, медиа-управление, авто-регион, шифрованная VFS AES-256-GCM и автозапуск 2 окон.',
  },
  {
    path: 'system_windows.go',
    title: 'system_windows.go (Нативный HAL & Медиа-мост)',
    badge: 'HAL NATIVE',
    summary:
      'Нативный сбор реальных ресурсов CPU/RAM/Дисков/Батареи/Сети, чтение текущего играющего трека из системной медиасессии, переключение треков и регулировка системной громкости.',
  },
  {
    path: 'system_unix.go',
    title: 'system_unix.go (POSIX HAL & Телеметрия)',
    badge: 'HAL POSIX',
    summary:
      'Кроссплатформенный сбор реальных показателей CPU, RAM, томов дисков, сетевого трафика и MPRIS-медиасессии.',
  },
  {
    path: 'system_types.go',
    title: 'system_types.go (Контракты телеметрии Luma)',
    badge: 'TYPES 1.0.2',
    summary:
      'Структуры данных реальных ресурсов, дисков, медиасессии и геолокации ядра Luma Core 1.0.2.',
  },
  {
    path: 'src/components/LumaGrid20x30Window.tsx',
    title: 'src/components/LumaGrid20x30Window.tsx',
    badge: 'ОКНО 2 (20×30)',
    summary:
      'Второе окно Luma OS 1.0.2: координатная матрица 20×30 (600 ячеек), конструктор позиций и 18 живых виджетов линеек Luma Pulse, Luma Aura и Luma Core.',
  },
  {
    path: 'Luma_Core/luma_core.py',
    title: 'Luma_Core/luma_core.py (Резервный демон)',
    badge: 'PYTHON CORE',
    summary:
      'Резервный кроссплатформенный фоновый демон ядра Luma Core с JSON-RPC 2.0 и трекингом процессов.',
  },
  {
    path: 'LauncherHab3.0_CSharp/LumaCore/LumaSystemKernel.cs',
    title: 'LumaCore/LumaSystemKernel.cs',
    badge: 'C# KERNEL',
    summary:
      'Эталонная реализация ядра Luma Core на C# (.NET 8) с VFS и шифрованным реестром.',
  },
  {
    path: 'kernel_security.go',
    title: 'kernel_security.go (LumaShield 1.2)',
    badge: 'SECURITY 1.2',
    summary:
      'Ядро безопасности LumaShield 1.2: локальный user-space антивирус без конфликтов с Windows Defender, эвристика, EICAR, карантин и аудит.',
  },
  {
    path: 'kernel_persistence_battery.go',
    title: 'kernel_persistence_battery.go (Eternal Sync & Battery)',
    badge: 'CORE 1.2',
    summary:
      'Вечное сохранение виджетов, папок и настроек на диск (%APPDATA%/LumaOS/luma_permanent_state.json + .bak) и трекер батареи 24ч + экранного времени 7д.',
  },
  {
    path: 'kernel_ai_local.go',
    title: 'kernel_ai_local.go (LumaNano 1.2 Offline AI)',
    badge: 'OFFLINE AI',
    summary:
      'Встроенный автономный ИИ-движок LumaNano 1.2 без API-ключей: живая диагностика ПК, генерация лёгкого кода (Python/JS/Go/HTML/SQL/PS), математика, SHA-256 и пароли.',
  },
  {
    path: 'kernel_updater_ai.go',
    title: 'kernel_updater_ai.go (Updater + AI + FX)',
    badge: 'OTA & AI',
    summary:
      'Проверка релизов и бесшовное обновление через GitHub с прогресс-баром, шлюз нейросетей (LumaNano/Gemini/OpenAI/Claude/Ollama) и живые курсы валют.',
  },
  {
    path: 'LauncherHab3.0_CSharp/LumaCore/SecurityKernel.cs',
    title: 'LumaCore/SecurityKernel.cs',
    badge: 'LUMAGUARD',
    summary:
      'Модуль криптозащиты LumaGuard: AES-256-GCM, PBKDF2-HMAC-SHA512 и подпись пакетов HMAC-SHA256.',
  },
];

export interface WirelessBatteryInfo {
  name: string;
  device_type: 'mouse' | 'keyboard' | 'headphones' | 'gamepad' | 'watch' | 'phone' | 'other' | string;
  battery_percent: number;
  connected: boolean;
  transport: string;
  source: string;
  vendor_id?: string;
  product_id?: string;
  manufacturer?: string;
  is_mouse?: boolean;
}

export interface AudioEndpointInfo {
  id: string;
  name: string;
  kind: 'output' | 'input';
  is_default: boolean;
  status: string;
  form_factor: string;
}

export interface AudioDevicesInfo {
  ok: boolean;
  outputs: AudioEndpointInfo[];
  inputs: AudioEndpointInfo[];
  active_output_id: string;
  active_input_id: string;
}

export interface KeyboardLayoutEntry {
  tag: string;
  short: string;
  name: string;
  native_name: string;
  hkl?: string;
  active: boolean;
}

export interface KeyboardLayoutsInfo {
  ok: boolean;
  active_tag: string;
  active: KeyboardLayoutEntry;
  installed: KeyboardLayoutEntry[];
}

export interface InstalledAppInfo {
  id: string;
  name: string;
  exec_path: string;
  publisher?: string;
  category: string;
  source: string;
  icon_hint: string;
  icon_url?: string;
}

export interface ActiveTcpConnectionInfo {
  local_addr: string;
  remote_addr: string;
  state: string;
  pid: number;
  process_name: string;
  suspicious: boolean;
  note?: string;
}

export interface StartupAuditFindingInfo {
  name: string;
  command: string;
  location: string;
  risk: 'safe' | 'medium' | 'high' | string;
  reason: string;
}

export interface RollbackReleaseItem {
  version: string;
  tag: string;
  title: string;
  published_at?: string;
  download_url: string;
  local_backup: boolean;
  is_current: boolean;
  summary: string;
}

// Полная история версий Luma OS и всех предыдущих веток
export function formatLiveClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatMonthBadge(minutes: number, elapsedSeconds = 0, isRunning = false): string {
  if (isRunning) {
    return `🟢 ${formatLiveClock(elapsedSeconds)}`;
  }
  const totalSec = Math.max(Math.round(minutes * 60), elapsedSeconds);
  if (totalSec <= 0) {
    return '0 мин';
  }
  if (totalSec < 60) {
    return `${totalSec} сек`;
  }
  const totalMinutes = totalSec / 60;
  const hours = totalMinutes / 60;
  if (hours >= 10) return `${Math.round(hours)} ч в мес`;
  if (hours >= 1) return `${hours.toFixed(1)} ч в мес`;
  return `${Math.max(1, Math.round(totalMinutes))} мин в мес`;
}

export function formatDurationRu(minutes: number, elapsedSeconds = 0): string {
  const totalSec = Math.max(Math.round(minutes * 60), elapsedSeconds);
  if (totalSec <= 0) return '0 мин';
  if (totalSec < 60) return `${totalSec} сек`;
  const totalMin = Math.floor(totalSec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h} ч ${m} мин`;
  if (h > 0) return `${h} ч`;
  return `${m} мин`;
}
