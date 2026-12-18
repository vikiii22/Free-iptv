import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Logo } from './Logo';
import { Screen } from './Screen';
import { Skeleton } from './Skeleton';

interface LoadingScreenProps {
  label?: string;
}

export function LoadingScreen({ label }: LoadingScreenProps): React.JSX.Element {
  const { colors } = useTheme();
  return (
    <Screen>
      <View style={styles.container} accessibilityLabel={label} accessibilityLiveRegion="polite">
        <Logo size={64} />
        <Skeleton width={180} height={12} />
        {label ? (
          <View style={styles.srOnly} />
        ) : null}
        <View style={[styles.bar, { backgroundColor: colors.surface2 }]} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 },
  bar: { width: 120, height: 4, borderRadius: 2, opacity: 0.4 },
  srOnly: { height: 0 },
});
