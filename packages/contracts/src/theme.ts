export type ColorScheme = 'dark' | 'light';

export interface LocalizedText {
  es: string;
  en: string;
}

export interface ThemeColors {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  primaryText: string;
  accent: string;
  onAccent: string;
  danger: string;
  success: string;
  warning: string;
  focus: string;
  gold: string;
}

export type ThemeBackgroundType = 'gradient' | 'image' | 'video';

export interface ThemeBackground {
  type: ThemeBackgroundType;
  colors: string[];
  imageUrl: string | null;
  videoUrl: string | null;
  posterUrl: string | null;
}

export type ThemeFont = 'Sora' | 'Inter';

export interface ThemeFonts {
  heading: ThemeFont;
  body: ThemeFont;
  scale: number;
}

export interface ThemeRadii {
  sm: number;
  md: number;
  lg: number;
  xl: number;
  pill: number;
}

export interface BrandDefinition {
  name: string;
  logo: string;
  logoMark: string;
  favicon: string;
}

export interface LoginTheme {
  tagline: LocalizedText;
  title: LocalizedText;
  background: ThemeBackground;
}

export interface ThemeDefinition {
  version: number;
  brand: BrandDefinition;
  login: LoginTheme;
  fonts: ThemeFonts;
  radii: ThemeRadii;
  defaultScheme: ColorScheme;
  supportedSchemes: ColorScheme[];
  colorSchemes: Record<ColorScheme, ThemeColors>;
}
