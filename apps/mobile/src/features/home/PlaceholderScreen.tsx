import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { IoniconName } from '@/components/layout/navItems';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface PlaceholderScreenProps {
  icon: IoniconName;
  titleKey: string;
  messageKey: string;
  phase?: number;
  testID?: string;
}

export function PlaceholderScreen({
  icon,
  titleKey,
  messageKey,
  phase,
  testID = 'placeholder',
}: PlaceholderScreenProps): React.JSX.Element {
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const router = useRouter();

  return (
    <ScrollView
      testID={testID}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.scroll}
    >
      <Card style={styles.card}>
        <View style={[styles.iconCircle, { backgroundColor: withAlpha(colors.primary, 0.16) }]}>
          <Ionicons name={icon} size={34} color={colors.primaryText} />
        </View>
        {phase ? (
          <View
            style={[
              styles.badge,
              {
                backgroundColor: withAlpha(colors.accent, 0.14),
                borderColor: withAlpha(colors.accent, 0.4),
                borderRadius: radii.pill,
              },
            ]}
          >
            <Text variant="caption" style={{ color: colors.accent }}>
              {t('home.phaseBadge', { phase })}
            </Text>
          </View>
        ) : null}
        <Text variant="h2" align="center">
          {t(titleKey)}
        </Text>
        <Text variant="body" color="textMuted" align="center" style={styles.message}>
          {t(messageKey)}
        </Text>
        <Button
          testID={`${testID}-back`}
          label={t('placeholder.backHome')}
          icon="arrow-back-outline"
          variant="secondary"
          onPress={() => router.push('/')}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 560, alignItems: 'center', gap: 14, paddingVertical: 32 },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: { paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1 },
  message: { maxWidth: 420 },
});
