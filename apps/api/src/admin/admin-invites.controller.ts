import { Body, Controller, Delete, Get, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CreateInviteDto, InviteCodeDto, InviteListDto } from '../auth/dto/invite.dto.js';
import { InviteCodesService } from '../auth/invite-codes.service.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { auditContext } from './audit-context.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/invites')
export class AdminInvitesController {
  constructor(
    private readonly inviteCodesService: InviteCodesService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: InviteListDto })
  async list(): Promise<InviteListDto> {
    return { items: await this.inviteCodesService.list() };
  }

  @Post()
  @Roles('admin')
  @ApiCreatedResponse({ type: InviteCodeDto })
  async create(
    @Body() dto: CreateInviteDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<InviteCodeDto> {
    const created = await this.inviteCodesService.create(dto, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'invite.create',
      entityType: 'invite',
      entityId: created.id,
      changes: { code: created.code, maxUses: created.maxUses, expiresAt: created.expiresAt, note: created.note },
    });
    return created;
  }

  @Delete(':id')
  @Roles('admin')
  @ApiOkResponse({ description: 'Invitación revocada' })
  async revoke(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    const revoked = await this.inviteCodesService.revoke(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'invite.revoke',
      entityType: 'invite',
      entityId: revoked.id,
      changes: { active: false },
    });
    return { ok: true };
  }
}
