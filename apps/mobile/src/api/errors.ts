import { ApiError } from './client';

export function translateApiError(
  error: unknown,
  t: (key: string, vars?: Record<string, unknown>) => string,
): string {
  if (error instanceof ApiError) {
    const key = `auth.errors.${error.code}`;
    const translated = t(key);
    if (translated !== key) return translated;
  }
  return t('auth.errors.GENERIC');
}

export function extractTokenFromUrl(url: string): string | null {
  const match = /[?&]token=([^&#]+)/.exec(url);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
