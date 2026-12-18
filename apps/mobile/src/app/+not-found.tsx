import { Link } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Logo } from '@/components/ui/Logo';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';

export default function NotFoundScreen(): React.JSX.Element {
  const { t } = useI18n();
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <Logo size={56} />
        <Text variant="h2" align="center">
          404
        </Text>
        <Link href="/" style={{ padding: 12 }}>
          <Text variant="bodyStrong" color="primaryText">
            {t('placeholder.backHome')}
          </Text>
        </Link>
      </View>
    </Screen>
  );
}
