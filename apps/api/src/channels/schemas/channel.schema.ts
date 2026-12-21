import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';
import type { CatchupInfo } from '../../sources/m3u/m3u.types.js';

@Schema({ _id: false })
export class ChannelOffer {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Source', required: true })
  sourceId: Types.ObjectId;

  /** URL del stream cifrada (AES-256-GCM). */
  @Prop({ type: String, required: true })
  streamUrlEncrypted: string;

  @Prop({ type: String, default: null })
  headersEncrypted: string | null;

  @Prop({
    type: Object,
    default: () => ({
      supported: false,
      type: null,
      days: 7,
      sourceTemplate: null,
      timezone: 'UTC',
      correctionHours: 0,
    }),
  })
  catchup: CatchupInfo;

  @Prop({ type: Date, required: true })
  lastSeenAt: Date;

  @Prop({ type: Boolean, default: null })
  healthy: boolean | null;

  @Prop({ type: String, default: '' })
  rawName: string;
}

export const ChannelOfferSchema = SchemaFactory.createForClass(ChannelOffer);

export interface ChannelHealth {
  status: 'unknown' | 'online' | 'offline';
  lastCheckedAt: Date | null;
  lastError: string | null;
  latencyMs: number | null;
  consecutiveFailures: number;
}

export const EMPTY_CHANNEL_HEALTH: ChannelHealth = {
  status: 'unknown',
  lastCheckedAt: null,
  lastError: null,
  latencyMs: null,
  consecutiveFailures: 0,
};

@Schema({ collection: 'channels', timestamps: true, versionKey: false })
export class Channel {
  /** Propietario del canal; null = canal de fuente global visible para todos. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null, index: true })
  ownerId: Types.ObjectId | null;

  /** `tvg:<id>|name:<nombre>` si hay tvg-id; si no `name:<nombre normalizado>`. Único por propietario. */
  @Prop({ type: String, required: true })
  dedupeKey: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: Number, required: true, index: true })
  number: number;

  @Prop({ type: String, default: null })
  logo: string | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Category', default: null, index: true })
  categoryId: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  tvgId: string | null;

  /** ID de canal en el XMLTV; por defecto tvgId, editable manualmente. */
  @Prop({ type: String, default: null, index: true })
  epgId: string | null;

  @Prop({ type: String, default: null })
  language: string | null;

  @Prop({ type: String, default: '' })
  groupTitle: string;

  @Prop({ type: Boolean, default: true })
  isVisible: boolean;

  /** true si tiene al menos una oferta de fuente habilitada. */
  @Prop({ type: Boolean, default: true, index: true })
  available: boolean;

  @Prop({ type: [ChannelOfferSchema], default: [] })
  offers: ChannelOffer[];

  @Prop({ type: Object, default: () => ({ ...EMPTY_CHANNEL_HEALTH }) })
  health: ChannelHealth;

  createdAt?: Date;
  updatedAt?: Date;
}

export type ChannelDocument = HydratedDocument<Channel>;
export const ChannelSchema = SchemaFactory.createForClass(Channel);
ChannelSchema.index({ ownerId: 1, dedupeKey: 1 }, { unique: true });
ChannelSchema.index({ ownerId: 1, available: 1, isVisible: 1, number: 1 });
ChannelSchema.index({ ownerId: 1, categoryId: 1 });
ChannelSchema.index({ available: 1, isVisible: 1, number: 1 });

/** Esquema embebido en users.channels: sin índices propios. */
export const EmbeddedChannelSchema = SchemaFactory.createForClass(Channel);
EmbeddedChannelSchema.clearIndexes();
