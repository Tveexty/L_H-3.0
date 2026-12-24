import type { SelfieSegmentation } from '@mediapipe/selfie_segmentation';
import {
  playProceduralAudio,
  speedCurveMultiplier,
  type VideoClip,
  type AudioTrackItem,
  type VoiceFilterKind,
} from './cutStudioData';

export function mediaTime(c: VideoClip, t: number) {
  const ratio = Math.max(0, Math.min(1, (t - c.startSec) / c.durationSec));
  const p = c.reverse ? 1 - ratio : ratio;
  return (c.sourceStart || 0) + p * c.durationSec * c.speed * speedCurveMultiplier(c.speedCurve, p);
}

type SoundSettings = { noise: boolean; speech: boolean; filter: VoiceFilterKind };
export async function mixTimeline(
  clips: VideoClip[],
  tracks: AudioTrackItem[],
  seconds: number,
  settings: SoundSettings,
  speech = false,
) {
  const hz = speech ? 16000 : 48000;
  if (seconds > 900) throw Error('Разделите проект на части до 15 минут для обработки звука');
  const ctx = new OfflineAudioContext(speech ? 1 : 2, Math.ceil(seconds * hz), hz);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.connect(ctx.destination);
  let master: AudioNode = limiter;
  if (settings.speech) {
    const eq = ctx.createBiquadFilter();
    eq.type = 'peaking';
    eq.frequency.value = 2400;
    eq.gain.value = 4;
    eq.connect(master);
    master = eq;
  }
  if (settings.noise) {
    const eq = ctx.createBiquadFilter();
    eq.type = 'highpass';
    eq.frequency.value = 100;
    eq.connect(master);
    master = eq;
  }
  const cache = new Map<string, AudioBuffer>();
  async function decode(url: string, name: string) {
    const hit = cache.get(url);
    if (hit) return hit;
    try {
      const r = await fetch(url);
      if (!r.ok) throw Error();
      const audio = await ctx.decodeAudioData(await r.arrayBuffer());
      cache.set(url, audio);
      return audio;
    } catch {
      throw Error('Не удалось прочитать звук «' + name + '». Для немого видео отключите звук клипа.');
    }
  }
  for (const c of clips) {
    if (c.kind !== 'video' || !c.srcUrl || c.muted) continue;
    const audio = await decode(c.srcUrl, c.name);
    const src = ctx.createBufferSource();
    const buffer = ctx.createBuffer(
      Math.min(2, audio.numberOfChannels),
      Math.max(1, Math.ceil(c.durationSec * hz)),
      hz,
    );
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const channel = buffer.getChannelData(ch),
        original = audio.getChannelData(ch);
      for (let i = 0; i < channel.length; i++) {
        const p = mediaTime(c, c.startSec + i / hz) * hz;
        const a = Math.floor(p),
          weight = p - a;
        channel[i] = (original[a] || 0) * (1 - weight) + (original[a + 1] || 0) * weight;
      }
    }
    src.buffer = buffer;
    src.connect(master);
    src.start(c.startSec);
  }
  for (const tr of tracks) {
    if (!tr.volume || tr.startSec >= seconds) continue;
    const gain = ctx.createGain();
    gain.gain.value = tr.volume / 100;
    gain.gain.setValueAtTime(0, tr.startSec + tr.durationSec);
    gain.connect(master);
    if (tr.url) {
      const src = ctx.createBufferSource();
      src.buffer = await decode(tr.url, tr.name);
      if (tr.kind === 'voiceover') {
        const f = settings.filter;
        src.playbackRate.value = f === 'chipmunk' ? 1.45 : f === 'deep_bass' ? 0.75 : 1;
        if (f === 'echo') {
          const delay = ctx.createDelay();
          delay.delayTime.value = 0.2;
          const wet = ctx.createGain();
          wet.gain.value = 0.35;
          src.connect(delay).connect(wet).connect(gain);
        }
        if (f === 'radio') {
          const eq = ctx.createBiquadFilter();
          eq.type = 'bandpass';
          eq.frequency.value = 1400;
          src.connect(eq).connect(gain);
        } else if (f === 'robot') {
          const osc = ctx.createOscillator();
          osc.frequency.value = 55;
          const mod = ctx.createGain();
          mod.gain.value = 0;
          osc.connect(mod.gain);
          osc.start(tr.startSec);
          src.connect(mod).connect(gain);
        } else src.connect(gain);
      } else src.connect(gain);
      src.start(tr.startSec);
    } else if (tr.synthPreset && !speech) {
      for (let t = tr.startSec; t < Math.min(tr.startSec + tr.durationSec, seconds); t += 2.4) {
        playProceduralAudio(tr.synthPreset, settings.filter, { ctx, destination: gain, start: t });
        if (tr.kind !== 'music') break;
      }
    }
  }
  return ctx.startRendering();
}

