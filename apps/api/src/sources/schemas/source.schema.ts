import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type SourceType = 'url' | 'upload';
export type SourceSyncStatus = 'never' | 'ok' | 'error';

export interface SourceSyncStats {
  channels: number;
  channelsNew: number;
  channelsUpdated: number;
  channelsRemoved: number;
  movies: number;
  series: number;
  episodes: number;
  skipped: number;
  errors: number;
}

export function emptySyncStats(): SourceSyncStats {
  return {
    channels: 0,
    channelsNew: 0,
    channelsUpdated: 0,
    channelsRemoved: 0,
    movies: 0,
    series: 0,
    episodes: 0,
    skipped: 0,
    errors: 0,
  };
}

@Schema({ collection: 'sources', timestamps: true, versionKey: false })
export class Source {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** Propietario de la lista; null = fuente global visible para todos. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null, index: true })
  ownerId: Types.ObjectId | null;

  @Prop({ type: String, enum: ['url', 'upload'], required: true })
  type: SourceType;

  /** URL original cifrada (AES-256-GCM). Nunca se devuelve al cliente. */
  @Prop({ type: String, default: null })
  urlEncrypted: string | null;

  /** Ruta local del fichero subido o del asset demo (solo servidor). */
  @Prop({ type: String, default: null })
  filePath: string | null;

  @Prop({ type: Boolean, default: true, index: true })
  enabled: boolean;

  /** Menor número = mayor prioridad entre fuentes. */
  @Prop({ type: Number, default: 100 })
  priority: number;

  @Prop({ type: String, default: '0 4 * * *' })
  syncCron: string;

  @Prop({ type: String, enum: ['never', 'ok', 'error'], default: 'never' })
  lastSyncStatus: SourceSyncStatus;

  @Prop({ type: String, default: null })
  lastSyncError: string | null;

  @Prop({ type: Date, default: null })
  lastSyncAt: Date | null;

  @Prop({ type: Date, default: null, index: true })
  nextSyncAt: Date | null;

  @Prop({ type: Object, default: () => emptySyncStats() })
  lastSyncStats: SourceSyncStats;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export type SourceDocument = HydratedDocument<Source>;
export const SourceSchema = SchemaFactory.createForClass(Source);
SourceSchema.index({ ownerId: 1, name: 1 }, { unique: true });

/** Esquema embebido en users.sources: sin índices propios. */
export const EmbeddedSourceSchema = SchemaFactory.createForClass(Source);
EmbeddedSourceSchema.clearIndexes();
