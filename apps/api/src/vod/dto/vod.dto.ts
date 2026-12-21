import { Type } from 'class-transformer';
import {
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

export class VodListQueryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  genre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  language?: string;

  @ApiPropertyOptional({ enum: ['movie', 'series'] })
  @IsOptional()
  @IsIn(['movie', 'series'])
  kind?: 'movie' | 'series';

  @ApiPropertyOptional({ enum: ['recent', 'popular', 'title', 'rating'], default: 'recent' })
  @IsOptional()
  @IsIn(['recent', 'popular', 'title', 'rating'])
  sort?: 'recent' | 'popular' | 'title' | 'rating';

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class VodProgressDto {
  @ApiProperty() positionSeconds: number;
  @ApiProperty() durationSeconds: number;
  @ApiProperty() percentage: number;
  @ApiPropertyOptional({ nullable: true }) episodeId: string | null;
}

export class VodCardDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['movie', 'series'] }) kind: 'movie' | 'series';
  @ApiProperty() title: string;
  @ApiProperty() originalTitle: string;
  @ApiPropertyOptional({ nullable: true }) year: number | null;
  @ApiPropertyOptional({ nullable: true }) poster: string | null;
  @ApiPropertyOptional({ nullable: true }) backdrop: string | null;
  @ApiProperty() overview: string;
  @ApiPropertyOptional({ nullable: true }) runtimeMinutes: number | null;
  @ApiProperty({ type: [String] }) genres: string[];
  @ApiProperty({ type: [String] }) languages: string[];
  @ApiPropertyOptional({ nullable: true }) ageRating: number | null;
  @ApiProperty() effectiveAgeRating: number;
  @ApiProperty() available: boolean;
  @ApiProperty() isFavorite: boolean;
  @ApiPropertyOptional({ type: VodProgressDto, nullable: true }) progress: VodProgressDto | null;
  @ApiPropertyOptional() rank?: number;
}

export class VodFacetsDto {
  @ApiProperty({ type: [String] }) genres: string[];
  @ApiProperty({ type: [Number] }) years: number[];
  @ApiProperty({ type: [String] }) languages: string[];
}

export class VodListDto {
  @ApiProperty({ type: [VodCardDto] }) items: VodCardDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() hasMore: boolean;
  @ApiProperty({ type: VodFacetsDto }) facets: VodFacetsDto;
}

export class VodEpisodeDto {
  @ApiProperty({ example: 's1e1' }) id: string;
  @ApiProperty() episodeNumber: number;
  @ApiProperty() title: string;
  @ApiProperty() overview: string;
  @ApiPropertyOptional({ nullable: true }) still: string | null;
  @ApiPropertyOptional({ nullable: true }) runtimeMinutes: number | null;
  @ApiPropertyOptional({ nullable: true, format: 'date-time' }) airDate: string | null;
  @ApiProperty() available: boolean;
  @ApiPropertyOptional({ type: VodProgressDto, nullable: true }) progress: VodProgressDto | null;
}

export class VodSeasonDto {
  @ApiProperty() seasonNumber: number;
  @ApiProperty({ type: [VodEpisodeDto] }) episodes: VodEpisodeDto[];
}

export class VodDetailDto extends VodCardDto {
  @ApiProperty({ type: [String] }) countries: string[];
  @ApiProperty({ type: [String] }) cast: string[];
  @ApiProperty({ type: [String] }) director: string[];
  @ApiPropertyOptional({ nullable: true }) tmdbId: string | null;
  @ApiPropertyOptional({ nullable: true }) trailerUrl: string | null;
  @ApiProperty() parentalLocked: boolean;
  @ApiProperty({ type: [VodSeasonDto] }) seasons: VodSeasonDto[];
}

export class SetVodFavoriteDto {
  @ApiProperty()
  @IsBoolean()
  favorite: boolean;
}

export class VodFavoriteStateDto {
  @ApiProperty() favorite: boolean;
}

export class MyListChannelDto {
  @ApiProperty() id: string;
  @ApiProperty() number: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) logo: string | null;
}

export class ContinueWatchingDto {
  @ApiProperty({ type: VodCardDto }) media: VodCardDto;
  @ApiPropertyOptional({ nullable: true }) episodeId: string | null;
  @ApiPropertyOptional({ nullable: true }) episodeTitle: string | null;
  @ApiProperty() positionSeconds: number;
  @ApiProperty() durationSeconds: number;
  @ApiProperty() percentage: number;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class HistoryItemDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ type: VodCardDto, nullable: true }) media: VodCardDto | null;
  @ApiPropertyOptional({ nullable: true }) episodeId: string | null;
  @ApiPropertyOptional({ nullable: true }) episodeTitle: string | null;
  @ApiProperty() positionSeconds: number;
  @ApiProperty() durationSeconds: number;
  @ApiProperty() percentage: number;
  @ApiProperty() completed: boolean;
  @ApiProperty() state: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class MyListAddonFavoriteDto {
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

export class MyListDto {
  @ApiProperty({ type: [MyListChannelDto] }) channels: MyListChannelDto[];
  @ApiProperty({ type: [VodCardDto] }) media: VodCardDto[];
  @ApiProperty({ type: [MyListAddonFavoriteDto] }) addons: MyListAddonFavoriteDto[];
  @ApiProperty({ type: [ContinueWatchingDto] }) continueWatching: ContinueWatchingDto[];
  @ApiProperty({ type: [HistoryItemDto] }) history: HistoryItemDto[];
}

export class VodPlaybackRequestDto {
  @ApiPropertyOptional({ example: 's1e1', description: 'Episodio para series' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(20)
  episodeId?: string;

  @ApiPropertyOptional({ description: 'Token de desbloqueo parental obtenido con el PIN' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  parentalUnlockToken?: string;
}

export class VodSubtitleDto {
  @ApiProperty() lang: string;
  @ApiProperty() label: string;
}

export class VodPlaybackTicketDto {
  @ApiProperty() proxyUrl: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiProperty({ enum: ['vod'] }) mode: 'vod';
  @ApiProperty() mediaId: string;
  @ApiPropertyOptional({ nullable: true }) episodeId: string | null;
  @ApiProperty() title: string;
  @ApiProperty({ enum: ['hls', 'file'] }) format: 'hls' | 'file';
  @ApiProperty({ type: [VodSubtitleDto] }) subtitles: VodSubtitleDto[];
  @ApiProperty({ type: [String] }) audioTracks: string[];
  @ApiProperty() positionSeconds: number;
}

export class AdminVodListQueryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(['true', 'false'])
  available?: 'true' | 'false';

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(['true', 'false'])
  visible?: 'true' | 'false';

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

export class EnrichVodDto {
  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class EnrichVodResultDto {
  @ApiProperty() enriched: number;
  @ApiProperty() skipped: number;
  @ApiProperty() failed: number;
}

export class AdminVodItemDto extends VodCardDto {
  @ApiProperty() isVisible: boolean;
  @ApiProperty() offersCount: number;
  @ApiPropertyOptional({ nullable: true }) tmdbId: string | null;
  @ApiProperty({ type: [String] }) countries: string[];
  @ApiProperty({ type: [String] }) cast: string[];
  @ApiProperty({ type: [String] }) director: string[];
  @ApiPropertyOptional({ nullable: true }) trailerUrl: string | null;
  @ApiProperty() popularity: number;
}

export class AdminVodListDto {
  @ApiProperty({ type: [AdminVodItemDto] }) items: AdminVodItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
}
