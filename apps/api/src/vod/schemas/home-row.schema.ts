import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type HomeRowType = 'trending' | 'continue' | 'recent' | 'genre' | 'manual';

@Schema({ collection: 'homerows', timestamps: true, versionKey: false })
export class HomeRow {
  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, enum: ['trending', 'continue', 'recent', 'genre', 'manual'], required: true })
  type: HomeRowType;

  @Prop({ type: String, default: '' })
  genre: string;

  @Prop({ type: [{ type: SchemaTypes.ObjectId, ref: 'MediaItem' }], default: [] })
  mediaIds: Types.ObjectId[];

  @Prop({ type: Number, default: 0 })
  order: number;

  @Prop({ type: Boolean, default: true })
  active: boolean;

  @Prop({ type: Number, default: 12 })
  limit: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export const HomeRowSchema = SchemaFactory.createForClass(HomeRow);
HomeRowSchema.index({ active: 1, order: 1 });
