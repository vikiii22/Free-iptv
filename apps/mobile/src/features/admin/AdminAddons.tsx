import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteAdminAddon,
  fetchAdminAddons,
  installAdminAddon,
  refreshAdminAddon,
  updateAdminAddon,
} from '@/api/addons';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Panel, formatDateTime } from './adminShared';

export function AdminAddons(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'addons'], queryFn: fetchAdminAddons, staleTime: 15_000 });
  const [manifestUrl, setManifestUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'addons'] });
      await queryClient.invalidateQueries({ queryKey: ['addons'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-addons">
      <Text variant="h2">{t('admin.tabs.addons')}</Text>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      <Panel title={t('admin.addons.install')} subtitle={t('admin.addons.installHint')}>
        <TextField
          testID="admin-addon-url"
          label={t('admin.addons.manifestUrl')}
          value={manifestUrl}
          onChangeText={setManifestUrl}
          placeholder="https://addon.example/manifest.json"
          autoCapitalize="none"
        />
        <View style={styles.actions}>
          <Button
            testID="admin-addon-install"
            label={t('admin.addons.installButton')}
            icon="extension-puzzle-outline"
            size="sm"
            loading={busy === 'install'}
            disabled={!manifestUrl.trim() || busy !== null}
            onPress={() => void run('install', async () => {
              const created = await installAdminAddon(manifestUrl.trim());
              setManifestUrl('');
              return t('admin.addons.installed', { name: created.name });
            })}
          />
        </View>
      </Panel>
      {query.isLoading ? <Skeleton height={100} radius={12} /> : null}
      {(query.data?.items ?? []).length === 0 && !query.isLoading ? (
        <Text variant="caption" color="textMuted">{t('admin.addons.empty')}</Text>
      ) : null}
      {(query.data?.items ?? []).map((addon) => (
        <Panel key={addon.recordId ?? addon.id} testID={`admin-addon-${addon.id}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{addon.name}</Text>
            <Text variant="caption" color={addon.enabled ? colors.success : colors.textMuted}>
              {addon.enabled ? t('admin.active') : t('admin.inactive')} · v{addon.version}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">{addon.id} · {addon.description}</Text>
          <Text variant="caption" color="textMuted">
            {t('admin.addons.meta', { types: addon.types.join(', '), catalogs: addon.catalogs.length, updated: formatDateTime(addon.lastFetchedAt) })}
          </Text>
          {addon.lastError ? <Text variant="caption" style={{ color: colors.danger }}>{addon.lastError}</Text> : null}
          <View style={styles.actions}>
            <Button
              testID={`admin-addon-toggle-${addon.id}`}
              label={addon.enabled ? t('admin.disable') : t('admin.enable')}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onPress={() => void run(`toggle-${addon.id}`, async () => {
                await updateAdminAddon(addon.recordId as string, { enabled: !addon.enabled });
              })}
            />
            <Button
              label={t('admin.addons.refresh')}
              size="sm"
              variant="secondary"
              loading={busy === `refresh-${addon.id}`}
              disabled={busy !== null}
              onPress={() => void run(`refresh-${addon.id}`, async () => { await refreshAdminAddon(addon.recordId as string); return t('admin.addons.refreshed'); })}
            />
            <Button
              label={t('admin.delete')}
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onPress={() => void run(`delete-${addon.id}`, async () => { await deleteAdminAddon(addon.recordId as string); })}
            />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
