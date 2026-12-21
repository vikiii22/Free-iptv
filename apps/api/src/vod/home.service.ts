import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app-exception.js';
import { FavoritesService } from '../favorites/favorites.service.js';
import { ChannelsService } from '../channels/channels.service.js';
import type {
  CreateHeroSlideDto,
  CreateHomeRowDto,
  HeroSlideAdminDto,
  HeroSlideListDto,
  HomeHeroDto,
  HomeRecentChannelDto,
  HomeResponseDto,
  HomeRowAdminDto,
  HomeRowDto,
  HomeRowListDto,
  UpdateHeroSlideDto,
  UpdateHomeRowDto,
} from './dto/home.dto.js';
import type { ContinueWatchingDto, VodCardDto } from './dto/vod.dto.js';
import { PlaybackSessionsService } from './playback-sessions.service.js';
import { HeroSlide } from './schemas/hero-slide.schema.js';
import { HomeRow, type HomeRowType } from './schemas/home-row.schema.js';
import { MediaItem } from './schemas/media-item.schema.js';
import { PlaybackSession } from './schemas/playback-session.schema.js';
import { isoOrNull, toVodCard, type MediaLike } from './vod.mapper.js';

interface HeroSlideLean {
  _id: unknown;
  title: string;
  subtitle?: string;
  mediaId?: Types.ObjectId | string | null;
  imageUrl?: string | null;
  ctaLabel?: string;
  order?: number;
  active?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

interface HomeRowLean {
  _id: unknown;
  title: string;
  type: HomeRowType;
  genre?: string;
  mediaIds?: Array<Types.ObjectId | string>;
  order?: number;
  active?: boolean;
  limit?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

function toHeroDto(slide: HeroSlideLean): HeroSlideAdminDto {
  return {
    id: String(slide._id),
    title: slide.title,
    subtitle: slide.subtitle ?? '',
    mediaId: slide.mediaId ? String(slide.mediaId) : null,
    imageUrl: slide.imageUrl ?? null,
    ctaLabel: slide.ctaLabel ?? '',
    order: slide.order ?? 0,
    active: slide.active !== false,
    createdAt: isoOrNull(slide.createdAt) ?? new Date().toISOString(),
    updatedAt: isoOrNull(slide.updatedAt) ?? new Date().toISOString(),
  };
}

function toRowAdminDto(row: HomeRowLean): HomeRowAdminDto {
  return {
    id: String(row._id),
    title: row.title,
    type: row.type,
    genre: row.genre ?? '',
    mediaIds: (row.mediaIds ?? []).map((id) => String(id)),
    order: row.order ?? 0,
    active: row.active !== false,
    limit: row.limit ?? 12,
    createdAt: isoOrNull(row.createdAt) ?? new Date().toISOString(),
    updatedAt: isoOrNull(row.updatedAt) ?? new Date().toISOString(),
  };
}

@Injectable()
export class HomeService {
  constructor(
    @InjectModel(HeroSlide.name) private readonly heroModel: Model<HeroSlide>,
    @InjectModel(HomeRow.name) private readonly rowModel: Model<HomeRow>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(PlaybackSession.name) private readonly sessionModel: Model<PlaybackSession>,
    private readonly favoritesService: FavoritesService,
    private readonly playbackSessions: PlaybackSessionsService,
    private readonly channelsService: ChannelsService,
  ) {}

