import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DEVICE_TYPES, USER_ROLES, USER_STATUSES } from '../../auth/auth.types.js';
import type { DeviceType, Locale, UserRole, UserStatus } from '../../auth/auth.types.js';

export class AdminUsersQueryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: USER_ROLES })
  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;

  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  planId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AdminUserDto {
  @ApiProperty() id: string;
  @ApiProperty() email: string;
  @ApiProperty() username: string;
  @ApiProperty({ enum: USER_ROLES }) role: UserRole;
  @ApiProperty({ enum: USER_STATUSES }) status: UserStatus;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) emailVerifiedAt: string | null;
  @ApiProperty() mustChangePassword: boolean;
  @ApiProperty({ description: 'Permite usar FFmpeg del servidor para transcodificación y metadatos' })
  flagFfmpeg: boolean;
  @ApiPropertyOptional({ nullable: true }) maxDevices: number | null;
  @ApiPropertyOptional({ nullable: true }) planId: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) expiresAt: string | null;
  @ApiProperty({ enum: ['es', 'en'] }) locale: Locale;
  @ApiProperty() parentalEnabled: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) lastActiveAt: string | null;
  @ApiProperty() activeSessionsCount: number;
}

export class AdminUserListDto {
  @ApiProperty({ type: [AdminUserDto] }) items: AdminUserDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
}

export class CreateAdminUserDto {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ minLength: 3, maxLength: 30 })
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9._-]+$/, { message: 'El usuario solo admite letras, números, punto, guion y guion bajo' })
  username: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ enum: USER_ROLES, default: 'user' })
  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;

  @ApiPropertyOptional({ enum: USER_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Solo un administrador puede activarlo' })
  @IsOptional()
  @IsBoolean()
  flagFfmpeg?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  maxDevices?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  planId?: string | null;

  @ApiPropertyOptional({ nullable: true, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null;

  @ApiPropertyOptional({ enum: ['es', 'en'] })
  @IsOptional()
  @IsIn(['es', 'en'])
  locale?: Locale;
}

export class UpdateAdminUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9._-]+$/, { message: 'El usuario solo admite letras, números, punto, guion y guion bajo' })
  username?: string;

  @ApiPropertyOptional({ minLength: 8, maxLength: 128 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ enum: USER_ROLES })
  @IsOptional()
  @IsIn(USER_ROLES)
  role?: UserRole;

  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean;

  @ApiPropertyOptional({ description: 'Solo un administrador puede cambiarlo' })
  @IsOptional()
  @IsBoolean()
  flagFfmpeg?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  maxDevices?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  planId?: string | null;

  @ApiPropertyOptional({ nullable: true, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null;

  @ApiPropertyOptional({ enum: ['es', 'en'] })
  @IsOptional()
  @IsIn(['es', 'en'])
  locale?: Locale;
}

export class AdminSessionDto {
  @ApiProperty() id: string;
  @ApiProperty() deviceName: string;
  @ApiProperty({ enum: DEVICE_TYPES }) deviceType: DeviceType;
  @ApiProperty() ip: string;
  @ApiProperty() userAgent: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) lastActiveAt: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiPropertyOptional({ nullable: true }) impersonatedBy: string | null;
}

export class AdminUserFavoriteChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() number: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
}

export class AdminUserFavoriteMediaDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty() kind: string;
  @ApiPropertyOptional({ nullable: true }) poster: string | null;
}

export class AdminUserHistoryDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ nullable: true }) mediaTitle: string | null;
  @ApiPropertyOptional({ nullable: true }) episodeId: string | null;
  @ApiProperty() positionSeconds: number;
  @ApiProperty() durationSeconds: number;
  @ApiProperty() state: string;
  @ApiProperty() completed: boolean;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class AdminUserDetailDto extends AdminUserDto {
  @ApiProperty({ type: [AdminSessionDto] }) sessions: AdminSessionDto[];
  @ApiProperty({ type: Object }) favorites: {
    channels: AdminUserFavoriteChannelDto[];
    media: AdminUserFavoriteMediaDto[];
  };
  @ApiProperty({ type: [AdminUserHistoryDto] }) history: AdminUserHistoryDto[];
  @ApiPropertyOptional({ nullable: true }) planName: string | null;
}

export class ResetAdminPasswordResponseDto {
  @ApiProperty() ok: boolean;
  @ApiPropertyOptional() devResetUrl?: string;
}

export class RevokeSessionsResponseDto {
  @ApiProperty() revoked: number;
}

