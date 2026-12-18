import { ApiProperty } from '@nestjs/swagger';

export class LocalizedTextDto {
  @ApiProperty()
  es: string;

  @ApiProperty()
  en: string;
}

export class BrandDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  logo: string;

  @ApiProperty()
  logoMark: string;

  @ApiProperty()
  favicon: string;
}

export class LoginBackgroundDto {
  @ApiProperty({ enum: ['gradient', 'image', 'video'] })
  type: string;

  @ApiProperty({ type: [String] })
  colors: string[];

  @ApiProperty({ nullable: true })
  imageUrl: string | null;

  @ApiProperty({ nullable: true })
  videoUrl: string | null;

  @ApiProperty({ nullable: true })
  posterUrl: string | null;
}

export class LoginThemeDto {
  @ApiProperty({ type: LocalizedTextDto })
  tagline: LocalizedTextDto;

  @ApiProperty({ type: LocalizedTextDto })
  title: LocalizedTextDto;

  @ApiProperty({ type: LoginBackgroundDto })
  background: LoginBackgroundDto;
}

export class ThemeFontsDto {
  @ApiProperty({ enum: ['Sora', 'Inter'] })
  heading: string;

  @ApiProperty({ enum: ['Sora', 'Inter'] })
  body: string;

  @ApiProperty()
  scale: number;
}

export class ThemeRadiiDto {
  @ApiProperty()
  sm: number;

  @ApiProperty()
  md: number;

  @ApiProperty()
  lg: number;

  @ApiProperty()
  xl: number;

  @ApiProperty()
  pill: number;
}

export class ThemeColorsDto {
  @ApiProperty() bg: string;
  @ApiProperty() surface: string;
  @ApiProperty() surface2: string;
  @ApiProperty() border: string;
  @ApiProperty() text: string;
  @ApiProperty() textMuted: string;
  @ApiProperty() primary: string;
  @ApiProperty() onPrimary: string;
  @ApiProperty() primaryText: string;
  @ApiProperty() accent: string;
  @ApiProperty() onAccent: string;
  @ApiProperty() danger: string;
  @ApiProperty() success: string;
  @ApiProperty() warning: string;
  @ApiProperty() focus: string;
  @ApiProperty() gold: string;
}

export class ThemeColorSchemesDto {
  @ApiProperty({ type: ThemeColorsDto })
  dark: ThemeColorsDto;

  @ApiProperty({ type: ThemeColorsDto })
  light: ThemeColorsDto;
}

export class ThemeDefinitionDto {
  @ApiProperty()
  version: number;

  @ApiProperty({ type: BrandDto })
  brand: BrandDto;

  @ApiProperty({ type: LoginThemeDto })
  login: LoginThemeDto;

  @ApiProperty({ type: ThemeFontsDto })
  fonts: ThemeFontsDto;

  @ApiProperty({ type: ThemeRadiiDto })
  radii: ThemeRadiiDto;

  @ApiProperty({ enum: ['dark', 'light'] })
  defaultScheme: string;

  @ApiProperty({ type: [String], enum: ['dark', 'light'] })
  supportedSchemes: string[];

  @ApiProperty({ type: ThemeColorSchemesDto })
  colorSchemes: ThemeColorSchemesDto;
}
