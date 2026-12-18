import { Body, Controller, Get, HttpCode, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import type { DeepPartial } from '../common/deep-merge.js';
import { EncryptionService } from '../common/encryption.service.js';
import type { GlobalSettings } from '../settings/settings.defaults.js';
import { SettingsService } from '../settings/settings.service.js';
import { TmdbService } from '../vod/tmdb.service.js';
import { auditContext } from './audit-context.js';
import {
  AdminSettingsResponseDto,
  GlobalSettingsDto,
  TestTmdbKeyDto,
  TmdbTestResultDto,
  UpdateGlobalSettingsDto,
  UpdateTmdbKeyDto,
} from './dto/admin.dto.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly auditService: AuditService,
    private readonly encryption: EncryptionService,
    private readonly tmdbService: TmdbService,
  ) {}

  private toDto(settings: GlobalSettings): GlobalSettingsDto {
    return {
      registrationMode: settings.registrationMode,
      requireEmailVerification: settings.requireEmailVerification,
      defaultMaxDevices: settings.defaultMaxDevices,
      accessTokenTtlSeconds: settings.accessTokenTtlSeconds,
      refreshTtlDays: settings.refreshTtlDays,
      refreshTtlHoursShort: settings.refreshTtlHoursShort,
      maxLoginAttempts: settings.maxLoginAttempts,
      lockoutMinutes: settings.lockoutMinutes,
      maintenance: { enabled: settings.maintenance.enabled, message: settings.maintenance.message },
      tmdb: { hasTmdbKey: Boolean(settings.tmdb.apiKeyEncrypted) },
      smtp: {
        host: settings.smtp.host,
        port: settings.smtp.port,
        secure: settings.smtp.secure,
        user: settings.smtp.user,
        from: settings.smtp.from,
        hasPassword: Boolean(settings.smtp.passwordEncrypted),
      },
    };
  }

  @Get()
  @ApiOkResponse({ type: AdminSettingsResponseDto })
  async getSettings(): Promise<AdminSettingsResponseDto> {
    return { settings: this.toDto(await this.settingsService.getGlobalFresh()) };
  }

  @Patch()
  @Roles('admin')
  @ApiOkResponse({ type: AdminSettingsResponseDto })
  async updateSettings(
    @Body() dto: UpdateGlobalSettingsDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminSettingsResponseDto> {
    const patch: DeepPartial<GlobalSettings> = {};
    if (dto.registrationMode !== undefined) patch.registrationMode = dto.registrationMode;
    if (dto.requireEmailVerification !== undefined) {
      patch.requireEmailVerification = dto.requireEmailVerification;
    }
    if (dto.defaultMaxDevices !== undefined) patch.defaultMaxDevices = dto.defaultMaxDevices;
    if (dto.accessTokenTtlSeconds !== undefined) patch.accessTokenTtlSeconds = dto.accessTokenTtlSeconds;
    if (dto.refreshTtlDays !== undefined) patch.refreshTtlDays = dto.refreshTtlDays;
    if (dto.refreshTtlHoursShort !== undefined) patch.refreshTtlHoursShort = dto.refreshTtlHoursShort;
    if (dto.maxLoginAttempts !== undefined) patch.maxLoginAttempts = dto.maxLoginAttempts;
    if (dto.lockoutMinutes !== undefined) patch.lockoutMinutes = dto.lockoutMinutes;
    if (dto.maintenance) {
      patch.maintenance = {
        ...(dto.maintenance.enabled !== undefined ? { enabled: dto.maintenance.enabled } : {}),
        ...(dto.maintenance.message !== undefined ? { message: dto.maintenance.message } : {}),
      };
    }
    const updated = await this.settingsService.updateGlobal(patch);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'settings.update',
      entityType: 'settings',
      entityId: 'global',
      changes: { ...dto },
    });
    return { settings: this.toDto(updated) };
  }

  @Put('tmdb')
  @Roles('admin')
  @ApiOkResponse({ type: AdminSettingsResponseDto })
  async updateTmdbKey(
    @Body() dto: UpdateTmdbKeyDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminSettingsResponseDto> {
    const key = dto.apiKey.trim();
    const updated = await this.settingsService.updateGlobal({
      tmdb: { apiKeyEncrypted: key ? this.encryption.encrypt(key) : null },
    });
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'settings.tmdb',
      entityType: 'settings',
      entityId: 'tmdb',
      changes: { configured: Boolean(key) },
    });
    return { settings: this.toDto(updated) };
  }

  @Post('tmdb/test')
  @HttpCode(200)
  @Roles('admin', 'support')
  @ApiOkResponse({ type: TmdbTestResultDto })
  async testTmdbKey(@Body() dto: TestTmdbKeyDto): Promise<TmdbTestResultDto> {
    return this.tmdbService.testConnection(dto.apiKey);
  }
}
