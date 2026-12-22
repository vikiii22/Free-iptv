import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
  } catch {
    return iso;
  }
}

export function splitList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function Panel({
  title,
  subtitle,
  children,
  testID,
  style,
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}): React.JSX.Element {
  const { colors } = useTheme();
  return (
    <Card style={[styles.panel, style]} testID={testID}>
      {title ? (
        <View style={{ gap: 2 }}>
          <Text variant="h3">{title}</Text>
          {subtitle ? (
            <Text variant="caption" color="textMuted">
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
      {children}
    </Card>
  );
}

export function Chip({
  label,
  active,
  onPress,
  testID,
  disabled,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}): React.JSX.Element {
  const { colors, radii } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, focused }) => [
        styles.chip,
        {
          borderRadius: radii.pill,
          borderColor: focused ? colors.focus : active ? colors.primary : colors.border,
          borderWidth: focused ? 2 : 1,
          backgroundColor: active ? colors.primary : colors.surface2,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text variant="caption" style={{ color: active ? colors.onPrimary : colors.text, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <View style={styles.chipRow}>{children}</View>;
}

export function KeyValue({ label, value }: { label: string; value: string }): React.JSX.Element {
  const { colors } = useTheme();
  return (
    <View style={[styles.kv, { borderBottomColor: colors.border }]}>
      <Text variant="caption" color="textMuted" style={{ minWidth: 110 }}>
        {label}
      </Text>
      <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

export function ErrorText({ message }: { message: string | null }): React.JSX.Element | null {
  if (!message) return null;
  const { colors } = useTheme();
  return (
    <Text variant="caption" style={{ color: colors.danger }}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  chip: { borderWidth: 1, paddingHorizontal: 11, paddingVertical: 6 },
  kv: { flexDirection: 'row', gap: 10, paddingVertical: 5, borderBottomWidth: 1, alignItems: 'flex-start' },
});
