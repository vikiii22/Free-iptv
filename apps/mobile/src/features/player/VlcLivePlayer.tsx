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
import { NATIVE_LIVE_LOAD_TIMEOUT_MS } from './nativePlayback';
import type { LivePlayerProps } from './player.types';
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
  const [fullscreen, setFullscreen] = useState(false);
  const playingReportedRef = useRef(false);
  const errorReportedRef = useRef(false);
  const lastProgressAtRef = useRef(Date.now());
  const lastPositionRef = useRef(0);
  const sawProgressRef = useRef(false);

  useEffect(() => {
    setMuted(Boolean(startMuted));
    setPositionMs(0);
    setDurationMs(0);
    setSeekable(false);
    setTracks({ audioTracks: [], subtitleTracks: [], selectedAudioTrack: -1, selectedSubtitleTrack: -1 });
    setFullscreen(false);
    playingReportedRef.current = false;
    errorReportedRef.current = false;
    lastProgressAtRef.current = Date.now();
    lastPositionRef.current = 0;
    sawProgressRef.current = false;
  }, [src, startMuted]);

  const reportError = useCallback((message?: string): void => {
    if (errorReportedRef.current) return;
    errorReportedRef.current = true;
    onErrorRef.current?.(message ?? 'playback-error');
  }, []);

  useEffect(() => {
    if (status === 'playing' && !playingReportedRef.current) {
      playingReportedRef.current = true;
      lastProgressAtRef.current = Date.now();
      onPlayingRef.current?.();
    }
  }, [status]);

  // Si VLC no llega a reproducir ni a progresar en 10s, se trata como fallo.
  useEffect(() => {
    if (status === 'error' || status === 'ended' || status === 'paused') return undefined;
    const checking = status === 'idle' || status === 'opening' || status === 'buffering' || status === 'playing';
    if (!checking) return undefined;
    const now = Date.now();
    if (lastProgressAtRef.current === 0) lastProgressAtRef.current = now;
    const elapsed = now - lastProgressAtRef.current;
    const remaining = Math.max(0, NATIVE_LIVE_LOAD_TIMEOUT_MS - elapsed);
    const timer = setTimeout(() => {
      if (errorReportedRef.current) return;
      if (status === 'playing' && sawProgressRef.current) {
        // El progreso real se comprueba abajo con timeUpdate; si sigue sin avanzar, falla.
        if (Date.now() - lastProgressAtRef.current >= NATIVE_LIVE_LOAD_TIMEOUT_MS) {
          reportError('playback-timeout');
        }
        return;
      }
      if (status === 'playing' && !sawProgressRef.current) {
        // Algunos streams live no exponen currentTime fiable; si el estado es playing
        // se considera reproduciendo y no se corta por tiempo.
        return;
      }
      reportError('playback-timeout');
    }, remaining);
    return () => clearTimeout(timer);
  }, [durationMs, positionMs, reportError, status]);

  // Segunda vigilancia para cortes tras haber avanzado la posición (VOD/catch-up).
  useEffect(() => {
    if (!sawProgressRef.current || status === 'paused' || status === 'ended' || status === 'error') return undefined;
    const interval = setInterval(() => {
      if (errorReportedRef.current) return;
      if (Date.now() - lastProgressAtRef.current >= NATIVE_LIVE_LOAD_TIMEOUT_MS) {
        reportError('playback-timeout');
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [reportError, status]);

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
    const seconds = event.currentTime / 1000;
    if (seconds - lastPositionRef.current >= 0.25) {
      sawProgressRef.current = true;
      lastPositionRef.current = seconds;
      lastProgressAtRef.current = Date.now();
    } else if (!sawProgressRef.current && event.currentTime > 0) {
      sawProgressRef.current = true;
      lastPositionRef.current = seconds;
      lastProgressAtRef.current = Date.now();
    }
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
      lastPositionRef.current = seconds;
      lastProgressAtRef.current = Date.now();
      sawProgressRef.current = true;
      player.seek(seconds * 1000);
    },
    [player],
  );

  const playing = status === 'playing' || status === 'opening' || status === 'buffering';
  const controls = (fullscreenMode: boolean) => (
    <VlcPlayerControls
      title={title}
      live={live}
      status={status}
      playing={playing}
      muted={muted}
      onTogglePlay={togglePlay}
      onToggleMute={toggleMute}
      fullscreen={fullscreenMode}
      onToggleFullscreen={() => setFullscreen((value) => !value)}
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
      testIDPrefix={fullscreenMode ? 'vlc-live-fullscreen' : 'vlc-live'}
    />
  );

  return (
    <View style={styles.root} testID="vlc-live-player">
      <VlcPlayerView player={player} style={StyleSheet.absoluteFill} resizeMode="contain" />
      {controls(false)}
      <VlcFullscreenModal
        visible={fullscreen}
        player={player}
        onClose={() => setFullscreen(false)}
        resizeMode="contain"
      >
        {controls(true)}
      </VlcFullscreenModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
});
