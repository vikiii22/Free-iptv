import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Session, SessionSchema } from '../auth/schemas/session.schema.js';
import { User, UserSchema } from '../auth/schemas/user.schema.js';
import { Channel, ChannelSchema } from '../channels/schemas/channel.schema.js';
import { MediaItem, MediaItemSchema } from '../vod/schemas/media-item.schema.js';
import { ProxyController } from './proxy.controller.js';
import { ProxyTokenService } from './proxy-token.service.js';
import { ProxyService } from './proxy.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: User.name, schema: UserSchema },
      { name: Channel.name, schema: ChannelSchema },
      { name: MediaItem.name, schema: MediaItemSchema },
    ]),
  ],
  controllers: [ProxyController],
  providers: [ProxyTokenService, ProxyService],
  exports: [ProxyTokenService, ProxyService],
})
export class ProxyModule {}
