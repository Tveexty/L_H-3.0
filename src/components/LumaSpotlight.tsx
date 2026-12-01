import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  BarChart3,
  BatteryCharging,
  Bell,
  Bluetooth,
  Calculator,
  Calendar,
  Clipboard,
  Code2,
  Copy,
  CornerDownLeft,
  Cpu,
  Disc3,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  Image,
  Keyboard,
  Layers,
  LayoutGrid,
  Lock,
  Monitor,
  MousePointer2,
  Palette,
  Power,
  Puzzle,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
  X,
  Youtube,
} from 'lucide-react';
import { AppItem, InstalledAppInfo } from '../data/launcherData';

export interface SpotlightResult {
  id: string;
  group: 'Выполнить' | 'Приложения' | 'Документы' | 'Настройки системы' | 'Службы и утилиты' | 'Поиск в Интернете';
  title: string;
  subtitle: string;
  badge?: string;
  keywords: string;
  icon?: React.ReactNode;
  iconUrl?: string;
  keepOpen?: boolean;
  run: () => void;
}

interface LumaSpotlightProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  apps: AppItem[];
  iconMap: Record<string, React.ComponentType<{ className?: string }>>;
  dynamicIslandEnabled: boolean;
  dndEnabled: boolean;
  isMuted: boolean;
  mediaPlaying: boolean;
  currentTrack: string;
  onLaunchApp: (app: AppItem) => void;
  onLaunchInstalledApp?: (app: InstalledAppInfo) => void;
  onOpenWindow: (
    win:
      | 'apps'
      | 'tracker'
      | 'kernel'
      | 'terminal'
      | 'settings'
      | 'plugins'
      | 'island'
      | 'spaces'
      | 'explorer'
      | 'taskmgr'
      | 'ai'
      | 'utilities'
      | 'calculator'
      | 'calendar'
      | 'trash'
      | 'scenarios'
      | 'code_studio'
      | 'cut_studio'
      | 'office'
      | 'gamepad'
      | 'uninstaller'
  ) => void;
  onOpenSettingsTab?: (tab: string) => void;
  onOpenVault?: () => void;
  onOpenControlHub?: () => void;
  onOpenCustomWidgetBuilder?: () => void;
  onRunCommand?: (cmd: string) => void;
  onShowDesktop: () => void;
  onToggleEditDesktop: () => void;
  onToggleIsland: () => void;
  onToggleDnd: () => void;
  onToggleMute: () => void;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onToggleTheme: () => void;
  onPowerAction: (action: 'lock' | 'sleep' | 'recycle_bin') => void;
  onLaunchPowerShell?: (admin?: boolean, command?: string) => void;
  onCycleWallpaper?: () => void;
  onOpenClipboard?: () => void;
  onOpenShelf?: () => void;
  onOpenSnapBar?: () => void;
  onPushToast?: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

interface SpotlightInstantEval {
  matched: boolean;
  kind: 'math' | 'currency' | 'unit' | 'ai_prefix' | 'none';
  result: string;
  formatted: string;
  detail: string;
  copy_value: string;
  ai_prompt?: string;
}

interface QuickFileSearchHit {
  name: string;
  path: string;
  is_dir: boolean;
  ext: string;
  group: string;
  size: number;
}

// Module-level cache so Alt+Space / Alt+R opens in 0ms without re-scanning Start Menu every time
let cachedInstalledApps: InstalledAppInfo[] | null = null;
let installedAppsPromise: Promise<InstalledAppInfo[]> | null = null;

function loadInstalledAppsOnce(): Promise<InstalledAppInfo[]> {
  if (cachedInstalledApps) return Promise.resolve(cachedInstalledApps);
  if (installedAppsPromise) return installedAppsPromise;
  installedAppsPromise = fetch('/api/kernel/apps/installed')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const list = Array.isArray(d?.apps) ? (d.apps as InstalledAppInfo[]) : [];
      cachedInstalledApps = list;
      return list;
    })
    .catch(() => [])
    .finally(() => {
      installedAppsPromise = null;
    });
  return installedAppsPromise;
}

function openExternalUrl(url: string) {
  void fetch('/api/kernel/launch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: `web_${Date.now()}`, name: url, url, target: url, type: 'web' }),
  }).catch(() => {
    window.open(url, '_blank', 'noopener,noreferrer');
  });
}

