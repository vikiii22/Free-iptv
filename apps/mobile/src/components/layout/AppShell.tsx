import React, { type PropsWithChildren } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Logo } from '@/components/ui/Logo';
import { useTheme } from '@/theme/ThemeProvider';
import { AvatarMenu } from './AvatarMenu';
import { BottomTabs } from './BottomTabs';
import { Sidebar } from './Sidebar';

export function AppShell({ children }: PropsWithChildren): React.JSX.Element {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const wide = Boolean(Platform.isTV) || width >= 1024;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, flexDirection: wide ? 'row' : 'column' }]}>
      {wide ? <Sidebar /> : null}
      <View style={[styles.body, { backgroundColor: colors.bg }]}>
        {!wide ? (
          <View
            style={[
              styles.mobileTopBar,
              { backgroundColor: colors.surface, borderBottomColor: colors.border },
            ]}
          >
            <Logo size={30} />
            <AvatarMenu />
          </View>
        ) : null}
        <View style={styles.content}>{children}</View>
      </View>
      {!wide ? <BottomTabs /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, minWidth: 0 },
  content: { flex: 1, minHeight: 0 },
  mobileTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
});
