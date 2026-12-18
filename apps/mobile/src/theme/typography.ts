import type { TextStyle } from 'react-native';
import type { ThemeDefinition } from '@josetev/contracts';

export type TextVariant =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'body'
  | 'bodyStrong'
  | 'caption'
  | 'label'
  | 'button';

type HeadingWeight = 'semibold' | 'bold' | 'extrabold';
type BodyWeight = 'regular' | 'medium' | 'semibold' | 'bold';

const SORA_FAMILIES: Record<'semibold' | 'bold' | 'extrabold', string> = {
  semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
  extrabold: 'Sora_800ExtraBold',
};

const INTER_FAMILIES: Record<BodyWeight, string> = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

export function headingFont(theme: ThemeDefinition, weight: HeadingWeight = 'bold'): string {
  if (theme.fonts.heading === 'Sora') return SORA_FAMILIES[weight];
  const mapped: Record<HeadingWeight, BodyWeight> = {
    semibold: 'semibold',
    bold: 'bold',
    extrabold: 'bold',
  };
  return INTER_FAMILIES[mapped[weight]];
}

export function bodyFont(theme: ThemeDefinition, weight: BodyWeight = 'regular'): string {
  if (theme.fonts.body === 'Inter') return INTER_FAMILIES[weight];
  const mapped: Record<BodyWeight, HeadingWeight> = {
    regular: 'semibold',
    medium: 'semibold',
    semibold: 'semibold',
    bold: 'bold',
  };
  return SORA_FAMILIES[mapped[weight]];
}

export function buildTypography(theme: ThemeDefinition): Record<TextVariant, TextStyle> {
  const scale = theme.fonts.scale || 1;
  const size = (value: number): number => Math.round(value * scale);

  return {
    display: {
      fontFamily: headingFont(theme, 'extrabold'),
      fontSize: size(42),
      lineHeight: size(48),
      letterSpacing: -0.8,
    },
    h1: {
      fontFamily: headingFont(theme, 'extrabold'),
      fontSize: size(32),
      lineHeight: size(38),
      letterSpacing: -0.5,
    },
    h2: {
      fontFamily: headingFont(theme, 'bold'),
      fontSize: size(24),
      lineHeight: size(30),
      letterSpacing: -0.3,
    },
    h3: {
      fontFamily: headingFont(theme, 'bold'),
      fontSize: size(18),
      lineHeight: size(24),
    },
    body: {
      fontFamily: bodyFont(theme, 'regular'),
      fontSize: size(15),
      lineHeight: size(22),
    },
    bodyStrong: {
      fontFamily: bodyFont(theme, 'semibold'),
      fontSize: size(15),
      lineHeight: size(22),
    },
    caption: {
      fontFamily: bodyFont(theme, 'regular'),
      fontSize: size(12),
      lineHeight: size(16),
    },
    label: {
      fontFamily: bodyFont(theme, 'semibold'),
      fontSize: size(13),
      lineHeight: size(18),
      letterSpacing: 0.1,
    },
    button: {
      fontFamily: bodyFont(theme, 'semibold'),
      fontSize: size(15),
      lineHeight: size(20),
      letterSpacing: 0.1,
    },
  };
}
