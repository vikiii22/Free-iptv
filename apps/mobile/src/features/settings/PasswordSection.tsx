import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PasswordField } from '@/components/ui/PasswordField';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export function PasswordSection(): React.JSX.Element {
  const { changePassword } = useAuth();
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (): Promise<void> => {
    if (saving) return;
    setFeedback(null);
    if (!currentPassword) {
      setFeedback({ kind: 'error', text: t('auth.errors.VALIDATION_ERROR') });
      return;
    }
    if (!PASSWORD_REGEX.test(newPassword)) {
      setFeedback({ kind: 'error', text: t('auth.errors.VALIDATION_ERROR') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ kind: 'error', text: t('settings.passwordMismatch') });
      return;
    }
    setSaving(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ kind: 'success', text: t('settings.passwordChanged') });
    } catch (caught) {
      setFeedback({ kind: 'error', text: translateApiError(caught, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.card} testID="settings-password">
      <View style={styles.header}>
        <Text variant="h3">{t('settings.password')}</Text>
        <Text variant="body" color="textMuted">
          {t('settings.passwordHint')}
        </Text>
      </View>

      {feedback ? <Banner kind={feedback.kind} message={feedback.text} /> : null}

      <View style={styles.form}>
        <PasswordField
          testID="password-current"
          label={t('settings.currentPassword')}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          autoComplete="current-password"
          textContentType="password"
        />
        <PasswordField
          testID="password-new"
          label={t('settings.newPassword')}
          value={newPassword}
          onChangeText={setNewPassword}
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <PasswordField
          testID="password-confirm"
          label={t('settings.confirmPassword')}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
        />
        <Button
          testID="password-submit"
          label={t('settings.changePassword')}
          onPress={() => void handleSubmit()}
          loading={saving}
          icon="key-outline"
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  header: { gap: 4 },
  form: { gap: 14 },
});
