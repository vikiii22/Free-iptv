import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  fetchAddonCatalog,
  fetchAddonMeta,
  fetchAddons,
  fetchAddonStreams,
  requestAddonPlayback,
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
import { LivePlayer } from '@/features/player/LivePlayer';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, ChipRow, Panel } from '@/features/admin/adminShared';

interface CatalogChoice extends AddonCatalogDescriptor {
  addonId: string;
  label: string;
  addonName: string;
}

function addonHasResource(resources: Array<string | Record<string, unknown>>, name: string): boolean {
  return resources.some((resource) =>
    typeof resource === 'string' ? resource === name : resource.name === name,
  );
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
  const params = useLocalSearchParams<{
    from?: string;
    type?: string;
    id?: string;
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
    return {
      addonId,
      addonName: paramValue(params.addonName),
      id,
      type,
      name: paramValue(params.name) || id,
      poster: paramValue(params.poster) || null,
      description: paramValue(params.description) || null,
      releaseInfo: paramValue(params.releaseInfo) || null,
      ...(genresRaw ? { genres: genresRaw.split('|').filter(Boolean) } : {}),
    };
  }, [params.id, params.type, params.addonId, params.addonName, params.name, params.poster, params.description, params.releaseInfo, params.genres]);

  const addonsQuery = useQuery({ queryKey: ['addons', 'list'], queryFn: fetchAddons, staleTime: 30_000 });
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput.trim(), 300);
  const [selectedItem, setSelectedItem] = useState<AddonCatalogItem | null>(initialItem);
  const [ticket, setTicket] = useState<AddonPlaybackTicket | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [playBusy, setPlayBusy] = useState<number | null>(null);
  const selectedAddon = useMemo(
    () => addonsQuery.data?.items.find((addon) => addon.id === selectedItem?.addonId),
    [addonsQuery.data, selectedItem?.addonId],
  );
  const metaSupported = selectedAddon
    ? addonHasResource(selectedAddon.resources ?? [], 'meta')
    : !fromVod;
  const streamSupported = selectedAddon
    ? addonHasResource(selectedAddon.resources ?? [], 'stream')
    : !fromVod;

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
    queryFn: () => fetchAddonMeta(selectedItem!.type, selectedItem!.id, selectedItem!.addonId),
    enabled: Boolean(selectedItem) && metaSupported,
    staleTime: 30_000,
    retry: 1,
  });
  const streamsQuery = useQuery({
    queryKey: ['addons', 'streams', selectedItem?.type, selectedItem?.id],
    queryFn: () => fetchAddonStreams(selectedItem!.type, selectedItem!.id),
    enabled: Boolean(selectedItem) && streamSupported,
    staleTime: 0,
    retry: 1,
  });

  const playStream = async (index: number): Promise<void> => {
    if (!selectedItem || playBusy !== null) return;
    setPlayBusy(index);
    setStreamError(null);
    try {
      const created = await requestAddonPlayback({
        type: selectedItem.type,
        id: selectedItem.id,
        addonId: selectedItem.addonId,
        index,
      });
      setTicket(created);
    } catch (error) {
      setStreamError(translateApiError(error, t));
    } finally {
      setPlayBusy(null);
    }
  };

  const listError = catalogQuery.error ? translateApiError(catalogQuery.error, t) : null;
  const metaError = metaQuery.error ? translateApiError(metaQuery.error, t) : null;
  const meta = metaQuery.data?.meta;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      testID="addons-screen"
    >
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
                    setTicket(null);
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

      {ticket ? (
        <Panel testID="addon-player-section">
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{ticket.title}</Text>
            <Button
              testID="addon-player-close"
              label={t('common.close')}
              size="sm"
              variant="secondary"
              onPress={() => {
                setTicket(null);
                setStreamError(null);
              }}
            />
          </View>
          {ticket.format === 'hls' ? (
            <View style={[styles.playerFrame, { borderColor: colors.border, borderRadius: radii.md }]}>
              <LivePlayer key={ticket.proxyUrl} src={ticket.proxyUrl} title={ticket.title} live={false} />
            </View>
          ) : (
            <Banner kind="warning" message={t('addons.nonHlsNotice')} />
          )}
          {streamError ? <Banner kind="error" message={streamError} /> : null}
        </Panel>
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
                setTicket(null);
                setStreamError(null);
                if (fromVod) router.back();
              }}
            />
            <Text variant="h3" style={{ flex: 1 }} numberOfLines={2}>{meta?.name ?? selectedItem.name}</Text>
          </View>
          {metaQuery.isLoading ? <ActivityIndicator color={colors.accent} /> : null}
          {metaError ? <Banner kind="error" message={metaError} /> : null}
          {meta ? (
            <>
              <Text variant="body" color="textMuted">{meta.description ?? selectedItem.description ?? ''}</Text>
              {meta.releaseInfo ? <Text variant="caption" color="textMuted">{meta.releaseInfo}</Text> : null}
              {meta.cast && meta.cast.length > 0 ? (
                <Text variant="caption" color="textMuted">{t('vod.cast')}: {meta.cast.join(', ')}</Text>
              ) : null}
              {meta.videos && meta.videos.length > 0 ? (
                <Text variant="caption" color="textMuted">{t('addons.videosCount', { count: meta.videos.length })}</Text>
              ) : null}
            </>
          ) : null}
          <Text variant="h3">{t('addons.streams')}</Text>
          {streamsQuery.isLoading ? <Skeleton height={48} radius={10} /> : null}
          {streamsQuery.error ? <Banner kind="error" message={translateApiError(streamsQuery.error, t)} /> : null}
          {!streamSupported ? (
            <Text variant="caption" color="textMuted">{t('addons.catalogOnly')}</Text>
          ) : (streamsQuery.data?.items ?? []).length === 0 && !streamsQuery.isLoading ? (
            <Text variant="caption" color="textMuted">{t('addons.noStreams')}</Text>
          ) : null}
          <View style={{ gap: 8 }} testID="addon-streams">
            {(streamsQuery.data?.items ?? []).map((stream) => (
              <View
                key={`${stream.addonId}-${stream.index}`}
                testID={`addon-stream-${stream.index}`}
                style={[styles.streamRow, { borderColor: colors.border, backgroundColor: colors.surface2, borderRadius: radii.md }]}
              >
                <Ionicons name={stream.format === 'hls' ? 'tv-outline' : 'film-outline'} size={20} color={colors.primaryText} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{stream.title ?? stream.name ?? t('addons.stream')}</Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {stream.addonName} · {stream.format.toUpperCase()}{stream.description ? ` · ${stream.description}` : ''}
                  </Text>
                </View>
                <Button
                  testID={`addon-stream-play-${stream.index}`}
                  label={t('vod.watch')}
                  icon="play"
                  size="sm"
                  loading={playBusy === stream.index}
                  disabled={playBusy !== null}
                  onPress={() => void playStream(stream.index)}
                />
              </View>
            ))}
          </View>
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
                    setTicket(null);
                    setStreamError(null);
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
});
