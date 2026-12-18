import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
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
  @ApiProperty() type: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) poster: string | null;
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiPropertyOptional({ nullable: true }) releaseInfo: string | null;
  @ApiPropertyOptional({ type: [String] }) genres?: string[];
}

export class AddonCatalogResponseDto {
  @ApiProperty({ type: [AddonCatalogItemDto] }) items: AddonCatalogItemDto[];
}

export class AddonStreamDescriptorDto {
  @ApiProperty() index: number;
  @ApiProperty() addonId: string;
  @ApiProperty() addonName: string;
  @ApiPropertyOptional({ nullable: true }) name: string | null;
  @ApiPropertyOptional({ nullable: true }) title: string | null;
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiProperty({ enum: ['hls', 'file'] }) format: 'hls' | 'file';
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
}

export class AddonPlaybackTicketDto {
  @ApiProperty() proxyUrl: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiProperty({ enum: ['addon'] }) mode: 'addon';
  @ApiProperty() title: string;
  @ApiProperty({ enum: ['hls', 'file'] }) format: 'hls' | 'file';
  @ApiProperty() addonId: string;
}
