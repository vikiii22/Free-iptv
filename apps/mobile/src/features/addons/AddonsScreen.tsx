import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addonCatalogItemToFavoriteInput,
  addonFavoriteKey,
  fetchAddonCatalog,
  fetchAddonFavorites,
  fetchAddonMeta,
  fetchAddonPlaybackMetadata,
  fetchAddons,
  fetchAddonStreams,
  fetchAddonSubtitleCues,
  requestAddonPlayback,
  setAddonFavorite,
  type AddonCatalogDescriptor,
  type AddonCatalogItem,
  type AddonPlaybackTicket,
} from '@/api/addons';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { PlayerVod } from '@/features/vod/PlayerVod';
import type { VodReloadSourceOptions } from '@/features/vod/playerVod.types';
import { resolveMediaUrl } from '@/config';
import { useI18n } from '@/i18n';
import { withAlpha } from '@/theme/color';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, ChipRow, Panel } from '@/features/admin/adminShared';
import { useTvVodFullscreen } from '@/features/vod/useTvVodFullscreen';
import {
  formatAgeBadge,
  groupTorrentStreams,
  streamCardMeta,
  streamCardTitle,
  torrentProviderKey,
} from './addonContent';

interface CatalogChoice extends AddonCatalogDescriptor {
  addonId: string;
  label: string;
  addonName: string;
}

interface SeriesVideo {
  id: string;
  title: string;
  season: number;
  episode: number;
  overview?: string;
}

function paramValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function AddonsScreen(): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    from?: string;
    type?: string;
    id?: string;
    imdbId?: string;
    addonId?: string;
    addonName?: string;
    name?: string;
    poster?: string;
    description?: string;
    releaseInfo?: string;
    genres?: string;
  }>();
  const fromVod = paramValue(params.from) === 'vod';
  const initialItem = useMemo<AddonCatalogItem | null>(() => {
    const id = paramValue(params.id);
    const type = paramValue(params.type);
    const addonId = paramValue(params.addonId);
    if (!id || !type || !addonId) return null;
    const genresRaw = paramValue(params.genres);
    const imdbId = paramValue(params.imdbId);
    return {
      addonId,
      addonName: paramValue(params.addonName),
      id,
      imdbId: imdbId || null,
      type,
      name: paramValue(params.name) || id,
      poster: paramValue(params.poster) || null,
      description: paramValue(params.description) || null,
      releaseInfo: paramValue(params.releaseInfo) || null,
      ...(genresRaw ? { genres: genresRaw.split('|').filter(Boolean) } : {}),
    };
  }, [params.id, params.imdbId, params.type, params.addonId, params.addonName, params.name, params.poster, params.description, params.releaseInfo, params.genres]);

  const addonsQuery = useQuery({ queryKey: ['addons', 'list'], queryFn: fetchAddons, staleTime: 30_000 });
  const favoritesQuery = useQuery({
    queryKey: ['addons', 'favorites'],
    queryFn: fetchAddonFavorites,
    staleTime: 30_000,
  });
  const favoriteAddonKeys = useMemo(
    () => new Set((favoritesQuery.data?.items ?? []).map((item) => addonFavoriteKey(item))),
    [favoritesQuery.data],
  );
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [selectedItem, setSelectedItem] = useState<AddonCatalogItem | null>(initialItem);
  const [selectedVideo, setSelectedVideo] = useState<SeriesVideo | null>(null);
  const [seasonNumber, setSeasonNumber] = useState<number | null>(null);
  const [ticket, setTicket] = useState<AddonPlaybackTicket | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [nativeTranscodeFallback, setNativeTranscodeFallback] = useState(false);
  const [playBusy, setPlayBusy] = useState<number | null>(null);
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [startPosition, setStartPosition] = useState(0);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState<number | null>(null);
  const [selectedSubtitleTrack, setSelectedSubtitleTrack] = useState<number | null>(null);
  const [selectedProvider, setSelectedProvider] = useState('all');
  const [backgroundFailed, setBackgroundFailed] = useState(false);
  const {
    tvFullscreen,
    handlePlaying: handleTvVodPlaying,
    toggleFullscreen,
  } = useTvVodFullscreen({ active: Boolean(ticket), resetKey: ticket?.proxyUrl ?? null });
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const playerPanelRef = useRef<React.ComponentRef<typeof View>>(null);
  const playerYRef = useRef(0);
  const pendingScrollRef = useRef(false);

  const scrollToPlayer = useCallback((animated = true): void => {
    pendingScrollRef.current = false;
    if (Platform.OS === 'web') {
      const node = playerPanelRef.current as unknown as {
        scrollIntoView?: (options?: ScrollIntoViewOptions) => void;
      } | null;
      if (node && typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ behavior: animated ? 'smooth' : 'auto', block: 'start' });
        return;
      }
    }
    scrollRef.current?.scrollTo({ y: Math.max(0, playerYRef.current - 12), animated });
  }, []);

  const handlePlayerLayout = useCallback(
    (event: { nativeEvent: { layout: { y: number } } }): void => {
      playerYRef.current = event.nativeEvent.layout.y;
      if (pendingScrollRef.current) scrollToPlayer();
    },
    [scrollToPlayer],
  );
  const choices = useMemo<CatalogChoice[]>(() => {
    const list: CatalogChoice[] = [];
    for (const addon of addonsQuery.data?.items ?? []) {
      for (const catalog of addon.catalogs ?? []) {
        list.push({
          ...catalog,
          addonId: addon.id,
          addonName: addon.name,
          label: `${addon.name} · ${catalog.name ?? `${catalog.type}/${catalog.id}`}`,
        });
      }
    }
    return list;
  }, [addonsQuery.data]);

  const activeChoice = choices.find((choice) => `${choice.addonId}|${choice.type}|${choice.id}` === selectedChoice) ?? choices[0] ?? null;
  const choiceKey = activeChoice ? `${activeChoice.type}|${activeChoice.id}` : '';

  const catalogQuery = useQuery({
    queryKey: ['addons', 'catalog', choiceKey, search],
    queryFn: () => fetchAddonCatalog({ type: activeChoice!.type, id: activeChoice!.id, search: search || undefined }),
    enabled: Boolean(activeChoice),
    staleTime: 20_000,
    retry: 1,
  });

  const metaQuery = useQuery({
    queryKey: ['addons', 'meta', selectedItem?.addonId, selectedItem?.type, selectedItem?.id],
    queryFn: async () => {
      try {
        return await fetchAddonMeta(selectedItem!.type, selectedItem!.id, selectedItem!.addonId);
      } catch (error) {
        const imdbId = selectedItem!.imdbId?.trim();
        if (imdbId && imdbId !== selectedItem!.id && /^tt\d+$/.test(imdbId)) {
          return fetchAddonMeta(selectedItem!.type, imdbId);
        }
        throw error;
      }
    },
    enabled: Boolean(selectedItem),
    staleTime: 30_000,
    retry: 1,
  });
  const meta = metaQuery.data?.meta;
  const isSeries = selectedItem?.type === 'series';
  const seriesVideos = useMemo<SeriesVideo[]>(() => {
    if (!selectedItem || selectedItem.type !== 'series' || !meta) return [];
    return (meta.videos ?? [])
      .filter(
        (video) =>
          typeof video.season === 'number' &&
          typeof video.episode === 'number' &&
          video.season > 0 &&
          video.episode >= 0,
      )
      .map((video) => ({
        id: video.id,
        title: video.title ?? '',
        season: video.season as number,
        episode: video.episode as number,
        overview: video.overview,
      }));
  }, [meta, selectedItem]);
  const seasons = useMemo(
    () => [...new Set(seriesVideos.map((video) => video.season))].sort((first, second) => first - second),
    [seriesVideos],
  );
  const activeSeason =
    seasonNumber !== null && seasons.includes(seasonNumber) ? seasonNumber : seasons[0] ?? null;
  const episodes = useMemo(
    () =>
      seriesVideos
        .filter((video) => video.season === activeSeason)
        .sort((first, second) => first.episode - second.episode),
    [activeSeason, seriesVideos],
  );

  useEffect(() => {
    if (!selectedItem || selectedItem.type !== 'series') {
      setSelectedVideo(null);
      setSeasonNumber(null);
      return;
    }
    if (!meta) return;
    if (seriesVideos.length === 0) {
      setSelectedVideo(null);
      setSeasonNumber(null);
      return;
    }
    if (selectedVideo && seriesVideos.some((video) => video.id === selectedVideo.id)) {
      if (seasonNumber !== selectedVideo.season) setSeasonNumber(selectedVideo.season);
      return;
    }
    const firstSeason = seasons[0] ?? seriesVideos[0]?.season ?? 1;
    const firstEpisode =
      seriesVideos
        .filter((video) => video.season === firstSeason)
        .sort((first, second) => first.episode - second.episode)[0] ?? null;
    setSeasonNumber(firstSeason);
    setSelectedVideo(firstEpisode);
  }, [meta, seasonNumber, seasons, selectedItem, selectedVideo, seriesVideos]);

  const selectedFavoriteItem = useMemo<AddonCatalogItem | null>(() => {
    if (!selectedItem) return null;
    return {
      ...selectedItem,
      name: meta?.name ?? selectedItem.name,
      poster: meta?.poster ?? selectedItem.poster ?? null,
      description: meta?.description ?? selectedItem.description ?? null,
      releaseInfo: meta?.releaseInfo ?? selectedItem.releaseInfo ?? null,
      genres: meta?.genres ?? selectedItem.genres,
    };
  }, [meta, selectedItem]);
  const selectedFavoriteKey = selectedFavoriteItem ? addonFavoriteKey(selectedFavoriteItem) : null;
  const selectedIsFavorite = Boolean(selectedFavoriteKey && favoriteAddonKeys.has(selectedFavoriteKey));

  const toggleSelectedFavorite = useCallback(async (): Promise<void> => {
    if (!selectedFavoriteItem || favoriteBusy) return;
    const input = addonCatalogItemToFavoriteInput(selectedFavoriteItem);
    if (!input) return;
    setFavoriteError(null);
    setFavoriteBusy(true);
    try {
      await setAddonFavorite(input, !selectedIsFavorite);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['addons', 'favorites'] }),
        queryClient.invalidateQueries({ queryKey: ['my-list'] }),
        queryClient.invalidateQueries({ queryKey: ['home'] }),
        queryClient.invalidateQueries({ queryKey: ['vod'] }),
      ]);
    } catch (error) {
      setFavoriteError(translateApiError(error, t));
    } finally {
      setFavoriteBusy(false);
    }
  }, [favoriteBusy, queryClient, selectedFavoriteItem, selectedIsFavorite, t]);

  const resolvedImdbId = meta?.imdbId?.trim() || selectedItem?.imdbId?.trim() || null;
  const episodeStreamId = selectedVideo
    ? selectedVideo.id.startsWith('tt')
      ? selectedVideo.id
      : resolvedImdbId
        ? `${resolvedImdbId}:${selectedVideo.season}:${selectedVideo.episode}`
        : selectedVideo.id
    : null;
  const streamId = selectedItem
    ? isSeries
      ? episodeStreamId ?? (meta && seriesVideos.length === 0 ? selectedItem.imdbId ?? selectedItem.id : null)
      : resolvedImdbId ?? selectedItem.id
    : null;

  const streamsQuery = useQuery({
    queryKey: ['addons', 'streams', selectedItem?.type, streamId],
    queryFn: () => fetchAddonStreams(selectedItem!.type, streamId!),
    enabled: Boolean(selectedItem && streamId),
    staleTime: 0,
    retry: 1,
  });
  const streams = streamsQuery.data?.items ?? [];
  const hasTorrentStreams = streams.some((stream) => stream.format === 'torrent');
  const torrentStreams = useMemo(() => streams.filter((stream) => stream.format === 'torrent'), [streams]);
  const otherStreams = useMemo(() => streams.filter((stream) => stream.format !== 'torrent'), [streams]);
  const providerGroups = useMemo(() => groupTorrentStreams(streams), [streams]);
  const visibleTorrentStreams = useMemo(
    () =>
      selectedProvider === 'all'
        ? torrentStreams
        : torrentStreams.filter((stream) => torrentProviderKey(stream) === selectedProvider),
    [selectedProvider, torrentStreams],
  );
  const activeProvider =
    selectedProvider === 'all' || providerGroups.some((group) => group.key === selectedProvider)
      ? selectedProvider
      : 'all';
  const backgroundUri = resolveMediaUrl(meta?.background ?? meta?.poster ?? selectedItem?.poster ?? null);
  const showBackground = Boolean(backgroundUri) && !backgroundFailed;
  const ageBadge = formatAgeBadge(meta?.ageRating);

  useEffect(() => {
    setSelectedProvider('all');
    setBackgroundFailed(false);
  }, [selectedItem?.addonId, selectedItem?.id, streamId]);

  useEffect(() => {
    if (selectedProvider !== 'all' && !providerGroups.some((group) => group.key === selectedProvider)) {
      setSelectedProvider('all');
    }
  }, [providerGroups, selectedProvider]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!ticket?.metadataPending || !selectedItem || !streamId || playingIndex === null) return;
    const ticketUrl = ticket.proxyUrl;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async (): Promise<void> => {
      attempts += 1;
      try {
        const metadata = await fetchAddonPlaybackMetadata({
          type: selectedItem.type,
          id: streamId,
          index: playingIndex,
        });
        if (cancelled) return;
        setTicket((current) =>
          current && current.proxyUrl === ticketUrl
            ? {
                ...current,
                durationSeconds: metadata.durationSeconds,
                audioTracks: metadata.audioTracks,
                subtitles: metadata.subtitles,
                metadataPending: metadata.pending,
              }
            : current,
        );
        if (metadata.pending && attempts < 30) timer = setTimeout(() => void poll(), 2000);
      } catch {
        if (!cancelled && attempts < 30) timer = setTimeout(() => void poll(), 3000);
      }
    };
    timer = setTimeout(() => void poll(), 1200);
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [ticket?.metadataPending, ticket?.proxyUrl, selectedItem, streamId, playingIndex]);

  const closePlayer = (): void => {
    setTicket(null);
    setStreamError(null);
    setNativeTranscodeFallback(false);
    setPlayingIndex(null);
    setStartPosition(0);
    setSelectedAudioTrack(null);
    setSelectedSubtitleTrack(null);
  };

  const playStream = async (index: number): Promise<void> => {
    if (!selectedItem || !streamId || playBusy !== null) return;
    const target = streams[index];
    if (target && target.playable === false) return;
    setPlayBusy(index);
    setStreamError(null);
    try {
      const created = await requestAddonPlayback({
        type: selectedItem.type,
        id: streamId,
        index,
      });
      setTicket(created);
      setNativeTranscodeFallback(false);
      setPlayingIndex(index);
      setStartPosition(0);
      setSelectedAudioTrack(null);
      setSelectedSubtitleTrack(null);
      pendingScrollRef.current = true;
      setTimeout(() => {
        if (pendingScrollRef.current) scrollToPlayer();
      }, 120);
    } catch (error) {
      setStreamError(translateApiError(error, t));
    } finally {
      setPlayBusy(null);
    }
  };

  const reloadSource = async (options: VodReloadSourceOptions): Promise<void> => {
    if (!selectedItem || !streamId || playingIndex === null) return;
    setStreamError(null);
    try {
      const created = await requestAddonPlayback({
        type: selectedItem.type,
        id: streamId,
        index: playingIndex,
        ...(options.startSeconds > 0 ? { startSeconds: Math.round(options.startSeconds * 100) / 100 } : {}),
        ...(options.audioTrack !== null && options.audioTrack !== undefined ? { audioTrack: options.audioTrack } : {}),
      });
      setTicket(created);
      setNativeTranscodeFallback(false);
      setStartPosition(options.startSeconds);
      setSelectedAudioTrack(options.audioTrack ?? null);
    } catch (error) {
      setStreamError(translateApiError(error, t));
      throw error;
    }
  };

  const loadSubtitles = useCallback(
    async (track: number, startSeconds: number, durationSeconds: number) => {
      if (!selectedItem || !streamId || playingIndex === null) return [];
      const result = await fetchAddonSubtitleCues({
        type: selectedItem.type,
        id: streamId,
        index: playingIndex,
        track,
        start: Math.max(0, Math.round(startSeconds * 100) / 100),
        duration: durationSeconds,
      });
      return result.cues;
    },
    [playingIndex, selectedItem, streamId],
  );

  const selectEpisode = (episode: SeriesVideo): void => {
    if (selectedVideo?.id === episode.id) return;
    setSelectedVideo(episode);
    setSeasonNumber(episode.season);
    closePlayer();
  };

  const selectSeason = (season: number): void => {
    const firstEpisode =
      seriesVideos
        .filter((video) => video.season === season)
        .sort((first, second) => first.episode - second.episode)[0] ?? null;
    setSeasonNumber(season);
    if (firstEpisode && selectedVideo?.id !== firstEpisode.id) {
      setSelectedVideo(firstEpisode);
      closePlayer();
    }
  };

  const listError = catalogQuery.error ? translateApiError(catalogQuery.error, t) : null;
  const metaError = metaQuery.error ? translateApiError(metaQuery.error, t) : null;
  const useNativeDirect =
    Platform.OS !== 'web' && Boolean(ticket?.directProxyUrl) && !nativeTranscodeFallback;
  const playerSrc = ticket
    ? useNativeDirect && ticket.directProxyUrl
      ? ticket.directProxyUrl
      : ticket.proxyUrl
    : '';
  const playerFormat = useNativeDirect ? 'file' : ticket?.format;
  const handlePlayerError = (): void => {
    if (Platform.OS !== 'web' && ticket?.directProxyUrl && !nativeTranscodeFallback) {
      setNativeTranscodeFallback(true);
      setStreamError(null);
      return;
    }
    setStreamError(t('vod.playbackError'));
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={[styles.screen, { backgroundColor: colors.bg }]}
      contentContainerStyle={tvFullscreen ? styles.fullscreenContent : styles.content}
      scrollEnabled={!tvFullscreen}
      showsVerticalScrollIndicator={!tvFullscreen}
      testID="addons-screen"
    >
      {!fromVod ? (
        <View style={tvFullscreen ? styles.hidden : { gap: 14 }}>
          <View style={{ gap: 3 }}>
            <Text variant="h1">{t('addons.title')}</Text>
            <Text variant="body" color="textMuted">{t('addons.subtitle')}</Text>
          </View>

          {addonsQuery.error ? <Banner kind="error" message={translateApiError(addonsQuery.error, t)} /> : null}

          <Panel title={t('addons.catalogs')} testID="addons-catalogs">
            {addonsQuery.isLoading ? (
              <Skeleton height={32} radius={999} />
            ) : choices.length === 0 ? (
              <Text variant="caption" color="textMuted">{t('addons.noCatalogs')}</Text>
            ) : (
              <ChipRow>
                {choices.map((choice) => {
                  const key = `${choice.addonId}|${choice.type}|${choice.id}`;
                  return (
                    <Chip
                      key={key}
                      testID={`addon-catalog-${choice.type}-${choice.id}`}
                      label={choice.label}
                      active={activeChoice === choice}
                      onPress={() => {
                        setSelectedChoice(key);
                        setSelectedItem(null);
                        setSelectedVideo(null);
                        setSeasonNumber(null);
                        closePlayer();
                      }}
                    />
                  );
                })}
              </ChipRow>
            )}
            <TextField
              testID="addon-search"
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder={t('addons.searchPlaceholder')}
              leftIcon="search-outline"
            />
          </Panel>
        </View>
      ) : null}

      {ticket ? (
        <View
          ref={playerPanelRef}
          onLayout={handlePlayerLayout}
          style={tvFullscreen ? styles.fullscreenPlayerWrap : undefined}
        >
          <Panel testID="addon-player-section" style={tvFullscreen ? styles.fullscreenPanel : undefined}>
            <View style={[styles.headerRow, tvFullscreen ? styles.hidden : null]}>
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{ticket.title}</Text>
              <Button
                testID="addon-player-close"
                label={t('common.close')}
                size="sm"
                variant="secondary"
                onPress={closePlayer}
              />
            </View>
            <View
              style={[
                styles.playerFrame,
                tvFullscreen
                  ? styles.fullscreenPlayerFrame
                  : { aspectRatio: 16 / 9, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <PlayerVod
                key={`${ticket.proxyUrl}:${playerSrc}:${startPosition}`}
                src={playerSrc}
                format={playerFormat ?? 'file'}
                title={ticket.title}
                startPosition={startPosition}
                durationSeconds={ticket.durationSeconds ?? null}
                audioTracks={ticket.audioTracks ?? []}
                subtitles={ticket.subtitles ?? []}
                audioTrack={selectedAudioTrack}
                subtitleTrack={selectedSubtitleTrack}
                onReloadSource={reloadSource}
                onSelectSubtitleTrack={setSelectedSubtitleTrack}
                loadSubtitles={loadSubtitles}
                onPlaying={handleTvVodPlaying}
                fullscreen={Platform.isTV ? tvFullscreen : undefined}
                onToggleFullscreen={Platform.isTV ? toggleFullscreen : undefined}
                onError={handlePlayerError}
              />
            </View>
            {streamError ? <Banner kind="error" message={streamError} /> : null}
          </Panel>
        </View>
      ) : null}

      {selectedItem ? (
        <View
          testID="addon-meta-detail"
          style={[
            styles.extendedCard,
            { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
            tvFullscreen ? styles.hidden : null,
          ]}
        >
          <View style={[styles.extendedHero, { height: compact ? 270 : 350 }]}>
            {showBackground && backgroundUri ? (
              <Image
                source={{ uri: backgroundUri }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="disk"
                transition={200}
                onError={() => setBackgroundFailed(true)}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.extendedHeroFallback,
                  { backgroundColor: withAlpha(colors.primary, 0.35) },
                ]}
              >
                <Ionicons
                  name={isSeries ? 'tv-outline' : 'film-outline'}
                  size={64}
                  color={withAlpha('#FFFFFF', 0.22)}
                />
              </View>
            )}
            <LinearGradient
              colors={['rgba(7,11,24,0.16)', 'rgba(7,11,24,0.72)', '#070B18']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.extendedHeroContent}>
              <View style={styles.headerRow}>
                <Button
                  testID="addon-meta-back"
                  label={t('common.back')}
                  icon="arrow-back-outline"
                  size="sm"
                  variant="secondary"
                  hasTVPreferredFocus={Platform.isTV}
                  onPress={() => {
                    setSelectedItem(null);
                    setSelectedVideo(null);
                    setSeasonNumber(null);
                    closePlayer();
                    if (fromVod) router.back();
                  }}
                />
                <View style={{ flex: 1 }} />
                {selectedFavoriteItem && (selectedFavoriteItem.type === 'movie' || selectedFavoriteItem.type === 'series') ? (
                  <Button
                    testID="addon-meta-favorite"
                    label={selectedIsFavorite ? t('vod.favoriteRemove') : t('vod.favoriteAdd')}
                    icon={selectedIsFavorite ? 'bookmark' : 'bookmark-outline'}
                    size="sm"
                    variant="secondary"
                    loading={favoriteBusy}
                    onPress={() => void toggleSelectedFavorite()}
                  />
                ) : null}
              </View>
              <View style={{ flex: 1 }} />
              <View style={styles.extendedTitleRow}>
                <Text variant="h1" style={styles.extendedTitle} numberOfLines={2}>
                  {meta?.name ?? selectedItem.name}
                </Text>
                {ageBadge ? (
                  <View
                    testID="addon-meta-pegi"
                    style={[
                      styles.pegiBadge,
                      { borderColor: colors.accent, backgroundColor: 'rgba(7,11,24,0.72)' },
                    ]}
                  >
                    <Text variant="caption" style={{ color: colors.accent, fontWeight: '800' }}>
                      {ageBadge}
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.extendedInfoRow}>
                {meta?.releaseInfo || selectedItem.releaseInfo ? (
                  <Text variant="caption" color="textMuted">
                    {meta?.releaseInfo ?? selectedItem.releaseInfo}
                  </Text>
                ) : null}
                {meta?.runtime ? (
                  <Text variant="caption" color="textMuted">{meta.runtime}</Text>
                ) : null}
                {meta?.genres && meta.genres.length > 0 ? (
                  <Text variant="caption" color="textMuted">{meta.genres.join(' · ')}</Text>
                ) : null}
                {meta?.imdbRating ? (
                  <Text variant="caption" color="textMuted">★ {meta.imdbRating}</Text>
                ) : null}
                {selectedItem.imdbId || meta?.imdbId ? (
                  <Text variant="caption" color="textMuted">{meta?.imdbId ?? selectedItem.imdbId}</Text>
                ) : null}
              </View>
              {meta?.description || selectedItem.description ? (
                <Text variant="body" style={styles.extendedDescription} numberOfLines={compact ? 4 : 5}>
                  {meta?.description ?? selectedItem.description}
                </Text>
              ) : null}
              {meta?.cast && meta.cast.length > 0 ? (
                <Text variant="caption" color="textMuted" numberOfLines={2} style={styles.extendedCast}>
                  {t('vod.cast')}: {meta.cast.join(', ')}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.extendedBody}>
          {favoriteError ? <Banner kind="error" message={favoriteError} /> : null}
          {metaQuery.isLoading && !isSeries ? <ActivityIndicator color={colors.accent} /> : null}
          {metaError ? (
            <View style={{ gap: 8 }}>
              <Banner kind="error" message={metaError} />
              <Button
                testID="addon-meta-retry"
                label={t('common.retry')}
                icon="refresh-outline"
                size="sm"
                variant="secondary"
                onPress={() => void metaQuery.refetch()}
              />
            </View>
          ) : null}

          {isSeries ? (
            <View style={{ gap: 10 }} testID="addon-series-selector">
              {metaQuery.isLoading ? (
                <View style={{ gap: 8 }}>
                  <Text variant="caption" color="textMuted">{t('addons.seriesMetaLoading')}</Text>
                  <Skeleton height={32} radius={999} />
                  <Skeleton height={64} radius={10} />
                </View>
              ) : seasons.length > 0 ? (
                <>
                  <View style={{ gap: 6 }}>
                    <Text variant="caption" color="textMuted" style={styles.sectionLabel}>
                      {t('addons.seasonLabel')}
                    </Text>
                    <ChipRow>
                      {seasons.map((season) => (
                        <Chip
                          key={season}
                          testID={`addon-season-${season}`}
                          label={t('vod.seasonNumber', { number: season })}
                          active={activeSeason === season}
                          onPress={() => selectSeason(season)}
                        />
                      ))}
                    </ChipRow>
                  </View>
                  <View style={{ gap: 6 }}>
                    <Text variant="caption" color="textMuted" style={styles.sectionLabel}>
                      {t('addons.episodesLabel')}
                    </Text>
                    <View style={{ gap: 6 }} testID="addon-episodes">
                      {episodes.map((episode) => {
                        const active = selectedVideo?.id === episode.id;
                        return (
                          <Pressable
                            key={episode.id}
                            testID={`addon-episode-${episode.season}-${episode.episode}`}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => selectEpisode(episode)}
                            style={({ pressed, focused }) => [
                              styles.episodeRow,
                              {
                                borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
                                borderWidth: focused ? 2 : 1,
                                backgroundColor: focused
                                  ? withAlpha(colors.focus, 0.12)
                                  : active
                                    ? colors.surface2
                                    : 'transparent',
                                borderRadius: radii.md,
                                opacity: pressed ? 0.85 : 1,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.episodeBadge,
                                {
                                  backgroundColor: active ? colors.primary : colors.surface2,
                                  borderRadius: radii.sm,
                                },
                              ]}
                            >
                              <Text
                                variant="caption"
                                style={{ color: active ? colors.onPrimary : colors.text, fontWeight: '700' }}
                              >
                                {`T${episode.season}E${episode.episode}`}
                              </Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                              <Text variant="bodyStrong" numberOfLines={1}>
                                {episode.title || t('addons.episodeTitle', { number: episode.episode })}
                              </Text>
                              {episode.overview ? (
                                <Text variant="caption" color="textMuted" numberOfLines={2}>
                                  {episode.overview}
                                </Text>
                              ) : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </>
              ) : meta ? (
                <Text variant="caption" color="textMuted">{t('addons.noEpisodes')}</Text>
              ) : null}
            </View>
          ) : null}

          {!isSeries || streamId ? (
            <>
              <View style={styles.streamsHeaderRow}>
                <Text variant="h3">
                  {isSeries && selectedVideo
                    ? t('addons.streamsForEpisode', {
                        season: selectedVideo.season,
                        episode: selectedVideo.episode,
                      })
                    : t('addons.streams')}
                </Text>
                {torrentStreams.length > 0 ? (
                  <Text variant="caption" color="textMuted">
                    {t('addons.providers')}: {providerGroups.length}
                  </Text>
                ) : null}
              </View>
              {streamsQuery.isLoading ? <Skeleton height={48} radius={10} /> : null}
              {streamsQuery.error ? <Banner kind="error" message={translateApiError(streamsQuery.error, t)} /> : null}
              {streams.length === 0 && !streamsQuery.isLoading ? (
                <Text variant="caption" color="textMuted">{t('addons.noStreams')}</Text>
              ) : null}
              {torrentStreams.length > 0 ? (
                <View style={{ gap: 10 }} testID="addon-streams">
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.providerFilters}
                    testID="addon-provider-filters"
                  >
                    {[
                      { key: 'all', name: t('vod.providerAll'), count: torrentStreams.length },
                      ...providerGroups.map((group) => ({
                        key: group.key,
                        name: group.name,
                        count: group.streams.length,
                      })),
                    ].map((provider) => {
                      const active = activeProvider === provider.key;
                      return (
                        <Pressable
                          key={provider.key}
                          testID={`addon-provider-${provider.key}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => setSelectedProvider(provider.key)}
                          style={({ pressed, focused }) => [
                            styles.providerChip,
                            {
                              borderRadius: radii.pill,
                              borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
                              borderWidth: focused ? 2 : 1,
                              backgroundColor: active ? colors.primary : colors.surface2,
                              opacity: pressed ? 0.85 : 1,
                            },
                          ]}
                        >
                          <Text
                            variant="caption"
                            style={{ color: active ? colors.onPrimary : colors.text, fontWeight: '700' }}
                          >
                            {provider.name} ({provider.count})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.streamSlider}
                    testID="addon-stream-slider"
                  >
                    {visibleTorrentStreams.map((stream) => {
                      const info = streamCardMeta(stream);
                      const canPlay = stream.playable !== false;
                      return (
                        <View
                          key={`${stream.addonId}-${stream.index}`}
                          testID={`addon-stream-${stream.index}`}
                          style={[
                            styles.streamCard,
                            {
                              width: compact ? 256 : 310,
                              borderColor: colors.border,
                              backgroundColor: colors.surface2,
                              borderRadius: radii.md,
                            },
                          ]}
                        >
                          <View style={styles.streamCardTop}>
                            <View
                              style={[
                                styles.providerBadge,
                                {
                                  borderColor: withAlpha(colors.accent, 0.5),
                                  backgroundColor: withAlpha(colors.accent, 0.12),
                                  borderRadius: radii.pill,
                                },
                              ]}
                            >
                              <Text
                                variant="caption"
                                style={{ color: colors.accent, fontWeight: '700' }}
                                numberOfLines={1}
                              >
                                {info.provider}
                              </Text>
                            </View>
                            {stream.name ? (
                              <Text variant="caption" color="primaryText" numberOfLines={1} style={{ flex: 1 }}>
                                {stream.name.replace(/\s+/g, ' ').trim()}
                              </Text>
                            ) : null}
                          </View>
                          <Text variant="bodyStrong" numberOfLines={2}>
                            {streamCardTitle(stream)}
                          </Text>
                          <View style={styles.streamCardMetaRow}>
                            {info.size ? (
                              <Text variant="caption" color="textMuted">{info.size}</Text>
                            ) : null}
                            {info.seeds ? (
                              <Text variant="caption" color="textMuted">
                                {t('addons.seeds', { count: info.seeds })}
                              </Text>
                            ) : null}
                            {stream.description && !info.size && !info.seeds ? (
                              <Text variant="caption" color="textMuted" numberOfLines={2}>
                                {stream.description}
                              </Text>
                            ) : null}
                          </View>
                          <View style={{ flex: 1 }} />
                          <View style={styles.streamCardActions}>
                            {canPlay ? (
                              <Button
                                testID={`addon-stream-play-${stream.index}`}
                                label={t('vod.watch')}
                                icon="play"
                                size="sm"
                                loading={playBusy === stream.index}
                                disabled={playBusy !== null}
                                onPress={() => void playStream(stream.index)}
                              />
                            ) : null}
                            {stream.magnetUri ? (
                              <Button
                                testID={`addon-stream-magnet-${stream.index}`}
                                label={t('addons.openMagnet')}
                                icon="link-outline"
                                size="sm"
                                variant="secondary"
                                disabled={playBusy !== null}
                                onPress={() => void Linking.openURL(stream.magnetUri as string).catch(() => undefined)}
                              />
                            ) : null}
                            {!canPlay && !stream.magnetUri ? (
                              <Text variant="caption" color="textMuted">{t('addons.notPlayable')}</Text>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </ScrollView>
                  {hasTorrentStreams ? <Banner kind="warning" message={t('addons.torrentNotice')} /> : null}
                </View>
              ) : null}
              {otherStreams.length > 0 ? (
                <View style={{ gap: 8 }} testID="addon-other-streams">
                  {hasTorrentStreams ? (
                    <Text variant="caption" color="textMuted" style={styles.sectionLabel}>
                      {t('addons.otherStreams')}
                    </Text>
                  ) : null}
                  {otherStreams.map((stream) => {
                    const canPlay = stream.playable !== false;
                    return (
                      <View
                        key={`${stream.addonId}-${stream.index}`}
                        testID={`addon-stream-${stream.index}`}
                        style={[
                          styles.streamRow,
                          {
                            borderColor: colors.border,
                            backgroundColor: colors.surface2,
                            borderRadius: radii.md,
                          },
                        ]}
                      >
                        <Ionicons
                          name={stream.format === 'hls' ? 'tv-outline' : 'film-outline'}
                          size={20}
                          color={colors.primaryText}
                        />
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text variant="bodyStrong" numberOfLines={2}>
                            {stream.title ?? stream.name ?? t('addons.stream')}
                          </Text>
                          <Text variant="caption" color="textMuted" numberOfLines={2}>
                            {stream.addonName} · {stream.format.toUpperCase()}
                            {stream.description ? ` · ${stream.description}` : ''}
                          </Text>
                        </View>
                        {canPlay ? (
                          <Button
                            testID={`addon-stream-play-${stream.index}`}
                            label={t('vod.watch')}
                            icon="play"
                            size="sm"
                            loading={playBusy === stream.index}
                            disabled={playBusy !== null}
                            onPress={() => void playStream(stream.index)}
                          />
                        ) : (
                          <Text variant="caption" color="textMuted">{t('addons.notPlayable')}</Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </>
          ) : isSeries && !metaQuery.isLoading && !metaError ? (
            <Text variant="caption" color="textMuted">{t('addons.selectEpisode')}</Text>
          ) : null}
          </View>
        </View>
      ) : (
        <View style={[{ gap: 10 }, tvFullscreen ? styles.hidden : null]} testID="addon-catalog-results">
          {catalogQuery.isLoading ? (
            <View style={styles.grid}>
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} width={150} height={210} radius={12} />
              ))}
            </View>
          ) : listError ? (
            <View style={{ gap: 8 }}>
              <Banner kind="error" message={listError} />
              <Button label={t('common.retry')} size="sm" variant="secondary" onPress={() => void catalogQuery.refetch()} />
            </View>
          ) : (catalogQuery.data?.items ?? []).length === 0 ? (
            <Text variant="caption" color="textMuted">{t('addons.empty')}</Text>
          ) : (
            <View style={styles.grid}>
              {(catalogQuery.data?.items ?? []).map((item) => (
                <Pressable
                  key={`${item.addonId}-${item.id}`}
                  testID={`addon-meta-card-${item.id}`}
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedItem(item);
                    setSelectedVideo(null);
                    setSeasonNumber(null);
                    closePlayer();
                  }}
                  style={({ pressed }) => [
                    styles.metaCard,
                    { width: 160, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.md, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <View style={[styles.metaPoster, { backgroundColor: colors.surface2, borderRadius: radii.sm }]}>
                    <Ionicons name="extension-puzzle-outline" size={28} color={colors.textMuted} />
                  </View>
                  <Text variant="bodyStrong" numberOfLines={1}>{item.name}</Text>
                  <Text variant="caption" color="textMuted" numberOfLines={2}>
                    {item.addonName}{item.releaseInfo ? ` · ${item.releaseInfo}` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  hidden: { display: 'none' },
  content: { padding: 16, gap: 14, paddingBottom: 34, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  fullscreenContent: { flexGrow: 1, padding: 0, gap: 0, width: '100%', maxWidth: '100%', alignSelf: 'stretch' },
  fullscreenPlayerWrap: { flex: 1, width: '100%' },
  fullscreenPanel: {
    flex: 1,
    width: '100%',
    padding: 0,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: '#000000',
    shadowOpacity: 0,
    elevation: 0,
    gap: 0,
  },
  fullscreenPlayerFrame: {
    flex: 1,
    width: '100%',
    aspectRatio: undefined,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: '#000000',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  extendedCard: { width: '100%', overflow: 'hidden', borderWidth: 1 },
  extendedHero: { width: '100%', position: 'relative', overflow: 'hidden' },
  extendedHeroFallback: { alignItems: 'center', justifyContent: 'center' },
  extendedHeroContent: { flex: 1, padding: 18, gap: 8 },
  extendedTitleRow: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 },
  extendedTitle: { color: '#FFFFFF', flexShrink: 1 },
  pegiBadge: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  extendedInfoRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  extendedDescription: { color: '#D5DBF5' },
  extendedCast: { color: '#A9B3D4' },
  extendedBody: { padding: 16, gap: 14 },
  streamsHeaderRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  providerFilters: { gap: 8, paddingRight: 12 },
  providerChip: { paddingHorizontal: 12, paddingVertical: 8 },
  streamSlider: { gap: 12, paddingRight: 16, paddingVertical: 2 },
  streamCard: { borderWidth: 1, padding: 12, gap: 8, minHeight: 190 },
  streamCardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  providerBadge: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2, maxWidth: '55%' },
  streamCardMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  streamCardActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metaCard: { borderWidth: 1, padding: 10, gap: 5 },
  metaPoster: { height: 130, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  playerFrame: { width: '100%', overflow: 'hidden', borderWidth: 1, backgroundColor: '#000000' },
  streamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 10, flexWrap: 'wrap' },
  sectionLabel: { fontWeight: '700', textTransform: 'uppercase', fontSize: 10.5 },
  episodeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 10 },
  episodeBadge: { paddingHorizontal: 8, paddingVertical: 4, minWidth: 58, alignItems: 'center', justifyContent: 'center' },
});
