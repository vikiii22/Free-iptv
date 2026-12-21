import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';
import { AddonRecord, EmbeddedAddonRecordSchema } from '../../addons/schemas/addon.schema.js';
import { Category, EmbeddedCategorySchema } from '../../categories/schemas/category.schema.js';
import { Channel, EmbeddedChannelSchema } from '../../channels/schemas/channel.schema.js';
import { EmbeddedFavorite, EmbeddedFavoriteSchema } from '../../favorites/schemas/favorite.schema.js';
import { Source, EmbeddedSourceSchema } from '../../sources/schemas/source.schema.js';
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

export const PLAYER_ENGINE_VALUES = ['auto', 'native', 'vlc'] as const;
export type PlayerEngine = (typeof PLAYER_ENGINE_VALUES)[number];
export const DEFAULT_PLAYER_ENGINE: PlayerEngine = 'auto';

export interface PlayerSettings {
  liveBufferSeconds: number;
  playerEngine: PlayerEngine;
}

export const DEFAULT_LIVE_BUFFER_SECONDS = 30;
export const MIN_LIVE_BUFFER_SECONDS = 5;
export const MAX_LIVE_BUFFER_SECONDS = 120;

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

  /** Permite usar FFmpeg del servidor (transcode y metadatos/subtítulos de torrents). */
  @Prop({ type: Boolean, default: false })
  flagFfmpeg: boolean;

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

  @Prop({
    type: Object,
    default: () => ({
      liveBufferSeconds: DEFAULT_LIVE_BUFFER_SECONDS,
      playerEngine: DEFAULT_PLAYER_ENGINE,
    }),
  })
  playerSettings: PlayerSettings;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'InviteCode', default: null })
  inviteCodeId: Types.ObjectId | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Plan', default: null })
  planId: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  lastActiveAt: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  /** Datos propios del usuario: listas M3U, categorías y canales personales. */
  @Prop({ type: [EmbeddedSourceSchema], default: [], select: false })
  sources: Source[];

  @Prop({ type: [EmbeddedCategorySchema], default: [], select: false })
  categories: Category[];

  @Prop({ type: [EmbeddedChannelSchema], default: [], select: false })
  channels: Channel[];

  /** Addons externos personales instalados por el usuario. */
  @Prop({ type: [EmbeddedAddonRecordSchema], default: [], select: false })
  addons: AddonRecord[];

  /** Canales y contenidos favoritos del usuario. */
  @Prop({ type: [EmbeddedFavoriteSchema], default: [], select: false })
  favorites: EmbeddedFavorite[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ 'sources._id': 1 });
UserSchema.index({ 'channels._id': 1 });
UserSchema.index({ 'addons._id': 1 });
UserSchema.index({ 'favorites.targetId': 1 });
