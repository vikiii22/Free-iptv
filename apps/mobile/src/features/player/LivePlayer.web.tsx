import { Ionicons } from '@expo/vector-icons';
import Hls from 'hls.js';
import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import type { LivePlayerProps } from './player.types';

interface QualityLevel {
  index: number;
  label: string;
}

const KEYFRAMES = `@keyframes jv-spin { to { transform: rotate(360deg); } }`;

export function LivePlayer({ src, title, live = true, onPlaying, onError }: LivePlayerProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const onPlayingRef = useRef(onPlaying);
  const onErrorRef = useRef(onError);
  onPlayingRef.current = onPlaying;
  onErrorRef.current = onError;

  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [quality, setQuality] = useState(-1);
  const [showQuality, setShowQuality] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setLoading(true);
    setPlaying(false);
    setNeedsInteraction(false);
    setLevels([]);
    setQuality(-1);
    setShowQuality(false);

    let cancelled = false;
    let mediaRecoveries = 0;
    let hls: Hls | null = null;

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
      setLoading(false);
      setPlaying(true);
      setNeedsInteraction(false);
      onPlayingRef.current?.();
    };
    const handleWaiting = (): void => {
      if (!cancelled) setLoading(true);
    };
    const handlePause = (): void => {
      if (!cancelled) setPlaying(false);
    };

    video.addEventListener('loadeddata', handleLoaded);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('pause', handlePause);

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30 });
      hlsRef.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (cancelled) return;
        const mapped: QualityLevel[] = data.levels.map((level, index) => ({
          index,
          label: level.height ? `${level.height}p` : `${Math.round((level.bitrate ?? 0) / 1000)} kbps`,
        }));
        setLevels(mapped);
        setLoading(false);
        attemptPlay();
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        if (!cancelled && hls) setQuality(hls.autoLevelEnabled ? -1 : data.level);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 4) {
          mediaRecoveries += 1;
          hls?.recoverMediaError();
          return;
        }
        onErrorRef.current?.(data.details ?? 'hls-error');
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.load();
    } else {
      onErrorRef.current?.('unsupported');
    }

    return () => {
      cancelled = true;
      video.removeEventListener('loadeddata', handleLoaded);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('pause', handlePause);
      video.pause();
      video.removeAttribute('src');
      hls?.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    const onFullscreenChange = (): void => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const togglePlay = useCallback((): void => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      setNeedsInteraction(false);
      const promise = video.play();
      promise?.catch((error: unknown) => {
        if (error instanceof Error && error.name === 'NotAllowedError') setNeedsInteraction(true);
      });
    } else {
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
    <div ref={containerRef} style={containerStyle} data-testid="live-player" data-player-state={playing ? 'playing' : loading ? 'loading' : 'paused'}>
      <style>{KEYFRAMES}</style>
      <video
        ref={videoRef}
        style={{ width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000000', display: 'block' }}
        playsInline
        onClick={togglePlay}
        aria-label={title ? `${t('player.videoArea')}: ${title}` : t('player.videoArea')}
      />

      <div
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
        {levels.length > 1 ? (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              data-testid="player-quality-button"
              onClick={() => setShowQuality((current) => !current)}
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
              <div
                role="menu"
                style={{
                  position: 'absolute',
                  right: 0,
                  bottom: 44,
                  minWidth: 138,
                  padding: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  borderRadius: radii.md,
                  border: `1px solid ${colors.border}`,
                  backgroundColor: colors.surface,
                  boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
                  zIndex: 5,
                }}
              >
                {[{ index: -1, label: t('player.auto') }, ...levels].map((level) => (
                  <button
                    key={level.index}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selectedLevel === level.index}
                    onClick={() => selectQuality(level.index)}
                    style={{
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
                      color: selectedLevel === level.index ? colors.primaryText : colors.text,
                      backgroundColor: selectedLevel === level.index ? withAlpha(colors.primary, 0.16) : 'transparent',
                    }}
                  >
                    {level.label}
                    {selectedLevel === level.index ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
                  </button>
                ))}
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
