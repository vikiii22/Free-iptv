import { Ionicons } from '@expo/vector-icons';
import Hls from 'hls.js';
import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { trackLabel } from '@/features/player/trackLabel';
import type { PlayerVodProps, VodReloadSourceOptions, VodSubtitleCue } from './playerVod.types';

interface TrackOption {
  index: number;
  label: string;
}

interface MpegtsPlayer {
  on(event: string, listener: (...args: unknown[]) => void): void;
  attachMediaElement(element: HTMLMediaElement): void;
  load(): void;
  play(): Promise<void> | void;
  pause(): void;
  unload(): void;
  detachMediaElement(): void;
  destroy(): void;
}

const KEYFRAMES = `@keyframes jv-vod-spin { to { transform: rotate(360deg); } }`;
const SUBTITLE_WINDOW_SECONDS = 30;

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const total = Math.floor(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function PlayerVod({
  src,
  format,
  title,
  startPosition = 0,
  durationSeconds = null,
  subtitles = [],
  audioTracks = [],
  audioTrack = null,
  subtitleTrack = null,
  onReloadSource,
  onSelectSubtitleTrack,
  loadSubtitles,
  onPlaying,
  onProgress,
  onEnded,
  onError,
}: PlayerVodProps): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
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

  const isTranscode = format === 'transcode';
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => (isTranscode ? startPosition : 0));
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [levels, setLevels] = useState<TrackOption[]>([]);
  const [level, setLevel] = useState(-1);
  const [hlsAudio, setHlsAudio] = useState<TrackOption[]>([]);
  const [hlsSubs, setHlsSubs] = useState<TrackOption[]>([]);
  const [audioIndex, setAudioIndex] = useState(-1);
  const [subIndex, setSubIndex] = useState(-1);
  const [subtitleCues, setSubtitleCues] = useState<VodSubtitleCue[]>([]);
  const [menu, setMenu] = useState<'quality' | 'audio' | 'subtitles' | null>(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  const startRef = useRef(startPosition);
  startRef.current = startPosition;
  const stateRef = useRef({
    isTranscode,
    total: 0,
    startPosition,
    audioTrack,
    subtitleTrack,
  });
  const reloadRef = useRef(onReloadSource);
  reloadRef.current = onReloadSource;

  const baseDuration = durationSeconds && durationSeconds > 0 ? durationSeconds : 0;
  const totalDuration = useMemo(() => {
    if (isTranscode) return baseDuration || mediaDuration;
    return mediaDuration > 0 ? mediaDuration : baseDuration;
  }, [baseDuration, isTranscode, mediaDuration]);
  stateRef.current = { isTranscode, total: totalDuration, startPosition, audioTrack, subtitleTrack };

  const displayPosition = useCallback(
    (raw: number): number => {
      const state = stateRef.current;
      if (!state.isTranscode) return raw;
      const value = state.startPosition + raw;
      return state.total > 0 ? Math.min(state.total, value) : value;
    },
    [],
  );

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const subtitleTrackRef = useRef(subtitleTrack);
  subtitleTrackRef.current = subtitleTrack;
  const loadSubtitlesRef = useRef(loadSubtitles);
  loadSubtitlesRef.current = loadSubtitles;
  const subtitleSourceRef = useRef('');
  const subtitleGenRef = useRef(0);
  const subtitleLoadingRef = useRef(false);
  const subtitleLoadedUntilRef = useRef(0);
  const subtitleRetryAtRef = useRef(0);

  const requestSubtitleWindow = useCallback((position: number, forceStart?: number): void => {
    const state = stateRef.current;
    const track = subtitleTrackRef.current;
    const loader = loadSubtitlesRef.current;
    if (!state.isTranscode || track === null || track < 0 || !loader) return;
    if (state.total > 0 && position >= state.total - 0.5 && forceStart === undefined) return;
    if (subtitleLoadingRef.current) return;
    if (Date.now() < subtitleRetryAtRef.current) return;
    const loadedUntil = subtitleLoadedUntilRef.current;
    if (forceStart === undefined && loadedUntil > position && position + 7 < loadedUntil) return;
    const start = forceStart !== undefined ? forceStart : loadedUntil <= position ? position : loadedUntil;
    if (state.total > 0 && start >= state.total - 0.5) return;
    const startAt = Math.max(0, Math.round(start * 10) / 10);
    const generation = subtitleGenRef.current;
    const requestTrack = track;
    subtitleLoadingRef.current = true;
    void loader(requestTrack, startAt, SUBTITLE_WINDOW_SECONDS)
      .then((cues) => {
        if (subtitleGenRef.current !== generation) return;
        subtitleLoadingRef.current = false;
        const total = stateRef.current.total;
        const end = startAt + SUBTITLE_WINDOW_SECONDS;
        subtitleLoadedUntilRef.current = total > 0 ? Math.min(total, end) : end;
        if (cues.length > 0) {
          setSubtitleCues((current) => {
            const seen = new Set(current.map((cue) => `${cue.start.toFixed(2)}|${cue.end.toFixed(2)}|${cue.text}`));
            const merged = [...current];
            for (const cue of cues) {
              const key = `${cue.start.toFixed(2)}|${cue.end.toFixed(2)}|${cue.text}`;
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(cue);
              }
            }
            merged.sort((first, second) => first.start - second.start);
            return merged;
          });
        }
      })
      .catch(() => {
        if (subtitleGenRef.current !== generation) return;
        subtitleLoadingRef.current = false;
        subtitleRetryAtRef.current = Date.now() + 5000;
        subtitleLoadedUntilRef.current = loadedUntil;
      });
  }, []);

  useEffect(() => {
    const sourceChanged = subtitleSourceRef.current !== src;
    subtitleSourceRef.current = src;
    subtitleGenRef.current += 1;
    subtitleLoadingRef.current = false;
    subtitleLoadedUntilRef.current = 0;
    subtitleRetryAtRef.current = 0;
    setSubtitleCues([]);
    if (!isTranscode || subtitleTrack === null || subtitleTrack < 0 || !loadSubtitles) return;
    const start = sourceChanged ? Math.max(0, startPosition) : Math.max(0, currentTimeRef.current);
    requestSubtitleWindow(start, start);
  }, [src, isTranscode, subtitleTrack, loadSubtitles, startPosition, requestSubtitleWindow]);

  const activeSubtitleText = useMemo(() => {
    if (!isTranscode || subtitleTrack === null || subtitleTrack < 0 || subtitleCues.length === 0) return '';
    return subtitleCues
      .filter((cue) => currentTime >= cue.start && currentTime < cue.end)
      .map((cue) => cue.text)
      .join('\n');
  }, [currentTime, isTranscode, subtitleCues, subtitleTrack]);

  useEffect(() => {
    const onFullscreenChange = (): void => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setLoading(true);
    setPlaying(false);
    setNeedsInteraction(false);
    setLevels([]);
    setLevel(-1);
    setHlsAudio([]);
    setHlsSubs([]);
    setAudioIndex(-1);
    setSubIndex(-1);
    setMenu(null);
    setScrubValue(null);
    setMediaDuration(0);
    setCurrentTime(isTranscode ? startRef.current : 0);

    let cancelled = false;
    let hls: Hls | null = null;
    let mpegPlayer: MpegtsPlayer | null = null;
    let mediaRecoveries = 0;
    let endedNotified = false;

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
      if (Number.isFinite(video.duration) && video.duration > 0) setMediaDuration(video.duration);
      if (!isTranscode) {
        const target = startRef.current;
        if (target > 0 && Number.isFinite(target)) {
          const duration = Number.isFinite(video.duration) ? video.duration : 0;
          if (!duration || target < duration - 2) {
            try {
              video.currentTime = target;
            } catch {
              // El navegador aún no permite seek.
            }
          }
        }
        setCurrentTime(video.currentTime || target || 0);
      }
      if (format !== 'hls') setLoading(false);
      attemptPlay();
    };
    const handleDurationChange = (): void => {
      if (!cancelled && Number.isFinite(video.duration) && video.duration > 0) {
        setMediaDuration(video.duration);
      }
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
      const absolute = displayPosition(video.currentTime);
      setCurrentTime(absolute);
      currentTimeRef.current = absolute;
      requestSubtitleWindow(absolute);
      const duration = stateRef.current.total;
      onProgressRef.current?.(absolute, duration);
    };
    const notifyEnded = (): void => {
      if (cancelled || endedNotified) return;
      endedNotified = true;
      setPlaying(false);
      const absolute = displayPosition(video.currentTime);
      onEndedRef.current?.(absolute, stateRef.current.total);
    };
    const handleEnded = (): void => {
      if (cancelled) return;
      notifyEnded();
    };
    const handleVideoError = (): void => {
      if (cancelled || isTranscode) return;
      onErrorRef.current?.('video-error');
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('durationchange', handleDurationChange);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('pause', handlePause);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleVideoError);

    const syncHlsTracks = (instance: Hls): void => {
      setLevels(
        instance.levels.map((item, index) => ({
          index,
          label: item.height ? `${item.height}p` : `${Math.round((item.bitrate ?? 0) / 1000)} kbps`,
        })),
      );
      setHlsAudio(
        (instance.audioTracks ?? []).map((track, index) => ({
          index,
          label: trackLabel(track.name, track.lang, `${t('vod.audio')} ${index + 1}`),
        })),
      );
      setHlsSubs(
        (instance.subtitleTracks ?? []).map((track, index) => ({
          index,
          label: trackLabel(track.name, track.lang, `${t('vod.subtitles')} ${index + 1}`),
        })),
      );
    };

    if (format === 'hls' && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 60 });
      hlsRef.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled || !hls) return;
        syncHlsTracks(hls);
        hls.subtitleDisplay = true;
        hls.subtitleTrack = -1;
        setLoading(false);
        attemptPlay();
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
        if (!cancelled && hls) syncHlsTracks(hls);
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        if (!cancelled && hls) syncHlsTracks(hls);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal || !hls) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 3) {
          mediaRecoveries += 1;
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
    } else if (format === 'file') {
      video.src = src;
      video.load();
    } else if (format === 'transcode') {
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
            { type: 'mpegts', isLive: true, url: src },
            {
              enableWorker: false,
              enableStashBuffer: true,
              stashInitialSize: 1024,
              lazyLoad: false,
              liveBufferLatencyChasing: false,
            },
          );
          const player = mpegPlayer;
          player.on(mpegts.Events.ERROR, (...args: unknown[]) => {
            if (cancelled) return;
            const errorText = args.map((value) => String(value ?? '')).join(' ');
            const absolute = displayPosition(video.currentTime);
            const total = stateRef.current.total;
            const earlyEof = /EarlyEof|Early-EOF/i.test(errorText);
            if (earlyEof && (video.ended || (total > 0 && absolute >= total - 4))) {
              notifyEnded();
              return;
            }
            onErrorRef.current?.('transcode-error');
          });
          player.on(mpegts.Events.LOADING_COMPLETE, () => {
            if (cancelled) return;
            notifyEnded();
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
          if (!cancelled) onErrorRef.current?.('transcode-error');
        }
      })();
    } else {
      onErrorRef.current?.('unsupported');
    }

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('durationchange', handleDurationChange);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleVideoError);
      video.pause();
      video.removeAttribute('src');
      if (hls) {
        hls.destroy();
        hlsRef.current = null;
      }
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
      video.load();
    };
  }, [src, format, isTranscode, t, displayPosition, requestSubtitleWindow]);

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

  const reloadTranscode = useCallback(async (options: VodReloadSourceOptions): Promise<void> => {
    const reload = reloadRef.current;
    if (!reload) return;
    setMenu(null);
    setLoading(true);
    try {
      await reload(options);
    } catch {
      setLoading(false);
    }
  }, []);

  const seekTo = useCallback(
    (target: number): void => {
      const clamped = Math.max(0, totalDuration > 0 ? Math.min(totalDuration, target) : target);
      setScrubValue(null);
      if (stateRef.current.isTranscode) {
        void reloadTranscode({
          startSeconds: clamped,
          audioTrack: stateRef.current.audioTrack,
        });
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      try {
        video.currentTime = clamped;
      } catch {
        // Seek no disponible todavía.
      }
      setCurrentTime(clamped);
    },
    [reloadTranscode, totalDuration],
  );

  const commitScrub = useCallback((): void => {
    if (scrubValue === null) return;
    seekTo(scrubValue);
  }, [scrubValue, seekTo]);

  const selectAudio = useCallback(
    (index: number): void => {
      setMenu(null);
      if (isTranscode) {
        void reloadTranscode({
          startSeconds: currentTime,
          audioTrack: index < 0 ? null : index,
        });
        return;
      }
      setAudioIndex(index);
      if (hlsRef.current) hlsRef.current.audioTrack = index;
    },
    [currentTime, isTranscode, reloadTranscode],
  );

  const selectSubtitle = useCallback(
    (index: number): void => {
      setMenu(null);
      if (isTranscode) {
        onSelectSubtitleTrack?.(index < 0 ? null : index);
        return;
      }
      setSubIndex(index);
      if (hlsRef.current) {
        hlsRef.current.subtitleDisplay = true;
        hlsRef.current.subtitleTrack = index;
      }
    },
    [isTranscode, onSelectSubtitleTrack, reloadTranscode],
  );

  const selectLevel = useCallback((index: number): void => {
    setMenu(null);
    setLevel(index);
    if (hlsRef.current) hlsRef.current.currentLevel = index;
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

  const togglePictureInPicture = useCallback(async (): Promise<void> => {
    const video = videoRef.current as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | null;
    if (!video?.requestPictureInPicture) return;
    try {
      const pipDocument = document as Document & {
        pictureInPictureElement?: Element | null;
        exitPictureInPicture?: () => Promise<void>;
      };
      if (pipDocument.pictureInPictureElement) await pipDocument.exitPictureInPicture?.();
      else await video.requestPictureInPicture();
    } catch {
      // PiP no disponible en este navegador/contexto.
    }
  }, []);

  const toggleFullscreen = useCallback((): void => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    else void container.requestFullscreen?.().catch(() => undefined);
  }, []);

  const pipEnabled = useMemo(() => {
    if (typeof document === 'undefined') return false;
    return Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);
  }, []);

  const transcodeAudioTracks = useMemo<TrackOption[]>(
    () => audioTracks.map((label, index) => ({ index, label: label || `${t('vod.audio')} ${index + 1}` })),
    [audioTracks, t],
  );
  const transcodeSubtitleTracks = useMemo<TrackOption[]>(
    () =>
      subtitles.map((item, index) => ({
        index: typeof item.index === 'number' ? item.index : index,
        label: item.label || item.lang || `${t('vod.subtitles')} ${index + 1}`,
      })),
    [subtitles, t],
  );
  const audioOptions = isTranscode ? transcodeAudioTracks : hlsAudio;
  const subtitleOptions = isTranscode ? transcodeSubtitleTracks : hlsSubs;
  const activeAudio = isTranscode ? (audioTrack ?? -1) : audioIndex;
  const activeSubtitle = isTranscode ? (subtitleTrack ?? -1) : subIndex;
  const showAudio = audioOptions.length > 1;
  const showSubtitle = subtitleOptions.length > 0;
  const showQuality = levels.length > 1;

  const levelLabel = level < 0 ? t('player.auto') : levels.find((item) => item.index === level)?.label ?? t('player.auto');
  const audioLabel =
    activeAudio < 0
      ? t('player.auto')
      : audioOptions.find((item) => item.index === activeAudio)?.label ?? t('player.auto');
  const subtitleLabel =
    activeSubtitle < 0
      ? t('vod.subtitlesOff')
      : subtitleOptions.find((item) => item.index === activeSubtitle)?.label ?? t('vod.subtitlesOff');

  const displayTime = scrubValue !== null ? scrubValue : currentTime;
  const rangeMax = totalDuration > 0 ? totalDuration : 1;
  const rangeValue = Math.max(0, Math.min(rangeMax, displayTime));

  const containerStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    userSelect: 'none',
    fontFamily: 'Inter_400Regular, system-ui, sans-serif',
  };
  const overlayText: CSSProperties = { color: '#FFFFFF', fontSize: 13, fontWeight: 600 };
  const iconButton: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    borderRadius: 10,
    border: 'none',
    background: 'transparent',
    color: '#FFFFFF',
    cursor: 'pointer',
    padding: 0,
  };
  const menuButton: CSSProperties = {
    ...iconButton,
    width: 'auto',
    padding: '0 9px',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: 'nowrap',
  };
  const menuStyle: CSSProperties = {
    position: 'absolute',
    right: 0,
    bottom: 42,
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
    zIndex: 6,
  };
  const menuItemStyle = (selected: boolean): CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: '8px 10px',
    borderRadius: 8,
    border: 'none',
    cursor: 'pointer',
    textAlign: 'left',
    fontSize: 12.5,
    fontWeight: 600,
    color: selected ? colors.primaryText : colors.text,
    backgroundColor: selected ? withAlpha(colors.primary, 0.16) : 'transparent',
  });

  const renderMenuItems = (
    options: TrackOption[],
    selected: number,
    onSelect: (index: number) => void,
    testPrefix: string,
    includeOff = false,
  ): React.JSX.Element => (
    <>
      {includeOff ? (
        <button
          type="button"
          role="menuitemradio"
          aria-checked={selected < 0}
          data-testid={`${testPrefix}-option-off`}
          onClick={() => onSelect(-1)}
          style={menuItemStyle(selected < 0)}
        >
          {t('vod.subtitlesOff')}
          {selected < 0 ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
        </button>
      ) : (
        <button
          type="button"
          role="menuitemradio"
          aria-checked={selected < 0}
          data-testid={`${testPrefix}-option-auto`}
          onClick={() => onSelect(-1)}
          style={menuItemStyle(selected < 0)}
        >
          {t('player.auto')}
          {selected < 0 ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
        </button>
      )}
      {options.map((item) => (
        <button
          key={item.index}
          type="button"
          role="menuitemradio"
          aria-checked={selected === item.index}
          data-testid={`${testPrefix}-option-${item.index}`}
          onClick={() => onSelect(item.index)}
          style={menuItemStyle(selected === item.index)}
        >
          {item.label}
          {selected === item.index ? <Ionicons name="checkmark" size={15} color={colors.primaryText} /> : null}
        </button>
      ))}
    </>
  );

  return (
    <div
      ref={containerRef}
      style={containerStyle}
      data-testid="vod-player"
      data-player-state={playing ? 'playing' : loading ? 'loading' : 'paused'}
    >
      <style>{KEYFRAMES}</style>
      <video
        ref={videoRef}
        controls={false}
        playsInline
        preload="metadata"
        onClick={togglePlay}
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
        <span style={{ ...overlayText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title ?? ''}
        </span>
      </div>

      {activeSubtitleText ? (
        <div
          data-testid="vod-subtitle-text"
          style={{
            position: 'absolute',
            left: '5%',
            right: '5%',
            bottom: 86,
            textAlign: 'center',
            color: '#FFFFFF',
            fontSize: 'clamp(14px, 2.2vw, 26px)',
            fontWeight: 600,
            lineHeight: 1.35,
            whiteSpace: 'pre-line',
            textShadow: '0 2px 4px rgba(0,0,0,0.95), 0 0 3px #000000',
            pointerEvents: 'none',
            zIndex: 4,
          }}
        >
          {activeSubtitleText}
        </div>
      ) : null}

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
          padding: '26px 10px 8px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          background: 'linear-gradient(0deg, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0) 100%)',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <input
          type="range"
          data-testid="vod-timeline"
          min={0}
          max={rangeMax}
          step={0.1}
          value={rangeValue}
          disabled={totalDuration <= 0}
          aria-label={t('player.seek')}
          onChange={(event) => setScrubValue(Number(event.target.value))}
          onPointerUp={commitScrub}
          onTouchEnd={commitScrub}
          onKeyUp={commitScrub}
          onBlur={commitScrub}
          style={{ width: '100%', margin: 0, accentColor: colors.accent, cursor: totalDuration > 0 ? 'pointer' : 'default' }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            data-testid="vod-play-button"
            onClick={togglePlay}
            style={iconButton}
            aria-label={playing ? t('player.pause') : t('player.play')}
            title={playing ? t('player.pause') : t('player.play')}
          >
            <Ionicons name={playing ? 'pause' : 'play'} size={21} color="#FFFFFF" />
          </button>
          <button
            type="button"
            onClick={toggleMute}
            style={iconButton}
            aria-label={muted ? t('player.unmute') : t('player.mute')}
            title={muted ? t('player.unmute') : t('player.mute')}
          >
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
            style={{ width: 70, accentColor: colors.accent, cursor: 'pointer' }}
          />
          <span style={{ ...overlayText, fontSize: 12, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {formatTime(displayTime)} / {formatTime(totalDuration)}
          </span>
          <div style={{ flex: 1 }} />
          {showAudio ? (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="vod-audio-button"
                onClick={() => setMenu((current) => (current === 'audio' ? null : 'audio'))}
                style={menuButton}
                aria-label={t('vod.audio')}
                aria-expanded={menu === 'audio'}
              >
                <Ionicons name="volume-high-outline" size={14} color="#FFFFFF" />
                <span style={{ ...overlayText, fontSize: 12 }}>{audioLabel}</span>
                <Ionicons name="chevron-up" size={13} color="#FFFFFF" />
              </button>
              {menu === 'audio' ? (
                <div role="menu" style={menuStyle}>
                  {renderMenuItems(audioOptions, activeAudio, selectAudio, 'vod-audio')}
                </div>
              ) : null}
            </div>
          ) : null}
          {showSubtitle ? (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="vod-subtitle-button"
                onClick={() => setMenu((current) => (current === 'subtitles' ? null : 'subtitles'))}
                style={menuButton}
                aria-label={t('vod.subtitles')}
                aria-expanded={menu === 'subtitles'}
              >
                <Ionicons name="text-outline" size={14} color="#FFFFFF" />
                <span style={{ ...overlayText, fontSize: 12 }}>{subtitleLabel}</span>
                <Ionicons name="chevron-up" size={13} color="#FFFFFF" />
              </button>
              {menu === 'subtitles' ? (
                <div role="menu" style={menuStyle}>
                  {renderMenuItems(subtitleOptions, activeSubtitle, selectSubtitle, 'vod-subtitle', true)}
                </div>
              ) : null}
            </div>
          ) : null}
          {showQuality ? (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="vod-quality-button"
                onClick={() => setMenu((current) => (current === 'quality' ? null : 'quality'))}
                style={menuButton}
                aria-label={t('player.quality')}
                aria-expanded={menu === 'quality'}
              >
                <span style={{ ...overlayText, fontSize: 12 }}>{levelLabel}</span>
                <Ionicons name="chevron-up" size={13} color="#FFFFFF" />
              </button>
              {menu === 'quality' ? (
                <div role="menu" style={menuStyle}>
                  {renderMenuItems(
                    levels,
                    level,
                    (index) => selectLevel(index),
                    'vod-quality',
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
          {pipEnabled ? (
            <button
              type="button"
              onClick={() => void togglePictureInPicture()}
              style={iconButton}
              aria-label={t('player.pictureInPicture')}
              title={t('player.pictureInPicture')}
            >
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
    </div>
  );
}
