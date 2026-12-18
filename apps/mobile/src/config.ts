import Constants from 'expo-constants';
import { Platform } from 'react-native';

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

const configuredBase = process.env.EXPO_PUBLIC_API_URL?.trim();

const fallbackBase = Platform.OS === 'android' ? 'http://10.0.2.2:3000/api/v1' : 'http://localhost:3000/api/v1';

export const API_BASE_URL = trimTrailingSlash(configuredBase || fallbackBase);

export const API_ORIGIN = API_BASE_URL.endsWith('/api/v1')
  ? API_BASE_URL.slice(0, -'/api/v1'.length)
  : API_BASE_URL.replace(/\/api\/v1$/, '');

export const APP_VERSION: string = Constants.expoConfig?.version ?? '0.1.0';

export function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const value = path.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('//')) return null;
  if (value.startsWith('/')) return `${API_ORIGIN}${value}`;
  return null;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}
