import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { assertPublicUrl } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { computeNextSyncAt } from '../sources/source-cron.js';
import { SourceOperationLock } from '../sources/source-operation-lock.service.js';
import type {
  CreateEpgSourceDto,
  EpgSourceDto,
  UpdateEpgSourceDto,
} from './dto/epg.dto.js';
import { EpgProgram } from './schemas/epg-program.schema.js';
import { EpgSource, emptyEpgStats } from './schemas/epg-source.schema.js';

const DEFAULT_EPG_CRON = '0 5 * * *';

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type EpgSourceLike = EpgSource & { _id: unknown; createdAt?: Date; updatedAt?: Date };

@Injectable()
export class EpgSourceService {
  constructor(
    @InjectModel(EpgSource.name) private readonly sourceModel: Model<EpgSource>,
    @InjectModel(EpgProgram.name) private readonly programModel: Model<EpgProgram>,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly sourceLock: SourceOperationLock,
  ) {}

  private toDto(doc: EpgSourceLike): EpgSourceDto {
    return {
      id: String(doc._id),
      name: doc.name,
      type: doc.type,
      enabled: doc.enabled,
      syncCron: doc.syncCron,
      hasUrl: Boolean(doc.urlEncrypted),
      lastSyncStatus: doc.lastSyncStatus ?? 'never',
      lastSyncError: doc.lastSyncError ?? null,
      lastSyncAt: iso(doc.lastSyncAt),
      nextSyncAt: iso(doc.nextSyncAt),
      stats: { ...emptyEpgStats(), ...(doc.lastSyncStats ?? {}) },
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
    if (existing) throw new AppException('EPG_SOURCE_NAME_TAKEN', 409, 'Ya existe una fuente EPG con ese nombre');
  }

  private toObjectId(id: string): Types.ObjectId {
    if (!isValidObjectId(id)) throw new AppException('EPG_SOURCE_NOT_FOUND', 404, 'Fuente EPG no encontrada');
    return new Types.ObjectId(id);
  }

  async list(): Promise<EpgSourceDto[]> {
    const docs = await this.sourceModel.find({ ownerId: null }).sort({ createdAt: 1 }).lean().exec();
    return docs.map((doc) => this.toDto(doc as unknown as EpgSourceLike));
  }

  async getDocument(id: string): Promise<EpgSourceLike> {
    const doc = await this.sourceModel.findOne({ _id: this.toObjectId(id), ownerId: null }).lean().exec();
    if (!doc) throw new AppException('EPG_SOURCE_NOT_FOUND', 404, 'Fuente EPG no encontrada');
    return doc as unknown as EpgSourceLike;
  }

  async getDto(id: string): Promise<EpgSourceDto> {
    return this.toDto(await this.getDocument(id));
  }

  async createUrl(dto: CreateEpgSourceDto, actorId: string | null): Promise<EpgSourceDto> {
    const name = dto.name.trim();
    await this.assertNameFree(name);
    const url = await this.assertHttpUrl(dto.url);
    const syncCron = dto.syncCron?.trim() || DEFAULT_EPG_CRON;
    const nextSyncAt = computeNextSyncAt(syncCron);
    const doc = await this.sourceModel.create({
      name,
      type: 'url',
      urlEncrypted: this.encryption.encrypt(url),
      enabled: dto.enabled ?? true,
      syncCron,
      nextSyncAt,
      lastSyncStatus: 'never',
      lastSyncError: null,
      lastSyncStats: emptyEpgStats(),
      createdBy: actorId && isValidObjectId(actorId) ? new Types.ObjectId(actorId) : null,
    });
    return this.toDto(doc.toObject() as unknown as EpgSourceLike);
  }

  async update(id: string, dto: UpdateEpgSourceDto): Promise<EpgSourceDto> {
    const oid = this.toObjectId(id);
    return this.sourceLock.runExclusive(id, async () => {
      const source = await this.sourceModel.findOne({ _id: oid, ownerId: null }).exec();
      if (!source) throw new AppException('EPG_SOURCE_NOT_FOUND', 404, 'Fuente EPG no encontrada');
      if (dto.name !== undefined) {
        const name = dto.name.trim();
        await this.assertNameFree(name, id);
        source.name = name;
      }
      if (dto.url !== undefined) {
        if (source.type !== 'url') {
          throw new AppException('INVALID_SOURCE_UPDATE', 400, 'Solo las fuentes EPG de tipo URL pueden cambiar de URL');
        }
        source.urlEncrypted = this.encryption.encrypt(await this.assertHttpUrl(dto.url));
      }
      if (dto.syncCron !== undefined) {
        const cron = dto.syncCron.trim();
        source.syncCron = cron;
        source.nextSyncAt = computeNextSyncAt(cron);
      }
      if (dto.enabled !== undefined) source.enabled = dto.enabled;
      await source.save();
      return this.toDto(source.toObject() as unknown as EpgSourceLike);
    });
  }

  async remove(id: string): Promise<void> {
    const oid = this.toObjectId(id);
    await this.sourceLock.runExclusive(id, async () => {
      const source = await this.sourceModel.findOne({ _id: oid, ownerId: null }).select('_id').lean().exec();
      if (!source) throw new AppException('EPG_SOURCE_NOT_FOUND', 404, 'Fuente EPG no encontrada');
      await this.sourceModel.deleteOne({ _id: oid }).exec();
      await this.programModel.deleteMany({ sourceId: oid }).exec();
    });
  }
}
