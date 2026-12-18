import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import {
  ContinueWatchingListDto,
  EndPlaybackSessionDto,
  EndPlaybackSessionResponseDto,
  HistoryListDto,
  LiveHeartbeatDto,
  LiveHeartbeatResponseDto,
  PlaybackSessionDto,
  StartPlaybackSessionDto,
  UpdatePlaybackSessionDto,
} from './dto/playback.dto.js';
import { PlaybackSessionsService } from './playback-sessions.service.js';

@ApiTags('playback')
@ApiBearerAuth()
@Controller('playback')
export class PlaybackSessionsController {
  constructor(private readonly sessionsService: PlaybackSessionsService) {}

  @Post('sessions')
  @ApiOkResponse({ type: PlaybackSessionDto })
  start(@CurrentUser() user: AuthUser, @Body() dto: StartPlaybackSessionDto): Promise<PlaybackSessionDto> {
    return this.sessionsService.start(user, dto);
  }

  @Patch('sessions/:id')
  @ApiOkResponse({ type: PlaybackSessionDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdatePlaybackSessionDto,
  ): Promise<PlaybackSessionDto> {
    return this.sessionsService.update(user, id, dto);
  }

  @Post('sessions/:id/end')
  @HttpCode(200)
  @ApiOkResponse({ type: EndPlaybackSessionResponseDto })
  end(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: EndPlaybackSessionDto,
  ): Promise<EndPlaybackSessionResponseDto> {
    return this.sessionsService.end(user, id, dto);
  }

  @Post('live-heartbeat')
  @HttpCode(200)
  @ApiOkResponse({ type: LiveHeartbeatResponseDto })
  liveHeartbeat(@CurrentUser() user: AuthUser, @Body() dto: LiveHeartbeatDto): Promise<LiveHeartbeatResponseDto> {
    return this.sessionsService.liveHeartbeat(user, dto.channelId);
  }

  @Get('continue')
  @ApiOkResponse({ type: ContinueWatchingListDto })
  async continueWatching(@CurrentUser() user: AuthUser): Promise<ContinueWatchingListDto> {
    return { items: await this.sessionsService.getContinueWatching(user.id, 12) };
  }

  @Get('history')
  @ApiOkResponse({ type: HistoryListDto })
  async history(
    @CurrentUser() user: AuthUser,
    @Query('limit') limit?: string,
  ): Promise<HistoryListDto> {
    const parsed = Number.parseInt(limit ?? '20', 10);
    const safe = Number.isFinite(parsed) ? Math.min(50, Math.max(1, parsed)) : 20;
    return { items: await this.sessionsService.getHistory(user.id, safe) };
  }
}
