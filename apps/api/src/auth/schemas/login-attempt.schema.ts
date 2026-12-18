import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ collection: 'loginattempts', timestamps: true, versionKey: false })
export class LoginAttempt {
  @Prop({ type: String, required: true, unique: true })
  key: string;

  @Prop({ type: Number, default: 0 })
  count: number;

  @Prop({ type: Date, default: null })
  lockUntil: Date | null;

  @Prop({ type: Date, required: true })
  expiresAt: Date;
}

export type LoginAttemptDocument = HydratedDocument<LoginAttempt>;
export const LoginAttemptSchema = SchemaFactory.createForClass(LoginAttempt);
LoginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
