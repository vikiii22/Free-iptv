import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminPlans,
  fetchAdminUser,
  fetchAdminUsers,
  forceAdminUserPasswordChange,
  resetAdminUserPassword,
  revokeAdminUserSessions,
  updateAdminUser,
  verifyAdminUserEmail,
  type AdminUserRow,
} from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Chip, ChipRow, Panel, formatDateTime, splitList } from './adminShared';

const ROLES = ['user', 'support', 'admin'] as const;
const STATUSES = ['active', 'pending_verification', 'pending_approval', 'suspended', 'banned'] as const;

export function AdminUsers(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { user: actor, startImpersonation } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isAdmin = actor?.role === 'admin';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const listQuery = useQuery({
    queryKey: ['admin', 'users', { search, role: roleFilter, status: statusFilter, page }],
    queryFn: () => fetchAdminUsers({ search: search || undefined, role: roleFilter || undefined, status: statusFilter || undefined, page, limit: 15 }),
    staleTime: 10_000,
    retry: 1,
  });
  const plansQuery = useQuery({ queryKey: ['admin', 'plans'], queryFn: fetchAdminPlans, staleTime: 60_000 });
  const plans = plansQuery.data?.items ?? [];
  const error = listQuery.error ? translateApiError(listQuery.error, t) : null;

  const refresh = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
  };

  if (selectedId) {
    return (
      <AdminUserEditor
        userId={selectedId}
        plans={plans.map((plan) => ({ id: plan.id, name: plan.name }))}
        isAdmin={isAdmin}
        actorId={actor?.id ?? ''}
        onBack={() => setSelectedId(null)}
        onChanged={refresh}
        onImpersonated={async () => {
          router.replace('/' as never);
        }}
        startImpersonation={startImpersonation}
      />
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-users">
      <View style={styles.headerRow}>
        <Text variant="h2">{t('admin.users.title')}</Text>
        <Button
          testID="admin-user-new"
          label={t('admin.users.new')}
          icon="person-add-outline"
          size="sm"
          variant={creating ? 'secondary' : 'primary'}
          onPress={() => setCreating((value) => !value)}
        />
      </View>
      {error ? <Banner kind="error" message={error} /> : null}

      {creating ? (
        <AdminUserCreate
          isAdmin={isAdmin}
          plans={plans.map((plan) => ({ id: plan.id, name: plan.name }))}
          onCancel={() => setCreating(false)}
          onCreated={async (id) => {
            setCreating(false);
            await refresh();
            setSelectedId(id);
          }}
        />
      ) : null}

      <Panel>
        <TextField
          testID="admin-users-search"
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={t('admin.users.search')}
          leftIcon="search-outline"
        />
        <ChipRow>
          <Chip label={t('admin.users.allRoles')} active={roleFilter === ''} onPress={() => { setRoleFilter(''); setPage(1); }} />
          {ROLES.map((role) => (
            <Chip key={role} testID={`admin-users-role-${role}`} label={role} active={roleFilter === role} onPress={() => { setRoleFilter(role); setPage(1); }} />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip label={t('admin.users.allStatuses')} active={statusFilter === ''} onPress={() => { setStatusFilter(''); setPage(1); }} />
          {STATUSES.map((status) => (
            <Chip key={status} testID={`admin-users-status-${status}`} label={status} active={statusFilter === status} onPress={() => { setStatusFilter(status); setPage(1); }} />
          ))}
        </ChipRow>
      </Panel>

      {listQuery.isLoading ? (
        <View style={{ gap: 8 }}>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} height={72} radius={12} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {(listQuery.data?.items ?? []).map((user) => (
            <UserRow key={user.id} user={user} onOpen={() => setSelectedId(user.id)} />
          ))}
          {(listQuery.data?.items ?? []).length === 0 ? (
            <Text variant="caption" color="textMuted">
              {t('admin.users.empty')}
            </Text>
          ) : null}
          <View style={styles.pager}>
            <Button label={t('admin.prev')} size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((value) => Math.max(1, value - 1))} />
            <Text variant="caption" color="textMuted">
              {page} / {Math.max(1, Math.ceil((listQuery.data?.total ?? 0) / (listQuery.data?.limit ?? 15)))}
            </Text>
            <Button
              label={t('admin.next')}
              size="sm"
              variant="secondary"
              disabled={page * (listQuery.data?.limit ?? 15) >= (listQuery.data?.total ?? 0)}
              onPress={() => setPage((value) => value + 1)}
            />
          </View>
        </View>
      )}
    </ScrollView>
  );
}

function UserRow({ user, onOpen }: { user: AdminUserRow; onOpen: () => void }): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  return (
    <Pressable
      testID={`admin-user-card-${user.email}`}
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [
        styles.userRow,
        { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.md, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {user.username} <Text variant="caption" color="textMuted">· {user.email}</Text>
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {user.role} · {user.status} · {t('admin.users.sessionsCount', { count: user.activeSessionsCount })}
          {user.planId ? ' · plan' : ''}
          {user.flagFfmpeg ? ' · FFmpeg' : ''}
        </Text>
      </View>
      <Text variant="caption" color="textMuted">
        {formatDateTime(user.lastActiveAt)}
      </Text>
    </Pressable>
  );
}

function AdminUserCreate({
  isAdmin,
  plans,
  onCancel,
  onCreated,
}: {
  isAdmin: boolean;
  plans: Array<{ id: string; name: string }>;
  onCancel: () => void;
  onCreated: (id: string) => Promise<void>;
}): React.JSX.Element {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('user');
  const [flagFfmpeg, setFlagFfmpeg] = useState(false);
  const [maxDevices, setMaxDevices] = useState('');
  const [planId, setPlanId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createAdminUser({
        email: email.trim(),
        username: username.trim(),
        password,
        ...(role !== 'user' ? { role } : {}),
        ...(isAdmin ? { flagFfmpeg } : {}),
        ...(maxDevices.trim() ? { maxDevices: Number(maxDevices) } : {}),
        ...(planId ? { planId } : {}),
      });
      await onCreated(created.id);
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={t('admin.users.new')} testID="admin-user-create-form">
      <View style={styles.formGrid}>
        <TextField testID="admin-user-new-email" label={t('settings.email')} value={email} onChangeText={setEmail} containerStyle={styles.field} />
        <TextField testID="admin-user-new-username" label={t('settings.username')} value={username} onChangeText={setUsername} containerStyle={styles.field} />
        <TextField testID="admin-user-new-password" label={t('settings.newPassword')} value={password} onChangeText={setPassword} secureTextEntry containerStyle={styles.field} />
        <TextField testID="admin-user-new-maxdevices" label={t('admin.users.maxDevices')} value={maxDevices} onChangeText={setMaxDevices} keyboardType="number-pad" containerStyle={styles.field} />
      </View>
      {isAdmin ? (
        <ChipRow>
          {ROLES.map((item) => (
            <Chip key={item} label={item} active={role === item} onPress={() => setRole(item)} />
          ))}
        </ChipRow>
      ) : null}
      {isAdmin ? (
        <ChipRow>
          <Chip
            testID="admin-user-new-ffmpeg"
            label={t('admin.users.ffmpegPermission')}
            active={flagFfmpeg}
            onPress={() => setFlagFfmpeg((value) => !value)}
          />
        </ChipRow>
      ) : null}
      {plans.length > 0 ? (
        <ChipRow>
          <Chip label={t('admin.users.noPlan')} active={planId === ''} onPress={() => setPlanId('')} />
          {plans.map((plan) => (
            <Chip key={plan.id} label={plan.name} active={planId === plan.id} onPress={() => setPlanId(plan.id)} />
          ))}
        </ChipRow>
      ) : null}
      {error ? <Banner kind="error" message={error} /> : null}
      <View style={styles.actions}>
        <Button testID="admin-user-create-submit" label={t('common.save')} size="sm" loading={busy} onPress={() => void submit()} />
        <Button label={t('common.cancel')} size="sm" variant="secondary" onPress={onCancel} />
      </View>
    </Panel>
  );
}

function AdminUserEditor({
  userId,
  plans,
  isAdmin,
  actorId,
  onBack,
  onChanged,
  onImpersonated,
  startImpersonation,
}: {
  userId: string;
  plans: Array<{ id: string; name: string }>;
  isAdmin: boolean;
  actorId: string;
  onBack: () => void;
  onChanged: () => Promise<void>;
  onImpersonated: () => Promise<void>;
  startImpersonation: (userId: string) => Promise<void>;
}): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const detailQuery = useQuery({ queryKey: ['admin', 'user', userId], queryFn: () => fetchAdminUser(userId), staleTime: 5_000, retry: 1 });
  const detail = detailQuery.data;

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('user');
  const [status, setStatus] = useState('active');
  const [maxDevices, setMaxDevices] = useState('');
  const [planId, setPlanId] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [flagFfmpeg, setFlagFfmpeg] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!detail || initialized) return;
    setEmail(detail.email);
    setUsername(detail.username);
    setRole(detail.role);
    setStatus(detail.status);
    setMaxDevices(detail.maxDevices ? String(detail.maxDevices) : '');
    setPlanId(detail.planId ?? '');
    setExpiresAt(detail.expiresAt ? detail.expiresAt.slice(0, 10) : '');
    setMustChangePassword(detail.mustChangePassword);
    setFlagFfmpeg(detail.flagFfmpeg);
    setInitialized(true);
  }, [detail, initialized]);

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'user', userId] });
      await onChanged();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const save = (): void => {
    void run('save', async () => {
      await updateAdminUser(userId, {
        email: email.trim(),
        username: username.trim(),
        role,
        status,
        maxDevices: maxDevices.trim() ? Number(maxDevices) : null,
        planId: planId || null,
        expiresAt: expiresAt.trim() ? expiresAt.trim() : null,
        mustChangePassword,
        ...(isAdmin ? { flagFfmpeg } : {}),
      });
      return t('admin.users.saved');
    });
  };

  const errorMessage = error ?? (detailQuery.error ? translateApiError(detailQuery.error, t) : null);

  if (detailQuery.isLoading || !detail) {
    return (
      <View style={styles.content}>
        {errorMessage ? <Banner kind="error" message={errorMessage} /> : null}
        {!errorMessage ? <Skeleton height={120} radius={12} /> : null}
        <Button label={t('common.back')} icon="arrow-back-outline" variant="secondary" size="sm" onPress={onBack} />
      </View>
    );
  }

  const isSelf = detail.id === actorId;
  const canImpersonate = isAdmin && !isSelf && detail.role !== 'admin' && detail.status === 'active';

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-user-detail">
      <View style={styles.headerRow}>
        <Button testID="admin-user-back" label={t('common.back')} icon="arrow-back-outline" variant="secondary" size="sm" onPress={onBack} />
        <Text variant="h3" numberOfLines={1} style={{ flex: 1 }}>
          {detail.username}
        </Text>
      </View>
      {errorMessage ? <Banner kind="error" message={errorMessage} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}

      <Panel title={t('admin.users.edit')} testID="admin-user-edit-panel">
        <View style={styles.formGrid}>
          <TextField testID="admin-user-email" label={t('settings.email')} value={email} onChangeText={setEmail} containerStyle={styles.field} />
          <TextField testID="admin-user-username" label={t('settings.username')} value={username} onChangeText={setUsername} containerStyle={styles.field} />
          <TextField testID="admin-user-maxdevices" label={t('admin.users.maxDevices')} value={maxDevices} onChangeText={setMaxDevices} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField testID="admin-user-expires" label={t('admin.users.expiresAt')} value={expiresAt} onChangeText={setExpiresAt} placeholder="YYYY-MM-DD" containerStyle={styles.field} />
        </View>
        {isAdmin ? (
          <ChipRow>
            {ROLES.map((item) => (
              <Chip key={item} label={item} active={role === item} onPress={() => setRole(item)} />
            ))}
          </ChipRow>
        ) : null}
        <ChipRow>
          {STATUSES.map((item) => (
            <Chip key={item} label={item} active={status === item} onPress={() => setStatus(item)} />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip label={t('admin.users.mustChangePassword')} active={mustChangePassword} onPress={() => setMustChangePassword((value) => !value)} />
          {isAdmin ? (
            <Chip
              testID="admin-user-ffmpeg"
              label={t('admin.users.ffmpegPermission')}
              active={flagFfmpeg}
              onPress={() => setFlagFfmpeg((value) => !value)}
            />
          ) : null}
        </ChipRow>
        {plans.length > 0 ? (
          <ChipRow>
            <Chip label={t('admin.users.noPlan')} active={planId === ''} onPress={() => setPlanId('')} />
            {plans.map((plan) => (
              <Chip key={plan.id} label={plan.name} active={planId === plan.id} onPress={() => setPlanId(plan.id)} />
            ))}
          </ChipRow>
        ) : null}
        <View style={styles.actions}>
          <Button testID="admin-user-save" label={t('common.save')} size="sm" loading={busy === 'save'} disabled={busy !== null} onPress={save} />
          <Button
            label={t('admin.users.verifyEmail')}
            size="sm"
            variant="secondary"
            loading={busy === 'verify'}
            disabled={busy !== null}
            onPress={() => void run('verify', async () => { await verifyAdminUserEmail(userId); return t('admin.users.verified'); })}
          />
          <Button
            label={t('admin.users.forceChange')}
            size="sm"
            variant="secondary"
            loading={busy === 'force'}
            disabled={busy !== null}
            onPress={() => void run('force', async () => { await forceAdminUserPasswordChange(userId); return t('admin.users.forced'); })}
          />
          <Button
            testID="admin-user-reset"
            label={t('admin.users.resetPassword')}
            size="sm"
            variant="secondary"
            loading={busy === 'reset'}
            disabled={busy !== null}
            onPress={() => void run('reset', async () => {
              const result = await resetAdminUserPassword(userId);
              return result.devResetUrl ? `${t('admin.users.resetSent')} ${result.devResetUrl}` : t('admin.users.resetSent');
            })}
          />
          <Button
            label={t('admin.users.revokeSessions')}
            size="sm"
            variant="secondary"
            loading={busy === 'revoke'}
            disabled={busy !== null}
            onPress={() => void run('revoke', async () => {
              const result = await revokeAdminUserSessions(userId);
              return t('admin.users.revokedCount', { count: result.revoked });
            })}
          />
          {canImpersonate ? (
            <Button
              testID="admin-user-impersonate"
              label={t('admin.users.impersonate')}
              icon="eye-outline"
              size="sm"
              variant="secondary"
              loading={busy === 'impersonate'}
              disabled={busy !== null}
              onPress={() => void run('impersonate', async () => { await startImpersonation(userId); await onImpersonated(); })}
            />
          ) : null}
          {confirmDelete ? (
            <Button
              testID="admin-user-delete-confirm"
              label={t('admin.users.confirmDelete')}
              size="sm"
              variant="danger"
              loading={busy === 'delete'}
              disabled={busy !== null}
              onPress={() => void run('delete', async () => { await deleteAdminUser(userId); onBack(); })}
            />
          ) : (
            <Button
              testID="admin-user-delete"
              label={t('admin.users.delete')}
              size="sm"
              variant="danger"
              disabled={busy !== null}
              onPress={() => setConfirmDelete(true)}
            />
          )}
        </View>
      </Panel>

      <Panel title={t('admin.users.sessions')}>
        {detail.sessions.length === 0 ? (
          <Text variant="caption" color="textMuted">{t('admin.users.noSessions')}</Text>
        ) : (
          detail.sessions.map((session) => (
            <View key={session.id} style={[styles.kvRow, { borderBottomColor: colors.border }]}>
              <Text variant="bodyStrong">{session.deviceName} · {session.deviceType}</Text>
              <Text variant="caption" color="textMuted">
                {session.ip || '—'} · {formatDateTime(session.lastActiveAt)} · {t('admin.users.expires')} {formatDateTime(session.expiresAt)}
              </Text>
            </View>
          ))
        )}
      </Panel>

      <Panel title={t('admin.users.favoritesAndHistory')}>
        <Text variant="caption" color="textMuted">
          {t('admin.users.favoritesCount', { channels: detail.favorites.channels.length, media: detail.favorites.media.length, history: detail.history.length })}
        </Text>
        {detail.favorites.channels.map((channel) => (
          <Text key={channel.id} variant="body">Canal · {channel.number} {channel.name}</Text>
        ))}
        {detail.favorites.media.map((item) => (
          <Text key={item.id} variant="body">VOD · {item.title}</Text>
        ))}
        {detail.history.slice(0, 8).map((item) => (
          <Text key={item.id} variant="caption" color="textMuted">
            {item.mediaTitle ?? '—'} {item.episodeId ? `· ${item.episodeId}` : ''} · {item.completed ? '✓' : `${Math.round((item.durationSeconds > 0 ? item.positionSeconds / item.durationSeconds : 0) * 100)}%`} · {formatDateTime(item.updatedAt)}
          </Text>
        ))}
      </Panel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 12 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 4 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flexGrow: 1, flexBasis: 200, minWidth: 180 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kvRow: { borderBottomWidth: 1, paddingVertical: 6, gap: 2 },
});
