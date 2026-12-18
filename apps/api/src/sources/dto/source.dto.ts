import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const toBool = ({ value }: { value: unknown }): unknown => {
  if (value === 'true' || value === '1' || value === 1) return true;
  if (value === 'false' || value === '0' || value === 0) return false;
  return value;
};

export class CreateUrlSourceDto {
  @ApiProperty({ example: 'Mi lista IPTV' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @ApiProperty({ description: 'URL http(s) del fichero M3U/M3U8; se guarda cifrada y no se devuelve' })
  @Transform(trim)
  @IsString()
  @MinLength(8)
  @MaxLength(2048)
  url: string;

  @ApiPropertyOptional({ default: '0 4 * * *', description: 'Expresión cron de sincronización' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  syncCron?: string;

  @ApiPropertyOptional({ default: 100, minimum: 0, maximum: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  priority?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateSourceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ description: 'Nueva URL http(s); solo fuentes de tipo url' })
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

  @ApiPropertyOptional({ minimum: 0, maximum: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class SourceSyncStatsDto {
  @ApiProperty() channels: number;
  @ApiProperty() channelsNew: number;
  @ApiProperty() channelsUpdated: number;
  @ApiProperty() channelsRemoved: number;
  @ApiProperty() movies: number;
  @ApiProperty() series: number;
  @ApiProperty() episodes: number;
  @ApiProperty() skipped: number;
  @ApiProperty() errors: number;
}

export class UpdateMySourceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ description: 'Nueva URL http(s); solo fuentes de tipo url' })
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

export class SourceDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, description: 'Propietario; null en fuentes globales' }) ownerId?: string | null;
  @ApiPropertyOptional({ nullable: true }) ownerEmail?: string | null;
  @ApiPropertyOptional({ nullable: true }) ownerUsername?: string | null;
  @ApiPropertyOptional() isPersonal?: boolean;
  @ApiProperty({ enum: ['url', 'upload'] }) type: 'url' | 'upload';
  @ApiProperty() enabled: boolean;
  @ApiProperty() priority: number;
  @ApiProperty() syncCron: string;
  @ApiProperty({ description: 'Hay URL configurada (nunca se devuelve la URL)' }) hasUrl: boolean;
  @ApiProperty({ description: 'Hay fichero subido o asset local (nunca se devuelve la ruta)' }) hasFile: boolean;
  @ApiProperty({ enum: ['never', 'ok', 'error'] }) lastSyncStatus: 'never' | 'ok' | 'error';
  @ApiPropertyOptional({ nullable: true }) lastSyncError: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) lastSyncAt: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) nextSyncAt: string | null;
  @ApiProperty({ type: SourceSyncStatsDto }) stats: SourceSyncStatsDto;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class SourceListDto {
  @ApiProperty({ type: [SourceDto] }) items: SourceDto[];
}

export class SyncNowResponseDto {
  @ApiProperty({ type: SourceDto }) source: SourceDto;
  @ApiProperty({ type: SourceSyncStatsDto }) stats: SourceSyncStatsDto;
}

export class ChannelHealthDto {
  @ApiProperty({ enum: ['unknown', 'online', 'offline'] }) status: 'unknown' | 'online' | 'offline';
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) lastCheckedAt: string | null;
  @ApiPropertyOptional({ nullable: true }) lastError: string | null;
  @ApiPropertyOptional({ nullable: true }) latencyMs: number | null;
  @ApiProperty() consecutiveFailures: number;
}

export class AdminChannelOfferDto {
  @ApiProperty() sourceId: string;
  @ApiPropertyOptional({ nullable: true }) sourceName: string | null;
  @ApiProperty({ description: 'Prioridad efectiva de la fuente (menor = antes)' }) priority: number | null;
  @ApiPropertyOptional({ nullable: true }) healthy: boolean | null;
  @ApiProperty() catchupSupported: boolean;
  @ApiProperty({ format: 'date-time' }) lastSeenAt: string;
}

export class AdminChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() dedupeKey: string;
  @ApiProperty() name: string;
  @ApiProperty() number: number;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
  @ApiPropertyOptional({ nullable: true }) categoryId: string | null;
  @ApiPropertyOptional({ nullable: true }) categoryName: string | null;
  @ApiPropertyOptional({ nullable: true }) tvgId: string | null;
  @ApiPropertyOptional({ nullable: true }) epgId: string | null;
  @ApiPropertyOptional({ nullable: true }) language: string | null;
  @ApiProperty() groupTitle: string;
  @ApiProperty() isVisible: boolean;
  @ApiProperty() available: boolean;
  @ApiProperty({ type: ChannelHealthDto }) health: ChannelHealthDto;
  @ApiProperty({ type: [AdminChannelOfferDto] }) offers: AdminChannelOfferDto[];
}

export class AdminChannelListDto {
  @ApiProperty({ type: [AdminChannelDto] }) items: AdminChannelDto[];
}

export class UpdateAdminChannelDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 80 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ description: 'URL de logo; cadena vacía para quitarlo' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  logo?: string;

  @ApiPropertyOptional({ nullable: true, description: 'ID de categoría live; null para desasignar' })
  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 99999 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99999)
  number?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;

  @ApiPropertyOptional({ description: 'ID de canal en XMLTV; cadena vacía para volver a tvg-id' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  epgId?: string;
}

export class AdminListChannelsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  available?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sourceId?: string;
}

export class AdminListSourcesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  name?: string;
}
