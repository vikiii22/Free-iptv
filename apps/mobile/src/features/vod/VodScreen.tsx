import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import {
  addonCatalogItemToFavoriteInput,
  addonFavoriteKey,
  fetchAddonCatalog,
  fetchAddonFavorites,
  fetchAddons,
  setAddonFavorite,
  type AddonCatalogItem,
} from '@/api/addons';
import type { VodCard as VodCardType } from '@/api/types';
import { fetchVodCatalog, setVodFavorite } from '@/api/vod';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { addonDetailRoute } from '@/features/addons/addonNavigation';
import { AddonVodCard } from '@/features/vod/AddonVodCard';
import { AddonsManager } from '@/features/addons/AddonsManager';
import { VodCard } from '@/features/vod/VodCard';
import { useI18n } from '@/i18n';
import { withAlpha } from '@/theme/color';
import { useTheme } from '@/theme/ThemeProvider';

type KindFilter = 'all' | 'movie' | 'series';
type SortFilter = 'recent' | 'popular' | 'title' | 'rating';

interface FilterDraft {
  providerKey: string;
  kind: KindFilter;
  genre: string | null;
  year: number | null;
  language: string | null;
  sort: SortFilter;
}

const DEFAULT_FILTER_DRAFT: FilterDraft = {
  providerKey: 'all',
  kind: 'all',
  genre: null,
  year: null,
  language: null,
  sort: 'recent',
};

const KNOWN_PROVIDER_PATTERN =
  /^(netflix|hbo\s*max|max|disney\+?|prime\s*video|apple\s*tv\+?|hulu|paramount\+?|filmin|movistar\+?|crunchyroll|skyshowtime|atresplayer|plutotv)$/i;

interface ExternalCatalog {
  key: string;
  addonId: string;
  addonName: string;
  type: string;
  catalogId: string;
  providerKey: string;
  providerLabel: string;
  kindLabel: string;
  rowTitle: string;
  pageSize?: number;
  extra?: Array<{ name: string; isRequired?: boolean; options?: string[] }>;
}

interface ProviderOption {
  key: string;
  label: string;
}

interface CatalogStats {
  items: AddonCatalogItem[];
  facetItems: AddonCatalogItem[];
  loading: boolean;
  error: boolean;
  requested: boolean;
}

function addonHasResource(resources: Array<string | Record<string, unknown>>, name: string): boolean {
  return resources.some((resource) =>
    typeof resource === 'string' ? resource === name : resource.name === name,
  );
}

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

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function parseYear(releaseInfo: string | null | undefined): number | null {
  const match = /^(\d{4})/.exec((releaseInfo ?? '').trim());
  return match ? Number(match[1]) : null;
}

function matchesSearch(item: AddonCatalogItem, search: string): boolean {
  const tokens = normalizeText(search).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = normalizeText(
    [item.name, item.description ?? '', (item.genres ?? []).join(' ')].join(' '),
  );
  return tokens.every((token) => haystack.includes(token));
}

