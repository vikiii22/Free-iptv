import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { VlcStatus, VlcTrack } from 'rn-vlc-plyr';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { TrackPickerModal } from './TrackPicker';
import { trackLabel } from './trackLabel';
import { previewSeekSeconds } from './vlcSeek';
import { useTVEventHandler } from './useTvEventHandler';
import { VlcSeekBar } from './VlcSeekBar';

interface VlcPlayerControlsProps {
  title?: string;
  live: boolean;
  status: VlcStatus;
  playing: boolean;
  muted: boolean;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  seekable?: boolean;
  positionSeconds?: number;
  durationSeconds?: number;
  onSeek?: (seconds: number) => void;
  audioTracks: VlcTrack[];
  selectedAudioId: number;
  onSelectAudio: (id: number) => void;
  subtitleTracks: VlcTrack[];
  selectedSubtitleId: number;
  onSelectSubtitle: (id: number) => void;
  onControlsVisibilityChange?: (visible: boolean) => void;
  onTvZap?: (delta: number) => void;
  testIDPrefix?: string;
}

function trackDisplayName(track: VlcTrack | undefined, fallback: string): string {
  if (!track) return fallback;
  return trackLabel(track.name, null, fallback);
}

export function VlcPlayerControls({
  title,
  live,
  status,
  playing,
  muted,
  onTogglePlay,
  onToggleMute,
  fullscreen,
  onToggleFullscreen,
  seekable = false,
  positionSeconds = 0,
  durationSeconds = 0,
  onSeek,
  audioTracks,
  selectedAudioId,
  onSelectAudio,
  subtitleTracks,
  selectedSubtitleId,
  onSelectSubtitle,
  onControlsVisibilityChange,
  onTvZap,
  testIDPrefix = 'vlc',
}: VlcPlayerControlsProps): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const [controlsVisible, setControlsVisible] = useState(true);
  const [picker, setPicker] = useState<'audio' | 'subtitle' | null>(null);
  const [seekScrubbing, setSeekScrubbing] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusWithinRef = useRef(false);
  const seekScrubbingRef = useRef(false);
  const playPauseRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const revealRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const controlsVisibilityRef = useRef(onControlsVisibilityChange);
  controlsVisibilityRef.current = onControlsVisibilityChange;
  const loading = status === 'opening' || status === 'buffering';
  const activeAudio = audioTracks.find((track) => track.id === selectedAudioId);
  const activeSubtitle = subtitleTracks.find((track) => track.id === selectedSubtitleId);
  const showAudioButton = audioTracks.length > 1;
  const showSubtitleButton = subtitleTracks.length > 0;
  const showSeek = Boolean(seekable && onSeek);

  const focusNode = useCallback((ref: React.RefObject<React.ComponentRef<typeof Pressable> | null>): void => {
    requestAnimationFrame(() => {
      const node = ref.current as unknown as { requestTVFocus?: () => void } | null;
      node?.requestTVFocus?.();
    });
  }, []);

  useEffect(() => {
    controlsVisibilityRef.current?.(controlsVisible);
  }, [controlsVisible]);

  useEffect(() => {
    if (controlsVisible || !fullscreen) return undefined;
    focusNode(revealRef);
    return undefined;
  }, [controlsVisible, focusNode, fullscreen]);

  useEffect(() => {
    if (!fullscreen) return undefined;
    setControlsVisible(true);
    focusNode(playPauseRef);
    return undefined;
  }, [focusNode, fullscreen]);

  const clearHideTimer = useCallback((): void => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const handleSeekScrubbingChange = useCallback((scrubbing: boolean): void => {
    seekScrubbingRef.current = scrubbing;
    setSeekScrubbing(scrubbing);
  }, []);

  const scheduleHide = useCallback((): void => {
    clearHideTimer();
    if (!playing || picker !== null || seekScrubbing || (focusWithinRef.current && !fullscreen)) return;
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      if (seekScrubbingRef.current) return;
      if (focusWithinRef.current && !fullscreen) return;
      setControlsVisible(false);
    }, 3000);
  }, [clearHideTimer, fullscreen, picker, playing, seekScrubbing]);

  useEffect(() => {
    if (!playing || picker !== null) {
      setControlsVisible(true);
      clearHideTimer();
      return undefined;
    }
    scheduleHide();
    return clearHideTimer;
  }, [clearHideTimer, picker, playing, scheduleHide]);

  useEffect(() => {
    if (seekScrubbing) clearHideTimer();
  }, [clearHideTimer, seekScrubbing]);

  const reveal = useCallback((): void => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  const revealWithFocus = useCallback((): void => {
    setControlsVisible(true);
    scheduleHide();
    focusNode(playPauseRef);
  }, [focusNode, scheduleHide]);

  const toggleControls = useCallback((): void => {
    if (!controlsVisible) {
      reveal();
      return;
    }
    if (playing) {
      clearHideTimer();
      setControlsVisible(false);
    }
  }, [clearHideTimer, controlsVisible, playing, reveal]);

  useTVEventHandler((event) => {
    const type = event.eventType;
    if (type === 'playPause') {
      onTogglePlay();
      return;
    }
    if (type === 'play') {
      if (!playing) onTogglePlay();
      return;
    }
    if (type === 'pause') {
      if (playing) onTogglePlay();
      return;
    }
    if (picker !== null || controlsVisible) return;
    if (type === 'select') {
      revealWithFocus();
      return;
    }
    if ((type === 'left' || type === 'right') && showSeek && onSeek) {
      const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
      const next = previewSeekSeconds(positionSeconds, type === 'right' ? 1 : -1, duration);
      onSeek(next);
      revealWithFocus();
      return;
    }
    if ((type === 'up' || type === 'down') && onTvZap) {
      onTvZap(type === 'down' ? 1 : -1);
    }
  });

  const action = (callback: () => void): void => {
    callback();
    reveal();
  };

  const buttonStyle = (focused: boolean, size = 38) => [
    styles.iconButton,
    {
      width: size,
      height: size,
      borderRadius: radii.pill,
      borderColor: focused ? colors.focus : 'rgba(255,255,255,0.28)',
      backgroundColor: 'rgba(7,11,24,0.68)',
    },
  ];

  const trackButtonStyle = (focused: boolean) => [
    styles.trackButton,
    {
      borderRadius: radii.pill,
      borderColor: focused ? colors.focus : 'rgba(255,255,255,0.3)',
      borderWidth: focused ? 2 : 1,
    },
  ];

  const centerButtonStyle = (focused: boolean) => [
    styles.centerButton,
    {
      backgroundColor: 'rgba(7,11,24,0.72)',
      borderColor: focused ? colors.focus : 'rgba(255,255,255,0.35)',
      borderWidth: focused ? 2 : 1,
    },
  ];

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onFocusCapture={() => {
        focusWithinRef.current = true;
        clearHideTimer();
        if (fullscreen) scheduleHide();
      }}
      onBlurCapture={() => {
        focusWithinRef.current = false;
        scheduleHide();
      }}
    >
      {!controlsVisible ? (
        <Pressable
          ref={revealRef}
          testID={`${testIDPrefix}-controls-reveal`}
          accessibilityRole="button"
          accessibilityLabel={t('player.showControls')}
          onPress={revealWithFocus}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('player.videoArea')}
            accessibilityElementsHidden
            importantForAccessibility="no"
            focusable={false}
            onPress={toggleControls}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.topBar, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
            <View style={styles.titleRow}>
              <Text variant="bodyStrong" color="#FFFFFF" numberOfLines={1} style={styles.title}>
                {title ?? ''}
              </Text>
              {live ? (
                <View style={[styles.liveBadge, { borderRadius: radii.pill }]}>
                  <View style={styles.liveDot} />
                  <Text variant="caption" style={styles.badgeText}>
                    {t('player.live')}
                  </Text>
                </View>
              ) : null}
              <View
                testID={`${testIDPrefix}-engine-badge`}
                style={[styles.engineBadge, { borderRadius: radii.pill, borderColor: colors.accent }]}
              >
                <Text variant="caption" style={[styles.engineText, { color: colors.accent }]}>
                  VLC
                </Text>
              </View>
            </View>

            {showAudioButton ? (
              <Pressable
                testID={`${testIDPrefix}-audio-button`}
                accessibilityRole="button"
                accessibilityLabel={t('vod.audio')}
                onPress={() => action(() => setPicker('audio'))}
                style={({ focused }) => trackButtonStyle(focused)}
              >
                <Ionicons name="volume-high-outline" size={14} color="#FFFFFF" />
                <Text variant="caption" style={styles.trackText} numberOfLines={1}>
                  {trackDisplayName(activeAudio, t('player.auto'))}
                </Text>
              </Pressable>
            ) : null}

            {showSubtitleButton ? (
              <Pressable
                testID={`${testIDPrefix}-subtitle-button`}
                accessibilityRole="button"
                accessibilityLabel={t('vod.subtitles')}
                onPress={() => action(() => setPicker('subtitle'))}
                style={({ focused }) => trackButtonStyle(focused)}
              >
                <Ionicons name="text-outline" size={14} color="#FFFFFF" />
                <Text variant="caption" style={styles.trackText} numberOfLines={1}>
                  {activeSubtitle
                    ? trackDisplayName(activeSubtitle, `${t('vod.subtitles')} ${activeSubtitle.id}`)
                    : t('vod.subtitlesOff')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {!playing && !loading ? (
            <View style={styles.center} pointerEvents="box-none">
              <Pressable
                testID={`${testIDPrefix}-center-play`}
                accessibilityRole="button"
                accessibilityLabel={t('player.play')}
                onPress={() => action(onTogglePlay)}
                style={({ focused }) => centerButtonStyle(focused)}
              >
                <Ionicons name="play" size={30} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : null}

          <View style={[styles.bottomBar, { backgroundColor: 'rgba(0,0,0,0.58)' }]}>
            {showSeek ? (
              <VlcSeekBar
                testID={`${testIDPrefix}-seek-bar`}
                positionSeconds={positionSeconds}
                durationSeconds={durationSeconds}
                onSeek={(seconds) => {
                  onSeek?.(seconds);
                  reveal();
                }}
                onScrubbingChange={handleSeekScrubbingChange}
              />
            ) : null}
            <View style={styles.actions}>
              <Pressable
                ref={playPauseRef}
                testID={`${testIDPrefix}-play-pause`}
                accessibilityRole="button"
                accessibilityLabel={playing ? t('player.pause') : t('player.play')}
                hasTVPreferredFocus={fullscreen}
                onPress={() => action(onTogglePlay)}
                style={({ focused }) => buttonStyle(focused)}
              >
                <Ionicons name={playing ? 'pause' : 'play'} size={20} color="#FFFFFF" />
              </Pressable>
              <Pressable
                testID={`${testIDPrefix}-mute`}
                accessibilityRole="button"
                accessibilityLabel={muted ? t('player.unmute') : t('player.mute')}
                onPress={() => action(onToggleMute)}
                style={({ focused }) => buttonStyle(focused)}
              >
                <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={19} color="#FFFFFF" />
              </Pressable>
              <View style={styles.spacer} />
              <Pressable
                testID={`${testIDPrefix}-fullscreen`}
                accessibilityRole="button"
                accessibilityLabel={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
                onPress={() => action(onToggleFullscreen)}
                style={({ focused }) => buttonStyle(focused)}
              >
                <Ionicons name={fullscreen ? 'contract-outline' : 'expand-outline'} size={20} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </>
      )}

      {loading ? (
        <View pointerEvents="none" style={styles.loading}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}

      <TrackPickerModal
        visible={picker === 'audio'}
        title={t('vod.audio')}
        onClose={() => setPicker(null)}
        options={audioTracks.map((track, index) => ({
          key: String(track.id),
          label: trackDisplayName(track, `${t('vod.audio')} ${index + 1}`),
          active: selectedAudioId === track.id,
          testID: `${testIDPrefix}-audio-option-${track.id}`,
          onPress: () => {
            onSelectAudio(track.id);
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
            active: selectedSubtitleId < 0,
            testID: `${testIDPrefix}-subtitle-option-off`,
            onPress: () => {
              onSelectSubtitle(-1);
              setPicker(null);
            },
          },
          ...subtitleTracks.map((track, index) => ({
            key: String(track.id),
            label: trackDisplayName(track, `${t('vod.subtitles')} ${index + 1}`),
            active: selectedSubtitleId === track.id,
            testID: `${testIDPrefix}-subtitle-option-${track.id}`,
            onPress: () => {
              onSelectSubtitle(track.id);
              setPicker(null);
            },
          })),
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  titleRow: { flex: 1, minWidth: 120, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontSize: 13 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  liveDot: { width: 6, height: 6, borderRadius: 999, backgroundColor: '#FF4D6D' },
  badgeText: { color: '#FFFFFF', fontSize: 10, letterSpacing: 0.5 },
  engineBadge: { paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, backgroundColor: 'rgba(7,11,24,0.72)' },
  engineText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  trackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 150,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    backgroundColor: 'rgba(7,11,24,0.72)',
  },
  trackText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '600' },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerButton: {
    width: 64,
    height: 64,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 6,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  spacer: { flex: 1 },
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
