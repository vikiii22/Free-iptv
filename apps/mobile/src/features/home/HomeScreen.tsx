import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  addonCatalogItemToFavoriteInput,
  addonFavoriteKey,
  fetchAddonCatalog,
  fetchAddonFavorites,
  fetchAddons,
  setAddonFavorite,
  type AddonCatalogItem,
} from '@/api/addons';
import { translateApiError } from '@/api/errors';
import type { VodCard as VodCardType } from '@/api/types';
import { fetchHome, fetchMyList, setVodFavorite } from '@/api/vod';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { addonDetailRoute } from '@/features/addons/addonNavigation';
import { ChannelLogo } from '@/features/live/ChannelLogo';
import { MiniLivePlayer } from '@/features/home/MiniLivePlayer';
import { AddonVodCard } from '@/features/vod/AddonVodCard';
import { VodCard } from '@/features/vod/VodCard';
import { resolveMediaUrl } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface HomeAddonCatalog {
  key: string;
  addonId: string;
  addonName: string;
  type: string;
  catalogId: string;
  title: string;
}

interface HomeAddonRailProps {
  catalog: HomeAddonCatalog;
  cardWidth: number;
  compact: boolean;
  favoriteKeys: Set<string>;
  favoriteBusyKey: string | null;
  onOpen: (item: AddonCatalogItem) => void;
  onToggleFavorite: (item: AddonCatalogItem) => void;
}

function HomeAddonRail({
  catalog,
  cardWidth,
  compact,
  favoriteKeys,
  favoriteBusyKey,
  onOpen,
  onToggleFavorite,
}: HomeAddonRailProps): React.JSX.Element | null {
  const { colors, radii } = useTheme();
  const query = useQuery({
    queryKey: ['home', 'addon-catalog', catalog.key],
    queryFn: () =>
      fetchAddonCatalog({
        type: catalog.type,
        id: catalog.catalogId,
        addonId: catalog.addonId,
      }),
    staleTime: 60_000,
    retry: 1,
  });
  const items = query.data?.items ?? [];
  if (!query.isLoading && query.error) return null;
  if (!query.isLoading && items.length === 0) return null;
  return (
    <View style={{ gap: 10 }} testID={`home-addon-row-${catalog.key}`}>
      <View style={styles.rowHeader}>
        <Text variant="h2">{catalog.title}</Text>
      </View>
      {query.isLoading ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowContent}>
          {Array.from({ length: compact ? 3 : 6 }, (_, index) => (
            <Skeleton key={index} width={cardWidth} height={Math.round(cardWidth * 1.45)} radius={radii.md} />
          ))}
        </ScrollView>
      ) : (
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rowContent}
          data={items.slice(0, 12)}
          keyExtractor={(item) => addonFavoriteKey(item)}
          extraData={{ favoriteKeys, favoriteBusyKey }}
          initialNumToRender={compact ? 4 : 6}
          maxToRenderPerBatch={compact ? 4 : 6}
          windowSize={3}
          getItemLayout={(_, index) => ({
            length: cardWidth,
            offset: (cardWidth + 12) * index,
            index,
          })}
          renderItem={({ item }) => {
            const key = addonFavoriteKey(item);
            return (
              <AddonVodCard
                item={item}
                width={cardWidth}
                onOpen={() => onOpen(item)}
                isFavorite={favoriteKeys.has(key)}
                favoriteBusy={favoriteBusyKey === key}
                onToggleFavorite={() => onToggleFavorite(item)}
              />
            );
          }}
        />
      )}
    </View>
  );
}

