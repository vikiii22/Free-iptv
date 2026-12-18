import type { ThemeDefinition } from './theme.js';

export type RegistrationMode = 'open' | 'invite' | 'approval';

export interface RegistrationInfo {
  mode: RegistrationMode;
  requiresEmailVerification: boolean;
  requiresInvite: boolean;
  requiresApproval: boolean;
}

export interface AppInfo {
  name: string;
  version: string;
  apiVersion: string;
}

export interface MaintenanceInfo {
  enabled: boolean;
  message: string;
}

export interface FeatureFlags {
  tmdb: boolean;
  addons: boolean;
  live: boolean;
  epg: boolean;
  vod: boolean;
}

export interface BootstrapResponse {
  app: AppInfo;
  theme: ThemeDefinition;
  registration: RegistrationInfo;
  maintenance: MaintenanceInfo;
  locales: ['es', 'en'];
  features: FeatureFlags;
}
