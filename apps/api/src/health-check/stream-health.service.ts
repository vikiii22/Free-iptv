import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { ChannelsService } from '../channels/channels.service.js';
import { getOffersByPriority } from '../channels/channel-offers.js';
import { Channel, type ChannelOffer } from '../channels/schemas/channel.schema.js';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { safeFetch } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import type { ChannelHealthDto } from '../sources/dto/source.dto.js';

const PROBE_TIMEOUT_MS = 8000;
const PROBE_RETRIES = 1;
const PROBE_DELAY_MS = 500;
const MAX_OFFERS_TO_TEST = 3;
const CONCURRENCY = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  error: string | null;
}

interface ChannelForHealth {
  _id: unknown;
  offers?: ChannelOffer[];
  health?: {
    status: 'unknown' | 'online' | 'offline';
    lastCheckedAt: Date | null;
    lastError: string | null;
    latencyMs: number | null;
    consecutiveFailures: number;
  };
}

@Injectable()
export class StreamHealthService {
  constructor(
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly channelsService: ChannelsService,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private async probeOnce(url: string, headers: Record<string, string>): Promise<ProbeResult> {
    const started = Date.now();
    try {
      const response = await safeFetch(
        url,
        {
          method: 'GET',
          headers: { ...headers, Range: 'bytes=0-1023' },
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        },
        { allowPrivate: this.env.allowPrivateUpstreams },
      );
      void response.body?.cancel().catch(() => undefined);
      if (response.status >= 200 && response.status < 400) {
        return { ok: true, latencyMs: Date.now() - started, error: null };
      }
      return { ok: false, latencyMs: 0, error: `HTTP ${response.status}` };
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      return {
        ok: false,
        latencyMs: 0,
        error: name === 'TimeoutError' || name === 'AbortError' ? 'Tiempo de espera agotado' : 'Error de red',
      };
    }
  }

  private async probeWithRetries(url: string, headers: Record<string, string>): Promise<ProbeResult> {
    let last: ProbeResult = { ok: false, latencyMs: 0, error: 'Error de red' };
    for (let attempt = 0; attempt <= PROBE_RETRIES; attempt += 1) {
      last = await this.probeOnce(url, headers);
      if (last.ok) return last;
      if (attempt < PROBE_RETRIES) await sleep(PROBE_DELAY_MS);
    }
    return last;
  }

  private decryptOffer(offer: ChannelOffer): { url: string; headers: Record<string, string> } | null {
    try {
      const url = this.encryption.decrypt(offer.streamUrlEncrypted);
      let headers: Record<string, string> = {};
      if (offer.headersEncrypted) {
        const parsed: unknown = JSON.parse(this.encryption.decrypt(offer.headersEncrypted));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          headers = Object.fromEntries(
            Object.entries(parsed as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          );
        }
      }
      return { url, headers };
    } catch {
      return null;
    }
  }

  async checkChannel(channelId: string): Promise<ChannelHealthDto & { channelId: string }> {
    if (!isValidObjectId(channelId)) {
      throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    }
    const channel = (await this.channelModel.findById(channelId).exec()) as unknown as ChannelForHealth | null;
    if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');

    const previous = channel.health ?? {
      status: 'unknown' as const,
      lastCheckedAt: null,
      lastError: null,
      latencyMs: null,
      consecutiveFailures: 0,
    };
    const sourceMap = await this.channelsService.getSourceInfoMap();
    const orderedOffers = getOffersByPriority(channel.offers ?? [], sourceMap).slice(0, MAX_OFFERS_TO_TEST);

    let success: ProbeResult | null = null;
    let lastError: string | null = null;
    const tested: Array<{ sourceId: ChannelOffer['sourceId']; healthy: boolean }> = [];
    for (const offer of orderedOffers) {
      const resolved = this.decryptOffer(offer);
      if (!resolved) {
        tested.push({ sourceId: offer.sourceId, healthy: false });
        lastError = 'No se pudo descifrar la oferta';
        continue;
      }
      const result = await this.probeWithRetries(resolved.url, resolved.headers);
      tested.push({ sourceId: offer.sourceId, healthy: result.ok });
      if (result.ok) {
        success = result;
        break;
      }
      lastError = result.error;
    }

    const checkedAt = new Date();
    const hasOffers = orderedOffers.length > 0;
    const health = {
      status: success ? ('online' as const) : hasOffers ? ('offline' as const) : ('unknown' as const),
      lastCheckedAt: checkedAt,
      lastError: success ? null : hasOffers ? lastError ?? 'Sin respuesta' : null,
      latencyMs: success ? success.latencyMs : null,
      consecutiveFailures: success || !hasOffers ? 0 : (previous.consecutiveFailures ?? 0) + 1,
    };

    // Se actualiza SOLO la salud de las ofertas probadas (no se reemplaza el array offers,
    // que puede haber cambiado por un sync durante los probes) y la salud del canal.
    const channelOid = new Types.ObjectId(channelId);
    for (const item of tested) {
      await this.channelModel
        .updateOne(
          { _id: channelOid, 'offers.sourceId': item.sourceId },
          { $set: { 'offers.$.healthy': item.healthy } },
        )
        .exec();
    }
    await this.channelModel.updateOne({ _id: channelOid }, { $set: { health } }).exec();

    return {
      channelId,
      status: health.status,
      lastCheckedAt: health.lastCheckedAt.toISOString(),
      lastError: health.lastError,
      latencyMs: health.latencyMs,
      consecutiveFailures: health.consecutiveFailures,
    };
  }

  async checkAllChannels(limit = 20): Promise<{
    checked: number;
    online: number;
    offline: number;
    unknown: number;
  }> {
    const safeLimit = Math.min(Math.max(1, limit), 200);
    const channels = await this.channelModel
      .find({ available: true })
      .sort({ 'health.lastCheckedAt': 1, number: 1 })
      .limit(safeLimit)
      .select('_id')
      .lean()
      .exec();
    const summary = { checked: 0, online: 0, offline: 0, unknown: 0 };
    for (let index = 0; index < channels.length; index += CONCURRENCY) {
      const batch = channels.slice(index, index + CONCURRENCY);
      const results = await Promise.all(
        batch.map((channel) =>
          this.checkChannel(String(channel._id)).catch(() => ({
            status: 'unknown' as const,
          })),
        ),
      );
      for (const result of results) {
        summary.checked += 1;
        summary[result.status] += 1;
      }
    }
    return summary;
  }
}
