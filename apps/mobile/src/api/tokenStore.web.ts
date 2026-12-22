import type { DeviceInfo } from './types';

const CSRF_KEY = 'jv_csrf';
const DEVICE_KEY = 'josetev.deviceId';
const REMEMBERED_IDENTIFIER_KEY = 'josetev.rememberedIdentifier';

export async function setRefreshToken(_token: string | null, _persist?: boolean): Promise<void> {
  // En web el refresh token vive en una cookie httpOnly gestionada por el servidor.
}

export async function getRefreshToken(): Promise<string | null> {
  return null;
}

export async function getRememberedIdentifier(): Promise<string | null> {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(REMEMBERED_IDENTIFIER_KEY) : null;
  } catch {
    return null;
  }
}

export async function setRememberedIdentifier(identifier: string | null): Promise<void> {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!identifier) {
      localStorage.removeItem(REMEMBERED_IDENTIFIER_KEY);
      return;
    }
    localStorage.setItem(REMEMBERED_IDENTIFIER_KEY, identifier);
  } catch {
    // Sin localStorage no se recuerda el usuario.
  }
}

export async function getRememberedPassword(): Promise<string | null> {
  // En web no se guarda la contraseña en localStorage por seguridad.
  return null;
}

export async function setRememberedPassword(_password: string | null): Promise<void> {
  // En web la sesión persistente usa la cookie httpOnly del servidor.
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const chunk of document.cookie.split(';')) {
    const separator = chunk.indexOf('=');
    if (separator < 0) continue;
    if (chunk.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(chunk.slice(separator + 1).trim());
    } catch {
      return chunk.slice(separator + 1).trim();
    }
  }
  return null;
}

export function getCsrfToken(): string | null {
  return readCookie(CSRF_KEY);
}

export function setCsrfToken(token: string | null): void {
  if (typeof document === 'undefined') return;
  if (token) {
    document.cookie = `${CSRF_KEY}=${encodeURIComponent(token)}; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`;
  } else {
    document.cookie = `${CSRF_KEY}=; Path=/; SameSite=Lax; Max-Age=0`;
  }
}

export async function getOrCreateDeviceInfo(): Promise<DeviceInfo> {
  let id: string | null = null;
  try {
    id = typeof localStorage !== 'undefined' ? localStorage.getItem(DEVICE_KEY) : null;
  } catch {
    id = null;
  }
  if (!id) {
    id = `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      localStorage.setItem(DEVICE_KEY, id);
    } catch {
      // Sin localStorage el id dura lo que la pestaña.
    }
  }
  return { id, name: 'Navegador web', type: 'web' };
}

export async function setAdminRefreshToken(_token: string | null): Promise<void> {
  // En web el refresh token original del admin vive en la cookie httpOnly jv_orig_rt.
}

export async function getAdminRefreshToken(): Promise<string | null> {
  return null;
}
