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
