import { fileURLToPath } from 'node:url';

export function setTestEnv(mongoUri: string): void {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongoUri;
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789-abcdefghijklmnopqrstuvwxyz';
  process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.THEME_FILE = fileURLToPath(new URL('../../../theme.json', import.meta.url));
  process.env.DEV_EXPOSE_AUTH_TOKENS = 'true';
  process.env.CORS_ORIGINS = 'http://localhost:8081';
  process.env.SEED_ON_START = 'false';
  process.env.THROTTLE_DISABLED = 'true';
  process.env.ALLOW_PRIVATE_UPSTREAMS = 'true';
  process.env.TMDB_API_KEY = '';
  process.env.FEATURE_TMDB = 'false';
  process.env.FEATURE_ADDONS = 'false';
  process.env.FEATURE_LIVE = 'false';
  process.env.FEATURE_EPG = 'false';
  process.env.FEATURE_VOD = 'false';
}
