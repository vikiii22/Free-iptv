import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { ApiError } from '@/api/client';
import { translateApiError } from '@/api/errors';
import { sendLiveHeartbeat } from '@/api/playback';
import { useAuth } from '@/auth/AuthProvider';
import {
  fetchChannelPrograms,
  fetchLiveChannelCategories,
  fetchLiveChannels,
  fetchPlaybackTicket,
  setLiveChannelFavorite,
} from '@/api/live';
import type { LiveChannel } from '@/api/types';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTvImmersive } from '@/components/layout/TvImmersiveContext';
import { LivePlayer } from '@/features/player/LivePlayer';
import { DEFAULT_LIVE_BUFFER_SECONDS } from '@/features/player/liveBuffer';
import { useTVEventHandler } from '@/features/player/useTvEventHandler';
import {
  channelNumberBufferToNumber,
  nextChannelNumberBuffer,
  shouldEnterLiveFullscreen,
} from '@/features/player/tvRemote';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import {
  ChannelListControls,
  ChannelListEmptyState,
  ChannelListHint,
  ChannelListPanel,
  ChannelListSkeleton,
  ChannelRow,
} from './ChannelListPanel';
import { ChannelLogo } from './ChannelLogo';
import { ProgramStrip } from './ProgramStrip';

const LAST_CHANNEL_KEY = 'josetev.lastChannelId';
const MAX_RETRIES = 4;
const RETRY_DELAYS = [1500, 3000, 6000, 10000];
const EMPTY_CHANNELS: LiveChannel[] = [];

