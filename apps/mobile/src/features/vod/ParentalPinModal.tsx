import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

interface ParentalPinModalProps {
  visible: boolean;
  title: string;
  minAge: number;
  loading: boolean;
  error: string | null;
  onSubmit: (pin: string) => void;
  onClose: () => void;
}

export function ParentalPinModal({
  visible,
  title,
  minAge,
  loading,
  error,
  onSubmit,
  onClose,
}: ParentalPinModalProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const { width, height } = useWindowDimensions();
  const [pin, setPin] = useState('');

  useEffect(() => {
    if (visible) setPin('');
  }, [visible]);

  const valid = /^\d{4,8}$/.test(pin);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={t('common.close')} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          testID="parental-pin-modal"
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              width: Math.min(420, Math.max(280, width - 32)),
              maxHeight: height - 64,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.lg,
            },
          ]}
        >
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={[styles.iconWrap, { backgroundColor: colors.surface2, borderRadius: radii.pill }]}>
              <Ionicons name="lock-closed-outline" size={24} color={colors.primaryText} />
            </View>
            <Text variant="h2">{t('parental.modalTitle')}</Text>
            <Text variant="caption" color="textMuted" style={{ textAlign: 'center' }}>
              {t('parental.modalMessage', { age: minAge, title })}
            </Text>
            {error ? <Banner kind="error" message={error} /> : null}
            <TextField
              testID="parental-pin-input"
              label={t('parental.pin')}
              value={pin}
              onChangeText={(value) => setPin(value.replace(/[^0-9]/g, '').slice(0, 8))}
              placeholder={t('parental.pinPlaceholder')}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={8}
              leftIcon="key-outline"
              containerStyle={{ alignSelf: 'stretch' }}
              onSubmitEditing={() => {
                if (valid && !loading) onSubmit(pin);
              }}
            />
            <View style={styles.actions}>
              <Button
                testID="parental-pin-cancel"
                label={t('common.cancel')}
                variant="secondary"
                size="sm"
                disabled={loading}
                onPress={onClose}
              />
              <Button
                testID="parental-pin-submit"
                label={t('parental.modalConfirm')}
                icon="lock-open-outline"
                size="sm"
                loading={loading}
                disabled={!valid || loading}
                onPress={() => onSubmit(pin)}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(3, 6, 16, 0.78)',
  },
  card: { borderWidth: 1, overflow: 'hidden', elevation: 12 },
  body: { padding: 20, gap: 12, alignItems: 'center' },
  iconWrap: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 2, justifyContent: 'center', flexWrap: 'wrap' },
});
