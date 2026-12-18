import { Ionicons } from '@expo/vector-icons';
import Hls from 'hls.js';
import React, { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '@/i18n';
import type { PlayerVodProps } from './playerVod.types';

interface TrackOption {
  index: number;
  label: string;
}

const KEYFRAMES = `@keyframes jv-vod-spin { to { transform: rotate(360deg); } }`;

export function PlayerVod({
  src,
  format,
  title,
  startPosition = 0,
  subtitles = [],
  audioTracks = [],
  onPlaying,
  onProgress,
  onEnded,
  onError,
}: PlayerVodProps): React.JSX.Element {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const onPlayingRef = useRef(onPlaying);
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  const onErrorRef = useRef(onError);
  onPlayingRef.current = onPlaying;
  onProgressRef.current = onProgress;
  onEndedRef.current = onEnded;
  onErrorRef.current = onError;

  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);
  const [levels, setLevels] = useState<TrackOption[]>([]);
  const [level, setLevel] = useState(-1);
  const [hlsAudio, setHlsAudio] = useState<TrackOption[]>([]);
  const [audioIndex, setAudioIndex] = useState(-1);
  const [hlsSubs, setHlsSubs] = useState<TrackOption[]>([]);
  const [subIndex, setSubIndex] = useState(-1);

  const startRef = useRef(startPosition);
  startRef.current = startPosition;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setLoading(true);
    setPlaying(false);
    setNeedsInteraction(false);
    setLevels([]);
    setLevel(-1);
    setHlsAudio([]);
    setAudioIndex(-1);
    setHlsSubs([]);
    setSubIndex(-1);

    let cancelled = false;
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
    const handleLoadedMetadata = (): void => {
      if (cancelled) return;
      const target = startRef.current;
      if (target > 0 && Number.isFinite(target)) {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        if (!duration || target < duration - 2) video.currentTime = target;
      }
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
    const handleTimeUpdate = (): void => {
      if (cancelled) return;
      onProgressRef.current?.(video.currentTime, Number.isFinite(video.duration) ? video.duration : 0);
    };
    const handleEnded = (): void => {
      if (cancelled) return;
      setPlaying(false);
      onEndedRef.current?.(video.currentTime, Number.isFinite(video.duration) ? video.duration : 0);
    };
    const handleError = (): void => {
      if (!cancelled) onErrorRef.current?.('video-error');
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('pause', handlePause);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleError);

    const beginSource = (): void => {
      if (format === 'hls' && Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 60 });
        hlsRef.current = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled || !hls) return;
          setLevels(
            hls.levels.map((item, index) => ({
              index,
              label: item.height ? `${item.height}p` : `${Math.round((item.bitrate ?? 0) / 1000)} kbps`,
            })),
          );
          setHlsAudio(
            (hls.audioTracks ?? []).map((track, index) => ({
              index,
              label: track.name || track.lang || `${t('player.auto')} ${index + 1}`,
            })),
          );
          setHlsSubs(
            (hls.subtitleTracks ?? []).map((track, index) => ({
              index,
              label: track.name || track.lang || `${t('vod.subtitles')} ${index + 1}`,
            })),
          );
          hls.subtitleDisplay = true;
          attemptPlay();
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (cancelled || !data.fatal || !hls) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          onErrorRef.current?.(data.details || 'hls-error');
        });
        hls.attachMedia(video);
        hls.loadSource(src);
      } else if (format === 'hls' && video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src;
        video.load();
      } else {
        video.src = src;
        video.load();
      }
    };

    beginSource();

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleError);
      if (hls) {
        hls.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [src, format, t]);

  const applyLevel = useCallback((next: number): void => {
    setLevel(next);
    if (hlsRef.current) hlsRef.current.currentLevel = next;
  }, []);
  const applyAudio = useCallback((next: number): void => {
    setAudioIndex(next);
    if (hlsRef.current && next >= 0) hlsRef.current.audioTrack = next;
  }, []);
  const applySubtitle = useCallback((next: number): void => {
    setSubIndex(next);
    if (hlsRef.current) hlsRef.current.subtitleTrack = next;
  }, []);

  const cycleLevel = (): void => {
    if (levels.length === 0) return;
    const order = [-1, ...levels.map((item) => item.index)];
    const position = order.indexOf(level);
    applyLevel(order[(position + 1) % order.length] ?? -1);
  };
  const cycleAudio = (): void => {
    if (hlsAudio.length === 0) return;
    const order = [-1, ...hlsAudio.map((item) => item.index)];
    const position = order.indexOf(audioIndex);
    applyAudio(order[(position + 1) % order.length] ?? -1);
  };
  const cycleSubtitle = (): void => {
    if (hlsSubs.length === 0) return;
    const order = [-1, ...hlsSubs.map((item) => item.index)];
    const position = order.indexOf(subIndex);
    applySubtitle(order[(position + 1) % order.length] ?? -1);
  };

  const levelLabel = level < 0 ? t('player.auto') : levels.find((item) => item.index === level)?.label ?? t('player.auto');
  const audioLabel =
    audioIndex < 0 ? t('player.auto') : hlsAudio.find((item) => item.index === audioIndex)?.label ?? t('player.auto');
  const subtitleLabel =
    subIndex < 0 ? t('vod.subtitlesOff') : hlsSubs.find((item) => item.index === subIndex)?.label ?? t('vod.subtitlesOff');

  const containerStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    fontFamily: 'Inter_400Regular, system-ui, sans-serif',
  };
  const chipStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '5px 9px',
    borderRadius: 999,
    border: '1px solid rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(7,11,24,0.72)',
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: 600,
    cursor: 'pointer',
  };

  const totalSubtitles = hlsSubs.length > 0 ? hlsSubs.length : subtitles.length;
  const totalAudio = hlsAudio.length > 0 ? hlsAudio.length : audioTracks.length;

  return (
    <div style={containerStyle} data-testid="vod-player" data-player-state={playing ? 'playing' : loading ? 'loading' : 'paused'}>
      <style>{KEYFRAMES}</style>
      <video
        ref={videoRef}
        controls
        playsInline
        preload="metadata"
        style={{ width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000000', display: 'block' }}
        aria-label={title ? `${t('player.videoArea')}: ${title}` : t('player.videoArea')}
      />

      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0) 100%)',
          pointerEvents: 'none',
        }}
      >
        <span style={{ color: '#FFFFFF', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title ?? ''}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, pointerEvents: 'auto', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {levels.length > 0 ? (
            <button type="button" onClick={cycleLevel} style={chipStyle} aria-label={t('player.quality')}>
              <Ionicons name="speedometer-outline" size={13} color="#FFFFFF" />
              {levelLabel}
            </button>
          ) : null}
          {totalAudio > 0 ? (
            <button type="button" onClick={cycleAudio} style={chipStyle} aria-label={t('vod.audio')}>
              <Ionicons name="volume-high-outline" size={13} color="#FFFFFF" />
              {audioLabel}
            </button>
          ) : null}
          {totalSubtitles > 0 ? (
            <button type="button" onClick={cycleSubtitle} style={chipStyle} aria-label={t('vod.subtitles')}>
              <Ionicons name="text-outline" size={13} color="#FFFFFF" />
              {subtitleLabel}
            </button>
          ) : null}
        </div>
      </div>

      {needsInteraction ? (
        <button
          type="button"
          onClick={() => {
            setNeedsInteraction(false);
            videoRef.current?.play().catch(() => undefined);
          }}
          aria-label={t('vod.tapToPlay')}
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
          {t('vod.tapToPlay')}
        </button>
      ) : loading ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: '3px solid rgba(255,255,255,0.25)',
              borderTopColor: '#FFFFFF',
              animation: 'jv-vod-spin 0.9s linear infinite',
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
