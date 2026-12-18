import type { ThemeDefinition } from '@josetev/contracts';
import defaultThemeJson from '../../../../theme.json';

export type ThemeOverride = {
  [K in keyof ThemeDefinition]?: unknown;
};

export const defaultTheme = defaultThemeJson as unknown as ThemeDefinition;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => clone(item)) as unknown as T;
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) result[key] = clone(item);
    return result as T;
  }
  return value;
}

export function mergeThemeValues(base: unknown, override: unknown): unknown {
  if (override === undefined) return clone(base);
  if (!isPlainObject(base) || !isPlainObject(override)) return clone(override);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(base)) result[key] = clone(value);
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const current = result[key];
    result[key] = isPlainObject(current) && isPlainObject(value) ? mergeThemeValues(current, value) : clone(value);
  }
  return result;
}

/**
 * Fusiona un tema (normalmente el efectivo del backend) sobre el tema por defecto.
 * Los arrays se reemplazan; los objetos se fusionan en profundidad.
 */
export function resolveTheme(
  base: ThemeDefinition = defaultTheme,
  override: unknown = undefined,
): ThemeDefinition {
  return mergeThemeValues(base, override) as ThemeDefinition;
}
