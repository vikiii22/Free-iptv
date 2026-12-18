import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PublicUserDto } from '../auth/dto/auth-responses.dto.js';
import { AppException } from '../common/app-exception.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { auditContext } from './audit-context.js';
import { AdminUsersService } from './admin-users.service.js';
import {
  AdminUserDetailDto,
  AdminUserDto,
  AdminUserListDto,
  AdminUsersQueryDto,
  CreateAdminUserDto,
  ResetAdminPasswordResponseDto,
  RevokeSessionsResponseDto,
  UpdateAdminUserDto,
} from './dto/admin-panel.dto.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly usersService: AdminUsersService,
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminUserListDto })
  list(@Query() query: AdminUsersQueryDto): Promise<AdminUserListDto> {
    return this.usersService.list(query);
  }

  @Post()
  @Roles('admin', 'support')
  @ApiCreatedResponse({ type: AdminUserDto })
  async create(
    @Body() dto: CreateAdminUserDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminUserDto> {
    const created = await this.usersService.create(actor, dto);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.create',
      entityType: 'user',
      entityId: created.id,
      changes: { email: created.email, username: created.username, role: created.role, status: created.status },
    });
    return created;
  }

  @Get(':id')
  @ApiOkResponse({ type: AdminUserDetailDto })
  detail(@Param('id') id: string): Promise<AdminUserDetailDto> {
    return this.usersService.detail(id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminUserDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminUserDto> {
    const updated = await this.usersService.update(actor, id, dto);
    const changes: Record<string, unknown> = { ...dto };
    if (dto.password !== undefined) changes.password = '[actualizada]';
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.update',
      entityType: 'user',
      entityId: id,
      changes,
    });
    return updated;
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Usuario eliminado' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.usersService.remove(actor, id);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.delete',
      entityType: 'user',
      entityId: id,
    });
    return { ok: true };
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOkResponse({ type: PublicUserDto, description: 'Usuario aprobado y activado' })
  async approve(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<PublicUserDto> {
    const current = await this.usersService.detail(id);
    if (current.role === 'admin' && actor.role !== 'admin') {
      throw new AppException('FORBIDDEN', 403, 'Soporte no puede aprobar cuentas de administrador');
    }
    if (current.status !== 'pending_approval' && current.status !== 'pending_verification') {
      throw new AppException('USER_NOT_PENDING', 409, 'El usuario no está pendiente de aprobación');
    }
    const updated = await this.usersService.update(actor, id, { status: 'active' });
    await this.usersService.verifyEmail(actor, id);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.approve',
      entityType: 'user',
      entityId: id,
      changes: { status: updated.status },
    });
    const dto = await this.authService.getMe(id);
    return { ...dto, planId: updated.planId };
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @ApiOkResponse({ type: ResetAdminPasswordResponseDto })
  async resetPassword(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<ResetAdminPasswordResponseDto> {
    const result = await this.usersService.resetPassword(actor, id);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.reset_password',
      entityType: 'user',
      entityId: id,
    });
    return result;
  }

  @Post(':id/verify-email')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminUserDto })
  async verifyEmail(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminUserDto> {
    const result = await this.usersService.verifyEmail(actor, id);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.verify_email',
      entityType: 'user',
      entityId: id,
    });
    return result;
  }

  @Post(':id/force-password-change')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminUserDto })
  async forcePasswordChange(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminUserDto> {
    const result = await this.usersService.forcePasswordChange(actor, id);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.force_password_change',
      entityType: 'user',
      entityId: id,
    });
    return result;
  }

  @Post(':id/revoke-sessions')
  @HttpCode(200)
  @ApiOkResponse({ type: RevokeSessionsResponseDto })
  async revokeSessions(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<RevokeSessionsResponseDto> {
    const result = await this.usersService.revokeSessions(actor, id);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.revoke_sessions',
      entityType: 'user',
      entityId: id,
      changes: { revoked: result.revoked },
    });
    return result;
  }


}
