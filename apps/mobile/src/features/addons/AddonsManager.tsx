import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteMyAddon,
  fetchMyAddons,
  installMyAddon,
  refreshMyAddon,
  updateMyAddon,
} from '@/api/addons';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

interface AddonsManagerProps {
  testIDPrefix?: string;
  onChanged?: () => void;
}

export function AddonsManager({ testIDPrefix = 'my-addon', onChanged }: AddonsManagerProps): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['me', 'addons'],
    queryFn: fetchMyAddons,
    staleTime: 0,
    refetchOnMount: 'always',
  });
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['me', 'addons'] }),
        queryClient.invalidateQueries({ queryKey: ['addons'] }),
        queryClient.invalidateQueries({ queryKey: ['vod', 'addon-catalog'] }),
      ]);
      onChanged?.();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const items = query.data?.items ?? [];

  return (
    <View style={styles.root} testID={`${testIDPrefix}-manager`}>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      <TextField
        testID={`${testIDPrefix}-url`}
        label={t('myAddons.urlLabel')}
        value={manifestUrl}
        onChangeText={setManifestUrl}
        placeholder="https://addon.example/manifest.json"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={styles.actions}>
        <Button
          testID={`${testIDPrefix}-install`}
          label={t('myAddons.add')}
          icon="extension-puzzle-outline"
          size="sm"
          loading={busy === 'install'}
          disabled={!manifestUrl.trim() || busy !== null}
          onPress={() =>
            void run('install', async () => {
              const created = await installMyAddon(manifestUrl.trim());
              setManifestUrl('');
              return t('myAddons.added', { name: created.name });
            })
          }
        />
      </View>
      {query.isLoading ? <Skeleton height={72} radius={12} /> : null}
      {!query.isLoading && items.length === 0 ? (
        <Text variant="caption" color="textMuted">{t('myAddons.empty')}</Text>
      ) : null}
      {items.map((addon) => (
        <View
          key={addon.recordId ?? addon.id}
          testID={`${testIDPrefix}-${addon.id}`}
          style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface2 }]}
        >
          <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{addon.name}</Text>
            <Text variant="caption" color={addon.enabled ? colors.success : colors.textMuted}>
              {addon.enabled ? t('myAddons.enabled') : t('myAddons.disabled')} · v{addon.version}
            </Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>{addon.description}</Text>
          </View>
          <View style={styles.itemActions}>
            <Button
              testID={`${testIDPrefix}-toggle-${addon.id}`}
              label={addon.enabled ? t('myAddons.disable') : t('myAddons.enable')}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onPress={() =>
                void run(`toggle-${addon.recordId}`, async () => {
                  await updateMyAddon(addon.recordId as string, { enabled: !addon.enabled });
                })
              }
            />
            <Button
              testID={`${testIDPrefix}-refresh-${addon.id}`}
              label={t('myAddons.refresh')}
              size="sm"
              variant="secondary"
              loading={busy === `refresh-${addon.recordId}`}
              disabled={busy !== null}
              onPress={() =>
                void run(`refresh-${addon.recordId}`, async () => {
                  await refreshMyAddon(addon.recordId as string);
                  return t('myAddons.refreshed');
                })
              }
            />
            <Button
              testID={`${testIDPrefix}-delete-${addon.id}`}
              label={t('myAddons.delete')}
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onPress={() =>
                void run(`delete-${addon.recordId}`, async () => {
                  await deleteMyAddon(addon.recordId as string);
                  return t('myAddons.deleted');
                })
              }
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  itemActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
