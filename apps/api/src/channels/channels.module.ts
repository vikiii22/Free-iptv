import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CategoriesModule } from '../categories/categories.module.js';
import { Category, CategorySchema } from '../categories/schemas/category.schema.js';
import { EpgProgram, EpgProgramSchema } from '../epg/schemas/epg-program.schema.js';
import { FavoritesModule } from '../favorites/favorites.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { Source, SourceSchema } from '../sources/schemas/source.schema.js';
import { AdminChannelsController } from './admin-channels.controller.js';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { Channel, ChannelSchema } from './schemas/channel.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Channel.name, schema: ChannelSchema },
      { name: Source.name, schema: SourceSchema },
      { name: Category.name, schema: CategorySchema },
      { name: EpgProgram.name, schema: EpgProgramSchema },
    ]),
    CategoriesModule,
    FavoritesModule,
    PlansModule,
  ],
  controllers: [ChannelsController, AdminChannelsController],
  providers: [ChannelsService],
  exports: [ChannelsService, MongooseModule],
})
export class ChannelsModule {}
