import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import type { VodCard as VodCardType } from '@/api/types';
import { fetchHome, setVodFavorite } from '@/api/vod';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { VodCard } from '@/features/vod/VodCard';
import { resolveMediaUrl } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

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

  const homeQuery = useQuery({
    queryKey: ['home'],
    queryFn: fetchHome,
    staleTime: 30_000,
    retry: 1,
  });
  const [heroIndex, setHeroIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const heroList = homeQuery.data?.hero ?? [];
  const hero = heroList[heroIndex] ?? heroList[0] ?? null;
  const rows = homeQuery.data?.rows ?? [];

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

  const retry = (): void => {
    void homeQuery.refetch();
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

          {rows.length === 0 ? (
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
          ) : (
            rows.map((row) => {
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
                        style={styles.rowLink}
                      >
                        <Text variant="caption" color="primaryText">
                          {t('home.seeAll')}
                        </Text>
                        <Ionicons name="chevron-forward" size={14} color={colors.primaryText} />
                      </Pressable>
                    ) : null}
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.rowContent}
                  >
                    {items.map((item) => (
                      <VodCard
                        key={`${row.id}-${item.id}-${item.progress?.episodeId ?? ''}`}
                        item={item}
                        width={cardWidth}
                        onOpen={() => openMedia(item, item.kind === 'series' ? item.progress?.episodeId ?? null : null)}
                        onToggleFavorite={() => void toggleFavorite(item)}
                        favoriteBusy={favoriteBusyId === item.id}
                      />
                    ))}
                  </ScrollView>
                </View>
              );
            })
          )}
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
  rowLink: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  rowContent: { gap: 12, paddingRight: 12, paddingBottom: 4 },
  rowSkeleton: { flexDirection: 'row', gap: 12 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28, borderWidth: 1, borderStyle: 'dashed' },
});
