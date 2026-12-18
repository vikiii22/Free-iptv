import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ collection: 'settings', timestamps: true, versionKey: false })
export class Setting {
  @Prop({ type: String, required: true, unique: true })
  key: string;

  @Prop({ type: Object, default: {} })
  value: Record<string, unknown>;
}

export type SettingDocument = HydratedDocument<Setting>;
export const SettingSchema = SchemaFactory.createForClass(Setting);
