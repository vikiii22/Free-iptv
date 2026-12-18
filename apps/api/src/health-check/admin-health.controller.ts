import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { CheckHealthDto } from './dto/health.dto.js';
import { StreamHealthService } from './stream-health.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/health')
export class AdminHealthController {
  constructor(
    private readonly healthService: StreamHealthService,
    private readonly auditService: AuditService,
  ) {}

  @Post('check')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Resultado de la comprobación de salud de streams' })
  async check(
    @Body() dto: CheckHealthDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ result: unknown }> {
    const result = dto.channelId
      ? await this.healthService.checkChannel(dto.channelId)
      : await this.healthService.checkAllChannels(dto.limit ?? 20);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'health.check',
      entityType: 'health',
      entityId: dto.channelId ?? 'all',
      changes: { channelId: dto.channelId ?? null, limit: dto.limit ?? 20 },
    });
    return { result };
  }
}
