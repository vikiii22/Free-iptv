import type { ColorScheme, ThemeColors, ThemeDefinition } from '@josetev/contracts';
import { AppException } from '../common/app-exception.js';

const HEX = /^#[0-9A-Fa-f]{6}$/;
const FONTS = ['Sora', 'Inter'];
const SCHEMES: ColorScheme[] = ['dark', 'light'];
const COLOR_KEYS: Array<keyof ThemeColors> = [
  'bg',
  'surface',
  'surface2',
  'border',
  'text',
  'textMuted',
  'primary',
  'onPrimary',
  'primaryText',
  'accent',
  'onAccent',
  'danger',
  'success',
  'warning',
  'focus',
  'gold',
];
const BACKGROUND_TYPES = ['gradient', 'image', 'video'];
const RADII_KEYS = ['sm', 'md', 'lg', 'xl', 'pill'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

export function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function isAllowedUrl(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string') return false;
  if (value.startsWith('//')) return false;
  return (
    /^https?:\/\/[^\s]+$/i.test(value) ||
    /^\/uploads\/[A-Za-z0-9._~\-/]+$/.test(value) ||
    /^\/brand\/[A-Za-z0-9._~\-/]+$/.test(value)
  );
}

export function validateTheme(candidate: unknown): asserts candidate is ThemeDefinition {
  const errors: string[] = [];
  if (!isRecord(candidate)) {
    throw new AppException('INVALID_THEME', 400, 'Tema inválido', ['theme debe ser un objeto']);
  }

  const version = candidate.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    errors.push('version debe ser un entero positivo');
  }

  const brand = candidate.brand;
  if (!isRecord(brand)) {
    errors.push('brand es obligatorio');
  } else {
    if (typeof brand.name !== 'string' || brand.name.trim().length < 1 || brand.name.trim().length > 40) {
      errors.push('brand.name debe tener entre 1 y 40 caracteres');
    }
    for (const key of ['logo', 'logoMark', 'favicon'] as const) {
      if (!isAllowedUrl(brand[key])) errors.push(`brand.${key} no es una URL permitida`);
    }
  }

  const login = candidate.login;
  if (!isRecord(login)) {
    errors.push('login es obligatorio');
  } else {
    for (const key of ['tagline', 'title'] as const) {
      const text = login[key];
      if (
        !isRecord(text) ||
        typeof text.es !== 'string' ||
        typeof text.en !== 'string' ||
        !text.es.trim() ||
        !text.en.trim() ||
        text.es.length > 160 ||
        text.en.length > 160
      ) {
        errors.push(`login.${key} debe incluir textos es/en de 1 a 160 caracteres`);
      }
    }
    const background = login.background;
    if (!isRecord(background)) {
      errors.push('login.background es obligatorio');
    } else {
      if (typeof background.type !== 'string' || !BACKGROUND_TYPES.includes(background.type)) {
        errors.push('login.background.type debe ser gradient, image o video');
      }
      if (
        !Array.isArray(background.colors) ||
        background.colors.length < 2 ||
        background.colors.some((color) => typeof color !== 'string' || !HEX.test(color))
      ) {
        errors.push('login.background.colors debe contener al menos 2 colores hex');
      }
      for (const key of ['imageUrl', 'videoUrl', 'posterUrl'] as const) {
        if (!isAllowedUrl(background[key])) {
          errors.push(`login.background.${key} no es una URL permitida`);
        }
      }
    }
  }

  const fonts = candidate.fonts;
  if (!isRecord(fonts)) {
    errors.push('fonts es obligatorio');
  } else {
    if (typeof fonts.heading !== 'string' || !FONTS.includes(fonts.heading)) {
      errors.push('fonts.heading no está empaquetada (Sora o Inter)');
    }
    if (typeof fonts.body !== 'string' || !FONTS.includes(fonts.body)) {
      errors.push('fonts.body no está empaquetada (Sora o Inter)');
    }
    if (typeof fonts.scale !== 'number' || !Number.isFinite(fonts.scale) || fonts.scale < 0.9 || fonts.scale > 1.15) {
      errors.push('fonts.scale debe estar entre 0.9 y 1.15');
    }
  }

  const radii = candidate.radii;
  if (!isRecord(radii)) {
    errors.push('radii es obligatorio');
  } else {
    for (const key of RADII_KEYS) {
      const value = radii[key];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 999) {
        errors.push(`radii.${key} debe ser un entero entre 0 y 999`);
      }
    }
  }

  const defaultScheme = candidate.defaultScheme;
  const supportedSchemes = candidate.supportedSchemes;
  if (typeof defaultScheme !== 'string' || !SCHEMES.includes(defaultScheme as ColorScheme)) {
    errors.push('defaultScheme debe ser dark o light');
  }
  if (
    !Array.isArray(supportedSchemes) ||
    supportedSchemes.length === 0 ||
    supportedSchemes.some((scheme) => typeof scheme !== 'string' || !SCHEMES.includes(scheme as ColorScheme)) ||
    !supportedSchemes.includes(defaultScheme as ColorScheme)
  ) {
    errors.push('supportedSchemes debe ser una lista no vacía de dark/light e incluir defaultScheme');
  }

  const colorSchemes = candidate.colorSchemes;
  if (!isRecord(colorSchemes)) {
    errors.push('colorSchemes es obligatorio');
  } else {
    for (const scheme of SCHEMES) {
      const colors = colorSchemes[scheme];
      if (!isRecord(colors)) {
        errors.push(`colorSchemes.${scheme} es obligatorio`);
        continue;
      }
      for (const key of COLOR_KEYS) {
        if (typeof colors[key] !== 'string' || !HEX.test(colors[key] as string)) {
          errors.push(`colorSchemes.${scheme}.${key} debe ser un color hex #RRGGBB`);
        }
      }
      const palette = colors as unknown as Record<string, string>;
      const pairs: Array<[string, string, number, string]> = [
        ['text', 'bg', 4.5, 'text/bg'],
        ['textMuted', 'bg', 4.5, 'textMuted/bg'],
        ['text', 'surface', 4.5, 'text/surface'],
        ['text', 'surface2', 4.5, 'text/surface2'],
        ['onPrimary', 'primary', 4.5, 'primary/onPrimary'],
        ['onAccent', 'accent', 4.5, 'accent/onAccent'],
        ['primaryText', 'bg', 4.5, 'primaryText/bg'],
        ['primaryText', 'surface', 4.5, 'primaryText/surface'],
        ['focus', 'bg', 3, 'focus/bg'],
      ];
      for (const [foreground, background, minimum, label] of pairs) {
        const fg = palette[foreground];
        const bg = palette[background];
        if (typeof fg !== 'string' || typeof bg !== 'string' || !HEX.test(fg) || !HEX.test(bg)) {
          continue;
        }
        const ratio = contrastRatio(fg, bg);
        if (ratio < minimum) {
          errors.push(
            `colorSchemes.${scheme}.${label} contraste ${ratio.toFixed(2)} < ${minimum}`,
          );
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new AppException('INVALID_THEME', 400, 'Tema inválido', errors);
  }
}
