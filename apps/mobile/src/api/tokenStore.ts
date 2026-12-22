import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { DeviceInfo, DeviceType } from './types';

const REFRESH_KEY = 'josetev.refresh';
const DEVICE_KEY = 'josetev.deviceId';
const REMEMBERED_IDENTIFIER_KEY = 'josetev.rememberedIdentifier';
const REMEMBERED_PASSWORD_KEY = 'josetev.rememberedPassword';

let memoryRefreshToken: string | null = null;
let persistMode = true;

export async function setRefreshToken(token: string | null, persist?: boolean): Promise<void> {
  if (persist !== undefined) persistMode = persist;
  if (token === null) {
    memoryRefreshToken = null;
    await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
    return;
  }
  if (persistMode) {
    memoryRefreshToken = null;
    await SecureStore.setItemAsync(REFRESH_KEY, token);
  } else {
    memoryRefreshToken = token;
    await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
  }
}

export async function getRefreshToken(): Promise<string | null> {
  if (memoryRefreshToken) return memoryRefreshToken;
  try {
    return await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    return null;
  }
}

export async function getRememberedIdentifier(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REMEMBERED_IDENTIFIER_KEY);
  } catch {
    return null;
  }
}

export async function setRememberedIdentifier(identifier: string | null): Promise<void> {
  try {
    if (!identifier) {
      await SecureStore.deleteItemAsync(REMEMBERED_IDENTIFIER_KEY);
      return;
    }
    await SecureStore.setItemAsync(REMEMBERED_IDENTIFIER_KEY, identifier);
  } catch {
    // Si el almacenamiento seguro falla, el login sigue funcionando sin recordar usuario.
  }
}

export async function getRememberedPassword(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REMEMBERED_PASSWORD_KEY);
  } catch {
    return null;
  }
}

export async function setRememberedPassword(password: string | null): Promise<void> {
  try {
    if (!password) {
      await SecureStore.deleteItemAsync(REMEMBERED_PASSWORD_KEY);
      return;
    }
    await SecureStore.setItemAsync(REMEMBERED_PASSWORD_KEY, password);
  } catch {
    // Si el almacenamiento seguro falla, no se guarda la contraseña.
  }
}

export function getCsrfToken(): string | null {
  return null;
}

export function setCsrfToken(_token: string | null): void {
  // Los clientes nativos no usan cookies ni CSRF.
}

export async function getOrCreateDeviceInfo(): Promise<DeviceInfo> {
  let id: string | null = null;
  try {
    id = await SecureStore.getItemAsync(DEVICE_KEY);
  } catch {
    id = null;
  }
  if (!id) {
    id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    await SecureStore.setItemAsync(DEVICE_KEY, id).catch(() => undefined);
  }
  const isTv = Boolean(Platform.isTV);
  const type: DeviceType = isTv ? 'tv' : Platform.OS === 'ios' ? 'ios' : 'android';
  const name = isTv ? 'Android TV' : Platform.OS === 'ios' ? 'Dispositivo iOS' : 'Dispositivo Android';
  return { id, name, type };
}

const ADMIN_REFRESH_KEY = 'josetev.adminRefresh';
let memoryAdminRefreshToken: string | null = null;

export async function setAdminRefreshToken(token: string | null): Promise<void> {
  memoryAdminRefreshToken = token;
  if (token === null) {
    await SecureStore.deleteItemAsync(ADMIN_REFRESH_KEY).catch(() => undefined);
    return;
  }
  await SecureStore.setItemAsync(ADMIN_REFRESH_KEY, token).catch(() => undefined);
}

export async function getAdminRefreshToken(): Promise<string | null> {
  if (memoryAdminRefreshToken) return memoryAdminRefreshToken;
  try {
    return await SecureStore.getItemAsync(ADMIN_REFRESH_KEY);
  } catch {
    return null;
  }
}