  private async recentWatchedChannels(userId: string): Promise<HomeRecentChannelDto[]> {
    if (!isValidObjectId(userId)) return [];
    const sessions = (await this.sessionModel
      .find({ userId: new Types.ObjectId(userId), kind: 'live', channelId: { $ne: null } })
      .sort({ lastHeartbeatAt: -1, updatedAt: -1 })
      .limit(100)
      .select('channelId lastHeartbeatAt updatedAt createdAt')
      .lean()
      .exec()) as unknown as Array<{
      channelId?: unknown;
      lastHeartbeatAt?: Date | string;
      updatedAt?: Date | string;
      createdAt?: Date | string;
    }>;
    const watchedAt = new Map<string, Date>();
    for (const session of sessions) {
      if (!session.channelId) continue;
      const id = String(session.channelId);
      if (watchedAt.has(id)) continue;
      const raw = session.lastHeartbeatAt ?? session.updatedAt ?? session.createdAt ?? new Date();
      const date = raw instanceof Date ? raw : new Date(raw);
      watchedAt.set(id, Number.isNaN(date.getTime()) ? new Date() : date);
      if (watchedAt.size >= 10) break;
    }
    const orderedIds = [...watchedAt.keys()];
    if (orderedIds.length === 0) return [];
    const channels = await this.channelsService.getChannelsByIdsForUser(userId, orderedIds, {
      available: true,
      isVisible: true,
    });
    const byId = new Map(channels.map((channel) => [String(channel._id), channel]));
    return orderedIds
      .map((id) => byId.get(id))
      .filter((channel): channel is NonNullable<typeof channel> => Boolean(channel))
      .map((channel) => ({
        id: String(channel._id),
        number: Number(channel.number) || 0,
        name: String(channel.name ?? ''),
        logo: channel.logo ?? null,
        lastWatchedAt: (watchedAt.get(String(channel._id)) ?? new Date()).toISOString(),
      }));
  }

  private async loadVisibleMedia(ids: string[]): Promise<MediaLike[]> {
    const valid = [...new Set(ids.filter((id) => isValidObjectId(id)))];
    if (valid.length === 0) return [];
    return (await this.mediaModel
      .find({ _id: { $in: valid.map((id) => new Types.ObjectId(id)) }, available: true, isVisible: true })
      .lean()
      .exec()) as unknown as MediaLike[];
  }

  private async cardsForMedia(
    userId: string,
    docs: MediaLike[],
    favorites: Set<string>,
    options: { ranked?: boolean } = {},
  ): Promise<VodCardDto[]> {
    const progressMap = await this.playbackSessions.progressMapForMediaIds(
      userId,
      docs.map((doc) => String(doc._id)),
    );
    return docs.map((media, index) =>
      toVodCard(media, {
        isFavorite: favorites.has(String(media._id)),
        progress: progressMap.get(String(media._id)) ?? null,
        ...(options.ranked ? { rank: index + 1 } : {}),
      }),
    );
  }

  private async trendingMedia(limit: number): Promise<MediaLike[]> {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const playCounts = (await this.sessionModel
      .aggregate<{ _id: unknown; count: number }>([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$mediaId', count: { $sum: 1 } } },
      ])
      .exec()) as Array<{ _id: unknown; count: number }>;
    const countMap = new Map(playCounts.map((entry) => [String(entry._id), entry.count]));
    const docs = (await this.mediaModel
      .find({ available: true, isVisible: true })
      .sort({ popularity: -1, addedAt: -1, _id: 1 })
      .limit(Math.max(limit * 3, 30))
      .lean()
      .exec()) as unknown as MediaLike[];
    docs.sort((a, b) => {
      const diff = (countMap.get(String(b._id)) ?? 0) - (countMap.get(String(a._id)) ?? 0);
      if (diff !== 0) return diff;
      return (b.popularity ?? 0) - (a.popularity ?? 0);
    });
    return docs.slice(0, limit);
  }

  private async favoriteMedia(userId: string): Promise<MediaLike[]> {
    const favoriteIds = await this.favoritesService.getFavoriteIds(userId, 'media');
    const docs = await this.loadVisibleMedia([...favoriteIds]);
    return docs.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  }

