import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { apiFetch } from '@/api/client';
import { translateApiError } from '@/api/errors';
import type { VerifyEmailResponseDto } from '@/api/types';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { AuthScreenShell } from './AuthScreenShell';

type VerifyState = 'loading' | 'success' | 'error';

export function VerifyEmailScreen(): React.JSX.Element {
  const { t } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === 'string' ? params.token : '';
  const started = useRef(false);

  const [state, setState] = useState<VerifyState>('loading');
  const [approvalRequired, setApprovalRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState('error');
      setError(t('auth.verify.error'));
      return;
    }
    (async () => {
      try {
        const response = await apiFetch<VerifyEmailResponseDto>('/auth/verify-email', {
          method: 'POST',
          auth: false,
          body: { token },
        });
        setApprovalRequired(response.status === 'pending_approval');
        setState('success');
      } catch (caught) {
        setError(translateApiError(caught, t));
        setState('error');
      }
    })().catch(() => {
      setState('error');
      setError(t('auth.verify.error'));
    });
  }, [t, token]);

  return (
    <AuthScreenShell>
      <Card style={styles.card} testID="verify-card">
        <View style={styles.iconWrap}>
          {state === 'loading' ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : state === 'success' ? (
            <Ionicons name="checkmark-circle" size={52} color={colors.success} />
          ) : (
            <Ionicons name="alert-circle" size={52} color={colors.danger} />
          )}
        </View>

        <View style={styles.header}>
          <Text variant="h2" align="center">
            {t('auth.verify.title')}
          </Text>
          {state === 'loading' ? (
            <Text variant="body" color="textMuted" align="center">
              {t('auth.verify.loading')}
            </Text>
          ) : null}
        </View>

        {state === 'success' ? (
          <Banner
            kind="success"
            testID="verify-success"
            message={
              approvalRequired ? t('auth.verify.successApproval') : t('auth.verify.success')
            }
          />
        ) : null}
        {state === 'error' ? (
          <Banner kind="error" testID="verify-error" message={error ?? t('auth.verify.error')} />
        ) : null}

        {state !== 'loading' ? (
          <Button
            testID="verify-go-login"
            label={t('auth.verify.goToLogin')}
            onPress={() => router.replace('/(auth)/login')}
            fullWidth
          />
        ) : null}
      </Card>
    </AuthScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { gap: 18 },
  iconWrap: { alignItems: 'center', minHeight: 54, justifyContent: 'center' },
  header: { gap: 6 },
});
