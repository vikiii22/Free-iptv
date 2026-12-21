import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, ChipRow, Panel } from '@/features/admin/adminShared';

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
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      testID="addons-screen"
    >
      {!fromVod ? (
        <>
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
        </>
      ) : null}

      {ticket ? (
        <View ref={playerPanelRef} onLayout={handlePlayerLayout}>
          <Panel testID="addon-player-section">
            <View style={styles.headerRow}>
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{ticket.title}</Text>
              <Button
                testID="addon-player-close"
                label={t('common.close')}
                size="sm"
                variant="secondary"
                onPress={closePlayer}
              />
            </View>
            <View style={[styles.playerFrame, { borderColor: colors.border, borderRadius: radii.md }]}>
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
                onError={handlePlayerError}
              />
            </View>
            {streamError ? <Banner kind="error" message={streamError} /> : null}
          </Panel>
        </View>
      ) : null}

      {selectedItem ? (
        <Panel testID="addon-meta-detail">
          <View style={styles.headerRow}>
            <Button
              testID="addon-meta-back"
              label={t('common.back')}
              icon="arrow-back-outline"
              size="sm"
              variant="secondary"
              onPress={() => {
                setSelectedItem(null);
                setSelectedVideo(null);
                setSeasonNumber(null);
                closePlayer();
                if (fromVod) router.back();
              }}
            />
            <Text variant="h3" style={{ flex: 1 }} numberOfLines={2}>{meta?.name ?? selectedItem.name}</Text>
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
          {meta ? (
            <>
              <Text variant="body" color="textMuted">{meta.description ?? selectedItem.description ?? ''}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {meta.releaseInfo ? <Text variant="caption" color="textMuted">{meta.releaseInfo}</Text> : null}
                {meta.genres && meta.genres.length > 0 ? (
                  <Text variant="caption" color="textMuted">{meta.genres.join(' · ')}</Text>
                ) : null}
                {selectedItem.imdbId || meta.imdbId ? (
                  <Text variant="caption" color="textMuted">{meta.imdbId ?? selectedItem.imdbId}</Text>
                ) : null}
              </View>
              {meta.cast && meta.cast.length > 0 ? (
                <Text variant="caption" color="textMuted">{t('vod.cast')}: {meta.cast.join(', ')}</Text>
              ) : null}
            </>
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
                            style={[
                              styles.episodeRow,
                              {
                                borderColor: active ? colors.primary : colors.border,
                                backgroundColor: active ? colors.surface2 : 'transparent',
                                borderRadius: radii.md,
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
              <Text variant="h3">
                {isSeries && selectedVideo
                  ? t('addons.streamsForEpisode', {
                      season: selectedVideo.season,
                      episode: selectedVideo.episode,
                    })
                  : t('addons.streams')}
              </Text>
              {streamsQuery.isLoading ? <Skeleton height={48} radius={10} /> : null}
              {streamsQuery.error ? <Banner kind="error" message={translateApiError(streamsQuery.error, t)} /> : null}
              {hasTorrentStreams ? <Banner kind="warning" message={t('addons.torrentNotice')} /> : null}
              {streams.length === 0 && !streamsQuery.isLoading ? (
                <Text variant="caption" color="textMuted">{t('addons.noStreams')}</Text>
              ) : null}
              <View style={{ gap: 8 }} testID="addon-streams">
                {streams.map((stream) => {
                  const isTorrent = stream.format === 'torrent';
                  const canPlay = stream.playable !== false;
                  return (
                    <View
                      key={`${stream.addonId}-${stream.index}`}
                      testID={`addon-stream-${stream.index}`}
                      style={[styles.streamRow, { borderColor: colors.border, backgroundColor: colors.surface2, borderRadius: radii.md }]}
                    >
                      <Ionicons
                        name={isTorrent ? 'cloud-download-outline' : stream.format === 'hls' ? 'tv-outline' : 'film-outline'}
                        size={20}
                        color={colors.primaryText}
                      />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        {isTorrent ? (
                          <>
                            {stream.name ? (
                              <Text variant="caption" color="primaryText" numberOfLines={1}>
                                {stream.name.replace(/\s+/g, ' ').trim()}
                              </Text>
                            ) : null}
                            <Text variant="bodyStrong" numberOfLines={4}>
                              {stream.title ?? stream.name ?? t('addons.stream')}
                            </Text>
                            <Text variant="caption" color="textMuted" numberOfLines={2}>
                              {stream.addonName} · TORRENT{stream.description ? ` · ${stream.description}` : ''}
                            </Text>
                          </>
                        ) : (
                          <>
                            <Text variant="bodyStrong" numberOfLines={2}>
                              {stream.title ?? stream.name ?? t('addons.stream')}
                            </Text>
                            <Text variant="caption" color="textMuted" numberOfLines={2}>
                              {stream.addonName} · {stream.format.toUpperCase()}
                              {stream.description ? ` · ${stream.description}` : ''}
                            </Text>
                          </>
                        )}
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
                      ) : null}
                      {isTorrent && stream.magnetUri ? (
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
                  );
                })}
              </View>
            </>
          ) : isSeries && !metaQuery.isLoading && !metaError ? (
            <Text variant="caption" color="textMuted">{t('addons.selectEpisode')}</Text>
          ) : null}
        </Panel>
      ) : (
        <View style={{ gap: 10 }} testID="addon-catalog-results">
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
  content: { padding: 16, gap: 14, paddingBottom: 34, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metaCard: { borderWidth: 1, padding: 10, gap: 5 },
  metaPoster: { height: 130, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  playerFrame: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden', borderWidth: 1, backgroundColor: '#000000' },
  streamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 10, flexWrap: 'wrap' },
  sectionLabel: { fontWeight: '700', textTransform: 'uppercase', fontSize: 10.5 },
  episodeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 10 },
  episodeBadge: { paddingHorizontal: 8, paddingVertical: 4, minWidth: 58, alignItems: 'center', justifyContent: 'center' },
});
