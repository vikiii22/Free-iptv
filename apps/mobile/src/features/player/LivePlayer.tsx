import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEvent } from 'expo';
import type { LivePlayerProps } from './player.types';

/**
 * Reproductor nativo (Android/iOS/Android TV) basado en expo-video.
 * En web se usa LivePlayer.web.tsx (hls.js + controles propios).
 */
export function LivePlayer({ src, onPlaying, onError }: LivePlayerProps): React.JSX.Element {
  const player = useVideoPlayer(src, (instance) => {
    instance.loop = false;
    instance.play();
  });

  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  useEffect(() => {
    if (isPlaying) onPlaying?.();
  }, [isPlaying, onPlaying]);

  useEffect(() => {
    if (status === 'error') onError?.('playback-error');
  }, [status, onError]);

  return (
    <View style={styles.root}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        allowsPictureInPicture
        startsPictureInPictureAutomatically
      />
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
});
