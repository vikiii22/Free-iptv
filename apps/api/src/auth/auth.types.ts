export type UserRole = 'user' | 'support' | 'admin';
export type UserStatus =
  | 'pending_verification'
  | 'pending_approval'
  | 'active'
  | 'suspended'
  | 'banned';
export type Locale = 'es' | 'en';
export type DeviceType = 'web' | 'android' | 'ios' | 'tv';
export type ClientMode = 'web' | 'native';

export const USER_ROLES: UserRole[] = ['user', 'support', 'admin'];
export const USER_STATUSES: UserStatus[] = [
  'pending_verification',
  'pending_approval',
  'active',
  'suspended',
  'banned',
];
export const DEVICE_TYPES: DeviceType[] = ['web', 'android', 'ios', 'tv'];
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
export const PASSWORD_MESSAGE =
  'La contraseña debe tener al menos 8 caracteres, una mayúscula, una minúscula y un número';

export const REFRESH_COOKIE = 'jv_rt';
export const CSRF_COOKIE = 'jv_csrf';
export const IMPERSONATION_COOKIE = 'jv_orig_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const CSRF_COOKIE_PATH = '/';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  sessionId: string;
  impersonatedBy: string | null;
  flagFfmpeg: boolean;
}

export interface AccessPayload {
  sub: string;
  sid: string;
  role: UserRole;
  imp?: string;
}

export interface RequestMeta {
  ip: string;
  userAgent: string;
}

export interface DeviceInfo {
  id?: string;
  name?: string;
  type?: DeviceType;
}
