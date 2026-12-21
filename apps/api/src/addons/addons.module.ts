import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChannelsModule } from '../channels/channels.module.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { FavoritesModule } from '../favorites/favorites.module.js';
import { ProxyModule } from '../proxy/proxy.module.js';
import { AddonRegistry } from './addon.registry.js';
import { AddonsController } from './addons.controller.js';
import { AdminAddonsController } from './admin-addons.controller.js';
import { MeAddonsController } from './me-addons.controller.js';
import { ExternalAddonsService } from './external-addons.service.js';
import { LibraryAddon } from './library.addon.js';
import { TorrentStreamService } from './torrent-stream.service.js';
import { AddonRecord, AddonRecordSchema } from './schemas/addon.schema.js';

@Module({
  imports: [
    ChannelsModule,
    FavoritesModule,
    ProxyModule,
    MongooseModule.forFeature([
      { name: Channel.name, schema: ChannelSchema },
      { name: AddonRecord.name, schema: AddonRecordSchema },
    ]),
  ],
  controllers: [AddonsController, AdminAddonsController, MeAddonsController],
  providers: [LibraryAddon, AddonRegistry, TorrentStreamService, ExternalAddonsService],
  exports: [AddonRegistry, LibraryAddon, ExternalAddonsService],
})
export class AddonsModule {}
