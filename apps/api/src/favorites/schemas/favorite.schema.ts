import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type FavoriteTargetType = 'channel' | 'media' | 'addon';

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

/** Favorito embebido en users.favorites (sin userId ni índices propios). */
@Schema({ _id: true, versionKey: false })
export class EmbeddedFavorite {
  @Prop({ type: String, enum: ['channel', 'media', 'addon'], required: true })
  targetType: FavoriteTargetType;

  @Prop({ type: SchemaTypes.Mixed, required: true })
  targetId: Types.ObjectId | string;

  /** Metadatos para favoritos de contenido de addons externos. */
  @Prop({ type: String, default: null })
  addonId: string | null;

  @Prop({ type: String, default: null })
  addonName: string | null;

  @Prop({ type: String, default: null })
  mediaType: string | null;

  @Prop({ type: String, default: null })
  name: string | null;

  @Prop({ type: String, default: null })
  poster: string | null;

  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: String, default: null })
  releaseInfo: string | null;

  @Prop({ type: [String], default: [] })
  genres: string[];

  @Prop({ type: Date, default: () => new Date() })
  createdAt?: Date;
}

export const EmbeddedFavoriteSchema = SchemaFactory.createForClass(EmbeddedFavorite);
EmbeddedFavoriteSchema.clearIndexes();
