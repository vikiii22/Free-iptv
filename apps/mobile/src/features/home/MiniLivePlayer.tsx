import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { fetchPlaybackTicket } from '@/api/live';
import { sendLiveHeartbeat } from '@/api/playback';
import { translateApiError } from '@/api/errors';
import type { HomeRecentChannel } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ChannelLogo } from '@/features/live/ChannelLogo';
import { LivePlayer } from '@/features/player/LivePlayer';
import { DEFAULT_LIVE_BUFFER_SECONDS } from '@/features/player/liveBuffer';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

interface MiniLivePlayerProps {
  channel: HomeRecentChannel;
  width: number;
  onOpenLive: (channelId: string) => void;
}

export function MiniLivePlayer({ channel, width, onOpenLive }: MiniLivePlayerProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const { user, updateProfile } = useAuth();
  const liveBufferSeconds = user?.playerSettings?.liveBufferSeconds ?? DEFAULT_LIVE_BUFFER_SECONDS;
  const [attempt, setAttempt] = useState(0);
  const [playerError, setPlayerError] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);

  useEffect(() => {
    setPlayerError(false);
    setHasPlayed(false);
    setAttempt(0);
  }, [channel.id]);

  const handleLiveBufferChange = useCallback(
    (seconds: number): void => {
      void updateProfile({ playerSettings: { liveBufferSeconds: seconds } }).catch(() => undefined);
    },
    [updateProfile],
  );

  const playbackQuery = useQuery({
    queryKey: ['home', 'mini-playback', channel.id, attempt],
    queryFn: () => fetchPlaybackTicket(channel.id),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const ticket =
    playbackQuery.data?.channel.id === channel.id ? playbackQuery.data : undefined;
  const loading = playbackQuery.isLoading;
  const errorText = playerError
    ? t('home.miniPlayerError')
    : playbackQuery.error
      ? translateApiError(playbackQuery.error, t)
      : null;

  useEffect(() => {
    if (!hasPlayed) return;
    let cancelled = false;
    const beat = (): void => {
      if (!cancelled) void sendLiveHeartbeat(channel.id).catch(() => undefined);
    };
    beat();
    const timer = setInterval(beat, 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [channel.id, hasPlayed]);

  const retry = useCallback((): void => {
    setPlayerError(false);
    setHasPlayed(false);
    setAttempt((value) => value + 1);
  }, []);

  const handlePlayerError = (): void => {
    setPlayerError(true);
  };

  return (
    <View testID="home-mini-player" style={{ width }}>
      <View
        style={[
          styles.frame,
          {
            height: Math.round((width * 9) / 16),
            borderColor: colors.border,
            borderRadius: radii.lg,
            backgroundColor: '#000000',
          },
        ]}
      >
        {ticket && !playerError ? (
          <LivePlayer
            key={`${channel.id}:${attempt}:${ticket.proxyUrl}`}
            src={ticket.proxyUrl}
            directSrc={ticket.directProxyUrl}
            fallbackSrc={ticket.transcodeProxyUrl}
            title={channel.name}
            live
            startMuted
            bufferSeconds={liveBufferSeconds}
            onBufferSecondsChange={handleLiveBufferChange}
            onPlaying={() => setHasPlayed(true)}
            onError={handlePlayerError}
          />
        ) : null}

        {!ticket && loading && !errorText ? (
          <View style={styles.overlay} testID="home-mini-player-loading">
            <ActivityIndicator color={colors.accent} />
            <Text variant="caption" style={{ color: '#D5DBF5' }} align="center">
              {t('live.connecting')}
            </Text>
          </View>
        ) : null}

        {errorText ? (
          <View style={styles.overlay} testID="home-mini-player-error">
            <Ionicons name="warning-outline" size={28} color={colors.warning} />
            <Text variant="caption" style={{ color: '#F4F6FF' }} align="center">
              {errorText}
            </Text>
            <Button
              testID="home-mini-player-retry"
              label={t('live.retry')}
              icon="refresh-outline"
              size="sm"
              onPress={retry}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.infoRow}>
        <ChannelLogo channel={channel} size={38} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {channel.name}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            Nº {channel.number}
          </Text>
        </View>
        <Button
          testID="home-mini-player-open"
          label={t('home.miniPlayerOpen')}
          icon="tv-outline"
          size="sm"
          variant="secondary"
          onPress={() => onOpenLive(channel.id)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
    backgroundColor: 'rgba(4,7,16,0.82)',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
});
