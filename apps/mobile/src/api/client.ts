import { Platform } from 'react-native';
import { apiUrl } from '../config';
import {
  getCsrfToken,
  getRefreshToken,
  setCsrfToken,
  setRefreshToken,
} from './tokenStore';
import type { ApiErrorPayload, LoginResponseDto } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  headers?: Record<string, string>;
  skipRefresh?: boolean;
}

interface ApiClientListener {
  onSessionRefreshed?: (data: LoginResponseDto) => void;
  onAuthExpired?: () => void;
}

let accessToken: string | null = null;
let refreshInFlight: Promise<LoginResponseDto | null> | null = null;
let listener: ApiClientListener = {};

const isWeb = Platform.OS === 'web';

export function configureApiClient(next: ApiClientListener): void {
  listener = next;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

function isAuthenticationCall(path: string): boolean {
  return (
    path.startsWith('/auth/login') ||
    path.startsWith('/auth/refresh') ||
    path.startsWith('/auth/logout') ||
    path.startsWith('/auth/register') ||
    path.startsWith('/auth/forgot-password') ||
    path.startsWith('/auth/reset-password') ||
    path.startsWith('/auth/verify-email') ||
    path.startsWith('/auth/resend-verification')
  );
}

async function refreshSessionInternal(): Promise<LoginResponseDto | null> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Client-Platform': isWeb ? 'web' : 'native',
  };
  const body: Record<string, unknown> = {};

  if (isWeb) {
    const csrf = getCsrfToken();
    if (!csrf) return null;
    headers['X-CSRF-Token'] = csrf;
  } else {
    const stored = await getRefreshToken();
    if (!stored) return null;
    body.refreshToken = stored;
  }

  try {
    const response = await fetch(apiUrl('/auth/refresh'), {
      method: 'POST',
      headers,
      credentials: isWeb ? 'include' : 'omit',
      body: JSON.stringify(body),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as LoginResponseDto;
    if (!data.accessToken) return null;
    accessToken = data.accessToken;
    if (isWeb) {
      if (data.csrfToken) setCsrfToken(data.csrfToken);
    } else {
      await setRefreshToken(data.refreshToken ?? null);
    }
    return data;
  } catch {
    return null;
  }
}

/** Refresca la sesión una sola vez aunque haya varias peticiones 401 en paralelo. */
export function refreshSession(): Promise<LoginResponseDto | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshSessionInternal().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const auth = options.auth !== false;
  const url = /^https?:\/\//i.test(path) ? path : apiUrl(path);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Client-Platform': isWeb ? 'web' : 'native',
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (isWeb && method !== 'GET' && options.headers?.['X-CSRF-Token'] === undefined) {
    const csrf = getCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      credentials: isWeb ? 'include' : 'omit',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el servidor');
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (response.ok) return payload as T;

  const errorPayload = (payload ?? {}) as Partial<ApiErrorPayload>;
  const code = typeof errorPayload.code === 'string' ? errorPayload.code : 'GENERIC';
  const message =
    typeof errorPayload.message === 'string' && errorPayload.message
      ? errorPayload.message
      : `Error ${response.status}`;

  if (response.status === 401 && auth && !options.skipRefresh && !isAuthenticationCall(path)) {
    const refreshed = await refreshSession();
    if (refreshed) {
      listener.onSessionRefreshed?.(refreshed);
      return apiFetch<T>(path, { ...options, skipRefresh: true });
    }
    listener.onAuthExpired?.();
  }

  throw new ApiError(response.status, code, message, errorPayload.details);
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
