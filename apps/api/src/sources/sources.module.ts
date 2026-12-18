import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CategoriesModule } from '../categories/categories.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { MediaItem, MediaItemSchema } from '../vod/schemas/media-item.schema.js';
import { AdminSourcesController } from './admin-sources.controller.js';
import { Source, SourceSchema } from './schemas/source.schema.js';
import { SourceOperationLock } from './source-operation-lock.service.js';
import { SourcesScheduler } from './sources.scheduler.js';
import { SourcesService } from './sources.service.js';
import { SourcesSyncService } from './sources.sync.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Source.name, schema: SourceSchema },
      { name: Channel.name, schema: ChannelSchema },
      { name: MediaItem.name, schema: MediaItemSchema },
    ]),
    CategoriesModule,
  ],
  controllers: [AdminSourcesController],
  providers: [SourceOperationLock, SourcesService, SourcesSyncService, SourcesScheduler],
  exports: [SourceOperationLock, SourcesService, SourcesSyncService],
})
export class SourcesModule {}
