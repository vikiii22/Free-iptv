import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ collection: 'plans', timestamps: true, versionKey: false })
export class Plan {
  @Prop({ type: String, required: true, unique: true, trim: true })
  name: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: Number, default: null })
  maxDevices: number | null;

  @Prop({ type: Boolean, default: true })
  allowCatchup: boolean;

  @Prop({ type: [{ type: SchemaTypes.ObjectId, ref: 'Category' }], default: [] })
  categoryIds: Types.ObjectId[];

  @Prop({ type: [{ type: SchemaTypes.ObjectId, ref: 'Channel' }], default: [] })
  channelIds: Types.ObjectId[];

  @Prop({ type: Boolean, default: true })
  active: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export type PlanDocument = HydratedDocument<Plan>;
export const PlanSchema = SchemaFactory.createForClass(Plan);
