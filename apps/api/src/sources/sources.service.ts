import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { Channel } from '../channels/schemas/channel.schema.js';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { assertPublicUrl } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import type { CreateUrlSourceDto, SourceDto, UpdateSourceDto } from './dto/source.dto.js';
import { SourceOperationLock } from './source-operation-lock.service.js';
import { Source, emptySyncStats } from './schemas/source.schema.js';
import { DEFAULT_SYNC_CRON, computeNextSyncAt } from './source-cron.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type SourceLike = Source & { _id: unknown; createdAt?: Date; updatedAt?: Date };

interface OfferRef {
  sourceId: Types.ObjectId | string;
}

function offersAvailable(offers: OfferRef[] | undefined, enabledIds: Set<string>): boolean {
  return (offers ?? []).some((offer) => enabledIds.has(String(offer.sourceId)));
}

function seasonsAvailable(
  seasons: Array<{ episodes: Array<{ offers: OfferRef[] }> }> | undefined,
  enabledIds: Set<string>,
): boolean {
  return (seasons ?? []).some((season) =>
    (season.episodes ?? []).some((episode) => offersAvailable(episode.offers, enabledIds)),
  );
}

@Injectable()
export class SourcesService {
  constructor(
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly sourceLock: SourceOperationLock,
  ) {}

  private toDto(doc: SourceLike): SourceDto {
    return {
      id: String(doc._id),
      name: doc.name,
      type: doc.type,
      enabled: doc.enabled,
      priority: doc.priority,
      syncCron: doc.syncCron,
      hasUrl: Boolean(doc.urlEncrypted),
      hasFile: Boolean(doc.filePath),
      lastSyncStatus: doc.lastSyncStatus ?? 'never',
      lastSyncError: doc.lastSyncError ?? null,
      lastSyncAt: iso(doc.lastSyncAt),
      nextSyncAt: iso(doc.nextSyncAt),
      stats: { ...emptySyncStats(), ...(doc.lastSyncStats ?? {}) },
      createdAt: iso(doc.createdAt) ?? new Date().toISOString(),
      updatedAt: iso(doc.updatedAt) ?? new Date().toISOString(),
    };
  }

  private async assertHttpUrl(raw: string): Promise<string> {
    const value = raw.trim();
    await assertPublicUrl(value, this.env.allowPrivateUpstreams);
    return value;
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const filter: Record<string, unknown> = { name };
    if (exceptId && isValidObjectId(exceptId)) filter._id = { $ne: new Types.ObjectId(exceptId) };
    const existing = await this.sourceModel.findOne(filter).select('_id').lean().exec();
    if (existing) throw new AppException('SOURCE_NAME_TAKEN', 409, 'Ya existe una fuente con ese nombre');
  }

  private async toObjectId(id: string, notFoundCode: string): Promise<Types.ObjectId> {
    if (!isValidObjectId(id)) throw new AppException(notFoundCode, 404, 'Fuente no encontrada');
    return new Types.ObjectId(id);
  }

  async list(): Promise<SourceDto[]> {
    const docs = await this.sourceModel.find({}).sort({ priority: 1, createdAt: 1 }).lean().exec();
    return docs.map((doc) => this.toDto(doc as unknown as SourceLike));
  }

  async getDocument(id: string): Promise<SourceLike> {
    const oid = await this.toObjectId(id, 'SOURCE_NOT_FOUND');
    const doc = await this.sourceModel.findById(oid).lean().exec();
    if (!doc) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
    return doc as unknown as SourceLike;
  }

  async getDto(id: string): Promise<SourceDto> {
    return this.toDto(await this.getDocument(id));
  }

