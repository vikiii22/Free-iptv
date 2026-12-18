import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ collection: 'emailoutbox', timestamps: { createdAt: true, updatedAt: false }, versionKey: false })
export class EmailOutbox {
  @Prop({ type: String, required: true, index: true })
  to: string;

  @Prop({ type: String, required: true })
  subject: string;

  @Prop({ type: String, required: true })
  template: string;

  @Prop({ type: String, required: true })
  text: string;

  @Prop({ type: String, required: true })
  html: string;

  @Prop({ type: String, enum: ['pending', 'logged', 'sent', 'failed'], default: 'pending', index: true })
  status: 'pending' | 'logged' | 'sent' | 'failed';

  @Prop({ type: String, default: null })
  error: string | null;

  createdAt?: Date;
}

export type EmailOutboxDocument = HydratedDocument<EmailOutbox>;
export const EmailOutboxSchema = SchemaFactory.createForClass(EmailOutbox);
EmailOutboxSchema.index({ createdAt: -1 });
