import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLog, AuditLogSchema } from '../audit/audit.schema.js';
import { AuthModule } from '../auth/auth.module.js';
import { Session, SessionSchema } from '../auth/schemas/session.schema.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { Category, CategorySchema } from '../categories/schemas/category.schema.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { EpgSource, EpgSourceSchema } from '../epg/schemas/epg-source.schema.js';
import { Favorite, FavoriteSchema } from '../favorites/schemas/favorite.schema.js';
import { EmailOutbox, EmailOutboxSchema } from '../mail/email-outbox.schema.js';
import { PlansModule } from '../plans/plans.module.js';
import { Source, SourceSchema } from '../sources/schemas/source.schema.js';
import { MediaItem, MediaItemSchema } from '../vod/schemas/media-item.schema.js';
import { PlaybackSession, PlaybackSessionSchema } from '../vod/schemas/playback-session.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import { VodModule } from '../vod/vod.module.js';
import { AdminAppearanceController } from './admin-appearance.controller.js';
import { AdminAuditController } from './admin-audit.controller.js';
import { AdminCategoriesController } from './admin-categories.controller.js';
import { AdminDashboardController } from './admin-dashboard.controller.js';
import { AdminInvitesController } from './admin-invites.controller.js';
import { AdminOutboxController } from './admin-outbox.controller.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';

@Module({
  imports: [
    AuthModule,
    VodModule,
    PlansModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: Category.name, schema: CategorySchema },
      { name: Channel.name, schema: ChannelSchema },
      { name: Source.name, schema: SourceSchema },
      { name: EpgSource.name, schema: EpgSourceSchema },
      { name: Favorite.name, schema: FavoriteSchema },
      { name: EmailOutbox.name, schema: EmailOutboxSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: MediaItem.name, schema: MediaItemSchema },
      { name: PlaybackSession.name, schema: PlaybackSessionSchema },
    ]),
  ],
  controllers: [
    AdminSettingsController,
    AdminAppearanceController,
    AdminInvitesController,
    AdminUsersController,
    AdminCategoriesController,
    AdminAuditController,
    AdminOutboxController,
    AdminDashboardController,
  ],
  providers: [AdminUsersService],
})
export class AdminModule {}
