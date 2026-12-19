import React, { useEffect, useRef } from 'react';
import { Animated, Platform, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';

interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({ width = '100%', height = 16, radius = 8, style }: SkeletonProps): React.JSX.Element {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const useNativeDriver = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.8, duration: 750, useNativeDriver }),
        Animated.timing(opacity, { toValue: 0.35, duration: 750, useNativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  const hiddenProps =
    Platform.OS === 'web'
      ? ({ 'aria-hidden': true } as Record<string, unknown>)
      : ({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as Record<
          string,
          unknown
        >);

  return (
    <Animated.View
      {...hiddenProps}
      style={[
        { width, height, borderRadius: radius, backgroundColor: colors.surface2, opacity },
        style,
      ]}
    />
  );
}
