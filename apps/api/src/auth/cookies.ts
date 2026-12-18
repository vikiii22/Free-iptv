import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  CSRF_COOKIE,
  CSRF_COOKIE_PATH,
  IMPERSONATION_COOKIE,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
} from './auth.types.js';

export interface CookieOptions {
  path?: string;
  maxAgeSeconds?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`];
  if (options.maxAgeSeconds !== undefined) {
    const maxAge = Math.max(0, Math.floor(options.maxAgeSeconds));
    parts.push(`Max-Age=${maxAge}`);
    parts.push(`Expires=${new Date(Date.now() + maxAge * 1000).toUTCString()}`);
  }
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  return parts.join('; ');
}

export function readCookie(req: FastifyRequest, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const chunk of header.split(';')) {
    const separator = chunk.indexOf('=');
    if (separator < 0) continue;
    const key = chunk.slice(0, separator).trim();
    if (key !== name) continue;
    const raw = chunk.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return undefined;
}

export function setResponseCookies(reply: FastifyReply, cookies: string[]): void {
  reply.header('Set-Cookie', cookies);
}

export function expiredCookie(name: string, path: string): string {
  return serializeCookie(name, '', { path, maxAgeSeconds: 0, httpOnly: false });
}

export interface AuthCookiePayload {
  refreshToken: string;
  csrfToken: string;
  refreshExpiresAt: Date;
}

export function buildAuthCookieHeaders(
  isProduction: boolean,
  result: AuthCookiePayload,
  extra: string[] = [],
): string[] {
  const maxAge = Math.max(1, Math.floor((result.refreshExpiresAt.getTime() - Date.now()) / 1000));
  const base = { sameSite: 'Lax' as const, secure: isProduction };
  return [
    serializeCookie(REFRESH_COOKIE, result.refreshToken, {
      ...base,
      httpOnly: true,
      path: REFRESH_COOKIE_PATH,
      maxAgeSeconds: maxAge,
    }),
    serializeCookie(CSRF_COOKIE, result.csrfToken, {
      ...base,
      httpOnly: false,
      path: CSRF_COOKIE_PATH,
      maxAgeSeconds: maxAge,
    }),
    ...extra,
  ];
}

export function expiredAuthCookies(isProduction: boolean, extra: string[] = []): string[] {
  const base = { sameSite: 'Lax' as const, secure: isProduction };
  return [
    serializeCookie(REFRESH_COOKIE, '', {
      ...base,
      httpOnly: true,
      path: REFRESH_COOKIE_PATH,
      maxAgeSeconds: 0,
    }),
    serializeCookie(CSRF_COOKIE, '', {
      ...base,
      httpOnly: false,
      path: CSRF_COOKIE_PATH,
      maxAgeSeconds: 0,
    }),
    ...extra,
  ];
}

export function impersonationCookie(isProduction: boolean, adminRefreshToken: string): string {
  return serializeCookie(IMPERSONATION_COOKIE, adminRefreshToken, {
    sameSite: 'Lax',
    secure: isProduction,
    httpOnly: true,
    path: REFRESH_COOKIE_PATH,
    maxAgeSeconds: 30 * 24 * 3600,
  });
}

export function expiredImpersonationCookie(isProduction: boolean): string {
  return serializeCookie(IMPERSONATION_COOKIE, '', {
    sameSite: 'Lax',
    secure: isProduction,
    httpOnly: true,
    path: REFRESH_COOKIE_PATH,
    maxAgeSeconds: 0,
  });
}
