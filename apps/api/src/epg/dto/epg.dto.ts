import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EpgProgramSummaryDto } from '../../channels/dto/channel.dto.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class EpgQueryDto {
  @ApiPropertyOptional({ example: '2026-12-18', description: 'Día local YYYY-MM-DD; por defecto hoy' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'date debe tener formato YYYY-MM-DD' })
  date?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 60, description: 'Máximo de canales en la cuadrícula' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({
    default: 0,
    minimum: -840,
    maximum: 840,
    description: 'Minutos de Date.prototype.getTimezoneOffset() del cliente',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-840)
  @Max(840)
  tzOffset?: number;
}

export class EpgSearchQueryDto extends EpgQueryDto {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  q: string;
}

export class ChannelProgramsQueryDto extends EpgQueryDto {}

export class EpgChannelRefDto {
  @ApiProperty() id: string;
  @ApiProperty() number: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
}

export class EpgGridChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() number: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
  @ApiProperty() hasCatchup: boolean;
  @ApiProperty({ type: [EpgProgramSummaryDto] }) programs: EpgProgramSummaryDto[];
}

export class EpgGridDto {
  @ApiProperty({ example: '2026-12-18' }) date: string;
  @ApiProperty({ format: 'date-time' }) startAt: string;
  @ApiProperty({ format: 'date-time' }) endAt: string;
  @ApiProperty() timezoneOffsetMinutes: number;
  @ApiProperty({ description: 'true si hay más canales que el límite solicitado' }) truncated: boolean;
  @ApiProperty() totalChannels: number;
  @ApiProperty({ type: [EpgGridChannelDto] }) channels: EpgGridChannelDto[];
}

export class EpgSearchItemDto {
  @ApiProperty({ type: EpgProgramSummaryDto }) program: EpgProgramSummaryDto;
  @ApiProperty({ type: EpgChannelRefDto }) channel: EpgChannelRefDto;
}

export class EpgSearchResponseDto {
  @ApiProperty({ type: [EpgSearchItemDto] }) items: EpgSearchItemDto[];
}

export class EpgProgramDetailDto {
  @ApiProperty({ type: EpgProgramSummaryDto }) program: EpgProgramSummaryDto;
  @ApiProperty({ type: EpgChannelRefDto }) channel: EpgChannelRefDto;
  @ApiProperty() catchupAvailable: boolean;
}

export class CatchupTicketDto {
  @ApiProperty({ description: 'URL del proxy con token cifrado; nunca la URL original del archivo' })
  proxyUrl: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiProperty({ enum: ['catchup'] }) mode: 'catchup';
  @ApiProperty() programId: string;
}

export class CreateEpgSourceDto {
  @ApiProperty({ example: 'EPG España' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @ApiProperty({ description: 'URL http(s) del XMLTV (xml o xml.gz); se guarda cifrada' })
  @Transform(trim)
  @IsString()
  @MinLength(8)
  @MaxLength(2048)
  url: string;

  @ApiPropertyOptional({ default: '0 5 * * *' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  syncCron?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateEpgSourceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(8)
  @MaxLength(2048)
  url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  syncCron?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class EpgSyncStatsDto {
  @ApiProperty() channels: number;
  @ApiProperty() programmes: number;
  @ApiProperty() linked: number;
  @ApiProperty() errors: number;
}

export class EpgSourceDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: ['url', 'demo'] }) type: 'url' | 'demo';
  @ApiProperty() enabled: boolean;
  @ApiProperty() syncCron: string;
  @ApiProperty({ description: 'Hay URL configurada (nunca se devuelve)' }) hasUrl: boolean;
  @ApiProperty({ enum: ['never', 'ok', 'error'] }) lastSyncStatus: 'never' | 'ok' | 'error';
  @ApiPropertyOptional({ nullable: true }) lastSyncError: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) lastSyncAt: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) nextSyncAt: string | null;
  @ApiProperty({ type: EpgSyncStatsDto }) stats: EpgSyncStatsDto;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class EpgSourceListDto {
  @ApiProperty({ type: [EpgSourceDto] }) items: EpgSourceDto[];
}

export class EpgSyncNowResponseDto {
  @ApiProperty({ type: EpgSourceDto }) source: EpgSourceDto;
  @ApiProperty({ type: EpgSyncStatsDto }) stats: EpgSyncStatsDto;
}

export class EpgSyncStatusFilterDto {
  @ApiPropertyOptional({ enum: ['url', 'demo'] })
  @IsOptional()
  @IsIn(['url', 'demo'])
  type?: 'url' | 'demo';
}