function filterExternalItems(
  list: AddonCatalogItem[],
  options: { search: string; genre: string | null; year: number | null; sort: SortFilter },
): AddonCatalogItem[] {
  const filtered = list.filter((item) => {
    if (options.search && !matchesSearch(item, options.search)) return false;
    if (options.year !== null && parseYear(item.releaseInfo) !== options.year) return false;
    if (
      options.genre !== null &&
      !(item.genres ?? []).some((itemGenre) => itemGenre.toLowerCase() === options.genre!.toLowerCase())
    ) {
      return false;
    }
    return true;
  });
  const sorted = [...filtered];
  if (options.sort === 'title') {
    sorted.sort((first, second) => first.name.localeCompare(second.name, 'es', { sensitivity: 'base' }));
  } else if (options.sort === 'recent') {
    sorted.sort((first, second) => (parseYear(second.releaseInfo) ?? 0) - (parseYear(first.releaseInfo) ?? 0));
  } else if (options.sort === 'rating') {
    sorted.sort((first, second) => Number.parseFloat(second.rating ?? '0') - Number.parseFloat(first.rating ?? '0'));
  }
  return sorted;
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
      style={({ pressed, focused }) => [
        styles.chip,
        {
          borderRadius: radii.pill,
          borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
          borderWidth: focused ? 2 : 1,
          backgroundColor: focused
            ? withAlpha(colors.focus, 0.12)
            : active
              ? colors.primary
              : colors.surface,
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

interface AddonCatalogRailProps {
  catalog: ExternalCatalog;
  search: string;
  genre: string | null;
  year: number | null;
  language: string | null;
  sort: SortFilter;
  railCardWidth: number;
  compact: boolean;
  eager?: boolean;
  autoFocus?: boolean;
  favoriteKeys: Set<string>;
  favoriteBusyKey: string | null;
  onOpen: (item: AddonCatalogItem) => void;
  onToggleFavorite: (item: AddonCatalogItem) => void;
  onStats: (key: string, stats: CatalogStats) => void;
}

function AddonCatalogRail({
  catalog,
  search,
  genre,
  year,
  language,
  sort,
  railCardWidth,
  compact,
  eager = false,
  autoFocus = false,
  favoriteKeys,
  favoriteBusyKey,
  onOpen,
  onToggleFavorite,
  onStats,
}: AddonCatalogRailProps): React.JSX.Element | null {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const railRef = useRef<React.ComponentRef<typeof View>>(null);
  const [shouldLoad, setShouldLoad] = useState(Platform.OS !== 'web' || eager);

  useEffect(() => {
    if (eager && !shouldLoad) setShouldLoad(true);
  }, [eager, shouldLoad]);

  useEffect(() => {
    if (shouldLoad) return;
    if (Platform.OS !== 'web') {
      setShouldLoad(true);
      return;
    }
    const node = railRef.current as unknown as Element | null;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setShouldLoad(true);
        }
      },
      { rootMargin: '250px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad]);
  const resolvedExtras = useMemo(() => {
    const defs = catalog.extra ?? [];
    const findExtra = (name: string) => defs.find((entry) => entry.name.toLowerCase() === name);
    const hasOption = (def: { options?: string[] } | undefined, value: string): boolean =>
      Boolean(def) && (!def?.options || def.options.length === 0 || def.options.some((option) => option.toLowerCase() === value.toLowerCase()));
    const params: { search?: string; genre?: string; year?: number; language?: string } = {};
    if (search && findExtra('search')) params.search = search;
    const genreDef = findExtra('genre');
    if (genre && hasOption(genreDef, genre)) params.genre = genre;
    if (year !== null) {
      const yearDef = findExtra('year');
      if (hasOption(yearDef, String(year))) params.year = year;
      else if (genreDef?.options?.some((option) => option === String(year))) params.year = year;
    }
    if (language) {
      const languageDef = findExtra('language');
      if (hasOption(languageDef, language)) params.language = language;
    }
    return params;
  }, [catalog.extra, genre, language, search, year]);

  const pageSize =
    catalog.pageSize ?? (catalog.extra?.some((entry) => entry.name.toLowerCase() === 'skip') ? 20 : undefined);

  const query = useInfiniteQuery({
    queryKey: ['vod', 'addon-catalog', catalog.key, resolvedExtras],
    queryFn: ({ pageParam }) =>
      fetchAddonCatalog({
        type: catalog.type,
        id: catalog.catalogId,
        addonId: catalog.addonId,
        ...(pageSize && pageParam > 0 ? { skip: pageParam } : {}),
        ...resolvedExtras,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      if (!pageSize) return undefined;
      if (lastPage.items.length < pageSize) return undefined;
      const loaded = allPages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded >= 500 ? undefined : loaded;
    },
    staleTime: 60_000,
    retry: 1,
    enabled: shouldLoad,
  });

  const rawItems = useMemo(() => {
    const seen = new Set<string>();
    const list: AddonCatalogItem[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const item of page.items) {
        const key = `${item.addonId}:${item.type}:${item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(item);
      }
    }
    return list;
  }, [query.data]);

  const filteredItems = useMemo(
    () => filterExternalItems(rawItems, { search, genre, year, sort }),
    [genre, rawItems, search, sort, year],
  );
  const facetItems = useMemo(
    () => rawItems.filter((item) => !search || matchesSearch(item, search)),
    [rawItems, search],
  );
  const queryLoading = query.isLoading;
  const loading = !shouldLoad || queryLoading;
  const addonErrors = query.data?.pages.flatMap((page) => page.errors ?? []) ?? [];
  const error = shouldLoad && (Boolean(query.error) || addonErrors.length > 0);
  const errorText = query.error
    ? translateApiError(query.error, t)
    : addonErrors[0]?.message ?? null;

  useEffect(() => {
    onStats(catalog.key, {
      items: shouldLoad ? filteredItems : [],
      facetItems: shouldLoad ? facetItems : [],
      loading: shouldLoad ? queryLoading : false,
      error,
      requested: shouldLoad,
    });
  }, [catalog.key, error, facetItems, filteredItems, onStats, queryLoading, shouldLoad]);

  if (shouldLoad && !queryLoading && !error && filteredItems.length === 0) return null;

  return (
    <View
      ref={railRef}
      style={styles.rail}
      testID={`vod-row-${catalog.providerKey}-${catalog.type}-${catalog.catalogId}`}
    >
      <View style={styles.railHeader}>
        <Text variant="h3">{catalog.rowTitle}</Text>
        {shouldLoad && !loading ? (
          <Text variant="caption" color="textMuted">
            {t('vod.resultsCount', { count: filteredItems.length })}
          </Text>
        ) : null}
      </View>
      {loading ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railContent}>
          {Array.from({ length: compact ? 3 : 6 }, (_, index) => (
            <Skeleton
              key={index}
              width={railCardWidth}
              height={Math.round(railCardWidth * 1.55)}
              radius={radii.md}
            />
          ))}
        </ScrollView>
      ) : errorText && filteredItems.length === 0 ? (
        <View style={{ gap: 8 }}>
          <Banner kind="error" message={errorText} />
          <Button
            label={t('common.retry')}
            icon="refresh-outline"
            variant="secondary"
            size="sm"
            onPress={() => void query.refetch()}
          />
        </View>
      ) : (
        <>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.railContent}
            data={filteredItems}
            keyExtractor={(item) => addonFavoriteKey(item)}
            extraData={{ favoriteKeys, favoriteBusyKey }}
            initialNumToRender={compact ? 4 : 6}
            maxToRenderPerBatch={compact ? 4 : 6}
            windowSize={3}
            getItemLayout={(_, index) => ({
              length: railCardWidth,
              offset: (railCardWidth + 12) * index,
              index,
            })}
            renderItem={({ item, index }) => {
              const favoriteKey = addonFavoriteKey(item);
              return (
                <AddonVodCard
                  item={item}
                  width={railCardWidth}
                  preferFocus={autoFocus && index === 0}
                  onOpen={() => onOpen(item)}
                  isFavorite={favoriteKeys.has(favoriteKey)}
                  favoriteBusy={favoriteBusyKey === favoriteKey}
                  onToggleFavorite={() => onToggleFavorite(item)}
                />
              );
            }}
          />
          {query.hasNextPage ? (
            <View style={styles.loadMore}>
              <Button
                testID={`vod-row-load-more-${catalog.key}`}
                label={query.isFetchingNextPage ? t('vod.loadingMore') : t('vod.loadMore')}
                icon="chevron-down-outline"
                variant="secondary"
                size="sm"
                loading={query.isFetchingNextPage}
                onPress={() => void query.fetchNextPage()}
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

export function VodScreen(): React.JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const { width, height } = useWindowDimensions();
  const compact = width < 640;
  const padding = compact ? 14 : 26;
  const railCardWidth = compact ? 132 : width >= 1200 ? 164 : 150;

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [kind, setKind] = useState<KindFilter>('all');
  const [genre, setGenre] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [language, setLanguage] = useState<string | null>(null);
  const [sort, setSort] = useState<SortFilter>('recent');
  const [providerKey, setProviderKey] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterView, setFilterView] = useState<'main' | 'years'>('main');
  const [draftFilters, setDraftFilters] = useState<FilterDraft>(DEFAULT_FILTER_DRAFT);
  const [catalogStats, setCatalogStats] = useState<Record<string, CatalogStats>>({});
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [addonFavoriteBusyKey, setAddonFavoriteBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showAddonManager, setShowAddonManager] = useState(false);

  const handleCatalogStats = useCallback((key: string, stats: CatalogStats): void => {
    setCatalogStats((current) => {
      const previous = current[key];
      if (
        previous &&
        previous.items === stats.items &&
        previous.facetItems === stats.facetItems &&
        previous.loading === stats.loading &&
        previous.error === stats.error &&
        previous.requested === stats.requested
      ) {
        return current;
      }
      return { ...current, [key]: stats };
    });
  }, []);

  const addonsQuery = useQuery({
    queryKey: ['addons', 'list'],
    queryFn: fetchAddons,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 1,
  });
  const addonFavoritesQuery = useQuery({
    queryKey: ['addons', 'favorites'],
    queryFn: fetchAddonFavorites,
    staleTime: 30_000,
    retry: 1,
  });
  const favoriteAddonKeys = useMemo(
    () => new Set((addonFavoritesQuery.data?.items ?? []).map((item) => addonFavoriteKey(item))),
    [addonFavoritesQuery.data],
  );

  const externalCatalogs = useMemo<ExternalCatalog[]>(() => {
    const list: ExternalCatalog[] = [];
    for (const addon of addonsQuery.data?.items ?? []) {
      if (addon.internal || !addonHasResource(addon.resources ?? [], 'catalog')) continue;
      for (const catalog of addon.catalogs ?? []) {
        if (catalog.type !== 'movie' && catalog.type !== 'series') continue;
        const catalogName = (catalog.name ?? catalog.id).replace(/\s+/g, ' ').trim();
        const providerLike = KNOWN_PROVIDER_PATTERN.test(catalogName);
        const providerLabel = providerLike ? catalogName : addon.name;
        const kindLabel = catalog.type === 'series' ? t('vod.series') : t('vod.movies');
        list.push({
          key: `addon:${addon.id}:${catalog.type}:${catalog.id}`,
          addonId: addon.id,
          addonName: addon.name,
          type: catalog.type,
          catalogId: catalog.id,
          providerKey: slug(providerLabel) || addon.id,
          providerLabel,
          kindLabel,
          rowTitle: providerLike
            ? `${providerLabel} · ${kindLabel}`
            : `${addon.name} · ${catalogName} (${kindLabel})`,
          pageSize: catalog.pageSize,
          extra: catalog.extra,
        });
      }
    }
    return list;
  }, [addonsQuery.data, t]);

  const providerOptions = useMemo<ProviderOption[]>(() => {
    const options: ProviderOption[] = [
      { key: 'all', label: t('vod.providerAll') },
      { key: 'internal', label: t('vod.library') },
    ];
    const seen = new Set<string>();
    for (const catalog of externalCatalogs) {
      if (seen.has(catalog.providerKey)) continue;
      seen.add(catalog.providerKey);
      options.push({ key: catalog.providerKey, label: catalog.providerLabel });
    }
    return options;
  }, [externalCatalogs, t]);

  const providerFilter =
    providerKey === 'internal' || externalCatalogs.some((catalog) => catalog.providerKey === providerKey)
      ? providerKey
      : 'all';
  const internalVisible = providerFilter === 'all' || providerFilter === 'internal';
  const searchableAddons = useMemo(
    () =>
      new Set(
        externalCatalogs
          .filter((catalog) => (catalog.extra ?? []).some((entry) => entry.name.toLowerCase() === 'search'))
          .map((catalog) => catalog.addonId),
      ),
    [externalCatalogs],
  );
  const visibleCatalogs = useMemo(
    () =>
      externalCatalogs.filter((catalog) => {
        if (providerFilter !== 'all' && catalog.providerKey !== providerFilter) return false;
        if (kind !== 'all' && catalog.type !== kind) return false;
        const supportsSearch = (catalog.extra ?? []).some(
          (entry) => entry.name.toLowerCase() === 'search',
        );
        const requiresSearch = (catalog.extra ?? []).some(
          (entry) => entry.name.toLowerCase() === 'search' && entry.isRequired,
        );
        if (requiresSearch && !search) return false;
        if (search && searchableAddons.has(catalog.addonId) && !supportsSearch) return false;
        return true;
      }),
    [externalCatalogs, kind, providerFilter, search, searchableAddons],
  );

  const internalFilters = useMemo(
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
    queryKey: ['vod', 'catalog', internalFilters],
    queryFn: ({ pageParam }) => fetchVodCatalog({ ...internalFilters, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 30_000,
    retry: 1,
    enabled: internalVisible,
  });

  const pages = catalogQuery.data?.pages ?? [];
  const internalItems: VodCardType[] = pages.flatMap((page) => page.items);
  const internalFacets = pages[0]?.facets ?? { genres: [], years: [], languages: [] };

  const externalFacetItems = useMemo(() => {
    const list: AddonCatalogItem[] = [];
    for (const catalog of visibleCatalogs) {
      const stats = catalogStats[catalog.key];
      if (stats?.facetItems) list.push(...stats.facetItems);
    }
    return list;
  }, [catalogStats, visibleCatalogs]);

  const genreOptions = useMemo(() => {
    const genres = new Set<string>();
    if (internalVisible) {
      for (const item of internalFacets.genres) genres.add(item);
    }
    if (providerFilter !== 'internal') {
      for (const item of externalFacetItems) {
        for (const itemGenre of item.genres ?? []) {
          if (itemGenre.trim()) genres.add(itemGenre.trim());
        }
      }
    }
    return [...genres].sort((first, second) => first.localeCompare(second, 'es', { sensitivity: 'base' }));
  }, [externalFacetItems, internalFacets.genres, internalVisible, providerFilter]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    if (internalVisible) {
      for (const itemYear of internalFacets.years) years.add(itemYear);
    }
    if (providerFilter !== 'internal') {
      for (const item of externalFacetItems) {
        const itemYear = parseYear(item.releaseInfo);
        if (itemYear) years.add(itemYear);
      }
    }
    const list = [...years].sort((first, second) => second - first);
    if (year !== null && !list.includes(year)) list.unshift(year);
    return list;
  }, [externalFacetItems, internalFacets.years, internalVisible, providerFilter, year]);

  const internalLoading = internalVisible && catalogQuery.isLoading;
  const externalLoading = visibleCatalogs.some((catalog) => {
    const stats = catalogStats[catalog.key];
    return stats ? stats.loading : true;
  });
  const anyLoading = internalLoading || externalLoading;
  const internalHasItems = internalVisible && internalItems.length > 0;
  const externalHasItems = visibleCatalogs.some((catalog) => (catalogStats[catalog.key]?.items.length ?? 0) > 0);
  const internalHasError = internalVisible && Boolean(catalogQuery.error) && internalItems.length === 0;
  const externalHasError = visibleCatalogs.some((catalog) => {
    const stats = catalogStats[catalog.key];
    return Boolean(stats?.error && stats.items.length === 0);
  });
  const externalPendingLazy = visibleCatalogs.some((catalog) => {
    const stats = catalogStats[catalog.key];
    return !stats || !stats.requested;
  });
  const showEmpty =
    !anyLoading &&
    !internalHasItems &&
    !externalHasItems &&
    !internalHasError &&
    !externalHasError &&
    !externalPendingLazy;
  const showInternalRow = internalVisible && (internalLoading || internalItems.length > 0 || internalHasError);

  const internalTotal = pages[0]?.total ?? internalItems.length;
  const externalTotal = visibleCatalogs.reduce(
    (sum, catalog) => sum + (catalogStats[catalog.key]?.items.length ?? 0),
    0,
  );
  const total =
    providerFilter === 'internal'
      ? internalTotal
      : providerFilter === 'all'
        ? externalTotal + (internalVisible ? internalTotal : 0)
        : externalTotal;

  const errorMessage = internalVisible && catalogQuery.error ? translateApiError(catalogQuery.error, t) : null;
  const filtersActive =
    Boolean(search) ||
    kind !== 'all' ||
    genre !== null ||
    year !== null ||
    language !== null ||
    sort !== 'recent' ||
    providerFilter !== 'all';

  const clearFilters = useCallback((): void => {
    setSearchInput('');
    setKind('all');
    setGenre(null);
    setYear(null);
    setLanguage(null);
    setSort('recent');
    setProviderKey('all');
  }, []);

  const openFilters = useCallback((): void => {
    setDraftFilters({
      providerKey: providerFilter,
      kind,
      genre,
      year,
      language,
      sort,
    });
    setFilterView('main');
    setFilterOpen(true);
  }, [genre, kind, language, providerFilter, sort, year]);

  const applyFilters = useCallback((): void => {
    setProviderKey(draftFilters.providerKey);
    setKind(draftFilters.kind);
    setGenre(draftFilters.genre);
    setYear(draftFilters.year);
    setLanguage(draftFilters.language);
    setSort(draftFilters.sort);
    setFilterOpen(false);
    setFilterView('main');
  }, [draftFilters]);

  const activeFilterCount = [
    providerFilter !== 'all',
    kind !== 'all',
    genre !== null,
    year !== null,
    language !== null,
    sort !== 'recent',
  ].filter(Boolean).length;

  const openMedia = useCallback(
    (item: VodCardType): void => {
      router.push(`/vod/${item.id}` as never);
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
          queryClient.invalidateQueries({ queryKey: ['vod'] }),
          queryClient.invalidateQueries({ queryKey: ['home'] }),
          queryClient.invalidateQueries({ queryKey: ['my-list'] }),
          queryClient.invalidateQueries({ queryKey: ['addons', 'favorites'] }),
        ]);
      } catch (error) {
        setActionError(translateApiError(error, t));
      } finally {
        setAddonFavoriteBusyKey(null);
      }
    },
    [addonFavoriteBusyKey, favoriteAddonKeys, queryClient, t],
  );

  const railSkeleton = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railContent}>
      {Array.from({ length: compact ? 3 : 6 }, (_, index) => (
        <Skeleton
          key={index}
          width={railCardWidth}
          height={Math.round(railCardWidth * 1.55)}
          radius={radii.md}
        />
      ))}
    </ScrollView>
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

        <View style={styles.toolbar}>
          <Button
            testID="vod-filters-button"
            label={activeFilterCount > 0 ? `${t('vod.filters')} (${activeFilterCount})` : t('vod.filters')}
            icon="options-outline"
            size="sm"
            variant={activeFilterCount > 0 ? 'primary' : 'secondary'}
            onPress={openFilters}
          />
          <Button
            testID="vod-add-addon"
            label={t('vod.addAddon')}
            icon="add-outline"
            size="sm"
            variant="secondary"
            onPress={() => setShowAddonManager((value) => !value)}
          />
        </View>

        {showAddonManager ? (
          <View
            style={[
              styles.addonManager,
              { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.md },
            ]}
            testID="vod-addon-panel"
          >
            <Text variant="bodyStrong">{t('myAddons.title')}</Text>
            <Text variant="caption" color="textMuted">{t('myAddons.subtitle')}</Text>
            <AddonsManager
              testIDPrefix="vod-addon"
              onChanged={() => {
                void addonsQuery.refetch();
              }}
            />
          </View>
        ) : null}

        {actionError ? <Banner kind="error" message={actionError} /> : null}

        <View style={styles.resultsBar}>
          {!anyLoading ? (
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
          contentContainerStyle={{ paddingBottom: 34, gap: 20 }}
          showsVerticalScrollIndicator={false}
          testID="vod-rows"
        >
          {showInternalRow ? (
            <View style={styles.rail} testID="vod-row-internal">
              <View style={styles.railHeader}>
                <Text variant="h3">{t('vod.library')}</Text>
                {!internalLoading ? (
                  <Text variant="caption" color="textMuted">
                    {t('vod.resultsCount', { count: internalItems.length })}
                  </Text>
                ) : null}
              </View>
              {internalLoading ? (
                railSkeleton
              ) : internalHasError ? (
                <View style={{ gap: 8 }}>
                  <Banner kind="error" message={errorMessage ?? t('vod.playbackError')} />
                  <Button
                    label={t('common.retry')}
                    icon="refresh-outline"
                    variant="secondary"
                    size="sm"
                    onPress={() => void catalogQuery.refetch()}
                  />
                </View>
              ) : (
                <>
                  <FlatList
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.railContent}
                    data={internalItems}
                    keyExtractor={(item) => item.id}
                    extraData={{ favoriteBusyId }}
                    initialNumToRender={compact ? 4 : 6}
                    maxToRenderPerBatch={compact ? 4 : 6}
                    windowSize={3}
                    getItemLayout={(_, index) => ({
                      length: railCardWidth,
                      offset: (railCardWidth + 12) * index,
                      index,
                    })}
                    renderItem={({ item, index }) => (
                      <View style={{ width: railCardWidth }}>
                        <VodCard
                          item={item}
                          width={railCardWidth}
                          preferFocus={Platform.isTV && index === 0}
                          onOpen={() => openMedia(item)}
                          onToggleFavorite={() => void toggleFavorite(item)}
                          favoriteBusy={favoriteBusyId === item.id}
                        />
                      </View>
                    )}
                  />
                  {catalogQuery.hasNextPage ? (
                    <View style={styles.loadMore}>
                      <Button
                        testID="vod-load-more"
                        label={catalogQuery.isFetchingNextPage ? t('vod.loadingMore') : t('vod.loadMore')}
                        icon="chevron-down-outline"
                        variant="secondary"
                        size="sm"
                        loading={catalogQuery.isFetchingNextPage}
                        onPress={() => void catalogQuery.fetchNextPage()}
                      />
                    </View>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          {visibleCatalogs.map((catalog, index) => (
            <AddonCatalogRail
              key={catalog.key}
              catalog={catalog}
              search={search}
              genre={genre}
              year={year}
              language={language}
              sort={sort}
              railCardWidth={railCardWidth}
              compact={compact}
              eager={Boolean(search)}
              autoFocus={Platform.isTV && !internalHasItems && index === 0}
              favoriteKeys={favoriteAddonKeys}
              favoriteBusyKey={addonFavoriteBusyKey}
              onOpen={openAddonItem}
              onToggleFavorite={(item) => void toggleAddonFavorite(item)}
              onStats={handleCatalogStats}
            />
          ))}

          {showEmpty ? (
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
                {providerFilter !== 'internal' ? t('addons.empty') : t('vod.emptyHint')}
              </Text>
              {filtersActive ? (
                <Button label={t('vod.clearFilters')} variant="secondary" size="sm" onPress={clearFilters} />
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </View>

      <Modal
        visible={filterOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setFilterOpen(false);
          setFilterView('main');
        }}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel={t('common.close')}
            focusable={false}
            onPress={() => {
              setFilterOpen(false);
              setFilterView('main');
            }}
          />
          <View
            accessibilityViewIsModal
            testID="vod-filters-modal"
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.lg,
                maxHeight: Math.max(300, Math.min(680, height * 0.86)),
              },
            ]}
          >
            <View style={styles.modalHeader}>
              {filterView === 'years' ? (
                <Pressable
                  testID="vod-filter-year-back"
                  accessibilityRole="button"
                  accessibilityLabel={t('common.back')}
                  onPress={() => setFilterView('main')}
                  style={({ focused }) => [
                    styles.modalIconButton,
                    {
                      borderColor: focused ? colors.focus : 'transparent',
                      borderWidth: focused ? 2 : 1,
                      borderRadius: radii.pill,
                    },
                  ]}
                >
                  <Ionicons name="chevron-back" size={20} color={colors.text} />
                </Pressable>
              ) : null}
              <Text variant="h3" style={{ flex: 1 }}>
                {filterView === 'years' ? t('vod.filterYear') : t('vod.filters')}
              </Text>
              <Pressable
                testID="vod-filters-close"
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                onPress={() => {
                  setFilterOpen(false);
                  setFilterView('main');
                }}
                style={({ focused }) => [
                  styles.modalIconButton,
                  {
                    borderColor: focused ? colors.focus : 'transparent',
                    borderWidth: focused ? 2 : 1,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            {filterView === 'years' ? (
              <ScrollView
                style={styles.modalBody}
                contentContainerStyle={{ gap: 6, paddingBottom: 4 }}
                showsVerticalScrollIndicator
                testID="vod-filter-year-list"
              >
                <Pressable
                  testID="vod-filter-year-option-all"
                  accessibilityRole="button"
                  accessibilityState={{ selected: draftFilters.year === null }}
                  onPress={() => {
                    setDraftFilters((current) => ({ ...current, year: null }));
                    setFilterView('main');
                  }}
                  style={({ pressed, focused }) => [
                    styles.yearOption,
                    {
                      borderColor: focused
                        ? colors.focus
                        : draftFilters.year === null
                          ? colors.primary
                          : colors.border,
                      borderWidth: focused ? 2 : 1,
                      backgroundColor: focused
                        ? withAlpha(colors.focus, 0.12)
                        : draftFilters.year === null
                          ? colors.surface2
                          : 'transparent',
                      borderRadius: radii.md,
                      opacity: pressed ? 0.82 : 1,
                    },
                  ]}
                >
                  <Text variant="body" style={{ fontWeight: draftFilters.year === null ? '700' : '500' }}>
                    {t('vod.all')}
                  </Text>
                  {draftFilters.year === null ? (
                    <Ionicons name="checkmark" size={17} color={colors.primaryText} />
                  ) : null}
                </Pressable>
                {yearOptions.map((item) => (
                  <Pressable
                    key={item}
                    testID={`vod-filter-year-option-${item}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: draftFilters.year === item }}
                    onPress={() => {
                      setDraftFilters((current) => ({ ...current, year: item }));
                      setFilterView('main');
                    }}
                    style={({ pressed, focused }) => [
                      styles.yearOption,
                      {
                        borderColor: focused
                          ? colors.focus
                          : draftFilters.year === item
                            ? colors.primary
                            : colors.border,
                        borderWidth: focused ? 2 : 1,
                        backgroundColor: focused
                          ? withAlpha(colors.focus, 0.12)
                          : draftFilters.year === item
                            ? colors.surface2
                            : 'transparent',
                        borderRadius: radii.md,
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    <Text variant="body" style={{ fontWeight: draftFilters.year === item ? '700' : '500' }}>
                      {item}
                    </Text>
                    {draftFilters.year === item ? (
                      <Ionicons name="checkmark" size={17} color={colors.primaryText} />
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <ScrollView
                style={styles.modalBody}
                contentContainerStyle={{ gap: 14, paddingBottom: 4 }}
                showsVerticalScrollIndicator
                testID="vod-filters-body"
              >
                <View style={{ gap: 6 }} testID="vod-sources">
                  <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                    {t('vod.source')}
                  </Text>
                  <View style={styles.filterGroup}>
                    {providerOptions.map((option) => (
                      <Chip
                        key={option.key}
                        testID={`vod-source-${option.key}`}
                        label={option.label}
                        active={draftFilters.providerKey === option.key}
                        onPress={() => setDraftFilters((current) => ({ ...current, providerKey: option.key }))}
                      />
                    ))}
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                    {t('vod.filterKind')}
                  </Text>
                  <View style={styles.filterGroup}>
                    <Chip
                      testID="vod-filter-kind-all"
                      label={t('vod.all')}
                      active={draftFilters.kind === 'all'}
                      onPress={() => setDraftFilters((current) => ({ ...current, kind: 'all' }))}
                    />
                    <Chip
                      testID="vod-filter-kind-movie"
                      label={t('vod.movies')}
                      active={draftFilters.kind === 'movie'}
                      onPress={() => setDraftFilters((current) => ({ ...current, kind: 'movie' }))}
                    />
                    <Chip
                      testID="vod-filter-kind-series"
                      label={t('vod.series')}
                      active={draftFilters.kind === 'series'}
                      onPress={() => setDraftFilters((current) => ({ ...current, kind: 'series' }))}
                    />
                  </View>
                </View>

                {genreOptions.length > 0 ? (
                  <View style={{ gap: 6 }}>
                    <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                      {t('vod.filterGenre')}
                    </Text>
                    <View style={styles.filterGroup}>
                      <Chip
                        testID="vod-filter-genre-all"
                        label={t('vod.all')}
                        active={draftFilters.genre === null}
                        onPress={() => setDraftFilters((current) => ({ ...current, genre: null }))}
                      />
                      {genreOptions.map((item) => (
                        <Chip
                          key={item}
                          testID={`vod-filter-genre-${slug(item)}`}
                          label={item}
                          active={draftFilters.genre === item}
                          onPress={() =>
                            setDraftFilters((current) => ({
                              ...current,
                              genre: current.genre === item ? null : item,
                            }))
                          }
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {yearOptions.length > 0 ? (
                  <View style={{ gap: 6 }}>
                    <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                      {t('vod.filterYear')}
                    </Text>
                    <Pressable
                      testID="vod-filter-year-button"
                      accessibilityRole="button"
                      accessibilityLabel={t('vod.filterYear')}
                      onPress={() => setFilterView('years')}
                      style={({ pressed, focused }) => [
                        styles.selectButton,
                        {
                          borderColor: focused
                            ? colors.focus
                            : draftFilters.year !== null
                              ? colors.primary
                              : colors.border,
                          borderWidth: focused ? 2 : 1,
                          backgroundColor: focused
                            ? withAlpha(colors.focus, 0.12)
                            : colors.surface2,
                          borderRadius: radii.pill,
                          opacity: pressed ? 0.82 : 1,
                        },
                      ]}
                    >
                      <Text
                        variant="caption"
                        style={{
                          color: draftFilters.year !== null ? colors.primaryText : colors.text,
                          fontWeight: '600',
                        }}
                      >
                        {draftFilters.year !== null ? String(draftFilters.year) : t('vod.all')}
                      </Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ) : null}

                {draftFilters.providerKey === 'internal' && internalFacets.languages.length > 0 ? (
                  <View style={{ gap: 6 }}>
                    <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                      {t('vod.filterLanguage')}
                    </Text>
                    <View style={styles.filterGroup}>
                      <Chip
                        label={t('vod.all')}
                        active={draftFilters.language === null}
                        onPress={() => setDraftFilters((current) => ({ ...current, language: null }))}
                      />
                      {internalFacets.languages.map((item) => (
                        <Chip
                          key={item}
                          label={item.toUpperCase()}
                          active={draftFilters.language === item}
                          onPress={() =>
                            setDraftFilters((current) => ({
                              ...current,
                              language: current.language === item ? null : item,
                            }))
                          }
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                <View style={{ gap: 6 }}>
                  <Text variant="caption" color="textMuted" style={styles.filterLabel}>
                    {t('vod.filterSort')}
                  </Text>
                  <View style={styles.filterGroup}>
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
                        active={draftFilters.sort === value}
                        onPress={() => setDraftFilters((current) => ({ ...current, sort: value }))}
                      />
                    ))}
                  </View>
                </View>
              </ScrollView>
            )}

            <View style={styles.modalFooter}>
              <Button
                testID="vod-filters-clear"
                label={t('vod.clear')}
                variant="secondary"
                size="sm"
                onPress={() => {
                  setDraftFilters(DEFAULT_FILTER_DRAFT);
                  setFilterView('main');
                }}
              />
              <View style={{ flex: 1 }} />
              <Button
                testID="vod-filters-apply"
                label={t('vod.applyFilters')}
                icon="checkmark"
                size="sm"
                onPress={applyFilters}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: 1280, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  search: { flex: 1, minWidth: 220, maxWidth: 420 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  filters: { gap: 8 },
  addonManager: { borderWidth: 1, padding: 12, gap: 8 },
  filterGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  filterLabel: { minWidth: 62, fontWeight: '700', textTransform: 'uppercase', fontSize: 10.5 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderWidth: 1 },
  resultsBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  clearButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  list: { flex: 1 },
  rail: { gap: 8 },
  railHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  railContent: { gap: 12, paddingRight: 12, paddingBottom: 4 },
  loadMore: { alignItems: 'flex-start', marginTop: 2 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28, borderWidth: 1, borderStyle: 'dashed' },
  selectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    minWidth: 78,
    justifyContent: 'space-between',
  },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  modalCard: { width: '100%', maxWidth: 440, padding: 16, gap: 12, borderWidth: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  modalIconButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  modalBody: { flexShrink: 1 },
  modalFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  yearList: { flexGrow: 0 },
  yearOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
});
