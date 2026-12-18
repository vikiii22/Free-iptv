import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';

export function ProfileSection(): React.JSX.Element | null {
  const { user, updateProfile } = useAuth();
  const { t } = useI18n();
  const [username, setUsername] = useState(user?.username ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (user) setUsername(user.username);
  }, [user?.username]);

  if (!user) return null;

  const handleSave = async (): Promise<void> => {
    if (saving) return;
    setFeedback(null);
    const normalized = username.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(normalized)) {
      setFeedback({ kind: 'error', text: t('auth.errors.VALIDATION_ERROR') });
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ username: normalized });
      setFeedback({ kind: 'success', text: t('settings.profileSaved') });
    } catch (caught) {
      setFeedback({ kind: 'error', text: translateApiError(caught, t) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.card} testID="settings-profile">
      <View style={styles.header}>
        <Text variant="h3">{t('settings.profile')}</Text>
        <Text variant="body" color="textMuted">
          {t('settings.profileHint')}
        </Text>
      </View>

      {feedback ? <Banner kind={feedback.kind} message={feedback.text} /> : null}

      <View style={styles.form}>
        <TextField
          testID="profile-email"
          label={t('settings.email')}
          value={user.email}
          editable={false}
          leftIcon="mail-outline"
          autoCapitalize="none"
        />
        <TextField
          testID="profile-username"
          label={t('settings.username')}
          value={username}
          onChangeText={setUsername}
          leftIcon="person-outline"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          returnKeyType="done"
          onSubmitEditing={() => void handleSave()}
        />
        <Button
          testID="profile-save"
          label={t('settings.saveProfile')}
          onPress={() => void handleSave()}
          loading={saving}
          icon="save-outline"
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
