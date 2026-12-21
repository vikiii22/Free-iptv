import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DEVICE_TYPES,
  PASSWORD_MESSAGE,
  PASSWORD_PATTERN,
} from '../auth.types.js';
import {
  MAX_LIVE_BUFFER_SECONDS,
  MIN_LIVE_BUFFER_SECONDS,
  PLAYER_ENGINE_VALUES,
} from '../schemas/user.schema.js';
import type { DeviceType, Locale } from '../auth.types.js';
import type { PlayerEngine } from '../schemas/user.schema.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,24}$/;

export class DeviceDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  id?: string;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ enum: DEVICE_TYPES })
  @IsOptional()
  @IsIn(DEVICE_TYPES)
  type?: DeviceType;
}

export class RegisterDto {
  @ApiProperty({ example: 'ana@example.com' })
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'ana', minLength: 3, maxLength: 24 })
  @Transform(trim)
  @IsString()
  @Matches(USERNAME_PATTERN, {
    message: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, _, . o -)',
  })
  username: string;

  @ApiProperty({ example: 'Password1', minLength: 8, maxLength: 128 })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ description: 'Obligatorio si el registro requiere invitación' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(64)
  inviteCode?: string;

  @ApiPropertyOptional({ enum: ['es', 'en'], default: 'es' })
  @IsOptional()
  @IsIn(['es', 'en'])
  locale?: Locale;
}

export class VerifyEmailDto {
  @ApiProperty()
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  token: string;
}

export class ResendVerificationDto {
  @ApiProperty({ description: 'Usuario o email' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(254)
  identifier: string;
}

export class LoginDto {
  @ApiProperty({ description: 'Usuario o email', example: 'ana@example.com' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(254)
  identifier: string;

  @ApiProperty({ example: 'Password1' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;

  @ApiPropertyOptional({ type: DeviceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeviceDto)
  device?: DeviceDto;
}

export class RefreshDto {
  @ApiPropertyOptional({ description: 'Solo clientes nativos' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  refreshToken?: string;
}

export class LogoutDto {
  @ApiPropertyOptional({ description: 'Solo clientes nativos' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  refreshToken?: string;
}

export class ImpersonateUserDto {
  @ApiProperty({ description: 'ID del usuario a impersonar' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  userId: string;
}

export class StopImpersonationDto {
  @ApiPropertyOptional({ description: 'Refresh token de la sesión impersonada (clientes nativos)' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  refreshToken?: string;

  @ApiPropertyOptional({ description: 'Refresh token original del administrador (clientes nativos)' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  adminRefreshToken?: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'ana@example.com' })
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  token: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  @MaxLength(128)
  password: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  @MaxLength(128)
  newPassword: string;
}

export class PlayerSettingsDto {
  @ApiProperty({
    minimum: MIN_LIVE_BUFFER_SECONDS,
    maximum: MAX_LIVE_BUFFER_SECONDS,
    description: 'Buffer objetivo del directo en segundos',
    example: 30,
  })
  @IsInt()
  @Min(MIN_LIVE_BUFFER_SECONDS)
  @Max(MAX_LIVE_BUFFER_SECONDS)
  liveBufferSeconds: number;

  @ApiProperty({
    enum: PLAYER_ENGINE_VALUES,
    description: 'Motor de reproducción nativo: auto (nativo → VLC), native (ExoPlayer) o vlc',
    example: 'auto',
  })
  @IsIn(PLAYER_ENGINE_VALUES)
  playerEngine: PlayerEngine;
}

export class UpdatePlayerSettingsDto {
  @ApiPropertyOptional({
    minimum: MIN_LIVE_BUFFER_SECONDS,
    maximum: MAX_LIVE_BUFFER_SECONDS,
    description: 'Buffer objetivo del directo en segundos',
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_LIVE_BUFFER_SECONDS)
  @Max(MAX_LIVE_BUFFER_SECONDS)
  liveBufferSeconds?: number;

  @ApiPropertyOptional({
    enum: PLAYER_ENGINE_VALUES,
    description: 'Motor de reproducción nativo: auto (nativo → VLC), native (ExoPlayer) o vlc',
  })
  @IsOptional()
  @IsIn(PLAYER_ENGINE_VALUES)
  playerEngine?: PlayerEngine;
}

export class UpdateMeDto {
  @ApiPropertyOptional({ minLength: 3, maxLength: 24 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(USERNAME_PATTERN, {
    message: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, _, . o -)',
  })
  username?: string;

  @ApiPropertyOptional({ enum: ['es', 'en'] })
  @IsOptional()
  @IsIn(['es', 'en'])
  locale?: Locale;

  @ApiPropertyOptional({ type: UpdatePlayerSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdatePlayerSettingsDto)
  playerSettings?: UpdatePlayerSettingsDto;
}
