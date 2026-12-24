import type { VideoClip, AudioTrackItem, TextOverlay, StickerOverlay, BrushStroke } from './cutStudioData';
import { ASPECT_RATIOS, LUT_PRESETS } from './cutStudioData';

type Project = {
  clips: VideoClip[];
  audioTracks: AudioTrackItem[];
  texts: TextOverlay[];
  stickers: StickerOverlay[];
  brushStrokes: BrushStroke[];
  aspect: (typeof ASPECT_RATIOS)[number]['id'];
  lutId: string;
  beatMarkers: number[];
  chapterMarkers: { id: string; sec: number; label: string }[];
  settings: Record<string, number | string | boolean>;
};
const limit = 128 * 1024 * 1024;
const mediaType = /^data:(?:image|video|audio)\/[a-z0-9.+-]+(?:;codecs=[a-z0-9.,-]+)?;base64,/i;
const invalid = 'Файл проекта повреждён или не содержит исходные материалы';
export async function packProject(input: Project) {
  const assets: string[] = [];
  const refs = new Map<string, string>();
  let size = 0;
  async function pack(url?: string) {
    if (!url) return;
    if (refs.has(url)) return refs.get(url);
    if (!url.startsWith('blob:') && !url.startsWith('/api/kernel/broadcast/file?name=') && !mediaType.test(url))
      throw Error(invalid);
    const r = await fetch(url);
    if (!r.ok) throw Error(invalid);
    if (size + Number(r.headers.get('Content-Length')) > limit) throw Error('Лимит вложений проекта — 128 МБ');
    const blob = await r.blob();
    size += blob.size;
    if (size > limit) throw Error('Лимит вложений проекта — 128 МБ');
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(Error(invalid));
      reader.readAsDataURL(blob);
    });
    if (!mediaType.test(data)) throw Error('Не удалось определить формат вложения');
    const id = 'media:' + assets.length;
    refs.set(url, id);
    assets.push(data);
    return id;
  }
  const project = structuredClone(input);
  for (const c of project.clips) c.srcUrl = await pack(c.srcUrl);
  for (const tr of project.audioTracks) tr.url = await pack(tr.url);
  return new Blob([JSON.stringify({ ...project, assets })], { type: 'application/json' });
}

export async function readProject(file: File) {
  if (file.size > 180 * 1024 * 1024) throw Error('Файл проекта слишком большой');
  const p = JSON.parse(await file.text()) as Project & { assets: string[] };
  p.assets ??= [];
  p.audioTracks ??= [];
  p.stickers ??= [];
  p.brushStrokes ??= [];
  p.beatMarkers ??= [];
  p.chapterMarkers ??= [];
  p.settings ??= {};
  if (
    !Array.isArray(p.assets) ||
    !ASPECT_RATIOS.some((a) => a.id === p.aspect) ||
    !LUT_PRESETS.some((l) => l.id === p.lutId)
  )
    throw Error(invalid);
  for (const group of [p.clips, p.audioTracks, p.texts, p.stickers]) {
    if (
      !Array.isArray(group) ||
      group.length > 5000 ||
      group.some(
        (x) =>
          !x ||
          typeof x.id !== 'string' ||
          !Number.isFinite(x.startSec) ||
          x.startSec < 0 ||
          !Number.isFinite(x.durationSec) ||
          x.durationSec <= 0 ||
          x.durationSec > 86400,
      )
    )
      throw Error(invalid);
  }
  if (
    !Array.isArray(p.brushStrokes) ||
    !Array.isArray(p.beatMarkers) ||
    !Array.isArray(p.chapterMarkers) ||
    p.brushStrokes.some((s) => !Array.isArray(s.points)) ||
    p.texts.some((t) => typeof t.text !== 'string') ||
    p.clips.some((c) => !Number.isFinite(c.speed) || c.speed <= 0 || (c.keyframes && !Array.isArray(c.keyframes)))
  )
    throw Error(invalid);
  const urls = new Map<string, string>();
  const elements: Record<string, HTMLImageElement | HTMLVideoElement> = Object.create(null);
  async function unpack(id: string) {
    if (urls.has(id)) return urls.get(id)!;
    const data = /^media:\d+$/.test(id) ? p.assets[Number(id.slice(6))] : id;
    if (typeof data !== 'string' || !mediaType.test(data)) throw Error(invalid);
    const url = URL.createObjectURL(await (await fetch(data)).blob());
    urls.set(id, url);
    return url;
  }
  try {
    for (const c of p.clips) {
      if (!c.srcUrl && !['video', 'image', 'freeze'].includes(c.kind)) continue;
      if (!c.srcUrl || elements[c.id]) throw Error(invalid);
      c.srcUrl = await unpack(c.srcUrl);
      if (c.kind === 'video') {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(Error(invalid));
          video.src = c.srcUrl!;
        });
        elements[c.id] = video;
      } else {
        const img = new Image();
        img.src = c.srcUrl;
        await img.decode();
        elements[c.id] = img;
      }
    }
    for (const tr of p.audioTracks) if (tr.url) tr.url = await unpack(tr.url);
    return { p, elements, urls: new Set(urls.values()) };
  } catch (err) {
    urls.forEach((url) => URL.revokeObjectURL(url));
    throw err;
  }
}
