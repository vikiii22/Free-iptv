import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ collection: 'themes', timestamps: true, versionKey: false })
export class ThemeOverrideRecord {
  @Prop({ type: String, required: true, unique: true, default: 'default' })
  key: string;

  @Prop({ type: Object, required: true })
  override: Record<string, unknown>;
}

export type ThemeOverrideDocument = HydratedDocument<ThemeOverrideRecord>;
export const ThemeOverrideSchema = SchemaFactory.createForClass(ThemeOverrideRecord);
