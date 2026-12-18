import type { UserDocument } from './schemas/user.schema.js';
import type { PublicUserDto } from './dto/auth-responses.dto.js';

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
    planId: user.planId ? String(user.planId) : null,
    createdAt: user.createdAt ? user.createdAt.toISOString() : now,
    updatedAt: user.updatedAt ? user.updatedAt.toISOString() : now,
  };
}
