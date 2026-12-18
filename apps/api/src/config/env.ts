import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export interface FeatureFlags {
  tmdb: boolean;
  addons: boolean;
  live: boolean;
  epg: boolean;
  vod: boolean;
}

export interface EnvConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  host: string;
  mongoUri: string;
  redisUrl: string | null;
  jwtAccessSecret: string;
  encryptionKey: string;
  corsOrigins: string[];
  webPublicUrl: string;
  themeFile: string;
  uploadDir: string;
  devExposeAuthTokens: boolean;
  seedOnStart: boolean;
  seedAdminEmail: string;
  seedAdminPassword: string;
  seedDemoEmail: string;
  seedDemoPassword: string;
  appVersion: string;
  publicApiUrl: string;
  streamEntryTokenTtlSeconds: number;
  streamChildTokenTtlSeconds: number;
  healthCheckCron: string;
  allowPrivateUpstreams: boolean;
  tmdbApiKey: string;
  features: FeatureFlags;
}

export class EnvValidationError extends Error {
  constructor(message: string) {
    super(`Configuración de entorno inválida: ${message}`);
    this.name = 'EnvValidationError';
  }
}

function required(source: NodeJS.ProcessEnv, key: string): string {
  const value = source[key]?.trim();
  if (!value) throw new EnvValidationError(`falta la variable ${key}`);
  return value;
}

function toInt(value: string | undefined, fallback: number, key: string): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
    throw new EnvValidationError(`${key} debe ser un entero positivo`);
  }
  return parsed;
}

function toBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

export function isValidEncryptionKey(value: string): boolean {
  if (/^[0-9a-fA-F]{64}$/.test(value)) return true;
  try {
    return Buffer.from(value, 'base64').length === 32;
  } catch {
    return false;
  }
}

export function resolveThemeFile(configured: string | undefined, cwd = process.cwd()): string {
  if (configured && configured.trim()) {
    const candidate = resolve(cwd, configured.trim());
    if (!existsSync(candidate)) {
      throw new EnvValidationError(`THEME_FILE no existe: ${candidate}`);
    }
    return candidate;
  }
  const candidates = [resolve(cwd, 'theme.json'), resolve(cwd, '../../theme.json')];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new EnvValidationError(
      `no se encontró theme.json (buscado en ${candidates.join(', ')}); define THEME_FILE`,
    );
  }
  return found;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): EnvConfig {
  const nodeEnvRaw = (source.NODE_ENV ?? 'development').trim();
  const nodeEnv = (['development', 'test', 'production'] as const).includes(
    nodeEnvRaw as 'development' | 'test' | 'production',
  )
    ? (nodeEnvRaw as 'development' | 'test' | 'production')
    : 'development';

  const jwtAccessSecret = required(source, 'JWT_ACCESS_SECRET');
  if (jwtAccessSecret.length < 32) {
    throw new EnvValidationError('JWT_ACCESS_SECRET debe tener al menos 32 caracteres');
  }

  const encryptionKey = required(source, 'ENCRYPTION_KEY');
  if (!isValidEncryptionKey(encryptionKey)) {
    throw new EnvValidationError('ENCRYPTION_KEY debe ser 64 caracteres hex o base64 de 32 bytes');
  }

  const corsOrigins = (source.CORS_ORIGINS ?? 'http://localhost:8081,http://localhost:8080')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: toInt(source.PORT, 3000, 'PORT'),
    host: (source.HOST ?? '0.0.0.0').trim(),
    mongoUri: required(source, 'MONGODB_URI'),
    redisUrl: source.REDIS_URL?.trim() || null,
    jwtAccessSecret,
    encryptionKey,
    corsOrigins,
    webPublicUrl: (source.WEB_PUBLIC_URL ?? 'http://localhost:8081').replace(/\/+$/, ''),
    themeFile: resolveThemeFile(source.THEME_FILE, cwd),
    uploadDir: resolve(cwd, source.UPLOAD_DIR?.trim() || './uploads'),
    devExposeAuthTokens: toBool(source.DEV_EXPOSE_AUTH_TOKENS, false),
    seedOnStart: toBool(source.SEED_ON_START, false),
    seedAdminEmail: (source.SEED_ADMIN_EMAIL ?? 'admin@josetev.local').trim().toLowerCase(),
    seedAdminPassword: source.SEED_ADMIN_PASSWORD ?? 'Admin1234!',
    seedDemoEmail: (source.SEED_DEMO_EMAIL ?? 'demo@josetev.local').trim().toLowerCase(),
    seedDemoPassword: source.SEED_DEMO_PASSWORD ?? 'Demo1234!',
    appVersion: (source.APP_VERSION ?? '0.1.0').trim(),
    publicApiUrl: (source.PUBLIC_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/+$/, ''),
    streamEntryTokenTtlSeconds: toInt(source.STREAM_ENTRY_TOKEN_TTL_SECONDS, 120, 'STREAM_ENTRY_TOKEN_TTL_SECONDS'),
    streamChildTokenTtlSeconds: toInt(source.STREAM_CHILD_TOKEN_TTL_SECONDS, 14400, 'STREAM_CHILD_TOKEN_TTL_SECONDS'),
    healthCheckCron: (source.HEALTH_CHECK_CRON ?? '*/5 * * * *').trim(),
    allowPrivateUpstreams: toBool(source.ALLOW_PRIVATE_UPSTREAMS, false),
    tmdbApiKey: source.TMDB_API_KEY?.trim() || '',
    features: {
      tmdb: toBool(source.FEATURE_TMDB, false),
      addons: toBool(source.FEATURE_ADDONS, false),
      live: toBool(source.FEATURE_LIVE, false),
      epg: toBool(source.FEATURE_EPG, false),
      vod: toBool(source.FEATURE_VOD, false),
    },
  };
}
