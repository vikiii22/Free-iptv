import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import {
  CreateEpgSourceDto,
  EpgSourceDto,
  EpgSourceListDto,
  EpgSyncNowResponseDto,
  UpdateEpgSourceDto,
} from './dto/epg.dto.js';
import { EpgSourceService } from './epg-source.service.js';
import { EpgSyncService } from './epg-sync.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/epg/sources')
export class AdminEpgController {
  constructor(
    private readonly sourceService: EpgSourceService,
    private readonly syncService: EpgSyncService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: EpgSourceListDto })
  async list(): Promise<EpgSourceListDto> {
    return { items: await this.sourceService.list() };
  }

  @Post()
  @ApiCreatedResponse({ type: EpgSourceDto })
  async create(
    @Body() dto: CreateEpgSourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<EpgSourceDto> {
    const created = await this.sourceService.createUrl(dto, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'epg_source.create',
      entityType: 'epg_source',
      entityId: created.id,
      changes: { name: created.name, syncCron: created.syncCron },
    });
    return created;
  }

  @Patch(':id')
  @ApiOkResponse({ type: EpgSourceDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateEpgSourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<EpgSourceDto> {
    const updated = await this.sourceService.update(id, dto);
    const changes: Record<string, unknown> = { ...dto };
    if (dto.url !== undefined) changes.url = '[actualizada]';
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'epg_source.update',
      entityType: 'epg_source',
      entityId: id,
      changes,
    });
    return updated;
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Fuente EPG y sus programas eliminados' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.sourceService.remove(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'epg_source.delete',
      entityType: 'epg_source',
      entityId: id,
    });
    return { ok: true };
  }

  @Post(':id/sync')
  @HttpCode(200)
  @ApiOkResponse({ type: EpgSyncNowResponseDto })
  async syncNow(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<EpgSyncNowResponseDto> {
    const stats = await this.syncService.syncSource(id);
    const source = await this.sourceService.getDto(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'epg_source.sync',
      entityType: 'epg_source',
      entityId: id,
      changes: { channels: stats.channels, programmes: stats.programmes, linked: stats.linked },
    });
    return { source, stats };
  }
}