export function wave(buffer: AudioBuffer) {
  const n = buffer.numberOfChannels,
    rate = buffer.sampleRate;
  const size = buffer.length * n * 2,
    view = new DataView(new ArrayBuffer(size + 44));
  const str = (i: number, text: string) => [...text].forEach((c, k) => view.setUint8(i + k, c.charCodeAt(0)));
  const long = (i: number, x: number) => view.setUint32(i, x, true);
  const short = (i: number, x: number) => view.setUint16(i, x, true);
  str(0, 'RIFF');
  long(4, 36 + size);
  str(8, 'WAVEfmt ');
  long(16, 16);
  short(20, 1);
  short(22, n);
  long(24, rate);
  long(28, rate * n * 2);
  short(32, n * 2);
  short(34, 16);
  str(36, 'data');
  long(40, size);
  for (let ch = 0; ch < n; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++)
      view.setInt16(44 + 2 * (i * n + ch), Math.round(Math.max(-1, Math.min(data[i], 1)) * 32767), true);
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}
export function outputSize(aspect: string, res: string) {
  const h = ({ '720p': 720, '1080p': 1080, '1440p': 1440, '4k': 2160 } as Record<string, number>)[res];
  if (aspect === '9:16') return [h, (h * 16) / 9];
  const [x, y] = aspect.split(':').map(Number);
  return [Math.round((h * x) / y / 2) * 2, h];
}
export function jpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Не удалось обработать кадр'))), 'image/jpeg', 0.96),
  );
}
type Media = HTMLImageElement | HTMLVideoElement;
export async function seek(el: Media, t: number) {
  if (el instanceof HTMLImageElement) {
    if (!el.complete || !el.naturalWidth) await el.decode();
    return;
  }
  if (!Number.isFinite(el.duration)) throw Error('Не удалось определить длительность видео');
  const time = Math.min(t, Math.max(0, el.duration - 0.001));
  if (el.readyState >= 2 && !el.seeking && Math.abs(el.currentTime - time) < 0.00001) return;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => done(true), 12000);
    function done(error = false) {
      clearTimeout(timer);
      el.removeEventListener('seeked', ready);
      el.removeEventListener('error', failed);
      if (error) reject(Error('Не удалось прочитать кадр видео'));
      else resolve();
    }
    const ready = () => done(),
      failed = () => done(true);
    el.addEventListener('seeked', ready);
    el.addEventListener('error', failed);
    el.currentTime = time;
  });
}

let imported: Promise<void> | undefined;
export class PersonMask {
  private model?: SelfieSegmentation;
  private serial = Promise.resolve();
  readonly layers = new Map<string, HTMLCanvasElement>();
  segment(id: string, image: Media) {
    const run = async () => {
      const globals = window as unknown as { SelfieSegmentation: typeof SelfieSegmentation };
      if (!globals.SelfieSegmentation) {
        imported ??= new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/segment/selfie_segmentation.js';
          s.onload = () => resolve();
          s.onerror = () => {
            imported = undefined;
            reject(Error('Не удалось загрузить MediaPipe'));
          };
          document.head.appendChild(s);
        });
        await imported;
      }
      this.model ??= new globals.SelfieSegmentation({ locateFile: (file) => '/segment/' + file });
      this.model.setOptions({ modelSelection: 0 });
      const out = this.layers.get(id) ?? document.createElement('canvas');
      const ctx = out.getContext('2d')!;
      this.model.onResults((result) => {
        out.width = image instanceof HTMLVideoElement ? image.videoWidth : image.naturalWidth;
        out.height = image instanceof HTMLVideoElement ? image.videoHeight : image.naturalHeight;
        ctx.drawImage(result.segmentationMask, 0, 0, out.width, out.height);
        ctx.globalCompositeOperation = 'source-in';
        ctx.drawImage(result.image, 0, 0, out.width, out.height);
        this.layers.set(id, out);
      });
      await this.model.send({ image });
      if (!this.layers.has(id)) throw Error('MediaPipe не вернул маску');
    };
    this.serial = this.serial.catch(() => {}).then(run);
    return this.serial;
  }
  dispose() {
    void this.serial
      .catch(() => {})
      .then(() => this.model?.close())
      .catch(() => {});
    this.layers.clear();
  }
}
