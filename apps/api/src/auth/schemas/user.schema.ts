import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';
import { USER_ROLES, USER_STATUSES } from '../auth.types.js';
import type { Locale, UserRole, UserStatus } from '../auth.types.js';

export interface ParentalControl {
  enabled: boolean;
  pinHash: string | null;
  maxRating: number;
  failedAttempts?: number;
  lockedUntil?: Date | null;
  pinVersion?: number;
}

@Schema({ collection: 'users', timestamps: true, versionKey: false })
export class User {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  username: string;

  @Prop({ type: String, required: true })
  passwordHash: string;

  @Prop({ type: String, enum: USER_ROLES, default: 'user', index: true })
  role: UserRole;

  @Prop({ type: String, enum: USER_STATUSES, default: 'pending_verification', index: true })
  status: UserStatus;

  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  @Prop({ type: String, default: null })
  emailVerificationTokenHash: string | null;

  @Prop({ type: Date, default: null })
  emailVerificationExpiresAt: Date | null;

  @Prop({ type: String, default: null })
  passwordResetTokenHash: string | null;

  @Prop({ type: Date, default: null })
  passwordResetExpiresAt: Date | null;

  @Prop({ type: Boolean, default: false })
  mustChangePassword: boolean;

  @Prop({ type: Boolean, default: false })
  approvalRequired: boolean;

  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  @Prop({ type: Number, default: null })
  maxDevices: number | null;

  @Prop({ type: String, enum: ['es', 'en'], default: 'es' })
  locale: Locale;

  @Prop({ type: String, default: null })
  avatarUrl: string | null;

  @Prop({
    type: Object,
    default: () => ({ enabled: false, pinHash: null, maxRating: 12, failedAttempts: 0, lockedUntil: null, pinVersion: 0 }),
  })
  parentalControl: ParentalControl;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'InviteCode', default: null })
  inviteCodeId: Types.ObjectId | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Plan', default: null })
  planId: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  lastActiveAt: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
