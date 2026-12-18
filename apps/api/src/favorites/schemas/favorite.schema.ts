import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type FavoriteTargetType = 'channel' | 'media';

@Schema({ collection: 'favorites', timestamps: { createdAt: true, updatedAt: false }, versionKey: false })
export class Favorite {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: ['channel', 'media'], required: true })
  targetType: FavoriteTargetType;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  targetId: Types.ObjectId;

  createdAt?: Date;
}

export type FavoriteDocument = HydratedDocument<Favorite>;
export const FavoriteSchema = SchemaFactory.createForClass(Favorite);
FavoriteSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });
