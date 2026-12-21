import { gunzipSync } from 'node:zlib';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { Channel } from '../channels/schemas/channel.schema.js';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { BodyTooLargeError, readResponseBuffer } from '../common/http-body.js';
import { safeFetch } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { normalizeName } from '../sources/m3u/m3u.classifier.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import { deriveXtreamEpgUrl } from '../sources/xtream-url.js';
import { computeNextSyncAt } from '../sources/source-cron.js';
import { SourceOperationLock } from '../sources/source-operation-lock.service.js';
import { buildDemoXmltv } from './demo-xmltv.js';
import { EpgProgram } from './schemas/epg-program.schema.js';
import { EpgSource, emptyEpgStats, type EpgSyncStats } from './schemas/epg-source.schema.js';
import { parseXmltv } from './xmltv/xmltv.parser.js';

const MAX_XMLTV_BYTES = 30 * 1024 * 1024;
const MAX_XMLTV_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;
const PAST_WINDOW_DAYS = 30;
const FUTURE_WINDOW_DAYS = 21;

interface ChannelLink {
  id: string;
  name: string;
  epgId: string | null;
}

export interface PersonalSourceEpgRef {
  _id: Types.ObjectId;
  name: string;
  ownerId: Types.ObjectId;
  type: string;
  urlEncrypted: string | null;
  enabled: boolean;
  syncCron: string;
}

@Injectable()
export class EpgSyncService {
  private readonly logger = new Logger(EpgSyncService.name);

  constructor(
    @InjectModel(EpgSource.name) private readonly sourceModel: Model<EpgSource>,
    @InjectModel(EpgProgram.name) private readonly programModel: Model<EpgProgram>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly sourceLock: SourceOperationLock,
    private readonly personalData: PersonalDataService,
  ) {}

  private async readXml(source: EpgSource & { _id: unknown }, now: Date): Promise<string> {
    if (source.type === 'demo') {
      const channels = await this.channelModel
        .find({ available: true, isVisible: true, epgId: { $ne: null } })
        .sort({ number: 1 })
        .select('name epgId')
        .lean()
        .exec();
      return buildDemoXmltv(
        channels
          .filter((channel): channel is typeof channel & { epgId: string } => typeof channel.epgId === 'string')
          .map((channel) => ({ epgId: channel.epgId, name: channel.name })),
        now,
      );
    }
    if (!source.urlEncrypted) throw new Error('La fuente EPG no tiene URL configurada');
    const url = this.encryption.decrypt(source.urlEncrypted);
    let response: Response;
    try {
      response = await safeFetch(
        url,
        {
          method: 'GET',
          signal: AbortSignal.timeout(20_000),
          headers: { 'user-agent': 'JoseteV/0.1 (+XMLTV sync)', accept: 'application/xml,text/xml,*/*' },
        },
        { allowPrivate: this.env.allowPrivateUpstreams },
      );
    } catch {
      throw new Error('No se pudo descargar el XMLTV (tiempo de espera o error de red)');
    }
    if (!response.ok) throw new Error(`El servidor XMLTV respondió HTTP ${response.status}`);
    let buffer: Buffer;
    try {
      buffer = await readResponseBuffer(response, MAX_XMLTV_BYTES);
    } catch (error) {
      if (error instanceof BodyTooLargeError) throw new Error('El XMLTV supera los 30 MB permitidos');
      throw error;
    }
    const isGzip = buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
    if (!isGzip) return buffer.toString('utf8');
    try {
      return gunzipSync(buffer, { maxOutputLength: MAX_XMLTV_UNCOMPRESSED_BYTES }).toString('utf8');
    } catch (error) {
      if (error instanceof Error && /larger than|maxOutputLength|buffer/i.test(error.message)) {
        throw new Error('El XMLTV descomprimido supera el tamaño máximo permitido');
      }
      throw new Error('No se pudo descomprimir el XMLTV gzip');
    }
  }

  async setLinkedSourceState(
    linkedSourceId: string,
    state: { enabled: boolean; syncCron?: string },
  ): Promise<void> {
    if (!isValidObjectId(linkedSourceId)) return;
    const update: Record<string, unknown> = { enabled: state.enabled };
    if (state.syncCron) {
      update.syncCron = state.syncCron;
      try {
        update.nextSyncAt = computeNextSyncAt(state.syncCron);
      } catch {
        // Cron inválido: se conserva el nextSyncAt actual.
      }
    }
    await this.sourceModel
      .updateOne({ linkedSourceId: new Types.ObjectId(linkedSourceId) }, { $set: update })
      .exec();
  }

