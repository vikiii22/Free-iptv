import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  createMySourceUrl,
  deleteMySource,
  fetchMySources,
  replaceMySourceFile,
  syncMySource,
  updateMySource,
  uploadMySource,
  type UserSource,
} from '@/api/mySources';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, Panel, formatDateTime } from '@/features/admin/adminShared';

async function pickWebFile(): Promise<{ blob: Blob; name: string } | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.m3u,.m3u8,audio/mpegurl,application/vnd.apple.mpegurl,text/plain';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve({ blob: file, name: file.name });
    };
    input.click();
  });
}

export function MySourcesScreen(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['me', 'sources'], queryFn: fetchMySources, staleTime: 10_000 });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [editing, setEditing] = useState<UserSource | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['me', 'sources'] }),
      queryClient.invalidateQueries({ queryKey: ['live'] }),
      queryClient.invalidateQueries({ queryKey: ['channels'] }),
      queryClient.invalidateQueries({ queryKey: ['epg'] }),
      queryClient.invalidateQueries({ queryKey: ['addons'] }),
    ]);
  };

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      await refresh();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const createUrl = (): void => {
    void run('create', async () => {
      const created = await createMySourceUrl({ name: name.trim(), url: url.trim() });
      setName('');
      setUrl('');
      setCreating(false);
      if (created.lastSyncStatus === 'error') return t('mySources.savedWithError', { error: created.lastSyncError ?? '' });
      return t('mySources.synced', { channels: created.stats.channels });
    });
  };

  const upload = (): void => {
    void run('upload', async () => {
      const file = await pickWebFile();
      if (!file) return;
      const form = new FormData();
      form.append('name', name.trim() || file.name);
      form.append('file', file.blob, file.name);
      const created = await uploadMySource(form);
      setName('');
      setCreating(false);
      if (created.lastSyncStatus === 'error') return t('mySources.savedWithError', { error: created.lastSyncError ?? '' });
      return t('mySources.synced', { channels: created.stats.channels });
    });
  };

  const openEdit = (source: UserSource): void => {
    setEditing(source);
    setEditName(source.name);
    setEditUrl('');
    setError(null);
    setMessage(null);
  };

  const saveEdit = (): void => {
    if (!editing) return;
    const source = editing;
    void run('edit', async () => {
      const updated = await updateMySource(source.id, {
        name: editName.trim(),
        ...(source.type === 'url' && editUrl.trim() ? { url: editUrl.trim() } : {}),
      });
      setEditing(null);
      return updated.lastSyncStatus === 'error'
        ? t('mySources.savedWithError', { error: updated.lastSyncError ?? '' })
        : t('mySources.updated');
    });
  };

  const replaceFile = (source: UserSource): void => {
    void run(`file-${source.id}`, async () => {
      const file = await pickWebFile();
      if (!file) return;
      const form = new FormData();
      form.append('file', file.blob, file.name);
      const updated = await replaceMySourceFile(source.id, form);
      setEditing(null);
      return updated.lastSyncStatus === 'error'
        ? t('mySources.savedWithError', { error: updated.lastSyncError ?? '' })
        : t('mySources.updated');
    });
  };

  const toggle = (source: UserSource): void => {
    void run(`toggle-${source.id}`, async () => {
      await updateMySource(source.id, { enabled: !source.enabled });
      return t('mySources.updated');
    });
  };

  const sources = query.data?.items ?? [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      testID="my-sources-screen"
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 200, gap: 3 }}>
          <Text variant="h1">{t('mySources.title')}</Text>
          <Text variant="body" color="textMuted">{t('mySources.subtitle')}</Text>
        </View>
        <Button testID="my-source-new" label={t('mySources.new')} icon="add-outline" size="sm" onPress={() => setCreating((value) => !value)} />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}

      {creating ? (
        <Panel title={t('mySources.new')} testID="my-source-form">
          <TextField testID="my-source-name" label={t('mySources.name')} value={name} onChangeText={setName} placeholder={t('mySources.namePlaceholder')} />
          <TextField
            testID="my-source-url"
            label={t('mySources.url')}
            value={url}
            onChangeText={setUrl}
            placeholder="https://ejemplo.com/lista.m3u"
            autoCapitalize="none"
            keyboardType="url"
          />
          <View style={styles.actions}>
            <Button testID="my-source-save" label={t('mySources.addUrl')} icon="link-outline" size="sm" loading={busy === 'create'} disabled={!name.trim() || !url.trim() || busy !== null} onPress={createUrl} />
            {Platform.OS === 'web' ? (
              <Button testID="my-source-upload" label={t('mySources.uploadFile')} icon="cloud-upload-outline" size="sm" variant="secondary" loading={busy === 'upload'} disabled={busy !== null} onPress={upload} />
            ) : null}
            <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={() => setCreating(false)} />
          </View>
        </Panel>
      ) : null}

      {query.isLoading ? <Skeleton height={100} radius={12} /> : null}
      {query.error ? <Banner kind="error" message={translateApiError(query.error, t)} /> : null}
      {!query.isLoading && sources.length === 0 ? (
        <Panel testID="my-sources-empty">
          <Text variant="bodyStrong">{t('mySources.empty')}</Text>
          <Text variant="body" color="textMuted">{t('mySources.emptyHint')}</Text>
        </Panel>
      ) : null}

      {sources.map((source) => (
        <Panel key={source.id} testID={`my-source-${source.name}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{source.name}</Text>
            <Text variant="caption" color={source.enabled ? colors.success : colors.textMuted}>
              {source.enabled ? t('admin.active') : t('admin.inactive')} · {source.type === 'url' ? 'URL' : t('mySources.file')}
            </Text>
          </View>
          <Text variant="caption" color={source.lastSyncStatus === 'error' ? colors.danger : colors.textMuted}>
            {source.lastSyncStatus === 'ok'
              ? t('mySources.statusOk', { channels: source.stats.channels, date: formatDateTime(source.lastSyncAt) })
              : source.lastSyncStatus === 'error'
                ? t('mySources.statusError', { error: source.lastSyncError ?? '' })
                : t('mySources.statusNever')}
          </Text>
          {editing?.id === source.id ? (
            <View style={{ gap: 8 }} testID="my-source-edit-form">
              <TextField testID="my-source-edit-name" label={t('mySources.name')} value={editName} onChangeText={setEditName} />
              {source.type === 'url' ? (
                <TextField
                  testID="my-source-edit-url"
                  label={t('mySources.newUrl')}
                  value={editUrl}
                  onChangeText={setEditUrl}
                  autoCapitalize="none"
                  placeholder={t('mySources.urlKeepHint')}
                />
              ) : Platform.OS === 'web' ? (
                <Button testID="my-source-replace-file" label={t('mySources.replaceFile')} icon="cloud-upload-outline" size="sm" variant="secondary" loading={busy === `file-${source.id}`} onPress={() => replaceFile(source)} />
              ) : null}
              <View style={styles.actions}>
                <Button testID="my-source-edit-save" label={t('common.save')} size="sm" loading={busy === 'edit'} disabled={busy !== null || !editName.trim()} onPress={saveEdit} />
                <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={() => setEditing(null)} />
              </View>
            </View>
          ) : (
            <View style={styles.actions}>
              <Button
                testID={`my-source-sync-${source.name}`}
                label={t('admin.sources.syncNow')}
                size="sm"
                variant="secondary"
                loading={busy === `sync-${source.id}`}
                disabled={busy !== null}
                onPress={() => void run(`sync-${source.id}`, async () => {
                  const result = await syncMySource(source.id);
                  return t('mySources.synced', { channels: result.stats.channels });
                })}
              />
              <Button testID={`my-source-edit-${source.name}`} label={t('admin.edit')} size="sm" variant="secondary" disabled={busy !== null} onPress={() => openEdit(source)} />
              <Button label={source.enabled ? t('admin.disable') : t('admin.enable')} size="sm" variant="secondary" disabled={busy !== null} onPress={() => toggle(source)} />
              <Button
                testID={`my-source-delete-${source.name}`}
                label={t('admin.delete')}
                size="sm"
                variant="danger"
                disabled={busy !== null}
                onPress={() => void run(`delete-${source.id}`, async () => { await deleteMySource(source.id); return t('mySources.deleted'); })}
              />
            </View>
          )}
        </Panel>
      ))}

      <View style={styles.actions}>
        <Button
          testID="my-source-view-channels"
          label={t('mySources.viewChannels')}
          icon="tv-outline"
          variant="primary"
          onPress={() => router.push('/live' as never)}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 34, width: '100%', maxWidth: 1100, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
