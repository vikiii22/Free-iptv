import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { translateApiError } from '@/api/errors';
import { useAuth } from '@/auth/AuthProvider';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';
import {
  normalizePlayerEngine,
  type PlayerEngineMode,
} from '@/features/player/playerEngine';

const OPTIONS: Array<{
  value: PlayerEngineMode;
  labelKey: string;
  hintKey: string;
}> = [
  {
    value: 'auto',
    labelKey: 'settings.playerEngine.auto',
    hintKey: 'settings.playerEngine.autoHint',
  },
  {
    value: 'native',
    labelKey: 'settings.playerEngine.native',
    hintKey: 'settings.playerEngine.nativeHint',
  },
  {
    value: 'vlc',
    labelKey: 'settings.playerEngine.vlc',
    hintKey: 'settings.playerEngine.vlcHint',
  },
];

export function PlayerSection(): React.JSX.Element | null {
  const { user, updateProfile } = useAuth();
  const { t } = useI18n();
  const { colors, radii } = useTheme();
  const [busy, setBusy] = useState<PlayerEngineMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (Platform.OS === 'web') return null;

  const current = normalizePlayerEngine(user?.playerSettings?.playerEngine);

  const select = async (next: PlayerEngineMode): Promise<void> => {
    if (busy || next === current) return;
    setBusy(next);
    setError(null);
    setSaved(false);
    try {
      await updateProfile({ playerSettings: { playerEngine: next } });
      setSaved(true);
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={styles.card} testID="settings-player">
      <View style={styles.header}>
        <Text variant="h3">{t('settings.player')}</Text>
        <Text variant="body" color="textMuted">
          {t('settings.playerHint')}
        </Text>
      </View>

      {error ? <Banner kind="error" message={error} /> : null}
      {saved ? <Banner kind="success" message={t('settings.playerSaved')} /> : null}

      <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.player')} style={styles.options}>
        {OPTIONS.map((option) => {
          const active = current === option.value;
          const loading = busy === option.value;
          const disabled = busy !== null || active;
          return (
            <Pressable
              key={option.value}
              testID={`settings-player-engine-${option.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active, disabled }}
              accessibilityLabel={t(option.labelKey)}
              disabled={disabled}
              onPress={() => void select(option.value)}
              style={[
                styles.option,
                {
                  borderRadius: radii.md,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? withAlpha(colors.primary, 0.16) : colors.surface2,
                },
              ]}
            >
              <View style={styles.optionIcon}>
                {loading ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={active ? colors.primaryText : colors.textMuted}
                  />
                )}
              </View>
              <View style={styles.optionCopy}>
                <Text variant="bodyStrong">{t(option.labelKey)}</Text>
                <Text variant="caption" color="textMuted">
                  {t(option.hintKey)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text variant="caption" color="textMuted">
        {t('settings.playerVlcAttribution')}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  header: { gap: 4 },
  options: { gap: 10 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 12,
    minHeight: 60,
  },
  optionIcon: { width: 24, alignItems: 'center', justifyContent: 'center' },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
});
