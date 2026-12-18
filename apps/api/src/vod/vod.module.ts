import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HeroSlide, HeroSlideSchema } from './schemas/hero-slide.schema.js';
import { HomeRow, HomeRowSchema } from './schemas/home-row.schema.js';
import { MediaItem, MediaItemSchema } from './schemas/media-item.schema.js';
import { PlaybackSession, PlaybackSessionSchema } from './schemas/playback-session.schema.js';
import { TmdbService } from './tmdb.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MediaItem.name, schema: MediaItemSchema },
      { name: HeroSlide.name, schema: HeroSlideSchema },
      { name: HomeRow.name, schema: HomeRowSchema },
      { name: PlaybackSession.name, schema: PlaybackSessionSchema },
    ]),
  ],
  providers: [TmdbService],
  exports: [MongooseModule, TmdbService],
})
export class VodModule {}