export const LumaSpotlight: React.FC<LumaSpotlightProps> = ({
  open,
  onClose,
  isDark,
  apps,
  iconMap,
  onLaunchApp,
  onLaunchInstalledApp,
  onOpenWindow,
  onOpenSettingsTab,
  onOpenVault,
  onOpenControlHub,
  onOpenCustomWidgetBuilder,
  onRunCommand,
  onToggleTheme,
  onPowerAction,
  onLaunchPowerShell,
  onCycleWallpaper,
  onOpenClipboard,
  onOpenShelf,
  onOpenSnapBar,
  onPushToast,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>(cachedInstalledApps || []);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    reply: string;
    model?: string;
    sources: { title: string; url: string; provider: string }[];
    actions?: { label: string }[];
  } | null>(null);
  const [instantEval, setInstantEval] = useState<SpotlightInstantEval | null>(null);
  const [fileHits, setFileHits] = useState<QuickFileSearchHit[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Luma OS 1.9: Instant backend Math / Currency / Unit evaluator + shallow Document search
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setInstantEval(null);
      setFileHits([]);
      return;
    }
    let alive = true;
    const evalTimer = window.setTimeout(() => {
      fetch(`/api/kernel/spotlight/eval?q=${encodeURIComponent(trimmed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive) return;
          if (d?.ok && d?.matched) setInstantEval(d as SpotlightInstantEval);
          else setInstantEval(null);
        })
        .catch(() => {
          if (alive) setInstantEval(null);
        });
    }, 65);

    const fileTimer =
      trimmed.length >= 2 && !trimmed.toLowerCase().startsWith('/ai')
        ? window.setTimeout(() => {
            fetch(`/api/kernel/fs/quicksearch?q=${encodeURIComponent(trimmed)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (!alive) return;
                setFileHits(Array.isArray(d?.files) ? (d.files as QuickFileSearchHit[]).slice(0, 6) : []);
              })
              .catch(() => {
                if (alive) setFileHits([]);
              });
          }, 180)
        : null;

    return () => {
      alive = false;
      window.clearTimeout(evalTimer);
      if (fileTimer !== null) window.clearTimeout(fileTimer);
    };
  }, [open, query]);

  const askSpotlightAI38 = async (qText?: string) => {
    const prompt = (qText ?? query).trim();
    if (!prompt) return;
    setAiLoading(true);
    try {
      const r = await fetch('/api/kernel/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, mode: 'autonomous', autonomous: true, web_search: true }),
      });
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d.ui_actions) && d.ui_actions.length > 0) {
          window.dispatchEvent(new CustomEvent('luma-ai-agent-actions', { detail: d.ui_actions }));
        }
        setAiResult({
          reply: String(d.reply || ''),
          model: d.model || 'Luma AI 5.0 Nexus',
          sources: Array.isArray(d.sources) ? d.sources : [],
          actions: Array.isArray(d.actions) ? d.actions : [],
        });
      }
    } catch {
      setAiResult({ reply: 'Не удалось получить ответ от Luma AI 5.0 Nexus.', sources: [] });
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setAiResult(null);
    setAiLoading(false);
    setSelectedIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
    const t = window.setTimeout(() => inputRef.current?.focus(), 45);
    if (!cachedInstalledApps) {
      void loadInstalledAppsOnce().then((list) => setInstalledApps(list));
    }
    return () => window.clearTimeout(t);
  }, [open]);

  const openSetting = (tab: string) => {
    if (onOpenSettingsTab) onOpenSettingsTab(tab);
    else onOpenWindow('settings');
  };

  const launchPowerShell = (admin = false, command = '') => {
    if (onLaunchPowerShell) {
      onLaunchPowerShell(admin, command);
      return;
    }
    void fetch('/api/kernel/shell/powershell', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ admin, command }),
    }).catch(() => {
      if (onRunCommand) onRunCommand('powershell');
    });
  };

  const launchNativeTool = (cmd: string, title: string) => {
    if (onRunCommand) {
      onRunCommand(cmd);
    } else {
      void fetch('/api/kernel/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: `svc_${Date.now()}`, name: title, url: cmd, target: cmd, type: 'native' }),
      }).catch(() => {});
    }
  };

  const catalog = useMemo<SpotlightResult[]>(() => {
    // 1. Installed PC apps + Luma apps (deduplicated)
    const seenNames = new Set<string>();
    const appItems: SpotlightResult[] = [];

    for (const app of apps) {
      const key = app.name.trim().toLowerCase();
      seenNames.add(key);
      const IconComp = iconMap[app.icon] || AppWindow;
      appItems.push({
        id: `luma_app_${app.id}`,
        group: 'Приложения',
        title: app.name,
        subtitle: `${app.category} · Приложение Luma`,
        badge: app.isRunning ? 'АКТИВНО' : undefined,
        keywords: `${app.name} ${app.category} ${app.package} ${app.detoxGroup || ''}`.toLowerCase(),
        icon: <IconComp className="w-4 h-4" />,
        iconUrl: app.iconUrl,
        run: () => onLaunchApp(app),
      });
    }

    for (const pcApp of installedApps) {
      const key = pcApp.name.trim().toLowerCase();
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      appItems.push({
        id: `pc_app_${pcApp.id}`,
        group: 'Приложения',
        title: pcApp.name,
        subtitle: `${pcApp.category || 'Программа ПК'}${pcApp.publisher ? ` · ${pcApp.publisher}` : ''}`,
        badge: 'ПК',
        keywords: `${pcApp.name} ${pcApp.publisher || ''} ${pcApp.category} ${pcApp.exec_path}`.toLowerCase(),
        icon: <AppWindow className="w-4 h-4" />,
        iconUrl: pcApp.icon_url,
        run: () => {
          if (onLaunchInstalledApp) {
            onLaunchInstalledApp(pcApp);
          } else {
            launchNativeTool(pcApp.exec_path, pcApp.name);
          }
        },
      });
    }

    // 2. System Settings
    const settingsItems: SpotlightResult[] = [
      {
        id: 'set_kernel_ui',
        group: 'Настройки системы',
        title: 'Ядро UI, Режим разработчика и Администратор (Luma OS 1.6 Nitrogen)',
        subtitle: 'Имя ПК, LumaCore 1.5.0, LumaShield 2.5, Live Dev HUD, права UAC',
        keywords: 'ядро ui о системе версия модель устройство nitrogen 1.6 about разработчик dev hud администратор uac',
        icon: <Cpu className="w-4 h-4" />,
        run: () => openSetting('kernel_ui'),
      },
      {
        id: 'set_mouse_dpi',
        group: 'Настройки системы',
        title: 'Мышь, Скорость указателя и DPI (eDPI)',
        subtitle: 'Регулировка DPI, скорость курсора Windows 1–20, Raw Input, IO/Ajazz/Ardor',
        keywords: 'мышь скорость dpi edpi сенсор курсор чувствительность mouse sensitivity raw input io ajazz ardor',
        icon: <MousePointer2 className="w-4 h-4" />,
        run: () => openSetting('mouse_dpi'),
      },
      {
        id: 'set_power_battery',
        group: 'Настройки системы',
        title: 'Питание и Батарея (АКБ + Беспроводные устройства)',
        subtitle: 'Заряд ноутбука, беспроводные мышки IO/Ajazz/Ardor BT & 2.4GHz, планы питания',
        keywords: 'батарея питание заряд энергосбережение яркость акб мышь наушники 2.4ghz радиоканал battery power',
        icon: <BatteryCharging className="w-4 h-4" />,
        run: () => openSetting('power_battery'),
      },
      {
        id: 'set_appearance',
        group: 'Настройки системы',
        title: 'Оформление, Стиль Luma Nova, Обои Nitrogen 2.5D и Анимации',
        subtitle: 'Стили Luma Matrix / Luma Glass / Luma Nova, 2.5D обои Nitrogen, 3 точки, анимации',
        keywords: 'темы обои фон цвет прозрачность blur анимации оформление виджеты wallpaper theme nitrogen nova matrix glass 3 точки',
        icon: <Palette className="w-4 h-4" />,
        run: () => openSetting('appearance'),
      },
      {
        id: 'set_taskbar',
        group: 'Настройки системы',
        title: 'Настройка Панели задач и Умного Dock',
        subtitle: '2 панели задач, автоскрытие, стеки папок Dock, клавиша Win',
        keywords: 'панель задач taskbar двойная панель автоскрытие трей прямой запуск dock стеки win',
        icon: <SlidersHorizontal className="w-4 h-4" />,
        run: () => openSetting('taskbar'),
      },
      {
        id: 'set_graphics',
        group: 'Настройки системы',
        title: 'Графика, Оптимизация GPU и Масштаб экрана',
        subtitle: 'Профили GPU, автоадаптация экрана, размер иконок, Турбо-Эко',
        keywords: 'графика gpu оптимизация масштаб экран иконки dpi эко blur',
        icon: <Monitor className="w-4 h-4" />,
        run: () => openSetting('graphics'),
      },
      {
        id: 'set_language',
        group: 'Настройки системы',
        title: 'Язык системы и Раскладка клавиатуры (120+ языков)',
        subtitle: '18 языков интерфейса, мгновенный Alt+Shift, адаптивная раскладка',
        keywords: 'язык клавиатура раскладка перевод english русский язык language keyboard',
        icon: <Keyboard className="w-4 h-4" />,
        run: () => openSetting('language'),
      },
      {
        id: 'set_security',
        group: 'Настройки системы',
        title: 'Безопасность и Антивирус (LumaShield 2.5 · 235+ правил)',
        subtitle: 'Сканер 235+ правил, Аудит автозагрузки и Задач, Hosts (DNS), TCP-монитор, Карантин',
        keywords: 'безопасность антивирус защита сканер карантин lumashield 2.5 сеть firewall hosts dns задачи',
        icon: <ShieldCheck className="w-4 h-4" />,
        run: () => openSetting('security'),
      },
      {
        id: 'set_bluetooth',
        group: 'Настройки системы',
        title: 'Bluetooth и Беспроводные устройства (BT + 2.4GHz)',
        subtitle: 'Адаптер Bluetooth, беспроводные мыши IO/Ajazz/Ardor и процент заряда',
        keywords: 'bluetooth блютуз беспроводные наушники мышь клавиатура 2.4ghz радиоканал io ajazz ardor',
        icon: <Bluetooth className="w-4 h-4" />,
        run: () => openSetting('bluetooth'),
      },
      {
        id: 'set_storage',
        group: 'Настройки системы',
        title: 'Виртуальная память (Полное отключение 0 МБ / SwapBoost), ОЗУ и Диски',
        subtitle: 'Отключить виртуальную память в 1 клик, умная очистка ОЗУ, пресеты 2–8 ГБ и диски',
        keywords: 'память диски файлы хранилище storage ram виртуальная память отключить подкачку без подкачки 0 мб swapboost pagefile подкачка ssd tbw оптимизация очистка озу',
        icon: <HardDrive className="w-4 h-4" />,
        run: () => openSetting('storage'),
      },
      {
        id: 'set_updates',
        group: 'Настройки системы',
        title: 'Обновления GitHub OTA и Откат версии',
        subtitle: 'Проверка новой версии, киноанимация обновления и откат на прошлые релизы',
        keywords: 'обновление версия откат github ota rollback update анимация',
        icon: <Download className="w-4 h-4" />,
        run: () => openSetting('updates'),
      },
      {
        id: 'set_notifications',
        group: 'Настройки системы',
        title: 'Уведомления и Режим «Не беспокоить»',
        subtitle: 'Настройка правых уведомлений, Telegram, DND и синхронизации Windows',
        keywords: 'уведомления dnd не беспокоить notifications telegram',
        icon: <Bell className="w-4 h-4" />,
        run: () => openSetting('notifications'),
      },
      {
        id: 'set_island',
        group: 'Настройки системы',
        title: 'Dynamic Island и Режим оболочки',
        subtitle: 'Верхняя капсула, выбор плееров, режим оболочки Windows Shell',
        keywords: 'динамический остров island оболочка shell автозапуск',
        icon: <Disc3 className="w-4 h-4" />,
        run: () => openSetting('island'),
      },
      {
        id: 'set_theme_toggle',
        group: 'Настройки системы',
        title: isDark ? 'Переключить на светлую тему' : 'Переключить на тёмную тему',
        subtitle: 'Быстрая смена светлого/тёмного режима',
        keywords: 'светлая темная тема dark light toggle',
        icon: <Palette className="w-4 h-4" />,
        run: onToggleTheme,
      },
    ];

    // 3. System Services, Luma Modules & Windows Utilities
    const serviceItems: SpotlightResult[] = [
      {
        id: 'svc_gamepad_studio',
        group: 'Службы и утилиты',
        title: 'Luma Gamepad Studio (DS4 / DualSense / Xbox)',
        subtitle: 'Центр контроллеров Luma: 60 FPS визуализатор, кривые, RGB Lightbar, вибрация, эмуляция мыши',
        badge: 'GAMEPAD',
        keywords: 'геймпад контроллер ds4 dualsense xbox джойстик вибрация lightbar стики gamepad',
        icon: <Gamepad2 className="w-4 h-4 text-sky-400" />,
        run: () => onOpenWindow('gamepad'),
      },
      {
        id: 'svc_uninstaller',
        group: 'Службы и утилиты',
        title: 'Luma Uninstaller (Очистка хвостов программ)',
        subtitle: 'Luma Deep Uninstaller: 4-этапный сканер остатков, реестр, службы и автобэкап',
        badge: 'CLEANER',
        keywords: 'удаление программ очистка хвостов uninstaller деинсталлятор остатки реестр бэкап',
        icon: <Trash2 className="w-4 h-4 text-rose-400" />,
        run: () => onOpenWindow('uninstaller'),
      },
      ...(onOpenControlHub
        ? [
            {
              id: 'svc_carbon_hub',
              group: 'Службы и утилиты' as const,
              title: 'Панель управления Nitrogen + Центр уведомлений (Tab)',
              subtitle: 'Редактируемая панель 1/4×1/2, Скриншот, Запись экрана, Telegram и Функции ОС',
              badge: 'TAB',
              keywords: 'панель управления tab уведомления telegram скриншот запись экрана control hub nitrogen',
              icon: <SlidersHorizontal className="w-4 h-4" />,
              run: () => onOpenControlHub(),
            },
          ]
        : []),
      ...(onOpenVault
        ? [
            {
              id: 'svc_private_vault',
              group: 'Службы и утилиты' as const,
              title: 'Суперконфиденциальность (Приватный рабочий стол AES-256)',
              subtitle: 'Изолированный зашифрованный стол, скрытые файлы, пароль или без пароля',
              badge: 'AES-256',
              keywords: 'суперконфиденциальность приватный сейф скрытый рабочий стол vault secret privacy',
              icon: <Lock className="w-4 h-4" />,
              run: () => onOpenVault(),
            },
          ]
        : []),
      {
        id: 'svc_code_studio',
        group: 'Службы и утилиты',
        title: 'Luma Code Studio (Редактор кода · AI 5.0)',
        subtitle: 'Файловое дерево ПК, вкладки, подсветка, HTML-превью, AI 5.0 и встроенный терминал',
        badge: 'IDE',
        keywords: 'код редактор vscode code studio ide программирование js python go html ai',
        icon: <Code2 className="w-4 h-4" />,
        run: () => onOpenWindow('code_studio'),
      },
      {
        id: 'svc_cut_studio',
        group: 'Службы и утилиты',
        title: 'Luma Cut Studio Pro (Видеоредактор)',
        subtitle: 'Таймлайн, нарезка, 10 LUT фильтров, титры, переходы и экспорт .webm',
        badge: 'VIDEO',
        keywords: 'видео видеоредактор монтаж cut studio экспорт фильтры титры',
        icon: <Sparkles className="w-4 h-4" />,
        run: () => onOpenWindow('cut_studio'),
      },
      {
        id: 'svc_scenarios',
        group: 'Службы и утилиты',
        title: 'Сценарии автоматизации (Если → То)',
        subtitle: 'Автоматические действия при запуске программ, зарядке, времени и темах',
        badge: 'AUTO',
        keywords: 'сценарии автоматизация правила если то триггер scenarios automation',
        icon: <Rocket className="w-4 h-4" />,
        run: () => onOpenWindow('scenarios'),
      },
      {
        id: 'svc_trash',
        group: 'Службы и утилиты',
        title: 'Корзина Luma OS',
        subtitle: 'Удалённые файлы с восстановлением и полной очисткой Корзины ОС',
        badge: '1.5',
        keywords: 'корзина удаленные файлы очистить восстановить trash recycle bin',
        icon: <Trash2 className="w-4 h-4" />,
        run: () => onOpenWindow('trash'),
      },
      ...(onOpenCustomWidgetBuilder
        ? [
            {
              id: 'svc_custom_widget',
              group: 'Службы и утилиты' as const,
              title: 'Конструктор своих виджетов (Фото + JS скрипт)',
              subtitle: 'Создать собственный виджет для рабочего стола со своей картинкой и кодом',
              badge: 'STUDIO',
              keywords: 'конструктор виджет свой виджет скрипт фото custom widget builder',
              icon: <Sparkles className="w-4 h-4" />,
              run: () => onOpenCustomWidgetBuilder(),
            },
          ]
        : []),
      {
        id: 'svc_calendar',
        group: 'Службы и утилиты',
        title: 'Календарь Luma OS 1.5 (Месяц / Неделя / Повестка / Pomodoro)',
        subtitle: 'Повторяющиеся события, приоритеты, фокус-таймер и экспорт/импорт .ics',
        badge: 'PRO',
        keywords: 'календарь дата события напоминания расписание месяц неделя pomodoro ics calendar',
        icon: <Calendar className="w-4 h-4" />,
        run: () => onOpenWindow('calendar'),
      },
      {
        id: 'svc_taskmgr',
        group: 'Службы и утилиты',
        title: 'Диспетчер задач Luma',
        subtitle: 'Процессы, GPU Чип + VRAM, ЦП/ОЗУ, автозагрузка и службы ОС',
        badge: 'LUMA',
        keywords: 'диспетчер задач процессы taskmgr gpu vram cpu ram службы',
        icon: <Activity className="w-4 h-4" />,
        run: () => onOpenWindow('taskmgr'),
      },
      {
        id: 'svc_explorer',
        group: 'Службы и утилиты',
        title: 'Проводник файлов Luma Pro',
        subtitle: 'Диски, вкладки, скрытые файлы, редактор кода и предпросмотр',
        badge: 'LUMA',
        keywords: 'проводник файлы explorer папки скрытые диски',
        icon: <FolderOpen className="w-4 h-4" />,
        run: () => onOpenWindow('explorer'),
      },
      {
        id: 'svc_office',
        group: 'Службы и утилиты',
        title: 'Luma Office Studio (Docs · Sheets · Slides)',
        subtitle: 'Встроенный Word, Excel и PowerPoint: открытие и экспорт .pptx, .docx, .xlsx, .pdf, .csv',
        badge: 'OFFICE',
        keywords: 'офис office word excel powerpoint презентация таблица документ pptx docx xlsx odt odp ods slides docs sheets pdf',
        icon: <AppWindow className="w-4 h-4 text-sky-400" />,
        run: () => onOpenWindow('office'),
      },
      {
        id: 'svc_lens',
        group: 'Службы и утилиты',
        title: 'Luma Обвести для поиска (Экран · OCR · Перевод · Веб)',
        subtitle: 'Обведите любую область экрана — мгновенный OCR текста, перевод, цвета и поиск в интернете (Ctrl+Shift+L)',
        badge: 'LENS',
        keywords: 'обвести для поиска экран распознать текст ocr перевод lens скрин найти на экране circle search',
        icon: <Sparkles className="w-4 h-4 text-sky-400" />,
        run: () => window.dispatchEvent(new Event('luma-open-lens')),
      },
      {
        id: 'svc_terminal',
        group: 'Службы и утилиты',
        title: 'Терминал LumaCore 1.5.2',
        subtitle: 'Командная строка + системные команды и Luma AI 5.0 (ai, ip, tcp, scan, wireless, hash)',
        badge: 'CLI',
        keywords: 'терминал консоль cmd powershell shell terminal',
        icon: <Terminal className="w-4 h-4" />,
        run: () => onOpenWindow('terminal'),
      },
      {
        id: 'svc_utilities',
        group: 'Службы и утилиты',
        title: 'Службы и утилиты Windows (Мышь DPI, Устройства, Службы)',
        subtitle: 'Мышь и DPI, Диспетчер устройств, Службы ОС, Сеть/Ping, Микшер, Блокнот',
        badge: 'TOOLS',
        keywords: 'службы утилиты windows services устройства сеть ping микшер блокнот очистка мышь dpi',
        icon: <Wrench className="w-4 h-4" />,
        run: () => onOpenWindow('utilities'),
      },
      {
        id: 'svc_calculator',
        group: 'Службы и утилиты',
        title: 'Калькулятор Luma (4 режима)',
        subtitle: 'Стандартный, Инженерный, Программист и Конвертер величин',
        badge: 'APP',
        keywords: 'калькулятор считать calc calculator конвертер',
        icon: <Calculator className="w-4 h-4" />,
        run: () => onOpenWindow('calculator'),
      },
      {
        id: 'svc_tracker',
        group: 'Службы и утилиты',
        title: 'Трекер сессий и Лимиты 2.0',
        subtitle: 'Учёт времени в Luma и окнах Windows, Фокус-сессии и лимиты',
        badge: 'PRO',
        keywords: 'трекер сессии лимиты время статистика фокус tracker',
        icon: <BarChart3 className="w-4 h-4" />,
        run: () => onOpenWindow('tracker'),
      },
      {
        id: 'svc_ai',
        group: 'Службы и утилиты',
        title: 'Luma AI 5.0 Nexus (Память · Система · Весь интернет)',
        subtitle: 'Умный ИИ с долгосрочной памятью, управлением ПК, переводами, кодом и живым поиском',
        badge: 'AI 5.0',
        keywords: 'ии нейросеть ai ассистент chatgpt gemini claude код luma ai 5.0 nexus память',
        icon: <Sparkles className="w-4 h-4" />,
        run: () => onOpenWindow('ai'),
      },
      {
        id: 'svc_kernel',
        group: 'Службы и утилиты',
        title: 'Монитор ядра LumaCore 1.5.2 & JSON-RPC',
        subtitle: 'Внутренний монитор, диагностика GC, JSON-RPC консоль и код ядра',
        keywords: 'ядро kernel rpc ipc монитор диагностика',
        icon: <Code2 className="w-4 h-4" />,
        run: () => onOpenWindow('kernel'),
      },
      {
        id: 'svc_plugins',
        group: 'Службы и утилиты',
        title: 'Расширения и Developer SDK v3.0 (Темы и Плагины)',
        subtitle: 'Конструктор тем, импорт/экспорт JSON-плагинов, API /api/v3/sdk',
        badge: 'SDK 3.0',
        keywords: 'плагины расширения plugins модули sdk api developer темы разработчик',
        icon: <Puzzle className="w-4 h-4" />,
        run: () => onOpenWindow('plugins'),
      },
      {
        id: 'svc_spaces',
        group: 'Службы и утилиты',
        title: 'Пространства (Luma Spaces)',
        subtitle: 'Быстрое переключение рабочих профилей и наборов приложений',
        keywords: 'пространства spaces профили workspace',
        icon: <Rocket className="w-4 h-4" />,
        run: () => onOpenWindow('spaces'),
      },
      {
        id: 'svc_win_services',
        group: 'Службы и утилиты',
        title: 'Службы Windows (services.msc)',
        subtitle: 'Системная консоль служб операционной системы',
        badge: 'WIN',
        keywords: 'services.msc службы windows консоль',
        icon: <Settings className="w-4 h-4" />,
        run: () => launchNativeTool('services.msc', 'Службы Windows'),
      },
      {
        id: 'svc_win_devmgmt',
        group: 'Службы и утилиты',
        title: 'Диспетчер устройств (devmgmt.msc)',
        subtitle: 'Оборудование и драйверы Windows',
        badge: 'WIN',
        keywords: 'devmgmt.msc диспетчер устройств драйверы оборудование',
        icon: <Cpu className="w-4 h-4" />,
        run: () => launchNativeTool('devmgmt.msc', 'Диспетчер устройств'),
      },
      {
        id: 'svc_win_regedit',
        group: 'Службы и утилиты',
        title: 'Редактор реестра (regedit)',
        subtitle: 'Системный реестр Windows',
        badge: 'WIN',
        keywords: 'regedit реестр registry',
        icon: <Wrench className="w-4 h-4" />,
        run: () => launchNativeTool('regedit', 'Редактор реестра'),
      },
      {
        id: 'svc_win_control',
        group: 'Службы и утилиты',
        title: 'Панель управления Windows (control)',
        subtitle: 'Классическая панель управления системой',
        badge: 'WIN',
        keywords: 'control панель управления windows',
        icon: <SlidersHorizontal className="w-4 h-4" />,
        run: () => launchNativeTool('control', 'Панель управления'),
      },
      {
        id: 'svc_win_firewall',
        group: 'Службы и утилиты',
        title: 'Брандмауэр Windows (wf.msc)',
        subtitle: 'Правила входящего и исходящего трафика',
        badge: 'WIN',
        keywords: 'firewall брандмауэр wf.msc сеть',
        icon: <ShieldCheck className="w-4 h-4" />,
        run: () => launchNativeTool('wf.msc', 'Брандмауэр'),
      },
      {
        id: 'svc_lock',
        group: 'Службы и утилиты',
        title: 'Заблокировать ПК',
        subtitle: 'Мгновенная блокировка экрана',
        keywords: 'блокировка экран lock',
        icon: <Lock className="w-4 h-4" />,
        run: () => onPowerAction('lock'),
      },
      {
        id: 'svc_sleep',
        group: 'Службы и утилиты',
        title: 'Спящий режим ПК',
        subtitle: 'Перевести компьютер в сон',
        keywords: 'сон sleep выключить питание',
        icon: <Power className="w-4 h-4" />,
        run: () => onPowerAction('sleep'),
      },
      {
        id: 'svc_recycle',
        group: 'Службы и утилиты',
        title: 'Корзина Windows',
        subtitle: 'Открыть системную корзину',
        keywords: 'корзина recycle bin удалить',
        icon: <Trash2 className="w-4 h-4" />,
        run: () => onPowerAction('recycle_bin'),
      },
      {
        id: 'svc_powershell_win',
        group: 'Службы и утилиты',
        title: 'Windows PowerShell',
        subtitle: 'Открыть системную консоль Windows PowerShell / PowerShell 7',
        badge: 'PS',
        keywords: 'powershell pwsh ps повершел повершелл пауэршелл консоль shell терминал командная строка windows',
        icon: <Terminal className="w-4 h-4 text-sky-400" />,
        run: () => launchPowerShell(false),
      },
      {
        id: 'svc_powershell_admin',
        group: 'Службы и утилиты',
        title: 'Windows PowerShell (От имени Администратора)',
        subtitle: 'Запустить PowerShell с повышенными правами Администратора (UAC)',
        badge: 'ADMIN',
        keywords: 'powershell admin pwsh ps администратор повершелл пауэршелл uac консоль',
        icon: <ShieldCheck className="w-4 h-4 text-amber-400" />,
        run: () => launchPowerShell(true),
      },
      {
        id: 'svc_clean_ram',
        group: 'Службы и утилиты',
        title: 'Очистить ОЗУ и системный кэш',
        subtitle: 'Освободить неиспользуемую память и временный кэш через ядро LumaCore',
        badge: 'RAM',
        keywords: 'очистить озу рам память кэш оптимизация ram clean cache boost clear',
        icon: <Sparkles className="w-4 h-4 text-emerald-400" />,
        run: () => {
          void fetch('/api/kernel/optimize/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'balanced' }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              const freed = typeof d?.freed_mb === 'number' ? d.freed_mb : 0;
              onPushToast?.(
                'Очистка ОЗУ завершена',
                freed > 0 ? `Освобождено ~${freed} МБ памяти и кэша.` : 'Оптимизация системного кэша выполнена.',
                'success'
              );
            })
            .catch(() => {
              onPushToast?.('Очистка ОЗУ', 'Команда очистки отправлена ядру LumaCore.', 'info');
            });
        },
      },
      {
        id: 'svc_restart_shell',
        group: 'Службы и утилиты',
        title: 'Перезагрузить оболочку Luma OS',
        subtitle: 'Мягкий перезапуск интерфейса Luma OS через фоновый Watchdog (1–2 сек)',
        badge: 'SHELL',
        keywords: 'перезагрузить оболочку рестарт restart shell watchdog перезапуск luma',
        icon: <RefreshCw className="w-4 h-4 text-sky-400" />,
        run: () => {
          onPushToast?.('Перезапуск оболочки', 'Luma Watchdog мягко перезапускает интерфейс…', 'info');
          void fetch('/api/kernel/watchdog/restart', { method: 'POST' }).catch(() => {
            window.location.reload();
          });
        },
      },
      {
        id: 'svc_next_wallpaper',
        group: 'Службы и утилиты',
        title: 'Сменить обои рабочего стола',
        subtitle: 'Мгновенно переключить фон на следующие обои из коллекции Luma OS',
        badge: 'WALL',
        keywords: 'сменить обои следующие обои фон wallpaper next background',
        icon: <Image className="w-4 h-4 text-violet-400" />,
        run: () => {
          if (onCycleWallpaper) onCycleWallpaper();
          else if (onOpenSettingsTab) onOpenSettingsTab('wallpaper');
          else onOpenWindow('settings');
        },
      },
      {
        id: 'svc_smart_clipboard',
        group: 'Службы и утилиты',
        title: 'Умный буфер обмена (Win + V)',
        subtitle: 'История до 30 элементов: текст, ссылки, HEX-цвета и скриншоты с закреплением',
        badge: 'WIN+V',
        keywords: 'буфер обмена clipboard история скриншоты скопированное win+v paste',
        icon: <Clipboard className="w-4 h-4 text-cyan-400" />,
        run: () => onOpenClipboard?.(),
      },
      {
        id: 'svc_drop_shelf',
        group: 'Службы и утилиты',
        title: 'Полка Luma Shelf (пакетный перенос)',
        subtitle: 'Временный карман для файлов, картинок и текста с копированием пачкой в Windows',
        badge: 'SHELF',
        keywords: 'полка shelf dropover карман файлы перетащить пачкой drag drop',
        icon: <Layers className="w-4 h-4 text-amber-400" />,
        run: () => onOpenShelf?.(),
      },
      {
        id: 'svc_snap_layouts',
        group: 'Службы и утилиты',
        title: 'Умный тайлинг окон и раскладки (Liquid Snap)',
        subtitle: 'Пресеты 50/50, 60/40, 3 колонки, Основное + 2 и сохранённые рабочие раскладки',
        badge: 'SNAP',
        keywords: 'тайлинг окна раскладки snap layout 50/50 60/40 колонки сетка окон',
        icon: <LayoutGrid className="w-4 h-4 text-indigo-400" />,
        run: () => onOpenSnapBar?.(),
      },
      {
        id: 'svc_watchdog_recovery',
        group: 'Службы и утилиты',
        title: 'Watchdog и Safe Recovery экрана блокировки',
        subtitle: 'Авто-перезапуск оболочки при сбое и аварийный возврат в Windows LogonUI',
        badge: 'GUARD',
        keywords: 'watchdog safe recovery блокировка logonui сбой страховка восстановление',
        icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />,
        run: () => {
          if (onOpenSettingsTab) onOpenSettingsTab('security');
          else onOpenWindow('settings');
        },
      },
    ];

    return [...appItems, ...settingsItems, ...serviceItems];
  }, [apps, installedApps, iconMap, isDark, onCycleWallpaper, onOpenClipboard, onOpenShelf, onOpenSnapBar, onPushToast]);

  const copyEvalResult = (val: string, label: string) => {
    void navigator.clipboard?.writeText(val).catch(() => {});
    void fetch('/api/kernel/clipboard/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', type: 'text', text: val, source: 'Luma Spotlight' }),
    }).catch(() => {});
    onPushToast?.('Скопировано в буфер', `${label}: ${val}`, 'success');
  };

  const results = useMemo<SpotlightResult[]>(() => {
    const raw = query.trim();
    const q = raw.toLowerCase();
    if (!q) return [];

    // Rank: startsWith title > includes title > includes keywords/subtitle
    const scored = catalog
      .map((item) => {
        const t = item.title.toLowerCase();
        const k = item.keywords;
        const sub = item.subtitle.toLowerCase();
        let score = 0;
        if (t === q) score = 100;
        else if (t.startsWith(q)) score = 80;
        else if (t.includes(q)) score = 60;
        else if (k.includes(q)) score = 40;
        else if (sub.includes(q)) score = 25;
        return { item, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 18)
      .map((x) => x.item);

    const out: SpotlightResult[] = [...scored];

    // Luma OS 1.9: /ai prefix -> direct Luma AI Nitrogen / Nexus invocation
    const aiPrefixMatch = raw.match(/^\/ai(?:\s+(.*))?$/i);
    if (aiPrefixMatch) {
      const prompt = (aiPrefixMatch[1] || '').trim();
      out.unshift({
        id: `ai_prefix_${q}`,
        group: 'Выполнить',
        title: prompt ? `Luma AI Nitrogen: «${prompt}»` : 'Задать вопрос Luma AI Nitrogen (/ai <вопрос>)',
        subtitle: prompt
          ? 'Нажмите Enter для мгновенного ответа прямо в Spotlight'
          : 'Введите запрос после /ai — например: /ai как ускорить Windows',
        badge: 'AI',
        keywords: q,
        icon: <Sparkles className="w-4 h-4 text-sky-400" />,
        keepOpen: true,
        run: () => {
          if (prompt) void askSpotlightAI38(prompt);
          else onOpenWindow('ai');
        },
      });
    }

    // Luma OS 1.9: Instant Calculator / Currency / Unit converter top action
    if (instantEval?.matched && instantEval.kind !== 'ai_prefix') {
      const badgeLabel =
        instantEval.kind === 'math' ? 'CALC' : instantEval.kind === 'currency' ? 'FX' : 'UNIT';
      out.unshift({
        id: `eval_${instantEval.kind}_${q}`,
        group: 'Выполнить',
        title: instantEval.formatted || instantEval.result,
        subtitle: `${instantEval.detail} · Enter — скопировать результат`,
        badge: badgeLabel,
        keywords: q,
        icon: <Calculator className="w-4 h-4 text-emerald-400" />,
        run: () => copyEvalResult(instantEval.copy_value || instantEval.result, instantEval.detail),
      });
    }

    // Luma OS 1.9: Shallow Document & File Quick-Search hits
    for (const fh of fileHits) {
      out.push({
        id: `doc_${fh.path}`,
        group: 'Документы',
        title: fh.name,
        subtitle: `${fh.group} · ${fh.path}`,
        badge: fh.is_dir ? 'DIR' : (fh.ext || 'FILE').replace(/^\./, '').toUpperCase().slice(0, 5),
        keywords: `${fh.name} ${fh.path}`.toLowerCase(),
        icon: fh.is_dir ? (
          <FolderOpen className="w-4 h-4 text-amber-400" />
        ) : (
          <FileText className="w-4 h-4 text-sky-400" />
        ),
        run: () => {
          void fetch('/api/kernel/launch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: `doc_${Date.now()}`,
              name: fh.name,
              target: fh.path,
              path: fh.path,
              type: 'file',
            }),
          }).catch(() => {});
        },
      });
    }

    // Direct PowerShell instant match (e.g. "powershell", "ps", "pwsh", "повершелл", or "powershell ipconfig")
    const psMatch = raw.match(/^(?:powershell(?:\.exe)?|pwsh(?:\.exe)?|ps|повершелл?|пауэршелл?)(?:\s+(.+))?$/i);
    if (psMatch) {
      const psCmd = (psMatch[1] || '').trim();
      out.unshift(
        {
          id: `run_ps_${q}`,
          group: 'Выполнить',
          title: psCmd ? `PowerShell: ${psCmd}` : 'Открыть Windows PowerShell',
          subtitle: psCmd ? 'Выполнить команду прямо в окне Windows PowerShell' : 'Запустить консоль Windows PowerShell / PowerShell 7',
          badge: 'PS',
          keywords: q,
          icon: <Terminal className="w-4 h-4 text-sky-400" />,
          run: () => launchPowerShell(false, psCmd),
        },
        {
          id: `run_ps_admin_${q}`,
          group: 'Выполнить',
          title: psCmd ? `PowerShell (Администратор): ${psCmd}` : 'Windows PowerShell (От имени Администратора)',
          subtitle: 'Запустить консоль с правами Администратора (UAC)',
          badge: 'ADMIN',
          keywords: q,
          icon: <ShieldCheck className="w-4 h-4 text-amber-400" />,
          run: () => launchPowerShell(true, psCmd),
        }
      );
    }

    // Direct URL or file path / terminal command
    const isUrl = /^https?:\/\//i.test(raw) || (/^[a-z0-9-]+\.[a-z]{2,}(\/.*)?$/i.test(raw) && !raw.includes(' '));
    const isPathOrCmd = raw.includes('\\') || raw.includes(':/') || raw.endsWith('.exe') || raw.endsWith('.msc');
    if (isUrl) {
      const fullUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      out.unshift({
        id: `open_url_${q}`,
        group: 'Выполнить',
        title: `Открыть сайт: ${fullUrl}`,
        subtitle: 'Открыть адрес в браузере по умолчанию',
        badge: 'URL',
        keywords: q,
        icon: <Globe className="w-4 h-4 text-sky-400" />,
        run: () => openExternalUrl(fullUrl),
      });
    } else if (isPathOrCmd && !psMatch) {
      out.unshift({
        id: `run_cmd_${q}`,
        group: 'Выполнить',
        title: `Выполнить: ${raw}`,
        subtitle: 'Запустить команду или открыть путь в системе',
        badge: 'RUN',
        keywords: q,
        icon: <Terminal className="w-4 h-4 text-[var(--luma-accent)]" />,
        run: () => launchNativeTool(raw, raw),
      });
    }

    // Web Search fallback — highlighted FIRST if nothing matched locally, otherwise cleanly available at bottom!
    const encoded = encodeURIComponent(raw);
    const webItems: SpotlightResult[] = [
      {
        id: `web_google_${q}`,
        group: 'Поиск в Интернете',
        title: `Искать «${raw}» в Google`,
        subtitle:
          scored.length === 0 && fileHits.length === 0 && !instantEval?.matched
            ? 'Локально ничего не найдено — мгновенный поиск в Интернете'
            : 'Открыть результаты поиска в Google',
        badge: 'WEB',
        keywords: q,
        icon: <Globe className="w-4 h-4 text-emerald-400" />,
        run: () => openExternalUrl(`https://www.google.com/search?q=${encoded}`),
      },
      {
        id: `web_ddg_${q}`,
        group: 'Поиск в Интернете',
        title: `Искать «${raw}» в DuckDuckGo`,
        subtitle: 'Приватный поиск в Интернете',
        badge: 'WEB',
        keywords: q,
        icon: <Search className="w-4 h-4 text-amber-400" />,
        run: () => openExternalUrl(`https://duckduckgo.com/?q=${encoded}`),
      },
      {
        id: `web_yt_${q}`,
        group: 'Поиск в Интернете',
        title: `Найти «${raw}» на YouTube`,
        subtitle: 'Поиск видео и руководств',
        badge: 'YT',
        keywords: q,
        icon: <Youtube className="w-4 h-4 text-rose-400" />,
        run: () => openExternalUrl(`https://www.youtube.com/results?search_query=${encoded}`),
      },
    ];

    if (scored.length === 0 && fileHits.length === 0 && !psMatch && !instantEval?.matched && !aiPrefixMatch) {
      return [...out, ...webItems];
    }
    return [...out, webItems[0]];
  }, [catalog, query, instantEval, fileHits]);

  const { orderedFlat, sections } = useMemo(() => {
    const groupedOrder: SpotlightResult['group'][] = [
      'Выполнить',
      'Приложения',
      'Документы',
      'Настройки системы',
      'Службы и утилиты',
      'Поиск в Интернете',
    ];
    const flat: SpotlightResult[] = [];
    const secs: { group: SpotlightResult['group']; items: { item: SpotlightResult; flatIdx: number }[] }[] = [];
    for (const grp of groupedOrder) {
      const itemsInGrp = results.filter((r) => r.group === grp);
      if (itemsInGrp.length > 0) {
        secs.push({
          group: grp,
          items: itemsInGrp.map((item) => {
            const flatIdx = flat.length;
            flat.push(item);
            return { item, flatIdx };
          }),
        });
      }
    }
    return { orderedFlat: flat, sections: secs };
  }, [results]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (orderedFlat.length ? (i + 1) % orderedFlat.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (orderedFlat.length ? (i - 1 + orderedFlat.length) % orderedFlat.length : 0));
      } else if (e.key === 'Enter' && orderedFlat[selectedIndex]) {
        e.preventDefault();
        const act = orderedFlat[selectedIndex];
        if (!act.keepOpen) onClose();
        act.run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, orderedFlat, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-center pt-[12vh] px-4 bg-black/45 backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={`w-full max-w-[650px] rounded-[26px] border shadow-2xl overflow-hidden luma-animate-in luma-optical-glass luma-glass-edge ${
          isDark
            ? 'bg-[#101218]/92 border-white/15 text-zinc-100'
            : 'bg-white/94 border-zinc-900/15 text-zinc-900'
        }`}
      >
        {/* Clean Liquid Glass Search Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5">
          <Search className="w-5 h-5 text-[var(--luma-accent)] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Программы, документы, 1250 * 0.85, 100 USD to EUR или /ai..."
            className="flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:opacity-50"
            autoComplete="off"
            spellCheck={false}
          />
          {query && (
            <>
              <button
                onClick={() => void askSpotlightAI38(query.replace(/^\/ai\s*/i, ''))}
                disabled={aiLoading}
                className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:brightness-110 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
                title="Спросить Luma AI Nitrogen / Nexus"
              >
                <Sparkles className="w-3 h-3" />
                {aiLoading ? 'AI…' : 'AI'}
              </button>
              <button
                onClick={() => {
                  setQuery('');
                  setAiResult(null);
                  setInstantEval(null);
                  setFileHits([]);
                }}
                className="p-1 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
                title="Очистить"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
          <kbd
            className={`px-2 py-0.5 rounded-lg border text-[10px] font-mono opacity-75 shrink-0 ${
              isDark ? 'border-white/15 bg-white/5' : 'border-zinc-300 bg-zinc-100'
            }`}
          >
            Alt+Space
          </kbd>
        </div>

        {/* Luma OS 1.9 Instant Calculator / Currency / Unit Hero Banner */}
        {instantEval && instantEval.matched && instantEval.kind !== 'ai_prefix' && (
          <div
            onClick={() => {
              copyEvalResult(instantEval.copy_value || instantEval.result, instantEval.detail);
              onClose();
            }}
            className={`mx-3 mb-2.5 px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition ${
              isDark
                ? 'bg-gradient-to-r from-emerald-500/15 via-sky-500/12 to-indigo-500/15 border-emerald-400/25 hover:border-emerald-400/50'
                : 'bg-gradient-to-r from-emerald-50 via-sky-50 to-indigo-50 border-emerald-300 hover:border-emerald-400'
            }`}
            title="Нажмите, чтобы скопировать результат в буфер обмена"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] opacity-65">
                {instantEval.detail}
              </div>
              <div className="text-xl font-black tracking-tight truncate mt-0.5">
                {instantEval.formatted || instantEval.result}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                copyEvalResult(instantEval.copy_value || instantEval.result, instantEval.detail);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer ${
                isDark
                  ? 'bg-white/10 hover:bg-white/20 text-white'
                  : 'bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-200'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              Копировать
            </button>
          </div>
        )}

        {/* Inline Luma AI Nitrogen / Nexus Verified Answer Box */}
        {(aiLoading || aiResult) && (
          <div
            className={`px-4 py-3 border-t space-y-2 ${
              isDark ? 'border-sky-400/20 bg-sky-500/[0.08]' : 'border-sky-200 bg-sky-50/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-sky-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiResult?.model || 'Luma AI Nitrogen / 5.0 Nexus'}</span>
              </div>
              <button
                onClick={() => setAiResult(null)}
                className="text-[10px] opacity-65 hover:opacity-100 cursor-pointer"
              >
                Скрыть
              </button>
            </div>
            {aiLoading ? (
              <div className="text-xs opacity-80 animate-pulse">
                Luma AI анализирует запрос (Wikipedia · DDG · MDN · ЦБ РФ · Погода · LumaCore)…
              </div>
            ) : aiResult ? (
              <>
                <div className="text-xs whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto pr-1">
                  {aiResult.reply}
                </div>
                {aiResult.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {aiResult.sources.map((src, sIdx) => (
                      <button
                        key={`${src.url}_${sIdx}`}
                        onClick={() => {
                          if (src.url.startsWith('http')) openExternalUrl(src.url);
                          else onOpenWindow('taskmgr');
                        }}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                          isDark
                            ? 'bg-slate-900/80 border-sky-400/30 text-sky-300 hover:bg-sky-500/20'
                            : 'bg-white border-sky-300 text-sky-700 hover:bg-sky-100'
                        }`}
                        title={src.url}
                      >
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        <span className="font-bold opacity-75">{src.provider}:</span>
                        <span className="truncate max-w-[170px]">{src.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        {/* Empty state: ultra-clean minimal subtle footer + quick command hints */}
        {!query.trim() ? (
          <div
            className={`px-4 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono ${
              isDark ? 'border-white/[0.07] bg-white/[0.02] text-zinc-400' : 'border-zinc-900/[0.07] bg-black/[0.02] text-zinc-500'
            }`}
          >
            <span>1250 * 0.85 · 100 USD to EUR · /ai вопрос · Очистить ОЗУ</span>
            <span>Alt+Space / ESC</span>
          </div>
        ) : (
          <>
            {/* Live Filtered Results */}
            <div
              className={`max-h-[58vh] overflow-y-auto border-t p-2 space-y-2.5 ${
                isDark ? 'border-white/[0.08]' : 'border-zinc-900/[0.08]'
              }`}
            >
              {sections.map((sec) => (
                <div key={sec.group} className="space-y-1">
                  <div className="px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-[0.14em] opacity-55">
                    {sec.group}
                  </div>
                  {sec.items.map(({ item, flatIdx }) => {
                    const active = flatIdx === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        onClick={() => {
                          if (!item.keepOpen) onClose();
                          item.run();
                        }}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition cursor-pointer ${
                          active
                            ? 'bg-[var(--luma-accent)] text-white shadow-sm'
                            : isDark
                            ? 'hover:bg-white/[0.06]'
                            : 'hover:bg-black/[0.04]'
                        }`}
                      >
                        <div
                          className={`relative w-8 h-8 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ${
                            active ? 'bg-white/20 text-white' : isDark ? 'bg-white/[0.07]' : 'bg-black/[0.06]'
                          }`}
                        >
                          <span className="flex items-center justify-center">{item.icon}</span>
                          {item.iconUrl && (
                            <img
                              src={item.iconUrl}
                              alt=""
                              className="absolute inset-0 m-auto w-5 h-5 object-contain rounded-[3px]"
                              onLoad={(e) => {
                                const prev = e.currentTarget.previousElementSibling as HTMLElement | null;
                                if (prev) prev.style.opacity = '0';
                              }}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold truncate">{item.title}</div>
                          <div className={`text-[11px] truncate ${active ? 'text-white/80' : 'opacity-60'}`}>
                            {item.subtitle}
                          </div>
                        </div>
                        {item.badge && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase shrink-0 ${
                              active ? 'bg-white/20 text-white' : isDark ? 'bg-white/10 text-zinc-300' : 'bg-black/10 text-zinc-700'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                        {active && <CornerDownLeft className="w-3.5 h-3.5 shrink-0 opacity-85" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div
              className={`px-4 py-2 border-t flex items-center justify-between text-[10px] font-mono ${
                isDark ? 'border-white/[0.07] bg-white/[0.02] text-zinc-400' : 'border-zinc-900/[0.07] bg-black/[0.02] text-zinc-500'
              }`}
            >
              <span>↑↓ выбор · Enter — выполнить</span>
              <span>Найдено: {orderedFlat.length}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
