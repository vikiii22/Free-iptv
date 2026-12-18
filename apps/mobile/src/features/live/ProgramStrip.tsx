import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { EpgProgramSummary } from '@/api/types';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface ProgramStripProps {
  programs: EpgProgramSummary[];
  loading?: boolean;
}

function formatTime(iso: string, language: 'es' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    const date = new Date(iso);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

function durationMinutes(startIso: string, endIso: string): number {
  const diff = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(1, Math.round(diff / 60000));
}

export function ProgramStrip({ programs, loading = false }: ProgramStripProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t, language } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View style={styles.root} testID="program-strip">
      <View style={styles.header}>
        <Ionicons name="calendar-outline" size={19} color={colors.primaryText} />
        <Text variant="h3">{t('live.todayPrograms')}</Text>
      </View>

      {loading ? (
        <View style={styles.row}>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} width={230} height={92} radius={radii.md} />
          ))}
        </View>
      ) : programs.length === 0 ? (
        <Card style={[styles.empty, { borderStyle: 'dashed' }]}>
          <Ionicons name="time-outline" size={24} color={colors.textMuted} />
          <View style={styles.emptyText}>
            <Text variant="bodyStrong">{t('live.noPrograms')}</Text>
            <Text variant="caption" color="textMuted">
              {t('live.noProgramsHint')}
            </Text>
          </View>
        </Card>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
        >
          {programs.map((program) => {
            const start = new Date(program.startAt).getTime();
            const end = new Date(program.endAt).getTime();
            const isCurrent = start <= now && end > now;
            const progress = isCurrent ? Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)) : 0;
            return (
              <View
                key={program.id}
                testID="program-strip-item"
                style={[
                  {
                    width: 236,
                    padding: 12,
                    gap: 5,
                    borderRadius: radii.md,
                    borderWidth: 1,
                    backgroundColor: isCurrent ? withAlpha(colors.primary, 0.15) : colors.surface,
                    borderColor: isCurrent ? withAlpha(colors.primary, 0.65) : colors.border,
                  },
                ]}
              >
                <Text variant="bodyStrong" numberOfLines={1}>
                  {program.title}
                </Text>
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {formatTime(program.startAt, language)} – {formatTime(program.endAt, language)} ·{' '}
                  {durationMinutes(program.startAt, program.endAt)} min
                  {program.category ? ` · ${program.category}` : ''}
                </Text>
                {isCurrent ? (
                  <View style={[styles.progressTrack, { backgroundColor: colors.surface2, borderRadius: radii.pill }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${progress}%`, backgroundColor: colors.accent, borderRadius: radii.pill },
                      ]}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', gap: 10, paddingRight: 12 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emptyText: { flex: 1, minWidth: 0, gap: 2 },
  progressTrack: { height: 4, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: 4 },
});
