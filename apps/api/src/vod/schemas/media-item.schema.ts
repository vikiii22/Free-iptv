import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument, Types } from 'mongoose';
import { SchemaTypes } from 'mongoose';

@Schema({ _id: false })
export class MediaOffer {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Source', required: true })
  sourceId: Types.ObjectId;

  @Prop({ type: String, required: true })
  streamUrlEncrypted: string;

  @Prop({ type: String, default: null })
  headersEncrypted: string | null;

  @Prop({ type: Date, required: true })
  lastSeenAt: Date;

  @Prop({ type: String, default: '' })
  rawName: string;

  @Prop({ type: Boolean, default: null })
  healthy: boolean | null;
}

export const MediaOfferSchema = SchemaFactory.createForClass(MediaOffer);

@Schema({ _id: false })
export class EpisodeSubtitle {
  @Prop({ type: String, required: true })
  lang: string;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: String, required: true })
  url: string;
}

export const EpisodeSubtitleSchema = SchemaFactory.createForClass(EpisodeSubtitle);

@Schema({ _id: false })
export class EpisodeItem {
  @Prop({ type: Number, required: true })
  episodeNumber: number;

  @Prop({ type: String, required: true })
  title: string;

  @Prop({ type: String, default: '' })
  overview: string;

  @Prop({ type: String, default: null })
  still: string | null;

  @Prop({ type: Number, default: null })
  runtimeMinutes: number | null;

  @Prop({ type: Date, default: null })
  airDate: Date | null;

  @Prop({ type: String, default: null })
  tmdbId: string | null;

  @Prop({ type: [EpisodeSubtitleSchema], default: [] })
  subtitles: EpisodeSubtitle[];

  @Prop({ type: [String], default: [] })
  audioTracks: string[];

  @Prop({ type: [MediaOfferSchema], default: [] })
  offers: MediaOffer[];
}

export const EpisodeItemSchema = SchemaFactory.createForClass(EpisodeItem);

@Schema({ _id: false })
export class SeasonItem {
  @Prop({ type: Number, required: true })
  seasonNumber: number;

  @Prop({ type: [EpisodeItemSchema], default: [] })
  episodes: EpisodeItem[];
}

export const SeasonItemSchema = SchemaFactory.createForClass(SeasonItem);

export type MediaKind = 'movie' | 'series';

@Schema({ collection: 'mediaitems', timestamps: true, versionKey: false })
export class MediaItem {
  @Prop({ type: String, enum: ['movie', 'series'], required: true, index: true })
  kind: MediaKind;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, default: '' })
  originalTitle: string;

  @Prop({ type: String, required: true })
  slug: string;

  @Prop({ type: String, required: true, unique: true })
  dedupeKey: string;

  @Prop({ type: String, default: '' })
  overview: string;

  @Prop({ type: String, default: null })
  poster: string | null;

  @Prop({ type: String, default: null })
  backdrop: string | null;

  @Prop({ type: Number, default: null })
  year: number | null;

  @Prop({ type: Number, default: null })
  runtimeMinutes: number | null;

  @Prop({ type: [String], default: [] })
  genres: string[];

  @Prop({ type: [String], default: [] })
  languages: string[];

  @Prop({ type: [String], default: [] })
  countries: string[];

  @Prop({ type: [String], default: [] })
  cast: string[];

  @Prop({ type: [String], default: [] })
  director: string[];

  /** Edad mínima recomendada (0–18). null = desconocida (se trata como 18 en control parental). */
  @Prop({ type: Number, default: null })
  ageRating: number | null;

  @Prop({ type: String, default: null })
  tmdbId: string | null;

  @Prop({ type: String, default: null })
  imdbId: string | null;

  @Prop({ type: String, default: null })
  trailerUrl: string | null;

  @Prop({ type: Number, default: 0 })
  popularity: number;

  @Prop({ type: Date, default: () => new Date(), index: true })
  addedAt: Date;

  @Prop({ type: Boolean, default: true, index: true })
  available: boolean;

  @Prop({ type: Boolean, default: true })
  isVisible: boolean;

  @Prop({ type: [MediaOfferSchema], default: [] })
  offers: MediaOffer[];

  @Prop({ type: [SeasonItemSchema], default: [] })
  seasons: SeasonItem[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type MediaItemDocument = HydratedDocument<MediaItem>;
export const MediaItemSchema = SchemaFactory.createForClass(MediaItem);
MediaItemSchema.index({ available: 1, isVisible: 1, kind: 1 });
