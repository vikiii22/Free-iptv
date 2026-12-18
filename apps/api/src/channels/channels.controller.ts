import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import { ChannelsService } from './channels.service.js';
import {
  ChannelCategoryListDto,
  ChannelProgramsDto,
  FavoriteStateDto,
  ListChannelsQueryDto,
  LiveChannelListDto,
  SetFavoriteDto,
} from './dto/channel.dto.js';

@ApiTags('channels')
@ApiBearerAuth()
@Controller('channels')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  @Get()
  @ApiOkResponse({ type: LiveChannelListDto })
  async list(
    @CurrentUser('id') userId: string,
    @Query() query: ListChannelsQueryDto,
  ): Promise<LiveChannelListDto> {
    return { items: await this.channelsService.listForUser(userId, query) };
  }

  @Get('categories')
  @ApiOkResponse({ type: ChannelCategoryListDto })
  async categories(): Promise<ChannelCategoryListDto> {
    return { items: await this.channelsService.getChannelCategories() };
  }

  @Put(':id/favorite')
  @ApiOkResponse({ type: FavoriteStateDto })
  setFavorite(
    @CurrentUser() user: AuthUser,
    @Param('id') channelId: string,
    @Body() dto: SetFavoriteDto,
  ): Promise<FavoriteStateDto> {
    return this.channelsService.setChannelFavorite(user.id, channelId, dto.favorite);
  }

  @Get(':id/programs')
  @ApiOkResponse({ type: ChannelProgramsDto, description: 'Programación del día (se completa en Fase 3)' })
  programs(
    @Param('id') _channelId: string,
    @Query('date') _date?: string,
  ): Promise<ChannelProgramsDto> {
    return Promise.resolve({ items: [] });
  }
}
