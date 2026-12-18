import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ collection: 'heroslides', timestamps: true, versionKey: false })
export class HeroSlide {
  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, default: '' })
  subtitle: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'MediaItem', default: null })
  mediaId: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  imageUrl: string | null;

  @Prop({ type: String, default: '' })
  ctaLabel: string;

  @Prop({ type: Number, default: 0 })
  order: number;

  @Prop({ type: Boolean, default: true })
  active: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export const HeroSlideSchema = SchemaFactory.createForClass(HeroSlide);
HeroSlideSchema.index({ active: 1, order: 1 });
