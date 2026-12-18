import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { AddonRegistry } from './addon.registry.js';
import { LibraryAddon } from './library.addon.js';

@Module({
  imports: [
    ChannelsModule,
    MongooseModule.forFeature([{ name: Channel.name, schema: ChannelSchema }]),
  ],
  providers: [LibraryAddon, AddonRegistry],
  exports: [AddonRegistry, LibraryAddon],
})
export class AddonsModule {}
