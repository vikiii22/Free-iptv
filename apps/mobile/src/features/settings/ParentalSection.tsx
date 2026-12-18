import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { translateApiError } from '@/api/errors';
import { fetchParentalState, setParentalPin, updateParentalSettings } from '@/api/parental';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

const PRESETS = [0, 7, 12, 16, 18];

function ratingLabel(value: number): string {
  return value === 0 ? 'TP' : `+${value}`;
}

export function ParentalSection(): React.JSX.Element {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { colors, radii } = useTheme();

  const stateQuery = useQuery({ queryKey: ['parental'], queryFn: fetchParentalState, staleTime: 15_000, retry: 1 });
  const state = stateQuery.data;

  const [maxRating, setMaxRating] = useState(12);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (state) setMaxRating(state.maxRating);
  }, [state?.maxRating]);

  const run = async (action: string, work: () => Promise<string>): Promise<void> => {
    if (busy) return;
    setError(null);
    setSuccess(null);
    setBusy(action);
    try {
      const message = await work();
      setCurrentPin('');
      setNewPin('');
      setSuccess(message);
      await queryClient.invalidateQueries({ queryKey: ['parental'] });
    } catch (caught) {
      if (caught instanceof Error && caught.message === 'CURRENT_PIN_MISSING') {
        setError(t('parental.currentPinRequired'));
      } else {
        setError(translateApiError(caught, t));
      }
    } finally {
      setBusy(null);
    }
  };

  const handleActivate = (): void => {
    void run('activate', async () => {
      const pin = newPin.trim();
      const current = currentPin.trim();
      await updateParentalSettings({
        enabled: true,
        maxRating,
        ...(pin ? { pin } : {}),
        ...(state?.hasPin && current ? { currentPin: current } : {}),
      });
      return t('parental.saved');
    });
  };

  const handleUpdateRating = (): void => {
    void run('rating', async () => {
      const current = currentPin.trim();
      if (!current) throw new Error('CURRENT_PIN_MISSING');
      await updateParentalSettings({ maxRating, currentPin: current });
      return t('parental.saved');
    });
  };

  const handleChangePin = (): void => {
    void run('pin', async () => {
      const pin = newPin.trim();
      const current = currentPin.trim();
      if (state?.hasPin && !current) throw new Error('CURRENT_PIN_MISSING');
      await setParentalPin({ pin, ...(current ? { currentPin: current } : {}) });
      return t('parental.pinChanged');
    });
  };

  const handleDeactivate = (): void => {
    void run('deactivate', async () => {
      const current = currentPin.trim();
      if (!current) throw new Error('CURRENT_PIN_MISSING');
      await updateParentalSettings({ enabled: false, currentPin: current });
      return t('parental.deactivated');
    });
  };

  const errorMessage = stateQuery.error ? translateApiError(stateQuery.error, t) : null;
  const lockedText = state?.lockedUntil
    ? t('parental.lockedUntil', { time: new Date(state.lockedUntil).toLocaleTimeString() })
    : null;

  return (
    <Card style={styles.card} testID="parental-section">
      <View style={styles.header}>
        <Text variant="h3">{t('settings.parental')}</Text>
        <Text variant="body" color="textMuted">
          {t('settings.parentalHint')}
        </Text>
      </View>

      {stateQuery.isLoading ? (
        <View style={{ gap: 10 }}>
          <Skeleton height={30} width="60%" radius={8} />
          <Skeleton height={44} radius={radii.md} />
        </View>
      ) : errorMessage && !state ? (
        <View style={{ gap: 8 }}>
          <Banner kind="error" message={errorMessage} />
          <Button label={t('common.retry')} icon="refresh-outline" variant="secondary" size="sm" onPress={() => void stateQuery.refetch()} />
        </View>
      ) : state ? (
        <>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: state.enabled ? colors.success : colors.textMuted },
              ]}
            />
            <Text variant="bodyStrong">
              {state.enabled ? t('parental.enabled', { rating: ratingLabel(state.maxRating) }) : t('parental.disabled')}
            </Text>
          </View>
          {lockedText ? <Banner kind="warning" message={lockedText} /> : null}

          {error ? <Banner kind="error" message={error} /> : null}
          {success ? <Banner kind="success" message={success} /> : null}

          <View style={{ gap: 7 }}>
            <Text variant="label" color="textMuted" style={styles.label}>
              {t('parental.maxRating')}
            </Text>
            <View style={styles.presets}>
              {PRESETS.map((value) => {
                const active = maxRating === value;
                return (
                  <Pressable
                    key={value}
                    testID={`parental-preset-${value}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setMaxRating(value)}
                    style={[
                      styles.preset,
                      {
                        borderRadius: radii.pill,
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.primary : colors.surface2,
                      },
                    ]}
                  >
                    <Text variant="caption" style={{ color: active ? colors.onPrimary : colors.text, fontWeight: '700' }}>
                      {ratingLabel(value)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text variant="caption" color="textMuted">
              {t('parental.maxRatingHint')}
            </Text>
          </View>

          {state.hasPin ? (
            <TextField
              testID="parental-current-pin"
              label={t('parental.currentPin')}
              value={currentPin}
              onChangeText={(value) => setCurrentPin(value.replace(/[^0-9]/g, '').slice(0, 8))}
              placeholder={t('parental.pinPlaceholder')}
              secureTextEntry
              keyboardType="number-pad"
              maxLength={8}
              leftIcon="key-outline"
            />
          ) : null}

          <TextField
            testID="parental-new-pin"
            label={state.enabled ? t('parental.newPin') : t('parental.pin')}
            value={newPin}
            onChangeText={(value) => setNewPin(value.replace(/[^0-9]/g, '').slice(0, 8))}
            placeholder={t('parental.pinPlaceholder')}
            secureTextEntry
            keyboardType="number-pad"
            maxLength={8}
            leftIcon="lock-closed-outline"
          />

          <View style={styles.actions}>
            {state.enabled ? (
              <>
                <Button
                  testID="parental-update-rating"
                  label={t('parental.updateRating')}
                  icon="shield-checkmark-outline"
                  size="sm"
                  loading={busy === 'rating'}
                  disabled={busy !== null}
                  onPress={handleUpdateRating}
                />
                <Button
                  testID="parental-change-pin"
                  label={t('parental.changePin')}
                  icon="key-outline"
                  variant="secondary"
                  size="sm"
                  loading={busy === 'pin'}
                  disabled={busy !== null || !/^\d{4,8}$/.test(newPin.trim())}
                  onPress={handleChangePin}
                />
                <Button
                  testID="parental-deactivate"
                  label={t('parental.deactivate')}
                  icon="lock-open-outline"
                  variant="danger"
                  size="sm"
                  loading={busy === 'deactivate'}
                  disabled={busy !== null}
                  onPress={handleDeactivate}
                />
              </>
            ) : (
              <Button
                testID="parental-activate"
                label={t('parental.activate')}
                icon="lock-closed-outline"
                size="sm"
                loading={busy === 'activate'}
                disabled={busy !== null || (!state.hasPin && !/^\d{4,8}$/.test(newPin.trim())) || (state.hasPin && !/^\d{4,8}$/.test(currentPin.trim()))}
                onPress={handleActivate}
              />
            )}
          </View>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  header: { gap: 4 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 9, height: 9, borderRadius: 999 },
  label: { textTransform: 'uppercase', fontSize: 10.5, letterSpacing: 0.8 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { minWidth: 52, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
