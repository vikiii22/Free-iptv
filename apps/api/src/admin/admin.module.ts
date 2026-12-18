import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { VodModule } from '../vod/vod.module.js';
import { AdminAppearanceController } from './admin-appearance.controller.js';
import { AdminInvitesController } from './admin-invites.controller.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { AdminUsersController } from './admin-users.controller.js';

@Module({
  imports: [AuthModule, VodModule],
  controllers: [
    AdminSettingsController,
    AdminAppearanceController,
    AdminInvitesController,
    AdminUsersController,
  ],
})
export class AdminModule {}
