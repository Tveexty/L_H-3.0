import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ISLAND_V2_CONFIG,
  type IslandAlarmState,
  type IslandCallState,
  type IslandDownloadItem,
  type IslandLyricsState,
  type IslandMediaSnapshot,
  type IslandNotificationItem,
  type IslandStopwatchState,
  type IslandSystemEventItem,
  type IslandTelemetryMini,
  type IslandTimerState,
  type IslandV2Config,
} from './types';

// ==================== LUMA OS BETA H26.12.2: MODULAR ISLAND DATA PROVIDERS ====================
// Aggregates live Go/Win32 backend providers + local high-precision engines:
// - ConfigProvider (persisted via /api/kernel/island/v2/config + localStorage mirror)
// - MediaProvider (GSMTC + album thumbnail + dominant color + audio outputs)
// - LyricsService (live lrclib.net synced LRC auto-fetched per track)
// - NotificationProvider & CallProvider (Windows toasts + Inline Reply + Incoming Calls)
// - SystemEventsProvider (real hardware/OS events + instant local Luma hooks)
// - Timer / Stopwatch / Alarm engine (with WebAudio chime on timer/alarm completion!)

const LOCAL_CFG_KEY = 'luma_dynamic_island_v2_cfg_h26122';

function playCompletionChime(urgent = false) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = urgent ? [880, 1174.66, 880, 1318.51] : [659.25, 880, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, notes.length * 180 + 400);
  } catch {
    // ignore WebAudio autoplay restrictions
  }
}

export interface IslandExternalProps {
  volume?: number;
  isMuted?: boolean;
  dndEnabled?: boolean;
  weatherTempC?: number;
  weatherDesc?: string;
  city?: string;
}

