import type { ThemeColors } from '@josetev/contracts';
import React from 'react';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import type { TextVariant } from '@/theme/typography';

export interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: keyof ThemeColors | (string & {});
  align?: TextStyle['textAlign'];
}

export function Text({
  variant = 'body',
  color = 'text',
  align,
  style,
  ...rest
}: TextProps): React.JSX.Element {
  const { colors, typography } = useTheme();
  const resolvedColor =
    (colors as unknown as Record<string, string>)[color as string] ?? (color as string);
  return (
    <RNText
      {...rest}
      style={[typography[variant], { color: resolvedColor, textAlign: align }, style]}
    />
  );
}
