import { Transform } from 'class-transformer';
import { IsBoolean, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const toBool = ({ value }: { value: unknown }): unknown => {
  if (value === 'true' || value === '1' || value === 1) return true;
  if (value === 'false' || value === '0' || value === 0) return false;
  return value;
};

export class ListChannelsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  favoritesOnly?: boolean;
}

export class SetFavoriteDto {
  @ApiProperty()
  @IsBoolean()
  favorite: boolean;
}

export class FavoriteStateDto {
  @ApiProperty()
  favorite: boolean;
}

export class LiveChannelCategoryDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty() count: number;
}

export class ChannelCategoryListDto {
  @ApiProperty({ type: [LiveChannelCategoryDto] })
  items: LiveChannelCategoryDto[];
}

export class EpgProgramSummaryDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiPropertyOptional({ nullable: true }) category: string | null;
  @ApiPropertyOptional({ nullable: true }) icon: string | null;
  @ApiProperty({ format: 'date-time' }) startAt: string;
  @ApiProperty({ format: 'date-time' }) endAt: string;
  @ApiPropertyOptional({ nullable: true, description: 'Etiqueta de rating (TP, +7, +12...)' }) rating: string | null;
  @ApiProperty() isLive: boolean;
  @ApiProperty() catchupAvailable: boolean;
}

export class ChannelProgramsDto {
  @ApiProperty({ type: [EpgProgramSummaryDto] })
  items: EpgProgramSummaryDto[];
}

export class LiveChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() number: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
  @ApiPropertyOptional({ nullable: true }) categoryId: string | null;
  @ApiPropertyOptional({ nullable: true }) categoryName: string | null;
  @ApiPropertyOptional({ nullable: true }) tvgId: string | null;
  @ApiPropertyOptional({ nullable: true }) language: string | null;
  @ApiProperty() hasCatchup: boolean;
  @ApiProperty() isFavorite: boolean;
  @ApiProperty({ enum: ['unknown', 'online', 'offline'] }) healthStatus: 'unknown' | 'online' | 'offline';
  @ApiPropertyOptional({ type: EpgProgramSummaryDto, nullable: true })
  currentProgram: EpgProgramSummaryDto | null;
}

export class LiveChannelListDto {
  @ApiProperty({ type: [LiveChannelDto] })
  items: LiveChannelDto[];
}
