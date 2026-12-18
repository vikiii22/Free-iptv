import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { translateApiError } from '@/api/errors';
import { fetchAdminDashboard } from '@/api/admin';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Panel, formatDateTime } from './adminShared';

export function AdminDashboard(): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const query = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: fetchAdminDashboard, staleTime: 15_000, retry: 1 });
  const data = query.data;
  const error = query.error ? translateApiError(query.error, t) : null;

  const card = (label: string, value: number | string, testID?: string): React.JSX.Element => (
    <View
      key={label}
      testID={testID}
      style={[styles.stat, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.md }]}
    >
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="h2">{value}</Text>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-dashboard">
      <View style={styles.headerRow}>
        <Text variant="h2">{t('admin.dashboard.title')}</Text>
        <Button
          testID="admin-dashboard-refresh"
          label={t('admin.refresh')}
          icon="refresh-outline"
          size="sm"
          variant="secondary"
          loading={query.isFetching}
          onPress={() => void query.refetch()}
        />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {query.isLoading && !data ? (
        <View style={styles.grid}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} height={78} radius={radii.md} />
          ))}
        </View>
      ) : data ? (
        <>
          <View style={styles.grid}>
            {card(t('admin.dashboard.users'), data.totals.users, 'admin-stat-users')}
            {card(t('admin.dashboard.activeUsers'), data.activeUsersNow, 'admin-stat-active-users')}
            {card(t('admin.dashboard.activeLive'), data.activeLiveStreams, 'admin-stat-live')}
            {card(t('admin.dashboard.channels'), data.totals.channels)}
            {card(t('admin.dashboard.media'), data.totals.media)}
            {card(t('admin.dashboard.sources'), `${data.totals.sources} / ${data.totals.epgSources}`)}
          </View>
          <Panel title={t('admin.dashboard.topChannels')} testID="admin-dashboard-top">
            {data.topChannels7d.length === 0 ? (
              <Text variant="caption" color="textMuted">
                {t('admin.dashboard.noData')}
              </Text>
            ) : (
              data.topChannels7d.map((channel, index) => (
                <View key={channel.id} style={[styles.row, { borderBottomColor: colors.border }]}>
                  <Text variant="bodyStrong" style={{ width: 26 }}>
                    {index + 1}
                  </Text>
                  <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                    {channel.name}
                  </Text>
                  <Text variant="caption" color="textMuted">
                    {t('admin.dashboard.views', { count: channel.views })}
                  </Text>
                </View>
              ))
            )}
          </Panel>
          <Panel title={t('admin.dashboard.errors')} testID="admin-dashboard-errors">
            {data.recentErrors.length === 0 ? (
              <Text variant="caption" color="textMuted">
                {t('admin.dashboard.noErrors')}
              </Text>
            ) : (
              data.recentErrors.map((item, index) => (
                <View key={`${item.type}-${index}`} style={{ gap: 2, paddingVertical: 5 }}>
                  <Text variant="caption" color="textMuted">
                    {item.type} · {item.name ?? item.entityId ?? ''} · {formatDateTime(item.at)}
                  </Text>
                  <Text variant="body" numberOfLines={2}>
                    {item.message}
                  </Text>
                </View>
              ))
            )}
          </Panel>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: 150, minWidth: 140, borderWidth: 1, padding: 12, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderBottomWidth: 1 },
});