  async createUrl(dto: CreateUrlSourceDto, actorId: string | null): Promise<SourceDto> {
    const name = dto.name.trim();
    await this.assertNameFree(name);
    const url = await this.assertHttpUrl(dto.url);
    const syncCron = dto.syncCron?.trim() || DEFAULT_SYNC_CRON;
    const nextSyncAt = computeNextSyncAt(syncCron);
    const doc = await this.sourceModel.create({
      name,
      type: 'url',
      urlEncrypted: this.encryption.encrypt(url),
      filePath: null,
      enabled: dto.enabled ?? true,
      priority: dto.priority ?? 100,
      syncCron,
      nextSyncAt,
      lastSyncStatus: 'never',
      lastSyncError: null,
      lastSyncStats: emptySyncStats(),
      createdBy: actorId && isValidObjectId(actorId) ? new Types.ObjectId(actorId) : null,
    });
    return this.toDto(doc.toObject() as unknown as SourceLike);
  }

  async createUpload(
    input: {
      name: string;
      syncCron?: string;
      priority?: number;
      enabled?: boolean;
      content: Buffer;
      filename?: string;
    },
    actorId: string | null,
  ): Promise<SourceDto> {
    const name = input.name.trim();
    if (!name) throw new AppException('VALIDATION_ERROR', 400, 'El nombre de la fuente es obligatorio');
    if (name.length > 80) throw new AppException('VALIDATION_ERROR', 400, 'El nombre es demasiado largo');
    if (input.content.length > MAX_UPLOAD_BYTES) {
      throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
    }
    const text = input.content.toString('utf8').replace(/^\uFEFF/, '');
    if (!text.trimStart().startsWith('#EXTM3U')) {
      throw new AppException('INVALID_M3U', 400, 'El fichero no parece una lista M3U válida (falta #EXTM3U)');
    }
    await this.assertNameFree(name);
    const syncCron = input.syncCron?.trim() || DEFAULT_SYNC_CRON;
    const nextSyncAt = computeNextSyncAt(syncCron);

    const dir = resolve(this.env.uploadDir, 'sources');
    await mkdir(dir, { recursive: true });
    const filePath = join(dir, `${randomUUID()}.m3u`);
    await writeFile(filePath, input.content);
    try {
      const doc = await this.sourceModel.create({
        name,
        type: 'upload',
        urlEncrypted: null,
        filePath,
        enabled: input.enabled ?? true,
        priority: input.priority ?? 100,
        syncCron,
        nextSyncAt,
        lastSyncStatus: 'never',
        lastSyncError: null,
        lastSyncStats: emptySyncStats(),
        createdBy: actorId && isValidObjectId(actorId) ? new Types.ObjectId(actorId) : null,
      });
      return this.toDto(doc.toObject() as unknown as SourceLike);
    } catch (error) {
      await unlink(filePath).catch(() => undefined);
      throw error;
    }
  }

  private async enabledSourceIds(): Promise<Set<string>> {
    const docs = await this.sourceModel.find({ enabled: true }).select('_id').lean().exec();
    return new Set(docs.map((doc) => String(doc._id)));
  }

  private async recomputeChannelsAvailability(channelIds: unknown[]): Promise<void> {
    if (channelIds.length === 0) return;
    const [channels, enabledIds] = await Promise.all([
      this.channelModel.find({ _id: { $in: channelIds } }).select('_id offers').lean().exec(),
      this.enabledSourceIds(),
    ]);
    if (channels.length === 0) return;
    await this.channelModel.bulkWrite(
      channels.map((channel) => ({
        updateOne: {
          filter: { _id: channel._id },
          update: {
            $set: {
              available: (channel.offers ?? []).some((offer) => enabledIds.has(String(offer.sourceId))),
            },
          },
        },
      })),
    );
  }

  private async recomputeVodAvailability(): Promise<void> {
    const enabledIds = await this.enabledSourceIds();
    const items = await this.mediaModel.find({}).select('_id kind offers seasons available').lean().exec();
    const operations: Array<{
      updateOne: { filter: { _id: unknown }; update: { $set: { available: boolean } } };
    }> = [];
    for (const item of items) {
      const available =
        item.kind === 'movie'
          ? offersAvailable(item.offers as unknown as OfferRef[], enabledIds)
          : seasonsAvailable(item.seasons as unknown as Array<{ episodes: Array<{ offers: OfferRef[] }> }>, enabledIds);
      if (Boolean(item.available) !== available) {
        operations.push({
          updateOne: { filter: { _id: item._id }, update: { $set: { available } } },
        });
      }
    }
    if (operations.length > 0) await this.mediaModel.bulkWrite(operations);
  }

