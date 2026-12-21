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
import { Channel, type ChannelOffer } from './schemas/channel.schema.js';
import { PlansService } from '../plans/plans.service.js';
import { PersonalDataService, type PersonalDoc } from '../users/personal-data.service.js';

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

export interface AccessibleChannelOptions {
  available?: boolean;
  isVisible?: boolean;
  applyPlan?: boolean;
  search?: string;
  categoryId?: string;
  epgId?: string;
  epgIds?: string[];
  sourceIds?: Set<string>;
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

const GLOBAL_OWNER_FILTER = { $or: [{ ownerId: null }, { ownerId: { $exists: false } }] };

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
    private readonly personalData: PersonalDataService,
  ) {}

  async getAllowedSourceIds(userId?: string): Promise<Set<string>> {
    const sources = await this.sourceModel
      .find({ enabled: true, ...GLOBAL_OWNER_FILTER })
      .select('_id')
      .lean()
      .exec();
    const ids = new Set(sources.map((source) => String(source._id)));
    if (userId) {
      const personal = await this.personalData.getPersonal(userId);
      for (const source of personal.sources) {
        if (source.enabled !== false) ids.add(String(source._id));
      }
    }
    return ids;
  }

  async getSourceInfoMap(allowedIds?: Set<string>, userId?: string): Promise<Map<string, SourceInfo>> {
    if (allowedIds && allowedIds.size === 0) return new Map();
    const filter: Record<string, unknown> = { ...GLOBAL_OWNER_FILTER };
    if (allowedIds) {
      filter._id = {
        $in: [...allowedIds].filter(isValidObjectId).map((id) => new Types.ObjectId(id)),
      };
    }
    const globalSources = await this.sourceModel
      .find(filter)
      .select('_id name enabled priority createdAt')
      .lean()
      .exec();
    const personalSources: Array<{ source: PersonalDoc; ownerId: string }> = [];
    if (userId) {
      const personal = await this.personalData.getPersonal(userId);
      for (const source of personal.sources) {
        personalSources.push({ source, ownerId: userId });
      }
    } else if (!allowedIds) {
      const users = await this.personalData.listUsersWithPersonal();
      for (const user of users) {
        for (const source of user.sources) personalSources.push({ source, ownerId: user.userId });
      }
    }
    const map = new Map<string, SourceInfo>();
    for (const source of globalSources) {
      map.set(String(source._id), {
        id: String(source._id),
        name: source.name,
        enabled: source.enabled,
        priority: source.priority,
        createdAt: source.createdAt ?? null,
      });
    }
    for (const { source } of personalSources) {
      const id = String(source._id);
      if (allowedIds && !allowedIds.has(id)) continue;
      map.set(id, {
        id,
        name: String(source.name ?? ''),
        enabled: source.enabled !== false,
        priority: typeof source.priority === 'number' ? source.priority : 100,
        createdAt: (source.createdAt as Date | null | undefined) ?? null,
      });
    }
    return map;
  }

  private isOfferAllowed(channel: PersonalDoc, allowedIds: Set<string>): boolean {
    return (channel.offers ?? []).some((offer: PersonalDoc) => allowedIds.has(String(offer.sourceId)));
  }

  private async getGlobalChannels(): Promise<PersonalDoc[]> {
    return (await this.channelModel
      .find(GLOBAL_OWNER_FILTER)
      .lean()
      .exec()) as unknown as PersonalDoc[];
  }

  private async getPersonalChannels(userId?: string): Promise<PersonalDoc[]> {
    if (!userId || !isValidObjectId(userId)) return [];
    return (await this.personalData.getPersonal(userId)).channels;
  }

  private async getLiveCategoriesForUser(userId?: string): Promise<PersonalDoc[]> {
    const globalCategories = (await this.categoryModel
      .find({ type: 'live', visible: true, ...GLOBAL_OWNER_FILTER })
      .sort({ sort: 1, name: 1 })
      .lean()
      .exec()) as unknown as PersonalDoc[];
    const personal = await this.getPersonalChannelsAndCategories(userId);
    const personalCategories = personal.categories.filter(
      (category) => category.type === 'live' && category.visible !== false,
    );
    return [...globalCategories, ...personalCategories].sort(
      (first, second) =>
        (Number(first.sort) || 0) - (Number(second.sort) || 0) ||
        String(first.name ?? '').localeCompare(String(second.name ?? '')),
    );
  }

  private async getPersonalChannelsAndCategories(
    userId?: string,
  ): Promise<{ channels: PersonalDoc[]; categories: PersonalDoc[] }> {
    if (!userId || !isValidObjectId(userId)) return { channels: [], categories: [] };
    const personal = await this.personalData.getPersonal(userId);
    return { channels: personal.channels, categories: personal.categories };
  }

  private async getCategoryNameMap(
    categoryIds: Array<string | null | undefined>,
    userId?: string,
  ): Promise<Map<string, string>> {
    const ids = new Set(categoryIds.filter((id): id is string => Boolean(id)));
    if (ids.size === 0) return new Map();
    const result = new Map<string, string>();
    const globalCategories = await this.categoryModel
      .find({
        _id: { $in: [...ids].filter(isValidObjectId).map((id) => new Types.ObjectId(id)) },
        ...GLOBAL_OWNER_FILTER,
      })
      .select('_id name')
      .lean()
      .exec();
    for (const category of globalCategories) result.set(String(category._id), category.name);
    if (ids.size > result.size) {
      const personal = await this.personalData.getPersonal(userId ?? '');
      for (const category of personal.categories) {
        const id = String(category._id);
        if (ids.has(id) && !result.has(id)) result.set(id, String(category.name ?? ''));
      }
    }
    return result;
  }

  async getAccessibleChannels(
    userId: string | undefined,
    options: AccessibleChannelOptions = {},
  ): Promise<PersonalDoc[]> {
    const allowedIds = options.sourceIds ?? (await this.getAllowedSourceIds(userId));
    if (allowedIds.size === 0) return [];
    const plan =
      options.applyPlan && userId ? await this.plansService.resolveForUser(userId) : null;
    const [globalChannels, personal] = await Promise.all([
      this.getGlobalChannels(),
      this.getPersonalChannelsAndCategories(userId),
    ]);
    const channels = [...globalChannels, ...personal.channels];
    const searchRegex = options.search?.trim()
      ? (() => {
          const pattern = buildChannelSearchPattern(options.search ?? '');
          return pattern ? new RegExp(pattern, 'i') : null;
        })()
      : null;
    let categoryIds: Set<string> | null = null;
    if (searchRegex) {
      const categories = await this.getLiveCategoriesForUser(userId);
      categoryIds = new Set(
        categories
          .filter((category) => searchRegex.test(String(category.name ?? '')))
          .map((category) => String(category._id)),
      );
    }
    const epgSet = options.epgIds ? new Set(options.epgIds) : null;
    const filtered = channels.filter((channel) => {
      if (options.available && !channel.available) return false;
      if (options.isVisible && !channel.isVisible) return false;
      if (!this.isOfferAllowed(channel, allowedIds)) return false;
      if (options.categoryId && String(channel.categoryId ?? '') !== options.categoryId) return false;
      if (options.epgId && String(channel.epgId ?? '') !== options.epgId) return false;
      if (epgSet && !epgSet.has(String(channel.epgId ?? ''))) return false;
      if (plan) {
        const allowed = this.plansService.canAccessChannel(plan, {
          id: String(channel._id),
          categoryId: channel.categoryId ? String(channel.categoryId) : null,
        });
        if (!allowed) return false;
      }
      if (searchRegex) {
        const directMatch =
          searchRegex.test(String(channel.name ?? '')) ||
          searchRegex.test(String(channel.tvgId ?? '')) ||
          searchRegex.test(String(channel.groupTitle ?? ''));
        const categoryMatch = categoryIds
          ? categoryIds.has(String(channel.categoryId ?? ''))
          : false;
        if (!directMatch && !categoryMatch) return false;
      }
      return true;
    });
    return filtered.sort((first, second) => (Number(first.number) || 0) - (Number(second.number) || 0));
  }

  async findChannelForUser(
    userId: string | undefined,
    channelId: string,
    options: {
      available?: boolean;
      isVisible?: boolean;
      applyPlan?: boolean;
      sourceIds?: Set<string>;
    } = {},
  ): Promise<PersonalDoc | null> {
    if (!isValidObjectId(channelId)) return null;
    const channelOid = new Types.ObjectId(channelId);
    let channel = (await this.channelModel
      .findOne({ _id: channelOid, ...GLOBAL_OWNER_FILTER })
      .lean()
      .exec()) as unknown as PersonalDoc | null;
    if (!channel && userId) {
      const personal = await this.personalData.getPersonal(userId);
      channel = personal.channels.find((item) => String(item._id) === channelId) ?? null;
    }
    if (!channel) return null;
    const allowedIds = options.sourceIds ?? (await this.getAllowedSourceIds(userId));
    if (!this.isOfferAllowed(channel, allowedIds)) return null;
    if (options.available && !channel.available) return null;
    if (options.isVisible && !channel.isVisible) return null;
    if (options.applyPlan && userId) {
      const plan = await this.plansService.resolveForUser(userId);
      if (
        !this.plansService.canAccessChannel(plan, {
          id: String(channel._id),
          categoryId: channel.categoryId ? String(channel.categoryId) : null,
        })
      ) {
        return null;
      }
    }
    return channel;
  }

  async getChannelsByIdsForUser(
    userId: string | undefined,
    channelIds: string[],
    options: { available?: boolean; isVisible?: boolean } = {},
  ): Promise<PersonalDoc[]> {
    const wanted = new Set(channelIds.filter(isValidObjectId));
    if (wanted.size === 0) return [];
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const [globalChannels, personal] = await Promise.all([
      this.getGlobalChannels(),
      this.getPersonalChannelsAndCategories(userId),
    ]);
    return [...globalChannels, ...personal.channels]
      .filter((channel) => {
        if (!wanted.has(String(channel._id))) return false;
        if (options.available && !channel.available) return false;
        if (options.isVisible && !channel.isVisible) return false;
        return this.isOfferAllowed(channel, allowedIds);
      })
      .sort((first, second) => (Number(first.number) || 0) - (Number(second.number) || 0));
  }

  async getChannelCategories(userId?: string): Promise<LiveChannelCategoryDto[]> {
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const [channels, categories] = await Promise.all([
      this.getAccessibleChannels(userId, {
        available: true,
        isVisible: true,
        applyPlan: Boolean(userId),
        sourceIds: allowedIds,
      }),
      this.getLiveCategoriesForUser(userId),
    ]);
    const countMap = new Map<string, number>();
    for (const channel of channels) {
      if (!channel.categoryId) continue;
      const key = String(channel.categoryId);
      countMap.set(key, (countMap.get(key) ?? 0) + 1);
    }
    return categories
      .map((category) => ({
        id: String(category._id),
        name: String(category.name ?? ''),
        slug: String(category.slug ?? ''),
        count: countMap.get(String(category._id)) ?? 0,
      }))
      .sort((first, second) => {
        const firstCategory = categories.find((item) => String(item._id) === first.id);
        const secondCategory = categories.find((item) => String(item._id) === second.id);
        return (
          (Number(firstCategory?.sort) || 0) - (Number(secondCategory?.sort) || 0) ||
          first.name.localeCompare(second.name)
        );
      })
      .filter((category) => category.count > 0);
  }

  async listForUser(userId: string, query: ListChannelsQueryDto): Promise<LiveChannelDto[]> {
    const favoriteIds = await this.favoritesService.getFavoriteIds(userId, 'channel');
    if (query.favoritesOnly && favoriteIds.size === 0) return [];

    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return [];
    const [channelsAll, sourceMap, categoryNames] = await Promise.all([
      this.getAccessibleChannels(userId, {
        available: true,
        isVisible: true,
        applyPlan: true,
        search: query.search,
        categoryId: query.categoryId,
        sourceIds: allowedIds,
      }),
      this.getSourceInfoMap(allowedIds, userId),
      this.getCategoryNameMap([], userId),
    ]);
    let channels = channelsAll;
    if (query.favoritesOnly) {
      channels = channels.filter((channel) => favoriteIds.has(String(channel._id)));
    }
    channels = channels.slice(0, 2000);
    // Completar nombres de categoría solo para los canales devueltos.
    const extraNames = await this.getCategoryNameMap(
      channels.map((channel) => (channel.categoryId ? String(channel.categoryId) : null)),
      userId,
    );
    for (const [id, name] of extraNames) categoryNames.set(id, name);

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
      const active = pickPlayableOffer((channel.offers ?? []) as ChannelOffer[], sourceMap);
      const program = channel.epgId ? currentPrograms.get(String(channel.epgId)) : undefined;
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
        number: Number(channel.number) || 0,
        name: String(channel.name ?? ''),
        logo: channel.logo ?? null,
        categoryId: channel.categoryId ? String(channel.categoryId) : null,
        categoryName: channel.categoryId
          ? categoryNames.get(String(channel.categoryId)) ?? null
          : null,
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
    const channel = await this.findChannelForUser(userId, channelId, {
      isVisible: true,
      applyPlan: true,
      sourceIds: allowedIds,
    });
    if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const result = await this.favoritesService.setFavorite(userId, 'channel', channelId, favorite);
    return { favorite: result };
  }

  /** Resolución de stream para el addon interno. Nunca debe exponerse directamente por HTTP. */
  async getPlayableStream(channelId: string, userId?: string): Promise<PlayableChannelStream | null> {
    if (!isValidObjectId(channelId)) return null;
    const allowedIds = await this.getAllowedSourceIds(userId);
    if (allowedIds.size === 0) return null;
    const channel = await this.findChannelForUser(userId, channelId, {
      available: true,
      isVisible: true,
      sourceIds: allowedIds,
    });
    if (!channel) return null;
    const sourceMap = await this.getSourceInfoMap(allowedIds, userId);
    const active = pickPlayableOffer((channel.offers ?? []) as ChannelOffer[], sourceMap);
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
      channelName: String(channel.name ?? ''),
      channelNumber: Number(channel.number) || 0,
      url,
      headers,
      catchup: active.catchup,
      logo: channel.logo ?? null,
      categoryId: channel.categoryId ? String(channel.categoryId) : null,
    };
  }

  private toAdminDto(
    channel: PersonalDoc,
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
      dedupeKey: String(channel.dedupeKey ?? ''),
      name: String(channel.name ?? ''),
      number: Number(channel.number) || 0,
      logo: channel.logo ?? null,
      categoryId: channel.categoryId ? String(channel.categoryId) : null,
      categoryName: channel.categoryId ? categoryNames.get(String(channel.categoryId)) ?? null : null,
      tvgId: channel.tvgId ?? null,
      epgId: channel.epgId ?? null,
      language: channel.language ?? null,
      groupTitle: channel.groupTitle ?? '',
      isVisible: Boolean(channel.isVisible),
      available: Boolean(channel.available),
      health: {
        status: health.status,
        lastCheckedAt: isoOrNull(health.lastCheckedAt),
        lastError: health.lastError ?? null,
        latencyMs: health.latencyMs ?? null,
        consecutiveFailures: health.consecutiveFailures ?? 0,
      },
      offers: (channel.offers ?? [])
        .map((offer: PersonalDoc) => {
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
        .sort((first: AdminChannelDto['offers'][number], second: AdminChannelDto['offers'][number]) =>
          (first.priority ?? 99999) - (second.priority ?? 99999),
        ),
    };
  }

  async adminList(query: AdminListChannelsQueryDto): Promise<AdminChannelDto[]> {
    const search = query.search?.trim().toLowerCase();
    if (query.sourceId && !isValidObjectId(query.sourceId)) {
      throw new AppException('VALIDATION_ERROR', 400, 'sourceId no es válido');
    }
    const [globalChannels, users, sourceMap] = await Promise.all([
      this.getGlobalChannels(),
      this.personalData.listUsersWithPersonal(),
      this.getSourceInfoMap(),
    ]);
    const categoryNames = new Map<string, string>();
    const globalCategories = (await this.categoryModel
      .find(GLOBAL_OWNER_FILTER)
      .select('_id name')
      .lean()
      .exec()) as unknown as PersonalDoc[];
    for (const category of globalCategories) categoryNames.set(String(category._id), String(category.name ?? ''));
    const allChannels = [...globalChannels];
    for (const user of users) {
      for (const category of user.categories) {
        categoryNames.set(String(category._id), String(category.name ?? ''));
      }
      for (const channel of user.channels) allChannels.push(channel);
    }
    const filtered = allChannels.filter((channel) => {
      if (search) {
        const name = String(channel.name ?? '').toLowerCase();
        const tvgId = String(channel.tvgId ?? '').toLowerCase();
        if (!name.includes(search) && !tvgId.includes(search)) return false;
      }
      if (query.available !== undefined && Boolean(channel.available) !== query.available) return false;
      if (
        query.sourceId &&
        !(channel.offers ?? []).some((offer: PersonalDoc) => String(offer.sourceId) === query.sourceId)
      ) {
        return false;
      }
      return true;
    });
    return filtered
      .sort((first, second) => (Number(first.number) || 0) - (Number(second.number) || 0))
      .slice(0, 5000)
      .map((channel) => this.toAdminDto(channel, categoryNames, sourceMap));
  }

  private async getAdminChannel(channelId: string): Promise<AdminChannelDto> {
    const channelOid = new Types.ObjectId(channelId);
    const globalChannel = (await this.channelModel
      .findOne({ _id: channelOid, ...GLOBAL_OWNER_FILTER })
      .lean()
      .exec()) as unknown as PersonalDoc | null;
    let channel: PersonalDoc | null = globalChannel;
    let ownerUserId: string | undefined;
    if (!channel) {
      const owner = await this.personalData.findUserByChannelId(channelId);
      if (owner) {
        ownerUserId = owner.userId;
        channel = owner.channels.find((item) => String(item._id) === channelId) ?? null;
      }
    }
    if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const [sourceMap, globalNames] = await Promise.all([
      this.getSourceInfoMap(undefined, ownerUserId),
      this.getCategoryNameMap([channel.categoryId ? String(channel.categoryId) : null], ownerUserId),
    ]);
    return this.toAdminDto(channel, globalNames, sourceMap);
  }

  async adminUpdate(channelId: string, dto: UpdateAdminChannelDto): Promise<AdminChannelDto> {
    if (!isValidObjectId(channelId)) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    const channelOid = new Types.ObjectId(channelId);
    const globalChannel = await this.channelModel
      .findOne({ _id: channelOid, ...GLOBAL_OWNER_FILTER })
      .exec();
    if (globalChannel) {
      if (dto.name !== undefined) globalChannel.name = dto.name.trim();
      if (dto.logo !== undefined) {
        const logo = dto.logo.trim();
        if (logo === '') globalChannel.logo = null;
        else if (isAllowedLogoUrl(logo)) globalChannel.logo = logo;
        else throw new AppException('INVALID_LOGO_URL', 400, 'La URL del logo no es válida');
      }
      if (dto.categoryId !== undefined) {
        if (dto.categoryId === null || dto.categoryId === '') {
          globalChannel.categoryId = null;
        } else {
          if (!isValidObjectId(dto.categoryId)) {
            throw new AppException('CATEGORY_NOT_FOUND', 400, 'Categoría no encontrada');
          }
          const category = await this.categoryModel
            .findOne({ _id: new Types.ObjectId(dto.categoryId), type: 'live', ...GLOBAL_OWNER_FILTER })
            .select('_id')
            .lean()
            .exec();
          if (!category) throw new AppException('CATEGORY_NOT_FOUND', 400, 'Categoría no encontrada');
          globalChannel.categoryId = category._id as Types.ObjectId;
        }
      }
      if (dto.number !== undefined && dto.number !== globalChannel.number) {
        const taken = await this.channelModel
          .findOne({ number: dto.number, ...GLOBAL_OWNER_FILTER, _id: { $ne: globalChannel._id } })
          .select('_id')
          .lean()
          .exec();
        if (taken) throw new AppException('CHANNEL_NUMBER_TAKEN', 409, 'Ya existe otro canal con ese número');
        globalChannel.number = dto.number;
      }
      if (dto.isVisible !== undefined) globalChannel.isVisible = dto.isVisible;
      if (dto.epgId !== undefined) {
        const epgId = dto.epgId.trim();
        globalChannel.epgId = epgId === '' ? null : epgId;
      }
      await globalChannel.save();
      return this.getAdminChannel(channelId);
    }

    const owner = await this.personalData.findUserByChannelId(channelId);
    if (!owner) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
    await this.personalData.mutatePersonal(owner.userId, async (personal) => {
      const channel = personal.channels.find((item) => String(item._id) === channelId);
      if (!channel) throw new AppException('CHANNEL_NOT_FOUND', 404, 'Canal no encontrado');
      if (dto.name !== undefined) channel.name = dto.name.trim();
      if (dto.logo !== undefined) {
        const logo = dto.logo.trim();
        if (logo === '') channel.logo = null;
        else if (isAllowedLogoUrl(logo)) channel.logo = logo;
        else throw new AppException('INVALID_LOGO_URL', 400, 'La URL del logo no es válida');
      }
      if (dto.categoryId !== undefined) {
        if (dto.categoryId === null || dto.categoryId === '') {
          channel.categoryId = null;
        } else {
          if (!isValidObjectId(dto.categoryId)) {
            throw new AppException('CATEGORY_NOT_FOUND', 400, 'Categoría no encontrada');
          }
          const categoryId = dto.categoryId;
          const inPersonal = personal.categories.some(
            (category) =>
              String(category._id) === categoryId &&
              category.type === 'live' &&
              category.visible !== false,
          );
          let inGlobal = false;
          if (!inPersonal) {
            inGlobal = Boolean(
              await this.categoryModel
                .findOne({
                  _id: new Types.ObjectId(categoryId),
                  type: 'live',
                  ...GLOBAL_OWNER_FILTER,
                })
                .select('_id')
                .lean()
                .exec(),
            );
          }
          if (!inPersonal && !inGlobal) {
            throw new AppException('CATEGORY_NOT_FOUND', 400, 'Categoría no encontrada');
          }
          channel.categoryId = new Types.ObjectId(categoryId);
        }
      }
      if (dto.number !== undefined && dto.number !== channel.number) {
        const takenPersonal = personal.channels.some(
          (item) => String(item._id) !== channelId && item.number === dto.number,
        );
        const takenGlobal = Boolean(
          await this.channelModel
            .exists({ number: dto.number, ...GLOBAL_OWNER_FILTER })
            .exec(),
        );
        if (takenPersonal || takenGlobal) {
          throw new AppException('CHANNEL_NUMBER_TAKEN', 409, 'Ya existe otro canal con ese número');
        }
        channel.number = dto.number;
      }
      if (dto.isVisible !== undefined) channel.isVisible = dto.isVisible;
      if (dto.epgId !== undefined) {
        const epgId = dto.epgId.trim();
        channel.epgId = epgId === '' ? null : epgId;
      }
      channel.updatedAt = new Date();
    });
    return this.getAdminChannel(channelId);
  }
}