  async getHome(user: AuthUser): Promise<HomeResponseDto> {
    const [slides, configuredRows, favorites, recentChannels] = await Promise.all([
      this.heroModel.find({ active: true }).sort({ order: 1, createdAt: 1, _id: 1 }).lean().exec() as unknown as Promise<HeroSlideLean[]>,
      this.rowModel.find({ active: true }).sort({ order: 1, createdAt: 1, _id: 1 }).lean().exec() as unknown as Promise<HomeRowLean[]>,
      this.favoritesService.getFavoriteIds(user.id, 'media'),
      this.recentWatchedChannels(user.id),
    ]);

    let hero: HomeHeroDto[] = [];
    if (slides.length > 0) {
      const slideMediaIds = slides
        .map((slide) => (slide.mediaId ? String(slide.mediaId) : ''))
        .filter(Boolean);
      const docs = await this.loadVisibleMedia(slideMediaIds);
      const byId = new Map(docs.map((media) => [String(media._id), media]));
      const cards = await this.cardsForMedia(
        user.id,
        slideMediaIds.map((id) => byId.get(id)).filter((media): media is MediaLike => Boolean(media)),
        favorites,
      );
      const cardById = new Map(cards.map((card) => [card.id, card]));
      hero = slides
        .filter((slide) => {
          const mediaId = slide.mediaId ? String(slide.mediaId) : null;
          return !mediaId || cardById.has(mediaId);
        })
        .map((slide) => {
        const mediaId = slide.mediaId ? String(slide.mediaId) : null;
        const card = mediaId ? cardById.get(mediaId) ?? null : null;
        return {
          id: String(slide._id),
          title: slide.title || card?.title || '',
          subtitle: slide.subtitle ?? (card?.overview ?? '').slice(0, 220),
          imageUrl: slide.imageUrl ?? card?.backdrop ?? card?.poster ?? null,
          ctaLabel: slide.ctaLabel ?? '',
          media: card,
        };
      });
    } else {
      const top = (await this.mediaModel
        .find({ available: true, isVisible: true })
        .sort({ popularity: -1, addedAt: -1, _id: 1 })
        .limit(5)
        .lean()
        .exec()) as unknown as MediaLike[];
      const cards = await this.cardsForMedia(user.id, top, favorites);
      hero = cards.map((card) => ({
        id: `auto:${card.id}`,
        title: card.title,
        subtitle: card.overview.slice(0, 220),
        imageUrl: card.backdrop ?? card.poster,
        ctaLabel: '',
        media: card,
      }));
    }

    let continueCache: ContinueWatchingDto[] | null = null;
    const getContinue = async (limit = 12): Promise<ContinueWatchingDto[]> => {
      if (!continueCache) continueCache = await this.playbackSessions.getContinueWatching(user.id, 20);
      return continueCache.slice(0, limit);
    };

    const buildConfiguredRow = async (row: HomeRowLean): Promise<HomeRowDto> => {
      const limit = Math.min(30, Math.max(1, row.limit ?? 12));
      const base = { id: String(row._id), title: row.title, type: row.type };
      if (row.type === 'continue') {
        const items = await getContinue(limit);
        return { ...base, items: items.map((item) => item.media) };
      }
      if (row.type === 'trending') {
        const docs = await this.trendingMedia(limit);
        return { ...base, items: await this.cardsForMedia(user.id, docs, favorites, { ranked: true }) };
      }
      if (row.type === 'recent') {
        const docs = (await this.mediaModel
          .find({ available: true, isVisible: true })
          .sort({ addedAt: -1, _id: -1 })
          .limit(limit)
          .lean()
          .exec()) as unknown as MediaLike[];
        return { ...base, items: await this.cardsForMedia(user.id, docs, favorites) };
      }
      if (row.type === 'genre') {
        const genre = (row.genre ?? '').trim();
        if (!genre) return { ...base, items: [] };
        const docs = (await this.mediaModel
          .find({ available: true, isVisible: true, genres: genre })
          .sort({ popularity: -1, addedAt: -1, _id: 1 })
          .limit(limit)
          .lean()
          .exec()) as unknown as MediaLike[];
        return { ...base, items: await this.cardsForMedia(user.id, docs, favorites) };
      }
      const ids = (row.mediaIds ?? []).map((id) => String(id));
      const docs = await this.loadVisibleMedia(ids);
      const byId = new Map(docs.map((media) => [String(media._id), media]));
      const ordered = ids
        .map((id) => byId.get(id))
        .filter((media): media is MediaLike => Boolean(media))
        .slice(0, limit);
      return { ...base, items: await this.cardsForMedia(user.id, ordered, favorites) };
    };

    const makeAutoFavoritesRow = async (): Promise<HomeRowDto | null> => {
      const docs = await this.favoriteMedia(user.id);
      if (docs.length === 0) return null;
      return {
        id: 'auto:favorites',
        title: 'Tus favoritos',
        type: 'manual',
        items: await this.cardsForMedia(user.id, docs.slice(0, 12), favorites),
      };
    };

    const makeAutoContinueRow = async (): Promise<HomeRowDto | null> => {
      const items = await getContinue(12);
      if (items.length === 0) return null;
      return { id: 'auto:continue', title: 'Seguir viendo', type: 'continue', items: items.map((item) => item.media) };
    };

    let rows: HomeRowDto[] = [];
    if (configuredRows.length > 0) {
      rows = await Promise.all(configuredRows.map((row) => buildConfiguredRow(row)));
      if (!configuredRows.some((row) => row.type === 'continue')) {
        const autoContinue = await makeAutoContinueRow();
        if (autoContinue) rows.unshift(autoContinue);
      }
      const hasFavoritesRow = rows.some((row) => row.id === 'auto:favorites' || row.type === 'manual');
      if (!hasFavoritesRow) {
        const autoFavorites = await makeAutoFavoritesRow();
        if (autoFavorites) rows.push(autoFavorites);
      }
    } else {
      // Inicio por defecto: hasta 3 filas VOD (seguir viendo, tendencias y recientes).
      const [autoContinue, trending, recentDocs] = await Promise.all([
        makeAutoContinueRow(),
        this.trendingMedia(10),
        this.mediaModel
          .find({ available: true, isVisible: true })
          .sort({ addedAt: -1, _id: -1 })
          .limit(12)
          .lean()
          .exec() as unknown as Promise<MediaLike[]>,
      ]);
      if (autoContinue) rows.push(autoContinue);
      if (trending.length > 0) {
        rows.push({
          id: 'auto:trending',
          title: 'Tendencias (Top 10)',
          type: 'trending',
          items: await this.cardsForMedia(user.id, trending, favorites, { ranked: true }),
        });
      }
      if (recentDocs.length > 0) {
        rows.push({
          id: 'auto:recent',
          title: 'Añadidas recientemente',
          type: 'recent',
          items: await this.cardsForMedia(user.id, recentDocs, favorites),
        });
      }
    }

    return { hero, recentChannels, rows };
  }

