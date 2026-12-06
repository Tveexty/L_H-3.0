import React from 'react';
import {
  CheckCircle2,
  Cpu,
  Sliders,
  Sparkles,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AudioTrack,
  BroadcastCodecInfo,
  BroadcastConfig,
  StudioSource,
  WindowsMonitorInfo,
} from './LumaBroadcastSettingsModal';

export interface SourceFilterConfig {
  brightness?: number; // 50..180 (default 100)
  contrast?: number; // 50..180 (default 100)
  saturate?: number; // 0..220 (default 100)
  hueRotate?: number; // -180..180 (default 0)
  sepia?: number; // 0..100 (default 0)
  cropLeft?: number; // 0..40 %
  cropRight?: number; // 0..40 %
  cropTop?: number; // 0..40 %
  cropBottom?: number; // 0..40 %
  maskShape?: 'none' | 'rounded' | 'circle';
  scrollSpeedX?: number; // -120..120 px/s
  flipH?: boolean;
  flipV?: boolean;
  rotationDeg?: number; // 0 | 90 | 180 | 270
}

export const LumaBroadcastFiltersModal: React.FC<{
  source: (StudioSource & { filters?: SourceFilterConfig }) | null;
  onClose: () => void;
  onUpdate: (patch: Partial<StudioSource> & { filters?: SourceFilterConfig }) => void;
  isDark: boolean;
}> = ({ source, onClose, onUpdate, isDark }) => {
  if (!source) return null;
  const f: SourceFilterConfig = source.filters || {};
  const setF = (p: Partial<SourceFilterConfig>) => onUpdate({ filters: { ...f, ...p } });

  return (
    <div className="fixed inset-0 z-[960] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden text-xs ${isDark ? 'bg-[#121622] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-zinc-900'}`}>
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="font-black text-sm flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" /> Фильтры источника: {source.name}
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Color Correction */}
          <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] space-y-2.5">
            <div className="font-extrabold text-sky-400 uppercase text-[10.5px]">Цветокоррекция (Color Correction)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label>
                Яркость: {f.brightness ?? 100}%
                <input type="range" min={50} max={180} value={f.brightness ?? 100} onChange={(e) => setF({ brightness: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Контраст: {f.contrast ?? 100}%
                <input type="range" min={50} max={180} value={f.contrast ?? 100} onChange={(e) => setF({ contrast: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Насыщенность: {f.saturate ?? 100}%
                <input type="range" min={0} max={220} value={f.saturate ?? 100} onChange={(e) => setF({ saturate: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Сдвиг оттенка (Hue): {f.hueRotate ?? 0}°
                <input type="range" min={-180} max={180} value={f.hueRotate ?? 0} onChange={(e) => setF({ hueRotate: Number(e.target.value) })} className="w-full accent-sky-500" />
              </label>
              <label>
                Сепия / Тёплый тон: {f.sepia ?? 0}%
                <input type="range" min={0} max={100} value={f.sepia ?? 0} onChange={(e) => setF({ sepia: Number(e.target.value) })} className="w-full accent-amber-500" />
              </label>
              <label>
                Прокрутка текста / слоя (Scroll X): {f.scrollSpeedX ?? 0} px/с
                <input type="range" min={-120} max={120} step={10} value={f.scrollSpeedX ?? 0} onChange={(e) => setF({ scrollSpeedX: Number(e.target.value) })} className="w-full accent-violet-500" />
              </label>
            </div>
          </div>

          {/* Crop / Pad & Mask */}
          <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] space-y-2.5">
            <div className="font-extrabold text-emerald-400 uppercase text-[10.5px]">Обрезка (Crop / Pad) и Маска формы</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label>
                Слева: {f.cropLeft ?? 0}%
                <input type="range" min={0} max={40} value={f.cropLeft ?? 0} onChange={(e) => setF({ cropLeft: Number(e.target.value) })} className="w-full accent-emerald-500" />
              </label>
              <label>
                Справа: {f.cropRight ?? 0}%
                <input type="range" min={0} max={40} value={f.cropRight ?? 0} onChange={(e) => setF({ cropRight: Number(e.target.value) })} className="w-full accent-emerald-500" />
              </label>
              <label>
                Сверху: {f.cropTop ?? 0}%
                <input type="range" min={0} max={40} value={f.cropTop ?? 0} onChange={(e) => setF({ cropTop: Number(e.target.value) })} className="w-full accent-emerald-500" />
              </label>
              <label>
                Снизу: {f.cropBottom ?? 0}%
                <input type="range" min={0} max={40} value={f.cropBottom ?? 0} onChange={(e) => setF({ cropBottom: Number(e.target.value) })} className="w-full accent-emerald-500" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="opacity-70">Маска (для камеры / PiP):</span>
              {(
                [
                  ['none', 'Прямоугольник'],
                  ['rounded', 'Скруглённая'],
                  ['circle', 'Круглая (Овал)'],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setF({ maskShape: m })}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    (f.maskShape || 'none') === m ? 'bg-emerald-500 text-white' : 'bg-white/10'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Chroma Key */}
          <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] space-y-2">
            <label className="flex items-center justify-between font-bold cursor-pointer">
              <span className="text-emerald-400">Хромакей (Chroma Key — удаление фона)</span>
              <input type="checkbox" checked={Boolean(source.chromaKey)} onChange={(e) => onUpdate({ chromaKey: e.target.checked })} className="accent-emerald-500" />
            </label>
            {source.chromaKey && (
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-2">
                  <span>Ключевой цвет:</span>
                  <input type="color" value={source.chromaColor || '#00ff00'} onChange={(e) => onUpdate({ chromaColor: e.target.value })} />
                </label>
                <label className="flex-1 min-w-[160px]">
                  Сходство: {source.chromaSimilarity ?? 72}
                  <input type="range" min={15} max={160} value={source.chromaSimilarity ?? 72} onChange={(e) => onUpdate({ chromaSimilarity: Number(e.target.value) })} className="w-full accent-emerald-500" />
                </label>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-white/10 flex justify-between">
          <button
            type="button"
            onClick={() =>
              onUpdate({
                chromaKey: false,
                filters: { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, sepia: 0, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0, maskShape: 'none', scrollSpeedX: 0, flipH: false, flipV: false, rotationDeg: 0 },
              })
            }
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold cursor-pointer"
          >
            Сбросить фильтры
          </button>
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-xl bg-sky-500 text-white font-extrabold cursor-pointer">
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};

export const LumaBroadcastAdvancedAudioModal: React.FC<{
  open: boolean;
  onClose: () => void;
  audioTracks: AudioTrack[];
  setAudioTracks: React.Dispatch<React.SetStateAction<AudioTrack[]>>;
  isDark: boolean;
}> = ({ open, onClose, audioTracks, setAudioTracks, isDark }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[960] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`w-full max-w-4xl rounded-2xl border shadow-2xl overflow-hidden text-xs ${isDark ? 'bg-[#121622] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-zinc-900'}`}>
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="font-black text-sm flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-emerald-400" /> Расширенные свойства аудио (OBS Audio Matrix)
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[10.5px] opacity-65">
                <th className="py-2 pr-3">Источник</th>
                <th className="py-2 pr-3">Громкость (%)</th>
                <th className="py-2 pr-3">Смещение (мс)</th>
                <th className="py-2 pr-3">Прослушивание</th>
                <th className="py-2">Дорожки вывода (1–6)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {audioTracks.map((tr) => (
                <tr key={tr.id}>
                  <td className="py-2.5 pr-3 font-bold">{tr.name}</td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={tr.volume}
                      onChange={(e) =>
                        setAudioTracks((prev) => prev.map((x) => (x.id === tr.id ? { ...x, volume: Number(e.target.value) } : x)))
                      }
                      className="w-20 px-2 py-1 rounded-lg bg-black/30 border border-white/15 font-mono"
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={-500}
                      max={2000}
                      step={10}
                      value={tr.syncOffsetMs}
                      onChange={(e) =>
                        setAudioTracks((prev) => prev.map((x) => (x.id === tr.id ? { ...x, syncOffsetMs: Number(e.target.value) } : x)))
                      }
                      className="w-24 px-2 py-1 rounded-lg bg-black/30 border border-white/15 font-mono"
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={tr.monitor}
                      onChange={(e) =>
                        setAudioTracks((prev) =>
                          prev.map((x) =>
                            x.id === tr.id ? { ...x, monitor: e.target.value as AudioTrack['monitor'] } : x
                          )
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-zinc-900 border border-white/15 text-white"
                    >
                      <option value="off">Прослушивание выкл.</option>
                      <option value="monitor_only">Только прослушивание</option>
                      <option value="monitor_and_output">Прослушивание и вывод</option>
                    </select>
                  </td>
                  <td className="py-2.5">
                    <div className="flex gap-1">
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setAudioTracks((prev) =>
                              prev.map((x) => {
                                if (x.id !== tr.id) return x;
                                const next = [...x.tracks] as [boolean, boolean, boolean, boolean, boolean, boolean];
                                next[i] = !next[i];
                                return { ...x, tracks: next };
                              })
                            )
                          }
                          className={`w-6 h-6 rounded-md font-mono font-bold cursor-pointer ${
                            tr.tracks[i] ? 'bg-sky-500 text-white' : 'bg-white/10 opacity-45'
                          }`}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-white/10 flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-xl bg-sky-500 text-white font-extrabold cursor-pointer">
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
};

export const LumaBroadcastAutoWizardModal: React.FC<{
  open: boolean;
  onClose: () => void;
  gpuName: string;
  ramTotalGb: number;
  monitors: WindowsMonitorInfo[];
  codecs: BroadcastCodecInfo[];
  onApplyPreset: (patch: Partial<BroadcastConfig>, summary: string) => void;
  isDark: boolean;
}> = ({ open, onClose, gpuName, ramTotalGb, monitors, codecs, onApplyPreset, isDark }) => {
  if (!open) return null;
  const mon = monitors.find((m) => m.primary) || monitors[0];
  const w = mon?.width || 1920;
  const h = mon?.height || 1080;
  const bestHw =
    codecs.find((c) => c.kind === 'video' && c.hardware && c.available)?.id ||
    (gpuName.toLowerCase().includes('nvidia') ? 'h264_nvenc' : gpuName.toLowerCase().includes('amd') ? 'h264_amf' : 'libx264');

  const applyMode = (mode: 'stream' | 'record' | 'low_pc') => {
    if (mode === 'stream') {
      onApplyPreset(
        {
          base_width: w,
          base_height: h,
          width: Math.min(1920, w),
          height: Math.min(1080, h),
          fps: 60,
          video_codec: bestHw,
          rate_control: 'CBR',
          video_bitrate_kbps: 6000,
          audio_bitrate_kbps: 160,
          preset: 'p5',
          keyframe_sec: 2,
        },
        `Оптимальный профиль для стрима: ${Math.min(1920, w)}×${Math.min(1080, h)} @ 60 FPS · ${bestHw.toUpperCase()} · 6000 kbps CBR`
      );
    } else if (mode === 'record') {
      onApplyPreset(
        {
          base_width: w,
          base_height: h,
          width: w,
          height: h,
          fps: 60,
          video_codec: bestHw,
          container: 'mkv',
          rate_control: 'CQP',
          rec_bitrate_kbps: 28000,
          video_bitrate_kbps: 24000,
          preset: 'p6',
          audio_bitrate_kbps: 320,
        },
        `Студийный профиль записи: ${w}×${h} @ 60 FPS · MKV · ${bestHw.toUpperCase()} · 28 Mbps`
      );
    } else {
      onApplyPreset(
        {
          base_width: w,
          base_height: h,
          width: 1280,
          height: 720,
          fps: 30,
          video_codec: bestHw,
          rate_control: 'CBR',
          video_bitrate_kbps: 3500,
          preset: 'p3',
        },
        `Лёгкий профиль (минимум нагрузки): 1280×720 @ 30 FPS · 3500 kbps`
      );
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[960] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden text-xs ${isDark ? 'bg-[#121622] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-zinc-900'}`}>
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div className="font-black text-sm flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-amber-400" /> Мастер автоматической настройки (OBS Auto-Config)
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-center gap-3 font-mono text-[11px]">
            <Cpu className="w-5 h-5 text-sky-400 shrink-0" />
            <div>
              <div>Оборудование: <b>{gpuName || 'Авто GPU'}</b> · RAM {ramTotalGb.toFixed(0)} ГБ · Экран {w}×{h}</div>
              <div className="opacity-70">Рекомендованный кодировщик: <b className="text-emerald-400">{bestHw.toUpperCase()}</b></div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => applyMode('stream')}
            className="w-full p-3.5 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-left cursor-pointer transition"
          >
            <div className="font-extrabold text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-sky-400" /> Оптимизировать для трансляций (Twitch / YouTube / VK)
            </div>
            <div className="opacity-75 mt-0.5">Full HD 1080p @ 60 FPS · CBR 6000 kbps · Keyframe 2с · {bestHw.toUpperCase()}</div>
          </button>

          <button
            type="button"
            onClick={() => applyMode('record')}
            className="w-full p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-left cursor-pointer transition"
          >
            <div className="font-extrabold text-sm flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-400" /> Оптимизировать только для записи видео (Высокое качество)
            </div>
            <div className="opacity-75 mt-0.5">Нативное {w}×{h} @ 60 FPS · MKV · CQP / 28 Mbps · 320 kbps аудио</div>
          </button>

          <button
            type="button"
            onClick={() => applyMode('low_pc')}
            className="w-full p-3.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/10 text-left cursor-pointer transition"
          >
            <div className="font-extrabold text-sm">Режим минимальной нагрузки (Слабый ПК / Ноутбук)</div>
            <div className="opacity-75 mt-0.5">720p @ 30 FPS · 3500 kbps · Быстрый пресет P3</div>
          </button>
        </div>
      </div>
    </div>
  );
};
