import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';
import { DEVICE_TYPES } from '../auth.types.js';
import type { DeviceType } from '../auth.types.js';

@Schema({ collection: 'sessions', timestamps: true, versionKey: false })
export class Session {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Number, required: true })
  slot: number;

  @Prop({ type: String, required: true })
  refreshTokenHash: string;

  @Prop({ type: [String], default: [] })
  usedRefreshTokenHashes: string[];

  @Prop({ type: String, required: true })
  familyId: string;

  @Prop({ type: String, default: null })
  deviceId: string | null;

  @Prop({ type: String, default: 'Dispositivo' })
  deviceName: string;

  @Prop({ type: String, enum: DEVICE_TYPES, default: 'web' })
  deviceType: DeviceType;

  @Prop({ type: String, default: '' })
  userAgent: string;

  @Prop({ type: String, default: '' })
  ip: string;

  @Prop({ type: Boolean, default: false })
  rememberMe: boolean;

  @Prop({ type: Date, default: () => new Date() })
  lastActiveAt: Date;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ type: String, default: null })
  revokedReason: string | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  impersonatedBy: Types.ObjectId | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Session', default: null })
  adminSessionId: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export type SessionDocument = HydratedDocument<Session>;
export const SessionSchema = SchemaFactory.createForClass(Session);

SessionSchema.index(
  { userId: 1, slot: 1 },
  {
    unique: true,
    partialFilterExpression: { revokedAt: null },
    name: 'uniq_active_session_slot',
  },
);
SessionSchema.index({ userId: 1, revokedAt: 1 });
