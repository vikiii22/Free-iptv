import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { useVideoPlayer, VideoView, type AudioTrack, type SubtitleTrack } from 'expo-video';
import { useEvent } from 'expo';
import { useI18n } from '@/i18n';
import { TrackPickerModal } from './TrackPicker';
import { NATIVE_LIVE_LOAD_TIMEOUT_MS, buildNativeVideoSource } from './nativePlayback';
import { trackLabel } from './trackLabel';
import { liveBufferPresets, normalizeLiveBufferSeconds } from './liveBuffer';
import { usePlaybackWatchdog } from './usePlaybackWatchdog';
import type { LivePlayerProps } from './player.types';

/**
 * Reproductor nativo ExoPlayer (Android/iOS/Android TV) basado en expo-video.
 */
export function ExpoLivePlayer({ src, title, live = true, startMuted = false, contentType = 'auto', bufferSeconds: bufferSecondsProp, onBufferSecondsChange, onPlaying, onError }: LivePlayerProps): React.JSX.Element {
  const { t } = useI18n();
  const player = useVideoPlayer(
    contentType === 'auto' ? src : buildNativeVideoSource(src, contentType),
    (instance) => {
      instance.loop = false;
      instance.muted = startMuted;
      instance.play();
    },
  );

  const [bufferSeconds, setBufferSeconds] = useState(() => normalizeLiveBufferSeconds(bufferSecondsProp));
  useEffect(() => {
    setBufferSeconds(normalizeLiveBufferSeconds(bufferSecondsProp));
  }, [bufferSecondsProp]);
  useEffect(() => {
    try {
      player.bufferOptions = {
        preferredForwardBufferDuration: bufferSeconds,
        minBufferForPlayback: Math.min(2, Math.max(1, Math.floor(bufferSeconds / 2))),
        waitsToMinimizeStalling: true,
      };
    } catch {
      // El reproductor nativo puede no soportar bufferOptions en esta plataforma.
    }
  }, [player, bufferSeconds]);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [availableAudio, setAvailableAudio] = useState<AudioTrack[]>([]);
  const [availableSubtitles, setAvailableSubtitles] = useState<SubtitleTrack[]>([]);
  const [selectedAudio, setSelectedAudio] = useState<AudioTrack | null>(null);
  const [selectedSubtitle, setSelectedSubtitle] = useState<SubtitleTrack | null>(null);
  const [picker, setPicker] = useState<'audio' | 'subtitle' | 'settings' | null>(null);
  const [firstFrameRendered, setFirstFrameRendered] = useState(false);
  const firstFrameRef = useRef(false);
  const [ended, setEnded] = useState(false);
  const errorReportedRef = useRef(false);

  useEffect(() => {
    firstFrameRef.current = false;
    setFirstFrameRendered(false);
    setEnded(false);
    errorReportedRef.current = false;
  }, [src]);

  const reportError = useCallback((message: string): void => {
    if (errorReportedRef.current) return;
    errorReportedRef.current = true;
    onErrorRef.current?.(message);
  }, []);

  useEffect(() => {
    if (isPlaying) onPlaying?.();
  }, [isPlaying, onPlaying]);

  useEffect(() => {
    if (status === 'error') reportError('playback-error');
  }, [status, reportError]);

  useEffect(() => {
    const endSub = player.addListener('playToEnd', () => {
      // En un directo playToEnd puede dispararse al cortarse la señal; solo se
      // considera fin real en contenido VOD/catch-up ya iniciado.
      if (!live && firstFrameRef.current) setEnded(true);
    });
    return () => endSub.remove();
  }, [live, player]);

  // Si no llega el primer frame en 10 s (p. ej. códec no soportado o upstream
  // colgado), se trata como fallo para que el dispatcher pruebe VLC o la
  // siguiente variante nativa.
  useEffect(() => {
    if (firstFrameRendered || ended) return undefined;
    const timer = setTimeout(() => {
      reportError('playback-timeout');
    }, NATIVE_LIVE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [firstFrameRendered, ended, reportError, src]);

  // Tras el primer frame, si la posición deja de avanzar durante 10 s se
  // considera reproducción colgada. No corre en pausa explícita ni al terminar.
  const handleWatchdogTimeout = useCallback((): void => {
    reportError('playback-timeout');
  }, [reportError]);
  usePlaybackWatchdog({
    active: firstFrameRendered && status !== 'error' && !ended,
    paused: status === 'readyToPlay' && !isPlaying && !ended,
    ended,
    positionSeconds: () => player.currentTime,
    onTimeout: handleWatchdogTimeout,
  });

  const handleFirstFrameRender = useCallback((): void => {
    firstFrameRef.current = true;
    setFirstFrameRendered(true);
  }, []);

  useEffect(() => {
    const sync = (): void => {
      setAvailableAudio([...(player.availableAudioTracks ?? [])]);
      setAvailableSubtitles([...(player.availableSubtitleTracks ?? [])]);
      setSelectedAudio(player.audioTrack ?? null);
      setSelectedSubtitle(player.subtitleTrack ?? null);
    };
    sync();
    const subs = [
      player.addListener('sourceLoad', sync),
      player.addListener('availableAudioTracksChange', sync),
      player.addListener('availableSubtitleTracksChange', sync),
      player.addListener('audioTrackChange', (payload) => setSelectedAudio(payload.audioTrack)),
      player.addListener('subtitleTrackChange', (payload) => setSelectedSubtitle(payload.subtitleTrack)),
    ];
    return () => {
      for (const subscription of subs) subscription.remove();
    };
  }, [player]);

  const audioLabelFor = useCallback(
    (track: AudioTrack | null, index: number): string => {
      if (!track) return t('player.auto');
      return trackLabel(track.name ?? track.label, track.language, `${t('vod.audio')} ${index + 1}`);
    },
    [t],
  );
  const subtitleLabelFor = useCallback(
    (track: SubtitleTrack | null, index: number): string => {
      if (!track) return t('vod.subtitlesOff');
      return trackLabel(track.name ?? track.label, track.language, `${t('vod.subtitles')} ${index + 1}`);
    },
    [t],
  );

  const activeAudioIndex = selectedAudio
    ? availableAudio.findIndex((track) => track.id === selectedAudio.id && track.language === selectedAudio.language)
    : -1;
  const activeSubtitleIndex = selectedSubtitle
    ? availableSubtitles.findIndex(
        (track) => track.id === selectedSubtitle.id && track.language === selectedSubtitle.language,
      )
    : -1;
  const showAudioButton = availableAudio.length > 1;
  const showSubtitleButton = availableSubtitles.length > 0;
  const showTopBar = Boolean(title) || showAudioButton || showSubtitleButton || live;

  return (
    <View style={styles.root}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        allowsPictureInPicture
        startsPictureInPictureAutomatically
        onFirstFrameRender={handleFirstFrameRender}
      />
      {showTopBar ? (
        <View style={styles.topBar} pointerEvents="box-none">
          <RNText numberOfLines={1} style={styles.title}>
            {title ?? ''}
          </RNText>
          {live ? (
            <Pressable
              testID="live-settings-button"
              accessibilityRole="button"
              accessibilityLabel={t('player.settings')}
              onPress={() => setPicker('settings')}
              style={styles.trackButton}
            >
              <Ionicons name="options-outline" size={14} color="#FFFFFF" />
              <RNText style={styles.trackText}>{bufferSeconds}s</RNText>
            </Pressable>
          ) : null}
          {showAudioButton ? (
            <Pressable
              testID="live-audio-button"
              accessibilityRole="button"
              accessibilityLabel={t('vod.audio')}
              onPress={() => setPicker('audio')}
              style={styles.trackButton}
            >
              <Ionicons name="volume-high-outline" size={14} color="#FFFFFF" />
              <RNText style={styles.trackText}>
                {audioLabelFor(selectedAudio, activeAudioIndex < 0 ? 0 : activeAudioIndex)}
              </RNText>
            </Pressable>
          ) : null}
          {showSubtitleButton ? (
            <Pressable
              testID="live-subtitle-button"
              accessibilityRole="button"
              accessibilityLabel={t('vod.subtitles')}
              onPress={() => setPicker('subtitle')}
              style={styles.trackButton}
            >
              <Ionicons name="text-outline" size={14} color="#FFFFFF" />
              <RNText style={styles.trackText}>{subtitleLabelFor(selectedSubtitle, activeSubtitleIndex)}</RNText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {status === 'loading' ? (
        <View pointerEvents="none" style={styles.loading}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}
      <TrackPickerModal
        visible={picker === 'audio'}
        title={t('vod.audio')}
        onClose={() => setPicker(null)}
        options={availableAudio.map((track, index) => ({
          key: track.id ?? `${track.language}:${index}`,
          label: audioLabelFor(track, index),
          active: activeAudioIndex === index,
          testID: `live-audio-option-${index}`,
          onPress: () => {
            player.audioTrack = track;
            setSelectedAudio(track);
            setPicker(null);
          },
        }))}
      />
      <TrackPickerModal
        visible={picker === 'settings'}
        title={t('player.buffer')}
        onClose={() => setPicker(null)}
        options={liveBufferPresets().map((seconds) => ({
          key: String(seconds),
          label: `${seconds} s`,
          active: bufferSeconds === seconds,
          testID: `live-buffer-option-${seconds}`,
          onPress: () => {
            const next = normalizeLiveBufferSeconds(seconds);
            setBufferSeconds(next);
            onBufferSecondsChange?.(next);
            setPicker(null);
          },
        }))}
      />
      <TrackPickerModal
        visible={picker === 'subtitle'}
        title={t('vod.subtitles')}
        onClose={() => setPicker(null)}
        options={[
          {
            key: 'off',
            label: t('vod.subtitlesOff'),
            active: activeSubtitleIndex < 0,
            onPress: () => {
              player.subtitleTrack = null;
              setSelectedSubtitle(null);
              setPicker(null);
            },
          },
          ...availableSubtitles.map((track, index) => ({
            key: track.id ?? `${track.language}:${index}`,
            label: subtitleLabelFor(track, index),
            active: activeSubtitleIndex === index,
            testID: `live-subtitle-option-${index}`,
            onPress: () => {
              player.subtitleTrack = track;
              setSelectedSubtitle(track);
              setPicker(null);
            },
          })),
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  loading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  title: { flex: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  trackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: 'rgba(7,11,24,0.72)',
  },
  trackText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '600' },
});
