import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { Text } from './Text';

export type BannerKind = 'error' | 'success' | 'info' | 'warning';

interface BannerProps {
  kind?: BannerKind;
  message: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Banner({ kind = 'info', message, style, testID }: BannerProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const config: Record<BannerKind, { color: string; icon: keyof typeof Ionicons.glyphMap }> = {
    error: { color: colors.danger, icon: 'alert-circle' },
    success: { color: colors.success, icon: 'checkmark-circle' },
    info: { color: colors.focus, icon: 'information-circle' },
    warning: { color: colors.warning, icon: 'warning' },
  };
  const { color, icon } = config[kind];
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        {
          backgroundColor: withAlpha(color, 0.13),
          borderColor: withAlpha(color, 0.5),
          borderRadius: radii.md,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={20} color={color} style={styles.icon} />
      <Text variant="body" style={styles.text}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderWidth: 1,
    alignSelf: 'stretch',
  },
  icon: { marginTop: 1 },
  text: { flex: 1, flexShrink: 1 },
});
