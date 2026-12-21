import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { AddonCatalogDescriptor } from '../addon.types.js';

export class AddonManifestPublicDto {
  @ApiProperty() id: string;
  @ApiProperty() version: string;
  @ApiProperty() name: string;
  @ApiProperty() description: string;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
  @ApiPropertyOptional({ nullable: true }) background: string | null;
  @ApiProperty({ type: [String] }) types: string[];
  @ApiProperty({ type: [Object] }) catalogs: AddonCatalogDescriptor[];
  @ApiProperty({ type: [Object] }) resources: Array<string | Record<string, unknown>>;
  @ApiProperty() internal: boolean;
  @ApiPropertyOptional() enabled?: boolean;
}

export class AddonListDto {
  @ApiProperty({ type: [AddonManifestPublicDto] }) items: AddonManifestPublicDto[];
}

export class AdminAddonDto extends AddonManifestPublicDto {
  @ApiPropertyOptional() recordId?: string;
  @ApiPropertyOptional() hasUrl?: boolean;
  @ApiPropertyOptional({ nullable: true }) lastError?: string | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) lastFetchedAt?: string | null;
  @ApiPropertyOptional({ format: 'date-time' }) createdAt?: string;
}

export class AdminAddonListDto {
  @ApiProperty({ type: [AdminAddonDto] }) items: AdminAddonDto[];
}

export class InstallAddonDto {
  @ApiProperty({ description: 'URL del manifest.json del addon HTTP', maxLength: 2048 })
  @IsString()
  @MinLength(8)
  @MaxLength(2048)
  manifestUrl: string;
}

export class UpdateAddonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class AddonCatalogQueryDto {
  @ApiProperty({ example: 'movie' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  type: string;

  @ApiProperty({ example: 'test' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  id: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  genre?: string;

  @ApiPropertyOptional({ minimum: 1900, maximum: 2100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  addonId?: string;
}

export class AddonMetaQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  addonId?: string;
}

export class AddonCatalogItemDto {
  @ApiProperty() addonId: string;
  @ApiProperty() addonName: string;
  @ApiProperty() id: string;
  @ApiPropertyOptional({ nullable: true }) imdbId?: string | null;
  @ApiProperty() type: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) poster: string | null;
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiPropertyOptional({ nullable: true }) releaseInfo: string | null;
  @ApiPropertyOptional({ type: [String] }) genres?: string[];
  @ApiPropertyOptional({ nullable: true }) rating?: string | null;
}

export class AddonCatalogErrorDto {
  @ApiProperty() addonId: string;
  @ApiProperty() addonName: string;
  @ApiProperty() message: string;
}

export class AddonCatalogResponseDto {
  @ApiProperty({ type: [AddonCatalogItemDto] }) items: AddonCatalogItemDto[];
  @ApiPropertyOptional({ type: [AddonCatalogErrorDto] }) errors?: AddonCatalogErrorDto[];
}

export class AddonFavoriteDto {
  @ApiProperty() id: string;
  @ApiProperty() addonId: string;
  @ApiProperty() addonName: string;
  @ApiProperty() type: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) poster: string | null;
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiPropertyOptional({ nullable: true }) releaseInfo: string | null;
  @ApiProperty({ type: [String] }) genres: string[];
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class AddonFavoriteListDto {
  @ApiProperty({ type: [AddonFavoriteDto] }) items: AddonFavoriteDto[];
}

export class SetAddonFavoriteDto {
  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  addonId: string;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  addonName: string;

  @ApiProperty({ enum: ['movie', 'series'] })
  @IsIn(['movie', 'series'])
  type: 'movie' | 'series';

  @ApiProperty({ maxLength: 300 })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  id: string;

  @ApiProperty({ maxLength: 300 })
  @IsString()
  @MaxLength(300)
  name: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  poster?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  releaseInfo?: string | null;

  @ApiPropertyOptional({ type: [String], maxItems: 40 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  genres?: string[];

  @ApiProperty()
  @IsBoolean()
  favorite: boolean;
}

export class AddonStreamDescriptorDto {
  @ApiProperty() index: number;
  @ApiProperty() addonId: string;
  @ApiProperty() addonName: string;
  @ApiPropertyOptional({ nullable: true }) name: string | null;
  @ApiPropertyOptional({ nullable: true }) title: string | null;
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiProperty({ enum: ['hls', 'file', 'torrent'] }) format: 'hls' | 'file' | 'torrent';
  @ApiProperty({ description: 'Si el stream se puede reproducir directamente por el proxy' }) playable: boolean;
  @ApiPropertyOptional({ nullable: true }) reason?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Magnet URI para abrir la opción torrent en un cliente externo' })
  magnetUri?: string | null;
}

export class AddonStreamsResponseDto {
  @ApiProperty({ type: [AddonStreamDescriptorDto] }) items: AddonStreamDescriptorDto[];
}

export class AddonPlaybackDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  type: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  id: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  addonId?: string;

  @ApiProperty({ minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index: number;

  @ApiPropertyOptional({ minimum: 0, description: 'Segundo desde el que iniciar la reproducción (seek en transcode)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  startSeconds?: number;

  @ApiPropertyOptional({ minimum: 0, description: 'Índice de pista de audio para streams transcodificados' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  audioTrack?: number;
}

export class AddonSubtitleDto {
  @ApiProperty() index: number;
  @ApiProperty() lang: string;
  @ApiProperty() label: string;
}

export class AddonSubtitleQueryDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  type: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  id: string;

  @ApiProperty({ minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index: number;

  @ApiProperty({ minimum: 0, description: 'Índice de la pista de subtítulos dentro del archivo' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  track: number;

  @ApiProperty({ minimum: 0, description: 'Segundo desde el que extraer subtítulos' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  start: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 120, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(120)
  duration?: number;
}

export class AddonSubtitleCueDto {
  @ApiProperty() start: number;
  @ApiProperty() end: number;
  @ApiProperty() text: string;
}

export class AddonSubtitleCuesDto {
  @ApiProperty({ type: [AddonSubtitleCueDto] }) cues: AddonSubtitleCueDto[];
}

export class AddonPlaybackMetadataQueryDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  type: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  id: string;

  @ApiProperty({ minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  index: number;
}

export class AddonPlaybackMetadataDto {
  @ApiPropertyOptional({ nullable: true }) durationSeconds: number | null;
  @ApiProperty({ type: [String] }) audioTracks: string[];
  @ApiProperty({ type: [AddonSubtitleDto] }) subtitles: AddonSubtitleDto[];
  @ApiProperty({ description: 'Indica si el servidor sigue analizando el torrent en segundo plano' })
  pending: boolean;
}

export class AddonPlaybackTicketDto {
  @ApiProperty() proxyUrl: string;
  @ApiPropertyOptional({
    nullable: true,
    description:
      'URL directa firmada del archivo original para reproducción nativa sin transcodificar; si falla, usar proxyUrl como fallback',
  })
  directProxyUrl?: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiProperty({ enum: ['addon'] }) mode: 'addon';
  @ApiProperty() title: string;
  @ApiProperty({ enum: ['hls', 'file', 'transcode'] }) format: 'hls' | 'file' | 'transcode';
  @ApiProperty() addonId: string;
  @ApiPropertyOptional({ nullable: true }) durationSeconds?: number | null;
  @ApiPropertyOptional({ type: [String] }) audioTracks?: string[];
  @ApiPropertyOptional({ type: [AddonSubtitleDto] }) subtitles?: AddonSubtitleDto[];
  @ApiPropertyOptional() metadataPending?: boolean;
}
