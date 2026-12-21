import { Injectable } from '@nestjs/common';
import { ChannelsService } from '../channels/channels.service.js';
import { AppException } from '../common/app-exception.js';
import type { Addon, AddonContext, AddonManifest, AddonMeta, AddonMetaPreview, AddonStream } from './addon.types.js';

export const LIBRARY_ADDON_ID = 'org.josetev.library';
export const LIBRARY_ID_PREFIX = 'josetev:';

export function channelAddonId(channelId: string): string {
  return `${LIBRARY_ID_PREFIX}channel:${channelId}`;
}

/**
 * Addon interno que expone la biblioteca de JoseteV (canales M3U, y en fases
 * posteriores VOD) implementando la misma interfaz que los addons externos.
 */
@Injectable()
export class LibraryAddon implements Addon {
  readonly manifest: AddonManifest = {
    id: LIBRARY_ADDON_ID,
    version: '1.0.0',
    name: 'Biblioteca JoseteV',
    description: 'Canales en directo y contenido propio gestionado por JoseteV',
    resources: [
      { name: 'catalog', types: ['channel'], idPrefixes: [LIBRARY_ID_PREFIX] },
      { name: 'meta', types: ['channel'], idPrefixes: [LIBRARY_ID_PREFIX] },
      { name: 'stream', types: ['channel'], idPrefixes: [LIBRARY_ID_PREFIX] },
    ],
    types: ['channel'],
    catalogs: [{ type: 'channel', id: 'live', name: 'Canales en directo' }],
    idPrefixes: [LIBRARY_ID_PREFIX],
  };

  constructor(private readonly channelsService: ChannelsService) {}

  private channelId(id: string): string | null {
    if (!id.startsWith(`${LIBRARY_ID_PREFIX}channel:`)) return null;
    return id.slice(`${LIBRARY_ID_PREFIX}channel:`.length);
  }

  async catalog(
    type: string,
    _id: string,
    extra: Record<string, string> = {},
    context?: AddonContext,
  ): Promise<{ metas: AddonMetaPreview[] }> {
    if (type !== 'channel') return { metas: [] };
    const channels = await this.channelsService.getAccessibleChannels(context?.userId, {
      available: true,
      isVisible: true,
      search: extra.search,
    });
    return {
      metas: channels.slice(0, 200).map((channel) => ({
        id: channelAddonId(String(channel._id)),
        type: 'channel',
        name: String(channel.name ?? ''),
        poster: channel.logo ?? undefined,
        description: `Canal ${Number(channel.number) || 0}`,
      })),
    };
  }

  async meta(type: string, id: string, context?: AddonContext): Promise<{ meta: AddonMeta }> {
    const channelId = type === 'channel' ? this.channelId(id) : null;
    if (!channelId) throw new AppException('ADDON_META_NOT_FOUND', 404, 'Elemento no encontrado en la biblioteca');
    const channel = await this.channelsService.findChannelForUser(context?.userId, channelId, {
      isVisible: true,
    });
    if (!channel) throw new AppException('ADDON_META_NOT_FOUND', 404, 'Elemento no encontrado en la biblioteca');
    return {
      meta: {
        id: channelAddonId(String(channel._id)),
        type: 'channel',
        name: String(channel.name ?? ''),
        poster: channel.logo ?? undefined,
        description: `Canal ${Number(channel.number) || 0} · ${channel.groupTitle || 'Sin categoría'}`,
      },
    };
  }

  async stream(type: string, id: string, context?: AddonContext): Promise<{ streams: AddonStream[] }> {
    if (type !== 'channel') return { streams: [] };
    const channelId = this.channelId(id);
    if (!channelId) return { streams: [] };
    const playable = await this.channelsService.getPlayableStream(channelId, context?.userId);
    if (!playable) return { streams: [] };
    return {
      streams: [
        {
          name: 'Directo',
          title: playable.channelName,
          url: playable.url,
          behaviorHints: {
            notWebReady: true,
            proxyHeaders: { request: playable.headers },
          },
        },
      ],
    };
  }
}
