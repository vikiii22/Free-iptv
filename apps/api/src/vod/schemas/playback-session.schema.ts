import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

export type PlaybackState = 'playing' | 'paused' | 'ended';

@Schema({ collection: 'playbacksessions', timestamps: true, versionKey: false })
export class PlaybackSession {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, default: null })
  authSessionId: string | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'MediaItem', default: null, index: true })
  mediaId: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  episodeId: string | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Channel', default: null, index: true })
  channelId: Types.ObjectId | null;

  @Prop({ type: String, enum: ['vod', 'live'], default: 'vod' })
  kind: 'vod' | 'live';

  @Prop({ type: Number, default: 0 })
  positionSeconds: number;

  @Prop({ type: Number, default: 0 })
  durationSeconds: number;

  @Prop({ type: String, enum: ['playing', 'paused', 'ended'], default: 'playing' })
  state: PlaybackState;

  @Prop({ type: Boolean, default: false })
  completed: boolean;

  @Prop({ type: Date, default: () => new Date() })
  startedAt: Date;

  @Prop({ type: Date, default: () => new Date() })
  lastHeartbeatAt: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type PlaybackSessionDocument = HydratedDocument<PlaybackSession>;
export const PlaybackSessionSchema = SchemaFactory.createForClass(PlaybackSession);
PlaybackSessionSchema.index({ userId: 1, updatedAt: -1 });
PlaybackSessionSchema.index({ userId: 1, mediaId: 1, episodeId: 1, updatedAt: -1 });
