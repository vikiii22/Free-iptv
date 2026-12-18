import { effectiveAgeRating } from '../common/age-rating.js';
import type { VodCardDto, VodProgressDto } from './dto/vod.dto.js';

export interface EpisodeLikeMedia {
  episodeNumber: number;
  title: string;
  overview?: string;
  still?: string | null;
  runtimeMinutes?: number | null;
  airDate?: Date | string | null;
  tmdbId?: string | null;
  subtitles?: Array<{ lang: string; label: string; url: string }>;
  audioTracks?: string[];
  offers?: Array<{ healthy?: boolean | null; sourceId?: unknown }>;
}

export interface SeasonLikeMedia {
  seasonNumber: number;
  episodes: EpisodeLikeMedia[];
}

export interface MediaLike {
  _id: unknown;
  kind: 'movie' | 'series';
  title: string;
  originalTitle?: string | null;
  slug?: string;
  dedupeKey?: string;
  overview?: string | null;
  poster?: string | null;
  backdrop?: string | null;
  year?: number | null;
  runtimeMinutes?: number | null;
  genres?: string[];
  languages?: string[];
  countries?: string[];
  cast?: string[];
  director?: string[];
  ageRating?: number | null;
  tmdbId?: string | null;
  imdbId?: string | null;
  trailerUrl?: string | null;
  popularity?: number;
  available?: boolean;
  isVisible?: boolean;
  offers?: Array<{ healthy?: boolean | null; sourceId?: unknown }>;
  seasons?: SeasonLikeMedia[];
  addedAt?: Date | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export function episodeKey(seasonNumber: number, episodeNumber: number): string {
  return `s${seasonNumber}e${episodeNumber}`;
}

export function parseEpisodeKey(value: string | null | undefined): { seasonNumber: number; episodeNumber: number } | null {
  if (!value) return null;
  const match = /^s(\d+)e(\d+)$/.exec(value);
  if (!match) return null;
  const seasonNumber = Number(match[1]);
  const episodeNumber = Number(match[2]);
  if (!Number.isInteger(seasonNumber) || !Number.isInteger(episodeNumber)) return null;
  return { seasonNumber, episodeNumber };
}

export function findEpisode(
  media: Pick<MediaLike, 'seasons'>,
  episodeId: string | null | undefined,
): { seasonNumber: number; episode: EpisodeLikeMedia } | null {
  const parsed = parseEpisodeKey(episodeId);
  if (!parsed) return null;
  const season = (media.seasons ?? []).find((item) => item.seasonNumber === parsed.seasonNumber);
  const episode = season?.episodes.find((item) => item.episodeNumber === parsed.episodeNumber);
  if (!season || !episode) return null;
  return { seasonNumber: season.seasonNumber, episode };
}

export function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function percentageOf(positionSeconds: number, durationSeconds: number): number {
  if (durationSeconds <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((positionSeconds / durationSeconds) * 1000) / 10));
}

export function isPositionCompleted(positionSeconds: number, durationSeconds: number): boolean {
  return durationSeconds > 0 && positionSeconds / durationSeconds >= 0.92;
}

export function buildProgress(
  positionSeconds: number,
  durationSeconds: number,
  episodeId: string | null,
): VodProgressDto | null {
  if (positionSeconds <= 0 || durationSeconds <= 0) return null;
  return {
    positionSeconds,
    durationSeconds,
    percentage: percentageOf(positionSeconds, durationSeconds),
    episodeId,
  };
}

export function toVodCard(
  media: MediaLike,
  options: { isFavorite: boolean; progress?: VodProgressDto | null; rank?: number },
): VodCardDto {
  return {
    id: String(media._id),
    kind: media.kind,
    title: media.title,
    originalTitle: media.originalTitle ?? '',
    year: media.year ?? null,
    poster: media.poster ?? null,
    backdrop: media.backdrop ?? null,
    overview: media.overview ?? '',
    runtimeMinutes: media.runtimeMinutes ?? null,
    genres: media.genres ?? [],
    languages: media.languages ?? [],
    ageRating: media.ageRating ?? null,
    effectiveAgeRating: effectiveAgeRating(media.ageRating),
    available: media.available !== false,
    isFavorite: options.isFavorite,
    progress: options.progress ?? null,
    ...(options.rank !== undefined ? { rank: options.rank } : {}),
  };
}
