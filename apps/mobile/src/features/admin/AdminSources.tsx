import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAdminEpgSource,
  createAdminSource,
  deleteAdminEpgSource,
  deleteAdminSource,
  fetchAdminEpgSources,
  fetchAdminSources,
  replaceAdminSourceFile,
  syncAdminEpgSource,
  syncAdminSource,
  updateAdminEpgSource,
  updateAdminSource,
  uploadAdminSource,
} from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Panel, formatDateTime } from './adminShared';

export async function pickWebFile(accept: string): Promise<{ blob: Blob; name: string; type: string } | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve({ blob: file, name: file.name, type: file.type || 'application/octet-stream' });
    };
    input.click();
  });
}

export function AdminSourcesPanel(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'sources'], queryFn: fetchAdminSources, staleTime: 15_000 });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [syncCron, setSyncCron] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editCron, setEditCron] = useState('');
  const [editPriority, setEditPriority] = useState('');
  const [editEnabled, setEditEnabled] = useState(true);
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
      await queryClient.invalidateQueries({ queryKey: ['admin', 'sources'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'channels'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['live'] });
      await queryClient.invalidateQueries({ queryKey: ['channels'] });
      await queryClient.invalidateQueries({ queryKey: ['epg'] });
      await queryClient.invalidateQueries({ queryKey: ['addons'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const create = (): void => {
    void run('create', async () => {
      const created = await createAdminSource({ name: name.trim(), url: url.trim(), ...(syncCron.trim() ? { syncCron: syncCron.trim() } : {}) });
      setName('');
      setUrl('');
      setSyncCron('');
      setCreating(false);
      try {
        const synced = await syncAdminSource(created.id);
        return t('admin.sources.synced', { channels: synced.source.stats.channels ?? 0 });
      } catch {
        return t('admin.sources.createdSyncPending');
      }
    });
  };

  const upload = (): void => {
    void run('upload', async () => {
      const file = await pickWebFile('.m3u,.m3u8,text/plain,application/vnd.apple.mpegurl');
      if (!file) return;
      const form = new FormData();
      form.append('name', name.trim() || file.name);
      if (syncCron.trim()) form.append('syncCron', syncCron.trim());
      form.append('file', file.blob, file.name);
      const created = await uploadAdminSource(form);
      setName('');
      setSyncCron('');
      setCreating(false);
      try {
        const synced = await syncAdminSource(created.id);
        return t('admin.sources.synced', { channels: synced.source.stats.channels ?? 0 });
      } catch {
        return t('admin.sources.uploaded');
      }
    });
  };

  const openEdit = (source: { id: string; name: string; type: string; syncCron: string; priority: number; enabled: boolean }): void => {
    setEditingId(source.id);
    setEditName(source.name);
    setEditUrl('');
    setEditCron(source.syncCron);
    setEditPriority(String(source.priority));
    setEditEnabled(source.enabled);
    setError(null);
    setMessage(null);
  };

  const saveEdit = (source: { id: string; type: string }): void => {
    void run(`edit-${source.id}`, async () => {
      await updateAdminSource(source.id, {
        name: editName.trim(),
        syncCron: editCron.trim(),
        priority: Number(editPriority) || 100,
        enabled: editEnabled,
        ...(source.type === 'url' && editUrl.trim() ? { url: editUrl.trim() } : {}),
      });
      setEditingId(null);
      try {
        const synced = await syncAdminSource(source.id);
        return t('admin.sources.synced', { channels: synced.source.stats.channels ?? 0 });
      } catch {
        return t('admin.sources.updatedSyncPending');
      }
    });
  };

  const replaceFile = (source: { id: string }): void => {
    void run(`file-${source.id}`, async () => {
      const file = await pickWebFile('.m3u,.m3u8,text/plain,application/vnd.apple.mpegurl');
      if (!file) return;
      const form = new FormData();
      form.append('file', file.blob, file.name);
      await replaceAdminSourceFile(source.id, form);
      try {
        const synced = await syncAdminSource(source.id);
        return t('admin.sources.synced', { channels: synced.source.stats.channels ?? 0 });
      } catch {
        return t('admin.sources.updatedSyncPending');
      }
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-sources">
      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.sources.title')}</Text>
        <Button testID="admin-source-new" label={t('admin.sources.new')} icon="add-outline" size="sm" onPress={() => setCreating((value) => !value)} />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      {creating ? (
        <Panel title={t('admin.sources.new')} testID="admin-source-form">
          <TextField testID="admin-source-name" label={t('admin.sources.name')} value={name} onChangeText={setName} />
          <TextField testID="admin-source-url" label={t('admin.sources.url')} value={url} onChangeText={setUrl} autoCapitalize="none" />
          <TextField testID="admin-source-cron" label={t('admin.sources.cron')} value={syncCron} onChangeText={setSyncCron} placeholder="0 4 * * *" />
          <View style={styles.actions}>
            <Button testID="admin-source-create" label={t('common.save')} size="sm" loading={busy === 'create'} disabled={!name.trim() || !url.trim() || busy !== null} onPress={create} />
            {Platform.OS === 'web' ? (
              <Button testID="admin-source-upload" label={t('admin.sources.upload')} size="sm" variant="secondary" loading={busy === 'upload'} onPress={upload} />
            ) : null}
            <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={() => setCreating(false)} />
          </View>
        </Panel>
      ) : null}
      {query.isLoading ? <Skeleton height={90} radius={12} /> : null}
      {(query.data?.items ?? []).map((source) => (
        <Panel key={source.id} testID={`admin-source-${source.name}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>{source.name}</Text>
            <Text variant="caption" color={source.enabled ? colors.success : colors.textMuted}>
              {source.enabled ? t('admin.active') : t('admin.inactive')} · {source.type}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">
            {t('admin.sources.stats', { channels: source.stats.channels, movies: source.stats.movies, series: source.stats.series, episodes: source.stats.episodes })}
          </Text>
          <Text variant="caption" color="textMuted" testID={`admin-source-owner-${source.name}`}>
            {t('admin.sources.owner')}: {source.ownerEmail ? `${source.ownerUsername ?? ''} (${source.ownerEmail})` : t('admin.sources.global')}
          </Text>
          <Text variant="caption" color={source.lastSyncStatus === 'error' ? colors.danger : colors.textMuted}>
            {source.lastSyncStatus} · {formatDateTime(source.lastSyncAt)}
            {source.lastSyncError ? ` · ${source.lastSyncError}` : ''}
          </Text>
          {editingId === source.id ? (
            <View style={{ gap: 8 }} testID="admin-source-edit-form">
              <TextField testID="admin-source-edit-name" label={t('admin.sources.name')} value={editName} onChangeText={setEditName} />
              {source.type === 'url' ? (
                <TextField
                  testID="admin-source-edit-url"
                  label={t('admin.sources.url')}
                  value={editUrl}
                  onChangeText={setEditUrl}
                  autoCapitalize="none"
                  placeholder={t('admin.sources.urlKeepHint')}
                />
              ) : null}
              <TextField testID="admin-source-edit-cron" label={t('admin.sources.cron')} value={editCron} onChangeText={setEditCron} />
              <TextField testID="admin-source-edit-priority" label={t('admin.sources.priority')} value={editPriority} onChangeText={setEditPriority} keyboardType="number-pad" />
              <View style={styles.actions}>
                <Button
                  size="sm"
                  variant={editEnabled ? 'primary' : 'secondary'}
                  label={editEnabled ? t('admin.active') : t('admin.inactive')}
                  onPress={() => setEditEnabled((value) => !value)}
                />
                <Button testID="admin-source-edit-save" label={t('common.save')} size="sm" loading={busy === `edit-${source.id}`} disabled={busy !== null || !editName.trim()} onPress={() => saveEdit(source)} />
                {Platform.OS === 'web' && source.type === 'upload' ? (
                  <Button testID="admin-source-replace-file" label={t('mySources.replaceFile')} size="sm" variant="secondary" loading={busy === `file-${source.id}`} onPress={() => replaceFile(source)} />
                ) : null}
                <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={() => setEditingId(null)} />
              </View>
            </View>
          ) : (
          <View style={styles.actions}>
            <Button
              testID={`admin-source-edit-${source.name}`}
              label={t('admin.edit')}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onPress={() => openEdit(source)}
            />
            <Button
              testID={`admin-source-sync-${source.name}`}
              label={t('admin.sources.syncNow')}
              size="sm"
              variant="secondary"
              loading={busy === `sync-${source.id}`}
              disabled={busy !== null}
              onPress={() => void run(`sync-${source.id}`, async () => {
                const result = await syncAdminSource(source.id);
                return t('admin.sources.synced', { channels: (result.source.stats.channels ?? 0) });
              })}
            />
            <Button
              label={source.enabled ? t('admin.disable') : t('admin.enable')}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onPress={() => void run(`toggle-${source.id}`, async () => {
                await updateAdminSource(source.id, { enabled: !source.enabled });
              })}
            />
            <Button
              label={t('admin.delete')}
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onPress={() => void run(`delete-${source.id}`, async () => { await deleteAdminSource(source.id); })}
            />
          </View>
          )}
        </Panel>
      ))}
    </ScrollView>
  );
}

export function AdminEpgPanel(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'epg-sources'], queryFn: fetchAdminEpgSources, staleTime: 15_000 });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [syncCron, setSyncCron] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (key: string, work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await work();
      await queryClient.invalidateQueries({ queryKey: ['admin', 'epg-sources'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-epg">
      <View style={styles.headerRow}>
        <Text variant="h3">{t('admin.epg.title')}</Text>
        <Button testID="admin-epg-new" label={t('admin.epg.new')} icon="add-outline" size="sm" onPress={() => setCreating((value) => !value)} />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}
      {creating ? (
        <Panel title={t('admin.epg.new')}>
          <TextField testID="admin-epg-name" label={t('admin.sources.name')} value={name} onChangeText={setName} />
          <TextField testID="admin-epg-url" label={t('admin.sources.url')} value={url} onChangeText={setUrl} autoCapitalize="none" />
          <TextField testID="admin-epg-cron" label={t('admin.sources.cron')} value={syncCron} onChangeText={setSyncCron} placeholder="0 5 * * *" />
          <View style={styles.actions}>
            <Button
              testID="admin-epg-create"
              label={t('common.save')}
              size="sm"
              loading={busy === 'create'}
              disabled={!name.trim() || !url.trim() || busy !== null}
              onPress={() => void run('create', async () => {
                await createAdminEpgSource({ name: name.trim(), url: url.trim(), ...(syncCron.trim() ? { syncCron: syncCron.trim() } : {}) });
                setName('');
                setUrl('');
                setSyncCron('');
                setCreating(false);
              })}
            />
            <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={() => setCreating(false)} />
          </View>
        </Panel>
      ) : null}
      {query.isLoading ? <Skeleton height={80} radius={12} /> : null}
      {(query.data?.items ?? []).map((source) => (
        <Panel key={source.id} testID={`admin-epg-${source.name}`}>
          <View style={styles.headerRow}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>{source.name}</Text>
            <Text variant="caption" color={source.enabled ? colors.success : colors.textMuted}>
              {source.enabled ? t('admin.active') : t('admin.inactive')} · {source.type}
            </Text>
          </View>
          <Text variant="caption" color="textMuted">
            {t('admin.epg.stats', { channels: source.stats.channels, programmes: source.stats.programmes, linked: source.stats.linked })} · {formatDateTime(source.lastSyncAt)}
          </Text>
          {source.lastSyncError ? <Text variant="caption" style={{ color: colors.danger }}>{source.lastSyncError}</Text> : null}
          <View style={styles.actions}>
            <Button
              testID={`admin-epg-sync-${source.name}`}
              label={t('admin.sources.syncNow')}
              size="sm"
              variant="secondary"
              loading={busy === `sync-${source.id}`}
              disabled={busy !== null}
              onPress={() => void run(`sync-${source.id}`, async () => { await syncAdminEpgSource(source.id); })}
            />
            <Button
              label={source.enabled ? t('admin.disable') : t('admin.enable')}
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onPress={() => void run(`toggle-${source.id}`, async () => { await updateAdminEpgSource(source.id, { enabled: !source.enabled }); })}
            />
            <Button
              label={t('admin.delete')}
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onPress={() => void run(`delete-${source.id}`, async () => { await deleteAdminEpgSource(source.id); })}
            />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
