import { Ionicons } from '@expo/vector-icons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { ThemeColors } from '@josetev/contracts';
import { fetchEpgGrid, searchEpg } from '@/api/epg';
import { translateApiError } from '@/api/errors';
import type { EpgGridChannel, EpgProgramSummary, EpgSearchItem } from '@/api/types';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { ChannelLogo } from '@/features/live/ChannelLogo';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { ProgramDetailModal } from './ProgramDetailModal';

const HOUR_HEIGHT = 64;
const GUTTER_WIDTH = 58;
const CHANNEL_WIDTH = 200;
const HEADER_HEIGHT = 64;
const TIMELINE_HEIGHT = 24 * HOUR_HEIGHT;
const MIN_BLOCK_HEIGHT = 30;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const TINTS = ['primary', 'accent', 'success', 'warning', 'danger', 'focus'] as const;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0);
  date.setDate(date.getDate() + days);
  return toLocalDateString(date);
}

function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0);
}

function formatDateLabel(dateStr: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(parseLocalDate(dateStr));
  } catch {
    return dateStr;
  }
}

function formatTime(iso: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    const date = new Date(iso);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function categoryTint(category: string | null | undefined, colors: ThemeColors): string {
  if (!category) return colors.primary;
  let hash = 0;
  for (let index = 0; index < category.length; index += 1) {
    hash = (hash * 31 + category.charCodeAt(index)) >>> 0;
  }
  const key = TINTS[hash % TINTS.length] ?? 'primary';
  return colors[key] ?? colors.primary;
}

interface SelectedProgram {
  program: EpgProgramSummary;
  channelName: string;
}

interface ProgramBlockProps {
  program: EpgProgramSummary;
  dayStartMs: number;
  now: number;
  onPress: () => void;
}

function ProgramBlock({ program, dayStartMs, now, onPress }: ProgramBlockProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t, language } = useI18n();
  const start = new Date(program.startAt).getTime();
  const end = new Date(program.endAt).getTime();
  const top = Math.max(0, ((start - dayStartMs) / 3_600_000) * HOUR_HEIGHT);
  const bottom = Math.min(TIMELINE_HEIGHT, ((end - dayStartMs) / 3_600_000) * HOUR_HEIGHT);
  const height = Math.max(MIN_BLOCK_HEIGHT, bottom - top - 3);
  const live = start <= now && end > now;
  const past = end <= now;
  const catchup = Boolean(program.catchupAvailable) && past;
  const progress = live && end > start ? Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)) : 0;
  const tint = categoryTint(program.category, colors);
  const titleLines = Math.max(1, Math.floor((height - 8) / 17));
  const showTime = height >= 46;

  return (
    <Pressable
      testID={`program-block-${program.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${formatTime(program.startAt, language)} ${program.title}`}
      accessibilityHint={catchup ? t('program.catchupAvailableHint') : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.block,
        {
          top,
          height,
          backgroundColor: withAlpha(tint, live ? 0.28 : past ? 0.13 : 0.18),
          borderColor: live ? colors.primary : withAlpha(tint, 0.5),
          borderRadius: radii.sm,
          opacity: past && !catchup ? 0.78 : pressed ? 0.82 : 1,
        },
      ]}
    >
      <View style={styles.blockTitleRow}>
        <Text variant="bodyStrong" numberOfLines={titleLines} style={{ fontSize: 12.5, lineHeight: 16 }}>
          {program.title}
        </Text>
        {catchup ? (
          <Ionicons name="time-outline" size={13} color={colors.accent} style={styles.catchupIcon} />
        ) : null}
      </View>
      {showTime ? (
        <Text variant="caption" color="textMuted" numberOfLines={1} style={{ fontSize: 11 }}>
          {formatTime(program.startAt, language)} – {formatTime(program.endAt, language)}
          {program.category ? ` · ${program.category}` : ''}
        </Text>
      ) : null}
      {live ? (
        <View style={[styles.progressTrack, { backgroundColor: colors.surface2 }]}>
          <View style={[styles.progressFill, { width: `${progress}%`, backgroundColor: colors.accent }]} />
        </View>
      ) : null}
    </Pressable>
  );
}

