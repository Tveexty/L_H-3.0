import type { CustomUserWidgetSpec } from '../components/LumaCustomWidgetBuilder';

export const metrics = {
  time: 'Часы',
  date: 'Дата',
  day: 'Прошло дня',
  cpu: 'Процессор',
  ram: 'Память',
  gpu: 'Видеокарта',
  battery: 'Батарея',
  countdown: 'До события',
};
export const palettes = {
  violet: ['Лаванда', '#d8b4fe', '#463377', '#16132e'],
  ocean: ['Океан', '#7dd3fc', '#164e84', '#071a31'],
  mint: ['Мята', '#5eead4', '#115e59', '#081d24'],
  sunset: ['Закат', '#fed7aa', '#9a391b', '#351931'],
  rose: ['Роза', '#f9a8d4', '#882955', '#30162e'],
  graphite: ['Графит', '#e2e8f0', '#374151', '#101421'],
} as const;
export type Metric = keyof typeof metrics;
export type Palette = keyof typeof palettes;
export type Recipe = {
  title: string;
  metrics: Metric[];
  palette: Palette;
  wide: boolean;
  seconds: boolean;
  deadline: string;
};
export const newYear = () => String(new Date().getFullYear() + 1) + '-01-01';
export const defaultRecipe = (): Recipe => ({
  title: 'Мой день',
  metrics: ['time', 'date', 'day'],
  palette: 'violet',
  wide: false,
  seconds: false,
  deadline: newYear(),
});
const matches: Record<Metric, RegExp> = {
  time: /час[ыаов]|врем[яе]|clock|time(?!r)/i,
  date: /дат[аыуо]|день недели|календар|date/i,
  day: /прогресс дня|остаток дня|прошло дня|day progress/i,
  cpu: /cpu|процессор|цпу?(?![а-яё])/i,
  ram: /ram|памят|озу/i,
  gpu: /gpu|видеокарт|графическ/i,
  battery: /battery|батаре|заряд|аккумулятор/i,
  countdown: /отсч[её]т|нов[а-я]* год|до события|countdown|дней до|до \d/i,
};
export function dateFromPrompt(text: string) {
  const date = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/)?.[0];
  const local = text.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d\d)\b/);
  const value = date || (local && [local[3], local[2].padStart(2, '0'), local[1].padStart(2, '0')].join('-'));
  if (!value) return newYear();
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) throw Error('Проверьте дату события.');
  return value;
}

export function parseRecipe(text: string): Recipe {
  const keys = (Object.keys(matches) as Metric[])
    .filter((key) => matches[key].test(text))
    .sort((a, b) => text.search(matches[a]) - text.search(matches[b]))
    .slice(0, 4);
  if (!keys.length) throw Error('Укажите показатель, например «часы», «память» или «отсчёт до 01.01.2027».');
  const palette: Palette = /фиолет|лилов|лаванд|violet/i.test(text)
    ? 'violet'
    : /син[иьяею]|голуб|океан|blue/i.test(text)
      ? 'ocean'
      : /зел[её]н|мятн|бирюз|mint|green/i.test(text)
        ? 'mint'
        : /оранж|закат|персик|orange/i.test(text)
          ? 'sunset'
          : /розов|малин|pink/i.test(text)
            ? 'rose'
            : /графит|черн|чёрн|серый|black/i.test(text)
              ? 'graphite'
              : 'violet';
  const customTitle = text.match(/[«"“]([^»"”]{1,36})[»"”]/)?.[1];
  return {
    title:
      customTitle ||
      (/нов[а-я]* год/i.test(text)
        ? 'До Нового года'
        : keys.some((k) => ['gpu', 'ram', 'cpu'].includes(k))
          ? 'Система'
          : keys.length === 1
            ? metrics[keys[0]]
            : 'Мой день'),
    metrics: keys,
    palette,
    wide: /широк|wide/i.test(text),
    seconds: /секунд|seconds/i.test(text) && !/без секунд/i.test(text),
    deadline: dateFromPrompt(text),
  };
}

export function isRecipe(value: unknown): value is Recipe {
  const v = value as Recipe;
  return (
    !!v &&
    typeof v.title === 'string' &&
    !!v.title.trim() &&
    v.title.length <= 72 &&
    typeof v.palette === 'string' &&
    Object.hasOwn(palettes, v.palette) &&
    Array.isArray(v.metrics) &&
    v.metrics.length >= 1 &&
    v.metrics.length <= 4 &&
    new Set(v.metrics).size === v.metrics.length &&
    v.metrics.every((k) => typeof k === 'string' && Object.hasOwn(metrics, k)) &&
    typeof v.seconds === 'boolean' &&
    typeof v.wide === 'boolean' &&
    typeof v.deadline === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(v.deadline) &&
    Number.isFinite(Date.parse(v.deadline)) &&
    new Date(v.deadline).toISOString().slice(0, 10) === v.deadline
  );
}
export function widgetSpec(r: Recipe, id?: string): CustomUserWidgetSpec {
  return {
    id: id || 'studio_' + Date.now(),
    title: r.title.trim(),
    w: r.wide ? 3 : 2,
    h: r.metrics.length > 2 ? 2 : 1,
    bgOpacity: 100,
    bgBlur: 0,
    accentColor: palettes[r.palette][1],
    borderRadius: 22,
    scriptCode: '',
    dataSource: 'static',
    clickActionType: 'none',
    studio: {
      title: r.title.trim(),
      metrics: [...r.metrics],
      palette: r.palette,
      wide: r.wide,
      seconds: r.seconds,
      deadline: r.deadline,
    },
  };
}