  // ── Admin: hero y filas ────────────────────────────────────────────────

  private async assertMediaExists(mediaId: string | null | undefined): Promise<Types.ObjectId | null> {
    if (!mediaId) return null;
    if (!isValidObjectId(mediaId)) throw new AppException('MEDIA_NOT_FOUND', 404, 'El contenido referenciado no existe');
    const exists = await this.mediaModel.findById(mediaId).select('_id').lean().exec();
    if (!exists) throw new AppException('MEDIA_NOT_FOUND', 404, 'El contenido referenciado no existe');
    return new Types.ObjectId(mediaId);
  }

  private async assertMediaIdsExist(mediaIds: string[] | undefined): Promise<Types.ObjectId[] | undefined> {
    if (mediaIds === undefined) return undefined;
    const unique = [...new Set(mediaIds)];
    if (unique.length === 0) return [];
    const invalid = unique.filter((id) => !isValidObjectId(id));
    if (invalid.length > 0) throw new AppException('MEDIA_NOT_FOUND', 404, 'Algún contenido referenciado no existe');
    const count = await this.mediaModel.countDocuments({ _id: { $in: unique.map((id) => new Types.ObjectId(id)) } }).exec();
    if (count !== unique.length) throw new AppException('MEDIA_NOT_FOUND', 404, 'Algún contenido referenciado no existe');
    return unique.map((id) => new Types.ObjectId(id));
  }

  async listHero(): Promise<HeroSlideListDto> {
    const slides = (await this.heroModel
      .find({})
      .sort({ order: 1, createdAt: 1, _id: 1 })
      .lean()
      .exec()) as unknown as HeroSlideLean[];
    return { items: slides.map(toHeroDto) };
  }

  async createHero(dto: CreateHeroSlideDto): Promise<HeroSlideAdminDto> {
    const mediaId = await this.assertMediaExists(dto.mediaId);
    const slide = await this.heroModel.create({
      title: dto.title.trim(),
      subtitle: dto.subtitle ?? '',
      mediaId,
      imageUrl: dto.imageUrl ?? null,
      ctaLabel: dto.ctaLabel ?? '',
      order: dto.order ?? 0,
      active: dto.active ?? true,
    });
    return toHeroDto(slide.toObject() as unknown as HeroSlideLean);
  }