interface ChannelHeaderProps {
  channel: EpgGridChannel;
}

function ChannelHeader({ channel }: ChannelHeaderProps): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View
      style={[
        styles.column,
        styles.channelHeader,
        {
          width: CHANNEL_WIDTH,
          height: HEADER_HEIGHT,
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          borderRightColor: colors.border,
        },
      ]}
    >
      <ChannelLogo channel={channel} size={34} />
      <View style={styles.channelHeaderText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {channel.name}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          Nº {channel.number}
          {channel.hasCatchup ? ` · ${t('guide.catchup')}` : ''}
        </Text>
      </View>
    </View>
  );
}

interface ChannelTimelineProps {
  channel: EpgGridChannel;
  dayStartMs: number;
  now: number;
  nowTop: number | null;
  onSelect: (program: EpgProgramSummary, channelName: string) => void;
}

function ChannelTimeline({
  channel,
  dayStartMs,
  now,
  nowTop,
  onSelect,
}: ChannelTimelineProps): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();

  return (
    <View
      style={[
        styles.column,
        {
          width: CHANNEL_WIDTH,
          height: TIMELINE_HEIGHT,
          position: 'relative',
          borderRightColor: colors.border,
        },
      ]}
    >
      {HOURS.map((hour) => (
        <View
          key={hour}
          pointerEvents="none"
          style={[
            styles.hourLine,
            { top: hour * HOUR_HEIGHT, backgroundColor: colors.border },
          ]}
        />
      ))}

      {nowTop !== null ? (
        <View pointerEvents="none" style={[styles.nowLine, { top: nowTop }]}>
          <View style={[styles.nowDot, { backgroundColor: colors.danger }]} />
          <View style={[styles.nowBar, { backgroundColor: colors.danger }]} />
        </View>
      ) : null}

      {channel.programs.length === 0 ? (
        <View style={styles.emptyColumn} pointerEvents="none">
          <Ionicons name="calendar-clear-outline" size={24} color={colors.textMuted} />
          <Text variant="caption" color="textMuted" align="center">
            {t('guide.noPrograms')}
          </Text>
          <Text variant="caption" color="textMuted" align="center" style={{ fontSize: 10.5 }}>
            {t('guide.noProgramsHint')}
          </Text>
        </View>
      ) : (
        channel.programs.map((program) => (
          <ProgramBlock
            key={program.id}
            program={program}
            dayStartMs={dayStartMs}
            now={now}
            onPress={() => onSelect(program, channel.name)}
          />
        ))
      )}
    </View>
  );
}

interface SearchResultCardProps {
  item: EpgSearchItem;
  onPress: () => void;
}

