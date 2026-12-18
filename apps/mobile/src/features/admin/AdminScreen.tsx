import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/auth/AuthProvider';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { AdminAddons } from './AdminAddons';
import { AdminAppearance } from './AdminAppearance';
import { AdminAudit, AdminOutbox } from './AdminAuditOutbox';
import { AdminContent } from './AdminContent';
import { AdminDashboard } from './AdminDashboard';
import { AdminPlans } from './AdminPlans';
import { AdminSettings } from './AdminSettings';
import { AdminUsers } from './AdminUsers';
import { Chip, ChipRow } from './adminShared';

type AdminTab = 'dashboard' | 'users' | 'plans' | 'content' | 'addons' | 'appearance' | 'settings' | 'audit' | 'outbox';

export function AdminScreen(): React.JSX.Element {
  const { user } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const isStaff = user?.role === 'admin' || user?.role === 'support';
  const isAdmin = user?.role === 'admin';

  if (!isStaff) {
    return (
      <View style={[styles.denied, { backgroundColor: colors.bg }]} testID="admin-denied">
        <Ionicons name="lock-closed-outline" size={34} color={colors.textMuted} />
        <Text variant="h2">{t('admin.noAccess')}</Text>
        <Text variant="body" color="textMuted" align="center">{t('admin.noAccessHint')}</Text>
      </View>
    );
  }

  const tabs: Array<[AdminTab, string]> = [
    ['dashboard', t('admin.tabs.dashboard')],
    ['users', t('admin.tabs.users')],
    ...(isAdmin ? ([['plans', t('admin.tabs.plans')]] as Array<[AdminTab, string]>) : []),
    ['content', t('admin.tabs.content')],
    ['addons', t('admin.tabs.addons')],
    ['appearance', t('admin.tabs.appearance')],
    ['settings', t('admin.tabs.settings')],
    ['audit', t('admin.tabs.audit')],
    ['outbox', t('admin.tabs.outbox')],
  ];

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} testID="admin-screen">
      <View style={[styles.top, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {tabs.map(([key, label]) => (
              <Chip key={key} testID={`admin-tab-${key}`} label={label} active={tab === key} onPress={() => setTab(key)} />
            ))}
          </View>
        </ScrollView>
      </View>
      <View style={styles.body}>
        {tab === 'dashboard' ? <AdminDashboard /> : null}
        {tab === 'users' ? <AdminUsers /> : null}
        {tab === 'plans' && isAdmin ? <AdminPlans /> : null}
        {tab === 'content' ? <AdminContent /> : null}
        {tab === 'addons' ? <AdminAddons /> : null}
        {tab === 'appearance' ? <AdminAppearance /> : null}
        {tab === 'settings' ? <AdminSettings /> : null}
        {tab === 'audit' ? <AdminAudit /> : null}
        {tab === 'outbox' ? <AdminOutbox /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { borderBottomWidth: 1, paddingVertical: 10, paddingHorizontal: 16 },
  tabsRow: { alignItems: 'center' },
  body: { flex: 1, minHeight: 0 },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 28 },
});