  async updateHero(id: string, dto: UpdateHeroSlideDto): Promise<HeroSlideAdminDto> {
    if (!isValidObjectId(id)) throw new AppException('HERO_SLIDE_NOT_FOUND', 404, 'Slide no encontrado');
    const slide = await this.heroModel.findById(id).exec();
    if (!slide) throw new AppException('HERO_SLIDE_NOT_FOUND', 404, 'Slide no encontrado');
    if (dto.title !== undefined) slide.title = dto.title.trim();
    if (dto.subtitle !== undefined) slide.subtitle = dto.subtitle;
    if (dto.mediaId !== undefined) slide.mediaId = await this.assertMediaExists(dto.mediaId);
    if (dto.imageUrl !== undefined) slide.imageUrl = dto.imageUrl;
    if (dto.ctaLabel !== undefined) slide.ctaLabel = dto.ctaLabel;
    if (dto.order !== undefined) slide.order = dto.order;
    if (dto.active !== undefined) slide.active = dto.active;
    await slide.save();
    return toHeroDto(slide.toObject() as unknown as HeroSlideLean);
  }

  async deleteHero(id: string): Promise<void> {
    if (!isValidObjectId(id)) throw new AppException('HERO_SLIDE_NOT_FOUND', 404, 'Slide no encontrado');
    const result = await this.heroModel.deleteOne({ _id: id }).exec();
    if (result.deletedCount === 0) throw new AppException('HERO_SLIDE_NOT_FOUND', 404, 'Slide no encontrado');
  }

  async listRows(): Promise<HomeRowListDto> {
    const rows = (await this.rowModel
      .find({})
      .sort({ order: 1, createdAt: 1, _id: 1 })
      .lean()
      .exec()) as unknown as HomeRowLean[];
    return { items: rows.map(toRowAdminDto) };
  }

  async createRow(dto: CreateHomeRowDto): Promise<HomeRowAdminDto> {
    if (dto.type === 'genre' && !(dto.genre ?? '').trim()) {
      throw new AppException('VALIDATION_ERROR', 400, 'genre es obligatorio para filas de tipo genre');
    }
    const mediaIds = await this.assertMediaIdsExist(dto.mediaIds);
    const row = await this.rowModel.create({
      title: dto.title.trim(),
      type: dto.type,
      genre: dto.genre ?? '',
      mediaIds: mediaIds ?? [],
      order: dto.order ?? 0,
      active: dto.active ?? true,
      limit: dto.limit ?? 12,
    });
    return toRowAdminDto(row.toObject() as unknown as HomeRowLean);
  }

  async updateRow(id: string, dto: UpdateHomeRowDto): Promise<HomeRowAdminDto> {
    if (!isValidObjectId(id)) throw new AppException('HOME_ROW_NOT_FOUND', 404, 'Fila no encontrada');
    const row = await this.rowModel.findById(id).exec();
    if (!row) throw new AppException('HOME_ROW_NOT_FOUND', 404, 'Fila no encontrada');
    if (dto.title !== undefined) row.title = dto.title.trim();
    if (dto.type !== undefined) row.type = dto.type;
    if (dto.genre !== undefined) row.genre = dto.genre;
    if (row.type === 'genre' && !(row.genre ?? '').trim()) {
      throw new AppException('VALIDATION_ERROR', 400, 'genre es obligatorio para filas de tipo genre');
    }
    if (dto.mediaIds !== undefined) row.mediaIds = (await this.assertMediaIdsExist(dto.mediaIds)) ?? [];
    if (dto.order !== undefined) row.order = dto.order;
    if (dto.active !== undefined) row.active = dto.active;
    if (dto.limit !== undefined) row.limit = dto.limit;
    await row.save();
    return toRowAdminDto(row.toObject() as unknown as HomeRowLean);
  }

  async deleteRow(id: string): Promise<void> {
    if (!isValidObjectId(id)) throw new AppException('HOME_ROW_NOT_FOUND', 404, 'Fila no encontrada');
    const result = await this.rowModel.deleteOne({ _id: id }).exec();
    if (result.deletedCount === 0) throw new AppException('HOME_ROW_NOT_FOUND', 404, 'Fila no encontrada');
  }
}
