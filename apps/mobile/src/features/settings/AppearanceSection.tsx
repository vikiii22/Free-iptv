import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { LanguageToggle } from '@/components/ui/LanguageToggle';
import { Text } from '@/components/ui/Text';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useI18n } from '@/i18n';

export function AppearanceSection(): React.JSX.Element {
  const { t } = useI18n();
  return (
    <Card style={styles.card} testID="settings-appearance">
      <View style={styles.header}>
        <Text variant="h3">{t('settings.appearance')}</Text>
        <Text variant="body" color="textMuted">
          {t('settings.appearanceHint')}
        </Text>
      </View>

      <View style={styles.field}>
        <Text variant="label" color="textMuted">
          {t('settings.themeMode')}
        </Text>
        <ThemeToggle />
      </View>

      <View style={styles.field}>
        <Text variant="label" color="textMuted">
          {t('settings.language')}
        </Text>
        <LanguageToggle />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  header: { gap: 4 },
  field: { gap: 8 },
});
