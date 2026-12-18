import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module.js';
import { CommonModule } from './common/common.module.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { PublicModule } from './public/public.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { ThemeModule } from './theme/theme.module.js';

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    DatabaseModule,
    AuditModule,
    SettingsModule,
    ThemeModule,
    HealthModule,
    PublicModule,
  ],
})
export class AppModule {}
