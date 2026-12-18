import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { isNavActive, NAV_ITEMS } from './navItems';

export function BottomTabs(): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('nav.primary')}
      style={[
        styles.root,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 6),
        },
      ]}
    >
      {NAV_ITEMS.map((item) => (
        <BottomTab
          key={item.href}
          item={item}
          active={isNavActive(pathname, item.href)}
          onPress={() => router.push(item.href as never)}
        />
      ))}
    </View>
  );
}

function BottomTab({
  item,
  active,
  onPress,
}: {
  item: (typeof NAV_ITEMS)[number];
  active: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={`tab-${item.testID}`}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={t(item.labelKey)}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.tab}
    >
      <View
        style={[
          styles.iconPill,
          {
            backgroundColor: active ? withAlpha(colors.primary, 0.2) : 'transparent',
            borderColor: focused ? colors.focus : 'transparent',
          },
        ]}
      >
        <Ionicons
          name={active ? item.iconActive : item.icon}
          size={21}
          color={active ? colors.primaryText : colors.textMuted}
        />
      </View>
      <Text
        variant="caption"
        numberOfLines={1}
        style={{
          color: active ? colors.primaryText : colors.textMuted,
          fontSize: 11,
          lineHeight: 14,
        }}
      >
        {t(item.shortLabelKey ?? item.labelKey)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: 1,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 2,
    minHeight: 54,
  },
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
