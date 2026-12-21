import type { ApiSchemas } from '@josetev/contracts';

export type DeviceType = 'web' | 'android' | 'ios' | 'tv';

export type BootstrapResponseDto = ApiSchemas['BootstrapResponseDto'];
export type ChangePasswordRequest = ApiSchemas['ChangePasswordDto'];
export type ForgotPasswordRequest = ApiSchemas['ForgotPasswordDto'];
export type ForgotPasswordResponseDto = ApiSchemas['ForgotPasswordResponseDto'];
export type LoginRequest = ApiSchemas['LoginDto'];
export type LoginResponseDto = ApiSchemas['LoginResponseDto'];
export type LogoutResponseDto = ApiSchemas['LogoutResponseDto'];
export type LogoutAllResponseDto = ApiSchemas['LogoutAllResponseDto'];
export type PublicUserDto = ApiSchemas['PublicUserDto'];
export type RegisterRequest = ApiSchemas['RegisterDto'];
export type RegisterResponseDto = ApiSchemas['RegisterResponseDto'];
export type ResendVerificationResponseDto = ApiSchemas['ResendVerificationResponseDto'];
export type ResetPasswordRequest = ApiSchemas['ResetPasswordDto'];
export type SessionDto = ApiSchemas['SessionDto'];
export type SessionListDto = ApiSchemas['SessionListDto'];
export type UpdateMeRequest = ApiSchemas['UpdateMeDto'];
export type VerifyEmailResponseDto = ApiSchemas['VerifyEmailResponseDto'];

export interface ApiErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface DeviceInfo {
  id: string;
  name: string;
  type: DeviceType;
}

export interface LiveChannelCategory {
  id: string;
  name: string;
  slug: string;
  count: number;
}

export interface EpgProgramSummary {
  id: string;
  title: string;
  description?: string | null;
  category?: string | null;
  icon?: string | null;
  startAt: string;
  endAt: string;
  rating?: string | null;
  isLive?: boolean;
  catchupAvailable?: boolean;
}

export interface LiveChannel {
  id: string;
  number: number;
  name: string;
  logo: string | null;
  categoryId: string | null;
  categoryName: string | null;
  tvgId: string | null;
  language: string | null;
  hasCatchup: boolean;
  isFavorite: boolean;
  healthStatus: 'unknown' | 'online' | 'offline';
  currentProgram: EpgProgramSummary | null;
}

export interface PlaybackTicket {
  proxyUrl: string;
  directProxyUrl?: string;
  transcodeProxyUrl?: string;
  expiresAt: string;
  mode: 'live';
  channel: { id: string; name: string; number: number };
}

export interface EpgChannelRef {
  id: string;
  number: number;
  name: string;
  logo: string | null;
}

export interface EpgGridChannel {
  id: string;
  number: number;
  name: string;
  logo: string | null;
  hasCatchup: boolean;
  programs: EpgProgramSummary[];
}

export interface EpgGrid {
  date: string;
  startAt: string;
  endAt: string;
  timezoneOffsetMinutes: number;
  truncated?: boolean;
  totalChannels?: number;
  channels: EpgGridChannel[];
}

export interface EpgSearchItem {
  program: EpgProgramSummary;
  channel: EpgChannelRef;
}

export interface EpgProgramDetail {
  program: EpgProgramSummary;
  channel: EpgChannelRef;
  catchupAvailable: boolean;
}

export interface CatchupTicket {
  proxyUrl: string;
  expiresAt: string;
  mode: 'catchup';
  programId: string;
}

export interface VodProgress {
  positionSeconds: number;
  durationSeconds: number;
  percentage: number;
  episodeId: string | null;
}

export interface VodCard {
  id: string;
  kind: 'movie' | 'series';
  title: string;
  originalTitle: string;
  year: number | null;
  poster: string | null;
  backdrop: string | null;
  overview: string;
  runtimeMinutes: number | null;
  genres: string[];
  languages: string[];
  ageRating: number | null;
  effectiveAgeRating: number;
  available: boolean;
  isFavorite: boolean;
  progress: VodProgress | null;
  rank?: number;
}

export interface VodFacets {
  genres: string[];
  years: number[];
  languages: string[];
}

export interface VodListResponse {
  items: VodCard[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  facets: VodFacets;
}

export interface VodEpisode {
  id: string;
  episodeNumber: number;
  title: string;
  overview: string;
  still: string | null;
  runtimeMinutes: number | null;
  airDate: string | null;
  available: boolean;
  progress: VodProgress | null;
}

export interface VodSeason {
  seasonNumber: number;
  episodes: VodEpisode[];
}

export interface VodDetail extends VodCard {
  countries: string[];
  cast: string[];
  director: string[];
  tmdbId: string | null;
  trailerUrl: string | null;
  parentalLocked: boolean;
  seasons: VodSeason[];
}

export interface VodPlaybackTicket {
  proxyUrl: string;
  expiresAt: string;
  mode: 'vod';
  mediaId: string;
  episodeId: string | null;
  title: string;
  format: 'hls' | 'file';
  subtitles: Array<{ lang: string; label: string }>;
  audioTracks: string[];
  positionSeconds: number;
}

export interface ContinueWatchingItem {
  media: VodCard;
  episodeId: string | null;
  episodeTitle: string | null;
  positionSeconds: number;
  durationSeconds: number;
  percentage: number;
  updatedAt: string;
}

export interface HistoryItem {
  id: string;
  media: VodCard | null;
  episodeId: string | null;
  episodeTitle: string | null;
  positionSeconds: number;
  durationSeconds: number;
  percentage: number;
  completed: boolean;
  state: string;
  updatedAt: string;
}

export interface MyListChannel {
  id: string;
  number: number;
  name: string;
  logo: string | null;
}

export interface MyListAddonFavorite {
  id: string;
  addonId: string;
  addonName: string;
  type: string;
  name: string;
  poster: string | null;
  description: string | null;
  releaseInfo: string | null;
  genres: string[];
  createdAt: string;
}

export interface MyListResponse {
  channels: MyListChannel[];
  media: VodCard[];
  addons: MyListAddonFavorite[];
  continueWatching: ContinueWatchingItem[];
  history: HistoryItem[];
}

export interface HomeHero {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  ctaLabel: string;
  media: VodCard | null;
}

export interface HomeRow {
  id: string;
  title: string;
  type: 'trending' | 'continue' | 'recent' | 'genre' | 'manual';
  items: VodCard[];
}

export interface HomeResponse {
  hero: HomeHero[];
  recentChannels: HomeRecentChannel[];
  rows: HomeRow[];
}

export interface HomeRecentChannel {
  id: string;
  number: number;
  name: string;
  logo: string | null;
  lastWatchedAt: string;
}

export interface PlaybackSession {
  id: string;
  mediaId: string;
  episodeId: string | null;
  positionSeconds: number;
  durationSeconds: number;
  percentage: number;
  state: 'playing' | 'paused' | 'ended';
  completed: boolean;
}

export interface ParentalState {
  enabled: boolean;
  maxRating: number;
  hasPin: boolean;
  lockedUntil: string | null;
}

export interface ParentalUnlock {
  unlockToken: string;
  expiresAt: string;
}
