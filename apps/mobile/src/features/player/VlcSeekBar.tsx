import { formatVlcTime } from 'rn-vlc-plyr';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  useTVEventHandler,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { clampSeekSeconds, seekStepSeconds } from './vlcSeek';

interface VlcSeekBarProps {
  positionSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
  testID?: string;
}

export function VlcSeekBar({
  positionSeconds,
  durationSeconds,
  onSeek,
  testID = 'vlc-seek-bar',
}: VlcSeekBarProps): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const [focused, setFocused] = useState(false);
  const [dragSeconds, setDragSeconds] = useState<number | null>(null);
  const widthRef = useRef(1);
  const focusedRef = useRef(false);
  const durationRef = useRef(durationSeconds);
  durationRef.current = durationSeconds;
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const previewSeconds = dragSeconds ?? positionSeconds;
  const previewRef = useRef(previewSeconds);
  previewRef.current = previewSeconds;

  useEffect(() => {
    setDragSeconds(null);
  }, [positionSeconds]);

  const secondsFromX = useCallback((x: number): number => {
    const duration = durationRef.current;
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, x / Math.max(1, widthRef.current)));
    return clampSeekSeconds(ratio * duration, duration);
  }, []);

  const commitSeek = useCallback((seconds: number): void => {
    const clamped = clampSeekSeconds(seconds, durationRef.current);
    setDragSeconds(clamped);
    onSeekRef.current(clamped);
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          setDragSeconds(secondsFromX(event.nativeEvent.locationX));
        },
        onPanResponderMove: (event) => {
          setDragSeconds(secondsFromX(event.nativeEvent.locationX));
        },
        onPanResponderRelease: (event) => {
          commitSeek(secondsFromX(event.nativeEvent.locationX));
        },
        onPanResponderTerminate: () => {
          setDragSeconds(null);
        },
      }),
    [commitSeek, secondsFromX],
  );

  useTVEventHandler((event) => {
    if (!focusedRef.current) return;
    const duration = durationRef.current;
    if (!Number.isFinite(duration) || duration <= 0) return;
    if (event.eventType === 'left' || event.eventType === 'right') {
      const direction = event.eventType === 'left' ? -1 : 1;
      const step = seekStepSeconds(duration);
      commitSeek(previewRef.current + direction * step);
    }
  });

  const onLayout = (event: LayoutChangeEvent): void => {
    widthRef.current = Math.max(1, event.nativeEvent.layout.width);
  };

  const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  const clampedPreview = clampSeekSeconds(previewSeconds, duration);
  const ratio = duration > 0 ? Math.min(1, Math.max(0, clampedPreview / duration)) : 0;
  const step = seekStepSeconds(duration);

  return (
    <View style={styles.root}>
      <Pressable
        testID={testID}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('player.seek')}
        accessibilityValue={{
          min: 0,
          max: Math.round(duration),
          now: Math.round(clampedPreview),
          text: `${formatVlcTime(clampedPreview * 1000)} / ${formatVlcTime(duration * 1000)}`,
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') commitSeek(clampedPreview + step);
          if (event.nativeEvent.actionName === 'decrement') commitSeek(clampedPreview - step);
        }}
        focusable
        onFocus={() => {
          focusedRef.current = true;
          setFocused(true);
        }}
        onBlur={() => {
          focusedRef.current = false;
          setFocused(false);
          setDragSeconds(null);
        }}
        onLayout={onLayout}
        style={[
          styles.touchArea,
          {
            borderColor: focused ? colors.focus : 'transparent',
            borderRadius: radii.sm,
          },
        ]}
      >
        {/* El PanResponder va en un View interno: Pressable sobrescribe los
            handlers de responder y bloquearía el arrastre/tap de la barra. */}
        <View style={styles.touchSurface} {...panResponder.panHandlers}>
          <View style={[styles.track, { backgroundColor: colors.surface2, borderRadius: radii.pill }]}>
            <View
              style={[
                styles.fill,
                { width: `${ratio * 100}%`, backgroundColor: colors.primary, borderRadius: radii.pill },
              ]}
            />
            <View
              style={[
                styles.thumb,
                {
                  left: `${ratio * 100}%`,
                  backgroundColor: colors.primaryText,
                  borderColor: colors.primary,
                },
              ]}
            />
          </View>
        </View>
      </Pressable>
      <View style={styles.times}>
        <Text variant="caption" style={styles.timeText}>
          {formatVlcTime(clampedPreview * 1000)}
        </Text>
        <Text variant="caption" style={styles.timeText}>
          {formatVlcTime(duration * 1000)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minWidth: 80, gap: 4 },
  touchArea: {
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
  },
  touchSurface: {
    minHeight: 26,
    justifyContent: 'center',
  },
  track: { height: 5, justifyContent: 'center' },
  fill: { height: 5 },
  thumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 999,
    borderWidth: 2,
  },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { color: '#FFFFFF', fontSize: 11, lineHeight: 14 },
});