export function HomeScreen(): React.JSX.Element {
  const { user } = useAuth();
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const compact = width < 640;
  const padding = compact ? 16 : 26;
  const cardWidth = compact ? 138 : width >= 1280 ? 178 : 164;
  const miniPlayerWidth = compact ? Math.min(360, Math.max(240, width - padding * 2)) : 460;

  const homeQuery = useQuery({
    queryKey: ['home'],
    queryFn: fetchHome,
    staleTime: 30_000,
    retry: 1,
  });
  const myListQuery = useQuery({
    queryKey: ['my-list'],
    queryFn: fetchMyList,
    staleTime: 15_000,
    retry: 1,
  });
  const addonsQuery = useQuery({
    queryKey: ['addons', 'list'],
    queryFn: fetchAddons,
    staleTime: 60_000,
    retry: 1,
  });
  const addonFavoritesQuery = useQuery({
    queryKey: ['addons', 'favorites'],
    queryFn: fetchAddonFavorites,
    staleTime: 30_000,
    retry: 1,
  });
  const [heroIndex, setHeroIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [addonFavoriteBusyKey, setAddonFavoriteBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const heroList = homeQuery.data?.hero ?? [];
  const hero = heroList[heroIndex] ?? heroList[0] ?? null;
  const rows = homeQuery.data?.rows ?? [];
  const recentChannels = homeQuery.data?.recentChannels ?? [];
  const myList = myListQuery.data;
  const myListTotal =
    (myList?.channels.length ?? 0) +
    (myList?.media.length ?? 0) +
    (myList?.addons?.length ?? 0) +
    (myList?.continueWatching.length ?? 0) +
    (myList?.history.length ?? 0);
  const favoriteAddonKeys = useMemo(
    () => new Set((addonFavoritesQuery.data?.items ?? []).map((item) => addonFavoriteKey(item))),
    [addonFavoritesQuery.data],
  );
  const addonCatalogs = useMemo<HomeAddonCatalog[]>(() => {
    const list: HomeAddonCatalog[] = [];
    for (const addon of addonsQuery.data?.items ?? []) {
      if (addon.internal) continue;
      const supportsCatalog = (addon.resources ?? []).some((resource) =>
        typeof resource === 'string' ? resource === 'catalog' : resource.name === 'catalog',
      );
      if (!supportsCatalog) continue;
      for (const catalog of addon.catalogs ?? []) {
        if (catalog.type !== 'movie' && catalog.type !== 'series') continue;
        const requiresSearch = (catalog.extra ?? []).some(
          (entry) => entry.name.toLowerCase() === 'search' && entry.isRequired,
        );
        if (requiresSearch) continue;
        const catalogName = (catalog.name ?? catalog.id).replace(/\s+/g, ' ').trim();
        list.push({
          key: `addon:${addon.id}:${catalog.type}:${catalog.id}`,
          addonId: addon.id,
          addonName: addon.name,
          type: catalog.type,
          catalogId: catalog.id,
          title: `${catalogName} · ${catalog.type === 'series' ? t('vod.series') : t('vod.movies')}`,
        });
      }
    }
    return list;
  }, [addonsQuery.data, t]);
  const visibleAddonCatalogs = addonCatalogs.slice(0, Math.max(0, 3 - rows.length));
  const hasAnyContent =
    Boolean(hero) ||
    recentChannels.length > 0 ||
    rows.length > 0 ||
    visibleAddonCatalogs.length > 0 ||
    myListTotal > 0;

  useEffect(() => {
    if (heroList.length > 0 && heroIndex >= heroList.length) setHeroIndex(0);
  }, [heroList.length, heroIndex]);

  useEffect(() => {
    if (paused || heroList.length <= 1) return;
    const timer = setInterval(() => {
      setHeroIndex((current) => (current + 1) % heroList.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [paused, heroList.length]);

  const openMedia = useCallback(
    (media: VodCardType | null | undefined, episodeId?: string | null): void => {
      if (!media) return;
      const effectiveEpisode = episodeId ?? (media.kind === 'series' ? media.progress?.episodeId ?? null : null);
      const suffix = effectiveEpisode ? `?episode=${encodeURIComponent(effectiveEpisode)}` : '';
      router.push(`/vod/${media.id}${suffix}` as never);
    },
    [router],
  );

  const openLiveChannel = useCallback(
    (channelId: string): void => {
      router.push(`/live?channelId=${encodeURIComponent(channelId)}` as never);
    },
    [router],
  );

  const openAddonItem = useCallback(
    (item: AddonCatalogItem): void => {
      router.push(addonDetailRoute(item) as never);
    },
    [router],
  );

  const toggleFavorite = useCallback(
    async (item: VodCardType): Promise<void> => {
      if (favoriteBusyId) return;
      setActionError(null);
      setFavoriteBusyId(item.id);
      try {
        await setVodFavorite(item.id, !item.isFavorite);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['home'] }),
          queryClient.invalidateQueries({ queryKey: ['vod'] }),
          queryClient.invalidateQueries({ queryKey: ['my-list'] }),
        ]);
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setFavoriteBusyId(null);
      }
    },
    [favoriteBusyId, queryClient, t],
  );

  const toggleAddonFavorite = useCallback(
    async (item: AddonCatalogItem): Promise<void> => {
      if (addonFavoriteBusyKey) return;
      const input = addonCatalogItemToFavoriteInput(item);
      if (!input) return;
      const key = addonFavoriteKey(item);
      setActionError(null);
      setAddonFavoriteBusyKey(key);
      try {
        await setAddonFavorite(input, !favoriteAddonKeys.has(key));
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['home'] }),
          queryClient.invalidateQueries({ queryKey: ['addons', 'favorites'] }),
          queryClient.invalidateQueries({ queryKey: ['my-list'] }),
        ]);
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setAddonFavoriteBusyKey(null);
      }
    },
    [addonFavoriteBusyKey, favoriteAddonKeys, queryClient, t],
  );

  const removeAddonFavorite = useCallback(
    async (item: AddonCatalogItem): Promise<void> => {
      if (addonFavoriteBusyKey) return;
      const input = addonCatalogItemToFavoriteInput(item);
      if (!input) return;
      const key = addonFavoriteKey(item);
      setActionError(null);
      setAddonFavoriteBusyKey(key);
      try {
        await setAddonFavorite(input, false);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['home'] }),
          queryClient.invalidateQueries({ queryKey: ['addons', 'favorites'] }),
          queryClient.invalidateQueries({ queryKey: ['my-list'] }),
        ]);
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setAddonFavoriteBusyKey(null);
      }
    },
    [addonFavoriteBusyKey, queryClient, t],
  );

  const retry = (): void => {
    void homeQuery.refetch();
    void myListQuery.refetch();
    void addonsQuery.refetch();
    void addonFavoritesQuery.refetch();
  };

  const rowTitle = (rowId: string, type: string, fallback: string): string => {
    if (rowId === 'auto:continue') return t('home.row.continue');
    if (rowId === 'auto:trending') return t('home.row.trending');
    if (rowId === 'auto:recent') return t('home.row.recent');
    if (rowId === 'auto:favorites') return t('home.row.favorites');
    if (rowId.startsWith('auto:genre:')) return fallback;
    return fallback || type;
  };

  const heroImage = resolveMediaUrl(hero?.imageUrl);
  const errorMessage = homeQuery.error ? translateApiError(homeQuery.error, t) : null;

  return (
    <ScrollView
      testID="home-screen"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.scroll, { padding, gap: compact ? 18 : 24 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.headerRow, compact && styles.headerColumn]}>
        <View style={{ gap: 3, flex: 1, minWidth: 220 }}>
          <Text variant="h1" testID="home-greeting">
            {t('home.welcome', { name: user?.username ?? '' })}
          </Text>
          <Text variant="body" color="textMuted">
            {t('home.subtitleVod')}
          </Text>
        </View>
        <Button
          testID="home-cta-vod"
          label={t('home.exploreCatalog')}
          icon="film-outline"
          variant="secondary"
          size="sm"
          onPress={() => router.push('/vod' as never)}
        />
      </View>

      {actionError ? <Banner kind="error" message={actionError} /> : null}

      {homeQuery.isLoading ? (
        <View style={{ gap: 16 }}>
          <Skeleton height={compact ? 300 : 380} radius={radii.xl} />
          <Skeleton width={180} height={22} radius={radii.sm} />
          <View style={styles.rowSkeleton}>
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} width={cardWidth} height={cardWidth * 1.45} radius={radii.md} />
            ))}
          </View>
        </View>
      ) : errorMessage && !homeQuery.data ? (
        <View style={{ gap: 10 }}>
          <Banner kind="error" message={errorMessage} />
          <Button label={t('common.retry')} icon="refresh-outline" variant="secondary" size="sm" onPress={retry} />
        </View>
      ) : (
        <>
          {hero ? (
            <View
              testID="home-hero"
              style={[
                styles.hero,
                {
                  height: compact ? 340 : 420,
                  borderColor: colors.border,
                  borderRadius: radii.xl,
                  backgroundColor: withAlpha(colors.primary, 0.3),
                },
              ]}
            >
              {heroImage ? (
                <Image
                  source={{ uri: heroImage }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  cachePolicy="disk"
                  transition={250}
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View style={[StyleSheet.absoluteFill, styles.heroFallback]}>
                  <Ionicons name="play-circle-outline" size={170} color={withAlpha(colors.primaryText, 0.28)} />
                </View>
              )}
              <LinearGradient
                colors={['rgba(4,7,16,0.05)', 'rgba(4,7,16,0.55)', 'rgba(4,7,16,0.94)']}
                locations={[0, 0.5, 1]}
                style={StyleSheet.absoluteFill}
              />

              <View style={styles.heroTopControls} pointerEvents="box-none">
                {heroList.length > 1 ? (
                  <View style={styles.heroNav}>
                    <Pressable
                      testID="home-hero-prev"
                      accessibilityRole="button"
                      accessibilityLabel={t('home.heroPrev')}
                      onPress={() => setHeroIndex((current) => (current - 1 + heroList.length) % heroList.length)}
                      style={styles.heroRound}
                    >
                      <Ionicons name="chevron-back" size={19} color="#FFFFFF" />
                    </Pressable>
                    <Pressable
                      testID="home-hero-pause"
                      accessibilityRole="button"
                      accessibilityLabel={paused ? t('home.heroPlay') : t('home.heroPause')}
                      onPress={() => setPaused((value) => !value)}
                      style={styles.heroRound}
                    >
                      <Ionicons name={paused ? 'play' : 'pause'} size={17} color="#FFFFFF" />
                    </Pressable>
                    <Pressable
                      testID="home-hero-next"
                      accessibilityRole="button"
                      accessibilityLabel={t('home.heroNext')}
                      onPress={() => setHeroIndex((current) => (current + 1) % heroList.length)}
                      style={styles.heroRound}
                    >
                      <Ionicons name="chevron-forward" size={19} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : (
                  <View />
                )}
                {heroList.length > 1 ? (
                  <View style={styles.dots}>
                    {heroList.map((slide, index) => (
                      <Pressable
                        key={slide.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${index + 1}/${heroList.length}`}
                        onPress={() => setHeroIndex(index)}
                        style={[
                          styles.dot,
                          {
                            backgroundColor: index === heroIndex ? colors.accent : 'rgba(255,255,255,0.45)',
                            width: index === heroIndex ? 22 : 8,
                          },
                        ]}
                      />
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={[styles.heroContent, { padding: compact ? 18 : 28 }]}>
                <View style={styles.heroKickerRow}>
                  <View style={[styles.heroKickerDot, { backgroundColor: colors.accent }]} />
                  <Text variant="label" style={{ color: '#DCE4FF', letterSpacing: 1.2, textTransform: 'uppercase' }}>
                    {hero.media?.kind === 'series' ? t('vod.seriesBadge') : t('home.featured')}
                  </Text>
                </View>
                <Text
                  testID="home-hero-title"
                  variant={compact ? 'h1' : 'display'}
                  numberOfLines={2}
                  style={[styles.heroTitle, compact && { fontSize: 30, lineHeight: 36 }]}
                >
                  {hero.title}
                </Text>
                {hero.subtitle ? (
                  <Text variant="body" numberOfLines={compact ? 3 : 2} style={styles.heroSubtitle}>
                    {hero.subtitle}
                  </Text>
                ) : null}
                <View style={styles.heroActions}>
                  {hero.media ? (
                    <Button
                      testID="home-hero-watch"
                      label={hero.ctaLabel || t('vod.watch')}
                      icon="play"
                      onPress={() => openMedia(hero.media)}
                    />
                  ) : null}
                  {hero.media ? (
                    <Button
                      testID="home-hero-info"
                      label={t('vod.info')}
                      icon="information-circle-outline"
                      variant="secondary"
                      onPress={() => openMedia(hero.media)}
                    />
                  ) : null}
                </View>
              </View>
            </View>
          ) : null}

          {recentChannels.length > 0 ? (
            <View style={styles.rowSection} testID="home-recent-channels">
              <View style={styles.rowHeader}>
                <Text variant="h2">{t('home.recentChannels')}</Text>
              </View>
              <View style={[styles.recentContent, compact ? styles.recentContentCompact : null]}>
                <MiniLivePlayer
                  key={recentChannels[0].id}
                  channel={recentChannels[0]}
                  width={miniPlayerWidth}
                  onOpenLive={openLiveChannel}
                />
                {recentChannels.length > 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={[styles.recentList, compact ? styles.recentListCompact : null]}
                    contentContainerStyle={styles.recentListContent}
                  >
                    {recentChannels.slice(1).map((channel) => (
                      <Pressable
                        key={channel.id}
                        testID={`home-recent-channel-${channel.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={channel.name}
                        onPress={() => openLiveChannel(channel.id)}
                        style={({ pressed, focused }) => [
                          styles.channelCard,
                          {
                            width: compact ? 160 : 184,
                            borderColor: focused ? colors.focus : colors.border,
                            borderWidth: focused ? 2 : 1,
                            backgroundColor: focused ? withAlpha(colors.focus, 0.12) : colors.surface,
                            borderRadius: radii.md,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        <ChannelLogo channel={channel} size={42} />
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text variant="bodyStrong" numberOfLines={1}>
                            {channel.name}
                          </Text>
                          <Text variant="caption" color="textMuted" numberOfLines={1}>
                            Nº {channel.number}
                          </Text>
                        </View>
                        <Ionicons name="play-circle" size={24} color={colors.primaryText} />
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            </View>
          ) : null}

          {rows.map((row) => {
            const items: VodCardType[] = row.items.map((item) => item);
            if (items.length === 0) return null;
            return (
              <View key={row.id} style={styles.rowSection} testID={`home-row-${row.id}`}>
                <View style={styles.rowHeader}>
                  <Text variant="h2">{rowTitle(row.id, row.type, row.title)}</Text>
                  {row.type === 'recent' || row.type === 'genre' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push('/vod' as never)}
                      style={({ pressed, focused }) => [
                        styles.rowLink,
                        {
                          borderColor: focused ? colors.focus : 'transparent',
                          borderWidth: focused ? 2 : 1,
                          backgroundColor: focused ? withAlpha(colors.focus, 0.12) : 'transparent',
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text variant="caption" color="primaryText">
                        {t('home.seeAll')}
                      </Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.primaryText} />
                    </Pressable>
                  ) : null}
                </View>
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowContent}
                  data={items}
                  keyExtractor={(item) => `${row.id}-${item.id}-${item.progress?.episodeId ?? ''}`}
                  extraData={{ favoriteBusyId }}
                  initialNumToRender={compact ? 4 : 6}
                  maxToRenderPerBatch={compact ? 4 : 6}
                  windowSize={3}
                  getItemLayout={(_, index) => ({
                    length: cardWidth,
                    offset: (cardWidth + 12) * index,
                    index,
                  })}
                  renderItem={({ item }) => (
                    <VodCard
                      item={item}
                      width={cardWidth}
                      onOpen={() => openMedia(item, item.kind === 'series' ? item.progress?.episodeId ?? null : null)}
                      onToggleFavorite={() => void toggleFavorite(item)}
                      favoriteBusy={favoriteBusyId === item.id}
                    />
                  )}
                />
              </View>
            );
          })}

          {visibleAddonCatalogs.map((catalog) => (
            <HomeAddonRail
              key={catalog.key}
              catalog={catalog}
              cardWidth={cardWidth}
              compact={compact}
              favoriteKeys={favoriteAddonKeys}
              favoriteBusyKey={addonFavoriteBusyKey}
              onOpen={openAddonItem}
              onToggleFavorite={(item) => void toggleAddonFavorite(item)}
            />
          ))}

          {!hasAnyContent ? (
            <View
              testID="home-empty"
              style={[
                styles.empty,
                { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
              ]}
            >
              <Ionicons name="film-outline" size={30} color={colors.textMuted} />
              <Text variant="bodyStrong">{t('home.empty')}</Text>
              <Text variant="caption" color="textMuted" align="center">
                {t('home.emptyHint')}
              </Text>
              <Button label={t('common.retry')} icon="refresh-outline" variant="secondary" size="sm" onPress={retry} />
            </View>
          ) : null}

          {myList ? (
            <View style={styles.rowSection} testID="home-my-list">
              <View style={styles.rowHeader}>
                <Text variant="h2">{t('home.myList')}</Text>
                <Pressable
                  testID="home-my-list-open"
                  accessibilityRole="button"
                  onPress={() => router.push('/my-list' as never)}
                  style={({ pressed, focused }) => [
                    styles.rowLink,
                    {
                      borderColor: focused ? colors.focus : 'transparent',
                      borderWidth: focused ? 2 : 1,
                      backgroundColor: focused ? withAlpha(colors.focus, 0.12) : 'transparent',
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text variant="caption" color="primaryText">
                    {t('home.myListOpen')}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.primaryText} />
                </Pressable>
              </View>

              {myListTotal === 0 ? (
                <View
                  style={[
                    styles.myListEmpty,
                    { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
                  ]}
                >
                  <Ionicons name="bookmark-outline" size={24} color={colors.textMuted} />
                  <Text variant="caption" color="textMuted" align="center">
                    {t('home.myListEmpty')}
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 16 }}>
                  {myList.continueWatching.length > 0 ? (
                    <View style={{ gap: 8 }} testID="home-my-list-continue">
                      <Text variant="bodyStrong">{t('myList.continue')}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowContent}>
                        {myList.continueWatching.slice(0, 10).map((item) => (
                          <View key={`${item.media.id}:${item.episodeId ?? ''}`} style={{ width: cardWidth, gap: 4 }}>
                            <VodCard
                              item={item.media}
                              width={cardWidth}
                              onOpen={() => openMedia(item.media, item.episodeId)}
                              onToggleFavorite={() => void toggleFavorite(item.media)}
                              favoriteBusy={favoriteBusyId === item.media.id}
                            />
                            {item.episodeTitle ? (
                              <Text variant="caption" color="textMuted" numberOfLines={1}>
                                {item.episodeTitle} · {Math.round(item.percentage)} %
                              </Text>
                            ) : null}
                          </View>
                        ))}
                      </ScrollView>
                    </View>
                  ) : null}

                  {myList.channels.length > 0 ? (
                    <View style={{ gap: 8 }} testID="home-my-list-channels">
                      <Text variant="bodyStrong">{t('myList.channels')}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowContent}>
                        {myList.channels.slice(0, 10).map((channel) => (
                          <Pressable
                            key={channel.id}
                            testID={`home-my-list-channel-${channel.id}`}
                            accessibilityRole="button"
                            accessibilityLabel={channel.name}
                            onPress={() => openLiveChannel(channel.id)}
                            style={({ pressed, focused }) => [
                              styles.channelCard,
                              {
                                width: compact ? 160 : 184,
                                borderColor: focused ? colors.focus : colors.border,
                                borderWidth: focused ? 2 : 1,
                                backgroundColor: focused ? withAlpha(colors.focus, 0.12) : colors.surface,
                                borderRadius: radii.md,
                                opacity: pressed ? 0.85 : 1,
                              },
                            ]}
                          >
                            <ChannelLogo channel={channel} size={42} />
                            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                              <Text variant="bodyStrong" numberOfLines={1}>
                                {channel.name}
                              </Text>
                              <Text variant="caption" color="textMuted" numberOfLines={1}>
                                Nº {channel.number}
                              </Text>
                            </View>
                            <Ionicons name="play-circle" size={24} color={colors.primaryText} />
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  ) : null}

                  {myList.media.length > 0 ? (
                    <View style={{ gap: 8 }} testID="home-my-list-media">
                      <Text variant="bodyStrong">{t('myList.favorites')}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowContent}>
                        {myList.media.slice(0, 10).map((item) => (
                          <VodCard
                            key={item.id}
                            item={item}
                            width={cardWidth}
                            onOpen={() => openMedia(item)}
                            onToggleFavorite={() => void toggleFavorite(item)}
                            favoriteBusy={favoriteBusyId === item.id}
                          />
                        ))}
                      </ScrollView>
                    </View>
                  ) : null}

                  {myList.addons && myList.addons.length > 0 ? (
                    <View style={{ gap: 8 }} testID="home-my-list-addons">
                      <Text variant="bodyStrong">{t('myList.addons')}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowContent}>
                        {myList.addons.slice(0, 10).map((item) => {
                          const key = addonFavoriteKey(item);
                          return (
                            <AddonVodCard
                              key={key}
                              item={item}
                              width={cardWidth}
                              onOpen={() => openAddonItem(item)}
                              isFavorite
                              favoriteBusy={addonFavoriteBusyKey === key}
                              onToggleFavorite={() => void removeAddonFavorite(item)}
                            />
                          );
                        })}
                      </ScrollView>
                    </View>
                  ) : null}

                  {myList.history.length > 0 ? (
                    <View style={{ gap: 8 }} testID="home-my-list-history">
                      <Text variant="bodyStrong">{t('myList.history')}</Text>
                      <View style={{ gap: 8 }}>
                        {myList.history.slice(0, 5).map((item) => {
                          const title = item.media
                            ? `${item.media.title}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}`
                            : t('vod.notFound');
                          return (
                            <Pressable
                              key={item.id}
                              testID={`home-my-list-history-${item.id}`}
                              accessibilityRole="button"
                              onPress={() => {
                                if (item.media) openMedia(item.media, item.episodeId);
                              }}
                              style={({ pressed, focused }) => [
                                styles.historyRow,
                                {
                                  borderColor: focused ? colors.focus : colors.border,
                                  borderWidth: focused ? 2 : 1,
                                  backgroundColor: focused ? withAlpha(colors.focus, 0.12) : colors.surface,
                                  borderRadius: radii.md,
                                  opacity: pressed && item.media ? 0.85 : 1,
                                },
                              ]}
                            >
                              <Ionicons
                                name={item.completed ? 'checkmark-circle' : 'play-circle-outline'}
                                size={20}
                                color={item.completed ? colors.success : colors.primaryText}
                              />
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <Text variant="bodyStrong" numberOfLines={1}>
                                  {title}
                                </Text>
                                <Text variant="caption" color="textMuted" numberOfLines={1}>
                                  {item.completed
                                    ? t('myList.completed')
                                    : t('myList.watchedPercent', { percent: Math.round(item.percentage) })}
                                </Text>
                              </View>
                              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, width: '100%', maxWidth: 1280, alignSelf: 'center', paddingBottom: 36 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' },
  headerColumn: { alignItems: 'flex-start' },
  hero: { overflow: 'hidden', borderWidth: 1, justifyContent: 'flex-end', position: 'relative' },
  heroFallback: { alignItems: 'center', justifyContent: 'center' },
  heroTopControls: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    zIndex: 3,
  },
  heroNav: { flexDirection: 'row', gap: 6 },
  heroRound: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5, 8, 18, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 8, borderRadius: 999 },
  heroContent: { gap: 9, maxWidth: 680, zIndex: 2 },
  heroKickerRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  heroKickerDot: { width: 7, height: 7, borderRadius: 999 },
  heroTitle: { color: '#FFFFFF' },
  heroSubtitle: { color: '#DDE5FA', fontSize: 15, lineHeight: 22 },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  rowSection: { gap: 10 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4, paddingHorizontal: 6, borderWidth: 1, borderRadius: 8 },
  rowContent: { gap: 12, paddingRight: 12, paddingBottom: 4 },
  rowSkeleton: { flexDirection: 'row', gap: 12 },
  recentContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  recentContentCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  recentList: { flex: 1, minWidth: 0 },
  recentListCompact: { flex: 0, width: '100%' },
  recentListContent: { gap: 12, paddingRight: 12, paddingBottom: 4, alignItems: 'center' },
  channelCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 10 },
  myListEmpty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20, borderWidth: 1, borderStyle: 'dashed' },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 11 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28, borderWidth: 1, borderStyle: 'dashed' },
});
