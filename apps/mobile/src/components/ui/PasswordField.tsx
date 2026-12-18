import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { TextField, type TextFieldProps } from './TextField';

export type PasswordFieldProps = Omit<TextFieldProps, 'secureTextEntry' | 'rightSlot' | 'leftIcon'>;

export function PasswordField(props: PasswordFieldProps): React.JSX.Element {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...props}
      leftIcon="lock-closed-outline"
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      textContentType={props.textContentType ?? 'password'}
      rightSlot={
        <Pressable
          onPress={() => setVisible((current) => !current)}
          accessibilityRole="button"
          accessibilityLabel={visible ? t('common.hidePassword') : t('common.showPassword')}
          hitSlop={10}
          style={styles.toggle}
          testID="password-visibility-toggle"
        >
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  toggle: { padding: 4 },
});