function SearchResultCard({ item, onPress }: SearchResultCardProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t, language } = useI18n();
  const { program, channel } = item;

  return (
    <Pressable
      testID={`epg-search-result-${program.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${program.title} · ${channel.name}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.resultCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <ChannelLogo channel={channel} size={40} />
      <View style={styles.resultText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {program.title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {formatTime(program.startAt, language)} – {formatTime(program.endAt, language)} · Nº {channel.number}{' '}
          {channel.name}
          {program.category ? ` · ${program.category}` : ''}
        </Text>
      </View>
      {program.catchupAvailable ? (
        <View
          accessibilityLabel={t('guide.catchup')}
          style={[styles.catchupBadge, { backgroundColor: withAlpha(colors.accent, 0.15), borderRadius: radii.pill }]}
        >
          <Ionicons name="time-outline" size={16} color={colors.accent} />
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      )}
    </Pressable>
  );
}

export function GuideScreen(): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t, language } = useI18n();

  const [date, setDate] = useState(() => toLocalDateString(new Date()));
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);
  const [selected, setSelected] = useState<SelectedProgram | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [timelineContentHeight, setTimelineContentHeight] = useState(0);
  const [timelineViewportHeight, setTimelineViewportHeight] = useState(0);
  const [gridViewportHeight, setGridViewportHeight] = useState(0);
  const tzOffset = useMemo(() => new Date().getTimezoneOffset(), []);

  const verticalRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const today = toLocalDateString(new Date());
  const gridQuery = useQuery({
    queryKey: ['epg', 'grid', date, tzOffset],
    queryFn: () => fetchEpgGrid({ date, tzOffset }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });
  const searchActive = debouncedSearch.length >= 2;
  const searchQuery = useQuery({
    queryKey: ['epg', 'search', debouncedSearch, date, tzOffset],
    queryFn: () => searchEpg(debouncedSearch, { date, tzOffset }),
    enabled: searchActive,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const grid = gridQuery.data;
  const channels = grid?.channels ?? [];
  const gridWidth = GUTTER_WIDTH + channels.length * CHANNEL_WIDTH;
  const dayStartMs = grid ? new Date(grid.startAt).getTime() : 0;
  const isToday = grid?.date === today;
  const nowTop = isToday ? ((now - dayStartMs) / 3_600_000) * HOUR_HEIGHT : null;
  const gridError = gridQuery.error ? translateApiError(gridQuery.error, t) : null;
  const searchError = searchQuery.error ? translateApiError(searchQuery.error, t) : null;
  const showGridLoading = gridQuery.isLoading && !grid;
  const searchLoading = searchQuery.isLoading || (searchQuery.isFetching && !searchQuery.data);

  const handleSelect = useCallback((program: EpgProgramSummary, channelName: string): void => {
    setSelected({ program, channelName });
  }, []);

  // Auto-scroll a la hora actual al cargar la cuadrícula, al cambiar de día y al salir de búsqueda.
  const guideGridKey = grid ? `${grid.date}:${grid.startAt}:${channels.length}` : '';
  useEffect(() => {
    if (searchActive || !grid || grid.date !== date || timelineContentHeight <= 0) return;
    const timer = setTimeout(() => {
      const nowMs = Date.now();
      const startMs = new Date(grid.startAt).getTime();
      const isTodayNow = grid.date === toLocalDateString(new Date(nowMs));
      const rawY = isTodayNow
        ? ((nowMs - startMs) / 3_600_000) * HOUR_HEIGHT - HOUR_HEIGHT / 2
        : 0;
      const maxY = Math.max(0, timelineContentHeight - Math.max(1, timelineViewportHeight));
      verticalRef.current?.scrollTo({
        y: Math.min(maxY, Math.max(0, rawY)),
        animated: false,
      });
    }, 80);
    return () => clearTimeout(timer);
  }, [date, guideGridKey, searchActive, timelineContentHeight, timelineViewportHeight]);

  const changeDate = useCallback((days: number): void => {
    setDate((current) => addDays(current, days));
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} testID="guide-screen">
      <View style={[styles.page, { padding: 18, gap: 14 }]}>
        <View style={styles.pageHeader}>
          <Text variant="h1">{t('guide.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('guide.subtitle')}
          </Text>
        </View>

        <View style={styles.controls}>
          <View
            style={[
              styles.dateNav,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
            ]}
          >
            <Pressable
              testID="guide-prev-day"
              accessibilityRole="button"
              accessibilityLabel={t('guide.prevDay')}
              onPress={() => changeDate(-1)}
              style={styles.dateArrow}
            >
              <Ionicons name="chevron-back" size={19} color={colors.text} />
            </Pressable>
            <View style={styles.dateLabel}>
              <Ionicons name="calendar-outline" size={16} color={colors.primaryText} />
              <Text variant="bodyStrong" numberOfLines={1} style={{ textTransform: 'capitalize' }} testID="guide-date-label">
                {formatDateLabel(date, language)}
              </Text>
            </View>
            <Pressable
              testID="guide-next-day"
              accessibilityRole="button"
              accessibilityLabel={t('guide.nextDay')}
              onPress={() => changeDate(1)}
              style={styles.dateArrow}
            >
              <Ionicons name="chevron-forward" size={19} color={colors.text} />
            </Pressable>
            <Button
              testID="guide-today"
              label={t('guide.today')}
              size="sm"
              variant={date === today ? 'secondary' : 'primary'}
              disabled={date === today}
              onPress={() => setDate(today)}
              style={{ marginRight: 6 }}
            />
          </View>

          <TextField
            testID="guide-search-input"
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder={t('guide.searchPlaceholder')}
            accessibilityLabel={t('guide.searchPlaceholder')}
            leftIcon="search-outline"
            containerStyle={styles.searchField}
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

        {searchActive ? (
          <ScrollView
            style={styles.resultsScroll}
            contentContainerStyle={styles.resultsContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.resultsHeader}>
              <Text variant="h3">{t('guide.searchTitle', { query: debouncedSearch })}</Text>
              {searchQuery.data ? (
                <Text variant="caption" color="textMuted">
                  {t('guide.resultsCount', { count: searchQuery.data.length })}
                </Text>
              ) : null}
            </View>

            {searchLoading ? (
              <View style={styles.resultsList}>
                {[0, 1, 2, 3].map((index) => (
                  <Skeleton key={index} height={66} radius={radii.md} />
                ))}
              </View>
            ) : searchError ? (
              <View style={styles.gap}>
                <Banner kind="error" message={searchError} />
                <Button
                  label={t('common.retry')}
                  icon="refresh-outline"
                  variant="secondary"
                  size="sm"
                  onPress={() => void searchQuery.refetch()}
                />
              </View>
            ) : (searchQuery.data ?? []).length === 0 ? (
              <View
                style={[
                  styles.emptyState,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
                ]}
                testID="guide-search-empty"
              >
                <Ionicons name="search-outline" size={28} color={colors.textMuted} />
                <Text variant="bodyStrong">{t('guide.noResults')}</Text>
                <Text variant="caption" color="textMuted" align="center">
                  {t('guide.noResultsHint')}
                </Text>
              </View>
            ) : (
              <View style={styles.resultsList} testID="guide-search-results">
                {(searchQuery.data ?? []).map((item) => (
                  <SearchResultCard
                    key={item.program.id}
                    item={item}
                    onPress={() => handleSelect(item.program, item.channel.name)}
                  />
                ))}
              </View>
            )}
          </ScrollView>
        ) : showGridLoading ? (
          <View
            style={[
              styles.gridFrame,
              { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg, padding: 14, gap: 12 },
            ]}
          >
            <View style={styles.skeletonRow}>
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} width={index === 0 ? 48 : CHANNEL_WIDTH - 20} height={HEADER_HEIGHT - 14} radius={radii.sm} />
              ))}
            </View>
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} height={54} radius={radii.sm} />
            ))}
          </View>
        ) : gridError && !grid ? (
          <View style={styles.gap}>
            <Banner kind="error" message={gridError} />
            <Button
              testID="guide-retry"
              label={t('common.retry')}
              icon="refresh-outline"
              variant="secondary"
              size="sm"
              onPress={() => void gridQuery.refetch()}
            />
          </View>
        ) : channels.length === 0 ? (
          <View
            style={[
              styles.emptyState,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
            ]}
            testID="guide-empty"
          >
            <Ionicons name="calendar-outline" size={30} color={colors.textMuted} />
            <Text variant="bodyStrong">{t('guide.noChannels')}</Text>
            <Text variant="caption" color="textMuted" align="center">
              {t('guide.noChannelsHint')}
            </Text>
          </View>
        ) : (
          <View style={styles.gridArea}>
            {grid?.truncated ? (
              <Banner
                kind="info"
                message={t('guide.truncated', {
                  shown: channels.length,
                  total: grid.totalChannels ?? channels.length,
                })}
              />
            ) : null}
            <View
              style={[
                styles.gridFrame,
                { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
              ]}
              testID="guide-grid"
            >
              {gridError ? (
                <View style={{ padding: 10 }}>
                  <Banner kind="error" message={gridError} />
                </View>
              ) : null}
              <View
                style={styles.timelineShell}
                onLayout={(event) => setGridViewportHeight(event.nativeEvent.layout.height)}
              >
                <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
                  <View
                    style={{
                      width: gridWidth,
                      height: gridViewportHeight > 0 ? gridViewportHeight : undefined,
                    }}
                  >
                    <View style={[styles.gridRow, { backgroundColor: colors.surface }]}>
                      <View
                        style={[
                          styles.gutterHeader,
                          {
                            width: GUTTER_WIDTH,
                            height: HEADER_HEIGHT,
                            backgroundColor: colors.surface,
                            borderBottomColor: colors.border,
                            borderRightColor: colors.border,
                          },
                        ]}
                      />
                      {channels.map((channel) => (
                        <ChannelHeader key={channel.id} channel={channel} />
                      ))}
                    </View>
                    <ScrollView
                      ref={verticalRef}
                      style={{ height: Math.max(120, gridViewportHeight - HEADER_HEIGHT) }}
                      contentContainerStyle={{ paddingBottom: 10 }}
                      showsVerticalScrollIndicator
                      nestedScrollEnabled
                      onLayout={(event) => setTimelineViewportHeight(event.nativeEvent.layout.height)}
                      onContentSizeChange={(_, height) => setTimelineContentHeight(height)}
                    >
                      <View style={styles.gridRow}>
                        <View
                          style={[
                            styles.gutterTimeline,
                            {
                              width: GUTTER_WIDTH,
                              height: TIMELINE_HEIGHT,
                              borderRightColor: colors.border,
                            },
                          ]}
                        >
                          {HOURS.map((hour) => (
                            <Text
                              key={hour}
                              variant="caption"
                              color="textMuted"
                              style={[styles.hourLabel, { top: hour * HOUR_HEIGHT - 8 }]}
                            >
                              {pad(hour)}:00
                            </Text>
                          ))}
                        </View>

                        {channels.map((channel) => (
                          <ChannelTimeline
                            key={channel.id}
                            channel={channel}
                            dayStartMs={dayStartMs}
                            now={now}
                            nowTop={nowTop}
                            onSelect={handleSelect}
                          />
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                </ScrollView>
              </View>
            </View>
          </View>
        )}
      </View>

      <ProgramDetailModal
        programId={selected?.program.id ?? null}
        initialProgram={selected?.program ?? null}
        initialChannelName={selected?.channelName ?? null}
        onClose={() => setSelected(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%' },
  page: { flex: 1, width: '100%', maxWidth: 1280, alignSelf: 'center' },
  pageHeader: { gap: 4 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  dateNav: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, overflow: 'hidden' },
  dateArrow: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  dateLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 150, paddingHorizontal: 4 },
  searchField: { flex: 1, minWidth: 220, maxWidth: 420 },
  resultsScroll: { flex: 1 },
  resultsContent: { gap: 12, paddingBottom: 16 },
  resultsHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  resultsList: { gap: 9 },
  resultCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 12 },
  resultText: { flex: 1, minWidth: 0, gap: 2 },
  catchupBadge: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  gap: { gap: 10 },
  gridArea: { flex: 1, minHeight: 0, gap: 10 },
  gridFrame: { flex: 1, minHeight: 240, borderWidth: 1, overflow: 'hidden' },
  timelineShell: { flex: 1, minHeight: 0 },
  verticalScroll: { flex: 1 },
  gridRow: { flexDirection: 'row' },
  skeletonRow: { flexDirection: 'row', gap: 10 },
  gutter: {},
  gutterHeader: { borderBottomWidth: 1, borderRightWidth: 1 },
  gutterTimeline: { borderRightWidth: 1, position: 'relative' },
  hourLabel: { position: 'absolute', right: 8, fontSize: 11 },
  column: { borderRightWidth: 1 },
  channelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
  },
  channelHeaderText: { flex: 1, minWidth: 0, gap: 1 },
  hourLine: { position: 'absolute', left: 0, right: 0, height: 1, opacity: 0.35 },
  nowLine: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', zIndex: 5 },
  nowDot: { width: 8, height: 8, borderRadius: 4, marginLeft: -3 },
  nowBar: { flex: 1, height: 2 },
  emptyColumn: {
    position: 'absolute',
    top: 20,
    left: 12,
    right: 12,
    alignItems: 'center',
    gap: 6,
    padding: 14,
    opacity: 0.9,
  },
  block: {
    position: 'absolute',
    left: 4,
    right: 4,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 5,
    overflow: 'hidden',
  },
  blockTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  catchupIcon: { marginTop: 1 },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
  progressFill: { height: 3 },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 30,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
});
