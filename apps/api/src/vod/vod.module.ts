import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { FavoritesModule } from '../favorites/favorites.module.js';
import { ProxyModule } from '../proxy/proxy.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { Source, SourceSchema } from '../sources/schemas/source.schema.js';
import { AdminHomeController } from './admin-home.controller.js';
import { AdminVodController } from './admin-vod.controller.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
import { ParentalController } from './parental.controller.js';
import { ParentalService } from './parental.service.js';
import { PlaybackSessionsController } from './playback-sessions.controller.js';
import { PlaybackSessionsService } from './playback-sessions.service.js';
import { HeroSlide, HeroSlideSchema } from './schemas/hero-slide.schema.js';
import { HomeRow, HomeRowSchema } from './schemas/home-row.schema.js';
import { MediaItem, MediaItemSchema } from './schemas/media-item.schema.js';
import { PlaybackSession, PlaybackSessionSchema } from './schemas/playback-session.schema.js';
import { TmdbService } from './tmdb.service.js';
import { MyListController, VodController } from './vod.controller.js';
import { VodEnrichService, VodPlaybackService } from './vod-playback.service.js';
import { VodService } from './vod.service.js';

@Module({
  imports: [
    AuthModule,
    ChannelsModule,
    FavoritesModule,
    ProxyModule,
    PlansModule,
    MongooseModule.forFeature([
      { name: MediaItem.name, schema: MediaItemSchema },
      { name: Source.name, schema: SourceSchema },
      { name: Channel.name, schema: ChannelSchema },
      { name: PlaybackSession.name, schema: PlaybackSessionSchema },
      { name: HeroSlide.name, schema: HeroSlideSchema },
      { name: HomeRow.name, schema: HomeRowSchema },
    ]),
  ],
  controllers: [
    VodController,
    MyListController,
    ParentalController,
    PlaybackSessionsController,
    AdminVodController,
    HomeController,
    AdminHomeController,
  ],
  providers: [
    TmdbService,
    ParentalService,
    PlaybackSessionsService,
    VodPlaybackService,
    VodEnrichService,
    VodService,
    HomeService,
  ],
  exports: [
    MongooseModule,
    TmdbService,
    ParentalService,
    PlaybackSessionsService,
    VodService,
  ],
})
export class VodModule {}
