import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { FavoritesService } from '../favorites/favorites.service.js';
import { Source } from '../sources/schemas/source.schema.js';
import { Category } from '../categories/schemas/category.schema.js';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import type { CatchupInfo } from '../sources/m3u/m3u.types.js';
import { EpgProgram } from '../epg/schemas/epg-program.schema.js';
import type {
  EpgProgramSummaryDto,
  LiveChannelCategoryDto,
  LiveChannelDto,
  ListChannelsQueryDto,
} from './dto/channel.dto.js';
import type {
  AdminChannelDto,
  AdminListChannelsQueryDto,
  UpdateAdminChannelDto,
} from '../sources/dto/source.dto.js';
import { pickPlayableOffer, type SourcePriorityLike } from './channel-offers.js';
import { buildChannelSearchPattern } from './channel-search.js';
import { Channel } from './schemas/channel.schema.js';
import { PlansService } from '../plans/plans.service.js';

export interface PlayableChannelStream {
  channelId: string;
  channelName: string;
  channelNumber: number;
  url: string;
  headers: Record<string, string>;
  catchup: CatchupInfo;
  logo: string | null;
  categoryId: string | null;
}

interface SourceInfo extends SourcePriorityLike {
  name: string;
}

interface EpgProgramLean {
  _id: unknown;
  channelTvgId: string;
  title: string;
  description?: string | null;
  category?: string | null;
  icon?: string | null;
  rating?: string | null;
  startAt: Date;
  endAt: Date;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAllowedLogoUrl(value: string): boolean {
  if (/^https?:\/\/[^\s]+$/i.test(value)) return true;
  if (value.startsWith('//')) return false;
  return /^\/(uploads|brand)\/[A-Za-z0-9._~\-/]+$/.test(value);
}

function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function iso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

@Injectable()
export class ChannelsService {
  constructor(
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(Category.name) private readonly categoryModel: Model<Category>,
    @InjectModel(EpgProgram.name) private readonly epgProgramModel: Model<EpgProgram>,
    private readonly favoritesService: FavoritesService,
    private readonly encryption: EncryptionService,
    private readonly plansService: PlansService,
  ) {}

  async getAllowedSourceIds(userId?: string): Promise<Set<string>> {
    const owner = userId && isValidObjectId(userId) ? new Types.ObjectId(userId) : null;
    const filter: Record<string, unknown> = {
      enabled: true,
      $or: [{ ownerId: null }, ...(owner ? [{ ownerId: owner }] : [])],
    };
    const sources = await this.sourceModel.find(filter).select('_id').lean().exec();
    return new Set(sources.map((source) => String(source._id)));
  }

  async getSourceInfoMap(allowedIds?: Set<string>): Promise<Map<string, SourceInfo>> {
    if (allowedIds && allowedIds.size === 0) return new Map();
    const filter: Record<string, unknown> = {};
    if (allowedIds) filter._id = { $in: [...allowedIds].filter(isValidObjectId).map((id) => new Types.ObjectId(id)) };
    const sources = await this.sourceModel
      .find(filter)
      .select('_id name enabled priority createdAt')
      .lean()
      .exec();
    return new Map(
      sources.map((source) => [
        String(source._id),
        {
          id: String(source._id),
          name: source.name,
          enabled: source.enabled,
          priority: source.priority,
          createdAt: source.createdAt ?? null,
        },
      ]),
    );
  }

