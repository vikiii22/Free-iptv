import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { DeviceType, Locale, UserRole, UserStatus } from '../auth.types.js';
import { PlayerSettingsDto } from './auth.dto.js';

export class ParentalControlDto {
  @ApiProperty()
  enabled: boolean;

  @ApiProperty({ minimum: 0, maximum: 18 })
  maxRating: number;
}

export class PublicUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  username: string;

  @ApiProperty({ enum: ['user', 'support', 'admin'] })
  role: UserRole;

  @ApiProperty({
    enum: ['pending_verification', 'pending_approval', 'active', 'suspended', 'banned'],
  })
  status: UserStatus;

  @ApiProperty()
  emailVerified: boolean;

  @ApiProperty({ enum: ['es', 'en'] })
  locale: Locale;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Límite propio de dispositivos; null usa el global' })
  maxDevices: number | null;

  @ApiProperty()
  mustChangePassword: boolean;

  @ApiProperty({ type: ParentalControlDto })
  parentalControl: ParentalControlDto;

  @ApiProperty({ type: PlayerSettingsDto })
  playerSettings: PlayerSettingsDto;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Plan activo del usuario, o null' })
  planId: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'ID del admin que impersona esta sesión, si aplica' })
  impersonatedBy?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}

export class RegisterResponseDto {
  @ApiProperty({ type: PublicUserDto })
  user: PublicUserDto;

  @ApiProperty()
  requiresEmailVerification: boolean;

  @ApiPropertyOptional({ description: 'Solo en desarrollo con DEV_EXPOSE_AUTH_TOKENS=true' })
  devVerificationUrl?: string;
}

export class LoginResponseDto {
  @ApiProperty({ type: PublicUserDto })
  user: PublicUserDto;

  @ApiProperty()
  accessToken: string;

  @ApiProperty({ description: 'Vida del access token en segundos', example: 900 })
  expiresIn: number;

  @ApiPropertyOptional({ description: 'Solo clientes web; también va en la cookie jv_csrf' })
  csrfToken?: string;

  @ApiPropertyOptional({ description: 'Solo clientes nativos (X-Client-Platform: native)' })
  refreshToken?: string;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'ID del admin que impersona esta sesión, si aplica' })
  impersonatedBy?: string | null;
}

export class VerifyEmailResponseDto {
  @ApiProperty()
  verified: boolean;

  @ApiProperty({ enum: ['active', 'pending_approval'] })
  status: 'active' | 'pending_approval';
}

export class ResendVerificationResponseDto {
  @ApiProperty()
  ok: boolean;

  @ApiPropertyOptional()
  devVerificationUrl?: string;
}

export class ForgotPasswordResponseDto {
  @ApiProperty()
  ok: boolean;

  @ApiPropertyOptional({ description: 'Solo en desarrollo con DEV_EXPOSE_AUTH_TOKENS=true' })
  devResetUrl?: string;
}

export class LogoutResponseDto {
  @ApiProperty()
  ok: boolean;
}

export class LogoutAllResponseDto {
  @ApiProperty()
  ok: boolean;

  @ApiProperty()
  revoked: number;
}

export class ChangePasswordResponseDto {
  @ApiProperty()
  ok: boolean;
}

export class SessionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  deviceName: string;

  @ApiProperty({ enum: ['web', 'android', 'ios', 'tv'] })
  deviceType: DeviceType;

  @ApiProperty()
  ip: string;

  @ApiProperty()
  userAgent: string;

  @ApiProperty()
  current: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  lastActiveAt: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt: string;
}

export class SessionListDto {
  @ApiProperty({ type: [SessionDto] })
  items: SessionDto[];
}

export class ErrorResponseDto {
  @ApiProperty()
  statusCode: number;

  @ApiProperty()
  code: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional()
  details?: unknown;
}
