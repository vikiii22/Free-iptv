import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useI18n } from '@/i18n';
import { useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { Text } from './Text';

const OPTIONS: Array<{ value: ThemeMode; labelKey: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'dark', labelKey: 'common.dark', icon: 'moon-outline' },
  { value: 'light', labelKey: 'common.light', icon: 'sunny-outline' },
  { value: 'system', labelKey: 'common.system', icon: 'contrast-outline' },
];

export function ThemeToggle(): React.JSX.Element {
  const { colors, radii, mode, setMode } = useTheme();
  const { t } = useI18n();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('settings.themeMode')}
      style={[
        styles.container,
        { backgroundColor: colors.surface2, borderColor: colors.border, borderRadius: radii.pill },
      ]}
    >
      {OPTIONS.map((option) => {
        const active = mode === option.value;
        return (
          <Pressable
            key={option.value}
            testID={`theme-option-${option.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, checked: active }}
            accessibilityLabel={t(option.labelKey)}
            onPress={() => void setMode(option.value)}
            style={[
              styles.option,
              {
                borderRadius: radii.pill,
                backgroundColor: active ? colors.primary : 'transparent',
              },
            ]}
          >
            <Ionicons name={option.icon} size={16} color={active ? colors.onPrimary : colors.textMuted} />
            <Text variant="label" style={{ color: active ? colors.onPrimary : colors.textMuted }}>
              {t(option.labelKey)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    gap: 4,
    borderWidth: 1,
    alignSelf: 'stretch',
  },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 8,
    minHeight: 40,
  },
});
