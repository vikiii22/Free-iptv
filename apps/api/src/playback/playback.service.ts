import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model } from 'mongoose';
import { AddonRegistry } from '../addons/addon.registry.js';
import { channelAddonId } from '../addons/library.addon.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ChannelsService } from '../channels/channels.service.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { Types } from 'mongoose';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { ProxyTokenService } from '../proxy/proxy-token.service.js';
import { PlansService } from '../plans/plans.service.js';
import type { PlaybackTicketDto } from './playback.dto.js';

@Injectable()
export class PlaybackService {
  constructor(
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly addonRegistry: AddonRegistry,
    private readonly proxyTokens: ProxyTokenService,
    private readonly plansService: PlansService,
    private readonly channelsService: ChannelsService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  async createChannelTicket(user: AuthUser, channelId: string): Promise<PlaybackTicketDto> {
    if (!isValidObjectId(channelId)) {
      throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    }
    const allowedIds = await this.channelsService.getAllowedSourceIds(user.id);
    if (allowedIds.size === 0) {
      throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    }
    const channel = await this.channelModel
      .findOne({
        _id: channelId,
        isVisible: true,
        available: true,
        'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
      })
      .select('_id name number categoryId')
      .lean()
      .exec();
    if (!channel) {
      throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    }
    const plan = await this.plansService.resolveForUser(user.id);
    if (
      !this.plansService.canAccessChannel(plan, {
        id: String(channel._id),
        categoryId: channel.categoryId ? String(channel.categoryId) : null,
      })
    ) {
      throw new AppException('CHANNEL_UNAVAILABLE', 404, 'El canal no está disponible');
    }

    const resolved = await this.addonRegistry.stream('channel', channelAddonId(channelId), { userId: user.id });
    const playable = resolved.find((item) => typeof item.stream.url === 'string' && item.stream.url.length > 0);
    if (!playable?.stream.url) {
      throw new AppException('CHANNEL_UNAVAILABLE', 409, 'No hay ningún stream disponible para este canal');
    }

    const headers = playable.stream.behaviorHints?.proxyHeaders?.request ?? {};
    const { token, expiresAt } = this.proxyTokens.createToken({
      url: playable.stream.url,
      headers,
      userId: user.id,
      sessionId: user.sessionId,
      channelId,
      ttlSeconds: this.env.streamEntryTokenTtlSeconds,
    });

    return {
      proxyUrl: `${this.env.publicApiUrl}/proxy/stream?t=${encodeURIComponent(token)}`,
      transcodeProxyUrl: `${this.env.publicApiUrl}/proxy/transcode?t=${encodeURIComponent(token)}`,
      expiresAt: expiresAt.toISOString(),
      mode: 'live',
      channel: { id: String(channel._id), name: channel.name, number: channel.number },
    };
  }
}
