import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import { useI18n } from '@/i18n';
import type { PlayerVodProps } from './playerVod.types';

/**
 * Reproductor VOD nativo (Android/iOS/Android TV) con expo-video.
 * En web se usa PlayerVod.web.tsx (hls.js para HLS y <video> para archivos).
 */
export function PlayerVod({
  src,
  title,
  startPosition = 0,
  audioTracks = [],
  subtitles = [],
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
  const [trackIndex, setTrackIndex] = useState(-1);
  const callbacks = useRef({ onPlaying, onProgress, onEnded, onError });
  callbacks.current = { onPlaying, onProgress, onEnded, onError };

  useEffect(() => {
    if (isPlaying) callbacks.current.onPlaying?.();
  }, [isPlaying]);

  useEffect(() => {
    if (status === 'error') callbacks.current.onError?.('native-playback-error');
  }, [status]);

  useEffect(() => {
    const timeSub = player.addListener('timeUpdate', (payload) => {
      callbacks.current.onProgress?.(payload.currentTime, Number.isFinite(player.duration) ? player.duration : 0);
    });
    const endSub = player.addListener('playToEnd', () => {
      const duration = Number.isFinite(player.duration) ? player.duration : 0;
      callbacks.current.onEnded?.(duration, duration);
    });
    return () => {
      timeSub.remove();
      endSub.remove();
    };
  }, [player]);

  const cycleTracks = useCallback(() => {
    const list = player.availableAudioTracks;
    if (list.length === 0) return;
    const next = (trackIndex + 1) % list.length;
    setTrackIndex(next);
    player.audioTrack = list[next] ?? null;
  }, [player, trackIndex]);

  const showTracks = player.availableAudioTracks.length > 0 && (audioTracks.length > 0 || subtitles.length > 0);

  return (
    <View style={styles.root} testID="vod-player-native">
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        allowsPictureInPicture
      />
      {title || showTracks ? (
        <View style={styles.topBar} pointerEvents="box-none">
          <RNText numberOfLines={1} style={styles.title}>
            {title ?? ''}
          </RNText>
          {showTracks ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('vod.audio')} onPress={cycleTracks} style={styles.trackButton}>
              <Ionicons name="volume-high-outline" size={14} color="#FFFFFF" />
              <RNText style={styles.trackText}>
                {trackIndex < 0 ? t('player.auto') : player.availableAudioTracks[trackIndex]?.name ?? t('player.auto')}
              </RNText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {status === 'loading' ? (
        <View pointerEvents="none" style={styles.loading}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}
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
