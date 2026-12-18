import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { CreatePlanDto, PlanDto, PlanListDto, UpdatePlanDto } from './dto/plan.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/plans')
export class AdminPlansController {
  constructor(
    private readonly plansService: PlansService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PlanListDto })
  async list(): Promise<PlanListDto> {
    return { items: await this.plansService.list() };
  }

  @Post()
  @Roles('admin')
  @ApiCreatedResponse({ type: PlanDto })
  async create(
    @Body() dto: CreatePlanDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<PlanDto> {
    const created = await this.plansService.create(dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'plan.create',
      entityType: 'plan',
      entityId: created.id,
      changes: { name: created.name, maxDevices: created.maxDevices, allowCatchup: created.allowCatchup },
    });
    return created;
  }

  @Patch(':id')
  @Roles('admin')
  @ApiOkResponse({ type: PlanDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePlanDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<PlanDto> {
    const updated = await this.plansService.update(id, dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'plan.update',
      entityType: 'plan',
      entityId: id,
      changes: { ...dto },
    });
    return updated;
  }

  @Delete(':id')
  @Roles('admin')
  @ApiOkResponse({ description: 'Plan eliminado' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.plansService.remove(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'plan.delete',
      entityType: 'plan',
      entityId: id,
    });
    return { ok: true };
  }
}
