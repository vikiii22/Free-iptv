import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { LiveChannel, LiveChannelCategory } from '@/api/types';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import type { IoniconName } from '@/components/layout/navItems';
import { ChannelLogo } from './ChannelLogo';

const LIST_VIRTUALIZATION = {
  initialNumToRender: 10,
  maxToRenderPerBatch: 10,
  windowSize: 7,
};
const CHANNEL_ROW_HEIGHT = 82;
const CHANNEL_ROW_GAP = 4;
const CHANNEL_ITEM_HEIGHT = CHANNEL_ROW_HEIGHT + CHANNEL_ROW_GAP;

interface ChannelListControlsProps {
  channelCount: number;
  categories: LiveChannelCategory[];
  search: string;
  onSearchChange: (value: string) => void;
  categoryId: string | null;
  onCategoryChange: (categoryId: string | null) => void;
  favoritesOnly: boolean;
  onToggleFavorites: () => void;
  onSearchFocusChange?: (focused: boolean) => void;
  error?: string | null;
}

export function ChannelListControls({
  channelCount,
  categories,
  search,
  onSearchChange,
  categoryId,
  onCategoryChange,
  favoritesOnly,
  onToggleFavorites,
  onSearchFocusChange,
  error,
}: ChannelListControlsProps): React.JSX.Element {
  const { t } = useI18n();

  return (
    <View style={styles.controls}>
      <View style={styles.header}>
        <Text variant="h3">{t('live.title')}</Text>
        <Text variant="caption" color="textMuted">
          {t('live.channelCount', { count: channelCount })}
        </Text>
      </View>

      <TextField
        testID="live-channel-search"
        value={search}
        onChangeText={onSearchChange}
        placeholder={t('live.searchPlaceholder')}
        leftIcon="search-outline"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={t('live.searchPlaceholder')}
        onFocus={() => onSearchFocusChange?.(true)}
        onBlur={() => onSearchFocusChange?.(false)}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chips}
        accessibilityLabel={t('live.filters')}
      >
        <FilterChip
          testID="filter-all"
          label={t('live.all')}
          active={categoryId === null}
          onPress={() => onCategoryChange(null)}
        />
        {categories.map((category) => (
          <FilterChip
            key={category.id}
            testID={`filter-category-${category.slug}`}
            label={`${category.name} (${category.count})`}
            active={categoryId === category.id}
            onPress={() => onCategoryChange(categoryId === category.id ? null : category.id)}
          />
        ))}
        <FilterChip
          testID="filter-favorites"
          label={t('live.favorites')}
          icon="heart"
          active={favoritesOnly}
          onPress={onToggleFavorites}
        />
      </ScrollView>

      {error ? <Banner kind="error" message={error} /> : null}
    </View>
  );
}

