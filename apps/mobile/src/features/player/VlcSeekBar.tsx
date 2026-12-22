import { formatVlcTime } from 'rn-vlc-plyr';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  TVFocusGuideView,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { withAlpha } from '@/theme/color';
import { useTheme } from '@/theme/ThemeProvider';
import { useTVEventHandler } from './useTvEventHandler';
import { clampSeekSeconds, previewSeekSeconds, seekStepSeconds, tvSeekAction } from './vlcSeek';

const AUTO_SEEK_DELAY_MS = 200;
const PREVIEW_CLEAR_DELAY_MS = 1400;

interface VlcSeekBarProps {
  positionSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
  onScrubbingChange?: (scrubbing: boolean) => void;
  testID?: string;
}

export function VlcSeekBar({
  positionSeconds,
  durationSeconds,
  onSeek,
  onScrubbingChange,
  testID = 'vlc-seek-bar',
}: VlcSeekBarProps): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const [focused, setFocused] = useState(false);
  const [dragSeconds, setDragSeconds] = useState<number | null>(null);
  const [tvPreviewSeconds, setTvPreviewSeconds] = useState<number | null>(null);
  const [scrubStartSeconds, setScrubStartSeconds] = useState<number | null>(null);
  const widthRef = useRef(1);
  const focusedRef = useRef(false);
  const draggingRef = useRef(false);
  const scrubStartRef = useRef<number | null>(null);
  const durationRef = useRef(durationSeconds);
  durationRef.current = durationSeconds;
  const positionRef = useRef(positionSeconds);
  positionRef.current = positionSeconds;
  const tvPreviewRef = useRef<number | null>(null);
  tvPreviewRef.current = tvPreviewSeconds;
  const pendingSeekRef = useRef<number | null>(null);
  const seekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const onScrubbingChangeRef = useRef(onScrubbingChange);
  onScrubbingChangeRef.current = onScrubbingChange;
  const scrubbingRef = useRef(false);
  const previewSeconds = dragSeconds ?? tvPreviewSeconds ?? positionSeconds;

  const reportScrubbing = useCallback((scrubbing: boolean): void => {
    if (scrubbingRef.current === scrubbing) return;
    scrubbingRef.current = scrubbing;
    onScrubbingChangeRef.current?.(scrubbing);
  }, []);

  useEffect(
    () => () => {
      if (scrubbingRef.current) onScrubbingChangeRef.current?.(false);
    },
    [],
  );

  const clearSeekTimer = useCallback((): void => {
    if (seekTimerRef.current !== null) {
      clearTimeout(seekTimerRef.current);
      seekTimerRef.current = null;
    }
  }, []);

  const clearPreviewTimer = useCallback((): void => {
    if (previewTimerRef.current !== null) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const flushPendingSeek = useCallback((): void => {
    clearSeekTimer();
    const pending = pendingSeekRef.current;
    if (pending === null) return;
    pendingSeekRef.current = null;
    onSeekRef.current(clampSeekSeconds(pending, durationRef.current));
  }, [clearSeekTimer]);

  const scheduleAutoSeek = useCallback(
    (seconds: number): void => {
      pendingSeekRef.current = seconds;
      clearSeekTimer();
      seekTimerRef.current = setTimeout(() => {
        seekTimerRef.current = null;
        flushPendingSeek();
      }, AUTO_SEEK_DELAY_MS);
    },
    [clearSeekTimer, flushPendingSeek],
  );

  const schedulePreviewClear = useCallback((): void => {
    clearPreviewTimer();
    previewTimerRef.current = setTimeout(() => {
      previewTimerRef.current = null;
      tvPreviewRef.current = null;
      scrubStartRef.current = null;
      setTvPreviewSeconds(null);
      setScrubStartSeconds(null);
    }, PREVIEW_CLEAR_DELAY_MS);
  }, [clearPreviewTimer]);

  useEffect(() => {
    if (!draggingRef.current && tvPreviewRef.current === null) {
      setDragSeconds(null);
      scrubStartRef.current = null;
      setScrubStartSeconds(null);
    }
  }, [positionSeconds]);

  useEffect(
    () => () => {
      if (seekTimerRef.current !== null) clearTimeout(seekTimerRef.current);
      if (previewTimerRef.current !== null) clearTimeout(previewTimerRef.current);
    },
    [],
  );

  const secondsFromX = useCallback((x: number): number => {
    const duration = durationRef.current;
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, x / Math.max(1, widthRef.current)));
    return clampSeekSeconds(ratio * duration, duration);
  }, []);

  const commitSeek = useCallback(
    (seconds: number): void => {
      const clamped = clampSeekSeconds(seconds, durationRef.current);
      clearSeekTimer();
      clearPreviewTimer();
      pendingSeekRef.current = null;
      tvPreviewRef.current = null;
      setTvPreviewSeconds(null);
      setDragSeconds(clamped);
      onSeekRef.current(clamped);
    },
    [clearPreviewTimer, clearSeekTimer],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          draggingRef.current = true;
          reportScrubbing(true);
          clearSeekTimer();
          clearPreviewTimer();
          pendingSeekRef.current = null;
          tvPreviewRef.current = null;
          setTvPreviewSeconds(null);
          scrubStartRef.current = positionRef.current;
          setScrubStartSeconds(positionRef.current);
          setDragSeconds(secondsFromX(event.nativeEvent.locationX));
        },
        onPanResponderMove: (event) => {
          setDragSeconds(secondsFromX(event.nativeEvent.locationX));
        },
        onPanResponderRelease: (event) => {
          draggingRef.current = false;
          reportScrubbing(focusedRef.current);
          commitSeek(secondsFromX(event.nativeEvent.locationX));
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false;
          reportScrubbing(focusedRef.current);
          scrubStartRef.current = null;
          setScrubStartSeconds(null);
          setDragSeconds(null);
        },
      }),
    [clearPreviewTimer, clearSeekTimer, commitSeek, reportScrubbing, secondsFromX],
  );

  useTVEventHandler((event) => {
    if (!focusedRef.current) return;
    const duration = durationRef.current;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const action = tvSeekAction(event.eventType);
    if (!action) return;
    if (action === 'commit') {
      if (pendingSeekRef.current !== null) {
        flushPendingSeek();
      } else if (tvPreviewRef.current !== null) {
        onSeekRef.current(clampSeekSeconds(tvPreviewRef.current, duration));
      }
      clearPreviewTimer();
      tvPreviewRef.current = null;
      scrubStartRef.current = null;
      setTvPreviewSeconds(null);
      setScrubStartSeconds(null);
      return;
    }
    if (tvPreviewRef.current === null && scrubStartRef.current === null) {
      scrubStartRef.current = positionRef.current;
      setScrubStartSeconds(positionRef.current);
    }
    const next = previewSeekSeconds(
      positionRef.current,
      action === 'increment' ? 1 : -1,
      duration,
      tvPreviewRef.current,
    );
    tvPreviewRef.current = next;
    setTvPreviewSeconds(next);
    scheduleAutoSeek(next);
    schedulePreviewClear();
  });

  const onLayout = (event: LayoutChangeEvent): void => {
    widthRef.current = Math.max(1, event.nativeEvent.layout.width);
  };

  const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  const clampedPosition = clampSeekSeconds(positionSeconds, duration);
  const clampedScrubStart = clampSeekSeconds(scrubStartSeconds ?? positionSeconds, duration);
  const clampedPreview = clampSeekSeconds(previewSeconds, duration);
  const positionRatio = duration > 0 ? Math.min(1, Math.max(0, clampedPosition / duration)) : 0;
  const scrubStartRatio = duration > 0 ? Math.min(1, Math.max(0, clampedScrubStart / duration)) : 0;
  const ratio = duration > 0 ? Math.min(1, Math.max(0, clampedPreview / duration)) : 0;
  const rangeStart = Math.min(scrubStartRatio, ratio);
  const rangeWidth = Math.abs(ratio - scrubStartRatio);
  const previewActive = focused || dragSeconds !== null || tvPreviewSeconds !== null;
  const showPreviewBubble = duration > 0 && previewActive;
  const bubbleLeftPercent = Math.min(93, Math.max(7, ratio * 100));
  const step = seekStepSeconds(duration);

  return (
    <TVFocusGuideView trapFocusLeft trapFocusRight style={styles.root}>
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
          reportScrubbing(true);
        }}
        onBlur={() => {
          focusedRef.current = false;
          setFocused(false);
          flushPendingSeek();
          clearPreviewTimer();
          tvPreviewRef.current = null;
          scrubStartRef.current = null;
          setTvPreviewSeconds(null);
          setScrubStartSeconds(null);
          setDragSeconds(null);
          reportScrubbing(false);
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
                { width: `${positionRatio * 100}%`, backgroundColor: colors.primary, borderRadius: radii.pill },
              ]}
            />
            {rangeWidth > 0.0005 ? (
              <View
                style={[
                  styles.previewRange,
                  {
                    left: `${rangeStart * 100}%`,
                    width: `${rangeWidth * 100}%`,
                    backgroundColor: withAlpha(colors.accent, 0.7),
                  },
                ]}
              />
            ) : null}
            {previewActive ? (
              <View
                style={[
                  styles.positionMarker,
                  { left: `${positionRatio * 100}%`, backgroundColor: colors.primaryText },
                ]}
              />
            ) : null}
            <View
              style={[
                styles.thumb,
                {
                  left: `${ratio * 100}%`,
                  backgroundColor: colors.primaryText,
                  borderColor: focused ? colors.focus : colors.primary,
                },
              ]}
            />
          </View>
          {showPreviewBubble ? (
            <View
              testID={`${testID}-preview`}
              pointerEvents="none"
              style={[
                styles.previewBubble,
                { left: `${bubbleLeftPercent}%`, borderColor: colors.focus, backgroundColor: 'rgba(7,11,24,0.94)' },
              ]}
            >
              <Text variant="caption" style={styles.previewTimeText}>
                {formatVlcTime(clampedPreview * 1000)}
              </Text>
            </View>
          ) : null}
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
    </TVFocusGuideView>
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
  previewRange: { position: 'absolute', height: 5, top: 0 },
  positionMarker: { position: 'absolute', width: 2, height: 11, top: -3, marginLeft: -1, borderRadius: 999 },
  thumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 999,
    borderWidth: 2,
  },
  previewBubble: {
    position: 'absolute',
    top: -36,
    marginLeft: -36,
    minWidth: 72,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
    zIndex: 10,
  },
  previewTimeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', lineHeight: 14 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  timeText: { color: '#FFFFFF', fontSize: 11, lineHeight: 14 },
});
