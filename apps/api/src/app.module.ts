import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module.js';
import { AddonsModule } from './addons/addons.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { ChannelsModule } from './channels/channels.module.js';
import { CommonModule } from './common/common.module.js';
import { AppConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EpgModule } from './epg/epg.module.js';
import { FavoritesModule } from './favorites/favorites.module.js';
import { HealthModule } from './health/health.module.js';
import { HealthCheckModule } from './health-check/health-check.module.js';
import { MailModule } from './mail/mail.module.js';
import { PlaybackModule } from './playback/playback.module.js';
import { ProxyModule } from './proxy/proxy.module.js';
import { PublicModule } from './public/public.module.js';
import { SeedModule } from './seed/seed.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SourcesModule } from './sources/sources.module.js';
import { ThemeModule } from './theme/theme.module.js';
import { PersonalDataModule } from './users/personal-data.module.js';
import { VodModule } from './vod/vod.module.js';

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    DatabaseModule,
    PersonalDataModule,
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
      skipIf: () => process.env.THROTTLE_DISABLED === 'true',
    }),
    AuditModule,
    SettingsModule,
    ThemeModule,
    MailModule,
    ScheduleModule.forRoot(),
    CategoriesModule,
    FavoritesModule,
    VodModule,
    AuthModule,
    AdminModule,
    AddonsModule,
    ProxyModule,
    PlaybackModule,
    SourcesModule,
    ChannelsModule,
    EpgModule,
    SeedModule,
    HealthModule,
    HealthCheckModule,
    PublicModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
