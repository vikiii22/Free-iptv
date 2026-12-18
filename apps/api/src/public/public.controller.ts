import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { BootstrapResponse } from '@josetev/contracts';
import { Public } from '../common/decorators.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { SettingsService } from '../settings/settings.service.js';
import { ThemeService } from '../theme/theme.service.js';

@Public()
@ApiTags('public')
@Controller('public')
export class PublicController {
  constructor(
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly themeService: ThemeService,
    private readonly settingsService: SettingsService,
  ) {}

  @Get('bootstrap')
  @ApiOkResponse({ description: 'Tema efectivo, versión, modo de registro y features públicas' })
  async bootstrap(): Promise<BootstrapResponse> {
    const [theme, settings] = await Promise.all([
      this.themeService.getEffectiveTheme(),
      this.settingsService.getGlobal(),
    ]);
    const mode = settings.registrationMode;
    return {
      app: {
        name: theme.brand.name,
        version: this.env.appVersion,
        apiVersion: 'v1',
      },
      theme,
      registration: {
        mode,
        requiresEmailVerification: settings.requireEmailVerification,
        requiresInvite: mode === 'invite',
        requiresApproval: mode === 'approval',
      },
      maintenance: { enabled: settings.maintenance.enabled, message: settings.maintenance.message },
      locales: ['es', 'en'],
      features: { ...this.env.features },
    };
  }
}
