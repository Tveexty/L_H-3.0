import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';

interface DailyWeatherData {
  city: string;
  currentTemp: number;
  feelsLike: number;
  minTemp: number;
  maxTemp: number;
  humidity: number;
  windKmh: number;
  code: number;
  desc: string;
  hourly: { hour: string; temp: number; code: number; precipProb: number }[];
  updatedAt: string;
}

function weatherCodeInfo(code: number): { label: string; kind: 'sun' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm' } {
  if (code === 0) return { label: 'Ясно', kind: 'sun' };
  if (code <= 3) return { label: 'Переменная облачность', kind: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Туман', kind: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Морось', kind: 'drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Дождь', kind: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Снег', kind: 'snow' };
  if (code >= 95) return { label: 'Гроза', kind: 'storm' };
  return { label: 'Облачно', kind: 'cloud' };
}

function WeatherGlyph({ code, className = 'w-4 h-4' }: { code: number; className?: string }) {
  const { kind } = weatherCodeInfo(code);
  switch (kind) {
    case 'sun':
      return <Sun className={`${className} text-amber-400`} />;
    case 'fog':
      return <CloudFog className={`${className} text-slate-300`} />;
    case 'drizzle':
      return <CloudDrizzle className={`${className} text-sky-300`} />;
    case 'rain':
      return <CloudRain className={`${className} text-sky-400`} />;
    case 'snow':
      return <CloudSnow className={`${className} text-cyan-200`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-violet-400`} />;
    default:
      return <Cloud className={`${className} text-slate-300`} />;
  }
}

export interface LumaTaskbarWeatherProps {
  isDark: boolean;
  isVertical: boolean;
  taskbarPosition: 'bottom' | 'top' | 'left' | 'right';
  city?: string;
  lat?: number;
  lon?: number;
  compact?: boolean;
}

type HorizontalAnchor = 'left' | 'center' | 'right';

export const LumaTaskbarWeather: React.FC<LumaTaskbarWeatherProps> = ({
  isDark,
  isVertical,
  taskbarPosition,
  city,
  lat,
  lon,
}) => {
  const [data, setData] = useState<DailyWeatherData>(() => {
    try {
      const raw = localStorage.getItem('luma_taskbar_weather_v1');
      if (raw) return JSON.parse(raw) as DailyWeatherData;
    } catch {
      /* ignore */
    }
    return {
      city: city || 'Москва',
      currentTemp: 14,
      feelsLike: 13,
      minTemp: 9,
      maxTemp: 17,
      humidity: 58,
      windKmh: 12,
      code: 1,
      desc: 'Переменная облачность',
      hourly: [
        { hour: '09:00', temp: 11, code: 1, precipProb: 10 },
        { hour: '12:00', temp: 15, code: 0, precipProb: 5 },
        { hour: '15:00', temp: 17, code: 1, precipProb: 10 },
        { hour: '18:00', temp: 14, code: 2, precipProb: 15 },
        { hour: '21:00', temp: 11, code: 2, precipProb: 20 },
        { hour: '00:00', temp: 9, code: 1, precipProb: 10 },
      ],
      updatedAt: '',
    };
  });
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [customCityInput, setCustomCityInput] = useState('');
  const [hAnchor, setHAnchor] = useState<HorizontalAnchor>('right');
  const [savedCoords, setSavedCoords] = useState<{ name: string; lat: number; lon: number } | null>(() => {
    try {
      const raw = localStorage.getItem('luma_taskbar_weather_city');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  // Pick a pure CSS viewport anchor ('left' | 'center' | 'right') so the popup NEVER clips on any monitor/DPI!
  const detectAnchor = useCallback(() => {
    const btn = btnRef.current;
    const vw = document.documentElement.clientWidth || window.innerWidth || 1280;
    if (!btn) {
      setHAnchor('right');
      return;
    }
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    if (cx < vw * 0.34) {
      setHAnchor('left');
    } else if (cx > vw * 0.66) {
      setHAnchor('right');
    } else {
      setHAnchor('center');
    }
  }, []);

  const fetchWeather = useCallback(
    async (override?: { name: string; lat: number; lon: number }) => {
      const targetLat = override?.lat ?? savedCoords?.lat ?? (lat && lat !== 0 ? lat : 55.7558);
      const targetLon = override?.lon ?? savedCoords?.lon ?? (lon && lon !== 0 ? lon : 37.6173);
      const targetCity = override?.name || savedCoords?.name || city || 'Москва';
      setLoading(true);
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${targetLat}&longitude=${targetLon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
        const r = await fetch(url);
        if (!r.ok) return;
        const d = await r.json();
        const cur = d?.current;
        const daily = d?.daily;
        const hr = d?.hourly;
        if (!cur) return;

        const code = Number(cur.weather_code ?? 0);
        const nowHour = new Date().getHours();
        const hourlyItems: DailyWeatherData['hourly'] = [];
        if (Array.isArray(hr?.time)) {
          for (let i = 0; i < hr.time.length; i += 2) {
            const tStr = String(hr.time[i] || '');
            const hh = tStr.slice(11, 16) || `${String(i).padStart(2, '0')}:00`;
            const hNum = parseInt(hh.slice(0, 2), 10);
            if (!Number.isNaN(hNum) && hNum < nowHour - 1 && hourlyItems.length < 2) continue;
            hourlyItems.push({
              hour: hh,
              temp: Math.round(Number(hr.temperature_2m?.[i] ?? cur.temperature_2m ?? 14)),
              code: Number(hr.weather_code?.[i] ?? code),
              precipProb: Math.round(Number(hr.precipitation_probability?.[i] ?? 0)),
            });
            if (hourlyItems.length >= 8) break;
          }
        }

        const next: DailyWeatherData = {
          city: targetCity,
          currentTemp: Math.round(Number(cur.temperature_2m ?? 14)),
          feelsLike: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 14)),
          minTemp: Math.round(Number(daily?.temperature_2m_min?.[0] ?? cur.temperature_2m ?? 10)),
          maxTemp: Math.round(Number(daily?.temperature_2m_max?.[0] ?? cur.temperature_2m ?? 18)),
          humidity: Math.round(Number(cur.relative_humidity_2m ?? 55)),
          windKmh: Math.round(Number(cur.wind_speed_10m ?? 10)),
          code,
          desc: weatherCodeInfo(code).label,
          hourly: hourlyItems.length > 0 ? hourlyItems : data.hourly,
          updatedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        };
        setData(next);
        try {
          localStorage.setItem('luma_taskbar_weather_v1', JSON.stringify(next));
        } catch {
          /* ignore */
        }
      } catch {
        /* offline */
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [city, lat, lon, savedCoords]
  );

  useEffect(() => {
    void fetchWeather();
    const id = window.setInterval(() => void fetchWeather(), 20 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [fetchWeather]);

  // Double-guard: after mount verify the rendered bounding rect is strictly inside the screen viewport
  useLayoutEffect(() => {
    if (!open || !popRef.current) return;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const rect = popRef.current.getBoundingClientRect();
    if (rect.right > vw - 8 && hAnchor !== 'right') {
      setHAnchor('right');
    } else if (rect.left < 8 && hAnchor !== 'left') {
      setHAnchor('left');
    }
  }, [open, hAnchor]);

  useEffect(() => {
    if (!open) return;
    detectAnchor();
    const onResize = () => detectAnchor();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, detectAnchor]);

  const searchCity = async () => {
    const q = customCityInput.trim();
    if (!q) return;
    setLoading(true);
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=ru&format=json`);
      const d = await r.json();
      const first = d?.results?.[0];
      if (first) {
        const nextC = { name: String(first.name), lat: Number(first.latitude), lon: Number(first.longitude) };
        setSavedCoords(nextC);
        try {
          localStorage.setItem('luma_taskbar_weather_city', JSON.stringify(nextC));
        } catch {
          /* ignore */
        }
        setCustomCityInput('');
        await fetchWeather(nextC);
      }
    } catch {
      /* offline */
    } finally {
      setLoading(false);
    }
  };

  // Pure CSS fixed viewport positioning (identical to Control Center & Start Menu — impossible to clip!)
  const computePopupStyle = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      position: 'fixed',
      width: 'min(376px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: 'calc(100vh - 96px)',
      zIndex: 99999,
      boxSizing: 'border-box',
    };

    if (taskbarPosition === 'left') {
      return { ...base, left: '76px', bottom: '16px' };
    }
    if (taskbarPosition === 'right') {
      return { ...base, right: '76px', bottom: '16px' };
    }

    const verticalPos: React.CSSProperties =
      taskbarPosition === 'top' ? { top: '66px' } : { bottom: '68px' };

    if (hAnchor === 'left') {
      return { ...base, ...verticalPos, left: '16px' };
    }
    if (hAnchor === 'center') {
      return { ...base, ...verticalPos, left: '50%', transform: 'translateX(-50%)' };
    }
    return { ...base, ...verticalPos, right: '16px' };
  };

  const popupEl = open
    ? createPortal(
        <div
          ref={popRef}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }}
          style={computePopupStyle()}
          className={`rounded-3xl border shadow-[0_24px_72px_rgba(0,0,0,0.65)] backdrop-blur-2xl p-4 space-y-3 overflow-y-auto overflow-x-hidden select-none luma-animate-in ${
            isDark
              ? 'bg-[#0d1322]/96 border-white/15 text-zinc-100'
              : 'bg-white/96 border-zinc-200 text-zinc-900'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-extrabold min-w-0">
              <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">{data.city} · Погода на день</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {data.updatedAt && (
                <span className="text-[10px] font-mono opacity-50 mr-0.5">{data.updatedAt}</span>
              )}
              <button
                type="button"
                onClick={() => void fetchWeather()}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                title="Обновить прогноз"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                title="Закрыть"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Current Weather Hero */}
          <div className={`rounded-2xl p-3 border flex items-center justify-between gap-3 ${isDark ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-zinc-50 border-zinc-200'}`}>
            <div className="flex items-center gap-3 min-w-0">
              <WeatherGlyph code={data.code} className="w-11 h-11 shrink-0" />
              <div className="min-w-0">
                <div className="text-3xl font-black leading-none tabular-nums">
                  {data.currentTemp > 0 ? `+${data.currentTemp}` : data.currentTemp}°C
                </div>
                <div className="text-xs opacity-75 mt-1 truncate">{data.desc}</div>
              </div>
            </div>
            <div className="text-right text-[11px] space-y-1 opacity-85 shrink-0">
              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                <Thermometer className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Ощущ. {data.feelsLike}°</span>
              </div>
              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                <Droplets className="w-3 h-3 text-sky-400 shrink-0" />
                <span>{data.humidity}%</span>
              </div>
              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                <Wind className="w-3 h-3 text-teal-400 shrink-0" />
                <span>{data.windKmh} км/ч</span>
              </div>
            </div>
          </div>

          {/* Min / Max Day Strip */}
          <div className={`rounded-xl px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${isDark ? 'bg-white/[0.06]' : 'bg-zinc-100'}`}>
            <span className="truncate">Мин. сегодня: <b>{data.minTemp}°C</b></span>
            <span className="truncate">Макс. сегодня: <b>{data.maxTemp}°C</b></span>
          </div>

          {/* Hourly Forecast Strip (4 clean equal columns) */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1.5">
              Почасовой прогноз на сегодня
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {data.hourly.slice(0, 8).map((h, i) => (
                <div
                  key={`${h.hour}_${i}`}
                  className={`min-w-0 rounded-xl p-1.5 text-center border ${
                    isDark ? 'bg-white/[0.05] border-white/[0.08]' : 'bg-zinc-50 border-zinc-200'
                  }`}
                >
                  <div className="text-[10px] opacity-65 font-mono truncate">{h.hour}</div>
                  <div className="flex justify-center my-1">
                    <WeatherGlyph code={h.code} className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-extrabold tabular-nums">
                    {h.temp > 0 ? `+${h.temp}` : h.temp}°
                  </div>
                  {h.precipProb > 0 && (
                    <div className="text-[9px] text-sky-400 font-mono">{h.precipProb}%</div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Quick City Change */}
          <div className="flex items-center gap-1.5 pt-2 border-t border-white/10">
            <input
              type="text"
              value={customCityInput}
              onChange={(e) => setCustomCityInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void searchCity()}
              placeholder="Сменить город (напр. Кишинёв, Москва)..."
              className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-[11px] border outline-none ${
                isDark ? 'bg-white/[0.06] border-white/10 text-white' : 'bg-zinc-100 border-zinc-200 text-zinc-900'
              }`}
            />
            <button
              type="button"
              onClick={() => void searchCity()}
              className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              OK
            </button>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          detectAnchor();
          setOpen((v) => !v);
        }}
        title={`${data.city}: ${data.currentTemp}°C (${data.desc}) · Днём ${data.minTemp}°..${data.maxTemp}°`}
        className={`flex items-center gap-1.5 rounded-xl border transition cursor-pointer ${
          isVertical ? 'flex-col px-1.5 py-1.5 text-[10px]' : 'px-2.5 py-1 h-9'
        } ${
          open
            ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
            : isDark
            ? 'border-white/10 bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100'
            : 'border-zinc-300/80 bg-white/75 hover:bg-white text-zinc-900'
        }`}
      >
        <WeatherGlyph code={data.code} className="w-4 h-4 shrink-0" />
        <div className={isVertical ? 'text-center leading-tight' : 'text-left leading-tight'}>
          <div className="text-[11.5px] font-extrabold tabular-nums">
            {data.currentTemp > 0 ? `+${data.currentTemp}` : data.currentTemp}°
          </div>
          {!isVertical && (
            <div className="text-[9.5px] opacity-70 truncate max-w-[92px]">
              {data.minTemp}°/{data.maxTemp}° · {data.desc}
            </div>
          )}
        </div>
      </button>

      {popupEl}
    </div>
  );
};
