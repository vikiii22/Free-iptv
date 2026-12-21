import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  addonCatalogItemToFavoriteInput,
  addonFavoriteKey,
  setAddonFavorite,
  type AddonCatalogItem,
} from '@/api/addons';
import { translateApiError } from '@/api/errors';
import { setLiveChannelFavorite } from '@/api/live';
import type { HistoryItem, MyListAddonFavorite, MyListChannel, VodCard as VodCardType } from '@/api/types';
import { fetchMyList, setVodFavorite } from '@/api/vod';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { addonDetailRoute } from '@/features/addons/addonNavigation';
import { ChannelLogo } from '@/features/live/ChannelLogo';
import { AddonVodCard } from '@/features/vod/AddonVodCard';
import { VodCard } from '@/features/vod/VodCard';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

function formatDate(iso: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleDateString();
  }
}

export function MyListScreen(): React.JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t, language } = useI18n();
  const { colors, radii } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 640;
  const padding = compact ? 14 : 26;
  const cardWidth = compact ? 138 : 164;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const listQuery = useQuery({ queryKey: ['my-list'], queryFn: fetchMyList, staleTime: 15_000, retry: 1 });
  const data = listQuery.data;
  const errorMessage = listQuery.error ? translateApiError(listQuery.error, t) : null;

  const invalidate = useCallback(async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['my-list'] }),
      queryClient.invalidateQueries({ queryKey: ['home'] }),
      queryClient.invalidateQueries({ queryKey: ['vod'] }),
      queryClient.invalidateQueries({ queryKey: ['addons', 'favorites'] }),
      queryClient.invalidateQueries({ queryKey: ['live', 'channels'] }),
    ]);
  }, [queryClient]);

  const openMedia = useCallback(
    (item: VodCardType, episodeId?: string | null): void => {
      const suffix = episodeId ? `?episode=${encodeURIComponent(episodeId)}` : '';
      router.push(`/vod/${item.id}${suffix}` as never);
    },
    [router],
  );

  const removeVodFavorite = useCallback(
    async (item: VodCardType): Promise<void> => {
      if (busyId) return;
      setActionError(null);
      setBusyId(item.id);
      try {
        await setVodFavorite(item.id, false);
        await invalidate();
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setBusyId(null);
      }
    },
    [busyId, invalidate, t],
  );

  const openAddon = useCallback(
    (item: AddonCatalogItem): void => {
      router.push(addonDetailRoute(item) as never);
    },
    [router],
  );

  const removeAddonFavorite = useCallback(
    async (item: AddonCatalogItem): Promise<void> => {
      const key = `addon:${addonFavoriteKey(item)}`;
      if (busyId) return;
      const input = addonCatalogItemToFavoriteInput(item);
      if (!input) return;
      setActionError(null);
      setBusyId(key);
      try {
        await setAddonFavorite(input, false);
        await invalidate();
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setBusyId(null);
      }
    },
    [busyId, invalidate, t],
  );

  const removeChannelFavorite = useCallback(
    async (channel: MyListChannel): Promise<void> => {
      if (busyId) return;
      setActionError(null);
      setBusyId(channel.id);
      try {
        await setLiveChannelFavorite(channel.id, false);
        await invalidate();
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setBusyId(null);
      }
    },
    [busyId, invalidate, t],
  );

  const addonFavorites = data?.addons ?? [];
  const totalItems =
    (data?.channels.length ?? 0) +
    (data?.media.length ?? 0) +
    addonFavorites.length +
    (data?.continueWatching.length ?? 0) +
    (data?.history.length ?? 0);

  const renderHistory = (item: HistoryItem): React.JSX.Element => {
    const title = item.media ? `${item.media.title}${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}` : t('vod.notFound');
    return (
      <Pressable
        key={item.id}
        testID={`my-list-history-${item.id}`}
        accessibilityRole="button"
        onPress={() => {
          if (item.media) openMedia(item.media, item.episodeId);
        }}
        style={({ pressed }) => [
          styles.historyRow,
          {
            borderColor: colors.border,
            backgroundColor: colors.surface,
            borderRadius: radii.md,
            opacity: pressed && item.media ? 0.85 : 1,
          },
        ]}
      >
        <Ionicons
          name={item.completed ? 'checkmark-circle' : 'play-circle-outline'}
          size={22}
          color={item.completed ? colors.success : colors.primaryText}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {title}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {item.completed ? t('myList.completed') : t('myList.watchedPercent', { percent: Math.round(item.percentage) })} ·{' '}
            {formatDate(item.updatedAt, language)}
          </Text>
        </View>
        {!item.completed ? (
          <View style={[styles.historyProgressTrack, { backgroundColor: colors.surface2, borderRadius: radii.pill }]}>
            <View
              style={[
                styles.historyProgressFill,
                { width: `${Math.min(100, Math.max(2, item.percentage))}%`, backgroundColor: colors.accent, borderRadius: radii.pill },
              ]}
            />
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <ScrollView
      testID="my-list-screen"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding, gap: compact ? 16 : 22, paddingBottom: 36 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ width: '100%', maxWidth: 1280, alignSelf: 'center', gap: compact ? 16 : 22 }}>
        <View style={{ gap: 3 }}>
          <Text variant="h1">{t('myList.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('myList.subtitle')}
          </Text>
        </View>

        {actionError ? <Banner kind="error" message={actionError} /> : null}

        {listQuery.isLoading ? (
          <View style={{ gap: 14 }}>
            <Skeleton width={200} height={24} radius={6} />
            <View style={styles.rowSkeleton}>
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} width={cardWidth} height={cardWidth * 1.45} radius={radii.md} />
              ))}
            </View>
          </View>
        ) : errorMessage && !data ? (
          <View style={{ gap: 10 }}>
            <Banner kind="error" message={errorMessage} />
            <Button
              label={t('common.retry')}
              icon="refresh-outline"
              variant="secondary"
              size="sm"
              onPress={() => void listQuery.refetch()}
            />
          </View>
        ) : !data || totalItems === 0 ? (
          <View
            testID="my-list-empty"
            style={[
              styles.empty,
              { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
            ]}
          >
            <Ionicons name="bookmark-outline" size={30} color={colors.textMuted} />
            <Text variant="bodyStrong">{t('myList.empty')}</Text>
            <Text variant="caption" color={colors.textMuted} align="center">
              {t('myList.emptyHint')}
            </Text>
            <Button
              label={t('home.exploreCatalog')}
              icon="film-outline"
              variant="secondary"
              size="sm"
              onPress={() => router.push('/vod' as never)}
            />
          </View>
        ) : (
          <>
            {data.continueWatching.length > 0 ? (
              <View style={{ gap: 10 }} testID="my-list-continue">
                <Text variant="h2">{t('myList.continue')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowContent}>
                  {data.continueWatching.map((item) => (
                    <View key={`${item.media.id}:${item.episodeId ?? ''}`} style={{ width: cardWidth, gap: 4 }}>
                      <VodCard
                        item={item.media}
                        width={cardWidth}
                        onOpen={() => openMedia(item.media, item.episodeId)}
                        onToggleFavorite={() => void removeVodFavorite(item.media)}
                        favoriteBusy={busyId === item.media.id}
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

            {data.media.length > 0 ? (
              <View style={{ gap: 10 }} testID="my-list-media">
                <Text variant="h2">{t('myList.favorites')}</Text>
                <View style={styles.grid}>
                  {data.media.map((item) => (
                    <VodCard
                      key={item.id}
                      item={item}
                      width={cardWidth}
                      onOpen={() => openMedia(item)}
                      onToggleFavorite={() => void removeVodFavorite(item)}
                      favoriteBusy={busyId === item.id}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {addonFavorites.length > 0 ? (
              <View style={{ gap: 10 }} testID="my-list-addons">
                <Text variant="h2">{t('myList.addons')}</Text>
                <View style={styles.grid}>
                  {addonFavorites.map((item: MyListAddonFavorite) => {
                    const key = `addon:${addonFavoriteKey(item)}`;
                    return (
                      <AddonVodCard
                        key={addonFavoriteKey(item)}
                        item={item}
                        width={cardWidth}
                        onOpen={() => openAddon(item)}
                        isFavorite
                        favoriteBusy={busyId === key}
                        onToggleFavorite={() => void removeAddonFavorite(item)}
                      />
                    );
                  })}
                </View>
              </View>
            ) : null}

            {data.channels.length > 0 ? (
              <View style={{ gap: 10 }} testID="my-list-channels">
                <Text variant="h2">{t('myList.channels')}</Text>
                <View style={{ gap: 8 }}>
                  {data.channels.map((channel) => (
                    <View
                      key={channel.id}
                      testID={`my-list-channel-${channel.id}`}
                      style={[
                        styles.channelRow,
                        { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.md },
                      ]}
                    >
                      <ChannelLogo channel={channel} size={38} />
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {channel.name}
                        </Text>
                        <Text variant="caption" color="textMuted">
                          Nº {channel.number}
                        </Text>
                      </View>
                      <Button
                        label={t('myList.watchChannel')}
                        icon="tv-outline"
                        size="sm"
                        variant="secondary"
                        onPress={() => router.push(`/live?channelId=${encodeURIComponent(channel.id)}` as never)}
                      />
                      <Pressable
                        testID={`my-list-channel-remove-${channel.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={t('vod.favoriteRemove')}
                        disabled={busyId === channel.id}
                        onPress={() => void removeChannelFavorite(channel)}
                        style={[styles.iconButton, { borderColor: colors.border, backgroundColor: colors.surface2, borderRadius: radii.pill }]}
                      >
                        <Ionicons name="close" size={16} color={colors.text} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {data.history.length > 0 ? (
              <View style={{ gap: 10 }} testID="my-list-history">
                <Text variant="h2">{t('myList.history')}</Text>
                <View style={{ gap: 8 }}>{data.history.map(renderHistory)}</View>
              </View>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rowSkeleton: { flexDirection: 'row', gap: 12 },
  rowContent: { gap: 12, paddingRight: 12, paddingBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28, borderWidth: 1, borderStyle: 'dashed' },
  channelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 10, flexWrap: 'wrap' },
  iconButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 11 },
  historyProgressTrack: { width: 76, height: 5, overflow: 'hidden' },
  historyProgressFill: { height: 5 },
});
