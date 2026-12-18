import React, { type PropsWithChildren } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Logo } from '@/components/ui/Logo';
import { Text } from '@/components/ui/Text';
import { APP_VERSION } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { LoginBackdrop } from './LoginBackdrop';

export function AuthScreenShell({ children }: PropsWithChildren): React.JSX.Element {
  const { width } = useWindowDimensions();
  const isTv = Boolean(Platform.isTV);
  const wide = isTv || width >= 920;
  const { theme, colors } = useTheme();
  const { t, language } = useI18n();

  return (
    <View style={[styles.root, { flexDirection: wide ? 'row' : 'column', backgroundColor: colors.bg }]}>
      {wide ? (
        <View style={styles.left}>
          <LoginBackdrop>
            <View style={styles.brandContent}>
              <Logo size={46} />
              <View style={styles.brandCopy}>
                <Text
                  variant="label"
                  style={{ color: colors.accent, letterSpacing: 1.6, textTransform: 'uppercase' }}
                >
                  {t('auth.login.brandKicker')}
                </Text>
                <Text variant="display" style={{ color: '#F4F6FF' }}>
                  {theme.login.title[language]}
                </Text>
                <Text variant="body" style={{ color: '#D5DBF5', fontSize: 18, lineHeight: 27 }}>
                  {theme.login.tagline[language]}
                </Text>
              </View>
              <Text variant="caption" style={{ color: '#C9D2F2' }}>
                {t('common.version', { version: APP_VERSION })}
              </Text>
            </View>
          </LoginBackdrop>
        </View>
      ) : null}

      <View style={[styles.right, { backgroundColor: colors.bg }]}>
        {!wide ? (
          <View style={styles.mobileHeader}>
            <Logo size={38} />
          </View>
        ) : null}
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.formMax}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
        <Text variant="caption" color="textMuted" style={styles.version}>
          {t('common.version', { version: APP_VERSION })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  left: { flex: 1.08 },
  right: { flex: 0.92, minWidth: 0 },
  brandContent: {
    flex: 1,
    padding: 44,
    justifyContent: 'space-between',
    gap: 24,
  },
  brandCopy: { gap: 14, maxWidth: 540 },
  mobileHeader: { paddingTop: 16, paddingHorizontal: 24 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 60,
  },
  formMax: { width: '100%', maxWidth: 460 },
  version: { position: 'absolute', right: 18, bottom: 14 },
});
