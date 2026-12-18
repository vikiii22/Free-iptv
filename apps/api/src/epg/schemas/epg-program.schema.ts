import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ collection: 'epgprograms', timestamps: { createdAt: true, updatedAt: false }, versionKey: false })
export class EpgProgram {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'EpgSource', required: true })
  sourceId: Types.ObjectId;

  /** ID del canal en el XMLTV; se cruza con Channel.epgId. */
  @Prop({ type: String, required: true })
  channelTvgId: string;

  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: String, default: null })
  category: string | null;

  @Prop({ type: String, default: null })
  icon: string | null;

  @Prop({ type: String, default: null })
  rating: string | null;

  @Prop({ type: Date, required: true })
  startAt: Date;

  @Prop({ type: Date, required: true })
  endAt: Date;

  createdAt?: Date;
}

export type EpgProgramDocument = HydratedDocument<EpgProgram>;
export const EpgProgramSchema = SchemaFactory.createForClass(EpgProgram);
EpgProgramSchema.index({ sourceId: 1, channelTvgId: 1, startAt: 1 });
EpgProgramSchema.index({ channelTvgId: 1, startAt: 1, endAt: 1 });
EpgProgramSchema.index({ title: 'text' });
