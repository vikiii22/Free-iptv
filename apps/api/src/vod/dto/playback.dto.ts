import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ContinueWatchingDto, HistoryItemDto } from './vod.dto.js';

export class StartPlaybackSessionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  mediaId: string;

  @ApiPropertyOptional({ example: 's1e1' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  episodeId?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  positionSeconds?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationSeconds?: number;
}

export class UpdatePlaybackSessionDto {
  @ApiProperty({ minimum: 0 })
  @IsNumber()
  @Min(0)
  positionSeconds: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationSeconds?: number;

  @ApiPropertyOptional({ enum: ['playing', 'paused'] })
  @IsOptional()
  @IsIn(['playing', 'paused'])
  state?: 'playing' | 'paused';
}

export class EndPlaybackSessionDto {
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  positionSeconds?: number;

  @ApiPropertyOptional({ minimum: 0, description: 'Duración real del medio si se conoce al terminar' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationSeconds?: number;
}

export class PlaybackSessionDto {
  @ApiProperty() id: string;
  @ApiProperty() mediaId: string;
  @ApiPropertyOptional({ nullable: true }) episodeId: string | null;
  @ApiProperty() positionSeconds: number;
  @ApiProperty() durationSeconds: number;
  @ApiProperty() percentage: number;
  @ApiProperty({ enum: ['playing', 'paused', 'ended'] }) state: string;
  @ApiProperty() completed: boolean;
}

export class EndPlaybackSessionResponseDto {
  @ApiProperty() completed: boolean;
  @ApiProperty() positionSeconds: number;
  @ApiProperty() durationSeconds: number;
  @ApiProperty() percentage: number;
}

export class ContinueWatchingListDto {
  @ApiProperty({ type: [ContinueWatchingDto] }) items: ContinueWatchingDto[];
}

export class HistoryListDto {
  @ApiProperty({ type: [HistoryItemDto] }) items: HistoryItemDto[];
}

export class LiveHeartbeatDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  channelId: string;
}

export class LiveHeartbeatResponseDto {
  @ApiProperty() ok: boolean;
  @ApiProperty() sessionId: string;
}
