import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { ProxyModule } from '../proxy/proxy.module.js';
import { AddonRegistry } from './addon.registry.js';
import { AddonsController } from './addons.controller.js';
import { AdminAddonsController } from './admin-addons.controller.js';
import { ExternalAddonsService } from './external-addons.service.js';
import { LibraryAddon } from './library.addon.js';
import { AddonRecord, AddonRecordSchema } from './schemas/addon.schema.js';

@Module({
  imports: [
    ChannelsModule,
    ProxyModule,
    MongooseModule.forFeature([
      { name: Channel.name, schema: ChannelSchema },
      { name: AddonRecord.name, schema: AddonRecordSchema },
    ]),
  ],
  controllers: [AddonsController, AdminAddonsController],
  providers: [LibraryAddon, AddonRegistry, ExternalAddonsService],
  exports: [AddonRegistry, LibraryAddon, ExternalAddonsService],
})
export class AddonsModule {}
