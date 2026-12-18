import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, Text as RNText, View, type StyleProp, type ViewStyle } from 'react-native';
import { resolveMediaUrl } from '@/config';
import { useTheme } from '@/theme/ThemeProvider';
import { headingFont } from '@/theme/typography';
import { JosetevMark } from '../brand/JosetevMark';

const BUNDLED_LOGOS = new Set(['', '/brand/josetev-logo.svg', '/brand/josetev-mark.svg']);

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Logo({ size = 44, showWordmark = true, style }: LogoProps): React.JSX.Element {
  const { theme, colors } = useTheme();
  const logoValue = theme.brand.logo ?? '';
  const bundled = BUNDLED_LOGOS.has(logoValue);
  const remoteUri = bundled ? null : resolveMediaUrl(logoValue);
  const name = theme.brand.name;
  const useAccentTail = name.length > 1 && name.endsWith('V');
  const head = useAccentTail ? name.slice(0, -1) : name;
  const tail = useAccentTail ? 'V' : '';

  return (
    <View
      style={[styles.row, style]}
      accessibilityRole="image"
      accessibilityLabel={name}
      testID="brand-logo"
    >
      {bundled || !remoteUri ? (
        <JosetevMark size={size} />
      ) : (
        <Image
          source={{ uri: remoteUri }}
          style={{ width: size, height: size, borderRadius: size * 0.23 }}
          contentFit="contain"
          accessibilityIgnoresInvertColors
        />
      )}
      {showWordmark ? (
        <RNText
          style={{
            fontFamily: headingFont(theme, 'extrabold'),
            fontSize: Math.round(size * 0.58),
            letterSpacing: -0.6,
            color: colors.text,
          }}
          numberOfLines={1}
        >
          {head}
          {tail ? <RNText style={{ color: colors.accent }}>{tail}</RNText> : null}
        </RNText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
