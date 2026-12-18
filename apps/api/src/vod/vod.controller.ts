import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import {
  MyListDto,
  SetVodFavoriteDto,
  VodDetailDto,
  VodFavoriteStateDto,
  VodListDto,
  VodListQueryDto,
  VodPlaybackRequestDto,
  VodPlaybackTicketDto,
} from './dto/vod.dto.js';
import { VodPlaybackService } from './vod-playback.service.js';
import { VodService } from './vod.service.js';

@ApiTags('vod')
@ApiBearerAuth()
@Controller('vod')
export class VodController {
  constructor(
    private readonly vodService: VodService,
    private readonly playbackService: VodPlaybackService,
  ) {}

  @Get()
  @ApiOkResponse({ type: VodListDto })
  list(@CurrentUser() user: AuthUser, @Query() query: VodListQueryDto): Promise<VodListDto> {
    return this.vodService.list(user, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: VodDetailDto })
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<VodDetailDto> {
    return this.vodService.detail(user, id);
  }

  @Put(':id/favorite')
  @ApiOkResponse({ type: VodFavoriteStateDto })
  setFavorite(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SetVodFavoriteDto,
  ): Promise<VodFavoriteStateDto> {
    return this.vodService.setFavorite(user, id, dto.favorite);
  }

  @Post(':id/playback')
  @HttpCode(200)
  @ApiOkResponse({ type: VodPlaybackTicketDto })
  playback(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: VodPlaybackRequestDto,
  ): Promise<VodPlaybackTicketDto> {
    return this.playbackService.createTicket(user, id, dto);
  }
}

@ApiTags('vod')
@ApiBearerAuth()
@Controller('my-list')
export class MyListController {
  constructor(private readonly vodService: VodService) {}

  @Get()
  @ApiOkResponse({ type: MyListDto })
  myList(@CurrentUser() user: AuthUser): Promise<MyListDto> {
    return this.vodService.myList(user);
  }
}
