import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import { ChannelsService } from './channels.service.js';
import {
  ChannelCategoryListDto,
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
  async categories(@CurrentUser('id') userId: string): Promise<ChannelCategoryListDto> {
    return { items: await this.channelsService.getChannelCategories(userId) };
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
}
