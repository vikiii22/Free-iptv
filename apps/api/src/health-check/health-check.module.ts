import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { AdminHealthController } from './admin-health.controller.js';
import { StreamHealthScheduler } from './stream-health.scheduler.js';
import { StreamHealthService } from './stream-health.service.js';

@Module({
  imports: [
    ChannelsModule,
    MongooseModule.forFeature([{ name: Channel.name, schema: ChannelSchema }]),
  ],
  controllers: [AdminHealthController],
  providers: [StreamHealthService, StreamHealthScheduler],
  exports: [StreamHealthService],
})
export class HealthCheckModule {}
