import { DEFAULT_CLASSIFICATION_PATTERNS } from '../sources/m3u/m3u.classifier.js';

export type RegistrationMode = 'open' | 'invite' | 'approval';

export interface MaintenanceSettings {
  enabled: boolean;
  message: string;
}

export interface TmdbSettings {
  apiKeyEncrypted: string | null;
}

export interface ClassificationSettings {
  seriesPatterns: string[];
  seriesGroups: string[];
  vodGroups: string[];
  vodExtensions: string[];
}

export interface SmtpSettings {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passwordEncrypted: string | null;
  from: string;
}

export interface GlobalSettings {
  registrationMode: RegistrationMode;
  requireEmailVerification: boolean;
  defaultMaxDevices: number;
  accessTokenTtlSeconds: number;
  refreshTtlDays: number;
  refreshTtlHoursShort: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  maintenance: MaintenanceSettings;
  tmdb: TmdbSettings;
  smtp: SmtpSettings;
  classification: ClassificationSettings;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  registrationMode: 'open',
  requireEmailVerification: true,
  defaultMaxDevices: 3,
  accessTokenTtlSeconds: 900,
  refreshTtlDays: 30,
  refreshTtlHoursShort: 12,
  maxLoginAttempts: 5,
  lockoutMinutes: 15,
  maintenance: { enabled: false, message: '' },
  tmdb: { apiKeyEncrypted: null },
  classification: {
    seriesPatterns: [...DEFAULT_CLASSIFICATION_PATTERNS.seriesPatterns],
    seriesGroups: [...DEFAULT_CLASSIFICATION_PATTERNS.seriesGroups],
    vodGroups: [...DEFAULT_CLASSIFICATION_PATTERNS.vodGroups],
    vodExtensions: [...DEFAULT_CLASSIFICATION_PATTERNS.vodExtensions],
  },
  smtp: {
    host: '',
    port: 587,
    secure: false,
    user: '',
    passwordEncrypted: null,
    from: 'JoseteV <no-reply@josetev.local>',
  },
};
