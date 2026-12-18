import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AdminAppearanceController } from './admin-appearance.controller.js';
import { AdminInvitesController } from './admin-invites.controller.js';
import { AdminSettingsController } from './admin-settings.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [AdminSettingsController, AdminAppearanceController, AdminInvitesController],
})
export class AdminModule {}
