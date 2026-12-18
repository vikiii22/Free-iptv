import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import type { AddonCatalogItemDto } from './dto/addon.dto.js';
import {
  AddonCatalogQueryDto,
  AddonListDto,
  AddonMetaQueryDto,
  AddonPlaybackDto,
  AddonPlaybackTicketDto,
  AddonStreamsResponseDto,
} from './dto/addon.dto.js';
import { ExternalAddonsService } from './external-addons.service.js';

@ApiTags('addons')
@ApiBearerAuth()
@Controller('addons')
export class AddonsController {
  constructor(private readonly addonsService: ExternalAddonsService) {}

  @Get()
  @ApiOkResponse({ type: AddonListDto })
  async list(): Promise<AddonListDto> {
    return { items: await this.addonsService.listPublic() };
  }

  @Get('catalog')
  @ApiOkResponse({ type: Object })
  async catalog(
    @CurrentUser() user: AuthUser,
    @Query() query: AddonCatalogQueryDto,
  ): Promise<{ items: AddonCatalogItemDto[] }> {
    return {
      items: await this.addonsService.catalog(
        query.type,
        query.id,
        { search: query.search, skip: query.skip },
        query.addonId,
        user.id,
      ),
    };
  }

  @Get('meta/:type/:id')
  @ApiOkResponse({ type: Object })
  meta(
    @CurrentUser() user: AuthUser,
    @Param('type') type: string,
    @Param('id') id: string,
    @Query() query: AddonMetaQueryDto,
  ): Promise<{ addonId: string; meta: Record<string, unknown> }> {
    return this.addonsService.meta(type, id, query.addonId, user.id);
  }

  @Get('streams/:type/:id')
  @ApiOkResponse({ type: AddonStreamsResponseDto })
  async streams(
    @CurrentUser() user: AuthUser,
    @Param('type') type: string,
    @Param('id') id: string,
  ): Promise<AddonStreamsResponseDto> {
    return { items: await this.addonsService.streams(type, id, user.id) };
  }

  @Post('playback')
  @HttpCode(200)
  @ApiCreatedResponse({ type: AddonPlaybackTicketDto })
  playback(@CurrentUser() user: AuthUser, @Body() dto: AddonPlaybackDto): Promise<AddonPlaybackTicketDto> {
    return this.addonsService.playback(user, dto);
  }
}
