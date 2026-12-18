import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchAdminSettings,
  testAdminSmtp,
  testAdminTmdbKey,
  updateAdminSettings,
  updateAdminSmtp,
  updateAdminTmdbKey,
} from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { Chip, ChipRow, Panel, splitList } from './adminShared';

export function AdminSettings(): React.JSX.Element {
  const { t } = useI18n();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'settings'], queryFn: fetchAdminSettings, staleTime: 15_000 });
  const settings = query.data?.settings;

  const [registrationMode, setRegistrationMode] = useState<'open' | 'invite' | 'approval'>('open');
  const [requireEmailVerification, setRequireEmailVerification] = useState(true);
  const [defaultMaxDevices, setDefaultMaxDevices] = useState('3');
  const [accessTokenTtlSeconds, setAccessTokenTtlSeconds] = useState('900');
  const [refreshTtlDays, setRefreshTtlDays] = useState('30');
  const [refreshTtlHoursShort, setRefreshTtlHoursShort] = useState('12');
  const [maxLoginAttempts, setMaxLoginAttempts] = useState('5');
  const [lockoutMinutes, setLockoutMinutes] = useState('15');
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [tmdbKey, setTmdbKey] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [smtpTestTo, setSmtpTestTo] = useState('');
  const [seriesPatterns, setSeriesPatterns] = useState('');
  const [seriesGroups, setSeriesGroups] = useState('');
  const [vodGroups, setVodGroups] = useState('');
  const [vodExtensions, setVodExtensions] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!settings || initialized) return;
    setRegistrationMode(settings.registrationMode);
    setRequireEmailVerification(settings.requireEmailVerification);
    setDefaultMaxDevices(String(settings.defaultMaxDevices));
    setAccessTokenTtlSeconds(String(settings.accessTokenTtlSeconds));
    setRefreshTtlDays(String(settings.refreshTtlDays));
    setRefreshTtlHoursShort(String(settings.refreshTtlHoursShort));
    setMaxLoginAttempts(String(settings.maxLoginAttempts));
    setLockoutMinutes(String(settings.lockoutMinutes));
    setMaintenanceEnabled(settings.maintenance.enabled);
    setMaintenanceMessage(settings.maintenance.message);
    setSmtpHost(settings.smtp.host);
    setSmtpPort(String(settings.smtp.port));
    setSmtpSecure(settings.smtp.secure);
    setSmtpUser(settings.smtp.user);
    setSmtpFrom(settings.smtp.from);
    setSeriesPatterns(settings.classification.seriesPatterns.join('\n'));
    setSeriesGroups(settings.classification.seriesGroups.join(', '));
    setVodGroups(settings.classification.vodGroups.join(', '));
    setVodExtensions(settings.classification.vodExtensions.join(', '));
    setInitialized(true);
  }, [settings, initialized]);

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      setInitialized(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      await queryClient.invalidateQueries({ queryKey: ['public', 'bootstrap'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const saveGlobal = (): void => {
    void run('global', async () => {
      await updateAdminSettings({
        registrationMode,
        requireEmailVerification,
        defaultMaxDevices: Number(defaultMaxDevices),
        accessTokenTtlSeconds: Number(accessTokenTtlSeconds),
        refreshTtlDays: Number(refreshTtlDays),
        refreshTtlHoursShort: Number(refreshTtlHoursShort),
        maxLoginAttempts: Number(maxLoginAttempts),
        lockoutMinutes: Number(lockoutMinutes),
        maintenance: { enabled: maintenanceEnabled, message: maintenanceMessage },
      });
      return t('admin.settings.saved');
    });
  };

  const saveClassification = (): void => {
    void run('classification', async () => {
      await updateAdminSettings({
        classification: {
          seriesPatterns: seriesPatterns.split('\n').map((value) => value.trim()).filter(Boolean),
          seriesGroups: splitList(seriesGroups),
          vodGroups: splitList(vodGroups),
          vodExtensions: splitList(vodExtensions),
        },
      });
      return t('admin.settings.classificationSaved');
    });
  };

  const saveSmtp = (): void => {
    void run('smtp', async () => {
      await updateAdminSmtp({
        host: smtpHost.trim(),
        port: Number(smtpPort) || 587,
        secure: smtpSecure,
        user: smtpUser.trim(),
        from: smtpFrom.trim(),
        ...(smtpPassword ? { password: smtpPassword } : {}),
      });
      setSmtpPassword('');
      return t('admin.settings.smtpSaved');
    });
  };

  const errorMessage = error ?? (query.error ? translateApiError(query.error, t) : null);

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-settings">
      <Text variant="h2">{t('admin.settings.title')}</Text>
      {errorMessage ? <Banner kind="error" message={errorMessage} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      {query.isLoading ? <Skeleton height={160} radius={12} /> : null}

      <Panel title={t('admin.settings.global')} testID="admin-settings-global">
        <Text variant="label" color="textMuted">{t('admin.settings.registrationMode')}</Text>
        <ChipRow>
          {(['open', 'invite', 'approval'] as const).map((mode) => (
            <Chip key={mode} testID={`admin-reg-mode-${mode}`} label={mode} active={registrationMode === mode} disabled={!isAdmin} onPress={() => setRegistrationMode(mode)} />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip
            testID="admin-require-email"
            label={t('admin.settings.requireEmailVerification')}
            active={requireEmailVerification}
            disabled={!isAdmin}
            onPress={() => setRequireEmailVerification((value) => !value)}
          />
        </ChipRow>
        <View style={styles.twoCols}>
          <TextField label={t('admin.settings.defaultMaxDevices')} value={defaultMaxDevices} onChangeText={setDefaultMaxDevices} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label={t('admin.settings.accessTokenTtl')} value={accessTokenTtlSeconds} onChangeText={setAccessTokenTtlSeconds} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label={t('admin.settings.refreshTtlDays')} value={refreshTtlDays} onChangeText={setRefreshTtlDays} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label={t('admin.settings.refreshTtlHours')} value={refreshTtlHoursShort} onChangeText={setRefreshTtlHoursShort} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label={t('admin.settings.maxLoginAttempts')} value={maxLoginAttempts} onChangeText={setMaxLoginAttempts} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label={t('admin.settings.lockoutMinutes')} value={lockoutMinutes} onChangeText={setLockoutMinutes} keyboardType="number-pad" containerStyle={styles.field} />
        </View>
        <View style={styles.twoCols}>
          <Chip testID="admin-maintenance-toggle" label={t('admin.settings.maintenance')} active={maintenanceEnabled} disabled={!isAdmin} onPress={() => setMaintenanceEnabled((value) => !value)} />
          <TextField
            testID="admin-maintenance-message"
            label={t('admin.settings.maintenanceMessage')}
            value={maintenanceMessage}
            onChangeText={setMaintenanceMessage}
            containerStyle={{ flex: 1, minWidth: 220 }}
          />
        </View>
        <View style={styles.actions}>
          <Button testID="admin-settings-save" label={t('common.save')} size="sm" loading={busy === 'global'} disabled={!isAdmin || busy !== null} onPress={saveGlobal} />
        </View>
      </Panel>

      <Panel title="TMDB" testID="admin-settings-tmdb">
        <Text variant="caption" color="textMuted">
          {settings?.tmdb.hasTmdbKey ? t('admin.settings.tmdbConfigured') : t('admin.settings.tmdbNotConfigured')}
        </Text>
        <TextField testID="admin-tmdb-key" label={t('admin.settings.tmdbKey')} value={tmdbKey} onChangeText={setTmdbKey} secureTextEntry autoCapitalize="none" placeholder="API key" />
        <View style={styles.actions}>
          <Button
            testID="admin-tmdb-save"
            label={t('common.save')}
            size="sm"
            disabled={!isAdmin || busy !== null}
            loading={busy === 'tmdb'}
            onPress={() => void run('tmdb', async () => { await updateAdminTmdbKey(tmdbKey.trim()); setTmdbKey(''); return t('admin.settings.tmdbSaved'); })}
          />
          <Button
            testID="admin-tmdb-test"
            label={t('admin.settings.testConnection')}
            size="sm"
            variant="secondary"
            disabled={busy !== null}
            loading={busy === 'tmdbTest'}
            onPress={() => void run('tmdbTest', async () => {
              const result = await testAdminTmdbKey(tmdbKey.trim() || undefined);
              return `${result.ok ? 'OK' : 'ERROR'}: ${result.message}`;
            })}
          />
        </View>
      </Panel>

      <Panel title="SMTP" testID="admin-settings-smtp">
        <View style={styles.twoCols}>
          <TextField label="Host" value={smtpHost} onChangeText={setSmtpHost} containerStyle={styles.field} />
          <TextField label="Port" value={smtpPort} onChangeText={setSmtpPort} keyboardType="number-pad" containerStyle={styles.field} />
          <TextField label={t('settings.username')} value={smtpUser} onChangeText={setSmtpUser} containerStyle={styles.field} />
          <TextField label={t('admin.settings.from')} value={smtpFrom} onChangeText={setSmtpFrom} containerStyle={styles.field} />
          <TextField label={t('admin.settings.smtpPassword')} value={smtpPassword} onChangeText={setSmtpPassword} secureTextEntry containerStyle={styles.field} placeholder={settings?.smtp.hasPassword ? '••••••' : ''} />
        </View>
        <ChipRow>
          <Chip label="TLS/SSL" active={smtpSecure} disabled={!isAdmin} onPress={() => setSmtpSecure((value) => !value)} />
        </ChipRow>
        <View style={styles.actions}>
          <Button testID="admin-smtp-save" label={t('common.save')} size="sm" loading={busy === 'smtp'} disabled={!isAdmin || busy !== null} onPress={saveSmtp} />
        </View>
        <TextField testID="admin-smtp-test-to" label={t('admin.settings.testTo')} value={smtpTestTo} onChangeText={setSmtpTestTo} keyboardType="email-address" autoCapitalize="none" />
        <View style={styles.actions}>
          <Button
            testID="admin-smtp-test"
            label={t('admin.settings.sendTest')}
            size="sm"
            variant="secondary"
            loading={busy === 'smtpTest'}
            disabled={!isAdmin || !smtpTestTo.trim() || busy !== null}
            onPress={() => void run('smtpTest', async () => {
              const result = await testAdminSmtp(smtpTestTo.trim());
              return `${t('admin.settings.testResult')}: ${result.status}`;
            })}
          />
        </View>
      </Panel>

      <Panel title={t('admin.settings.classification')} testID="admin-settings-classification">
        <TextField label={t('admin.settings.seriesPatterns')} value={seriesPatterns} onChangeText={setSeriesPatterns} multiline autoCapitalize="none" hint={t('admin.settings.linesHint')} />
        <TextField label={t('admin.settings.seriesGroups')} value={seriesGroups} onChangeText={setSeriesGroups} hint={t('admin.settings.commasHint')} />
        <TextField label={t('admin.settings.vodGroups')} value={vodGroups} onChangeText={setVodGroups} hint={t('admin.settings.commasHint')} />
        <TextField label={t('admin.settings.vodExtensions')} value={vodExtensions} onChangeText={setVodExtensions} hint={t('admin.settings.commasHint')} />
        <View style={styles.actions}>
          <Button testID="admin-classification-save" label={t('common.save')} size="sm" loading={busy === 'classification'} disabled={!isAdmin || busy !== null} onPress={saveClassification} />
        </View>
      </Panel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  twoCols: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' },
  field: { flexGrow: 1, flexBasis: 150, minWidth: 130 },
});