  async removePersonalSource(linkedSourceId: string): Promise<void> {
    if (!isValidObjectId(linkedSourceId)) return;
    const sources = await this.sourceModel
      .find({ linkedSourceId: new Types.ObjectId(linkedSourceId) })
      .select('_id')
      .lean()
      .exec();
    for (const source of sources) {
      const id = String(source._id);
      await this.sourceLock.runExclusive(id, async () => {
        await this.programModel.deleteMany({ sourceId: source._id }).exec();
        await this.sourceModel.deleteOne({ _id: source._id }).exec();
      });
    }
  }

  /**
   * Crea/actualiza la fuente EPG personal derivada de una lista M3U Xtream y la sincroniza.
   * Si la fuente no es Xtream o no está habilitada, retira la EPG personal anterior.
   */
  async syncPersonalSource(source: PersonalSourceEpgRef): Promise<EpgSyncStats | null> {
    const epgUrl =
      source.type === 'url' && source.urlEncrypted
        ? deriveXtreamEpgUrl(this.encryption.decrypt(source.urlEncrypted))
        : null;
    if (!epgUrl) {
      await this.removePersonalSource(String(source._id));
      return null;
    }
    const now = new Date();
    const name = `Personal · ${source.name} · ${String(source._id).slice(-6)}`;
    const nextSyncAt = computeNextSyncAt(source.syncCron, now);
    let epgSourceId = '';
    const existing = await this.sourceModel
      .findOne({ linkedSourceId: source._id })
      .select('_id')
      .lean()
      .exec();
    if (existing) {
      epgSourceId = String(existing._id);
      await this.sourceModel
        .updateOne(
          { _id: existing._id },
          {
            $set: {
              name,
              urlEncrypted: this.encryption.encrypt(epgUrl),
              ownerId: source.ownerId,
              enabled: source.enabled,
              syncCron: source.syncCron,
              nextSyncAt,
            },
          },
        )
        .exec();
    } else {
      const created = await this.sourceModel.create({
        name,
        type: 'url',
        urlEncrypted: this.encryption.encrypt(epgUrl),
        enabled: source.enabled,
        syncCron: source.syncCron,
        nextSyncAt,
        lastSyncStatus: 'never',
        lastSyncError: null,
        lastSyncStats: emptyEpgStats(),
        createdBy: source.ownerId,
        ownerId: source.ownerId,
        linkedSourceId: source._id,
      });
      epgSourceId = String(created._id);
    }
    if (!source.enabled) return null;
    return this.syncSource(epgSourceId);
  }

