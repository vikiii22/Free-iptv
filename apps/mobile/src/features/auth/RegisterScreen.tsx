import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useBootstrapInfo } from '@/api/bootstrap';
import { extractTokenFromUrl, translateApiError } from '@/api/errors';
import type { RegisterResponseDto } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PasswordField } from '@/components/ui/PasswordField';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { AuthScreenShell } from './AuthScreenShell';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export function RegisterScreen(): React.JSX.Element {
  const { register } = useAuth();
  const { t, language } = useI18n();
  const { colors } = useTheme();
  const router = useRouter();
  const bootstrap = useBootstrapInfo();
  const registration = bootstrap.data?.registration;

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RegisterResponseDto | null>(null);

  const requiresInvite = registration?.requiresInvite ?? false;
  const requiresApproval = registration?.requiresApproval ?? false;

  const handleSubmit = async (): Promise<void> => {
    if (submitting) return;
    setError(null);
    if (!email.trim() || !username.trim() || !password) {
      setError(t('auth.errors.VALIDATION_ERROR'));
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
    if (requiresInvite && !inviteCode.trim()) {
      setError(t('auth.errors.INVITE_REQUIRED'));
      return;
    }
    setSubmitting(true);
    try {
      const response = await register({
        email: email.trim(),
        username: username.trim(),
        password,
        locale: language,
        ...(requiresInvite ? { inviteCode: inviteCode.trim() } : {}),
      });
      setResult(response);
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setSubmitting(false);
    }
  };

  const devToken = result?.devVerificationUrl ? extractTokenFromUrl(result.devVerificationUrl) : null;

  if (result) {
    const status = result.user.status;
    const message =
      status === 'pending_verification'
        ? t('auth.register.successVerify')
        : status === 'pending_approval'
          ? t('auth.register.successApproval')
          : t('auth.register.successActive');
    return (
      <AuthScreenShell>
        <Card style={styles.card} testID="register-success">
          <View style={styles.successIcon}>
            <Ionicons name="checkmark-circle" size={46} color={colors.success} />
          </View>
          <Text variant="h2" align="center">
            {t('auth.register.title')}
          </Text>
          <Banner kind="success" message={message} />
          {devToken ? (
            <View style={styles.devBox}>
              <Text variant="caption" color="textMuted">
                {t('auth.register.devLink')}
              </Text>
              <Button
                testID="register-dev-verify"
                label={t('auth.register.openDevLink')}
                variant="secondary"
                icon="shield-checkmark-outline"
                onPress={() =>
                  router.push({ pathname: '/(auth)/verify-email', params: { token: devToken } })
                }
              />
            </View>
          ) : null}
          <Button
            testID="register-go-login"
            label={t('auth.register.goToLogin')}
            onPress={() => router.replace('/(auth)/login')}
            fullWidth
          />
        </Card>
      </AuthScreenShell>
    );
  }

  return (
    <AuthScreenShell>
      <Card style={styles.card}>
        <View style={styles.header}>
          <Text variant="h1">{t('auth.register.title')}</Text>
          <Text variant="body" color="textMuted">
            {t('auth.register.subtitle')}
          </Text>
        </View>

        {error ? <Banner kind="error" message={error} testID="register-error" /> : null}

        <View style={styles.form}>
          <TextField
            testID="register-email"
            label={t('auth.register.email')}
            placeholder={t('auth.register.emailPlaceholder')}
            value={email}
            onChangeText={setEmail}
            leftIcon="mail-outline"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
          />
          <TextField
            testID="register-username"
            label={t('auth.register.username')}
            placeholder={t('auth.register.usernamePlaceholder')}
            value={username}
            onChangeText={setUsername}
            leftIcon="person-outline"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username-new"
            textContentType="username"
          />
          <PasswordField
            testID="register-password"
            label={t('auth.register.password')}
            placeholder={t('auth.register.passwordPlaceholder')}
            value={password}
            onChangeText={setPassword}
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <PasswordField
            testID="register-confirm-password"
            label={t('auth.register.confirmPassword')}
            placeholder={t('auth.register.confirmPasswordPlaceholder')}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={() => void handleSubmit()}
          />

          {registration ? (
            requiresInvite ? (
              <TextField
                testID="register-invite-code"
                label={t('auth.register.inviteCode')}
                placeholder={t('auth.register.inviteCodePlaceholder')}
                hint={t('auth.register.inviteHint')}
                value={inviteCode}
                onChangeText={setInviteCode}
                leftIcon="ticket-outline"
                autoCapitalize="characters"
                autoCorrect={false}
              />
            ) : bootstrap.isLoading ? (
              <Skeleton height={40} />
            ) : null
          ) : bootstrap.isLoading ? (
            <Skeleton height={40} />
          ) : null}

          {requiresApproval ? (
            <Banner kind="info" message={t('auth.register.approvalNotice')} />
          ) : null}

          <Button
            testID="register-submit"
            label={submitting ? t('auth.register.submitting') : t('auth.register.submit')}
            onPress={() => void handleSubmit()}
            loading={submitting}
            fullWidth
            size="lg"
          />
        </View>

        <View style={styles.footerRow}>
          <Text variant="body" color="textMuted">
            {t('auth.register.haveAccount')}
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.replace('/(auth)/login')}
            hitSlop={8}
          >
            <Text variant="bodyStrong" color="primaryText">
              {t('auth.register.signIn')}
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
  successIcon: { alignItems: 'center' },
  devBox: { gap: 8, alignItems: 'center' },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 4,
  },
});
