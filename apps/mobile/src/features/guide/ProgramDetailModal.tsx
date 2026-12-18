import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { createCatchupTicket, fetchProgramDetail } from '@/api/epg';
import { translateApiError } from '@/api/errors';
import type { CatchupTicket, EpgProgramSummary } from '@/api/types';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ChannelLogo } from '@/features/live/ChannelLogo';
import { LivePlayer } from '@/features/player/LivePlayer';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface ProgramDetailModalProps {
  programId: string | null;
  initialProgram?: EpgProgramSummary | null;
  initialChannelName?: string | null;
  onClose: () => void;
}

function localeFor(language: 'es' | 'en'): string {
  return language === 'es' ? 'es-ES' : 'en-GB';
}

function formatTime(iso: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(localeFor(language), { hour: '2-digit', minute: '2-digit' }).format(
      new Date(iso),
    );
  } catch {
    const date = new Date(iso);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

function formatDay(iso: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(localeFor(language), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleDateString();
  }
}

export function ProgramDetailModal({
  programId,
  initialProgram = null,
  initialChannelName = null,
  onClose,
}: ProgramDetailModalProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t, language } = useI18n();
  const { width, height } = useWindowDimensions();
  const visible = Boolean(programId);

  const [ticket, setTicket] = useState<CatchupTicket | null>(null);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  useEffect(() => {
    setTicket(null);
    setTicketLoading(false);
    setTicketError(null);
    setPlaybackError(null);
  }, [programId]);

  const detailQuery = useQuery({
    queryKey: ['epg', 'program', programId],
    queryFn: () => fetchProgramDetail(programId as string),
    enabled: visible,
    staleTime: 30_000,
    retry: 1,
  });

  const detail = detailQuery.data;
  const program = detail?.program ?? initialProgram;
  const channel = detail?.channel ?? null;
  const channelName = channel?.name ?? initialChannelName ?? '';

  const endAt = program ? new Date(program.endAt).getTime() : Number.POSITIVE_INFINITY;
  const startAt = program ? new Date(program.startAt).getTime() : 0;
  const isPast = endAt <= Date.now();
  const canCatchup = Boolean(detail?.catchupAvailable) && isPast && program !== null;
  const isLive = startAt <= Date.now() && endAt > Date.now();
  const durationMinutes = program
    ? Math.max(1, Math.round((new Date(program.endAt).getTime() - new Date(program.startAt).getTime()) / 60_000))
    : 0;

  const handleCatchup = useCallback(async (): Promise<void> => {
    if (!programId || ticketLoading) return;
    setTicketError(null);
    setPlaybackError(null);
    setTicketLoading(true);
    try {
      const created = await createCatchupTicket(programId);
      setTicket(created);
    } catch (error) {
      setTicketError(translateApiError(error, t));
    } finally {
      setTicketLoading(false);
    }
  }, [programId, ticketLoading, t]);

  const handleClose = useCallback((): void => {
    setTicket(null);
    setPlaybackError(null);
    setTicketError(null);
    onClose();
  }, [onClose]);

  const detailError = detailQuery.error ? translateApiError(detailQuery.error, t) : null;
  const cardWidth = Math.min(560, Math.max(280, width - 32));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityLabel={t('common.close')}
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
        />
        <View
          testID="program-detail-modal"
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              width: cardWidth,
              maxHeight: height - 64,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.lg,
            },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerText}>
              <Text variant="h2" numberOfLines={2} testID="program-detail-title">
                {program?.title ?? t('program.loading')}
              </Text>
              {channelName ? (
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {channel ? `Nº ${channel.number} · ` : ''}
                  {channelName}
                </Text>
              ) : null}
            </View>
            <Pressable
              testID="program-detail-close"
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              onPress={handleClose}
              style={[
                styles.closeButton,
                { borderColor: colors.border, backgroundColor: colors.surface2, borderRadius: radii.pill },
              ]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {detailQuery.isLoading && !program ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={colors.accent} />
                <Text variant="caption" color="textMuted">
                  {t('program.loading')}
                </Text>
              </View>
            ) : detailError && !program ? (
              <View style={styles.gap}>
                <Banner kind="error" message={detailError} />
                <Button
                  label={t('common.retry')}
                  icon="refresh-outline"
                  variant="secondary"
                  size="sm"
                  onPress={() => void detailQuery.refetch()}
                />
              </View>
            ) : program ? (
              <>
                <View style={styles.metaRow}>
                  {channel ? <ChannelLogo channel={channel} size={42} /> : null}
                  <View style={styles.metaText}>
                    <Text variant="bodyStrong">
                      {formatDay(program.startAt, language)} · {formatTime(program.startAt, language)} –{' '}
                      {formatTime(program.endAt, language)}
                    </Text>
                    <Text variant="caption" color="textMuted">
                      {t('program.durationMinutes', { minutes: durationMinutes })}
                      {program.category ? ` · ${program.category}` : ''}
                      {program.rating ? ` · ${program.rating}` : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.chips}>
                  {isLive ? (
                    <View style={[styles.chip, { backgroundColor: withAlpha(colors.danger, 0.16), borderColor: withAlpha(colors.danger, 0.5), borderRadius: radii.pill }]}>
                      <View style={[styles.liveDot, { backgroundColor: colors.danger }]} />
                      <Text variant="caption" style={{ color: colors.danger }}>
                        {t('guide.onAir')}
                      </Text>
                    </View>
                  ) : null}
                  {program.rating ? (
                    <View style={[styles.chip, { backgroundColor: colors.surface2, borderColor: colors.border, borderRadius: radii.pill }]}>
                      <Ionicons name="shield-checkmark-outline" size={13} color={colors.textMuted} />
                      <Text variant="caption" color="textMuted">
                        {program.rating}
                      </Text>
                    </View>
                  ) : null}
                  {program.category ? (
                    <View style={[styles.chip, { backgroundColor: colors.surface2, borderColor: colors.border, borderRadius: radii.pill }]}>
                      <Ionicons name="pricetag-outline" size={13} color={colors.textMuted} />
                      <Text variant="caption" color="textMuted">
                        {program.category}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text variant="body" color={program.description ? 'text' : 'textMuted'}>
                  {program.description ?? t('program.noDescription')}
                </Text>

                {ticket ? (
                  <View style={styles.playerSection}>
                    <View
                      style={[
                        styles.playerFrame,
                        { backgroundColor: '#000000', borderColor: colors.border, borderRadius: radii.md },
                      ]}
                    >
                      <LivePlayer
                        key={ticket.proxyUrl}
                        src={ticket.proxyUrl}
                        title={program.title}
                        live={false}
                        onError={() => setPlaybackError(t('program.playbackError'))}
                      />
                    </View>
                    {playbackError ? <Banner kind="error" message={playbackError} /> : null}
                    <Button
                      label={t('program.reloadCatchup')}
                      icon="refresh-outline"
                      variant="secondary"
                      size="sm"
                      onPress={() => {
                        setTicket(null);
                        setPlaybackError(null);
                        void handleCatchup();
                      }}
                    />
                  </View>
                ) : canCatchup ? (
                  <View style={styles.gap}>
                    <Button
                      testID="program-catchup-button"
                      label={ticketLoading ? t('program.loadingCatchup') : t('program.watchCatchup')}
                      icon="play-circle-outline"
                      loading={ticketLoading}
                      disabled={ticketLoading}
                      onPress={() => void handleCatchup()}
                    />
                    <Text variant="caption" color="textMuted">
                      {t('program.catchupHint')}
                    </Text>
                    {ticketError ? <Banner kind="error" message={ticketError} /> : null}
                  </View>
                ) : isPast ? (
                  <View
                    style={[
                      styles.notice,
                      { backgroundColor: colors.surface2, borderColor: colors.border, borderRadius: radii.md },
                    ]}
                  >
                    <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
                    <Text variant="caption" color="textMuted" style={styles.noticeText}>
                      {t('program.catchupUnavailable')}
                    </Text>
                  </View>
                ) : null}

                {detailError ? <Banner kind="error" message={detailError} /> : null}
              </>
            ) : (
              <Banner kind="error" message={detailError ?? t('program.notFound')} />
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(3, 6, 16, 0.78)',
  },
  card: { borderWidth: 1, overflow: 'hidden', elevation: 12, shadowColor: '#000000', shadowOpacity: 0.4, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1 },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  closeButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  body: { padding: 18, gap: 14 },
  gap: { gap: 10 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 26 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metaText: { flex: 1, minWidth: 0, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  playerSection: { gap: 10 },
  playerFrame: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden', borderWidth: 1 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, padding: 11 },
  noticeText: { flex: 1, minWidth: 0 },
});
