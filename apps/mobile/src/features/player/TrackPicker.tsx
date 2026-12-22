import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { withAlpha } from '@/theme/color';
import { useTheme } from '@/theme/ThemeProvider';

export interface TrackPickerOption {
  key: string;
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
}

interface TrackPickerModalProps {
  visible: boolean;
  title: string;
  options: TrackPickerOption[];
  onClose: () => void;
}

export function TrackPickerModal({ visible, title, options, onClose }: TrackPickerModalProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const activeIndex = options.findIndex((option) => option.active);
  const preferredIndex = activeIndex >= 0 ? activeIndex : 0;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Cerrar"
          focusable={false}
        />
        <View
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}
        >
          <Text variant="h3">{title}</Text>
          <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 6 }}>
            {options.map((option, index) => (
              <Pressable
                key={option.key}
                testID={option.testID}
                accessibilityRole="button"
                accessibilityState={{ selected: option.active }}
                hasTVPreferredFocus={Platform.isTV && index === preferredIndex}
                onPress={option.onPress}
                style={({ pressed, focused }) => [
                  styles.option,
                  {
                    borderRadius: radii.md,
                    borderColor: focused ? colors.focus : option.active ? colors.primary : colors.border,
                    borderWidth: focused ? 2 : 1,
                    backgroundColor: focused
                      ? withAlpha(colors.focus, 0.12)
                      : option.active
                        ? colors.surface2
                        : 'transparent',
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Text variant="body" style={{ flex: 1, fontWeight: option.active ? '700' : '500' }}>
                  {option.label}
                </Text>
                {option.active ? <Text variant="caption" color="primaryText">✓</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22, backgroundColor: 'rgba(0,0,0,0.62)' },
  card: { width: '100%', maxWidth: 420, padding: 16, gap: 12, borderWidth: 1 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
});
