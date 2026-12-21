import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import type { AddonCatalogItemDto } from './dto/addon.dto.js';
import {
  AddonCatalogQueryDto,
  AddonCatalogResponseDto,
  AddonFavoriteListDto,
  AddonListDto,
  AddonMetaQueryDto,
  AddonPlaybackDto,
  AddonPlaybackMetadataDto,
  AddonPlaybackMetadataQueryDto,
  AddonPlaybackTicketDto,
  AddonStreamsResponseDto,
  AddonSubtitleCuesDto,
  AddonSubtitleQueryDto,
  SetAddonFavoriteDto,
} from './dto/addon.dto.js';
import { ExternalAddonsService } from './external-addons.service.js';
import { FavoritesService } from '../favorites/favorites.service.js';

@ApiTags('addons')
@ApiBearerAuth()
@Controller('addons')
export class AddonsController {
  constructor(
    private readonly addonsService: ExternalAddonsService,
    private readonly favoritesService: FavoritesService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AddonListDto })
  async list(@CurrentUser() user: AuthUser): Promise<AddonListDto> {
    return { items: await this.addonsService.listPublic(user.id) };
  }

  @Get('favorites')
  @ApiOkResponse({ type: AddonFavoriteListDto })
  async favorites(@CurrentUser() user: AuthUser): Promise<AddonFavoriteListDto> {
    return { items: await this.favoritesService.getFavoriteAddons(user.id) };
  }

  @Put('favorite')
  @ApiOkResponse({ description: 'Estado de favorito actualizado' })
  async setFavorite(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetAddonFavoriteDto,
  ): Promise<{ favorite: boolean }> {
    const favorite = await this.favoritesService.setAddonFavorite(
      user.id,
      {
        addonId: dto.addonId,
        addonName: dto.addonName,
        type: dto.type,
        id: dto.id,
        name: dto.name,
        poster: dto.poster ?? null,
        description: dto.description ?? null,
        releaseInfo: dto.releaseInfo ?? null,
        genres: dto.genres ?? [],
      },
      dto.favorite,
    );
    return { favorite };
  }

  @Get('catalog')
  @ApiOkResponse({ type: AddonCatalogResponseDto })
  async catalog(
    @CurrentUser() user: AuthUser,
    @Query() query: AddonCatalogQueryDto,
  ): Promise<AddonCatalogResponseDto> {
    return this.addonsService.catalog(
      query.type,
      query.id,
      {
        search: query.search,
        skip: query.skip,
        genre: query.genre,
        year: query.year,
        language: query.language,
      },
      query.addonId,
      user.id,
    );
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

  @Get('playback/metadata')
  @ApiOkResponse({ type: AddonPlaybackMetadataDto })
  playbackMetadata(
    @CurrentUser() user: AuthUser,
    @Query() query: AddonPlaybackMetadataQueryDto,
  ): Promise<AddonPlaybackMetadataDto> {
    return this.addonsService.playbackMetadata(user, query);
  }

  @Get('playback/subtitles')
  @ApiOkResponse({ type: AddonSubtitleCuesDto })
  playbackSubtitles(
    @CurrentUser() user: AuthUser,
    @Query() query: AddonSubtitleQueryDto,
  ): Promise<AddonSubtitleCuesDto> {
    return this.addonsService.playbackSubtitles(user, query);
  }

  @Post('playback')
  @HttpCode(200)
  @ApiCreatedResponse({ type: AddonPlaybackTicketDto })
  playback(@CurrentUser() user: AuthUser, @Body() dto: AddonPlaybackDto): Promise<AddonPlaybackTicketDto> {
    return this.addonsService.playback(user, dto);
  }
}