function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function LiveScreen(): React.JSX.Element {
  const { width } = useWindowDimensions();
  const wide = Boolean(Platform.isTV) || width >= 1024;
  const compact = width < 640;
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const { user, updateProfile } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const params = useLocalSearchParams<{ channelId?: string }>();
  const requestedChannelId = typeof params.channelId === 'string' ? params.channelId : null;
  const { setImmersive } = useTvImmersive();
  const [tvFullscreen, setTvFullscreen] = useState(false);
  const [tvHintVisible, setTvHintVisible] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const mobileListRef = useRef<FlatList<LiveChannel>>(null);
  const [showPlayerShortcut, setShowPlayerShortcut] = useState(false);
  const numberBufferRef = useRef('');
  const numberTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveBufferSeconds = user?.playerSettings?.liveBufferSeconds ?? DEFAULT_LIVE_BUFFER_SECONDS;
  const handleLiveBufferChange = useCallback(
    (seconds: number): void => {
      void updateProfile({ playerSettings: { liveBufferSeconds: seconds } }).catch(() => undefined);
    },
    [updateProfile],
  );

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 250);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [preferredId, setPreferredId] = useState<string | null>(requestedChannelId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);
  const [retryInfo, setRetryInfo] = useState<{ pending: boolean; attempt: number; message: string | null }>({
    pending: false,
    attempt: 0,
    message: null,
  });
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retriesRef = useRef(0);

  const channelsQuery = useQuery({
    queryKey: ['live', 'channels', { search, categoryId, favoritesOnly }],
    queryFn: () =>
      fetchLiveChannels({
        search: search || undefined,
        categoryId: categoryId ?? undefined,
        favoritesOnly,
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const categoriesQuery = useQuery({
    queryKey: ['live', 'categories'],
    queryFn: fetchLiveChannelCategories,
    staleTime: 60_000,
  });
  const channels = channelsQuery.data ?? EMPTY_CHANNELS;
  const categories = categoriesQuery.data ?? [];
  const channelsError = channelsQuery.error ? translateApiError(channelsQuery.error, t) : null;

  useEffect(() => {
    if (requestedChannelId) {
      setPreferredId(requestedChannelId);
      return;
    }
    AsyncStorage.getItem(LAST_CHANNEL_KEY)
      .then((value) => {
        if (value) setPreferredId(value);
      })
      .catch(() => undefined);
  }, [requestedChannelId]);

  useEffect(() => {
    if (channels.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (selectedId && channels.some((channel) => channel.id === selectedId)) return;
    const preferred = preferredId ? channels.find((channel) => channel.id === preferredId) : undefined;
    setSelectedId(preferred?.id ?? channels[0]?.id ?? null);
  }, [channels, selectedId, preferredId]);

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    retriesRef.current = 0;
    setRetryInfo({ pending: false, attempt: 0, message: null });
  }, []);

  const selectChannel = useCallback((channelId: string) => {
    setSelectedId(channelId);
    setPreferredId(channelId);
    void AsyncStorage.setItem(LAST_CHANNEL_KEY, channelId).catch(() => undefined);
  }, []);

  useEffect(() => {
    clearRetry();
    setAttempt(0);
  }, [selectedId, clearRetry]);

  useEffect(
    () => () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    },
    [],
  );

  const scheduleRetry = useCallback((message: string) => {
    if (retryTimerRef.current) return;
    const nextAttempt = retriesRef.current + 1;
    if (nextAttempt > MAX_RETRIES) {
      setRetryInfo({ pending: false, attempt: MAX_RETRIES, message });
      return;
    }
    const delay = RETRY_DELAYS[Math.min(nextAttempt - 1, RETRY_DELAYS.length - 1)] ?? 8000;
    retriesRef.current = nextAttempt;
    setRetryInfo({ pending: true, attempt: nextAttempt, message });
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      // Se quita el overlay de reconexión para que el reproductor pueda montarse con el nuevo ticket;
      // si vuelve a fallar, scheduleRetry lo mostrará de nuevo.
      setRetryInfo((current) => ({ ...current, pending: false }));
      setAttempt((value) => value + 1);
    }, delay);
  }, []);

  const playbackQuery = useQuery({
    queryKey: ['live', 'playback', selectedId, attempt],
    queryFn: () => fetchPlaybackTicket(selectedId as string),
    enabled: Boolean(selectedId),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!playbackQuery.error) return;
    if (playbackQuery.error instanceof ApiError && [403, 404, 409].includes(playbackQuery.error.status)) {
      clearRetry();
      retriesRef.current = MAX_RETRIES;
      setRetryInfo({
        pending: false,
        attempt: MAX_RETRIES,
        message: translateApiError(playbackQuery.error, t),
      });
      return;
    }
    scheduleRetry(translateApiError(playbackQuery.error, t));
  }, [playbackQuery.error, scheduleRetry, clearRetry, t]);

  const handlePlaying = useCallback(() => {
    clearRetry();
  }, [clearRetry]);

  const handlePlayerError = useCallback(() => {
    scheduleRetry(t('live.playbackError'));
  }, [scheduleRetry, t]);

  const manualRetry = useCallback(() => {
    clearRetry();
    setAttempt((value) => value + 1);
  }, [clearRetry]);

  const programsQuery = useQuery({
    queryKey: ['live', 'programs', selectedId],
    queryFn: () =>
      fetchChannelPrograms(selectedId as string, { tzOffset: new Date().getTimezoneOffset() }),
    enabled: Boolean(selectedId),
    staleTime: 60_000,
    retry: 1,
  });

  const handleToggleFavorite = useCallback(
    async (channel: LiveChannel): Promise<void> => {
      if (favoriteBusyId) return;
      setFavoriteError(null);
      setFavoriteBusyId(channel.id);
      try {
        await setLiveChannelFavorite(channel.id, !channel.isFavorite);
        await queryClient.invalidateQueries({ queryKey: ['live', 'channels'] });
      } catch (error) {
        setFavoriteError(translateApiError(error, t));
      } finally {
        setFavoriteBusyId(null);
      }
    },
    [favoriteBusyId, queryClient, t],
  );

  const selectedChannel = channels.find((channel) => channel.id === selectedId) ?? null;

  const channelsRef = useRef(channels);
  channelsRef.current = channels;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const selectChannelRef = useRef(selectChannel);
  selectChannelRef.current = selectChannel;

  const zap = useCallback((delta: number): void => {
    const list = channelsRef.current;
    if (list.length === 0) return;
    const index = list.findIndex((channel) => channel.id === selectedIdRef.current);
    const nextIndex = index < 0 ? 0 : (index + delta + list.length) % list.length;
    const next = list[nextIndex];
    if (next) selectChannelRef.current(next.id);
  }, []);

  const handleChannelSelect = useCallback((channelId: string): void => {
    if (
      shouldEnterLiveFullscreen({
        isTV: Platform.isTV,
        channelId,
        selectedId: selectedIdRef.current,
      })
    ) {
      setTvFullscreen(true);
      return;
    }
    selectChannelRef.current(channelId);
  }, []);

  useEffect(() => {
    setImmersive(tvFullscreen);
    return () => {
      setImmersive(false);
    };
  }, [setImmersive, tvFullscreen]);

  useEffect(() => {
    if (!tvFullscreen) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setTvFullscreen(false);
      return true;
    });
    return () => subscription.remove();
  }, [tvFullscreen]);

  useEffect(() => {
    if (!tvFullscreen) {
      setTvHintVisible(false);
      return undefined;
    }
    setTvHintVisible(true);
    const timer = setTimeout(() => setTvHintVisible(false), 5000);
    return () => clearTimeout(timer);
  }, [tvFullscreen]);

  useEffect(
    () => () => {
      if (numberTimerRef.current) clearTimeout(numberTimerRef.current);
    },
    [],
  );

  useTVEventHandler((event) => {
    if (!Platform.isTV) return;
    const type = event.eventType;
    if (type === 'channelUp') {
      zap(1);
      return;
    }
    if (type === 'channelDown') {
      zap(-1);
      return;
    }
    if (/^[0-9]$/.test(type) && !searchFocused) {
      numberBufferRef.current = nextChannelNumberBuffer(numberBufferRef.current, type);
      if (numberTimerRef.current) clearTimeout(numberTimerRef.current);
      numberTimerRef.current = setTimeout(() => {
        const numeric = channelNumberBufferToNumber(numberBufferRef.current);
        numberBufferRef.current = '';
        numberTimerRef.current = null;
        if (numeric === null) return;
        const target = channelsRef.current.find((channel) => channel.number === numeric);
        if (target) selectChannelRef.current(target.id);
      }, 1200);
    }
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let buffer = '';
    let bufferTimer: ReturnType<typeof setTimeout> | null = null;
    const isEditable = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isEditable(event.target)) return;
      const list = channelsRef.current;
      if (list.length === 0) return;
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const index = list.findIndex((channel) => channel.id === selectedIdRef.current);
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex = index < 0 ? 0 : (index + delta + list.length) % list.length;
        const next = list[nextIndex];
        if (next) selectChannelRef.current(next.id);
        return;
      }
      if (/^[0-9]$/.test(event.key)) {
        buffer += event.key;
        if (bufferTimer) clearTimeout(bufferTimer);
        bufferTimer = setTimeout(() => {
          const numeric = Number(buffer);
          const target = list.find((channel) => channel.number === numeric);
          buffer = '';
          bufferTimer = null;
          if (target) selectChannelRef.current(target.id);
        }, 1200);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (bufferTimer) clearTimeout(bufferTimer);
    };
  }, []);

  const finalError =
    !retryInfo.pending &&
    retryInfo.message !== null &&
    retryInfo.attempt >= MAX_RETRIES &&
    !playbackQuery.isFetching;
  const playbackMatches =
    Boolean(playbackQuery.data?.proxyUrl) &&
    playbackQuery.data?.channel.id === selectedChannel?.id;

  useEffect(() => {
    if (!selectedId || !playbackMatches) return;
    let cancelled = false;
    const beat = (): void => {
      if (cancelled) return;
      void sendLiveHeartbeat(selectedId).catch(() => undefined);
    };
    beat();
    const timer = setInterval(beat, 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedId, playbackMatches]);
  const overlayMode: 'empty' | 'error' | 'reconnecting' | 'loading' | 'none' = !selectedChannel
    ? 'empty'
    : finalError
      ? 'error'
      : retryInfo.pending
        ? 'reconnecting'
        : playbackMatches
          ? 'none'
          : 'loading';

  const listPanel = (
    <ChannelListPanel
      channels={channels}
      categories={categories}
      loading={channelsQuery.isLoading}
      error={channelsError}
      search={searchInput}
      onSearchChange={setSearchInput}
      categoryId={categoryId}
      onCategoryChange={setCategoryId}
      favoritesOnly={favoritesOnly}
      onToggleFavorites={() => setFavoritesOnly((value) => !value)}
      selectedId={selectedId}
      onSelect={handleChannelSelect}
      onToggleFavorite={(channel) => void handleToggleFavorite(channel)}
      favoriteBusyId={favoriteBusyId}
      onSearchFocusChange={setSearchFocused}
      autoFocusSelected={Platform.isTV && !tvFullscreen}
      onRetry={() => void channelsQuery.refetch()}
    />
  );

  const playerBlock = (
    <View style={[{ gap: 14 }, tvFullscreen ? styles.playerBlockFullscreen : null]}>
      <View
        testID="player-frame"
        style={[
          styles.playerFrame,
          tvFullscreen
            ? styles.playerFrameFullscreen
            : {
                aspectRatio: 16 / 9,
                borderColor: colors.border,
                borderRadius: radii.lg,
              },
          { backgroundColor: '#000000' },
        ]}
      >
        {overlayMode === 'none' && selectedChannel && playbackQuery.data ? (
          <LivePlayer
            key={`${selectedChannel.id}:${attempt}`}
            src={playbackQuery.data.proxyUrl}
            directSrc={playbackQuery.data.directProxyUrl}
            fallbackSrc={playbackQuery.data.transcodeProxyUrl}
            title={selectedChannel.name}
            live
            bufferSeconds={liveBufferSeconds}
            onBufferSecondsChange={handleLiveBufferChange}
            fullscreen={Platform.isTV ? tvFullscreen : undefined}
            onToggleFullscreen={Platform.isTV ? () => setTvFullscreen((value) => !value) : undefined}
            onTvZap={Platform.isTV && tvFullscreen ? zap : undefined}
            onPlaying={handlePlaying}
            onError={handlePlayerError}
          />
        ) : null}

        {overlayMode === 'empty' ? (
          <View style={styles.overlay} testID="player-empty">
            <Ionicons name="tv-outline" size={38} color={colors.textMuted} />
            <Text variant="body" color="textMuted" align="center">
              {t('live.selectPrompt')}
            </Text>
          </View>
        ) : null}

        {overlayMode === 'loading' ? (
          <View style={styles.overlay} pointerEvents="none" testID="player-loading">
            <ActivityIndicator size="large" color={colors.accent} />
            <Text variant="body" color="#D5DBF5" align="center">
              {t('live.connecting')}
            </Text>
          </View>
        ) : null}

        {overlayMode === 'reconnecting' ? (
          <View style={styles.overlay} pointerEvents="none" testID="player-reconnecting">
            <ActivityIndicator size="large" color={colors.warning} />
            <Text variant="bodyStrong" color="#F4F6FF" align="center">
              {t('live.reconnecting', { attempt: retryInfo.attempt })}
            </Text>
            {retryInfo.message ? (
              <Text variant="caption" style={{ color: '#C9D2F2' }} align="center">
                {t('live.playbackErrorHint')}
              </Text>
            ) : null}
          </View>
        ) : null}

        {overlayMode === 'error' ? (
          <View style={styles.overlay} testID="player-error">
            <Ionicons name="warning-outline" size={38} color={colors.warning} />
            <Text variant="bodyStrong" color="#F4F6FF" align="center">
              {retryInfo.message ?? t('live.playbackError')}
            </Text>
            <Text variant="caption" style={{ color: '#C9D2F2' }} align="center">
              {t('live.playbackErrorHint')}
            </Text>
            <Button
              testID="live-retry"
              label={t('live.retry')}
              icon="refresh-outline"
              onPress={manualRetry}
            />
          </View>
        ) : null}
      </View>

      {selectedChannel && !tvFullscreen ? (
        <View style={styles.channelInfoRow}>
          <ChannelLogo channel={selectedChannel} size={48} />
          <View style={styles.channelInfoText}>
            <Text variant="h2" numberOfLines={1} testID="live-current-channel">
              {selectedChannel.name}
            </Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              Nº {selectedChannel.number}
              {selectedChannel.categoryName ? ` · ${selectedChannel.categoryName}` : ''}
              {selectedChannel.language ? ` · ${selectedChannel.language.toUpperCase()}` : ''}
            </Text>
          </View>
          <Pressable
            testID="live-favorite-toggle"
            accessibilityRole="button"
            accessibilityLabel={selectedChannel.isFavorite ? t('live.favoriteRemove') : t('live.favoriteAdd')}
            accessibilityState={{ selected: selectedChannel.isFavorite, disabled: favoriteBusyId === selectedChannel.id }}
            disabled={favoriteBusyId === selectedChannel.id}
            onPress={() => void handleToggleFavorite(selectedChannel)}
            style={({ pressed, focused }) => [
              styles.roundButton,
              {
                borderRadius: radii.pill,
                borderColor: focused ? colors.focus : colors.border,
                borderWidth: focused ? 2 : 1,
                backgroundColor: focused
                  ? withAlpha(colors.focus, 0.16)
                  : withAlpha(selectedChannel.isFavorite ? colors.danger : colors.textMuted, 0.12),
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            {favoriteBusyId === selectedChannel.id ? (
              <ActivityIndicator size="small" color={colors.textMuted} />
            ) : (
              <Ionicons
                name={selectedChannel.isFavorite ? 'heart' : 'heart-outline'}
                size={20}
                color={selectedChannel.isFavorite ? colors.danger : colors.text}
              />
            )}
          </Pressable>
          <Pressable
            testID="live-prev"
            accessibilityRole="button"
            accessibilityLabel={t('live.prevChannel')}
            onPress={() => zap(-1)}
            style={({ pressed, focused }) => [
              styles.roundButton,
              {
                borderRadius: radii.pill,
                borderColor: focused ? colors.focus : colors.border,
                borderWidth: focused ? 2 : 1,
                backgroundColor: focused ? withAlpha(colors.focus, 0.16) : colors.surface,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Ionicons name="chevron-up" size={21} color={colors.text} />
          </Pressable>
          <Pressable
            testID="live-next"
            accessibilityRole="button"
            accessibilityLabel={t('live.nextChannel')}
            onPress={() => zap(1)}
            style={({ pressed, focused }) => [
              styles.roundButton,
              {
                borderRadius: radii.pill,
                borderColor: focused ? colors.focus : colors.border,
                borderWidth: focused ? 2 : 1,
                backgroundColor: focused ? withAlpha(colors.focus, 0.16) : colors.surface,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Ionicons name="chevron-down" size={21} color={colors.text} />
          </Pressable>
        </View>
      ) : null}

      {!tvFullscreen && favoriteError ? <Banner kind="error" message={favoriteError} /> : null}

      {!tvFullscreen ? (
        <ProgramStrip
          programs={programsQuery.data ?? []}
          loading={programsQuery.isLoading && Boolean(selectedId)}
        />
      ) : null}
    </View>
  );

  const pageHeader = (
    <View style={styles.pageHeader}>
      <View style={styles.pageHeaderRow}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="h1">{t('live.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('live.subtitle')}
          </Text>
        </View>
        <Button
          testID="live-my-sources"
          label={t('live.mySources')}
          icon="list-outline"
          size="sm"
          variant="secondary"
          onPress={() => router.push('/my-sources' as never)}
        />
      </View>
    </View>
  );

  const handleMobileListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const next = event.nativeEvent.contentOffset.y > 80;
    setShowPlayerShortcut((current) => (current === next ? current : next));
  }, []);

  const scrollToMobilePlayer = useCallback((): void => {
    mobileListRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  if (!wide) {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg }]} testID="live-screen">
        <FlatList
          ref={mobileListRef}
          testID="live-channel-list"
          style={styles.main}
          contentContainerStyle={[
            styles.mainContent,
            { padding: compact ? 14 : 18, paddingBottom: 24 },
          ]}
          data={channelsQuery.isLoading ? [] : channels}
          keyExtractor={(channel) => channel.id}
          renderItem={({ item }) => (
            <ChannelRow
              channel={item}
              active={item.id === selectedId}
              favoriteBusy={favoriteBusyId === item.id}
              onPress={() => handleChannelSelect(item.id)}
              onLongPress={() => void handleToggleFavorite(item)}
              onToggleFavorite={() => void handleToggleFavorite(item)}
            />
          )}
          ListHeaderComponent={
            <View style={{ gap: compact ? 14 : 18, paddingBottom: 10 }}>
              {pageHeader}
              {playerBlock}
              <ChannelListControls
                channelCount={channels.length}
                categories={categories}
                search={searchInput}
                onSearchChange={setSearchInput}
                categoryId={categoryId}
                onCategoryChange={setCategoryId}
                favoritesOnly={favoritesOnly}
                onToggleFavorites={() => setFavoritesOnly((value) => !value)}
                onSearchFocusChange={setSearchFocused}
                error={channelsError}
              />
              {channelsQuery.isLoading ? <ChannelListSkeleton /> : null}
            </View>
          }
          ListEmptyComponent={
            !channelsQuery.isLoading ? (
              <ChannelListEmptyState
                favoritesOnly={favoritesOnly}
                error={channelsError}
                onRetry={() => void channelsQuery.refetch()}
              />
            ) : undefined
          }
          ListFooterComponent={
            !channelsQuery.isLoading && channels.length > 0 ? <ChannelListHint /> : undefined
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScroll={handleMobileListScroll}
          scrollEventThrottle={16}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
        />
        {showPlayerShortcut ? (
          <Pressable
            testID="live-scroll-to-player"
            accessibilityRole="button"
            accessibilityLabel={t('live.goToPlayer')}
            onPress={scrollToMobilePlayer}
            style={({ pressed }) => [
              styles.scrollToPlayerButton,
              {
                backgroundColor: colors.primary,
                borderColor: colors.focus,
                borderRadius: radii.pill,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons name="tv-outline" size={18} color={colors.onPrimary} />
            <Text variant="bodyStrong" style={{ color: colors.onPrimary }}>
              {t('live.goToPlayer')}
            </Text>
            <Ionicons name="arrow-up" size={16} color={colors.onPrimary} />
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} testID="live-screen">
      {!tvFullscreen ? (
        <View
          style={[
            styles.sidePanel,
            { backgroundColor: colors.surface, borderRightColor: colors.border },
          ]}
        >
          <View style={styles.sidePanelInner}>{listPanel}</View>
        </View>
      ) : null}

      <ScrollView
        style={styles.main}
        contentContainerStyle={
          tvFullscreen
            ? styles.fullscreenContent
            : [styles.mainContent, { padding: 22, gap: 18 }]
        }
        scrollEnabled={!tvFullscreen}
        showsVerticalScrollIndicator={!tvFullscreen}
      >
        {!tvFullscreen ? pageHeader : null}
        {playerBlock}
      </ScrollView>

      {tvFullscreen && tvHintVisible ? (
        <View pointerEvents="none" style={styles.fullscreenHintWrap} testID="live-fullscreen-hint">
          <View style={styles.fullscreenHint}>
            <Text variant="caption" style={styles.fullscreenHintText} align="center">
              {t('live.tvHintFullscreen')}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  sidePanel: { width: 344, borderRightWidth: 1 },
  sidePanelInner: { flex: 1, minHeight: 0, padding: 14 },
  main: { flex: 1, minWidth: 0 },
  mainContent: { width: '100%', maxWidth: 1280, alignSelf: 'center' },
  fullscreenContent: { flexGrow: 1, padding: 0 },
  pageHeader: { gap: 4 },
  pageHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  playerBlockFullscreen: { flex: 1, gap: 0 },
  playerFrame: { width: '100%', overflow: 'hidden', borderWidth: 1, position: 'relative' },
  playerFrameFullscreen: { flex: 1, width: '100%', height: '100%', borderWidth: 0, borderRadius: 0 },
  fullscreenHintWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 96,
    alignItems: 'center',
  },
  fullscreenHint: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(7, 11, 24, 0.82)',
  },
  fullscreenHintText: { color: '#F4F6FF' },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 22,
    backgroundColor: '#05070F',
  },
  channelInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  channelInfoText: { flex: 1, minWidth: 100, gap: 2 },
  roundButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  scrollToPlayerButton: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 2,
    zIndex: 20,
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
