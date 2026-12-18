import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import type { SessionDto } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

function formatDate(iso: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function DevicesSection(): React.JSX.Element {
  const { sessions, sessionsLoading, loadSessions, revokeSession } = useAuth();
  const { t, language } = useI18n();
  const { colors, radii } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    loadSessions().catch((caught) => setError(translateApiError(caught, t)));
  }, [loadSessions, t]);

  const handleRevoke = async (sessionId: string): Promise<void> => {
    if (revokingId) return;
    setError(null);
    setFeedback(null);
    setRevokingId(sessionId);
    try {
      await revokeSession(sessionId);
      setFeedback(t('settings.sessionRevoked'));
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setRevokingId(null);
    }
  };

  const otherSessions = sessions.filter((session) => !session.current);
  const iconFor = (session: SessionDto): keyof typeof Ionicons.glyphMap => {
    if (session.deviceType === 'tv') return 'tv-outline';
    if (session.deviceType === 'web') return 'desktop-outline';
    return 'phone-portrait-outline';
  };

  return (
    <Card style={styles.card} testID="settings-devices">
      <View style={styles.headerRow}>
        <View style={styles.header}>
          <Text variant="h3">{t('settings.devices')}</Text>
          <Text variant="body" color="textMuted">
            {t('settings.devicesHint')}
          </Text>
        </View>
        <Button
          label={t('common.retry')}
          variant="ghost"
          size="sm"
          icon="refresh-outline"
          onPress={() => {
            setError(null);
            loadSessions().catch((caught) => setError(translateApiError(caught, t)));
          }}
        />
      </View>

      {error ? <Banner kind="error" message={error} /> : null}
      {feedback ? <Banner kind="success" message={feedback} /> : null}

      {sessionsLoading && sessions.length === 0 ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.primaryText} />
        </View>
      ) : (
        <View style={styles.list}>
          {sessions.map((session) => (
            <View
              key={session.id}
              testID={`session-${session.current ? 'current' : session.id}`}
              style={[
                styles.session,
                {
                  backgroundColor: session.current ? withAlpha(colors.primary, 0.1) : colors.surface2,
                  borderColor: session.current ? withAlpha(colors.primary, 0.4) : colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <View style={[styles.deviceIcon, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
                <Ionicons name={iconFor(session)} size={20} color={colors.accent} />
              </View>
              <View style={styles.sessionInfo}>
                <View style={styles.sessionTitleRow}>
                  <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {session.deviceName}
                  </Text>
                  {session.current ? (
                    <View
                      style={[
                        styles.currentBadge,
                        { backgroundColor: withAlpha(colors.accent, 0.16), borderRadius: radii.pill },
                      ]}
                    >
                      <Text variant="caption" style={{ color: colors.accent }}>
                        {t('settings.deviceCurrent')}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {t(`settings.deviceTypes.${session.deviceType}`)} · {session.ip || '—'} ·{' '}
                  {formatDate(session.lastActiveAt, language)}
                </Text>
              </View>
              {!session.current ? (
                <Button
                  testID={`session-revoke-${session.id}`}
                  label={revokingId === session.id ? t('settings.revoking') : t('settings.revoke')}
                  variant="secondary"
                  size="sm"
                  loading={revokingId === session.id}
                  disabled={revokingId !== null}
                  onPress={() => void handleRevoke(session.id)}
                />
              ) : null}
            </View>
          ))}
          {otherSessions.length === 0 && sessions.length > 0 ? (
            <Text variant="body" color="textMuted">
              {t('settings.noDevices')}
            </Text>
          ) : null}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  header: { gap: 4, flex: 1, minWidth: 0 },
  loadingRow: { paddingVertical: 20, alignItems: 'center' },
  list: { gap: 10 },
  session: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  deviceIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionInfo: { flex: 1, minWidth: 160, gap: 3 },
  sessionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  currentBadge: { paddingHorizontal: 8, paddingVertical: 2 },
});
