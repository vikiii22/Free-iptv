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
import type { LivePlayerProps } from './player.types';
import { usePlaybackWatchdog } from './usePlaybackWatchdog';
import { VLC_SURFACE_TYPE } from './vlcSurface';
import { VlcPlayerControls } from './VlcPlayerControls';

/**
 * Reproductor nativo VLC para directo y catch-up. Los controles son propios
 * (rn-vlc-plyr solo pinta la superficie de vídeo).
 */
export function VlcLivePlayer({
  src,
  title,
  live = true,
  startMuted = false,
  fullscreen: fullscreenProp,
  onToggleFullscreen,
  onControlsVisibilityChange,
  onTvZap,
  onPlaying,
  onError,
}: LivePlayerProps): React.JSX.Element {
  const onPlayingRef = useRef(onPlaying);
  onPlayingRef.current = onPlaying;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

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
    instance.muted = startMuted;
    instance.timeUpdateInterval = 250;
    instance.reconnectOnResumeAfterMs = 0;
    instance.reloadOnStallAfterMs = 0;
  });
  const status: VlcStatus = useVlcPlayerStatus(player);
  const [muted, setMuted] = useState(Boolean(startMuted));
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [seekable, setSeekable] = useState(false);
  const [tracks, setTracks] = useState<VlcTracksInfo>({
    audioTracks: [],
    subtitleTracks: [],
    selectedAudioTrack: -1,
    selectedSubtitleTrack: -1,
  });
  const [internalFullscreen, setInternalFullscreen] = useState(false);
  const [seekResetKey, setSeekResetKey] = useState(0);
  const playingReportedRef = useRef(false);
  const errorReportedRef = useRef(false);
  const isFullscreen = fullscreenProp ?? internalFullscreen;
  const usesModal = fullscreenProp === undefined;

  useEffect(() => {
    setMuted(Boolean(startMuted));
    setPositionMs(0);
    setDurationMs(0);
    setSeekable(false);
    setTracks({ audioTracks: [], subtitleTracks: [], selectedAudioTrack: -1, selectedSubtitleTrack: -1 });
    setInternalFullscreen(false);
    setSeekResetKey(0);
    playingReportedRef.current = false;
    errorReportedRef.current = false;
  }, [src, startMuted]);

  const reportError = useCallback((message?: string): void => {
    if (errorReportedRef.current) return;
    errorReportedRef.current = true;
    onErrorRef.current?.(message ?? 'playback-error');
  }, []);

  useEffect(() => {
    if (status === 'playing' && !playingReportedRef.current) {
      playingReportedRef.current = true;
      onPlayingRef.current?.();
    }
  }, [status]);

  useEffect(() => {
    if (status === 'error') reportError('playback-error');
  }, [status, reportError]);

  const handleWatchdogTimeout = useCallback((): void => {
    reportError('playback-timeout');
  }, [reportError]);

  // 10 s sin primer frame/progreso; la pausa explícita no cuenta y se reinicia
  // al reanudar o al hacer seek.
  usePlaybackWatchdog({
    active: status !== 'error' && status !== 'ended',
    paused: status === 'paused',
    ended: status === 'ended',
    positionSeconds: () => player.currentTime / 1000,
    resetKey: seekResetKey,
    onTimeout: handleWatchdogTimeout,
  });

  useVlcPlayerEvent(player, 'volumeChange', (event) => {
    setMuted(event.muted);
  });
  useVlcPlayerEvent(player, 'tracksChange', (event) => {
    setTracks(event);
  });
  useVlcPlayerEvent(player, 'loaded', (event: VlcLoadedInfo) => {
    setDurationMs(event.duration > 0 ? event.duration : 0);
    setSeekable(event.isSeekable);
  });
  useVlcPlayerEvent(player, 'timeUpdate', (event) => {
    setPositionMs(event.currentTime);
    if (event.duration > 0) setDurationMs(event.duration);
  });
  useVlcPlayerEvent(player, 'error', (error: VlcError) => {
    reportError(error.message || error.code);
  });

  const togglePlay = useCallback((): void => {
    if (status === 'playing' || status === 'opening' || status === 'buffering') {
      player.pause();
    } else {
      player.play();
    }
  }, [player, status]);

  const toggleMute = useCallback((): void => {
    const next = !muted;
    setMuted(next);
    player.muted = next;
  }, [muted, player]);

  const seek = useCallback(
    (seconds: number): void => {
      setPositionMs(seconds * 1000);
      setSeekResetKey((value) => value + 1);
      player.seek(seconds * 1000);
    },
    [player],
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
      live={live}
      status={status}
      playing={playing}
      muted={muted}
      onTogglePlay={togglePlay}
      onToggleMute={toggleMute}
      fullscreen={inModal || isFullscreen}
      onToggleFullscreen={toggleFullscreen}
      onControlsVisibilityChange={onControlsVisibilityChange}
      onTvZap={isFullscreen ? onTvZap : undefined}
      seekable={!live && seekable}
      positionSeconds={positionMs / 1000}
      durationSeconds={durationMs / 1000}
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
      testIDPrefix={inModal ? 'vlc-live-fullscreen' : 'vlc-live'}
    />
  );

  return (
    <View style={styles.root} testID="vlc-live-player">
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