export function useIslandProviders(ext: IslandExternalProps) {
  const [config, setConfigState] = useState<IslandV2Config>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_CFG_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        return { ...DEFAULT_ISLAND_V2_CONFIG, ...saved };
      }
    } catch {
      // ignore
    }
    return DEFAULT_ISLAND_V2_CONFIG;
  });

  const [media, setMedia] = useState<IslandMediaSnapshot>({
    available: false,
    is_playing: false,
    title: '',
    artist: '',
    source_app: '',
    position_sec: 0,
    duration_sec: 0,
    dominant_hex: '#38bdf8',
  });
  const [simMediaActive, setSimMediaActive] = useState(false);

  const [lyrics, setLyrics] = useState<IslandLyricsState>({
    loading: false,
    synced: false,
    track: '',
    artist: '',
    lines: [],
  });

  const [notifications, setNotifications] = useState<IslandNotificationItem[]>([]);
  const [call, setCall] = useState<IslandCallState>({ active: false });
  const [downloads, setDownloads] = useState<IslandDownloadItem[]>([]);
  const [activeEvent, setActiveEvent] = useState<IslandSystemEventItem | null>(null);
  const [eventShakeKey, setEventShakeKey] = useState<number>(0);
  const [fullscreenGame, setFullscreenGame] = useState<boolean>(false);
  const [nativeActive, setNativeActive] = useState<boolean>(false);

  const [telemetry, setTelemetry] = useState<IslandTelemetryMini>({
    battery_present: false,
    battery_percent: 100,
    battery_charging: true,
    net_down_mbps: 0,
    net_up_mbps: 0,
    cpu_percent: 0,
    ram_percent: 0,
    city: ext.city,
    weather_temp_c: ext.weatherTempC,
    weather_desc: ext.weatherDesc,
  });

  // High-precision Timer, Stopwatch, Alarm states
  const [timer, setTimer] = useState<IslandTimerState>({
    active: false,
    running: false,
    totalSec: 300,
    remainingSec: 300,
    finished: false,
  });
  const [stopwatch, setStopwatch] = useState<IslandStopwatchState>({
    active: false,
    running: false,
    elapsedMs: 0,
    laps: [],
  });
  const [alarm, setAlarm] = useState<IslandAlarmState>({
    enabled: false,
    hour: 7,
    minute: 30,
    ringing: false,
    label: 'Подъём',
  });

  const lastEventIdRef = useRef<number>(0);
  const eventHideTimerRef = useRef<number | null>(null);
  const lastTrackKeyRef = useRef<string>('');
  const prevVolRef = useRef<number | undefined>(ext.volume);
  const prevMutedRef = useRef<boolean | undefined>(ext.isMuted);
  const prevDndRef = useRef<boolean | undefined>(ext.dndEnabled);

  const pushLocalEvent = useCallback(
    (
      kind: IslandSystemEventItem['kind'],
      title: string,
      subtitle?: string,
      percent = -1,
      accentHex = '#38bdf8',
      durationMs = 2600
    ) => {
      const ev: IslandSystemEventItem = {
        id: Date.now(),
        kind,
        title,
        subtitle,
        percent,
        accent_hex: accentHex,
        created_at_ms: Date.now(),
        duration_ms: durationMs,
      };
      setActiveEvent(ev);
      setEventShakeKey((k) => k + 1);
      if (eventHideTimerRef.current) window.clearTimeout(eventHideTimerRef.current);
      eventHideTimerRef.current = window.setTimeout(() => {
        setActiveEvent((cur) => (cur?.id === ev.id ? null : cur));
      }, durationMs);
    },
    []
  );

  // Instant local system event hooks for Volume, Mute, and DND
  useEffect(() => {
    if (prevVolRef.current !== undefined && ext.volume !== undefined && ext.volume !== prevVolRef.current) {
      pushLocalEvent('volume', `Громкость ${ext.volume}%`, 'Системный звук Windows', ext.volume, '#38bdf8', 2000);
    }
    prevVolRef.current = ext.volume;
  }, [ext.volume, pushLocalEvent]);

  useEffect(() => {
    if (prevMutedRef.current !== undefined && ext.isMuted !== undefined && ext.isMuted !== prevMutedRef.current) {
      pushLocalEvent(
        'mute',
        ext.isMuted ? 'Звук выключен' : 'Звук включён',
        ext.isMuted ? 'Режим без звука' : `Уровень ${ext.volume ?? 70}%`,
        ext.isMuted ? 0 : ext.volume ?? 70,
        ext.isMuted ? '#ef4444' : '#10b981',
        2100
      );
    }
    prevMutedRef.current = ext.isMuted;
  }, [ext.isMuted, ext.volume, pushLocalEvent]);

  useEffect(() => {
    if (prevDndRef.current !== undefined && ext.dndEnabled !== undefined && ext.dndEnabled !== prevDndRef.current) {
      pushLocalEvent(
        'dnd',
        ext.dndEnabled ? 'Не беспокоить: ВКЛ' : 'Не беспокоить: ВЫКЛ',
        ext.dndEnabled ? 'Режим фокусировки активен' : 'Все уведомления разрешены',
        -1,
        ext.dndEnabled ? '#a855f7' : '#38bdf8',
        2400
      );
    }
    prevDndRef.current = ext.dndEnabled;
  }, [ext.dndEnabled, pushLocalEvent]);

  // Hydrate persisted config from Go backend once on mount
  useEffect(() => {
    fetch('/api/kernel/island/v2/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d?.config) {
          setConfigState((prev) => ({ ...prev, ...d.config }));
          setNativeActive(Boolean(d.native_active));
        }
      })
      .catch(() => {});
  }, []);

  const updateConfig = useCallback((patch: Partial<IslandV2Config>) => {
    setConfigState((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LOCAL_CFG_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      void fetch('/api/kernel/island/v2/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {});
      window.dispatchEvent(new CustomEvent('luma-island-v2-config-changed', { detail: next }));
      return next;
    });
  }, []);

  // Listen for cross-component config updates (Settings panel <-> Overlay)
  useEffect(() => {
    const onCfg = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && typeof detail === 'object') {
        setConfigState(detail);
      }
    };
    const onDemo = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail) return;
      if (detail.type === 'music') {
        setSimMediaActive(true);
        setMedia({
          available: true,
          is_playing: true,
          title: detail.title || 'Blinding Lights',
          artist: detail.artist || 'The Weeknd',
          album: 'After Hours',
          source_app: 'Spotify',
          position_sec: 42,
          duration_sec: 200,
          dominant_hex: detail.color || '#f43f5e',
          audio_outputs: [
            { id: 'out_1', name: 'Наушники (HyperX Cloud)', is_default: true },
            { id: 'out_2', name: 'Динамики (Realtek High Definition)', is_default: false },
            { id: 'out_3', name: 'Монитор HDMI Audio', is_default: false },
          ],
          active_output_id: 'out_1',
        });
      } else if (detail.type === 'timer') {
        const sec = Number(detail.sec || 15);
        setTimer({ active: true, running: true, totalSec: sec, remainingSec: sec, finished: false, label: 'Таймер' });
      } else if (detail.type === 'stopwatch') {
        setStopwatch({ active: true, running: true, elapsedMs: 0, laps: [] });
      } else if (detail.type === 'alarm') {
        setAlarm({ enabled: true, hour: 7, minute: 30, ringing: false, label: 'Утренний будильник' });
      } else if (detail.type === 'download') {
        setDownloads([
          {
            id: 'sim_dl_1',
            label: 'LumaOS_H26.12.2_Pro.exe',
            source: 'GitHub Beta CDN',
            percent: 18,
            speed_kbps: 14820,
          },
        ]);
      } else if (detail.type === 'event') {
        pushLocalEvent(
          detail.kind || 'bt_connect',
          detail.title || 'AirPods Pro подключены',
          detail.subtitle || 'Заряд 94% · Bluetooth LE',
          typeof detail.percent === 'number' ? detail.percent : 94,
          detail.accent || '#38bdf8',
          3400
        );
      } else if (detail.type === 'clear_demos') {
        setSimMediaActive(false);
        setDownloads([]);
        setTimer((t) => ({ ...t, active: false, running: false, finished: false }));
        setStopwatch((s) => ({ ...s, active: false, running: false }));
        setAlarm((a) => ({ ...a, enabled: false, ringing: false }));
        setCall({ active: false });
        setNotifications([]);
      }
    };
    const onExternalToggle = (ev: Event) => {
      const en = (ev as CustomEvent)?.detail?.enabled;
      if (typeof en === 'boolean') {
        updateConfig({ enabled: en });
      }
    };
    window.addEventListener('luma-island-v2-config-changed', onCfg);
    window.addEventListener('luma-island-v2-demo', onDemo);
    window.addEventListener('luma-island-v2-external-toggle', onExternalToggle);
    return () => {
      window.removeEventListener('luma-island-v2-config-changed', onCfg);
      window.removeEventListener('luma-island-v2-demo', onDemo);
      window.removeEventListener('luma-island-v2-external-toggle', onExternalToggle);
    };
  }, [pushLocalEvent, updateConfig]);

  const [trackBannerFlash, setTrackBannerFlash] = useState<boolean>(false);
  const lastBannerTrackRef = useRef<string>('');
  const bannerTimerRef = useRef<number | null>(null);

  // Trigger sleek Track Banner highlight whenever an active playing track changes
  useEffect(() => {
    if (!config.track_banner_enabled || !media.available || !media.title || !media.is_playing) {
      setTrackBannerFlash(false);
      return;
    }
    const key = `${media.title.trim()}|${media.artist.trim()}`;
    if (key && key !== lastBannerTrackRef.current) {
      lastBannerTrackRef.current = key;
      setTrackBannerFlash(true);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => {
        setTrackBannerFlash(false);
      }, 4200);
    }
  }, [config.track_banner_enabled, media.available, media.title, media.artist, media.is_playing]);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  // Poll unified /api/kernel/island/v2/state every 1.2s
  useEffect(() => {
    if (!config.enabled) return;
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch(`/api/kernel/island/v2/state?since_event_id=${lastEventIdRef.current}`, {
          cache: 'no-store',
        });
        if (!r.ok || !alive) return;
        const d = await r.json();
        if (!d?.ok || !alive) return;

        if (d.media && (d.media.title || !simMediaActive)) {
          setMedia((prev) => {
            // Avoid small backward jitter against local 60ms karaoke interpolator when same track is playing
            const sameTrack =
              prev.title === d.media.title &&
              prev.artist === d.media.artist &&
              Boolean(d.media.is_playing) === prev.is_playing;
            const posDiff = Math.abs((d.media.position_sec ?? 0) - prev.position_sec);
            const mergedPos =
              sameTrack && d.media.is_playing && posDiff < 1.35 ? prev.position_sec : (d.media.position_sec ?? 0);
            return {
              ...prev,
              ...d.media,
              thumbnail_base64: d.media.thumbnail_base64 || "",
              position_sec: mergedPos,
              audio_outputs: d.media.audio_outputs?.length ? d.media.audio_outputs : prev.audio_outputs,
            };
          });
        }
        if (Array.isArray(d.notifications)) {
          setNotifications(d.notifications);
        }
        if (d.call) {
          setCall(d.call);
        }
        if (Array.isArray(d.downloads) && d.downloads.length > 0) {
          setDownloads(d.downloads);
        }
        if (Array.isArray(d.events) && d.events.length > 0) {
          const latest = d.events[d.events.length - 1] as IslandSystemEventItem;
          lastEventIdRef.current = latest.id;
          pushLocalEvent(
            latest.kind,
            latest.title,
            latest.subtitle,
            latest.percent,
            latest.accent_hex || '#38bdf8',
            latest.duration_ms || 2800
          );
        }
        setFullscreenGame(Boolean(d.fullscreen_game));
        setNativeActive(Boolean(d.native_active));
        if (d.telemetry) {
          setTelemetry((prev) => ({
            ...prev,
            ...d.telemetry,
            city: ext.city || d.telemetry.city || prev.city,
            weather_temp_c: ext.weatherTempC ?? prev.weather_temp_c,
            weather_desc: ext.weatherDesc || prev.weather_desc,
          }));
        }
      } catch {
        // offline
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 1200);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [config.enabled, simMediaActive, ext.city, ext.weatherTempC, ext.weatherDesc, pushLocalEvent]);

  // High-precision 60ms local playback position advancement for silky word-by-word karaoke sweep & wave timeline!
  useEffect(() => {
    if (!media.available || !media.is_playing) return;
    let lastTs = performance.now();
    const id = window.setInterval(() => {
      const nowTs = performance.now();
      const dtSec = Math.min(0.25, Math.max(0.01, (nowTs - lastTs) / 1000));
      lastTs = nowTs;
      setMedia((prev) => {
        if (!prev.is_playing) return prev;
        const dur = prev.duration_sec > 0 ? prev.duration_sec : 210;
        const nextPos = prev.position_sec + dtSec;
        return { ...prev, position_sec: nextPos >= dur ? 0 : nextPos };
      });
    }, 60);
    return () => window.clearInterval(id);
  }, [media.available, media.is_playing]);

  // Audit 1.5 FIX: depend ONLY on boolean hasSimDownload (NOT downloads array) so interval isn't recreated every 850ms!
  const hasSimDownload = downloads.some((d) => d.id.startsWith('sim_dl_'));
  useEffect(() => {
    if (!hasSimDownload) return;
    const id = window.setInterval(() => {
      setDownloads((prev) =>
        prev
          .map((d) =>
            d.id.startsWith('sim_dl_')
              ? { ...d, percent: Math.min(100, d.percent + 4), speed_kbps: 11200 + Math.round(Math.random() * 5600) }
              : d
          )
          .filter((d) => d.percent < 100)
      );
    }, 850);
    return () => window.clearInterval(id);
  }, [hasSimDownload]);

  // Auto-fetch synced lyrics from lrclib.net whenever active track changes
  useEffect(() => {
    if (!config.lyrics_enabled || !media.title) return;
    const key = `${media.title.trim().toLowerCase()}|${media.artist.trim().toLowerCase()}`;
    if (key === lastTrackKeyRef.current) return;
    lastTrackKeyRef.current = key;
    let alive = true;
    setLyrics({ loading: true, synced: false, track: media.title, artist: media.artist, lines: [] });
    const params = new URLSearchParams({
      track: media.title,
      artist: media.artist || '',
      duration: String(Math.round(media.duration_sec || 0)),
    });
    fetch(`/api/kernel/island/v2/lyrics?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setLyrics({
          loading: false,
          synced: Boolean(d?.synced),
          track: d?.track || media.title,
          artist: d?.artist || media.artist,
          lines: Array.isArray(d?.lines) ? d.lines : [],
          error: d?.ok ? undefined : d?.error,
        });
      })
      .catch(() => {
        if (alive) {
          setLyrics({
            loading: false,
            synced: false,
            track: media.title,
            artist: media.artist,
            lines: [],
            error: 'Нет связи с lrclib.net',
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [config.lyrics_enabled, media.title, media.artist, media.duration_sec]);

  // Timer 1-second ticker with red-alert & completion chime
  useEffect(() => {
    if (!timer.active || !timer.running) return;
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSec <= 1) {
          playCompletionChime(true);
          return { ...prev, remainingSec: 0, running: false, finished: true };
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer.active, timer.running]);

  // Stopwatch high-precision 50ms ticker
  useEffect(() => {
    if (!stopwatch.active || !stopwatch.running) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = now - last;
      last = now;
      setStopwatch((prev) => (prev.running ? { ...prev, elapsedMs: prev.elapsedMs + delta } : prev));
    }, 50);
    return () => window.clearInterval(id);
  }, [stopwatch.active, stopwatch.running]);

  // Alarm minute check
  useEffect(() => {
    if (!alarm.enabled || alarm.ringing) return;
    const id = window.setInterval(() => {
      const now = new Date();
      if (now.getHours() === alarm.hour && now.getMinutes() === alarm.minute && now.getSeconds() < 2) {
        playCompletionChime(true);
        setAlarm((a) => ({ ...a, ringing: true }));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [alarm.enabled, alarm.hour, alarm.minute, alarm.ringing]);

  // Actions
  const controlMedia = useCallback(
    async (action: 'playpause' | 'prev' | 'next' | 'set_output', extra?: { outputId?: string; seekSec?: number }) => {
      if (typeof extra?.seekSec === 'number') {
        const clamped = Math.max(0, Math.min(media.duration_sec || 200, extra.seekSec));
        setMedia((m) => ({ ...m, position_sec: clamped }));
        if (!simMediaActive) {
          await fetch('/api/kernel/island/v2/media/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: `seek_to:${clamped.toFixed(1)}`,
              source_app: media.source_app || 'current',
            }),
          }).catch(() => {});
        }
        return;
      }
      if (action === 'playpause') {
        setMedia((m) => ({ ...m, is_playing: !m.is_playing }));
      } else if (action === 'prev' || action === 'next') {
        setMedia((m) => ({ ...m, position_sec: 0 }));
      } else if (action === 'set_output' && extra?.outputId) {
        setMedia((m) => ({ ...m, active_output_id: extra.outputId }));
      }
      await fetch('/api/kernel/island/v2/media/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          source_app: media.source_app,
          output_id: extra?.outputId || '',
        }),
      }).catch(() => {});
    },
    [media.source_app, media.duration_sec, simMediaActive]
  );

  const replyNotification = useCallback(async (notif: IslandNotificationItem, replyText: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    const response = await fetch('/api/kernel/island/v2/notifications/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: notif.id,
        app: notif.app,
        sender: notif.sender,
        reply_text: trimmed,
        win_notif_id: notif.win_notif_id || 0,
      }),
    }).catch(() => null);
    if (response?.ok && (await response.json()).sent) {
      setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    }
  }, []);

  const dismissNotification = useCallback(async (notif: IslandNotificationItem) => {
    setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    await fetch('/api/kernel/island/v2/notifications/dismiss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: notif.id, win_notif_id: notif.win_notif_id || 0 }),
    }).catch(() => {});
  }, []);

  const handleCallAction = useCallback(async (action: 'accept' | 'reject' | 'end') => {
    const result=await fetch('/api/kernel/island/v2/call/action', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:call.id}),
    }).then(r=>r.ok?r.json():null).catch(()=>null);
    if(result?.ok&&result.call)setCall(result.call);
  }, [call.id]);

  const startTimerMinutes = useCallback((mins: number) => {
    const sec = Math.max(1, Math.min(99 * 60, Math.round(mins * 60)));
    setTimer({ active: true, running: true, totalSec: sec, remainingSec: sec, finished: false, label: 'Таймер' });
  }, []);

  const toggleTimerPause = useCallback(() => {
    setTimer((t) => (t.finished ? { ...t, active: false, finished: false } : { ...t, running: !t.running }));
  }, []);

  const addTimerMinute = useCallback(() => {
    setTimer((t) => ({ ...t, totalSec: t.totalSec + 60, remainingSec: t.remainingSec + 60, finished: false }));
  }, []);

  const cancelTimer = useCallback(() => {
    setTimer((t) => ({ ...t, active: false, running: false, finished: false }));
  }, []);

  const startOrToggleStopwatch = useCallback(() => {
    setStopwatch((s) => (!s.active ? { active: true, running: true, elapsedMs: 0, laps: [] } : { ...s, running: !s.running }));
  }, []);

  const lapOrResetStopwatch = useCallback(() => {
    setStopwatch((s) => (s.running ? { ...s, laps: [s.elapsedMs, ...s.laps].slice(0, 12) } : { ...s, elapsedMs: 0, laps: [] }));
  }, []);

  const stopStopwatch = useCallback(() => {
    setStopwatch({ active: false, running: false, elapsedMs: 0, laps: [] });
  }, []);

  const updateAlarm = useCallback((patch: Partial<IslandAlarmState>) => {
    setAlarm((a) => ({ ...a, ...patch }));
  }, []);

  const takeScreenshotWithoutIsland = useCallback(async (onHideLocal: (hidden: boolean) => void) => {
    onHideLocal(true);
    await new Promise((r) => window.setTimeout(r, 90));
    try {
      const resp = await fetch('/api/kernel/island/v2/screenshot', { method: 'POST' });
      const d = await resp.json().catch(() => ({}));
      onHideLocal(false);
      if (d?.ok) {
        pushLocalEvent('dnd', 'Скриншот без острова', d?.file?.name || 'Сохранено в LumaCaptures', -1, '#10b981', 2600);
      } else {
        pushLocalEvent('dnd', 'Скриншот', d?.error || 'Выполнено', -1, '#38bdf8', 2200);
      }
    } catch {
      onHideLocal(false);
    }
  }, [pushLocalEvent]);

  return {
    config,
    updateConfig,
    media,
    lyrics,
    trackBannerFlash,
    notifications,
    call,
    downloads,
    activeEvent,
    eventShakeKey,
    fullscreenGame,
    nativeActive,
    telemetry,
    timer,
    stopwatch,
    alarm,
    controlMedia,
    replyNotification,
    dismissNotification,
    handleCallAction,
    startTimerMinutes,
    toggleTimerPause,
    addTimerMinute,
    cancelTimer,
    startOrToggleStopwatch,
    lapOrResetStopwatch,
    stopStopwatch,
    updateAlarm,
    takeScreenshotWithoutIsland,
    pushLocalEvent,
  };
}
