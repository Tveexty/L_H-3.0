import type { AudioTrack, BroadcastConfig } from './LumaBroadcastStudioWindow';

type Progress = { id: string; frames: number; time: number; name: string; error?: string };
async function post(action: string, body: BodyInit, timeout = 60000): Promise<Progress> {
  const r = await fetch('/api/kernel/creative/' + action, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(timeout),
  });
  const result = await r.json().catch(() => null);
  if (!r.ok || !result) throw Error(result?.error || 'Нет ответа от ядра Creative Studio');
  return result;
}
export async function openOutput(config: object) {
  const { id } = await post('open', JSON.stringify(config));
  let seq = 0;
  return {
    async send(blob: Blob, kind = 'data') {
      for (let start = 0; start < blob.size; start += 1024 * 1024) {
        await post(kind + '?id=' + id + '&seq=' + seq++, blob.slice(start, start + 1024 * 1024));
      }
    },
    status: () => post('status?id=' + id, ''),
    finish: () => post('finish?id=' + id, '', 95000),
    cancel: () => post('cancel?id=' + id, '').catch(() => {}),
  };
}

type Inputs = { mic: MediaStream | null; desktop: MediaStream | null };
export function programMix(canvas: HTMLCanvasElement, fps: number) {
  const ac = new AudioContext({ sampleRate: 48000 });
  const dest = ac.createMediaStreamDestination();
  // Keep the audio clock running even before the first input is connected.
  const silence = ac.createConstantSource();
  silence.offset.value = 0;
  silence.connect(dest);
  silence.start();
  const video = canvas.captureStream(Math.min(60, fps));
  video.addTrack(dest.stream.getAudioTracks()[0]);
  const sources = new Map<
    string,
    { track: MediaStreamTrack; node: MediaStreamAudioSourceNode; gain: GainNode; delay: DelayNode }
  >();
  return {
    stream: video,
    update(inputs: Inputs, controls: AudioTrack[]) {
      for (const key of ['mic', 'desktop'] as const) {
        const track = inputs[key]?.getAudioTracks().find((t) => t.readyState === 'live');
        let chain = sources.get(key);
        if (chain && chain.track !== track) {
          chain.node.disconnect();
          chain.delay.disconnect();
          chain.gain.disconnect();
          sources.delete(key);
          chain = undefined;
        }
        if (!track) continue;
        if (!chain) {
          const node = ac.createMediaStreamSource(new MediaStream([track]));
          const gain = ac.createGain(),
            delay = ac.createDelay(5);
          node.connect(gain).connect(delay).connect(dest);
          chain = { track, node, gain, delay };
          sources.set(key, chain);
        }
        const c = controls.find((t) => t.kind === key);
        chain.gain.gain.setTargetAtTime(!c || c.muted ? 0 : c.volume / 100, ac.currentTime, 0.01);
        chain.delay.delayTime.value = Math.min(5, Math.max(0, (c?.syncOffsetMs || 0) / 1000));
      }
    },
    resume: () => ac.resume(),
    close() {
      video.getTracks().forEach((t) => t.stop());
      void ac.close();
    },
  };
}

export async function beginProgram(
  canvas: HTMLCanvasElement,
  config: BroadcastConfig,
  kind: 'record' | 'stream',
  inputs: Inputs,
  controls: AudioTrack[],
  events: {
    progress: (frames: number, kbps: number, bytes: number) => void;
    completed: (file: string, error?: string) => void;
  },
) {
  const mix = programMix(canvas, config.fps);
  let job: Awaited<ReturnType<typeof openOutput>> | undefined;
  try {
    mix.update(inputs, controls);
    await mix.resume();
    const mime = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus'].find((v) =>
      MediaRecorder.isTypeSupported(v),
    );
    if (!mime) throw Error('Нужна поддержка WebM и Opus в WebView2');
    const bitrate =
      kind === 'record' && config.output_mode === 'advanced' ? config.rec_bitrate_kbps : config.video_bitrate_kbps;
    const recorder = new MediaRecorder(mix.stream, {
      mimeType: mime,
      videoBitsPerSecond: bitrate * 1000,
      audioBitsPerSecond: Math.max(96, config.audio_bitrate_kbps) * 1000,
    });
    const output = (job = await openOutput({
      ...config,
      kind,
      video_bitrate_kbps: bitrate,
      fps: Math.min(60, config.fps),
      video_codec:
        kind === 'record' && config.rec_video_codec !== 'same_as_stream' ? config.rec_video_codec : config.video_codec,
    }));
    let chain = Promise.resolve(),
      queued = 0,
      bytes = 0,
      rate = 0,
      previous = performance.now(),
      lastAdvance = previous,
      frames = 0;
    let stopping = false,
      busy = false,
      problem = '';
    let poll = 0;
    function stop(error = '') {
      if (error) problem = error;
      if (stopping) return;
      stopping = true;
      clearInterval(poll);
      if (recorder.state !== 'inactive') recorder.stop();
    }
    recorder.ondataavailable = ({ data }) => {
      if (!data.size || problem) return;
      queued += data.size;
      if (queued > 24 * 1024 * 1024) {
        stop('Очередь вывода переполнена. Уменьшите битрейт или разрешение.');
        return;
      }
      const now = performance.now();
      rate = Math.round((data.size * 8) / Math.max(1, now - previous));
      previous = now;
      chain = chain
        .then(async () => {
          if (problem) return;
          await output.send(data);
          bytes += data.size;
          queued -= data.size;
        })
        .catch((e) => stop(String(e.message)));
    };
    recorder.onerror = () => stop('WebView2 прервал захват сцены');
    recorder.onstop = async () => {
      stopping = true;
      clearInterval(poll);
      mix.close();
      await chain;
      try {
        if (problem) throw Error(problem);
        const result = await output.finish();
        events.completed(result.name);
      } catch (e) {
        await output.cancel();
        events.completed('', String((e as Error).message));
      }
    };
    recorder.start(500);
    poll = window.setInterval(async () => {
      if (busy || stopping) return;
      busy = true;
      try {
        const p = await output.status();
        if (stopping) return;
        if (p.frames > frames || recorder.state === 'paused') lastAdvance = performance.now();
        if (performance.now() - lastAdvance > 30000) {
          stop('Нет вывода FFmpeg более 30 с. Проверьте сервер и кодек.');
          return;
        }
        frames = p.frames;
        events.progress(p.time > 0 ? frames : 0, rate, bytes);
      } catch (e) {
        if (!stopping) stop((e as Error).message);
      } finally {
        busy = false;
      }
    }, 1000);
    return { recorder, stop, update: mix.update };
  } catch (e) {
    mix.close();
    await job?.cancel();
    throw e;
  }
}
