import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AddonsModule } from '../addons/addons.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { ProxyModule } from '../proxy/proxy.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { PlaybackController } from './playback.controller.js';
import { PlaybackService } from './playback.service.js';

@Module({
  imports: [
    AddonsModule,
    ChannelsModule,
    ProxyModule,
    PlansModule,
    MongooseModule.forFeature([{ name: Channel.name, schema: ChannelSchema }]),
  ],
  controllers: [PlaybackController],
  providers: [PlaybackService],
  exports: [PlaybackService],
})
export class PlaybackModule {}
