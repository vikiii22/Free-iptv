import { Controller, Get, Param, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ChannelProgramsDto } from '../channels/dto/channel.dto.js';
import { ChannelProgramsQueryDto } from './dto/epg.dto.js';
import { EpgService } from './epg.service.js';

@ApiTags('channels')
@ApiBearerAuth()
@Controller('channels')
export class ChannelProgramsController {
  constructor(private readonly epgService: EpgService) {}

  @Get(':id/programs')
  @ApiOkResponse({ type: ChannelProgramsDto })
  async programs(
    @CurrentUser() user: AuthUser,
    @Param('id') channelId: string,
    @Query() query: ChannelProgramsQueryDto,
  ): Promise<ChannelProgramsDto> {
    return {
      items: await this.epgService.getChannelPrograms(user.id, channelId, query.tzOffset ?? 0, query.date),
    };
  }
}
