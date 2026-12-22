import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import {
  getRememberedIdentifier,
  getRememberedPassword,
  setRememberedIdentifier,
  setRememberedPassword,
} from '@/api/tokenStore';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { PasswordField } from '@/components/ui/PasswordField';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { AuthScreenShell } from './AuthScreenShell';

export function LoginScreen(): React.JSX.Element {
  const { login } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([getRememberedIdentifier(), getRememberedPassword()]).then(([savedIdentifier, savedPassword]) => {
      if (!active) return;
      if (savedIdentifier) setIdentifier((current) => current || savedIdentifier);
      if (savedPassword) setPassword((current) => current || savedPassword);
      if (savedIdentifier || savedPassword) setRememberMe(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRememberChange = (checked: boolean): void => {
    setRememberMe(checked);
    if (!checked) {
      void setRememberedIdentifier(null);
      void setRememberedPassword(null);
    }
  };

  const handleSubmit = async (): Promise<void> => {
    if (submitting) return;
    setError(null);
    if (!identifier.trim() || !password) {
      setError(t('auth.errors.VALIDATION_ERROR'));
      return;
    }
    setSubmitting(true);
    try {
      await login({ identifier, password, rememberMe });
      router.replace('/(app)');
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenShell>
      <Card style={styles.card}>
        <View style={styles.header}>
          <Text variant="h1">{t('auth.login.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('auth.login.subtitle')}
          </Text>
        </View>

        {error ? <Banner kind="error" message={error} testID="login-error" /> : null}

        <View style={styles.form}>
          <TextField
            testID="login-identifier"
            label={t('auth.login.identifier')}
            placeholder={t('auth.login.identifierPlaceholder')}
            value={identifier}
            onChangeText={setIdentifier}
            leftIcon="person-outline"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            keyboardType="email-address"
          />
          <PasswordField
            testID="login-password"
            label={t('auth.login.password')}
            placeholder={t('auth.login.passwordPlaceholder')}
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={() => void handleSubmit()}
          />

          <View style={styles.rowBetween}>
            <Checkbox
              testID="login-remember"
              checked={rememberMe}
              onChange={handleRememberChange}
              label={t('auth.login.remember')}
            />
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push('/(auth)/forgot-password')}
              hitSlop={8}
            >
              <Text variant="label" color="primaryText">
                {t('auth.login.forgot')}
              </Text>
            </Pressable>
          </View>

          <Button
            testID="login-submit"
            label={submitting ? t('auth.login.submitting') : t('auth.login.submit')}
            onPress={() => void handleSubmit()}
            loading={submitting}
            fullWidth
            size="lg"
          />
        </View>

        <View style={styles.footerRow}>
          <Text variant="body" color="textMuted">
            {t('auth.login.noAccount')}
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push('/(auth)/register')}
            hitSlop={8}
          >
            <Text variant="bodyStrong" color="primaryText">
              {t('auth.login.createAccount')}
            </Text>
          </Pressable>
        </View>
      </Card>
    </AuthScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { gap: 18 },
  header: { gap: 6 },
  form: { gap: 14 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 4,
  },
});
