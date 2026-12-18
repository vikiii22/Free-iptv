import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { apiFetch } from '@/api/client';
import { extractTokenFromUrl, translateApiError } from '@/api/errors';
import type { ForgotPasswordResponseDto } from '@/api/types';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { AuthScreenShell } from './AuthScreenShell';

export function ForgotPasswordScreen(): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ForgotPasswordResponseDto | null>(null);

  const handleSubmit = async (): Promise<void> => {
    if (submitting) return;
    setError(null);
    if (!email.trim()) {
      setError(t('auth.errors.VALIDATION_ERROR'));
      return;
    }
    setSubmitting(true);
    try {
      const response = await apiFetch<ForgotPasswordResponseDto>('/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email: email.trim() },
      });
      setResult(response);
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setSubmitting(false);
    }
  };

  const devToken = result?.devResetUrl ? extractTokenFromUrl(result.devResetUrl) : null;

  return (
    <AuthScreenShell>
      <Card style={styles.card}>
        <View style={styles.header}>
          <Text variant="h1">{t('auth.forgot.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('auth.forgot.subtitle')}
          </Text>
        </View>

        {error ? <Banner kind="error" message={error} testID="forgot-error" /> : null}

        {result ? (
          <>
            <Banner kind="success" message={t('auth.forgot.sent')} testID="forgot-sent" />
            {devToken ? (
              <View style={styles.devBox}>
                <Text variant="caption" color="textMuted">
                  {t('auth.forgot.devLink')}
                </Text>
                <Button
                  label={t('auth.forgot.openDevLink')}
                  variant="secondary"
                  icon="key-outline"
                  onPress={() =>
                    router.push({ pathname: '/(auth)/reset-password', params: { token: devToken } })
                  }
                />
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.form}>
            <TextField
              testID="forgot-email"
              label={t('auth.forgot.email')}
              placeholder={t('auth.register.emailPlaceholder')}
              value={email}
              onChangeText={setEmail}
              leftIcon="mail-outline"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={() => void handleSubmit()}
            />
            <Button
              testID="forgot-submit"
              label={submitting ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
              onPress={() => void handleSubmit()}
              loading={submitting}
              fullWidth
              size="lg"
            />
          </View>
        )}

        <Pressable
          accessibilityRole="link"
          onPress={() => router.replace('/(auth)/login')}
          hitSlop={8}
          style={styles.center}
        >
          <Text variant="bodyStrong" color="primaryText">
            {t('auth.forgot.back')}
          </Text>
        </Pressable>
      </Card>
    </AuthScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { gap: 18 },
  header: { gap: 6 },
  form: { gap: 14 },
  devBox: { gap: 8, alignItems: 'center' },
  center: { alignSelf: 'center' },
});
