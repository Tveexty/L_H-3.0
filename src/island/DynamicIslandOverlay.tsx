import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveActiveKaraokeState, type IslandGestureAction } from './types';
import { useIslandProviders, type IslandExternalProps } from './IslandProviders';
import { resolveIslandActivities } from './IslandStateEngine';
import { useIslandSpringGeometry } from './SpringPhysicsAnimator';
import { IslandCompactContent, IslandSecondaryBubbleContent } from './IslandCompactViews';
import { IslandExpandedContent } from './IslandExpandedViews';

// ==================== LUMA OS BETA H26.12.4: DYNAMIC ISLAND 2.0 OVERLAY + RUST WIN32 NATIVE SYNC ====================

export interface DynamicIslandOverlayProps extends IslandExternalProps {
  phoneCall?:import('./types').IslandCallState;
  onPhoneAction?:(action:'accept'|'reject'|'end')=>void;
  topInset?: number;
  systemAccentHex: string;
  onLaunchApp: (appId: string) => void;
  onLockPC: () => void;
  onOpenIslandSettings: () => void;
}

export const DynamicIslandOverlay: React.FC<DynamicIslandOverlayProps> = ({
  topInset = 0,phoneCall,onPhoneAction,
  systemAccentHex,
  volume,
  isMuted,
  dndEnabled,
  weatherTempC,
  weatherDesc,
  city,
  onLaunchApp,
  onLockPC,
  onOpenIslandSettings,
}) => {
  const {
    config,
    updateConfig,
    media,
    lyrics,
    trackBannerFlash,
    notifications,
    call: demoCall,
    downloads,
    activeEvent,
    eventShakeKey,
    fullscreenGame,
    telemetry,
    timer,
    stopwatch,
    alarm,
    controlMedia,
    replyNotification,
    dismissNotification,
    handleCallAction:handleDemoCall,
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
  } = useIslandProviders({ volume, isMuted, dndEnabled, weatherTempC, weatherDesc, city });
  const call=phoneCall??demoCall;
  const handleCallAction=phoneCall&&onPhoneAction?onPhoneAction:handleDemoCall;


  const [expanded, setExpanded] = useState(false);
  const [swappedBubble, setSwappedBubble] = useState(false);
  const [tempHiddenForShot, setTempHiddenForShot] = useState(false);
  const [manualGameHide, setManualGameHide] = useState(false);
  const [topEdgeHovered, setTopEdgeHovered] = useState(false);
  const [windowFocused, setWindowFocused] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.hasFocus()
  );
  const [now, setNow] = useState<Date>(() => new Date());

  // Track browser / WebView2 focus reactively so in-Luma overlay is ALWAYS visible when Luma OS is focused,
  // and Win32 native overlay seamlessly takes over the instant the user switches to an external Windows app!
  useEffect(() => {
    const onFocus = () => setWindowFocused(true);
    const onBlur = () => setWindowFocused(false);
    const onVis = () => setWindowFocused(!document.hidden && document.hasFocus());
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Live drag stretch state for pull-down & horizontal track flick
  const [dragDelta, setDragDelta] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const dragStartRef = useRef<{ x: number; y: number; ts: number; active: boolean; moved: boolean }>({
    x: 0,
    y: 0,
    ts: 0,
    active: false,
    moved: false,
  });
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef<boolean>(false);
  const clickTimerRef = useRef<number | null>(null);
  const capsuleRef = useRef<HTMLDivElement | null>(null);

  // Live clock 1s ticker
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Hotkey Ctrl+Shift+I (and custom tray event) to toggle Game / Fullscreen temporary hide
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setManualGameHide((prev) => {
          const next = !prev;
          if (!next) {
            pushLocalEvent('dnd', 'Dynamic Island показан', 'Игровой режим скрытия отключён', -1, '#38bdf8', 2000);
          }
          return next;
        });
      }
    };
    const onToggleHide = () => setManualGameHide((v) => !v);
    window.addEventListener('keydown', onKey);
    window.addEventListener('luma-island-v2-toggle-hide', onToggleHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('luma-island-v2-toggle-hide', onToggleHide);
    };
  }, [pushLocalEvent]);

  // Resolve 7-tier priority queue + Dual Activity Second Bubble
  const resolved = useMemo(
    () =>
      resolveIslandActivities({
        config,
        media,
        notifications,
        call,
        downloads,
        activeEvent,
        timer,
        stopwatch,
        alarm,
        swappedBubble,
        systemAccentHex,
      }),
    [config, media, notifications, call, downloads, activeEvent, timer, stopwatch, alarm, swappedBubble, systemAccentHex]
  );

  const { primary, secondary, resolvedAccentHex } = resolved;
  const activeNotif = notifications[0] || null;
  const activeDownload = downloads[0] || null;

  // Reset bubble swap if secondary disappears
  useEffect(() => {
    if (!secondary && swappedBubble) {
      setSwappedBubble(false);
    }
  }, [secondary, swappedBubble]);

  // CRITICAL FIX (H26.12.3): Never hide the in-Luma Dynamic Island when Luma OS itself is focused!
  // Only hide on external fullscreen games (!windowFocused) or explicit manual Ctrl+Shift+I toggle.
  const hiddenByGame =
    (config.game_auto_hide && !config.show_in_fullscreen && fullscreenGame && !windowFocused) || manualGameHide;
  const hiddenByIdleAutoHide =
    !expanded && config.idle_display === 'autohide' && primary.kind === 'idle' && !topEdgeHovered;

  const isVisible = config.enabled && !tempHiddenForShot && !hiddenByGame && !hiddenByIdleAutoHide;

  // Compute animated spring targets (incorporating live pull-down drag stretch!)
  const stretchW = !expanded ? Math.max(-12, Math.min(26, dragDelta.dy * 0.35)) : 0;
  const stretchH = !expanded ? Math.max(-4, Math.min(48, dragDelta.dy * 0.55)) : Math.max(-36, Math.min(18, dragDelta.dy * 0.35));

  const banner = primary.kind === 'music' && config.track_banner_enabled && trackBannerFlash;
  const compactW = banner ? Math.min(348, window.innerWidth - 36 - (secondary ? 64 : 0)) : primary.compactWidth;
  const compactH = banner ? 72 : primary.compactHeight;
  const targetW = (expanded ? primary.expandedWidth : compactW) + stretchW;
  const targetH = (expanded ? primary.expandedHeight : compactH) + stretchH;
  const targetRadius = expanded
    ? Math.min(
        config.corner_radius <= 4
          ? config.corner_radius
          : primary.kind === 'music'
          ? 36
          : Math.max(24, config.corner_radius + 8),
        targetH / 2
      )
    : Math.min(config.corner_radius, targetH / 2);

  const springBox = useIslandSpringGeometry(
    {
      width: targetW,
      height: targetH,
      radius: targetRadius,
      contentReveal: expanded ? 1 : 0,
      bubbleSep: !expanded && secondary ? 1 : 0,
      visibleProgress: isVisible ? 1 : 0,
    },
    config.anim_preset,
    config.anim_duration,
    config.anim_elasticity,
    eventShakeKey
  );

  const karaokeSnap = useMemo(
    () => resolveActiveKaraokeState(lyrics.lines, media.position_sec || 0, media.duration_sec || 0),
    [lyrics.lines, media.position_sec, media.duration_sec]
  );
  const lastSyncedCoverKeyRef = useRef<string>('');

  // A fixed-size raster keeps the native pipe bounded even for large GSMTC covers.
  const [raster, setRaster] = useState({key:'', rgb:''});
  useEffect(() => {
    if (!config.native_overlay_enabled || !media.thumbnail_base64) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 48;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 48, 48);
      const bytes = ctx.getImageData(0, 0, 48, 48).data;
      let rgb = '';
      bytes.forEach((v, i) => { if (i % 4 !== 3) rgb += v.toString(16).padStart(2, '0'); });
      setRaster({key: media.title + '|' + media.artist, rgb});
    };
    img.src = media.thumbnail_base64;
    return () => { img.onload = null; };
  }, [config.native_overlay_enabled, media.title, media.artist, media.thumbnail_base64]);

  // Media position and spring geometry change faster than the native IPC interval.
  // Read the latest snapshot on each tick instead of debouncing every frame.
  const syncNative = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    syncNative.current = async () => {
      const trackKey = `${media.title}|${media.artist}`;
      const includeThumb = raster.key === trackKey && lastSyncedCoverKeyRef.current !== trackKey;
      if (lastSyncedCoverKeyRef.current !== trackKey) lastSyncedCoverKeyRef.current = '';

      await fetch('/api/kernel/island/v2/overlay/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visible: isVisible && !windowFocused,
          expanded,
          compact_w: compactW,
          compact_h: compactH,
          expanded_w: primary.expandedWidth,
          expanded_h: primary.expandedHeight,
          capsule_w: springBox.width,
          capsule_h: springBox.height,
          capsule_radius: springBox.radius,
          top_margin: config.top_margin,
          offset_x: config.offset_x,
          bubble_active: Boolean(!expanded && secondary),
          primary_kind: primary.kind,
          secondary_kind: secondary?.kind || '',
          title: media.title || activeNotif?.title || activeEvent?.title || '',
          subtitle: media.artist || activeNotif?.body || activeEvent?.subtitle || '',
          source_app: media.source_app || activeNotif?.app || '',
          dominant_hex: resolvedAccentHex,
          material: config.material,
          music_style: config.expanded_music_style,
          track_banner_enabled: config.track_banner_enabled,
          lyrics_enabled: config.lyrics_enabled,
          lyrics_word_highlight: config.lyrics_word_highlight,
          wave_seekbar_enabled: config.wave_seekbar_enabled,
          is_playing: media.is_playing,
          position_sec: media.position_sec,
          duration_sec: media.duration_sec,
          lyric_line: karaokeSnap.lineText,
          next_lyric_line: karaokeSnap.nextLineText,
          lyric_words: karaokeSnap.words.map((w) => w.text),
          active_word_idx: karaokeSnap.activeWordIdx,
          active_word_progress: karaokeSnap.activeWordProgress,
          track_key: trackKey,
          cover_rgb: includeThumb ? raster.rgb : '',
          timer_text:
            timer.active
              ? `${String(Math.floor(timer.remainingSec / 60)).padStart(2, '0')}:${String(
                  Math.floor(timer.remainingSec % 60)
                ).padStart(2, '0')}`
              : '',
          urgent_red: Boolean(primary.urgentRed),
          progress_pct: activeDownload ? activeDownload.percent : 0,
          net_down_mbps: telemetry.net_down_mbps,
          net_up_mbps: telemetry.net_up_mbps,
          battery_percent: telemetry.battery_percent,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((resp) => {
          if (resp && includeThumb) lastSyncedCoverKeyRef.current = trackKey;
          if (Array.isArray(resp?.pending_actions)) {
            for (const act of resp.pending_actions as { action: string; value?: number }[]) {
              if (act.action === 'playpause') void controlMedia('playpause');
              else if (act.action === 'next') void controlMedia('next');
              else if (act.action === 'prev') void controlMedia('prev');
              else if (act.action === 'seek' && typeof act.value === 'number') {
                void controlMedia('playpause', { seekSec: act.value });
              } else if (act.action === 'expand') setExpanded(true);
              else if (act.action === 'collapse') setExpanded(false);
              else if (act.action === 'toggle_expand') setExpanded((v) => !v);
              else if (act.action === 'swap_bubble') setSwappedBubble((s) => !s);
            }
          }
        })
        .catch(() => {});
    };
  });
  useEffect(() => {
    if (!config.enabled || !config.native_overlay_enabled) return;
    let disposed = false;
    let id = 0;
    const tick = async () => {
      await syncNative.current();
      if (!disposed) id = window.setTimeout(tick, windowFocused ? 260 : 120);
    };
    void tick();
    return () => { disposed = true; window.clearTimeout(id); };
  }, [config.enabled, config.native_overlay_enabled, windowFocused]);

  const runGestureAction = useCallback(
    (action: IslandGestureAction) => {
      switch (action) {
        case 'expand':
          setExpanded((v) => !v);
          break;
        case 'play_pause':
          void controlMedia('playpause');
          break;
        case 'next_track':
          void controlMedia('next');
          break;
        case 'screenshot':
          setExpanded(false);
          void takeScreenshotWithoutIsland(setTempHiddenForShot);
          break;
        case 'open_app':
          if (primary.kind === 'music' && media.source_app) {
            onLaunchApp('apps');
          } else if (primary.kind === 'notification') {
            onOpenIslandSettings();
          } else {
            onOpenIslandSettings();
          }
          break;
      }
    },
    [controlMedia, takeScreenshotWithoutIsland, primary.kind, media.source_app, onLaunchApp, onOpenIslandSettings]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Allow interactive controls inside expanded card to receive clicks undisturbed
    const tag = (e.target as HTMLElement)?.closest('button, input, a, select, textarea');
    if (tag) return;

    dragStartRef.current = { x: e.clientX, y: e.clientY, ts: Date.now(), active: true, moved: false };
    longPressFiredRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      if (dragStartRef.current.active && !dragStartRef.current.moved) {
        longPressFiredRef.current = true;
        runGestureAction(config.long_press_action);
      }
    }, 420);
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current.active) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 8) {
      dragStartRef.current.moved = true;
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
    setDragDelta({ dx: Math.max(-70, Math.min(70, dx)), dy: Math.max(-60, Math.min(90, dy)) });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (!dragStartRef.current.active) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const wasMoved = dragStartRef.current.moved;
    dragStartRef.current.active = false;
    setDragDelta({ dx: 0, dy: 0 });
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (longPressFiredRef.current) return;

    // 1. Pull down -> smoothly open Expanded card
    if (wasMoved && dy > 26 && Math.abs(dy) > Math.abs(dx)) {
      setExpanded(true);
      return;
    }
    // 2. Swipe up -> collapse Expanded OR dismiss active Notification
    if (wasMoved && dy < -24 && Math.abs(dy) > Math.abs(dx)) {
      if (expanded) {
        setExpanded(false);
      } else if (primary.kind === 'notification' && activeNotif) {
        void dismissNotification(activeNotif);
      }
      return;
    }
    // 3. Horizontal swipe left / right -> Next / Previous Track
    if (wasMoved && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (media.available) {
        void controlMedia(dx < 0 ? 'next' : 'prev');
        pushLocalEvent('volume', dx < 0 ? 'Следующий трек ⏩' : 'Предыдущий трек ⏪', media.title, -1, resolvedAccentHex, 1500);
      }
      return;
    }

    // 4. Tap / Double-tap disambiguation
    if (!wasMoved) {
      if (clickTimerRef.current) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
        runGestureAction(config.double_click_action);
      } else {
        clickTimerRef.current = window.setTimeout(() => {
          clickTimerRef.current = null;
          runGestureAction(config.click_action);
        }, 210);
      }
    }
  };

  if (!config.enabled) return null;

  const isLiquidGlass = config.material === 'liquid_glass';
  const bubbleSize = Math.round(Math.min(42, Math.max(30, springBox.height)));
  const bubbleOffsetX = springBox.bubbleSep * (springBox.width / 2 + bubbleSize / 2 + 9);
  const horizontalDragX = !expanded ? dragDelta.dx * 0.25 : 0;

  // Border color & chassis CSS (H26.12.5: ZERO cursor radial halo / ZERO colored bloom)
  const borderCss =
    config.border_width > 0
      ? `${config.border_width}px solid ${
          primary.urgentRed
            ? 'rgba(239,68,68,0.85)'
            : isLiquidGlass
            ? 'rgba(255,255,255,0.22)'
            : `${resolvedAccentHex}66`
        }`
      : '1px solid rgba(255,255,255,0.08)';

  const isExpandedMusic = expanded && primary.kind === 'music' && media.available;
  const chassisStyle: React.CSSProperties = isExpandedMusic
    ? {
        backgroundColor: '#130e10',
        border: '1px solid rgba(255,255,255,0.10)',
        boxShadow: '0 22px 54px rgba(0,0,0,0.68)',
      }
    : isLiquidGlass
    ? {
        backgroundColor: 'rgba(14,18,28,0.78)',
        backdropFilter: `blur(${config.glass_blur_px}px) saturate(165%)`,
        WebkitBackdropFilter: `blur(${config.glass_blur_px}px) saturate(165%)`,
        border: borderCss,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(255,255,255,0.06), 0 18px 46px rgba(0,0,0,0.48)',
      }
    : {
        backgroundColor: '#0A0A0C',
        border: borderCss,
        boxShadow: primary.urgentRed
          ? '0 14px 40px rgba(0,0,0,0.72), 0 0 0 1px rgba(239,68,68,0.55)'
          : '0 16px 42px rgba(0,0,0,0.68)',
      };

  // Liquid Reveal CSS for synchronized Compact <-> Expanded cross-morph with slight blur!
  const reveal = springBox.contentReveal;
  const compactOpacity = Math.max(0, 1 - reveal * 2.1);
  const expandedOpacity = Math.max(0, (reveal - 0.25) / 0.75);
  const expandedBlur = (1 - reveal) * 8;
  const expandedScale = 0.92 + reveal * 0.08;

  return (
    <>
      {/* SVG Gooey Metaball Filter for liquid drop detachment of the Second Bubble */}
      <svg className="fixed w-0 h-0 pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="luma-island-goo-filter">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Top-edge hover sensor when Auto-Hide Idle is enabled */}
      {config.idle_display === 'autohide' && !hiddenByGame && (
        <div
          onMouseEnter={() => setTopEdgeHovered(true)}
          className="fixed top-0 left-1/2 -translate-x-1/2 w-64 h-3 z-[9740] pointer-events-auto"
        />
      )}

      {/* Click-outside collapse scrim (ONLY mounted while Expanded — outside clicks collapse island cleanly!) */}
      {expanded && (
        <div
          onPointerDown={() => setExpanded(false)}
          className="fixed inset-0 z-[9730] bg-transparent cursor-default"
        />
      )}

      {/* Zero-Flicker Fixed-Zone Top Overlay Container (driven 100% by 4x sub-stepped rAF spring — zero CSS transition jitter!) */}
      <div
        onMouseLeave={() => setTopEdgeHovered(false)}
        style={{
          top: `${config.top_margin + topInset}px`,
          transform: `translate3d(calc(-50% + ${(config.offset_x + springBox.shakeX + horizontalDragX).toFixed(2)}px), ${(
            (1 - Math.min(1, springBox.visibleProgress)) *
            -68
          ).toFixed(2)}px, 0)`,
          opacity: Math.max(0, Math.min(1, springBox.visibleProgress)),
          willChange: 'transform, opacity',
        }}
        className="fixed left-1/2 z-[9750] pointer-events-none flex items-start justify-center"
      >
        <div className="relative flex items-center justify-center">
          {/* Gooey Metaball Bridge Silhouette (only during bubble separation animation!) */}
          {!expanded && springBox.bubbleSep > 0.02 && springBox.bubbleSep < 0.98 && !isLiquidGlass && (
            <div
              style={{ filter: 'url(#luma-island-goo-filter)' }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div
                style={{
                  width: `${springBox.width}px`,
                  height: `${springBox.height}px`,
                  borderRadius: `${springBox.radius}px`,
                  backgroundColor: '#0A0A0C',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  width: `${bubbleSize}px`,
                  height: `${bubbleSize}px`,
                  borderRadius: '9999px',
                  backgroundColor: '#0A0A0C',
                  transform: `translate3d(${bubbleOffsetX}px, 0, 0)`,
                }}
              />
            </div>
          )}

          {/* MAIN CAPSULE */}
          <div
            ref={capsuleRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{
              width: `${springBox.width.toFixed(2)}px`,
              height: `${springBox.height.toFixed(2)}px`,
              borderRadius: `${springBox.radius.toFixed(2)}px`,
              backfaceVisibility: 'hidden',
              ...chassisStyle,
            }}
            data-luma-island=""
            className="pointer-events-auto relative overflow-hidden cursor-pointer touch-none will-change-[width,height,border-radius,transform]"
          >
            {/* Compact Layer (scales & fades cleanly out during Liquid Reveal) */}
            {compactOpacity > 0.01 && (
              <div
                style={{
                  opacity: compactOpacity,
                  transform: `scale(${(1 + reveal * 0.06).toFixed(4)})`,
                  filter: reveal > 0.04 ? `blur(${(reveal * 4.5).toFixed(2)}px)` : undefined,
                  pointerEvents: expanded ? 'none' : 'auto',
                }}
                className="absolute inset-0"
              >
                <IslandCompactContent
                  primary={primary}
                  config={config}
                  media={media}
                  trackBannerFlash={trackBannerFlash}
                  notification={activeNotif}
                  call={call}
                  download={activeDownload}
                  activeEvent={activeEvent}
                  timer={timer}
                  stopwatch={stopwatch}
                  alarm={alarm}
                  telemetry={telemetry}
                  now={now}
                  onCallAction={(a) => void handleCallAction(a)}
                />
              </div>
            )}

            {/* Expanded Layer (Liquid Reveal: synchronised scale + unblur from 8px -> 0px!) */}
            {expandedOpacity > 0.01 && (
              <div
                style={{
                  opacity: expandedOpacity,
                  transform: `scale(${expandedScale})`,
                  filter: expandedBlur > 0.2 ? `blur(${expandedBlur.toFixed(1)}px)` : undefined,
                  pointerEvents: expanded ? 'auto' : 'none',
                }}
                className="absolute inset-0"
              >
                <IslandExpandedContent
                  primary={primary}
                  config={config}
                  media={media}
                  lyrics={lyrics}
                  notification={activeNotif}
                  call={call}
                  download={activeDownload}
                  activeEvent={activeEvent}
                  timer={timer}
                  stopwatch={stopwatch}
                  alarm={alarm}
                  telemetry={telemetry}
                  now={now}
                  onUpdateConfig={updateConfig}
                  onControlMedia={(act, extra) => void controlMedia(act, extra)}
                  onReplyNotification={(n, txt) => void replyNotification(n, txt)}
                  onDismissNotification={(n) => void dismissNotification(n)}
                  onCallAction={(a) => void handleCallAction(a)}
                  onStartTimerMinutes={startTimerMinutes}
                  onToggleTimerPause={toggleTimerPause}
                  onAddTimerMinute={addTimerMinute}
                  onCancelTimer={cancelTimer}
                  onToggleStopwatch={startOrToggleStopwatch}
                  onLapOrResetStopwatch={lapOrResetStopwatch}
                  onStopStopwatch={stopStopwatch}
                  onUpdateAlarm={updateAlarm}
                  onScreenshotWithoutIsland={() => {
                    setExpanded(false);
                    void takeScreenshotWithoutIsland(setTempHiddenForShot);
                  }}
                  onLockPC={onLockPC}
                  onLaunchApp={onLaunchApp}
                  onOpenIslandSettings={onOpenIslandSettings}
                  onCollapse={() => setExpanded(false)}
                />
              </div>
            )}
          </div>

          {/* DETACHED SECOND BUBBLE (DUAL ACTIVITY — click to swap activities & reveal!) */}
          {secondary && springBox.bubbleSep > 0.05 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSwappedBubble((s) => !s);
                setExpanded(true);
              }}
              title="Переключиться на вторую активность и раскрыть"
              style={{
                position: 'absolute',
                width: `${bubbleSize}px`,
                height: `${bubbleSize}px`,
                borderRadius: `${Math.min(config.corner_radius <= 4 ? config.corner_radius : 9999, bubbleSize / 2)}px`,
                transform: `translate3d(${bubbleOffsetX}px, 0, 0) scale(${Math.min(1.06, springBox.bubbleSep)})`,
                opacity: Math.min(1, springBox.bubbleSep * 1.2),
                ...chassisStyle,
              }}
              className="pointer-events-auto flex items-center justify-center cursor-pointer overflow-hidden"
            >
              <IslandSecondaryBubbleContent
                secondary={secondary}
                media={media}
                timer={timer}
                stopwatch={stopwatch}
                download={activeDownload}
              />
            </button>
          )}
        </div>
      </div>
    </>
  );
};

export default DynamicIslandOverlay;
