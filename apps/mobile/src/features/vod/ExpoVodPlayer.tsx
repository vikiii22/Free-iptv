import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type AudioTrack, type SubtitleTrack } from 'expo-video';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { useI18n } from '@/i18n';
import { TrackPickerModal } from '@/features/player/TrackPicker';
import { trackLabel } from '@/features/player/trackLabel';
import { usePlaybackWatchdog } from '@/features/player/usePlaybackWatchdog';
import type { PlayerVodProps } from './playerVod.types';

/**
 * Reproductor VOD nativo con expo-video (ExoPlayer en Android).
 */
export function ExpoVodPlayer({
  src,
  title,
  startPosition = 0,
  onPlaying,
  onProgress,
  onEnded,
  onError,
}: PlayerVodProps): React.JSX.Element {
  const { t } = useI18n();
  const player = useVideoPlayer(src, (instance) => {
    instance.loop = false;
    instance.timeUpdateEventInterval = 1;
    if (startPosition > 0) instance.currentTime = startPosition;
    instance.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [ended, setEnded] = useState(false);
  const [availableAudio, setAvailableAudio] = useState<AudioTrack[]>([]);
  const [availableSubtitles, setAvailableSubtitles] = useState<SubtitleTrack[]>([]);
  const [selectedAudio, setSelectedAudio] = useState<AudioTrack | null>(null);
  const [selectedSubtitle, setSelectedSubtitle] = useState<SubtitleTrack | null>(null);
  const [picker, setPicker] = useState<'audio' | 'subtitle' | null>(null);
  const callbacks = useRef({ onPlaying, onProgress, onEnded, onError });
  callbacks.current = { onPlaying, onProgress, onEnded, onError };

  useEffect(() => {
    setEnded(false);
  }, [src]);

  useEffect(() => {
    if (isPlaying) callbacks.current.onPlaying?.();
  }, [isPlaying]);

  useEffect(() => {
    if (status === 'error') callbacks.current.onError?.('playback-error');
  }, [status]);

  const handleWatchdogTimeout = useCallback((): void => {
    callbacks.current.onError?.('playback-timeout');
  }, []);

  usePlaybackWatchdog({
    active: status !== 'error',
    paused: status === 'readyToPlay' && !isPlaying && !ended,
    ended,
    positionSeconds: () => player.currentTime,
    onTimeout: handleWatchdogTimeout,
  });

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

  useEffect(() => {
    const timeSub = player.addListener('timeUpdate', (payload) => {
      callbacks.current.onProgress?.(payload.currentTime, Number.isFinite(player.duration) ? player.duration : 0);
    });
    const endSub = player.addListener('playToEnd', () => {
      const duration = Number.isFinite(player.duration) ? player.duration : 0;
      setEnded(true);
      callbacks.current.onEnded?.(duration, duration);
    });
    return () => {
      timeSub.remove();
      endSub.remove();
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

  return (
    <View style={styles.root} testID="vod-player-native">
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        allowsPictureInPicture
      />
      {title || showAudioButton || showSubtitleButton ? (
        <View style={styles.topBar} pointerEvents="box-none">
          <RNText numberOfLines={1} style={styles.title}>
            {title ?? ''}
          </RNText>
          {showAudioButton ? (
            <Pressable
              testID="vod-audio-button"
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
              testID="vod-subtitle-button"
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
          testID: `vod-audio-option-${index}`,
          onPress: () => {
            player.audioTrack = track;
            setSelectedAudio(track);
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
            testID: 'vod-subtitle-option-off',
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
            testID: `vod-subtitle-option-${index}`,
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
