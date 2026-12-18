import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchAdminAudit, fetchAdminOutbox } from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Panel, formatDateTime } from './adminShared';

export function AdminAudit(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['admin', 'audit', { action, entityType, page }],
    queryFn: () => fetchAdminAudit({ action: action.trim() || undefined, entityType: entityType.trim() || undefined, page, limit: 30 }),
    staleTime: 10_000,
  });
  const error = query.error ? translateApiError(query.error, t) : null;
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-audit">
      <Text variant="h2">{t('admin.audit.title')}</Text>
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={styles.filters}>
        <TextField testID="admin-audit-action" label={t('admin.audit.action')} value={action} onChangeText={(value) => { setAction(value); setPage(1); }} containerStyle={styles.field} />
        <TextField label={t('admin.audit.entity')} value={entityType} onChangeText={(value) => { setEntityType(value); setPage(1); }} containerStyle={styles.field} />
      </View>
      {query.isLoading ? <Skeleton height={120} radius={12} /> : null}
      {(query.data?.items ?? []).map((item) => (
        <Panel key={item.id} testID={`admin-audit-${item.action}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>{item.action}</Text>
            <Text variant="caption" color="textMuted">{formatDateTime(item.createdAt)}</Text>
          </View>
          <Text variant="caption" color="textMuted">
            {item.actorRole ?? 'system'} · {item.actorId ?? '—'} · {item.entityType}:{item.entityId ?? '—'} · {item.ip ?? '—'}
          </Text>
          {item.changes ? (
            <Text variant="caption" color={colors.textMuted} numberOfLines={3}>
              {JSON.stringify(item.changes)}
            </Text>
          ) : null}
        </Panel>
      ))}
      <View style={styles.pager}>
        <Button label={t('admin.prev')} size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((value) => Math.max(1, value - 1))} />
        <Text variant="caption" color="textMuted">{page} / {Math.max(1, Math.ceil((query.data?.total ?? 0) / (query.data?.limit ?? 30)))}</Text>
        <Button label={t('admin.next')} size="sm" variant="secondary" disabled={page * (query.data?.limit ?? 30) >= (query.data?.total ?? 0)} onPress={() => setPage((value) => value + 1)} />
      </View>
    </ScrollView>
  );
}

export function AdminOutbox(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: ['admin', 'outbox'], queryFn: () => fetchAdminOutbox(50), staleTime: 10_000 });
  const error = query.error ? translateApiError(query.error, t) : null;
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-outbox">
      <Text variant="h2">{t('admin.outbox.title')}</Text>
      {error ? <Banner kind="error" message={error} /> : null}
      {query.isLoading ? <Skeleton height={120} radius={12} /> : null}
      {(query.data?.items ?? []).map((item) => (
        <Panel key={item.id} testID={`admin-outbox-${item.template}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{item.subject}</Text>
            <Text variant="caption" color={item.status === 'failed' ? colors.danger : colors.textMuted}>{item.status}</Text>
          </View>
          <Text variant="caption" color="textMuted">
            {item.to} · {item.template} · {formatDateTime(item.createdAt)}
          </Text>
          {item.error ? <Text variant="caption" style={{ color: colors.danger }}>{item.error}</Text> : null}
          <Text variant="caption" color="textMuted" numberOfLines={3}>{item.text}</Text>
        </Panel>
      ))}
      {(query.data?.items ?? []).length === 0 ? (
        <Text variant="caption" color="textMuted">{t('admin.outbox.empty')}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flexGrow: 1, flexBasis: 180, minWidth: 160 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
});