export function ChannelListSkeleton(): React.JSX.Element {
  return (
    <View style={styles.skeletonList}>
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <View key={index} style={styles.skeletonRow}>
          <Skeleton width={40} height={40} radius={11} />
          <View style={styles.skeletonText}>
            <Skeleton width="70%" height={14} />
            <Skeleton width="45%" height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ChannelListEmptyState({
  favoritesOnly,
  error,
  onRetry,
}: {
  favoritesOnly: boolean;
  error?: string | null;
  onRetry: () => void;
}): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();

  return (
    <View style={styles.empty} testID="live-empty-state">
      <View style={[styles.emptyIcon, { backgroundColor: withAlpha(colors.primary, 0.16), borderRadius: 28 }]}>
        <Ionicons name={favoritesOnly ? 'heart-outline' : 'tv-outline'} size={26} color={colors.primaryText} />
      </View>
      <Text variant="bodyStrong" align="center">
        {favoritesOnly ? t('live.noResults') : t('live.noChannels')}
      </Text>
      <Text variant="caption" color="textMuted" align="center">
        {favoritesOnly ? t('live.noResultsHint') : t('live.noChannelsHint')}
      </Text>
      {error ? (
        <Button
          label={t('common.retry')}
          variant="secondary"
          size="sm"
          icon="refresh-outline"
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

export function ChannelListHint(): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();
  const hint = Platform.isTV ? t('live.zappingHintTv') : t('live.zappingHint');

  return (
    <Text variant="caption" color="textMuted" style={[styles.hint, { borderTopColor: colors.border }]}>
      {hint}
    </Text>
  );
}

interface ChannelListPanelProps {
  channels: LiveChannel[];
  categories: LiveChannelCategory[];
  loading: boolean;
  error: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  categoryId: string | null;
  onCategoryChange: (categoryId: string | null) => void;
  favoritesOnly: boolean;
  onToggleFavorites: () => void;
  selectedId: string | null;
  onSelect: (channelId: string) => void;
  onToggleFavorite: (channel: LiveChannel) => void;
  favoriteBusyId?: string | null;
  onSearchFocusChange?: (focused: boolean) => void;
  autoFocusSelected?: boolean;
  onRetry: () => void;
}

export function ChannelListPanel({
  channels,
  categories,
  loading,
  error,
  search,
  onSearchChange,
  categoryId,
  onCategoryChange,
  favoritesOnly,
  onToggleFavorites,
  selectedId,
  onSelect,
  onToggleFavorite,
  favoriteBusyId = null,
  onSearchFocusChange,
  autoFocusSelected = false,
  onRetry,
}: ChannelListPanelProps): React.JSX.Element {
  const listRef = useRef<FlatList<LiveChannel>>(null);
  const lastAutoScrollKeyRef = useRef<string | null>(null);
  const [listHeight, setListHeight] = useState(0);

  useEffect(() => {
    if (loading || !selectedId || listHeight <= 0) return;
    const index = channels.findIndex((channel) => channel.id === selectedId);
    if (index < 0) {
      lastAutoScrollKeyRef.current = null;
      return;
    }
    const key = `${selectedId}:${index}:${channels.length}`;
    if (lastAutoScrollKeyRef.current === key) return;
    lastAutoScrollKeyRef.current = key;
    const contentHeight = CHANNEL_ITEM_HEIGHT * channels.length;
    const maxOffset = Math.max(0, contentHeight - listHeight);
    const centeredOffset =
      index * CHANNEL_ITEM_HEIGHT - (listHeight - CHANNEL_ITEM_HEIGHT) / 2;
    listRef.current?.scrollToOffset({
      offset: Math.min(maxOffset, Math.max(0, centeredOffset)),
      animated: false,
    });
  }, [channels, listHeight, loading, selectedId]);

  return (
    <View style={styles.root} testID="channel-list-panel">
      <ChannelListControls
        channelCount={channels.length}
        categories={categories}
        search={search}
        onSearchChange={onSearchChange}
        categoryId={categoryId}
        onCategoryChange={onCategoryChange}
        favoritesOnly={favoritesOnly}
        onToggleFavorites={onToggleFavorites}
        onSearchFocusChange={onSearchFocusChange}
        error={error}
      />

      {loading ? (
        <ChannelListSkeleton />
      ) : channels.length === 0 ? (
        <ChannelListEmptyState favoritesOnly={favoritesOnly} error={error} onRetry={onRetry} />
      ) : (
        <FlatList
          ref={listRef}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={channels}
          keyExtractor={(channel) => channel.id}
          renderItem={({ item }) => (
            <ChannelRow
              channel={item}
              active={item.id === selectedId}
              favoriteBusy={favoriteBusyId === item.id}
              preferFocus={autoFocusSelected && item.id === selectedId}
              onPress={() => onSelect(item.id)}
              onLongPress={() => onToggleFavorite(item)}
              onToggleFavorite={() => onToggleFavorite(item)}
            />
          )}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          getItemLayout={(_, index) => ({
            length: CHANNEL_ITEM_HEIGHT,
            offset: CHANNEL_ITEM_HEIGHT * index,
            index,
          })}
          onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}
          testID="live-channel-list"
          {...LIST_VIRTUALIZATION}
        />
      )}

      <ChannelListHint />
    </View>
  );
}

function FilterChip({
  label,
  active,
  onPress,
  icon,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: IoniconName;
  testID?: string;
}): React.JSX.Element {
  const { colors, radii } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        styles.chip,
        {
          borderRadius: radii.pill,
          backgroundColor: active ? colors.primary : colors.surface2,
          borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={13} color={active ? colors.onPrimary : colors.textMuted} /> : null}
      <Text variant="label" style={{ color: active ? colors.onPrimary : colors.textMuted }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChannelRow({
  channel,
  active,
  favoriteBusy,
  preferFocus = false,
  onPress,
  onLongPress,
  onToggleFavorite,
}: {
  channel: LiveChannel;
  active: boolean;
  favoriteBusy: boolean;
  preferFocus?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onToggleFavorite: () => void;
}): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const secondary =
    channel.currentProgram?.title ??
    channel.categoryName ??
    (channel.healthStatus === 'offline' ? t('live.health.offline') : t('live.onAir'));

  return (
    <View
      style={[
        styles.row,
        {
          borderRadius: radii.md,
          backgroundColor: active ? withAlpha(colors.primary, 0.17) : 'transparent',
          borderColor: focused ? colors.focus : active ? withAlpha(colors.primary, 0.5) : 'transparent',
        },
      ]}
    >
      {active ? (
        <View style={[styles.activeBar, { backgroundColor: colors.accent, borderRadius: radii.pill }]} />
      ) : null}
      <Pressable
        testID={`channel-item-${channel.number}`}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`${channel.number} ${channel.name}`}
        hasTVPreferredFocus={preferFocus}
        onPress={onPress}
        onLongPress={onLongPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Text
          variant="caption"
          color={active ? 'primaryText' : 'textMuted'}
          style={styles.number}
          numberOfLines={1}
        >
          {channel.number}
        </Text>
        <ChannelLogo channel={channel} size={40} />
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.name}>
              {channel.name}
            </Text>
            {channel.healthStatus === 'offline' ? (
              <Ionicons name="cloud-offline-outline" size={14} color={colors.warning} />
            ) : null}
          </View>
          <Text
            variant="caption"
            color={active ? 'primaryText' : 'textMuted'}
            numberOfLines={1}
            style={active ? { fontWeight: '700' } : undefined}
          >
            {active ? `● ${t('live.onAir')} · ${secondary}` : secondary}
          </Text>
        </View>
      </Pressable>
      <Pressable
        testID={`channel-favorite-${channel.number}`}
        accessibilityRole="button"
        accessibilityLabel={channel.isFavorite ? t('live.favoriteRemove') : t('live.favoriteAdd')}
        accessibilityState={{ selected: channel.isFavorite, disabled: favoriteBusy }}
        disabled={favoriteBusy}
        hitSlop={8}
        onPress={onToggleFavorite}
        style={({ pressed, focused }) => [
          styles.favoriteButton,
          {
            borderRadius: radii.pill,
            borderColor: focused ? colors.focus : 'transparent',
            borderWidth: focused ? 2 : 1,
            backgroundColor: focused ? withAlpha(colors.focus, 0.16) : 'transparent',
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        {favoriteBusy ? (
          <ActivityIndicator size="small" color={colors.textMuted} />
        ) : (
          <Ionicons
            name={channel.isFavorite ? 'heart' : 'heart-outline'}
            size={19}
            color={channel.isFavorite ? colors.danger : colors.textMuted}
          />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, gap: 10 },
  controls: { gap: 10 },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  chipsScroll: { flexGrow: 0, flexShrink: 0, height: 40 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    minHeight: 36,
  },
  skeletonList: { gap: 10, paddingTop: 4 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  skeletonText: { flex: 1, gap: 6 },
  empty: {
    flex: 1,
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 28,
  },
  emptyIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  list: { flex: 1, minHeight: 0 },
  listContent: { paddingBottom: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: 2,
    height: CHANNEL_ROW_HEIGHT,
    marginBottom: CHANNEL_ROW_GAP,
  },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  activeBar: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3 },
  number: { minWidth: 26, textAlign: 'center' },
  info: { flex: 1, minWidth: 0, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { flexShrink: 1 },
  favoriteButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  hint: { borderTopWidth: 1, paddingTop: 8, fontSize: 11, lineHeight: 15 },
});
