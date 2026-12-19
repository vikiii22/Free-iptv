import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../common/decorators.js';
import {
  AdminAddonDto,
  AdminAddonListDto,
  InstallAddonDto,
  UpdateAddonDto,
} from './dto/addon.dto.js';
import { ExternalAddonsService } from './external-addons.service.js';

@ApiTags('addons')
@ApiBearerAuth()
@Controller('me/addons')
export class MeAddonsController {
  constructor(
    private readonly addonsService: ExternalAddonsService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminAddonListDto })
  async list(@CurrentUser() user: AuthUser): Promise<AdminAddonListDto> {
    return { items: await this.addonsService.listForOwner(user.id) };
  }

  @Post()
  @ApiCreatedResponse({ type: AdminAddonDto })
  async install(
    @Body() dto: InstallAddonDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminAddonDto> {
    const created = await this.addonsService.install(dto.manifestUrl, user.id, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_addon.install',
      entityType: 'addon',
      entityId: created.recordId ?? created.id,
      changes: { manifestId: created.id, name: created.name, version: created.version },
    });
    return created;
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminAddonDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAddonDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminAddonDto> {
    const updated = await this.addonsService.update(id, dto, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_addon.update',
      entityType: 'addon',
      entityId: id,
      changes: { enabled: updated.enabled },
    });
    return updated;
  }

  @Post(':id/refresh')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminAddonDto })
  async refresh(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminAddonDto> {
    const updated = await this.addonsService.refresh(id, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_addon.refresh',
      entityType: 'addon',
      entityId: id,
      changes: { version: updated.version, name: updated.name },
    });
    return updated;
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Addon personal desinstalado' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.addonsService.remove(id, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_addon.delete',
      entityType: 'addon',
      entityId: id,
    });
    return { ok: true };
  }
}
