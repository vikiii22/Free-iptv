import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useBootstrapInfo } from '@/api/bootstrap';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Logo } from '@/components/ui/Logo';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { AvatarMenu } from './AvatarMenu';
import { BottomTabs } from './BottomTabs';
import { Sidebar } from './Sidebar';
import { TvImmersiveContext } from './TvImmersiveContext';

export function AppShell({ children }: PropsWithChildren): React.JSX.Element {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const { t } = useI18n();
  const { user, isImpersonating, stopImpersonation, logout } = useAuth();
  const bootstrap = useBootstrapInfo();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const [immersive, setImmersive] = useState(false);
  const immersiveValue = useMemo(() => ({ immersive, setImmersive }), [immersive]);
  const wide = Boolean(Platform.isTV) || width >= 1024;
  const maintenance = bootstrap.data?.maintenance;

  useEffect(() => {
    setImmersive(false);
  }, [pathname]);

  const handleStopImpersonation = useCallback(async (): Promise<void> => {
    if (stopping) return;
    setStopping(true);
    setStopError(null);
    try {
      await stopImpersonation();
      queryClient.clear();
      router.replace('/(app)/admin' as never);
    } catch (error) {
      setStopError(translateApiError(error, t));
    } finally {
      setStopping(false);
    }
  }, [queryClient, router, stopImpersonation, stopping, t]);

  if (maintenance?.enabled && user?.role !== 'admin') {
    return (
      <View style={[styles.maintenanceRoot, { backgroundColor: colors.bg }]} testID="maintenance-screen">
        <View
          style={[
            styles.maintenanceCard,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20 },
          ]}
        >
          <View style={[styles.maintenanceIcon, { backgroundColor: withAlpha(colors.warning, 0.16) }]}>
            <Ionicons name="construct-outline" size={34} color={colors.warning} />
          </View>
          <Text variant="h1" align="center">
            {t('maintenance.title')}
          </Text>
          <Text variant="body" color="textMuted" align="center" testID="maintenance-message">
            {maintenance.message?.trim() || t('maintenance.defaultMessage')}
          </Text>
          <Pressable
            testID="maintenance-logout"
            accessibilityRole="button"
            onPress={() => void logout()}
            style={[styles.maintenanceButton, { borderColor: colors.border, backgroundColor: colors.surface2, borderRadius: 12 }]}
          >
            <Ionicons name="log-out-outline" size={18} color={colors.text} />
            <Text variant="bodyStrong">{t('nav.logout')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <TvImmersiveContext.Provider value={immersiveValue}>
      <View style={[styles.root, { backgroundColor: colors.bg, flexDirection: wide && !immersive ? 'row' : 'column' }]}>
        {wide && !immersive ? <Sidebar /> : null}
        <View style={[styles.body, { backgroundColor: colors.bg }]}>
          {!wide ? (
          <View
            style={[
              styles.mobileTopBar,
              { backgroundColor: colors.surface, borderBottomColor: colors.border },
            ]}
          >
            <Logo size={30} />
            <AvatarMenu />
          </View>
        ) : null}
        {maintenance?.enabled && user?.role === 'admin' ? (
          <View
            testID="maintenance-banner"
            style={[styles.banner, { backgroundColor: withAlpha(colors.warning, 0.16), borderBottomColor: withAlpha(colors.warning, 0.4) }]}
          >
            <Ionicons name="construct-outline" size={16} color={colors.warning} />
            <Text variant="caption" style={{ color: colors.warning, flex: 1 }}>
              {t('maintenance.adminBanner', { message: maintenance.message?.trim() || '' })}
            </Text>
          </View>
        ) : null}
        {isImpersonating && user ? (
          <View
            testID="impersonation-banner"
            style={[styles.banner, { backgroundColor: withAlpha(colors.primary, 0.2), borderBottomColor: withAlpha(colors.primary, 0.5) }]}
          >
            <Ionicons name="eye-outline" size={16} color={colors.primaryText} />
            <Text variant="caption" color="primaryText" style={{ flex: 1 }} numberOfLines={2}>
              {stopError ?? t('impersonation.banner', { username: user.username })}
            </Text>
            <Pressable
              testID="stop-impersonation"
              accessibilityRole="button"
              disabled={stopping}
              onPress={() => void handleStopImpersonation()}
              style={[styles.stopButton, { borderColor: colors.primary, backgroundColor: colors.primary, borderRadius: 999 }]}
            >
              <Text variant="caption" style={{ color: colors.onPrimary, fontWeight: '700' }}>
                {stopping ? t('impersonation.stopping') : t('impersonation.stop')}
              </Text>
            </Pressable>
          </View>
        ) : null}
        <View style={styles.content}>{children}</View>
      </View>
        {!wide ? <BottomTabs /> : null}
      </View>
    </TvImmersiveContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, minWidth: 0 },
  content: { flex: 1, minHeight: 0 },
  mobileTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  stopButton: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  maintenanceRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  maintenanceCard: {
    width: '100%',
    maxWidth: 460,
    alignItems: 'center',
    gap: 14,
    padding: 28,
    borderWidth: 1,
  },
  maintenanceIcon: { width: 68, height: 68, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  maintenanceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderWidth: 1,
    marginTop: 6,
  },
});
