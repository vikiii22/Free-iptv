import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ collection: 'invitecodes', timestamps: true, versionKey: false })
export class InviteCode {
  @Prop({ type: String, required: true, unique: true, uppercase: true, trim: true })
  code: string;

  @Prop({ type: Number, default: 1, min: 1 })
  maxUses: number;

  @Prop({ type: Number, default: 0, min: 0 })
  usedCount: number;

  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  @Prop({ type: Boolean, default: true, index: true })
  active: boolean;

  @Prop({ type: String, default: '' })
  note: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  createdBy: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export type InviteCodeDocument = HydratedDocument<InviteCode>;
export const InviteCodeSchema = SchemaFactory.createForClass(InviteCode);
