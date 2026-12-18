import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import type { UpdateAdminVodDto } from '../admin/dto/admin-panel.dto.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import {
  AdminVodItemDto,
  AdminVodListDto,
  AdminVodListQueryDto,
  EnrichVodDto,
  EnrichVodResultDto,
} from './dto/vod.dto.js';
import { VodEnrichService } from './vod-playback.service.js';
import { VodService } from './vod.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/vod')
export class AdminVodController {
  constructor(
    private readonly vodService: VodService,
    private readonly enrichService: VodEnrichService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminVodListDto })
  list(@Query() query: AdminVodListQueryDto): Promise<AdminVodListDto> {
    return this.vodService.adminList(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: AdminVodItemDto })
  detail(@Param('id') id: string): Promise<AdminVodItemDto> {
    return this.vodService.adminDetail(id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminVodItemDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminVodDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminVodItemDto> {
    const updated = await this.vodService.adminUpdate(id, dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'vod.update',
      entityType: 'media',
      entityId: id,
      changes: { ...dto },
    });
    return updated;
  }

  @Post('enrich')
  @HttpCode(200)
  @ApiOkResponse({ type: EnrichVodResultDto })
  async enrichPending(
    @Body() dto: EnrichVodDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<EnrichVodResultDto> {
    const result = await this.enrichService.enrichPending(dto.limit ?? 10);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'vod.enrich',
      entityType: 'media',
      entityId: 'batch',
      changes: { ...result },
    });
    return result;
  }

  @Post(':id/enrich')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Contenido enriquecido con TMDB' })
  async enrichOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ enriched: boolean }> {
    const enriched = await this.enrichService.enrichById(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'vod.enrich',
      entityType: 'media',
      entityId: id,
      changes: { enriched },
    });
    return { enriched };
  }
}
