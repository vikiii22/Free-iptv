import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type EpgSourceType = 'url' | 'demo';
export type EpgSyncStatus = 'never' | 'ok' | 'error';

export interface EpgSyncStats {
  channels: number;
  programmes: number;
  linked: number;
  errors: number;
}

export function emptyEpgStats(): EpgSyncStats {
  return { channels: 0, programmes: 0, linked: 0, errors: 0 };
}

@Schema({ collection: 'epgsources', timestamps: true, versionKey: false })
export class EpgSource {
  @Prop({ type: String, required: true, trim: true, unique: true })
  name: string;

  @Prop({ type: String, enum: ['url', 'demo'], required: true, default: 'url' })
  type: EpgSourceType;

  @Prop({ type: String, default: null })
  urlEncrypted: string | null;

  @Prop({ type: Boolean, default: true, index: true })
  enabled: boolean;

  @Prop({ type: String, default: '0 5 * * *' })
  syncCron: string;

  @Prop({ type: String, enum: ['never', 'ok', 'error'], default: 'never' })
  lastSyncStatus: EpgSyncStatus;

  @Prop({ type: String, default: null })
  lastSyncError: string | null;

  @Prop({ type: Date, default: null })
  lastSyncAt: Date | null;

  @Prop({ type: Date, default: null, index: true })
  nextSyncAt: Date | null;

  @Prop({ type: Object, default: () => emptyEpgStats() })
  lastSyncStats: EpgSyncStats;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  /** Propietario cuando la fuente EPG es personal; null = global. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null, index: true })
  ownerId: Types.ObjectId | null;

  /** Fuente M3U personal de la que se deriva esta EPG (Xtream). */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Source', default: null, index: true })
  linkedSourceId: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export type EpgSourceDocument = HydratedDocument<EpgSource>;
export const EpgSourceSchema = SchemaFactory.createForClass(EpgSource);
