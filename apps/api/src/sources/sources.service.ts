import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { User } from '../auth/schemas/user.schema.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { EpgSyncService } from '../epg/epg-sync.service.js';
import { assertPublicUrl } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import type { CreateUrlSourceDto, SourceDto, UpdateSourceDto } from './dto/source.dto.js';
import { SourceOperationLock } from './source-operation-lock.service.js';
import { Source, emptySyncStats } from './schemas/source.schema.js';
import { DEFAULT_SYNC_CRON, computeNextSyncAt } from './source-cron.js';
import { deriveXtreamEpgUrl } from './xtream-url.js';
import { PersonalDataService, type PersonalDoc } from '../users/personal-data.service.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const GLOBAL_OWNER_FILTER = { $or: [{ ownerId: null }, { ownerId: { $exists: false } }] };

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
export class SourcesService implements OnModuleInit {
  constructor(
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly sourceLock: SourceOperationLock,
    private readonly epgSyncService: EpgSyncService,
    private readonly personalData: PersonalDataService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.sourceModel.collection.dropIndex('name_1');
    } catch {
      // El índice antiguo no existe en instalaciones nuevas.
    }
    try {
      await this.sourceModel.syncIndexes();
    } catch {
      // Si falla la sincronización de índices no se impide el arranque.
    }
  }

  private toDto(doc: SourceLike | PersonalDoc, ownerOverride?: string | null): SourceDto {
    const raw = doc as PersonalDoc;
    const ownerId =
      ownerOverride !== undefined
        ? ownerOverride
        : raw.ownerId
          ? String(raw.ownerId)
          : null;
    return {
      id: String(raw._id),
      name: String(raw.name ?? ''),
      ownerId,
      ownerEmail: null,
      ownerUsername: null,
      isPersonal: Boolean(ownerId),
      type: raw.type === 'upload' ? 'upload' : 'url',
      enabled: raw.enabled !== false,
      priority: Number(raw.priority) || 0,
      syncCron: String(raw.syncCron ?? DEFAULT_SYNC_CRON),
      hasUrl: Boolean(raw.urlEncrypted),
      hasFile: Boolean(raw.filePath),
      lastSyncStatus: raw.lastSyncStatus ?? 'never',
      lastSyncError: raw.lastSyncError ?? null,
      lastSyncAt: iso(raw.lastSyncAt),
      nextSyncAt: iso(raw.nextSyncAt),
      stats: { ...emptySyncStats(), ...(raw.lastSyncStats ?? {}) },
      createdAt: iso(raw.createdAt) ?? new Date().toISOString(),
      updatedAt: iso(raw.updatedAt) ?? new Date().toISOString(),
    };
  }

  private async assertHttpUrl(raw: string): Promise<string> {
    const value = raw.trim();
    await assertPublicUrl(value, this.env.allowPrivateUpstreams);
    return value;
  }

  private assertNameFreeOrThrow(existingNames: string[], name: string, exceptId?: string): void {
    if (existingNames.some((existing) => existing === name)) {
      throw new AppException('SOURCE_NAME_TAKEN', 409, 'Ya existe una fuente con ese nombre');
    }
  }

  private async assertNameFree(name: string, exceptId?: string, ownerId?: Types.ObjectId | null): Promise<void> {
    if (ownerId) {
      const personal = await this.personalData.getPersonal(String(ownerId));
      if (personal.sources.some((source) => String(source._id) !== exceptId && String(source.name) === name)) {
        throw new AppException('SOURCE_NAME_TAKEN', 409, 'Ya existe una fuente con ese nombre');
      }
      return;
    }
    const filter: Record<string, unknown> = { name, ...GLOBAL_OWNER_FILTER };
    if (exceptId && isValidObjectId(exceptId)) filter._id = { $ne: new Types.ObjectId(exceptId) };
    const existing = await this.sourceModel.findOne(filter).select('_id').lean().exec();
    if (existing) throw new AppException('SOURCE_NAME_TAKEN', 409, 'Ya existe una fuente con ese nombre');
  }

  private async toObjectId(id: string, notFoundCode: string): Promise<Types.ObjectId> {
    if (!isValidObjectId(id)) throw new AppException(notFoundCode, 404, 'Fuente no encontrada');
    return new Types.ObjectId(id);
  }

  private async withOwners(docs: SourceLike[]): Promise<SourceDto[]> {
    const ownerIds = [...new Set(docs.map((doc) => (doc.ownerId ? String(doc.ownerId) : '')).filter((id) => isValidObjectId(id)))];
    const owners = ownerIds.length
      ? await this.userModel.find({ _id: { $in: ownerIds.map((id) => new Types.ObjectId(id)) } }).select('_id email username').lean().exec()
      : [];
    const byId = new Map(owners.map((owner) => [String(owner._id), owner]));
    return docs.map((doc) => {
      const dto = this.toDto(doc);
      const owner = doc.ownerId ? byId.get(String(doc.ownerId)) : null;
      if (owner) {
        dto.ownerEmail = owner.email;
        dto.ownerUsername = owner.username;
      }
      return dto;
    });
  }

  async list(): Promise<SourceDto[]> {
    const docs = (await this.sourceModel
      .find(GLOBAL_OWNER_FILTER)
      .sort({ priority: 1, createdAt: 1 })
      .lean()
      .exec()) as unknown as SourceLike[];
    const [globalDtos, users] = await Promise.all([
      this.withOwners(docs),
      this.personalData.listUsersWithPersonal(),
    ]);
    const personalDtos: SourceDto[] = [];
    for (const user of users) {
      for (const source of user.sources) {
        const dto = this.toDto(source, user.userId);
        dto.ownerEmail = user.email;
        dto.ownerUsername = user.username;
        personalDtos.push(dto);
      }
    }
    return [...globalDtos, ...personalDtos].sort(
      (first, second) =>
        first.priority - second.priority ||
        new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime(),
    );
  }

  async listForOwner(userId: string): Promise<SourceDto[]> {
    if (!isValidObjectId(userId)) return [];
    const personal = await this.personalData.getPersonal(userId);
    return personal.sources
      .map((source) => this.toDto(source, userId))
      .sort(
        (first, second) =>
          first.priority - second.priority ||
          new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime(),
      );
  }

  async countForOwner(userId: string): Promise<number> {
    if (!isValidObjectId(userId)) return 0;
    const personal = await this.personalData.getPersonal(userId);
    return personal.sources.length;
  }

  async getDocument(id: string): Promise<SourceLike> {
    const oid = await this.toObjectId(id, 'SOURCE_NOT_FOUND');
    const doc = await this.sourceModel.findOne({ _id: oid, ...GLOBAL_OWNER_FILTER }).lean().exec();
    if (doc) return doc as unknown as SourceLike;
    const owner = await this.personalData.findUserBySourceId(id);
    const personalSource = owner?.sources.find((source) => String(source._id) === id);
    if (!owner || !personalSource) {
      throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
    }
    return { ...personalSource, ownerId: new Types.ObjectId(owner.userId) } as unknown as SourceLike;
  }

  async getDto(id: string): Promise<SourceDto> {
    const doc = await this.getDocument(id);
    const dto = this.toDto(doc);
    if (dto.ownerId) {
      const owner = await this.userModel
        .findById(dto.ownerId)
        .select('email username')
        .lean()
        .exec();
      if (owner) {
        dto.ownerEmail = owner.email;
        dto.ownerUsername = owner.username;
      }
    }
    return dto;
  }

  private buildEmbeddedSource(input: {
    name: string;
    type: 'url' | 'upload';
    urlEncrypted: string | null;
    filePath: string | null;
    enabled?: boolean;
    priority?: number;
    syncCron: string;
    nextSyncAt: Date | null;
    actorId: string | null;
  }): PersonalDoc {
    const now = new Date();
    return {
      _id: new Types.ObjectId(),
      name: input.name,
      type: input.type,
      urlEncrypted: input.urlEncrypted,
      filePath: input.filePath,
      enabled: input.enabled ?? true,
      priority: input.priority ?? 100,
      syncCron: input.syncCron,
      nextSyncAt: input.nextSyncAt,
      lastSyncStatus: 'never',
      lastSyncError: null,
      lastSyncAt: null,
      lastSyncStats: emptySyncStats(),
      createdBy: input.actorId && isValidObjectId(input.actorId) ? new Types.ObjectId(input.actorId) : null,
      createdAt: now,
      updatedAt: now,
    };
  }

  async createUrl(
    dto: CreateUrlSourceDto,
    actorId: string | null,
    ownerId: string | null = null,
    forcePriority?: number,
  ): Promise<SourceDto> {
    const name = dto.name.trim();
    const ownerOid = ownerId && isValidObjectId(ownerId) ? new Types.ObjectId(ownerId) : null;
    await this.assertNameFree(name, undefined, ownerOid);
    const url = await this.assertHttpUrl(dto.url);
    const syncCron = dto.syncCron?.trim() || DEFAULT_SYNC_CRON;
    const nextSyncAt = computeNextSyncAt(syncCron);
    if (ownerOid) {
      const created = this.buildEmbeddedSource({
        name,
        type: 'url',
        urlEncrypted: this.encryption.encrypt(url),
        filePath: null,
        enabled: dto.enabled ?? true,
        priority: forcePriority ?? dto.priority ?? 100,
        syncCron,
        nextSyncAt,
        actorId,
      });
      const result = await this.personalData.mutatePersonal(String(ownerOid), (personal) => {
        this.assertNameFreeOrThrow(
          personal.sources.map((source) => String(source.name)),
          name,
        );
        personal.sources.push(created);
        return created;
      });
      return this.toDto(result, String(ownerOid));
    }
    const doc = await this.sourceModel.create({
      name,
      ownerId: null,
      type: 'url',
      urlEncrypted: this.encryption.encrypt(url),
      filePath: null,
      enabled: dto.enabled ?? true,
      priority: forcePriority ?? dto.priority ?? 100,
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
    ownerId: string | null = null,
    forcePriority?: number,
  ): Promise<SourceDto> {
    const name = input.name.trim();
    const ownerOid = ownerId && isValidObjectId(ownerId) ? new Types.ObjectId(ownerId) : null;
    if (!name) throw new AppException('VALIDATION_ERROR', 400, 'El nombre de la fuente es obligatorio');
    if (name.length > 80) throw new AppException('VALIDATION_ERROR', 400, 'El nombre es demasiado largo');
    if (input.content.length > MAX_UPLOAD_BYTES) {
      throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
    }
    const text = input.content.toString('utf8').replace(/^\uFEFF/, '');
    if (!text.trimStart().startsWith('#EXTM3U')) {
      throw new AppException('INVALID_M3U', 400, 'El fichero no parece una lista M3U válida (falta #EXTM3U)');
    }
    await this.assertNameFree(name, undefined, ownerOid);
    const syncCron = input.syncCron?.trim() || DEFAULT_SYNC_CRON;
    const nextSyncAt = computeNextSyncAt(syncCron);

    const dir = resolve(this.env.uploadDir, 'sources');
    await mkdir(dir, { recursive: true });
    const filePath = join(dir, `${randomUUID()}.m3u`);
    await writeFile(filePath, input.content);
    try {
      if (ownerOid) {
        const created = this.buildEmbeddedSource({
          name,
          type: 'upload',
          urlEncrypted: null,
          filePath,
          enabled: input.enabled ?? true,
          priority: forcePriority ?? input.priority ?? 100,
          syncCron,
          nextSyncAt,
          actorId,
        });
        const result = await this.personalData.mutatePersonal(String(ownerOid), (personal) => {
          this.assertNameFreeOrThrow(
            personal.sources.map((source) => String(source.name)),
            name,
          );
          personal.sources.push(created);
          return created;
        });
        return this.toDto(result, String(ownerOid));
      }
      const doc = await this.sourceModel.create({
        name,
        ownerId: null,
        type: 'upload',
        urlEncrypted: null,
        filePath,
        enabled: input.enabled ?? true,
        priority: forcePriority ?? input.priority ?? 100,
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
    const docs = await this.sourceModel
      .find({ enabled: true, ...GLOBAL_OWNER_FILTER })
      .select('_id')
      .lean()
      .exec();
    return new Set(docs.map((doc) => String(doc._id)));
  }

  private async recomputeGlobalChannelsAvailability(channelIds: unknown[]): Promise<void> {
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

  private async recomputePersonalChannelsAvailability(userId: string): Promise<void> {
    const globalEnabled = await this.enabledSourceIds();
    await this.personalData.mutatePersonal(userId, (personal) => {
      const enabled = new Set(globalEnabled);
      for (const source of personal.sources) {
        if (source.enabled !== false) enabled.add(String(source._id));
      }
      for (const channel of personal.channels) {
        channel.available = (channel.offers ?? []).some((offer: PersonalDoc) =>
          enabled.has(String(offer.sourceId)),
        );
      }
    });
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
      const source = await this.sourceModel.findOne({ _id: oid, ...GLOBAL_OWNER_FILTER }).exec();
      if (source) {
        if (dto.name !== undefined) {
          const name = dto.name.trim();
          await this.assertNameFree(name, id, null);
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
            .find({ 'offers.sourceId': oid, ...GLOBAL_OWNER_FILTER })
            .select('_id')
            .lean()
            .exec();
          await this.recomputeGlobalChannelsAvailability(affected.map((channel) => channel._id));
          await this.recomputeVodAvailability();
        }
        return this.toDto(source.toObject() as unknown as SourceLike);
      }

      const owner = await this.personalData.findUserBySourceId(id);
      if (!owner) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
      let updatedSnapshot: PersonalDoc | null = null;
      let enabledChanged = false;
      await this.personalData.mutatePersonal(owner.userId, async (personal) => {
        const personalSource = personal.sources.find((item) => String(item._id) === id);
        if (!personalSource) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
        if (dto.name !== undefined) {
          const name = dto.name.trim();
          this.assertNameFreeOrThrow(
            personal.sources
              .filter((item) => String(item._id) !== id)
              .map((item) => String(item.name)),
            name,
          );
          personalSource.name = name;
        }
        if (dto.url !== undefined) {
          if (personalSource.type !== 'url') {
            throw new AppException('INVALID_SOURCE_UPDATE', 400, 'Solo las fuentes de tipo URL pueden cambiar de URL');
          }
          personalSource.urlEncrypted = this.encryption.encrypt(await this.assertHttpUrl(dto.url));
        }
        if (dto.syncCron !== undefined) {
          const cron = dto.syncCron.trim();
          personalSource.syncCron = cron;
          personalSource.nextSyncAt = computeNextSyncAt(cron);
        }
        if (dto.priority !== undefined) personalSource.priority = dto.priority;
        if (dto.enabled !== undefined) {
          enabledChanged = dto.enabled !== personalSource.enabled;
          personalSource.enabled = dto.enabled;
        }
        personalSource.updatedAt = new Date();
        updatedSnapshot = { ...personalSource };
      });
      const snapshot = updatedSnapshot as PersonalDoc | null;
      if (dto.url !== undefined && !deriveXtreamEpgUrl(dto.url)) {
        await this.epgSyncService.removePersonalSource(id);
      } else if (snapshot) {
        await this.epgSyncService.setLinkedSourceState(id, {
          enabled: snapshot.enabled !== false,
          syncCron: String(snapshot.syncCron ?? DEFAULT_SYNC_CRON),
        });
      }
      if (enabledChanged) await this.recomputePersonalChannelsAvailability(owner.userId);
      return this.getDto(id);
    });
  }

  async replaceFile(id: string, content: Buffer): Promise<SourceDto> {
    if (content.length > MAX_UPLOAD_BYTES) {
      throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
    }
    const text = content.toString('utf8').replace(/^\uFEFF/, '');
    if (!text.trimStart().startsWith('#EXTM3U')) {
      throw new AppException('INVALID_M3U', 400, 'El fichero no parece una lista M3U válida (falta #EXTM3U)');
    }
    const oid = await this.toObjectId(id, 'SOURCE_NOT_FOUND');
    return this.sourceLock.runExclusive(id, async () => {
      const source = await this.sourceModel.findOne({ _id: oid, ...GLOBAL_OWNER_FILTER }).exec();
      if (source) {
        const dir = resolve(this.env.uploadDir, 'sources');
        await mkdir(dir, { recursive: true });
        const filePath = join(dir, `${randomUUID()}.m3u`);
        await writeFile(filePath, content);
        const previousPath = source.filePath;
        source.type = 'upload';
        source.urlEncrypted = null;
        source.filePath = filePath;
        await source.save();
        if (previousPath && previousPath !== filePath) {
          const uploadRoot = resolve(this.env.uploadDir);
          if (resolve(previousPath).startsWith(uploadRoot)) {
            await unlink(previousPath).catch(() => undefined);
          }
        }
        return this.toDto(source.toObject() as unknown as SourceLike);
      }

      const owner = await this.personalData.findUserBySourceId(id);
      if (!owner) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
      const dir = resolve(this.env.uploadDir, 'sources');
      await mkdir(dir, { recursive: true });
      const filePath = join(dir, `${randomUUID()}.m3u`);
      await writeFile(filePath, content);
      let previousPath: string | null = null;
      try {
        await this.personalData.mutatePersonal(owner.userId, (personal) => {
          const personalSource = personal.sources.find((item) => String(item._id) === id);
          if (!personalSource) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
          previousPath = (personalSource.filePath as string | null) ?? null;
          personalSource.type = 'upload';
          personalSource.urlEncrypted = null;
          personalSource.filePath = filePath;
          personalSource.updatedAt = new Date();
        });
      } catch (error) {
        await unlink(filePath).catch(() => undefined);
        throw error;
      }
      await this.epgSyncService.removePersonalSource(id);
      if (previousPath && previousPath !== filePath) {
        const uploadRoot = resolve(this.env.uploadDir);
        if (resolve(previousPath).startsWith(uploadRoot)) {
          await unlink(previousPath).catch(() => undefined);
        }
      }
      return this.getDto(id);
    });
  }

  async remove(id: string): Promise<void> {
    const oid = await this.toObjectId(id, 'SOURCE_NOT_FOUND');
    await this.sourceLock.runExclusive(id, async () => {
      const source = await this.sourceModel.findOne({ _id: oid, ...GLOBAL_OWNER_FILTER }).exec();
      if (source) {
        await this.sourceModel.deleteOne({ _id: oid }).exec();
        const affected = await this.channelModel
          .find({ 'offers.sourceId': oid, ...GLOBAL_OWNER_FILTER })
          .select('_id')
          .lean()
          .exec();
        const channelIds = affected.map((channel) => channel._id);
        if (channelIds.length > 0) {
          await this.channelModel
            .updateMany({ _id: { $in: channelIds } }, { $pull: { offers: { sourceId: oid } } })
            .exec();
          await this.recomputeGlobalChannelsAvailability(channelIds);
        }
        await this.removeVodOffers(oid);
        if (source.type === 'upload' && source.filePath) {
          const uploadRoot = resolve(this.env.uploadDir);
          if (resolve(source.filePath).startsWith(uploadRoot)) {
            await unlink(source.filePath).catch(() => undefined);
          }
        }
        return;
      }

      const owner = await this.personalData.findUserBySourceId(id);
      if (!owner) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
      const globalEnabled = await this.enabledSourceIds();
      let removedFile: { type: string; filePath: string | null } | null = null;
      await this.personalData.mutatePersonal(owner.userId, (personal) => {
        const index = personal.sources.findIndex((item) => String(item._id) === id);
        if (index < 0) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
        const [removed] = personal.sources.splice(index, 1);
        removedFile = {
          type: String(removed?.type ?? 'url'),
          filePath: (removed?.filePath as string | null) ?? null,
        };
        const enabled = new Set(globalEnabled);
        for (const remaining of personal.sources) {
          if (remaining.enabled !== false) enabled.add(String(remaining._id));
        }
        const keptChannels: PersonalDoc[] = [];
        for (const channel of personal.channels) {
          const offers = (channel.offers ?? []).filter(
            (offer: PersonalDoc) => String(offer.sourceId) !== id,
          );
          if (offers.length === 0) continue;
          channel.offers = offers;
          channel.available = offers.some((offer: PersonalDoc) => enabled.has(String(offer.sourceId)));
          keptChannels.push(channel);
        }
        personal.channels = keptChannels;
        const usedCategories = new Set(
          keptChannels
            .map((channel) => (channel.categoryId ? String(channel.categoryId) : ''))
            .filter(Boolean),
        );
        personal.categories = personal.categories.filter((category) =>
          usedCategories.has(String(category._id)),
        );
      });
      await this.epgSyncService.removePersonalSource(id);
      const fileInfo = removedFile as { type: string; filePath: string | null } | null;
      if (fileInfo?.type === 'upload' && fileInfo.filePath) {
        const uploadRoot = resolve(this.env.uploadDir);
        if (resolve(fileInfo.filePath).startsWith(uploadRoot)) {
          await unlink(fileInfo.filePath).catch(() => undefined);
        }
      }
    });
  }
}
