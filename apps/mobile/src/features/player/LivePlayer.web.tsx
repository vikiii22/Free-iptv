import { Ionicons } from '@expo/vector-icons';
import Hls from 'hls.js';
import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { trackLabel } from './trackLabel';
import {
  LIVE_BUFFER_STEP_SECONDS,
  MAX_LIVE_BUFFER_SECONDS,
  MIN_LIVE_BUFFER_SECONDS,
  normalizeLiveBufferSeconds,
} from './liveBuffer';
import type { LivePlayerProps } from './player.types';

interface QualityLevel {
  index: number;
  label: string;
}

const KEYFRAMES = `@keyframes jv-spin { to { transform: rotate(360deg); } }`;

export function LivePlayer({ src, fallbackSrc, transport = 'hls', title, live = true, startMuted = false, bufferSeconds: bufferSecondsProp, onBufferSecondsChange, onPlaying, onError }: LivePlayerProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const onPlayingRef = useRef(onPlaying);
  const onErrorRef = useRef(onError);
  const onBufferSecondsChangeRef = useRef(onBufferSecondsChange);
  const userPausedRef = useRef(false);
  onPlayingRef.current = onPlaying;
  onErrorRef.current = onError;
  onBufferSecondsChangeRef.current = onBufferSecondsChange;

  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(Boolean(startMuted));
  const [volume, setVolume] = useState(1);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [quality, setQuality] = useState(-1);
  const [showQuality, setShowQuality] = useState(false);
  const [audioTracks, setAudioTracks] = useState<QualityLevel[]>([]);
  const [audioTrack, setAudioTrack] = useState(-1);
  const [showAudio, setShowAudio] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<QualityLevel[]>([]);
  const [subtitleTrack, setSubtitleTrack] = useState(-1);
  const [showSubtitles, setShowSubtitles] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [bufferSeconds, setBufferSeconds] = useState(() => normalizeLiveBufferSeconds(bufferSecondsProp));
  const bufferSecondsRef = useRef(bufferSeconds);
  const lastCommittedBufferRef = useRef(bufferSeconds);
  bufferSecondsRef.current = bufferSeconds;
  const [fullscreen, setFullscreen] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);
  const [transcoding, setTranscoding] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsTimerRef = useRef<number | null>(null);
  const playingRef = useRef(playing);
  const interactionsBlockRef = useRef(false);
  playingRef.current = playing;
  interactionsBlockRef.current = needsInteraction || showQuality || showAudio || showSubtitles || showSettings;

  useEffect(() => {
    const next = normalizeLiveBufferSeconds(bufferSecondsProp);
    setBufferSeconds(next);
    bufferSecondsRef.current = next;
    lastCommittedBufferRef.current = next;
    const hls = hlsRef.current;
    if (hls) {
      hls.config.maxBufferLength = next;
      hls.config.maxMaxBufferLength = Math.max(next, 600);
      hls.config.backBufferLength = Math.min(30, next);
    }
  }, [bufferSecondsProp]);

  const updateBufferSeconds = useCallback((value: number, persist: boolean): void => {
    const next = normalizeLiveBufferSeconds(value);
    setBufferSeconds(next);
    bufferSecondsRef.current = next;
    const hls = hlsRef.current;
    if (hls) {
      hls.config.maxBufferLength = next;
      hls.config.maxMaxBufferLength = Math.max(next, 600);
      hls.config.backBufferLength = Math.min(30, next);
    }
    if (persist && next !== lastCommittedBufferRef.current) {
      lastCommittedBufferRef.current = next;
      onBufferSecondsChangeRef.current?.(next);
    }
  }, []);

  const clearControlsTimer = useCallback((): void => {
    if (controlsTimerRef.current !== null) {
      window.clearTimeout(controlsTimerRef.current);
      controlsTimerRef.current = null;
    }
  }, []);

  const scheduleControlsHide = useCallback((delay = 2800): void => {
    clearControlsTimer();
    if (!playingRef.current || interactionsBlockRef.current || typeof window === 'undefined') return;
    controlsTimerRef.current = window.setTimeout(() => {
      controlsTimerRef.current = null;
      setControlsVisible(false);
    }, delay);
  }, [clearControlsTimer]);

  const revealControls = useCallback((): void => {
    clearControlsTimer();
    setControlsVisible(true);
    scheduleControlsHide();
  }, [clearControlsTimer, scheduleControlsHide]);

  const hideControlsIfPlaying = useCallback((): void => {
    clearControlsTimer();
    if (playingRef.current && !interactionsBlockRef.current) setControlsVisible(false);
  }, [clearControlsTimer]);

  useEffect(() => {
    clearControlsTimer();
    if (!playing || needsInteraction || showQuality || showAudio || showSubtitles || showSettings) {
      setControlsVisible(true);
      return undefined;
    }
    scheduleControlsHide();
    return clearControlsTimer;
  }, [clearControlsTimer, needsInteraction, playing, scheduleControlsHide, showAudio, showQuality, showSettings, showSubtitles]);

  useEffect(() => clearControlsTimer, [clearControlsTimer]);

  useEffect(() => {
    setTranscoding(false);
  }, [src, fallbackSrc, transport]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = Boolean(startMuted);
    setMuted(Boolean(startMuted));
    setVolume(1);
    setLoading(true);
    setPlaying(false);
    setNeedsInteraction(false);
    setLevels([]);
    setQuality(-1);
    setShowQuality(false);
    setAudioTracks([]);
    setAudioTrack(-1);
    setShowAudio(false);
    setSubtitleTracks([]);
    setSubtitleTrack(-1);
    setShowSubtitles(false);
    setShowSettings(false);
    userPausedRef.current = false;

    let cancelled = false;
    let reconnectRequested = false;
    let mediaRecoveries = 0;
    let mediaErrorEvents = 0;
    let hls: Hls | null = null;
    let mpegPlayer: {
      on(event: string, listener: (...args: unknown[]) => void): void;
      attachMediaElement(element: HTMLMediaElement): void;
      load(): void;
      play(): Promise<void> | void;
      pause(): void;
      unload(): void;
      detachMediaElement(): void;
      destroy(): void;
    } | null = null;
    let fallbackWatch: number | null = null;
    let watchdog: number | null = null;
    let pauseRecovery: number | null = null;
    let resumeCheck: number | null = null;
    let lastTime = -1;
    let lastAdvance = Date.now();

    const attemptPlay = (): void => {
      const promise = video.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch((error: unknown) => {
          if (!cancelled && error instanceof Error && error.name === 'NotAllowedError') {
            setNeedsInteraction(true);
          }
        });
      }
    };
    const handleLoaded = (): void => {
      if (cancelled) return;
      setLoading(false);
      attemptPlay();
    };
    const handlePlaying = (): void => {
      if (cancelled) return;
      userPausedRef.current = false;
      setLoading(false);
      setPlaying(true);
      setNeedsInteraction(false);
      onPlayingRef.current?.();
    };
    const handleWaiting = (): void => {
      if (!cancelled) setLoading(true);
    };
    const requestReconnect = (message: string): void => {
      if (cancelled || reconnectRequested) return;
      reconnectRequested = true;
      onErrorRef.current?.(message);
    };
    const handleEnded = (): void => {
      if (!cancelled && live) requestReconnect('stream-ended');
    };
    const handlePause = (): void => {
      if (cancelled) return;
      setPlaying(false);
      if (!live || userPausedRef.current || video.ended || reconnectRequested) return;
      if (pauseRecovery !== null) return;
      // Si el stream se pausa solo (sin que el usuario haya pulsado pausa),
      // intentar reanudar y, si no responde, forzar reconexión.
      pauseRecovery = window.setTimeout(() => {
        pauseRecovery = null;
        if (cancelled || userPausedRef.current || video.ended || reconnectRequested) return;
        if (!video.paused) return;
        attemptPlay();
        resumeCheck = window.setTimeout(() => {
          resumeCheck = null;
          if (!cancelled && !userPausedRef.current && video.paused && !video.ended) {
            requestReconnect('stream-paused');
          }
        }, 2000);
      }, 600);
    };

    const switchToFallback = (): boolean => {
      if (cancelled || !fallbackSrc) return false;
      cancelled = true;
      if (fallbackWatch !== null) {
        window.clearInterval(fallbackWatch);
        fallbackWatch = null;
      }
      if (hlsRef.current === hls) hlsRef.current = null;
      hls?.destroy();
      hls = null;
      setAudioTracks([]);
      setSubtitleTracks([]);
      setShowAudio(false);
      setShowSubtitles(false);
      setTranscoding(true);
      return true;
    };
    const handleVideoError = (): void => {
      if (cancelled || !fallbackSrc) return;
      mediaErrorEvents += 1;
      if (mediaErrorEvents >= 3) switchToFallback();
    };

    video.addEventListener('loadeddata', handleLoaded);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('pause', handlePause);
    video.addEventListener('error', handleVideoError);
    video.addEventListener('ended', handleEnded);

    const mpegtsUrl = transport === 'mpegts' ? src : transcoding && fallbackSrc ? fallbackSrc : null;
    if (mpegtsUrl) {
      void (async () => {
        try {
          const mod = await import('mpegts.js');
          if (cancelled) return;
          const mpegts = mod.default;
          mpegts.LoggingControl.applyConfig({
            enableVerbose: false,
            enableDebug: false,
            enableInfo: false,
            enableWarn: false,
            enableError: false,
          });
          mpegPlayer = mpegts.createPlayer(
            { type: 'mpegts', isLive: true, url: mpegtsUrl },
            {
              enableWorker: false,
              enableStashBuffer: true,
              stashInitialSize: Math.min(8192, Math.max(512, bufferSecondsRef.current * 128)),
              lazyLoad: false,
              liveBufferLatencyChasing: false,
              autoCleanupSourceBuffer: true,
              autoCleanupMaxBackwardDuration: Math.max(30, bufferSecondsRef.current * 2),
              autoCleanupMinBackwardDuration: Math.max(10, bufferSecondsRef.current),
            },
          );
          const player = mpegPlayer;
          player.on(mpegts.Events.ERROR, () => {
            if (!cancelled) requestReconnect('transcode-error');
          });
          player.on(mpegts.Events.LOADING_COMPLETE, () => {
            if (!cancelled) requestReconnect('transcode-ended');
          });
          player.attachMediaElement(video);
          player.load();
          const promise = player.play();
          if (promise && typeof promise.catch === 'function') {
            promise.catch((error: unknown) => {
              if (!cancelled && error instanceof Error && error.name === 'NotAllowedError') {
                setNeedsInteraction(true);
              }
            });
          }
        } catch {
          if (!cancelled) requestReconnect('transcode-error');
        }
      })();
    } else if (Hls.isSupported()) {
      const initialBufferSeconds = bufferSecondsRef.current;
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: initialBufferSeconds,
        maxMaxBufferLength: Math.max(initialBufferSeconds, 600),
        backBufferLength: Math.min(30, initialBufferSeconds),
      });
      hlsRef.current = hls;
      if (fallbackSrc) {
        // Si hay audio pero no imagen (p. ej. vídeo MPEG-2 ignorado por hls.js), pasar al transcode.
        fallbackWatch = window.setInterval(() => {
          if (cancelled || !fallbackSrc) return;
          if (video.readyState >= 2 && video.videoWidth === 0 && (video.currentTime > 0.4 || !video.paused)) {
            switchToFallback();
          }
        }, 700);
      }
      const syncTracks = (instance: Hls): void => {
        setAudioTracks(
          (instance.audioTracks ?? []).map((track, index) => ({
            index,
            label: trackLabel(track.name, track.lang, `${t('vod.audio')} ${index + 1}`),
          })),
        );
        setSubtitleTracks(
          (instance.subtitleTracks ?? []).map((track, index) => ({
            index,
            label: trackLabel(track.name, track.lang, `${t('vod.subtitles')} ${index + 1}`),
          })),
        );
      };
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (cancelled) return;
        const mapped: QualityLevel[] = data.levels.map((level, index) => ({
          index,
          label: level.height ? `${level.height}p` : `${Math.round((level.bitrate ?? 0) / 1000)} kbps`,
        }));
        setLevels(mapped);
        if (hls) {
          syncTracks(hls);
          hls.subtitleDisplay = true;
          hls.subtitleTrack = -1;
        }
        setLoading(false);
        attemptPlay();
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        if (!cancelled && hls) syncTracks(hls);
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        if (!cancelled && hls) syncTracks(hls);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        if (!cancelled && hls) setQuality(hls.autoLevelEnabled ? -1 : data.level);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          if (fallbackSrc && mediaErrorEvents >= 3) {
            switchToFallback();
            return;
          }
          if (mediaRecoveries < 3) {
            mediaRecoveries += 1;
            hls?.recoverMediaError();
            return;
          }
        }
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && switchToFallback()) return;
        onErrorRef.current?.(data.details ?? 'hls-error');
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.load();
    } else {
      requestReconnect('unsupported');
    }

    lastTime = video.currentTime;
    lastAdvance = Date.now();
    if (live) {
      watchdog = window.setInterval(() => {
        if (cancelled || reconnectRequested) return;
        if (userPausedRef.current) return;
        if (video.ended) {
          requestReconnect('stream-ended');
          return;
        }
        if (video.paused) return;
        if (video.readyState >= 2 && Math.abs(video.currentTime - lastTime) > 0.05) {
          lastTime = video.currentTime;
          lastAdvance = Date.now();
          return;
        }
        if (Date.now() - lastAdvance > 10_000) requestReconnect('stream-stalled');
      }, 2000);
    }

    return () => {
      cancelled = true;
      if (fallbackWatch !== null) window.clearInterval(fallbackWatch);
      if (watchdog !== null) window.clearInterval(watchdog);
      if (pauseRecovery !== null) window.clearTimeout(pauseRecovery);
      if (resumeCheck !== null) window.clearTimeout(resumeCheck);
      video.removeEventListener('loadeddata', handleLoaded);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('error', handleVideoError);
      video.removeEventListener('ended', handleEnded);
      video.pause();
      video.removeAttribute('src');
      hls?.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
      if (mpegPlayer) {
        try {
          mpegPlayer.pause();
          mpegPlayer.unload();
          mpegPlayer.detachMediaElement();
          mpegPlayer.destroy();
        } catch {
          // Reproductor ya destruido.
        }
        mpegPlayer = null;
      }
    };
  }, [src, fallbackSrc, transcoding, transport, startMuted]);

  useEffect(() => {
    const onFullscreenChange = (): void => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const togglePlay = useCallback((): void => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      setNeedsInteraction(false);
      const promise = video.play();
      promise?.catch((error: unknown) => {
        if (error instanceof Error && error.name === 'NotAllowedError') setNeedsInteraction(true);
      });
    } else {
      userPausedRef.current = true;
      video.pause();
    }
  }, []);

  const toggleMute = useCallback((): void => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const changeVolume = useCallback((next: number): void => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = next;
    setVolume(next);
    if (next > 0 && video.muted) {
      video.muted = false;
      setMuted(false);
    }
  }, []);

  const selectQuality = useCallback((index: number): void => {
    const hls = hlsRef.current;
    if (hls) {
      hls.currentLevel = index;
    }
    setQuality(index);
    setShowQuality(false);
  }, []);

  const selectAudio = useCallback((index: number): void => {
    const hls = hlsRef.current;
    if (hls) hls.audioTrack = index;
    setAudioTrack(index);
    setShowAudio(false);
  }, []);

  const selectSubtitle = useCallback((index: number): void => {
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleDisplay = true;
      hls.subtitleTrack = index;
    }
    setSubtitleTrack(index);
    setShowSubtitles(false);
  }, []);

  const togglePictureInPicture = useCallback(async (): Promise<void> => {
    const video = videoRef.current as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | null;
    if (!video?.requestPictureInPicture) return;
    try {
      const pipDocument = document as Document & { pictureInPictureElement?: Element | null; exitPictureInPicture?: () => Promise<void> };
      if (pipDocument.pictureInPictureElement) {
        await pipDocument.exitPictureInPicture?.();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // PiP no disponible en este navegador/contexto.
    }
  }, []);

  const toggleFullscreen = useCallback((): void => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      void container.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  const pipEnabled = useMemo(() => {
    if (typeof document === 'undefined') return false;
    return Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);
  }, []);

  const qualityLabel = quality < 0 ? t('player.auto') : levels.find((level) => level.index === quality)?.label ?? t('player.auto');
  const selectedLevel = quality < 0 ? -1 : quality;
  const audioLabel =
    audioTrack < 0 ? t('player.auto') : audioTracks.find((track) => track.index === audioTrack)?.label ?? t('player.auto');
  const subtitleLabel =
    subtitleTrack < 0
      ? t('vod.subtitlesOff')
      : subtitleTracks.find((track) => track.index === subtitleTrack)?.label ?? t('vod.subtitlesOff');
  const dropdownMenuStyle: CSSProperties = {
    position: 'absolute',
    right: 0,
    bottom: 44,
    minWidth: 148,
    maxHeight: 220,
    overflowY: 'auto',
    padding: 6,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    borderRadius: radii.md,
    border: `1px solid ${colors.border}`,
    backgroundColor: colors.surface,
    boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
    zIndex: 5,
  };
  const dropdownItemStyle = (selected: boolean): CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: '8px 10px',
    borderRadius: 8,
    border: 'none',
    cursor: 'pointer',
    textAlign: 'left',
    fontSize: 13,
    fontWeight: 600,
    color: selected ? colors.primaryText : colors.text,
    backgroundColor: selected ? withAlpha(colors.primary, 0.16) : 'transparent',
  });

  const containerStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    userSelect: 'none',
    fontFamily: 'Inter_400Regular, system-ui, sans-serif',
  };
  const iconButton: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 38,
    borderRadius: 10,
    border: 'none',
    background: 'transparent',
    color: '#FFFFFF',
    cursor: 'pointer',
    padding: 0,
  };
  const overlayText: CSSProperties = {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 600,
  };

  return (
    <div
      ref={containerRef}
      style={containerStyle}
      data-testid="live-player"
      data-player-state={playing ? 'playing' : loading ? 'loading' : 'paused'}
      data-controls-visible={controlsVisible ? 'true' : 'false'}
      onPointerEnter={revealControls}
      onPointerMove={revealControls}
      onPointerDown={revealControls}
      onPointerLeave={hideControlsIfPlaying}
    >
      <style>{KEYFRAMES}</style>
      <video
        ref={videoRef}
        style={{ width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000000', display: 'block' }}
        playsInline
        onClick={() => {
          if (playing && !controlsVisible) {
            revealControls();
            return;
          }
          togglePlay();
        }}
        aria-label={title ? `${t('player.videoArea')}: ${title}` : t('player.videoArea')}
      />

      <div
        data-testid="live-player-topbar"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0) 100%)',
          pointerEvents: 'none',
          opacity: controlsVisible ? 1 : 0,
          transition: 'opacity 180ms ease',
        }}
      >
        <span style={{ ...overlayText, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title ?? ''}
        </span>
        {live ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 9px',
              borderRadius: 999,
              backgroundColor: 'rgba(0,0,0,0.55)',
              border: '1px solid rgba(255,255,255,0.22)',
              ...overlayText,
              fontSize: 11,
              letterSpacing: 0.8,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: 99, backgroundColor: '#FF4D6D', display: 'inline-block' }} />
            {t('player.live')}
          </span>
        ) : null}
      </div>

      {needsInteraction ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={t('player.tapToPlay')}
          style={{
            position: 'absolute',
            inset: 0,
            margin: 'auto',
            width: 'fit-content',
            height: 'fit-content',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 20px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.3)',
            backgroundColor: 'rgba(7,11,24,0.82)',
            color: '#FFFFFF',
            cursor: 'pointer',
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          <Ionicons name="play" size={20} color="#FFFFFF" />
          {t('player.tapToPlay')}
        </button>
      ) : loading ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            pointerEvents: 'none',
            color: '#FFFFFF',
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: '3px solid rgba(255,255,255,0.25)',
              borderTopColor: '#FFFFFF',
              animation: 'jv-spin 0.9s linear infinite',
            }}
          />
          <span style={overlayText}>{t('player.loading')}</span>
        </div>
      ) : !playing ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={t('player.play')}
          style={{
            position: 'absolute',
            inset: 0,
            margin: 'auto',
            width: 64,
            height: 64,
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.35)',
            backgroundColor: 'rgba(7,11,24,0.72)',
            color: '#FFFFFF',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="play" size={28} color="#FFFFFF" />
        </button>
      ) : null}

      <div
        data-testid="live-player-controls"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          padding: '22px 10px 8px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: 'linear-gradient(0deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0) 100%)',
          opacity: controlsVisible ? 1 : 0,
          transition: 'opacity 180ms ease',
          pointerEvents: controlsVisible ? 'auto' : 'none',
        }}
      >
        <button type="button" onClick={togglePlay} style={iconButton} aria-label={playing ? t('player.pause') : t('player.play')} title={playing ? t('player.pause') : t('player.play')}>
          <Ionicons name={playing ? 'pause' : 'play'} size={21} color="#FFFFFF" />
        </button>
        <button type="button" onClick={toggleMute} style={iconButton} aria-label={muted ? t('player.unmute') : t('player.mute')} title={muted ? t('player.unmute') : t('player.mute')}>
          <Ionicons name={muted || volume === 0 ? 'volume-mute' : 'volume-high'} size={20} color="#FFFFFF" />
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          onChange={(event) => changeVolume(Number(event.target.value))}
          aria-label={t('player.volume')}
          style={{ width: 76, accentColor: colors.accent, cursor: 'pointer' }}
        />
        <div style={{ flex: 1 }} />
        {audioTracks.length > 1 ? (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              data-testid="player-audio-button"
              onClick={() => {
                setShowAudio((current) => !current);
                setShowQuality(false);
                setShowSubtitles(false);
                setShowSettings(false);
              }}
              style={{
                ...iconButton,
                width: 'auto',
                padding: '0 10px',
                gap: 4,
                backgroundColor: 'rgba(255,255,255,0.1)',
              }}
              aria-label={t('vod.audio')}
              aria-expanded={showAudio}
            >
              <span style={{ ...overlayText, fontSize: 12, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{audioLabel}</span>
              <Ionicons name="chevron-up" size={14} color="#FFFFFF" />
            </button>
            {showAudio ? (
              <div role="menu" style={dropdownMenuStyle}>
                {[{ index: -1, label: t('player.auto') }, ...audioTracks].map((track) => (
                  <button
                    key={track.index}
                    type="button"
                    role="menuitemradio"
                    data-testid={`player-audio-option-${track.index}`}
                    aria-checked={audioTrack === track.index}
                    onClick={() => selectAudio(track.index)}
                    style={dropdownItemStyle(audioTrack === track.index)}
                  >
                    {track.label}
                    {audioTrack === track.index ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {subtitleTracks.length > 0 ? (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              data-testid="player-subtitle-button"
              onClick={() => {
                setShowSubtitles((current) => !current);
                setShowQuality(false);
                setShowAudio(false);
                setShowSettings(false);
              }}
              style={{
                ...iconButton,
                width: 'auto',
                padding: '0 10px',
                gap: 4,
                backgroundColor: 'rgba(255,255,255,0.1)',
              }}
              aria-label={t('vod.subtitles')}
              aria-expanded={showSubtitles}
            >
              <span style={{ ...overlayText, fontSize: 12, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitleLabel}</span>
              <Ionicons name="chevron-up" size={14} color="#FFFFFF" />
            </button>
            {showSubtitles ? (
              <div role="menu" style={dropdownMenuStyle}>
                <button
                  type="button"
                  role="menuitemradio"
                  data-testid="player-subtitle-option-off"
                  aria-checked={subtitleTrack < 0}
                  onClick={() => selectSubtitle(-1)}
                  style={dropdownItemStyle(subtitleTrack < 0)}
                >
                  {t('vod.subtitlesOff')}
                  {subtitleTrack < 0 ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
                </button>
                {subtitleTracks.map((track) => (
                  <button
                    key={track.index}
                    type="button"
                    role="menuitemradio"
                    data-testid={`player-subtitle-option-${track.index}`}
                    aria-checked={subtitleTrack === track.index}
                    onClick={() => selectSubtitle(track.index)}
                    style={dropdownItemStyle(subtitleTrack === track.index)}
                  >
                    {track.label}
                    {subtitleTrack === track.index ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {levels.length > 1 ? (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              data-testid="player-quality-button"
              onClick={() => {
                setShowQuality((current) => !current);
                setShowAudio(false);
                setShowSubtitles(false);
                setShowSettings(false);
              }}
              style={{
                ...iconButton,
                width: 'auto',
                padding: '0 10px',
                gap: 4,
                backgroundColor: 'rgba(255,255,255,0.1)',
              }}
              aria-label={t('player.quality')}
              aria-expanded={showQuality}
            >
              <span style={{ ...overlayText, fontSize: 12 }}>{qualityLabel}</span>
              <Ionicons name="chevron-up" size={14} color="#FFFFFF" />
            </button>
            {showQuality ? (
              <div role="menu" style={dropdownMenuStyle}>
                {[{ index: -1, label: t('player.auto') }, ...levels].map((level) => (
                  <button
                    key={level.index}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selectedLevel === level.index}
                    onClick={() => selectQuality(level.index)}
                    style={dropdownItemStyle(selectedLevel === level.index)}
                  >
                    {level.label}
                    {selectedLevel === level.index ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {live ? (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              data-testid="player-settings-button"
              onClick={() => {
                setShowSettings((current) => !current);
                setShowAudio(false);
                setShowSubtitles(false);
                setShowQuality(false);
              }}
              style={{
                ...iconButton,
                width: 'auto',
                padding: '0 9px',
                gap: 4,
                backgroundColor: showSettings ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)',
              }}
              aria-label={t('player.settings')}
              title={t('player.settings')}
              aria-expanded={showSettings}
            >
              <Ionicons name="options-outline" size={19} color="#FFFFFF" />
              <span style={{ ...overlayText, fontSize: 11.5 }}>{bufferSeconds}s</span>
            </button>
            {showSettings ? (
              <div
                role="dialog"
                data-testid="player-settings-panel"
                style={{
                  position: 'absolute',
                  right: 0,
                  bottom: 44,
                  width: 252,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  borderRadius: radii.md,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surface,
                  boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
                  zIndex: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ ...overlayText, color: colors.text, fontSize: 13 }}>{t('player.buffer')}</span>
                  <span style={{ ...overlayText, color: colors.primaryText, fontSize: 13 }}>{bufferSeconds} s</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    data-testid="player-buffer-decrease"
                    onClick={() =>
                      updateBufferSeconds(bufferSecondsRef.current - LIVE_BUFFER_STEP_SECONDS, true)
                    }
                    disabled={bufferSeconds <= MIN_LIVE_BUFFER_SECONDS}
                    aria-label={t('player.bufferDecrease')}
                    style={{
                      ...iconButton,
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      backgroundColor: 'rgba(255,255,255,0.1)',
                      opacity: bufferSeconds <= MIN_LIVE_BUFFER_SECONDS ? 0.4 : 1,
                    }}
                  >
                    <Ionicons name="remove" size={16} color="#FFFFFF" />
                  </button>
                  <input
                    type="range"
                    data-testid="player-buffer-slider"
                    min={MIN_LIVE_BUFFER_SECONDS}
                    max={MAX_LIVE_BUFFER_SECONDS}
                    step={LIVE_BUFFER_STEP_SECONDS}
                    value={bufferSeconds}
                    onChange={(event) => updateBufferSeconds(Number(event.target.value), false)}
                    onPointerUp={() => updateBufferSeconds(bufferSecondsRef.current, true)}
                    onKeyUp={() => updateBufferSeconds(bufferSecondsRef.current, true)}
                    onBlur={() => updateBufferSeconds(bufferSecondsRef.current, true)}
                    aria-label={t('player.buffer')}
                    style={{ flex: 1, minWidth: 0, accentColor: colors.accent, cursor: 'pointer' }}
                  />
                  <button
                    type="button"
                    data-testid="player-buffer-increase"
                    onClick={() =>
                      updateBufferSeconds(bufferSecondsRef.current + LIVE_BUFFER_STEP_SECONDS, true)
                    }
                    disabled={bufferSeconds >= MAX_LIVE_BUFFER_SECONDS}
                    aria-label={t('player.bufferIncrease')}
                    style={{
                      ...iconButton,
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      backgroundColor: 'rgba(255,255,255,0.1)',
                      opacity: bufferSeconds >= MAX_LIVE_BUFFER_SECONDS ? 0.4 : 1,
                    }}
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                  </button>
                </div>
                <span style={{ color: colors.textMuted, fontSize: 11.5, lineHeight: 1.35 }}>
                  {t('player.bufferHint')}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
        {pipEnabled ? (
          <button type="button" onClick={() => void togglePictureInPicture()} style={iconButton} aria-label={t('player.pictureInPicture')} title={t('player.pictureInPicture')}>
            <Ionicons name="albums-outline" size={19} color="#FFFFFF" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={toggleFullscreen}
          style={iconButton}
          aria-label={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
          title={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
        >
          <Ionicons name={fullscreen ? 'contract-outline' : 'expand-outline'} size={20} color="#FFFFFF" />
        </button>
      </div>
    </div>
  );
}
