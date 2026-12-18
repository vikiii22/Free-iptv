export type RegistrationMode = 'open' | 'invite' | 'approval';

export interface MaintenanceSettings {
  enabled: boolean;
  message: string;
}

export interface TmdbSettings {
  apiKeyEncrypted: string | null;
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
  smtp: {
    host: '',
    port: 587,
    secure: false,
    user: '',
    passwordEncrypted: null,
    from: 'JoseteV <no-reply@josetev.local>',
  },
};
