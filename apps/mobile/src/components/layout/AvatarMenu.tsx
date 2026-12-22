import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface AvatarMenuProps {
  showIdentity?: boolean;
}

export function AvatarMenu({ showIdentity = false }: AvatarMenuProps): React.JSX.Element {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const wide = Boolean(Platform.isTV) || width >= 1024;
  const triggerRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const skipRestoreRef = useRef(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Al cerrar el modal sin navegar, devolver el foco al trigger del menú en TV.
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return undefined;
    }
    if (!wasOpenRef.current) return undefined;
    wasOpenRef.current = false;
    if (!Platform.isTV || skipRestoreRef.current) {
      skipRestoreRef.current = false;
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      const node = triggerRef.current as unknown as { requestTVFocus?: () => void } | null;
      node?.requestTVFocus?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  if (!user) return <View />;

  const initial = (user.username || user.email || '?').charAt(0).toUpperCase();
  const isStaff = user.role === 'admin' || user.role === 'support';

  const go = (href: string): void => {
    skipRestoreRef.current = true;
    setOpen(false);
    router.push(href as never);
  };

  const handleLogout = async (): Promise<void> => {
    skipRestoreRef.current = true;
    setOpen(false);
    await logout();
    router.replace('/(auth)/login');
  };

  const menuItemStyle = (pressed: boolean, focused: boolean) => [
    styles.menuItem,
    {
      backgroundColor: pressed ? colors.surface2 : 'transparent',
      borderRadius: radii.md,
      borderWidth: 2,
      borderColor: focused ? colors.focus : 'transparent',
    },
  ];

  return (
    <>
      <Pressable
        ref={triggerRef}
        testID="avatar-menu-trigger"
        accessibilityRole="button"
        accessibilityLabel={t('nav.menu')}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={({ pressed, focused }) => [
          styles.trigger,
          showIdentity
            ? styles.triggerWide
            : { padding: 4, borderRadius: radii.pill, alignItems: 'center' },
          {
            borderWidth: 2,
            borderColor: focused ? colors.focus : 'transparent',
            borderRadius: showIdentity ? radii.md : radii.pill,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.avatar,
            { backgroundColor: colors.primary, borderColor: withAlpha(colors.focus, 0.35) },
          ]}
        >
          <Text variant="label" style={{ color: colors.onPrimary }}>
            {initial}
          </Text>
        </View>
        {showIdentity ? (
          <>
            <View style={styles.identity}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {user.username}
              </Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>
                {user.email}
              </Text>
            </View>
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
          </>
        ) : (
          <Ionicons
            name="chevron-down"
            size={12}
            color={colors.textMuted}
            style={styles.chevron}
          />
        )}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityLabel={t('nav.closeMenu')}
          focusable={false}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            accessibilityViewIsModal
            focusable={false}
            style={[
              styles.panel,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.lg,
              },
              wide ? styles.panelWide : styles.panelMobile,
            ]}
          >
            <View style={styles.menuHeader}>
              <View style={[styles.avatar, styles.avatarLarge, { backgroundColor: colors.primary }]}>
                <Text variant="h3" style={{ color: colors.onPrimary }}>
                  {initial}
                </Text>
              </View>
              <View style={styles.identity}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {user.username}
                </Text>
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {user.email}
                </Text>
                <View
                  style={[
                    styles.roleBadge,
                    { backgroundColor: withAlpha(colors.accent, 0.16), borderColor: withAlpha(colors.accent, 0.4) },
                  ]}
                >
                  <Text variant="caption" style={{ color: colors.accent }}>
                    {user.role.toUpperCase()}
                  </Text>
                </View>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Pressable
              testID="menu-settings"
              accessibilityRole="menuitem"
              hasTVPreferredFocus={open}
              onPress={() => go('/settings')}
              style={({ pressed, focused }) => menuItemStyle(pressed, focused)}
            >
              <Ionicons name="settings-outline" size={19} color={colors.text} />
              <Text variant="body">{t('nav.settings')}</Text>
            </Pressable>

            {isStaff ? (
              <Pressable
                testID="menu-admin"
                accessibilityRole="menuitem"
                onPress={() => go('/admin')}
                style={({ pressed, focused }) => menuItemStyle(pressed, focused)}
              >
                <Ionicons name="shield-checkmark-outline" size={19} color={colors.text} />
                <Text variant="body">{t('nav.admin')}</Text>
              </Pressable>
            ) : null}

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Pressable
              testID="menu-logout"
              accessibilityRole="menuitem"
              onPress={() => void handleLogout()}
              style={({ pressed, focused }) => menuItemStyle(pressed, focused)}
            >
              <Ionicons name="log-out-outline" size={19} color={colors.danger} />
              <Text variant="body" color="danger">
                {t('nav.logout')}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  triggerWide: {
    paddingVertical: 8,
    paddingHorizontal: 8,
    marginHorizontal: -8,
    borderRadius: 14,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLarge: { width: 44, height: 44, borderRadius: 22, borderWidth: 0 },
  chevron: { position: 'absolute', right: -4, bottom: -2 },
  identity: { flex: 1, minWidth: 0 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(3, 6, 16, 0.62)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  panel: { borderWidth: 1, padding: 8, gap: 2, shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 24, elevation: 12 },
  panelWide: { width: 300, alignSelf: 'flex-start', marginBottom: 8 },
  panelMobile: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  menuHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, paddingBottom: 12 },
  roleBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  divider: { height: 1, marginVertical: 6, opacity: 0.7 },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 44,
  },
});
