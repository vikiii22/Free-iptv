import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { APP_VERSION } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

export default function IndexPlaceholder(): React.JSX.Element {
  const { theme, colors } = useTheme();
  const { t } = useI18n();
  const router = useRouter();

  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 }}>
        <Logo size={72} />
        <Text variant="h2" align="center">
          {theme.login.title.es}
        </Text>
        <Text variant="body" color="textMuted" align="center">
          {t('common.version', { version: APP_VERSION })}
        </Text>
        <Skeleton width={220} height={14} />
        <Button
          label={theme.brand.name}
          onPress={() => router.replace('/')}
          style={{ backgroundColor: colors.primary }}
        />
      </View>
    </Screen>
  );
}
