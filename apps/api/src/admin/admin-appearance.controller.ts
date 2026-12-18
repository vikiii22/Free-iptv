import { Body, Controller, Delete, Get, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { ThemeService } from '../theme/theme.service.js';
import { auditContext } from './audit-context.js';
import {
  AdminAppearanceResponseDto,
  AppearanceResponseDto,
  UpdateAppearanceDto,
} from './dto/admin.dto.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/appearance')
export class AdminAppearanceController {
  constructor(
    private readonly themeService: ThemeService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminAppearanceResponseDto })
  async getAppearance(): Promise<AdminAppearanceResponseDto> {
    const [theme, override, defaults] = await Promise.all([
      this.themeService.getEffectiveTheme(),
      this.themeService.getOverride(),
      Promise.resolve(this.themeService.getDefaultTheme()),
    ]);
    return { theme, override: (override as Record<string, unknown> | null) ?? null, defaults };
  }

  @Put()
  @Roles('admin')
  @ApiOkResponse({ type: AppearanceResponseDto })
  async updateAppearance(
    @Body() dto: UpdateAppearanceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AppearanceResponseDto> {
    const theme = await this.themeService.setOverride(dto.override);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'appearance.update',
      entityType: 'theme',
      entityId: 'default',
      changes: { override: dto.override },
    });
    return { theme };
  }

  @Delete()
  @Roles('admin')
  @ApiOkResponse({ type: AppearanceResponseDto })
  async resetAppearance(
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AppearanceResponseDto> {
    const theme = await this.themeService.resetOverride();
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'appearance.reset',
      entityType: 'theme',
      entityId: 'default',
      changes: { reset: true },
    });
    return { theme };
  }
}
