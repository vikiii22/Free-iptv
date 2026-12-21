import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VodCardDto } from './vod.dto.js';
import type { HomeRowType } from '../schemas/home-row.schema.js';

export class HomeHeroDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty() subtitle: string;
  @ApiPropertyOptional({ nullable: true }) imageUrl: string | null;
  @ApiProperty() ctaLabel: string;
  @ApiPropertyOptional({ type: VodCardDto, nullable: true }) media: VodCardDto | null;
}

export class HomeRowDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: ['trending', 'continue', 'recent', 'genre', 'manual'] }) type: HomeRowType;
  @ApiProperty({ type: [VodCardDto] }) items: VodCardDto[];
}

export class HomeRecentChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() number: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true, type: String }) logo: string | null;
  @ApiProperty({ format: 'date-time' }) lastWatchedAt: string;
}

export class HomeResponseDto {
  @ApiProperty({ type: [HomeHeroDto] }) hero: HomeHeroDto[];
  @ApiProperty({ type: [HomeRecentChannelDto] }) recentChannels: HomeRecentChannelDto[];
  @ApiProperty({ type: [HomeRowDto] }) rows: HomeRowDto[];
}

export class CreateHeroSlideDto {
  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({ maxLength: 400 })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  subtitle?: string;

  @ApiPropertyOptional({ description: 'ID de MediaItem; cadena vacía o null para slide sin contenido' })
  @IsOptional()
  @IsString()
  mediaId?: string | null;

  @ApiPropertyOptional({ maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string | null;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  ctaLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateHeroSlideDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ maxLength: 400 })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  subtitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mediaId?: string | null;

  @ApiPropertyOptional({ maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  imageUrl?: string | null;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  ctaLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class HeroSlideAdminDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty() subtitle: string;
  @ApiPropertyOptional({ nullable: true }) mediaId: string | null;
  @ApiPropertyOptional({ nullable: true }) imageUrl: string | null;
  @ApiProperty() ctaLabel: string;
  @ApiProperty() order: number;
  @ApiProperty() active: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class HeroSlideListDto {
  @ApiProperty({ type: [HeroSlideAdminDto] }) items: HeroSlideAdminDto[];
}

export class CreateHomeRowDto {
  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @ApiProperty({ enum: ['trending', 'continue', 'recent', 'genre', 'manual'] })
  @IsIn(['trending', 'continue', 'recent', 'genre', 'manual'])
  type: HomeRowType;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  genre?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 50 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  mediaIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;
}

export class UpdateHomeRowDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ enum: ['trending', 'continue', 'recent', 'genre', 'manual'] })
  @IsOptional()
  @IsIn(['trending', 'continue', 'recent', 'genre', 'manual'])
  type?: HomeRowType;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  genre?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 50 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  mediaIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;
}

export class HomeRowAdminDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: ['trending', 'continue', 'recent', 'genre', 'manual'] }) type: HomeRowType;
  @ApiProperty() genre: string;
  @ApiProperty({ type: [String] }) mediaIds: string[];
  @ApiProperty() order: number;
  @ApiProperty() active: boolean;
  @ApiProperty() limit: number;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class HomeRowListDto {
  @ApiProperty({ type: [HomeRowAdminDto] }) items: HomeRowAdminDto[];
}
