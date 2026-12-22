import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  useVlcPlayer,
  useVlcPlayerEvent,
  useVlcPlayerStatus,
  VlcFullscreenModal,
  VlcPlayerView,
  type VlcError,
  type VlcLoadedInfo,
  type VlcStatus,
  type VlcTracksInfo,
} from 'rn-vlc-plyr';
import { usePlaybackWatchdog } from '@/features/player/usePlaybackWatchdog';
import { VLC_SURFACE_TYPE } from '@/features/player/vlcSurface';
import { VlcPlayerControls } from '@/features/player/VlcPlayerControls';
import { clampSeekSeconds } from '@/features/player/vlcSeek';
import type { PlayerVodProps } from './playerVod.types';

/**
 * Reproductor VOD nativo con VLC. Paridad con ExpoVodPlayer: play/pausa,
 * seek, progreso, fin, pistas de audio/subtítulos, fullscreen y watchdog.
 */
export function VlcVodPlayer({
  src,
  format,
  title,
  startPosition = 0,
  durationSeconds = null,
  fullscreen: fullscreenProp,
  onToggleFullscreen,
  onPlaying,
  onProgress,
  onEnded,
  onError,
}: PlayerVodProps): React.JSX.Element {
  const callbacks = useRef({ onPlaying, onProgress, onEnded, onError });
  callbacks.current = { onPlaying, onProgress, onEnded, onError };

  const source = useMemo(
    () => ({
      uri: src,
      title,
      vlcOptions: [':network-caching=1000'],
    }),
    [src, title],
  );
  const player = useVlcPlayer(source, (instance) => {
    instance.autoPlay = true;
    instance.loop = false;
    instance.muted = false;
    instance.timeUpdateInterval = 250;
    instance.reconnectOnResumeAfterMs = 0;
    instance.reloadOnStallAfterMs = 0;
  });
  const status: VlcStatus = useVlcPlayerStatus(player);
  const [muted, setMuted] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [mediaDurationMs, setMediaDurationMs] = useState(0);
  const [seekable, setSeekable] = useState(false);
  const [ended, setEnded] = useState(false);
  const [tracks, setTracks] = useState<VlcTracksInfo>({
    audioTracks: [],
    subtitleTracks: [],
    selectedAudioTrack: -1,
    selectedSubtitleTrack: -1,
  });
  const [internalFullscreen, setInternalFullscreen] = useState(false);
  const [seekResetKey, setSeekResetKey] = useState(0);
  const errorReportedRef = useRef(false);
  const isFullscreen = fullscreenProp ?? internalFullscreen;
  const usesModal = fullscreenProp === undefined;
  const playingReportedRef = useRef(false);
  const endedReportedRef = useRef(false);
  const initialSeekDoneRef = useRef(false);
  const lastProgressReportAtRef = useRef(0);
  const lastReportedSecondRef = useRef(-1);

  useEffect(() => {
    setMuted(false);
    setPositionMs(0);
    setMediaDurationMs(0);
    setSeekable(false);
    setEnded(false);
    setTracks({ audioTracks: [], subtitleTracks: [], selectedAudioTrack: -1, selectedSubtitleTrack: -1 });
    setInternalFullscreen(false);
    setSeekResetKey(0);
    errorReportedRef.current = false;
    playingReportedRef.current = false;
    endedReportedRef.current = false;
    initialSeekDoneRef.current = false;
    lastProgressReportAtRef.current = 0;
    lastReportedSecondRef.current = -1;
  }, [src]);

  const reportError = useCallback((message?: string): void => {
    if (errorReportedRef.current) return;
    errorReportedRef.current = true;
    callbacks.current.onError?.(message ?? 'playback-error');
  }, []);

  const handleWatchdogTimeout = useCallback((): void => {
    reportError('playback-timeout');
  }, [reportError]);

  const effectiveDurationSeconds =
    mediaDurationMs > 0
      ? mediaDurationMs / 1000
      : Number.isFinite(durationSeconds) && (durationSeconds ?? 0) > 0
        ? (durationSeconds as number)
        : 0;

  usePlaybackWatchdog({
    active: status !== 'error' && !ended,
    paused: status === 'paused' || status === 'stopped',
    ended,
    positionSeconds: () => player.currentTime / 1000,
    resetKey: seekResetKey,
    onTimeout: handleWatchdogTimeout,
  });

  useEffect(() => {
    if (status === 'playing' && !playingReportedRef.current) {
      playingReportedRef.current = true;
      callbacks.current.onPlaying?.();
    }
  }, [status]);

  const applyInitialSeek = useCallback(
    (info: VlcLoadedInfo): void => {
      setMediaDurationMs(info.duration > 0 ? info.duration : 0);
      setSeekable(info.isSeekable);
      if (
        initialSeekDoneRef.current ||
        format === 'transcode' ||
        !info.isSeekable ||
        !(startPosition > 0)
      ) {
        return;
      }
      initialSeekDoneRef.current = true;
      player.seek(startPosition * 1000);
      setPositionMs(startPosition * 1000);
    },
    [format, player, startPosition],
  );

  useVlcPlayerEvent(player, 'volumeChange', (event) => {
    setMuted(event.muted);
  });
  useVlcPlayerEvent(player, 'tracksChange', (event) => {
    setTracks(event);
  });
  useVlcPlayerEvent(player, 'loaded', (event: VlcLoadedInfo) => {
    applyInitialSeek(event);
  });
  useVlcPlayerEvent(player, 'timeUpdate', (event) => {
    setPositionMs(event.currentTime);
    if (event.duration > 0) setMediaDurationMs(event.duration);
    const seconds = event.currentTime / 1000;
    const now = Date.now();
    if (
      seconds !== lastReportedSecondRef.current &&
      (now - lastProgressReportAtRef.current >= 900 || Math.abs(seconds - lastReportedSecondRef.current) >= 1)
    ) {
      lastReportedSecondRef.current = seconds;
      lastProgressReportAtRef.current = now;
      const total = event.duration > 0 ? event.duration / 1000 : effectiveDurationSeconds;
      callbacks.current.onProgress?.(seconds, total);
    }
  });
  useVlcPlayerEvent(player, 'ended', () => {
    setEnded(true);
    if (endedReportedRef.current) return;
    endedReportedRef.current = true;
    const total = effectiveDurationSeconds || player.currentTime / 1000;
    callbacks.current.onEnded?.(total, total);
  });
  useVlcPlayerEvent(player, 'error', (error: VlcError) => {
    reportError(error.message || error.code);
  });

  const togglePlay = useCallback((): void => {
    if (status === 'playing' || status === 'opening' || status === 'buffering') {
      player.pause();
      return;
    }
    if (status === 'ended' || status === 'stopped') {
      setEnded(false);
      endedReportedRef.current = false;
    }
    player.play();
  }, [player, status]);

  const toggleMute = useCallback((): void => {
    const next = !muted;
    setMuted(next);
    player.muted = next;
  }, [muted, player]);

  const seek = useCallback(
    (seconds: number): void => {
      if (!seekable || format === 'transcode') return;
      const clamped = clampSeekSeconds(seconds, effectiveDurationSeconds);
      setPositionMs(clamped * 1000);
      setEnded(false);
      endedReportedRef.current = false;
      setSeekResetKey((value) => value + 1);
      player.seek(clamped * 1000);
    },
    [effectiveDurationSeconds, format, player, seekable],
  );

  const toggleFullscreen = useCallback((): void => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
      return;
    }
    setInternalFullscreen((value) => !value);
  }, [onToggleFullscreen]);

  const playing = status === 'playing' || status === 'opening' || status === 'buffering';
  const controls = (inModal: boolean) => (
    <VlcPlayerControls
      title={title}
      live={false}
      status={status}
      playing={playing}
      muted={muted}
      onTogglePlay={togglePlay}
      onToggleMute={toggleMute}
      fullscreen={inModal || isFullscreen}
      onToggleFullscreen={toggleFullscreen}
      seekable={seekable && format !== 'transcode'}
      positionSeconds={positionMs / 1000}
      durationSeconds={effectiveDurationSeconds}
      onSeek={seek}
      audioTracks={tracks.audioTracks}
      selectedAudioId={tracks.selectedAudioTrack}
      onSelectAudio={(id) => {
        player.setAudioTrack(id);
        setTracks((current) => ({ ...current, selectedAudioTrack: id }));
      }}
      subtitleTracks={tracks.subtitleTracks}
      selectedSubtitleId={tracks.selectedSubtitleTrack}
      onSelectSubtitle={(id) => {
        player.setSubtitleTrack(id);
        setTracks((current) => ({ ...current, selectedSubtitleTrack: id }));
      }}
      testIDPrefix={inModal ? 'vlc-vod-fullscreen' : 'vlc-vod'}
    />
  );

  return (
    <View style={styles.root} testID="vlc-vod-player">
      <VlcPlayerView
        player={player}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        surfaceType={VLC_SURFACE_TYPE}
      />
      {controls(false)}
      {usesModal ? (
        <VlcFullscreenModal
          visible={internalFullscreen}
          player={player}
          onClose={() => setInternalFullscreen(false)}
          resizeMode="contain"
          surfaceType={VLC_SURFACE_TYPE}
        >
          {controls(true)}
        </VlcFullscreenModal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
});
