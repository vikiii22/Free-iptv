import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { ProxyModule } from '../proxy/proxy.module.js';
import { SourcesModule } from '../sources/sources.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { AdminEpgController } from './admin-epg.controller.js';
import { ChannelProgramsController } from './channel-programs.controller.js';
import { EpgController } from './epg.controller.js';
import { EpgScheduler } from './epg.scheduler.js';
import { EpgService } from './epg.service.js';
import { EpgSourceService } from './epg-source.service.js';
import { EpgSyncService } from './epg-sync.service.js';
import { EpgProgram, EpgProgramSchema } from './schemas/epg-program.schema.js';
import { EpgSource, EpgSourceSchema } from './schemas/epg-source.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EpgSource.name, schema: EpgSourceSchema },
      { name: EpgProgram.name, schema: EpgProgramSchema },
      { name: Channel.name, schema: ChannelSchema },
    ]),
    ChannelsModule,
    ProxyModule,
    SourcesModule,
    PlansModule,
  ],
  controllers: [AdminEpgController, EpgController, ChannelProgramsController],
  providers: [EpgSourceService, EpgSyncService, EpgScheduler, EpgService],
  exports: [EpgSourceService, EpgSyncService, EpgService],
})
export class EpgModule {}
