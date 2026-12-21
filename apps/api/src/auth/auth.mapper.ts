import type { UserDocument } from './schemas/user.schema.js';
import {
  DEFAULT_LIVE_BUFFER_SECONDS,
  DEFAULT_PLAYER_ENGINE,
  MAX_LIVE_BUFFER_SECONDS,
  MIN_LIVE_BUFFER_SECONDS,
  PLAYER_ENGINE_VALUES,
} from './schemas/user.schema.js';
import type { PlayerEngine } from './schemas/user.schema.js';
import type { PublicUserDto } from './dto/auth-responses.dto.js';

export function normalizeLiveBuffer(value: unknown): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_LIVE_BUFFER_SECONDS;
  return Math.min(MAX_LIVE_BUFFER_SECONDS, Math.max(MIN_LIVE_BUFFER_SECONDS, numeric));
}

export function normalizePlayerEngine(value: unknown): PlayerEngine {
  return typeof value === 'string' && (PLAYER_ENGINE_VALUES as readonly string[]).includes(value)
    ? (value as PlayerEngine)
    : DEFAULT_PLAYER_ENGINE;
}

type UserLike = Pick<
  UserDocument,
  | 'email'
  | 'username'
  | 'role'
  | 'status'
  | 'emailVerifiedAt'
  | 'locale'
  | 'avatarUrl'
  | 'maxDevices'
  | 'mustChangePassword'
  | 'parentalControl'
  | 'playerSettings'
  | 'planId'
  | 'createdAt'
  | 'updatedAt'
> & { _id: unknown };

export function toPublicUser(user: UserLike): PublicUserDto {
  const now = new Date().toISOString();
  return {
    id: String(user._id),
    email: user.email,
    username: user.username,
    role: user.role,
    status: user.status,
    emailVerified: Boolean(user.emailVerifiedAt),
    locale: user.locale,
    avatarUrl: user.avatarUrl ?? null,
    maxDevices: user.maxDevices ?? null,
    mustChangePassword: Boolean(user.mustChangePassword),
    parentalControl: {
      enabled: Boolean(user.parentalControl?.enabled),
      maxRating: user.parentalControl?.maxRating ?? 12,
    },
    playerSettings: {
      liveBufferSeconds: normalizeLiveBuffer(user.playerSettings?.liveBufferSeconds),
      playerEngine: normalizePlayerEngine(user.playerSettings?.playerEngine),
    },
    planId: user.planId ? String(user.planId) : null,
    createdAt: user.createdAt ? user.createdAt.toISOString() : now,
    updatedAt: user.updatedAt ? user.updatedAt.toISOString() : now,
  };
}
