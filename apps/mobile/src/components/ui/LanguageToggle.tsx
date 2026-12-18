import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useI18n, type AppLanguage } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

const OPTIONS: Array<{ value: AppLanguage; labelKey: string }> = [
  { value: 'es', labelKey: 'common.spanish' },
  { value: 'en', labelKey: 'common.english' },
];

export function LanguageToggle(): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { language, setLanguage, t } = useI18n();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('settings.language')}
      style={[
        styles.container,
        { backgroundColor: colors.surface2, borderColor: colors.border, borderRadius: radii.pill },
      ]}
    >
      {OPTIONS.map((option) => {
        const active = language === option.value;
        return (
          <Pressable
            key={option.value}
            testID={`language-option-${option.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, checked: active }}
            accessibilityLabel={t(option.labelKey)}
            onPress={() => void setLanguage(option.value)}
            style={[
              styles.option,
              { borderRadius: radii.pill, backgroundColor: active ? colors.primary : 'transparent' },
            ]}
          >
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
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    minHeight: 40,
  },
});
