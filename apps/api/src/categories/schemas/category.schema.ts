import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type CategoryType = 'live' | 'vod' | 'genre';

@Schema({ collection: 'categories', timestamps: true, versionKey: false })
export class Category {
  /** Propietario de la categoría; null = categoría global. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null, index: true })
  ownerId: Types.ObjectId | null;

  @Prop({ type: String, enum: ['live', 'vod', 'genre'], required: true, index: true })
  type: CategoryType;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true, trim: true })
  slug: string;

  @Prop({ type: Number, default: 0 })
  sort: number;

  @Prop({ type: Boolean, default: true })
  visible: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export type CategoryDocument = HydratedDocument<Category>;
export const CategorySchema = SchemaFactory.createForClass(Category);
CategorySchema.index({ ownerId: 1, type: 1, slug: 1 }, { unique: true });
CategorySchema.index({ ownerId: 1, type: 1, visible: 1, sort: 1 });

/** Esquema embebido en users.categories: sin índices propios. */
export const EmbeddedCategorySchema = SchemaFactory.createForClass(Category);
EmbeddedCategorySchema.clearIndexes();
