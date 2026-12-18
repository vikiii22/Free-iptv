import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import {
  CatchupTicketDto,
  EpgGridDto,
  EpgProgramDetailDto,
  EpgQueryDto,
  EpgSearchQueryDto,
  EpgSearchResponseDto,
} from './dto/epg.dto.js';
import { EpgService } from './epg.service.js';

@ApiTags('epg')
@ApiBearerAuth()
@Controller('epg')
export class EpgController {
  constructor(private readonly epgService: EpgService) {}

  @Get()
  @ApiOkResponse({ type: EpgGridDto })
  async grid(@CurrentUser('id') userId: string, @Query() query: EpgQueryDto): Promise<EpgGridDto> {
    return this.epgService.getGrid(userId, query.tzOffset ?? 0, query.date, query.limit ?? 60);
  }

  @Get('search')
  @ApiOkResponse({ type: EpgSearchResponseDto })
  async search(
    @CurrentUser('id') userId: string,
    @Query() query: EpgSearchQueryDto,
  ): Promise<EpgSearchResponseDto> {
    return {
      items: await this.epgService.search(userId, query.q, query.tzOffset ?? 0, query.date),
    };
  }

  @Get('programs/:id')
  @ApiOkResponse({ type: EpgProgramDetailDto })
  program(@CurrentUser('id') userId: string, @Param('id') id: string): Promise<EpgProgramDetailDto> {
    return this.epgService.getProgramDetail(userId, id);
  }

  @Post('programs/:id/catchup')
  @HttpCode(200)
  @ApiOkResponse({ type: CatchupTicketDto })
  catchup(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<CatchupTicketDto> {
    return this.epgService.createCatchupTicket(user, id);
  }
}
