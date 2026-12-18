import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { InviteCode, InviteCodeSchema } from '../auth/schemas/invite-code.schema.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { EpgModule } from '../epg/epg.module.js';
import { EpgSource, EpgSourceSchema } from '../epg/schemas/epg-source.schema.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { Source, SourceSchema } from '../sources/schemas/source.schema.js';
import { SourcesModule } from '../sources/sources.module.js';
import { MediaItem, MediaItemSchema } from '../vod/schemas/media-item.schema.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [
    AuthModule,
    SourcesModule,
    EpgModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: InviteCode.name, schema: InviteCodeSchema },
      { name: Source.name, schema: SourceSchema },
      { name: EpgSource.name, schema: EpgSourceSchema },
      { name: MediaItem.name, schema: MediaItemSchema },
      { name: Channel.name, schema: ChannelSchema },
    ]),
  ],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
