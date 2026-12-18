import React from 'react';
import { View } from 'react-native';
import { Logo } from '@/components/ui/Logo';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/auth/AuthProvider';

export default function AppHomePlaceholder(): React.JSX.Element {
  const { user } = useAuth();
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
        <Logo size={56} />
        <Text variant="h2" align="center">
          {user?.username ?? ''}
        </Text>
        <Text variant="body" color="textMuted" align="center">
          Cargando inicio…
        </Text>
      </View>
    </Screen>
  );
}
