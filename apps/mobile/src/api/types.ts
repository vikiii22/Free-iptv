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