export class AdminAuditQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  action?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  entityType?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AdminAuditItemDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ nullable: true }) actorId: string | null;
  @ApiPropertyOptional({ nullable: true }) actorRole: string | null;
  @ApiProperty() action: string;
  @ApiProperty() entityType: string;
  @ApiPropertyOptional({ nullable: true }) entityId: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object }) changes: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true }) ip: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class AdminAuditListDto {
  @ApiProperty({ type: [AdminAuditItemDto] }) items: AdminAuditItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
}

export class OutboxQueryDto {
  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class OutboxItemDto {
  @ApiProperty() id: string;
  @ApiProperty() to: string;
  @ApiProperty() subject: string;
  @ApiProperty() template: string;
  @ApiProperty() status: string;
  @ApiPropertyOptional({ nullable: true }) error: string | null;
  @ApiProperty() text: string;
  @ApiProperty() html: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class OutboxListDto {
  @ApiProperty({ type: [OutboxItemDto] }) items: OutboxItemDto[];
}

export class DashboardTotalsDto {
  @ApiProperty() users: number;
  @ApiProperty() channels: number;
  @ApiProperty() media: number;
  @ApiProperty() sources: number;
  @ApiProperty() epgSources: number;
}

export class DashboardTopChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() views: number;
}

export class DashboardErrorDto {
  @ApiProperty() type: string;
  @ApiProperty() message: string;
  @ApiProperty({ format: 'date-time' }) at: string;
  @ApiPropertyOptional({ nullable: true }) entityId: string | null;
  @ApiPropertyOptional({ nullable: true }) name: string | null;
}

export class DashboardResponseDto {
  @ApiProperty({ type: DashboardTotalsDto }) totals: DashboardTotalsDto;
  @ApiProperty() activeUsersNow: number;
  @ApiProperty() activeLiveStreams: number;
  @ApiProperty({ type: [DashboardTopChannelDto] }) topChannels7d: DashboardTopChannelDto[];
  @ApiProperty({ type: [DashboardErrorDto] }) recentErrors: DashboardErrorDto[];
}

export class UpdateSmtpDto {
  @ApiProperty({ maxLength: 254 })
  @IsString()
  @MaxLength(254)
  host: string;

  @ApiProperty({ minimum: 1, maximum: 65535 })
  @IsInt()
  @Min(1)
  @Max(65535)
  port: number;

  @ApiProperty()
  @IsBoolean()
  secure: boolean;

  @ApiProperty({ maxLength: 254 })
  @IsString()
  @MaxLength(254)
  user: string;

  @ApiPropertyOptional({ description: 'Contraseña SMTP nueva; cadena vacía para eliminarla; omitir para no cambiarla' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  password?: string;

  @ApiProperty({ maxLength: 254 })
  @IsString()
  @MaxLength(254)
  from: string;
}

export class TestSmtpDto {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  to: string;
}

export class TestSmtpResponseDto {
  @ApiProperty() ok: boolean;
  @ApiProperty() status: string;
  @ApiProperty() outboxId: string;
}

export class AppearanceAssetDto {
  @ApiProperty() url: string;
  @ApiProperty({ enum: ['logo', 'favicon', 'background'] }) kind: string;
  @ApiProperty() filename: string;
}

export class UpdateAdminVodDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  originalTitle?: string;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  overview?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  poster?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  backdrop?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  year?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2000)
  runtimeMinutes?: number | null;

  @ApiPropertyOptional({ type: [String], maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  genres?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  languages?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 30 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  countries?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 50 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  cast?: string[];

  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  director?: string[];

  @ApiPropertyOptional({ nullable: true, minimum: 0, maximum: 18 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(18)
  ageRating?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  trailerUrl?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  popularity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;
}

export class AdminCategoryDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['live', 'vod', 'genre'] }) type: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty() sort: number;
  @ApiProperty() visible: boolean;
  @ApiPropertyOptional() channelsCount?: number;
}

export class AdminCategoryListDto {
  @ApiProperty({ type: [AdminCategoryDto] }) items: AdminCategoryDto[];
}

export class CreateAdminCategoryDto {
  @ApiProperty({ enum: ['live', 'vod', 'genre'] })
  @IsIn(['live', 'vod', 'genre'])
  type: 'live' | 'vod' | 'genre';

  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  sort?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visible?: boolean;
}

export class UpdateAdminCategoryDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  sort?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visible?: boolean;
}