  async syncSource(sourceId: string): Promise<EpgSyncStats> {
    if (!isValidObjectId(sourceId)) throw new AppException('EPG_SOURCE_NOT_FOUND', 404, 'Fuente EPG no encontrada');
    if (this.sourceLock.isSyncRunning(sourceId)) {
      throw new AppException('EPG_SYNC_IN_PROGRESS', 409, 'La fuente EPG ya se está sincronizando');
    }
    this.sourceLock.beginSync(sourceId);
    try {
      return await this.sourceLock.runExclusive(sourceId, async () => {
      const source = await this.sourceModel.findById(sourceId).exec();
      if (!source) throw new AppException('EPG_SOURCE_NOT_FOUND', 404, 'Fuente EPG no encontrada');
      const sourceOid = source._id as Types.ObjectId;
      const now = new Date();
      const stats = emptyEpgStats();

      try {
        const xml = await this.readXml(source.toObject() as EpgSource & { _id: unknown }, now);
        const parsed = parseXmltv(xml);
        stats.errors = parsed.errors.length;
        if (parsed.channels.length === 0 && parsed.programmes.length === 0) {
          throw new Error(parsed.errors[0] ?? 'El XMLTV no contiene canales ni programas');
        }

        const from = new Date(now.getTime() - PAST_WINDOW_DAYS * 86_400_000);
        const to = new Date(now.getTime() + FUTURE_WINDOW_DAYS * 86_400_000);
        const inWindow = parsed.programmes.filter(
          (programme) => programme.startAt >= from && programme.startAt <= to,
        );
        stats.channels = parsed.channels.length;

        // Cada sync reemplaza por completo los programas de esta fuente dentro de su ventana:
        // así se purgan los que salen de la ventana y los de canales desaparecidos del XMLTV.
        await this.programModel.deleteMany({ sourceId: sourceOid }).exec();
        if (inWindow.length > 0) {
          await this.programModel.insertMany(
            inWindow.map((programme) => ({
              sourceId: sourceOid,
              channelTvgId: programme.channelId,
              title: programme.title,
              description: programme.description,
              category: programme.category,
              icon: programme.icon,
              rating: programme.rating,
              startAt: programme.startAt,
              endAt: programme.endAt,
            })),
            { ordered: false },
          );
        }
        stats.programmes = inWindow.length;

        // Vinculación automática: nunca se pisa un epgId existente (mapeo manual o sync anterior).
        // Las EPG personales solo pueden vincular canales de la fuente M3U del mismo dueño.
        if (source.linkedSourceId && source.ownerId) {
          const linkedSourceId = String(source.linkedSourceId);
          const userId = String(source.ownerId);
          stats.linked = await this.personalData.mutatePersonal(userId, (personal) => {
            const channels = personal.channels
              .filter((channel) =>
                (channel.offers ?? []).some(
                  (offer: { sourceId?: unknown }) => String(offer.sourceId) === linkedSourceId,
                ),
              )
              .map((channel) => ({
                ref: channel,
                id: String(channel._id),
                name: String(channel.name ?? ''),
                epgId: (channel.epgId as string | null) ?? null,
              }));
            const byEpgId = new Map<string, (typeof channels)[number]>();
            for (const channel of channels) {
              if (channel.epgId) byEpgId.set(channel.epgId, channel);
            }
            let linked = 0;
            for (const xmlChannel of parsed.channels) {
              if (byEpgId.has(xmlChannel.id)) {
                linked += 1;
                continue;
              }
              if (!xmlChannel.displayName) continue;
              const normalized = normalizeName(xmlChannel.displayName);
              const candidates = channels.filter(
                (channel) => !channel.epgId && normalizeName(channel.name) === normalized,
              );
              if (candidates.length !== 1) continue;
              const candidate = candidates[0]!;
              candidate.ref.epgId = xmlChannel.id;
              candidate.epgId = xmlChannel.id;
              candidate.ref.updatedAt = now;
              byEpgId.set(xmlChannel.id, candidate);
              linked += 1;
            }
            return linked;
          });
        } else {
          const channelFilter: Record<string, unknown> = source.linkedSourceId
            ? { 'offers.sourceId': source.linkedSourceId }
            : {};
          const channels = (await this.channelModel
            .find(channelFilter)
            .select('_id name epgId')
            .lean()
            .exec()) as unknown as Array<ChannelLink & { _id: unknown }>;
          const byEpgId = new Map<string, ChannelLink & { _id: unknown }>();
          for (const channel of channels) {
            if (channel.epgId) byEpgId.set(channel.epgId, channel);
          }
          let linked = 0;
          for (const xmlChannel of parsed.channels) {
            if (byEpgId.has(xmlChannel.id)) {
              linked += 1;
              continue;
            }
            if (!xmlChannel.displayName) continue;
            const normalized = normalizeName(xmlChannel.displayName);
            const candidates = channels.filter(
              (channel) => !channel.epgId && normalizeName(channel.name) === normalized,
            );
            if (candidates.length !== 1) continue;
            const candidate = candidates[0]!;
            await this.channelModel
              .updateOne({ _id: candidate._id, epgId: null }, { $set: { epgId: xmlChannel.id } })
              .exec();
            candidate.epgId = xmlChannel.id;
            byEpgId.set(xmlChannel.id, candidate);
            linked += 1;
          }
          stats.linked = linked;
        }

        const nextSyncAt = computeNextSyncAt(source.syncCron, now);
        await this.sourceModel
          .updateOne(
            { _id: sourceOid },
            {
              $set: {
                lastSyncStatus: 'ok',
                lastSyncError: null,
                lastSyncAt: now,
                nextSyncAt,
                lastSyncStats: stats,
              },
            },
          )
          .exec();
        return stats;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error desconocido';
        this.logger.warn(`Sync EPG fallido para ${source.name}: ${message}`);
        await this.sourceModel
          .updateOne(
            { _id: sourceOid },
            {
              $set: {
                lastSyncStatus: 'error',
                lastSyncError: message.slice(0, 300),
                lastSyncAt: now,
                nextSyncAt: (() => {
                  try {
                    return computeNextSyncAt(source.syncCron, now);
                  } catch {
                    return null;
                  }
                })(),
              },
            },
          )
          .exec();
        throw new AppException('EPG_SYNC_FAILED', 502, 'No se pudo sincronizar la guía EPG', {
          reason: message.slice(0, 300),
        });
      }
      });
    } finally {
      this.sourceLock.endSync(sourceId);
    }
  }
}
