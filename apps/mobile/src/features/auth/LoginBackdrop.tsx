import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useEffect, useMemo, useRef, type PropsWithChildren } from 'react';
import {
  Animated,
  ImageBackground,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { resolveMediaUrl } from '@/config';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

function VideoBackdrop({ uri }: { uri: string }): React.JSX.Element {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

interface LoginBackdropProps extends PropsWithChildren {
  style?: StyleProp<ViewStyle>;
}

export function LoginBackdrop({ children, style }: LoginBackdropProps): React.JSX.Element {
  const { theme, colors } = useTheme();
  const background = theme.login.background;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const useNativeDriver = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 9000, useNativeDriver }),
        Animated.timing(progress, { toValue: 0, duration: 9000, useNativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);

  const imageUri = resolveMediaUrl(background.imageUrl);
  const videoUri = resolveMediaUrl(background.videoUrl);
  const gradientColors = useMemo(() => {
    const list = background.colors.filter((color) => /^#[0-9a-fA-F]{6}$/.test(color));
    const safe = list.length >= 2 ? list : [colors.bg, colors.surface2];
    return safe as [string, string, ...string[]];
  }, [background.colors, colors.bg, colors.surface2]);

  const blobOne = {
    transform: [
      { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-28, 38] }) },
      { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-18, 28] }) },
      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
    ],
  };
  const blobTwo = {
    transform: [
      { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [24, -32] }) },
      { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [22, -24] }) },
      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1.1, 0.94] }) },
    ],
  };

  return (
    <View style={[styles.root, style]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {background.type === 'video' && videoUri ? (
          <>
            <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
            <VideoBackdrop uri={videoUri} />
          </>
        ) : background.type === 'image' && imageUri ? (
          <>
            <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
            <ImageBackground source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          </>
        ) : (
          <>
            <LinearGradient
              colors={gradientColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Animated.View
              style={[
                styles.blob,
                { backgroundColor: withAlpha(colors.primary, 0.38), top: -80, left: -70 },
                blobOne,
              ]}
            />
            <Animated.View
              style={[
                styles.blob,
                { backgroundColor: withAlpha(colors.accent, 0.22), bottom: -110, right: -80 },
                blobTwo,
              ]}
            />
          </>
        )}
        <LinearGradient
          colors={['transparent', withAlpha('#000000', 0.55)]}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden', backgroundColor: '#070B18' },
  content: { flex: 1, zIndex: 1 },
  blob: {
    position: 'absolute',
    width: 380,
    height: 380,
    borderRadius: 190,
  },
});
