import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import type { VodCard as VodCardType } from '@/api/types';
import { fetchVodCatalog, setVodFavorite } from '@/api/vod';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { VodCard } from '@/features/vod/VodCard';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

type KindFilter = 'all' | 'movie' | 'series';
type SortFilter = 'recent' | 'popular' | 'title' | 'rating';

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface ChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
}

function Chip({ label, active, onPress, testID }: ChipProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          borderRadius: radii.pill,
          borderColor: active ? colors.primary : colors.border,
          backgroundColor: active ? colors.primary : colors.surface,
          opacity: pressed ? 0.82 : 1,
        },
      ]}
    >
      <Text variant="caption" style={{ color: active ? colors.onPrimary : colors.text, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function VodScreen(): React.JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const compact = width < 640;
  const padding = compact ? 14 : 26;

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [kind, setKind] = useState<KindFilter>('all');
  const [genre, setGenre] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [language, setLanguage] = useState<string | null>(null);
  const [sort, setSort] = useState<SortFilter>('recent');
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filters = useMemo(
    () => ({
      search: search || undefined,
      kind: kind === 'all' ? undefined : kind,
      genre: genre ?? undefined,
      year: year ?? undefined,
      language: language ?? undefined,
      sort,
      limit: 24,
    }),
    [search, kind, genre, year, language, sort],
  );

  const catalogQuery = useInfiniteQuery({
    queryKey: ['vod', 'catalog', filters],
    queryFn: ({ pageParam }) => fetchVodCatalog({ ...filters, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 30_000,
    retry: 1,
  });

  const pages = catalogQuery.data?.pages ?? [];
  const items: VodCardType[] = pages.flatMap((page) => page.items);
  const facets = pages[0]?.facets ?? { genres: [], years: [], languages: [] };
  const total = pages[0]?.total ?? 0;
  const errorMessage = catalogQuery.error ? translateApiError(catalogQuery.error, t) : null;
  const filtersActive = Boolean(search) || kind !== 'all' || genre !== null || year !== null || language !== null || sort !== 'recent';

  const columns = width >= 1320 ? 6 : width >= 1020 ? 5 : width >= 760 ? 4 : width >= 480 ? 3 : 2;
  const gridGap = compact ? 10 : 14;
  const cardWidth = Math.max(100, Math.floor((Math.min(width, 1280) - padding * 2 - gridGap * (columns - 1)) / columns));

  const clearFilters = useCallback((): void => {
    setSearchInput('');
    setKind('all');
    setGenre(null);
    setYear(null);
    setLanguage(null);
    setSort('recent');
  }, []);

  const openMedia = useCallback(
    (item: VodCardType): void => {
      router.push(`/vod/${item.id}` as never);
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
          queryClient.invalidateQueries({ queryKey: ['vod'] }),
          queryClient.invalidateQueries({ queryKey: ['home'] }),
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

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} testID="vod-screen">
      <View style={[styles.inner, { padding, gap: compact ? 12 : 16 }]}>
        <View style={styles.headerRow}>
          <View style={{ gap: 3, flex: 1, minWidth: 200 }}>
            <Text variant="h1">{t('vod.title')}</Text>
            <Text variant="body" color="textMuted">
              {t('vod.subtitle')}
            </Text>
          </View>
          <TextField
            testID="vod-search"
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder={t('vod.searchPlaceholder')}
            accessibilityLabel={t('vod.searchPlaceholder')}
            leftIcon="search-outline"
            containerStyle={styles.search}
            rightSlot={
              searchInput ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('guide.clearSearch')}
                  onPress={() => setSearchInput('')}
                >
                  <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null
            }
          />
        </View>

        <View style={styles.filters}>
          <View style={styles.filterGroup}>
            <Text variant="caption" color="textMuted" style={styles.filterLabel}>
              {t('vod.filterKind')}
            </Text>
            <Chip testID="vod-filter-kind-all" label={t('vod.all')} active={kind === 'all'} onPress={() => setKind('all')} />
            <Chip
              testID="vod-filter-kind-movie"
              label={t('vod.movies')}
              active={kind === 'movie'}
              onPress={() => setKind('movie')}
            />
            <Chip
              testID="vod-filter-kind-series"
              label={t('vod.series')}
              active={kind === 'series'}
              onPress={() => setKind('series')}
            />
          </View>

          {facets.genres.length > 0 ? (
            <View style={styles.filterGroup}>
              <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                {t('vod.filterGenre')}
              </Text>
              <Chip testID="vod-filter-genre-all" label={t('vod.all')} active={genre === null} onPress={() => setGenre(null)} />
              {facets.genres.map((item) => (
                <Chip
                  key={item}
                  testID={`vod-filter-genre-${slug(item)}`}
                  label={item}
                  active={genre === item}
                  onPress={() => setGenre(genre === item ? null : item)}
                />
              ))}
            </View>
          ) : null}

          <View style={styles.filterGroup}>
            <Text variant="caption" color="textMuted" style={styles.filterLabel}>
              {t('vod.filterYear')}
            </Text>
            <Chip label={t('vod.all')} active={year === null} onPress={() => setYear(null)} />
            {facets.years.map((item) => (
              <Chip
                key={item}
                label={String(item)}
                active={year === item}
                onPress={() => setYear(year === item ? null : item)}
              />
            ))}
          </View>

          {facets.languages.length > 0 ? (
            <View style={styles.filterGroup}>
              <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                {t('vod.filterLanguage')}
              </Text>
              <Chip label={t('vod.all')} active={language === null} onPress={() => setLanguage(null)} />
              {facets.languages.map((item) => (
                <Chip
                  key={item}
                  label={item.toUpperCase()}
                  active={language === item}
                  onPress={() => setLanguage(language === item ? null : item)}
                />
              ))}
            </View>
          ) : null}

          <View style={styles.filterGroup}>
            <Text variant="caption" color="textMuted" style={styles.filterLabel}>
              {t('vod.filterSort')}
            </Text>
            {(
              [
                ['recent', 'vod.sortRecent'],
                ['popular', 'vod.sortPopular'],
                ['title', 'vod.sortTitle'],
                ['rating', 'vod.sortRating'],
              ] as Array<[SortFilter, string]>
            ).map(([value, key]) => (
              <Chip
                key={value}
                testID={`vod-sort-${value}`}
                label={t(key)}
                active={sort === value}
                onPress={() => setSort(value)}
              />
            ))}
          </View>
        </View>

        {actionError ? <Banner kind="error" message={actionError} /> : null}

        <View style={styles.resultsBar}>
          {!catalogQuery.isLoading && !errorMessage ? (
            <Text variant="caption" color="textMuted" testID="vod-results-count">
              {t('vod.resultsCount', { count: total })}
            </Text>
          ) : (
            <View />
          )}
          {filtersActive ? (
            <Pressable accessibilityRole="button" onPress={clearFilters} style={styles.clearButton}>
              <Ionicons name="close-circle-outline" size={15} color={colors.primaryText} />
              <Text variant="caption" color="primaryText">
                {t('vod.clearFilters')}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          style={styles.list}
          contentContainerStyle={{ paddingBottom: 30, gap: 14 }}
          showsVerticalScrollIndicator={false}
        >
          {catalogQuery.isLoading ? (
            <View style={[styles.grid, { gap: gridGap }]}>
              {Array.from({ length: columns * 2 }, (_, index) => (
                <Skeleton key={index} width={cardWidth} height={cardWidth * 1.55} radius={radii.md} />
              ))}
            </View>
          ) : errorMessage && items.length === 0 ? (
            <View style={{ gap: 10 }}>
              <Banner kind="error" message={errorMessage} />
              <Button
                label={t('common.retry')}
                icon="refresh-outline"
                variant="secondary"
                size="sm"
                onPress={() => void catalogQuery.refetch()}
              />
            </View>
          ) : items.length === 0 ? (
            <View
              testID="vod-empty"
              style={[
                styles.empty,
                { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
              ]}
            >
              <Ionicons name="film-outline" size={30} color={colors.textMuted} />
              <Text variant="bodyStrong">{t('vod.empty')}</Text>
              <Text variant="caption" color="textMuted" align="center">
                {t('vod.emptyHint')}
              </Text>
              {filtersActive ? (
                <Button label={t('vod.clearFilters')} variant="secondary" size="sm" onPress={clearFilters} />
              ) : null}
            </View>
          ) : (
            <>
              <View style={[styles.grid, { gap: gridGap }]}>
                {items.map((item) => (
                  <View key={item.id} style={{ width: cardWidth }}>
                    <VodCard
                      item={item}
                      width={cardWidth}
                      onOpen={() => openMedia(item)}
                      onToggleFavorite={() => void toggleFavorite(item)}
                      favoriteBusy={favoriteBusyId === item.id}
                    />
                  </View>
                ))}
              </View>
              {catalogQuery.hasNextPage ? (
                <View style={styles.loadMore}>
                  <Button
                    testID="vod-load-more"
                    label={catalogQuery.isFetchingNextPage ? t('vod.loadingMore') : t('vod.loadMore')}
                    icon="chevron-down-outline"
                    variant="secondary"
                    loading={catalogQuery.isFetchingNextPage}
                    onPress={() => void catalogQuery.fetchNextPage()}
                  />
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: 1280, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  search: { flex: 1, minWidth: 220, maxWidth: 420 },
  filters: { gap: 8 },
  filterGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  filterLabel: { minWidth: 62, fontWeight: '700', textTransform: 'uppercase', fontSize: 10.5 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderWidth: 1 },
  resultsBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  clearButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  list: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  loadMore: { alignItems: 'center', marginTop: 6 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28, borderWidth: 1, borderStyle: 'dashed' },
});