  private async removeVodOffers(sourceId: Types.ObjectId): Promise<void> {
    const enabledIds = await this.enabledSourceIds();
    const movies = await this.mediaModel.find({ kind: 'movie', 'offers.sourceId': sourceId }).lean().exec();
    for (const movie of movies) {
      const offers = (movie.offers ?? []).filter((offer) => String(offer.sourceId) !== String(sourceId));
      await this.mediaModel
        .updateOne(
          { _id: movie._id },
          { $set: { offers, available: offersAvailable(offers as unknown as OfferRef[], enabledIds) } },
        )
        .exec();
    }
    const series = await this.mediaModel
      .find({ kind: 'series', 'seasons.episodes.offers.sourceId': sourceId })
      .lean()
      .exec();
    for (const item of series) {
      const seasons = (item.seasons ?? []).map((season) => ({
        ...season,
        episodes: (season.episodes ?? []).map((episode) => ({
          ...episode,
          offers: (episode.offers ?? []).filter((offer) => String(offer.sourceId) !== String(sourceId)),
        })),
      }));
      const available = seasonsAvailable(
        seasons as unknown as Array<{ episodes: Array<{ offers: OfferRef[] }> }>,
        enabledIds,
      );
      await this.mediaModel.updateOne({ _id: item._id }, { $set: { seasons, available } }).exec();
    }
  }

  async update(id: string, dto: UpdateSourceDto): Promise<SourceDto> {
    const oid = await this.toObjectId(id, 'SOURCE_NOT_FOUND');
    return this.sourceLock.runExclusive(id, async () => {
      const source = await this.sourceModel.findById(oid).exec();
      if (!source) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');

      if (dto.name !== undefined) {
        const name = dto.name.trim();
        await this.assertNameFree(name, id);
        source.name = name;
      }
      if (dto.url !== undefined) {
        if (source.type !== 'url') {
          throw new AppException('INVALID_SOURCE_UPDATE', 400, 'Solo las fuentes de tipo URL pueden cambiar de URL');
        }
        source.urlEncrypted = this.encryption.encrypt(await this.assertHttpUrl(dto.url));
      }
      if (dto.syncCron !== undefined) {
        const cron = dto.syncCron.trim();
        source.syncCron = cron;
        source.nextSyncAt = computeNextSyncAt(cron);
      }
      if (dto.priority !== undefined) source.priority = dto.priority;
      const enabledChanged = dto.enabled !== undefined && dto.enabled !== source.enabled;
      if (dto.enabled !== undefined) source.enabled = dto.enabled;
      await source.save();

      if (enabledChanged) {
        const affected = await this.channelModel
          .find({ 'offers.sourceId': oid })
          .select('_id')
          .lean()
          .exec();
        await this.recomputeChannelsAvailability(affected.map((channel) => channel._id));
        await this.recomputeVodAvailability();
      }
      return this.toDto(source.toObject() as unknown as SourceLike);
    });
  }

  async remove(id: string): Promise<void> {
    const oid = await this.toObjectId(id, 'SOURCE_NOT_FOUND');
    await this.sourceLock.runExclusive(id, async () => {
      const source = await this.sourceModel.findById(oid).exec();
      if (!source) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');

      await this.sourceModel.deleteOne({ _id: oid }).exec();
      const affected = await this.channelModel
        .find({ 'offers.sourceId': oid })
        .select('_id')
        .lean()
        .exec();
      const channelIds = affected.map((channel) => channel._id);
      if (channelIds.length > 0) {
        await this.channelModel
          .updateMany({ _id: { $in: channelIds } }, { $pull: { offers: { sourceId: oid } } })
          .exec();
        await this.recomputeChannelsAvailability(channelIds);
      }
      await this.removeVodOffers(oid);

      if (source.type === 'upload' && source.filePath) {
        const uploadRoot = resolve(this.env.uploadDir);
        if (resolve(source.filePath).startsWith(uploadRoot)) {
          await unlink(source.filePath).catch(() => undefined);
        }
      }
    });
  }
}
