import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { apiFetch } from '@/api/client';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PasswordField } from '@/components/ui/PasswordField';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { AuthScreenShell } from './AuthScreenShell';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export function ResetPasswordScreen(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === 'string' ? params.token : '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (): Promise<void> => {
    if (submitting) return;
    setError(null);
    if (!token) {
      setError(t('auth.reset.invalidToken'));
      return;
    }
    if (!PASSWORD_REGEX.test(password)) {
      setError(t('auth.errors.VALIDATION_ERROR'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('auth.register.passwordMismatch'));
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token, password },
      });
      setDone(true);
      setPassword('');
      setConfirmPassword('');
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
          <Text variant="h1">{t('auth.reset.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('auth.reset.subtitle')}
          </Text>
        </View>

        {error ? <Banner kind="error" message={error} testID="reset-error" /> : null}

        {done ? (
          <>
            <View style={styles.successIcon}>
              <Ionicons name="checkmark-circle" size={46} color={colors.success} />
            </View>
            <Banner kind="success" message={t('auth.reset.success')} testID="reset-success" />
            <Button
              label={t('auth.reset.backToLogin')}
              onPress={() => router.replace('/(auth)/login')}
              fullWidth
              testID="reset-go-login"
            />
          </>
        ) : !token ? (
          <>
            <Banner kind="error" message={t('auth.reset.invalidToken')} />
            <Button
              label={t('auth.forgot.back')}
              onPress={() => router.replace('/(auth)/forgot-password')}
              fullWidth
            />
          </>
        ) : (
          <View style={styles.form}>
            <PasswordField
              testID="reset-password"
              label={t('auth.reset.password')}
              value={password}
              onChangeText={setPassword}
              autoComplete="new-password"
              textContentType="newPassword"
            />
            <PasswordField
              testID="reset-confirm-password"
              label={t('auth.reset.confirmPassword')}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => void handleSubmit()}
            />
            <Button
              testID="reset-submit"
              label={submitting ? t('auth.reset.submitting') : t('auth.reset.submit')}
              onPress={() => void handleSubmit()}
              loading={submitting}
              fullWidth
              size="lg"
            />
            <Button
              label={t('auth.reset.backToLogin')}
              variant="ghost"
              onPress={() => router.replace('/(auth)/login')}
              fullWidth
            />
          </View>
        )}
      </Card>
    </AuthScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { gap: 18 },
  header: { gap: 6 },
  form: { gap: 14 },
  successIcon: { alignItems: 'center' },
});
