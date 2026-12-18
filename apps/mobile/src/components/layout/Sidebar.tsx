import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Logo } from '@/components/ui/Logo';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import { AvatarMenu } from './AvatarMenu';
import { isNavActive, NAV_ITEMS, type NavItem } from './navItems';

export function Sidebar(): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <View
      accessibilityRole="menubar"
      accessibilityLabel={t('nav.primary')}
      style={[styles.root, { backgroundColor: colors.surface, borderRightColor: colors.border }]}
    >
      <View style={styles.top}>
        <View style={styles.brand}>
          <Logo size={38} />
        </View>
        <View style={styles.nav}>
          {NAV_ITEMS.map((item) => (
            <SidebarItem
              key={item.href}
              item={item}
              active={isNavActive(pathname, item.href)}
              onPress={() => router.push(item.href as never)}
            />
          ))}
        </View>
      </View>
      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <AvatarMenu showIdentity />
      </View>
    </View>
  );
}

function SidebarItem({
  item,
  active,
  onPress,
}: {
  item: NavItem;
  active: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={item.testID}
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      accessibilityLabel={t(item.labelKey)}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.item,
        {
          borderRadius: radii.md,
          backgroundColor: active
            ? withAlpha(colors.primary, 0.2)
            : pressed
              ? colors.surface2
              : 'transparent',
          borderColor: focused ? colors.focus : 'transparent',
          borderWidth: 2,
        },
      ]}
    >
      {active ? (
        <View style={[styles.activeBar, { backgroundColor: colors.accent, borderRadius: radii.pill }]} />
      ) : null}
      <Ionicons
        name={active ? item.iconActive : item.icon}
        size={21}
        color={active ? colors.primaryText : colors.textMuted}
      />
      <Text
        variant={active ? 'bodyStrong' : 'body'}
        style={{ color: active ? colors.text : colors.textMuted, flexShrink: 1 }}
        numberOfLines={1}
      >
        {t(item.labelKey)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    width: 252,
    borderRightWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 14,
    justifyContent: 'space-between',
  },
  top: { gap: 22 },
  brand: { paddingHorizontal: 8 },
  nav: { gap: 4 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  activeBar: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3 },
  footer: { borderTopWidth: 1, paddingTop: 12 },
});
