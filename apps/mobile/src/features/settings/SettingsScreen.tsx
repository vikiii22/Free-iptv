import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { APP_VERSION } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { AddonsManager } from '@/features/addons/AddonsManager';
import { AppearanceSection } from './AppearanceSection';
import { DevicesSection } from './DevicesSection';
import { ParentalSection } from './ParentalSection';
import { PasswordSection } from './PasswordSection';
import { PlayerSection } from './PlayerSection';
import { ProfileSection } from './ProfileSection';

export function SettingsScreen(): React.JSX.Element {
  const { user, logout, logoutAll } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const padding = width < 640 ? 16 : 28;
  const [busy, setBusy] = useState<'logout' | 'logoutAll' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isStaff = user?.role === 'admin' || user?.role === 'support';

  const handleLogout = async (): Promise<void> => {
    if (busy) return;
    setError(null);
    setBusy('logout');
    try {
      await logout();
      router.replace('/(auth)/login');
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const handleLogoutAll = async (): Promise<void> => {
    if (busy) return;
    setError(null);
    setBusy('logoutAll');
    try {
      await logoutAll();
      router.replace('/(auth)/login');
    } catch (caught) {
      setError(translateApiError(caught, t));
      setBusy(null);
    }
  };

  return (
    <ScrollView
      testID="settings-screen"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.scroll, { padding }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.container}>
        <View style={styles.pageHeader}>
          <Text variant="h1">{t('settings.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('settings.subtitle')}
          </Text>
        </View>

        {error ? <Banner kind="error" message={error} /> : null}

        <ProfileSection />
        <AppearanceSection />
        <PlayerSection />
        <PasswordSection />
        <ParentalSection />
        <DevicesSection />

        <Card style={styles.card} testID="settings-my-sources">
          <View style={styles.header}>
            <Text variant="h3">{t('settings.mySources')}</Text>
            <Text variant="body" color="textMuted">
              {t('settings.mySourcesHint')}
            </Text>
          </View>
          <Button
            testID="settings-open-my-sources"
            label={t('settings.mySourcesOpen')}
            icon="list-outline"
            variant="secondary"
            onPress={() => router.push('/my-sources' as never)}
          />
        </Card>

        <Card style={styles.card} testID="settings-my-addons">
          <View style={styles.header}>
            <Text variant="h3">{t('settings.myAddons')}</Text>
            <Text variant="body" color="textMuted">
              {t('settings.myAddonsHint')}
            </Text>
          </View>
          <AddonsManager testIDPrefix="settings-addon" />
        </Card>

        <Card style={styles.card} testID="settings-addons">
          <View style={styles.header}>
            <Text variant="h3">{t('settings.addons')}</Text>
            <Text variant="body" color="textMuted">
              {t('settings.addonsHint')}
            </Text>
          </View>
          <Button
            testID="settings-open-addons"
            label={t('settings.addonsOpen')}
            icon="extension-puzzle-outline"
            variant="secondary"
            onPress={() => router.push('/addons' as never)}
          />
        </Card>

        {isStaff ? (
          <Card style={styles.card} testID="settings-admin">
            <View style={styles.header}>
              <Text variant="h3">{t('settings.adminPanel')}</Text>
              <Text variant="body" color="textMuted">
                {t('settings.adminHint')}
              </Text>
            </View>
            <Button
              testID="settings-open-admin"
              label={t('settings.adminOpen')}
              icon="shield-checkmark-outline"
              variant="secondary"
              onPress={() => router.push('/admin' as never)}
            />
          </Card>
        ) : null}

        <Card style={styles.card} testID="settings-session-actions">
          <View style={styles.header}>
            <Text variant="h3">{t('nav.logout')}</Text>
            <Text variant="body" color="textMuted">
              {t('settings.devicesHint')}
            </Text>
          </View>
          <View style={styles.actions}>
            <Button
              testID="settings-logout"
              label={t('settings.logout')}
              icon="log-out-outline"
              variant="secondary"
              loading={busy === 'logout'}
              disabled={busy !== null}
              onPress={() => void handleLogout()}
            />
            <Button
              testID="settings-logout-all"
              label={t('settings.logoutAll')}
              icon="log-out-outline"
              variant="danger"
              loading={busy === 'logoutAll'}
              disabled={busy !== null}
              onPress={() => void handleLogoutAll()}
            />
          </View>
        </Card>

        <Text variant="caption" color="textMuted" align="center" style={styles.version}>
          {t('settings.version', { version: APP_VERSION })}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: 'center', paddingBottom: 40 },
  container: { width: '100%', maxWidth: 920, gap: 18 },
  pageHeader: { gap: 4 },
  card: { gap: 16 },
  header: { gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  version: { marginTop: 6 },
});
