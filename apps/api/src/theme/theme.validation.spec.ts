import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ThemeDefinition } from '@josetev/contracts';
import { AppException } from '../common/app-exception.js';
import { validateTheme } from './theme.validation.js';

function loadDefaultTheme(): ThemeDefinition {
  return JSON.parse(
    readFileSync(new URL('../../../../theme.json', import.meta.url), 'utf8'),
  ) as ThemeDefinition;
}

function cloneDefault(): ThemeDefinition {
  return JSON.parse(JSON.stringify(loadDefaultTheme())) as ThemeDefinition;
}

function expectInvalid(theme: unknown, detailFragment?: string): void {
  try {
    validateTheme(theme);
    throw new Error('Se esperaba que el tema fuese inválido');
  } catch (error) {
    expect(error).toBeInstanceOf(AppException);
    const appError = error as AppException;
    expect(appError.code).toBe('INVALID_THEME');
    expect(appError.getStatus()).toBe(400);
    if (detailFragment) {
      expect(JSON.stringify(appError.details)).toContain(detailFragment);
    }
  }
}

describe('validateTheme', () => {
  it('acepta el tema por defecto', () => {
    expect(() => validateTheme(cloneDefault())).not.toThrow();
  });

  it('rechaza un color no hexadecimal', () => {
    const theme = cloneDefault();
    (theme.colorSchemes.dark as unknown as Record<string, string>).primary = 'rojo';
    expectInvalid(theme, 'primary');
  });

  it('rechaza un contraste AA insuficiente entre primary y onPrimary', () => {
    const theme = cloneDefault();
    theme.colorSchemes.dark.onPrimary = '#6C4DFF';
    expectInvalid(theme, 'primary/onPrimary');
  });

  it('rechaza una fuente no empaquetada', () => {
    const theme = cloneDefault();
    (theme.fonts as unknown as Record<string, unknown>).heading = 'Comic Sans MS';
    expectInvalid(theme, 'fonts.heading');
  });

  it('rechaza URLs javascript: en el fondo del login', () => {
    const theme = cloneDefault();
    theme.login.background.imageUrl = 'javascript:alert(1)';
    expectInvalid(theme, 'background.imageUrl');
  });

  it('acepta URLs /uploads/ y https en el fondo del login', () => {
    const theme = cloneDefault();
    theme.login.background.imageUrl = '/uploads/a.png';
    expect(() => validateTheme(theme)).not.toThrow();
    theme.login.background.videoUrl = 'https://cdn.example/a.mp4';
    expect(() => validateTheme(theme)).not.toThrow();
  });

  it('rechaza una escala tipográfica fuera de rango y acepta 1.1', () => {
    const invalid = cloneDefault();
    invalid.fonts.scale = 2;
    expectInvalid(invalid, 'fonts.scale');

    const valid = cloneDefault();
    valid.fonts.scale = 1.1;
    expect(() => validateTheme(valid)).not.toThrow();
  });

  it('rechaza supportedSchemes sin defaultScheme', () => {
    const theme = cloneDefault();
    theme.supportedSchemes = ['light'];
    expectInvalid(theme, 'supportedSchemes');
  });
});