  private async getCategoryNameMap(categoryIds: Array<string | null | undefined>): Promise<Map<string, string>> {
    const ids = [...new Set(categoryIds.filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return new Map();
    const docs = await this.categoryModel
      .find({ _id: { $in: ids.filter(isValidObjectId).map((id) => new Types.ObjectId(id)) } })
      .select('_id name')
      .lean()
      .exec();
    return new Map(docs.map((doc) => [String(doc._id), doc.name]));
  }

  async getChannelCategories(userId?: string): Promise<LiveChannelCategoryDto[]> {
    const plan = userId ? await this.plansService.resolveForUser(userId) : null;
    const planFilter = this.plansService.channelFilter(plan);
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const [categories, counts] = await Promise.all([
      this.categoryModel.find({ type: 'live', visible: true }).sort({ sort: 1, name: 1 }).lean().exec(),
      this.channelModel
        .aggregate<{ _id: Types.ObjectId; count: number }>([
          {
            $match: {
              available: true,
              isVisible: true,
              categoryId: { $ne: null },
              'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
              ...planFilter,
            },
          },
          { $group: { _id: '$categoryId', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);
    const countMap = new Map(counts.map((item) => [String(item._id), item.count]));
    return categories
      .map((category) => ({
        id: String(category._id),
        name: category.name,
        slug: category.slug,
        count: countMap.get(String(category._id)) ?? 0,
      }))
      .filter((category) => category.count > 0);
  }

  async listForUser(userId: string, query: ListChannelsQueryDto): Promise<LiveChannelDto[]> {
    const favoriteIds = await this.favoritesService.getFavoriteIds(userId, 'channel');
    if (query.favoritesOnly && favoriteIds.size === 0) return [];

    const plan = await this.plansService.resolveForUser(userId);
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const filter: Record<string, unknown> = {
      available: true,
      isVisible: true,
      'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
      ...this.plansService.channelFilter(plan),
    };
    if (query.categoryId) filter.categoryId = new Types.ObjectId(query.categoryId);
    if (query.search?.trim()) {
      const pattern = buildChannelSearchPattern(query.search);
      if (pattern) {
        const regex = { $regex: pattern, $options: 'i' };
        const matchingCategories = await this.categoryModel
          .find({ type: 'live', name: regex })
          .select('_id')
          .lean()
          .exec();
        filter.$or = [
          { name: regex },
          { tvgId: regex },
          { groupTitle: regex },
          ...(matchingCategories.length > 0
            ? [{ categoryId: { $in: matchingCategories.map((category) => category._id) } }]
            : []),
        ];
      }
    }
    if (query.favoritesOnly) {
      filter._id = {
        $in: [...favoriteIds].filter(isValidObjectId).map((id) => new Types.ObjectId(id)),
      };
    }

    const [channels, sourceMap] = await Promise.all([
      this.channelModel.find(filter).sort({ number: 1 }).limit(2000).lean().exec(),
      this.getSourceInfoMap(allowedIds),
    ]);
    const categoryNames = await this.getCategoryNameMap(channels.map((channel) => channel.categoryId && String(channel.categoryId)));
    const epgIds = [...new Set(channels.map((channel) => channel.epgId).filter((id): id is string => Boolean(id)))];
    const currentPrograms = new Map<string, EpgProgramLean>();
    if (epgIds.length > 0) {
      const now = new Date();
      const programs = (await this.epgProgramModel
        .find({
          channelTvgId: { $in: epgIds },
          startAt: { $lte: now, $gte: new Date(now.getTime() - 48 * 3_600_000) },
          endAt: { $gt: now },
        })
        .lean()
        .exec()) as unknown as EpgProgramLean[];
      for (const program of programs) {
        if (!currentPrograms.has(program.channelTvgId)) currentPrograms.set(program.channelTvgId, program);
      }
    }

    return channels.map((channel) => {
      const active = pickPlayableOffer(channel.offers ?? [], sourceMap);
      const program = channel.epgId ? currentPrograms.get(channel.epgId) : undefined;
      const currentProgram: EpgProgramSummaryDto | null = program
        ? {
            id: String(program._id),
            title: program.title,
            description: program.description ?? null,
            category: program.category ?? null,
            icon: program.icon ?? null,
            startAt: iso(program.startAt),
            endAt: iso(program.endAt),
            rating: program.rating ?? null,
            isLive: true,
            catchupAvailable: false,
          }
        : null;
      return {
        id: String(channel._id),
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
        categoryId: channel.categoryId ? String(channel.categoryId) : null,
        categoryName: channel.categoryId ? categoryNames.get(String(channel.categoryId)) ?? null : null,
        tvgId: channel.tvgId ?? null,
        language: channel.language ?? null,
        hasCatchup: Boolean(active?.catchup?.supported),
        isFavorite: favoriteIds.has(String(channel._id)),
        healthStatus: channel.health?.status ?? 'unknown',
        currentProgram,
      };
    });
  }

  async setChannelFavorite(
    userId: string,
    channelId: string,
    favorite: boolean,
  ): Promise<{ favorite: boolean }> {
    if (!isValidObjectId(channelId)) {
      throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    }
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const channel = await this.channelModel
      .findOne({
        _id: new Types.ObjectId(channelId),
        isVisible: true,
        'offers.sourceId': { $in: [...allowedIds].map((id) => new Types.ObjectId(id)) },
      })
      .select('_id categoryId')
      .lean()
      .exec();
    if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const plan = await this.plansService.resolveForUser(userId);
    if (
      !this.plansService.canAccessChannel(plan, {
        id: String(channel._id),
        categoryId: channel.categoryId ? String(channel.categoryId) : null,
      })
    ) {
      throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    }
    const result = await this.favoritesService.setFavorite(userId, 'channel', channelId, favorite);
    return { favorite: result };
  }

  /** Resolución de stream para el addon interno. Nunca debe exponerse directamente por HTTP. */
  async getPlayableStream(channelId: string, userId?: string): Promise<PlayableChannelStream | null> {
    if (!isValidObjectId(channelId)) return null;
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return null;
    const channel = await this.channelModel.findById(channelId).lean().exec();
    if (!channel || !channel.isVisible || !channel.available) return null;
    const sourceMap = await this.getSourceInfoMap(allowedIds);
    const active = pickPlayableOffer(channel.offers ?? [], sourceMap);
    if (!active) return null;

    let url: string;
    try {
      url = this.encryption.decrypt(active.streamUrlEncrypted);
    } catch {
      return null;
    }
    let headers: Record<string, string> = {};
    if (active.headersEncrypted) {
      try {
        const parsed: unknown = JSON.parse(this.encryption.decrypt(active.headersEncrypted));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          headers = Object.fromEntries(
            Object.entries(parsed as Record<string, unknown>)
              .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
              .map(([key, value]) => [key.toLowerCase(), value]),
          );
        }
      } catch {
        headers = {};
      }
    }
    return {
      channelId: String(channel._id),
      channelName: channel.name,
      channelNumber: channel.number,
      url,
      headers,
      catchup: active.catchup,
      logo: channel.logo ?? null,
      categoryId: channel.categoryId ? String(channel.categoryId) : null,
    };
  }

  private toAdminDto(
    channel: Channel & { _id: unknown },
    categoryNames: Map<string, string>,
    sourceMap: Map<string, SourceInfo>,
  ): AdminChannelDto {
    const health = channel.health ?? {
      status: 'unknown',
      lastCheckedAt: null,
      lastError: null,
      latencyMs: null,
      consecutiveFailures: 0,
    };
    return {
      id: String(channel._id),
      dedupeKey: channel.dedupeKey,
      name: channel.name,
      number: channel.number,
      logo: channel.logo ?? null,
      categoryId: channel.categoryId ? String(channel.categoryId) : null,
      categoryName: channel.categoryId ? categoryNames.get(String(channel.categoryId)) ?? null : null,
      tvgId: channel.tvgId ?? null,
      epgId: channel.epgId ?? null,
      language: channel.language ?? null,
      groupTitle: channel.groupTitle ?? '',
      isVisible: channel.isVisible,
      available: channel.available,
      health: {
        status: health.status,
        lastCheckedAt: isoOrNull(health.lastCheckedAt),
        lastError: health.lastError ?? null,
        latencyMs: health.latencyMs ?? null,
        consecutiveFailures: health.consecutiveFailures ?? 0,
      },
      offers: (channel.offers ?? [])
        .map((offer) => {
          const source = sourceMap.get(String(offer.sourceId));
          return {
            sourceId: String(offer.sourceId),
            sourceName: source?.name ?? null,
            priority: source?.priority ?? null,
            healthy: offer.healthy ?? null,
            catchupSupported: Boolean(offer.catchup?.supported),
            lastSeenAt: isoOrNull(offer.lastSeenAt) ?? new Date(0).toISOString(),
          };
        })
        .sort((first, second) => (first.priority ?? 99999) - (second.priority ?? 99999)),
    };
  }

  async adminList(query: AdminListChannelsQueryDto): Promise<AdminChannelDto[]> {
    const filter: Record<string, unknown> = {};
    if (query.search?.trim()) {
      filter.$or = [
        { name: { $regex: escapeRegex(query.search.trim()), $options: 'i' } },
        { tvgId: { $regex: escapeRegex(query.search.trim()), $options: 'i' } },
      ];
    }
    if (query.available !== undefined) filter.available = query.available;
    if (query.sourceId) {
      if (!isValidObjectId(query.sourceId)) {
        throw new AppException('VALIDATION_ERROR', 400, 'sourceId no es válido');
      }
      filter['offers.sourceId'] = new Types.ObjectId(query.sourceId);
    }
    const [channels, sourceMap] = await Promise.all([
      this.channelModel.find(filter).sort({ number: 1 }).limit(5000).lean().exec(),
      this.getSourceInfoMap(),
    ]);
    const categoryNames = await this.getCategoryNameMap(channels.map((channel) => channel.categoryId && String(channel.categoryId)));
    return channels.map((channel) =>
      this.toAdminDto(channel as unknown as Channel & { _id: unknown }, categoryNames, sourceMap),
    );
  }

  private async getAdminChannel(channelId: string): Promise<AdminChannelDto> {
    const channel = await this.channelModel.findById(channelId).lean().exec();
    if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const [sourceMap, categoryNames] = await Promise.all([
      this.getSourceInfoMap(),
      this.getCategoryNameMap([channel.categoryId ? String(channel.categoryId) : null]),
    ]);
    return this.toAdminDto(channel as unknown as Channel & { _id: unknown }, categoryNames, sourceMap);
  }

  async adminUpdate(channelId: string, dto: UpdateAdminChannelDto): Promise<AdminChannelDto> {
    if (!isValidObjectId(channelId)) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const channel = await this.channelModel.findById(channelId).exec();
    if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');

    if (dto.name !== undefined) channel.name = dto.name.trim();
    if (dto.logo !== undefined) {
      const logo = dto.logo.trim();
      if (logo === '') {
        channel.logo = null;
      } else if (isAllowedLogoUrl(logo)) {
        channel.logo = logo;
      } else {
        throw new AppException('INVALID_LOGO_URL', 400, 'La URL del logo no es válida');
      }
    }
    if (dto.categoryId !== undefined) {
      if (dto.categoryId === null || dto.categoryId === '') {
        channel.categoryId = null;
      } else {
        if (!isValidObjectId(dto.categoryId)) {
          throw new AppException('CATEGORY_NOT_FOUND', 400, 'Categoría no encontrada');
        }
        const category = await this.categoryModel
          .findOne({ _id: new Types.ObjectId(dto.categoryId), type: 'live' })
          .select('_id')
          .lean()
          .exec();
        if (!category) throw new AppException('CATEGORY_NOT_FOUND', 400, 'Categoría no encontrada');
        channel.categoryId = category._id;
      }
    }
    if (dto.number !== undefined && dto.number !== channel.number) {
      const taken = await this.channelModel
        .findOne({ number: dto.number, _id: { $ne: channel._id } })
        .select('_id')
        .lean()
        .exec();
      if (taken) throw new AppException('CHANNEL_NUMBER_TAKEN', 409, 'Ya existe otro canal con ese número');
      channel.number = dto.number;
    }
    if (dto.isVisible !== undefined) channel.isVisible = dto.isVisible;
    if (dto.epgId !== undefined) {
      const epgId = dto.epgId.trim();
      channel.epgId = epgId === '' ? null : epgId;
    }
    await channel.save();
    return this.getAdminChannel(channelId);
  }
}
