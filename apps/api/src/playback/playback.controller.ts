import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import { PlaybackTicketDto } from './playback.dto.js';
import { PlaybackService } from './playback.service.js';

@ApiTags('playback')
@ApiBearerAuth()
@Controller('channels')
export class PlaybackController {
  constructor(private readonly playbackService: PlaybackService) {}

  @Post(':id/playback')
  @HttpCode(200)
  @ApiOkResponse({ type: PlaybackTicketDto })
  createTicket(
    @CurrentUser() user: AuthUser,
    @Param('id') channelId: string,
  ): Promise<PlaybackTicketDto> {
    return this.playbackService.createChannelTicket(user, channelId);
  }
}
