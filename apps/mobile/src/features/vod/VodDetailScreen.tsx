import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { ApiError } from '@/api/client';
import { translateApiError } from '@/api/errors';
import { endPlaybackSession, startPlaybackSession, updatePlaybackSession } from '@/api/playback';
import { unlockParental } from '@/api/parental';
import type { VodDetail, VodEpisode, VodPlaybackTicket } from '@/api/types';
import { fetchVodDetail, requestVodPlayback, setVodFavorite } from '@/api/vod';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { resolveMediaUrl } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { ParentalPinModal } from './ParentalPinModal';
import { PlayerVod } from './PlayerVod';
import { useTvVodFullscreen } from './useTvVodFullscreen';

function formatAge(ageRating: number | null, effective: number): string {
  if (ageRating === 0) return 'TP';
  return `+${effective}`;
}

export function VodDetailScreen(): React.JSX.Element {
  const params = useLocalSearchParams<{ id?: string; episode?: string }>();
  const mediaId = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0] ?? '' : '';
  const initialEpisode = typeof params.episode === 'string' ? params.episode : null;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 640;
  const padding = compact ? 14 : 26;

  const detailQuery = useQuery({
    queryKey: ['vod', 'detail', mediaId],
    queryFn: () => fetchVodDetail(mediaId),
    enabled: Boolean(mediaId),
    staleTime: 15_000,
    retry: 1,
  });
  const detail = detailQuery.data;

  const [seasonNumber, setSeasonNumber] = useState<number | null>(null);
  const [ticket, setTicket] = useState<VodPlaybackTicket | null>(null);
  const [playBusy, setPlayBusy] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);
  const [pinPrompt, setPinPrompt] = useState<{ minAge: number; episodeId?: string } | null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const {
    tvFullscreen,
    handlePlaying: handleTvVodPlaying,
    toggleFullscreen,
  } = useTvVodFullscreen({ active: Boolean(ticket), resetKey: ticket?.proxyUrl ?? null });

  const sessionIdRef = useRef<string | null>(null);
  const progressRef = useRef<{ position: number; duration: number }>({ position: 0, duration: 0 });
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ticketRef = useRef<VodPlaybackTicket | null>(null);
  ticketRef.current = ticket;
  const detailRef = useRef<VodDetail | null>(null);
  detailRef.current = detail ?? null;

  const stopHeartbeat = useCallback((): void => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  }, []);

  const refreshProgress = useCallback(async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['home'] }),
      queryClient.invalidateQueries({ queryKey: ['my-list'] }),
      queryClient.invalidateQueries({ queryKey: ['vod', 'detail', mediaId] }),
      queryClient.invalidateQueries({ queryKey: ['vod', 'catalog'] }),
    ]);
  }, [mediaId, queryClient]);

  const flushProgress = useCallback(
    async (ended: boolean): Promise<void> => {
      const sessionId = sessionIdRef.current;
      if (!sessionId) return;
      sessionIdRef.current = null;
      stopHeartbeat();
      const { position, duration } = progressRef.current;
      try {
        if (ended) {
          await endPlaybackSession(sessionId, {
            positionSeconds: duration > 0 ? duration : position,
            ...(duration > 0 ? { durationSeconds: duration } : {}),
          });
        } else {
          await updatePlaybackSession(sessionId, {
            positionSeconds: position,
            durationSeconds: duration > 0 ? duration : undefined,
          });
        }
      } catch {
        // el progreso es best-effort
      }
      await refreshProgress();
    },
    [refreshProgress, stopHeartbeat],
  );

  useEffect(
    () => () => {
      stopHeartbeat();
      const sessionId = sessionIdRef.current;
      sessionIdRef.current = null;
      if (sessionId) {
        const { position, duration } = progressRef.current;
        void updatePlaybackSession(sessionId, {
          positionSeconds: position,
          durationSeconds: duration > 0 ? duration : undefined,
        }).catch(() => undefined);
      }
    },
    [stopHeartbeat],
  );

  const beginSession = useCallback(
    async (media: VodDetail, nextTicket: VodPlaybackTicket): Promise<void> => {
      const episode = media.seasons.flatMap((season) => season.episodes).find((item) => item.id === nextTicket.episodeId);
      const minutes = media.kind === 'series' ? episode?.runtimeMinutes ?? null : media.runtimeMinutes;
      const fallbackDuration = minutes && minutes > 0 ? minutes * 60 : 0;
      progressRef.current = { position: nextTicket.positionSeconds, duration: fallbackDuration };
      stopHeartbeat();
      sessionIdRef.current = null;
      try {
        const session = await startPlaybackSession({
          mediaId: media.id,
          episodeId: nextTicket.episodeId ?? undefined,
          positionSeconds: nextTicket.positionSeconds,
          durationSeconds: fallbackDuration > 0 ? fallbackDuration : undefined,
        });
        sessionIdRef.current = session.id;
        progressRef.current = {
          position: session.positionSeconds,
          duration: session.durationSeconds || fallbackDuration,
        };
        heartbeatRef.current = setInterval(() => {
          const sid = sessionIdRef.current;
          if (!sid) return;
          const { position, duration } = progressRef.current;
          if (duration <= 0) return;
          void updatePlaybackSession(sid, { positionSeconds: position, durationSeconds: duration }).catch(() => undefined);
        }, 20_000);
      } catch {
        sessionIdRef.current = null;
      }
    },
    [stopHeartbeat],
  );

  const requestTicket = useCallback(
    async (episodeId?: string, parentalUnlockToken?: string): Promise<void> => {
      if (!mediaId || playBusy) return;
      setPlayError(null);
      setPinError(null);
      setPlayBusy(episodeId ?? 'movie');
      try {
        const nextTicket = await requestVodPlayback(mediaId, {
          ...(episodeId ? { episodeId } : {}),
          ...(parentalUnlockToken ? { parentalUnlockToken } : {}),
        });
        if (sessionIdRef.current) await flushProgress(false);
        setTicket(nextTicket);
        if (detailRef.current) await beginSession(detailRef.current, nextTicket);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'PARENTAL_PIN_REQUIRED') {
          const details = (error.details ?? {}) as { minAge?: number };
          setPinPrompt({ minAge: typeof details.minAge === 'number' ? details.minAge : 18, episodeId });
          return;
        }
        setPlayError(translateApiError(error, t));
      } finally {
        setPlayBusy(null);
      }
    },
    [beginSession, flushProgress, mediaId, playBusy, t],
  );

  const handlePinSubmit = useCallback(
    async (pin: string): Promise<void> => {
      if (!pinPrompt || pinLoading) return;
      setPinLoading(true);
      setPinError(null);
      try {
        const unlock = await unlockParental(pin, mediaId);
        const prompt = pinPrompt;
        setPinPrompt(null);
        setPinLoading(false);
        await requestTicket(prompt.episodeId, unlock.unlockToken);
      } catch (error) {
        setPinError(translateApiError(error, t));
      } finally {
        setPinLoading(false);
      }
    },
    [mediaId, pinLoading, pinPrompt, requestTicket, t],
  );

  const closePlayer = useCallback(async (): Promise<void> => {
    setTicket(null);
    setPlayError(null);
    await flushProgress(false);
  }, [flushProgress]);

  const handlePlay = useCallback(
    (episodeId?: string): void => {
      if (!detail) return;
      if (detail.kind === 'movie') {
        void requestTicket(undefined);
        return;
      }
      const availableIds = new Set(
        detail.seasons.flatMap((season) => season.episodes.filter((episode) => episode.available).map((episode) => episode.id)),
      );
      let target = episodeId;
      if (!target && initialEpisode && availableIds.has(initialEpisode)) target = initialEpisode;
      if (!target && detail.progress?.episodeId && availableIds.has(detail.progress.episodeId)) {
        target = detail.progress.episodeId;
      }
      if (!target) target = [...availableIds][0];
      if (!target) {
        setPlayError(t('vod.noEpisodes'));
        return;
      }
      void requestTicket(target);
    },
    [detail, initialEpisode, requestTicket, t],
  );

  const toggleFavorite = useCallback(async (): Promise<void> => {
    if (!detail || favoriteBusy) return;
    setFavoriteError(null);
    setFavoriteBusy(true);
    try {
      await setVodFavorite(detail.id, !detail.isFavorite);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vod', 'detail', mediaId] }),
        queryClient.invalidateQueries({ queryKey: ['vod', 'catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['home'] }),
        queryClient.invalidateQueries({ queryKey: ['my-list'] }),
      ]);
    } catch (error) {
      setFavoriteError(translateApiError(error, t));
    } finally {
      setFavoriteBusy(false);
    }
  }, [detail, favoriteBusy, mediaId, queryClient, t]);

  const effectiveSeason = useMemo(() => {
    if (!detail) return null;
    return (
      detail.seasons.find((season) => season.seasonNumber === seasonNumber) ??
      detail.seasons.find((season) =>
        season.episodes.some((episode) => episode.id === initialEpisode || episode.id === detail.progress?.episodeId),
      ) ??
      detail.seasons[0] ??
      null
    );
  }, [detail, initialEpisode, seasonNumber]);

  const errorMessage = detailQuery.error ? translateApiError(detailQuery.error, t) : null;
  const backdropUri = resolveMediaUrl(detail?.backdrop ?? detail?.poster);
  const posterUri = resolveMediaUrl(detail?.poster);

  if (detailQuery.isLoading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg, padding }]} testID="vod-detail-screen">
        <View style={{ gap: 14, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          <Skeleton height={compact ? 180 : 260} radius={radii.lg} />
          <Skeleton width={220} height={30} radius={8} />
          <Skeleton height={18} width="80%" radius={6} />
          <Skeleton height={90} radius={radii.md} />
        </View>
      </View>
    );
  }

  if (errorMessage && !detail) {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg, padding }]} testID="vod-detail-screen">
        <View style={{ gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
          <Button label={t('common.back')} icon="arrow-back-outline" variant="secondary" size="sm" onPress={() => router.back()} />
          <Banner kind="error" message={errorMessage} />
          <Button label={t('common.retry')} icon="refresh-outline" variant="secondary" onPress={() => void detailQuery.refetch()} />
        </View>
      </View>
    );
  }

  if (!detail) {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg, padding }]} testID="vod-detail-screen">
        <Banner kind="error" message={t('vod.notFound')} />
      </View>
    );
  }

  const isSeries = detail.kind === 'series';
  const mainProgress = detail.progress;
  const mainPlayLabel = mainProgress
    ? t('vod.continueWatching', { percent: Math.round(mainProgress.percentage) })
    : t('vod.watch');

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} testID="vod-detail-screen">
      <ScrollView
        contentContainerStyle={tvFullscreen ? styles.fullscreenScrollContent : { paddingBottom: 40 }}
        scrollEnabled={!tvFullscreen}
        showsVerticalScrollIndicator={!tvFullscreen}
      >
        <View
          style={[
            styles.backdropWrap,
            { height: compact ? 190 : 280, backgroundColor: withAlpha(colors.primary, 0.28) },
            tvFullscreen ? styles.hidden : null,
          ]}
        >
          {backdropUri ? (
            <Image source={{ uri: backdropUri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          ) : null}
          <LinearGradient
            colors={['rgba(4,7,16,0.15)', 'rgba(4,7,16,0.5)', colors.bg]}
            locations={[0, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
          <Pressable
            testID="vod-detail-back"
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
            style={[styles.backButton, { backgroundColor: 'rgba(5,8,18,0.65)', borderColor: 'rgba(255,255,255,0.22)' }]}
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        <View
          style={[
            styles.content,
            tvFullscreen
              ? styles.fullscreenContent
              : { paddingHorizontal: padding, marginTop: compact ? -40 : -70, gap: compact ? 16 : 20 },
          ]}
        >
          <View style={[styles.topRow, tvFullscreen ? styles.hidden : null]}>
            {posterUri && !compact ? (
              <Image
                source={{ uri: posterUri }}
                style={[styles.poster, { borderRadius: radii.lg, borderColor: colors.border, backgroundColor: colors.surface2 }]}
                contentFit="cover"
                transition={200}
              />
            ) : null}
            <View style={styles.infoCol}>
              <Text variant="h1" testID="vod-detail-title">
                {detail.title}
              </Text>
              {detail.originalTitle && detail.originalTitle !== detail.title ? (
                <Text variant="caption" color="textMuted">
                  {detail.originalTitle}
                </Text>
              ) : null}

              <View style={styles.metaRow}>
                {detail.year ? (
                  <Text variant="caption" color="textMuted">
                    {detail.year}
                  </Text>
                ) : null}
                <Text variant="caption" color="textMuted">
                  {isSeries
                    ? t('vod.seasonsCount', { count: detail.seasons.length })
                    : detail.runtimeMinutes
                      ? t('vod.minutes', { minutes: detail.runtimeMinutes })
                      : t('vod.movieBadge')}
                </Text>
                <View style={[styles.ageChip, { backgroundColor: colors.surface2, borderColor: colors.border, borderRadius: radii.sm }]}>
                  <Text variant="caption" color="textMuted">
                    {formatAge(detail.ageRating, detail.effectiveAgeRating)}
                  </Text>
                </View>
                {detail.genres.map((genre) => (
                  <View
                    key={genre}
                    style={[styles.genreChip, { backgroundColor: withAlpha(colors.primary, 0.16), borderRadius: radii.pill }]}
                  >
                    <Text variant="caption" color="primaryText">
                      {genre}
                    </Text>
                  </View>
                ))}
              </View>

              {detail.parentalLocked ? (
                <View
                  style={[
                    styles.lockedNotice,
                    { backgroundColor: withAlpha(colors.warning, 0.13), borderColor: withAlpha(colors.warning, 0.45), borderRadius: radii.md },
                  ]}
                >
                  <Ionicons name="lock-closed-outline" size={16} color={colors.warning} />
                  <Text variant="caption" style={{ color: colors.warning, flex: 1 }}>
                    {t('vod.parentalLocked')}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                <Button
                  testID="vod-detail-play"
                  label={mainPlayLabel}
                  icon="play"
                  loading={playBusy !== null}
                  disabled={playBusy !== null}
                  onPress={() => handlePlay()}
                />
                <Button
                  testID="vod-detail-favorite"
                  label={detail.isFavorite ? t('vod.favoriteRemove') : t('vod.favoriteAdd')}
                  icon={detail.isFavorite ? 'bookmark' : 'bookmark-outline'}
                  variant="secondary"
                  loading={favoriteBusy}
                  onPress={() => void toggleFavorite()}
                />
                {detail.trailerUrl && /^https?:\/\//i.test(detail.trailerUrl) ? (
                  <Button
                    testID="vod-detail-trailer"
                    label={t('vod.trailer')}
                    icon="logo-youtube"
                    variant="ghost"
                    onPress={() => void Linking.openURL(detail.trailerUrl as string).catch(() => undefined)}
                  />
                ) : null}
              </View>
              {favoriteError ? <Banner kind="error" message={favoriteError} /> : null}
            </View>
          </View>

          {playError ? <Banner kind="error" message={playError} /> : null}

          {ticket ? (
            <View
              testID="vod-player-section"
              style={[
                styles.playerSection,
                tvFullscreen
                  ? styles.fullscreenPlayerSection
                  : { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <View style={[styles.playerHeader, tvFullscreen ? styles.hidden : null]}>
                <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                  {ticket.title}
                </Text>
                <Pressable
                  testID="vod-player-close"
                  accessibilityRole="button"
                  accessibilityLabel={t('vod.closePlayer')}
                  onPress={() => void closePlayer()}
                  style={[styles.closeButton, { borderColor: colors.border, backgroundColor: colors.surface2, borderRadius: radii.pill }]}
                >
                  <Ionicons name="close" size={18} color={colors.text} />
                </Pressable>
              </View>
              <View
                style={[
                  styles.playerFrame,
                  tvFullscreen
                    ? styles.fullscreenPlayerFrame
                    : { borderColor: colors.border, borderRadius: radii.md, aspectRatio: 16 / 9 },
                ]}
              >
                <PlayerVod
                  key={ticket.proxyUrl}
                  src={ticket.proxyUrl}
                  format={ticket.format}
                  title={ticket.title}
                  startPosition={ticket.positionSeconds}
                  subtitles={ticket.subtitles}
                  audioTracks={ticket.audioTracks}
                  onPlaying={handleTvVodPlaying}
                  fullscreen={Platform.isTV ? tvFullscreen : undefined}
                  onToggleFullscreen={Platform.isTV ? toggleFullscreen : undefined}
                  onProgress={(positionSeconds, durationSeconds) => {
                    progressRef.current = {
                      position: positionSeconds,
                      duration: durationSeconds > 0 ? durationSeconds : progressRef.current.duration,
                    };
                  }}
                  onEnded={(positionSeconds, durationSeconds) => {
                    progressRef.current = {
                      position: durationSeconds > 0 ? durationSeconds : positionSeconds,
                      duration: durationSeconds > 0 ? durationSeconds : progressRef.current.duration,
                    };
                    void flushProgress(true);
                  }}
                  onError={() => setPlayError(t('vod.playbackError'))}
                />
              </View>
            </View>
          ) : null}

          <View style={[styles.section, tvFullscreen ? styles.hidden : null]}>
            <Text variant="h3">{t('vod.overview')}</Text>
            <Text variant="body" color={detail.overview ? 'text' : 'textMuted'}>
              {detail.overview || t('program.noDescription')}
            </Text>
          </View>

          {detail.cast.length > 0 || detail.director.length > 0 ? (
            <View style={[styles.creditsRow, tvFullscreen ? styles.hidden : null]}>
              {detail.director.length > 0 ? (
                <View style={styles.creditBlock}>
                  <Text variant="label" color="textMuted" style={{ textTransform: 'uppercase' }}>
                    {t('vod.director')}
                  </Text>
                  <Text variant="body">{detail.director.join(', ')}</Text>
                </View>
              ) : null}
              {detail.cast.length > 0 ? (
                <View style={styles.creditBlock}>
                  <Text variant="label" color="textMuted" style={{ textTransform: 'uppercase' }}>
                    {t('vod.cast')}
                  </Text>
                  <Text variant="body">{detail.cast.join(', ')}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {isSeries ? (
            <View style={[styles.section, tvFullscreen ? styles.hidden : null]}>
              <Text variant="h3">{t('vod.seasons')}</Text>
              {detail.seasons.length === 0 ? (
                <Text variant="body" color="textMuted">
                  {t('vod.noEpisodes')}
                </Text>
              ) : (
                <>
                  {detail.seasons.length > 1 ? (
                    <View style={styles.seasonChips}>
                      {detail.seasons.map((season) => {
                        const active = effectiveSeason?.seasonNumber === season.seasonNumber;
                        return (
                          <Pressable
                            key={season.seasonNumber}
                            testID={`vod-season-${season.seasonNumber}`}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => setSeasonNumber(season.seasonNumber)}
                            style={({ pressed, focused }) => [
                              styles.seasonChip,
                              {
                                borderRadius: radii.pill,
                                borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
                                borderWidth: focused ? 2 : 1,
                                backgroundColor: active ? colors.primary : colors.surface,
                                opacity: pressed ? 0.85 : 1,
                              },
                            ]}
                          >
                            <Text variant="caption" style={{ color: active ? colors.onPrimary : colors.text, fontWeight: '700' }}>
                              {t('vod.seasonNumber', { number: season.seasonNumber })}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}

                  <View style={{ gap: 10 }}>
                    {(effectiveSeason?.episodes ?? []).map((episode) => (
                      <EpisodeRow
                        key={episode.id}
                        episode={episode}
                        busy={playBusy === episode.id}
                        disabled={playBusy !== null}
                        active={ticket?.episodeId === episode.id}
                        onPlay={() => handlePlay(episode.id)}
                      />
                    ))}
                  </View>
                </>
              )}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <ParentalPinModal
        visible={pinPrompt !== null}
        title={detail.title}
        minAge={pinPrompt?.minAge ?? 18}
        loading={pinLoading}
        error={pinError}
        onSubmit={(pin) => void handlePinSubmit(pin)}
        onClose={() => {
          if (!pinLoading) {
            setPinPrompt(null);
            setPinError(null);
          }
        }}
      />
    </View>
  );
}

interface EpisodeRowProps {
  episode: VodEpisode;
  busy: boolean;
  disabled: boolean;
  active: boolean;
  onPlay: () => void;
}

function EpisodeRow({ episode, busy, disabled, active, onPlay }: EpisodeRowProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const stillUri = resolveMediaUrl(episode.still);
  return (
    <Pressable
      testID={`vod-episode-${episode.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled: disabled || !episode.available }}
      disabled={disabled || !episode.available}
      onPress={onPlay}
      style={({ pressed, focused }) => [
        styles.episodeRow,
        {
          borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
          borderWidth: focused ? 2 : 1,
          backgroundColor: focused
            ? withAlpha(colors.focus, 0.12)
            : active
              ? withAlpha(colors.primary, 0.1)
              : colors.surface,
          borderRadius: radii.md,
          opacity: episode.available ? (pressed ? 0.85 : 1) : 0.6,
        },
      ]}
    >
      <View style={[styles.episodeStill, { backgroundColor: colors.surface2, borderRadius: radii.sm }]}>
        {stillUri ? (
          <Image source={{ uri: stillUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Ionicons name="play-circle-outline" size={26} color={colors.textMuted} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {t('vod.episodeNumber', { number: episode.episodeNumber })} · {episode.title}
        </Text>
        {episode.overview ? (
          <Text variant="caption" color="textMuted" numberOfLines={2}>
            {episode.overview}
          </Text>
        ) : null}
        <Text variant="caption" color="textMuted">
          {episode.runtimeMinutes ? `${episode.runtimeMinutes} min` : ''}
          {episode.available ? '' : ` · ${t('vod.episodeUnavailable')}`}
        </Text>
        {episode.progress && episode.progress.positionSeconds > 0 ? (
          <View style={[styles.episodeProgressTrack, { backgroundColor: colors.surface2, borderRadius: radii.pill }]}>
            <View
              style={[
                styles.episodeProgressFill,
                { width: `${Math.min(100, episode.progress.percentage)}%`, backgroundColor: colors.accent, borderRadius: radii.pill },
              ]}
            />
          </View>
        ) : null}
      </View>
      <Button
        testID={`vod-episode-play-${episode.id}`}
        label={episode.progress ? t('vod.continue') : t('vod.watch')}
        icon="play"
        size="sm"
        variant={active ? 'primary' : 'secondary'}
        loading={busy}
        disabled={disabled || !episode.available}
        onPress={onPlay}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hidden: { display: 'none' },
  fullscreenScrollContent: { flexGrow: 1, paddingBottom: 0 },
  fullscreenContent: { flex: 1, width: '100%', maxWidth: '100%', alignSelf: 'stretch', paddingHorizontal: 0, marginTop: 0, gap: 0 },
  fullscreenPlayerSection: {
    flex: 1,
    width: '100%',
    padding: 0,
    gap: 0,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: '#000000',
  },
  fullscreenPlayerFrame: {
    flex: 1,
    width: '100%',
    aspectRatio: undefined,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: '#000000',
  },
  backdropWrap: { width: '100%', overflow: 'hidden', position: 'relative' },
  backButton: {
    position: 'absolute',
    top: 14,
    left: 14,
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  content: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
  topRow: { flexDirection: 'row', gap: 18, alignItems: 'flex-end' },
  poster: { width: 150, height: 222, borderWidth: 1 },
  infoCol: { flex: 1, minWidth: 0, gap: 9 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  ageChip: { paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  genreChip: { paddingHorizontal: 9, paddingVertical: 3 },
  lockedNotice: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  playerSection: { borderWidth: 1, padding: 12, gap: 10 },
  playerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  closeButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  playerFrame: { width: '100%', overflow: 'hidden', borderWidth: 1, backgroundColor: '#000000' },
  section: { gap: 8 },
  creditsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  creditBlock: { flex: 1, minWidth: 200, gap: 3 },
  seasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  seasonChip: { paddingHorizontal: 13, paddingVertical: 7, borderWidth: 1 },
  episodeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 10 },
  episodeStill: { width: 112, height: 64, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  episodeProgressTrack: { height: 4, width: '100%', overflow: 'hidden', marginTop: 3 },
  episodeProgressFill: { height: 4 },
});
