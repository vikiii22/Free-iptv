import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ collection: 'addons', timestamps: true, versionKey: false })
export class AddonRecord {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null, index: true })
  ownerId: Types.ObjectId | null;

  @Prop({ type: String, required: true })
  manifestId: string;

  @Prop({ type: String, required: true })
  manifestUrlEncrypted: string;

  @Prop({ type: String, required: true })
  baseUrlEncrypted: string;

  @Prop({ type: Object, required: true })
  manifest: Record<string, unknown>;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  version: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: String, default: null })
  logo: string | null;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({ type: String, default: null })
  lastError: string | null;

  @Prop({ type: Date, default: null })
  lastFetchedAt: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export type AddonRecordDocument = HydratedDocument<AddonRecord>;
export const AddonRecordSchema = SchemaFactory.createForClass(AddonRecord);
AddonRecordSchema.index({ ownerId: 1, manifestId: 1 }, { unique: true });

/** Esquema embebido en users.addons: sin índices propios. */
export const EmbeddedAddonRecordSchema = SchemaFactory.createForClass(AddonRecord);
EmbeddedAddonRecordSchema.clearIndexes();
