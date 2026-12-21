import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import type { UpdateAdminVodDto } from '../admin/dto/admin-panel.dto.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { pickPlayableOffer, type SourcePriorityLike } from '../channels/channel-offers.js';
import { AppException } from '../common/app-exception.js';
import { FavoritesService } from '../favorites/favorites.service.js';
import { Source } from '../sources/schemas/source.schema.js';
import type {
  AdminVodItemDto,
  AdminVodListDto,
  AdminVodListQueryDto,
  MyListDto,
  VodCardDto,
  VodDetailDto,
  VodEpisodeDto,
  VodListDto,
  VodListQueryDto,
  VodSeasonDto,
} from './dto/vod.dto.js';
import { ParentalService } from './parental.service.js';
import { PlaybackSessionsService } from './playback-sessions.service.js';
import { MediaItem } from './schemas/media-item.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import { slugify } from '../sources/m3u/m3u.classifier.js';
import {
  episodeKey,
  isoOrNull,
  toVodCard,
  type EpisodeLikeMedia,
  type MediaLike,
} from './vod.mapper.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveSort(sort: VodListQueryDto['sort']): Record<string, 1 | -1> {
  switch (sort) {
    case 'popular':
      return { popularity: -1, _id: -1 };
    case 'title':
      return { title: 1, _id: 1 };
    case 'rating':
      return { popularity: -1, title: 1, _id: 1 };
    case 'recent':
    default:
      return { addedAt: -1, _id: -1 };
  }
}

@Injectable()
export class VodService {
  constructor(
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    private readonly favoritesService: FavoritesService,
    private readonly playbackSessions: PlaybackSessionsService,
    private readonly parental: ParentalService,
    private readonly personalData: PersonalDataService,
  ) {}

  private async sourceInfoMap(): Promise<Map<string, SourcePriorityLike>> {
    const sources = await this.sourceModel
      .find({})
      .select('_id name enabled priority createdAt')
      .lean()
      .exec();
    return new Map(
      sources.map((source) => [
        String(source._id),
        {
          id: String(source._id),
          enabled: Boolean(source.enabled),
          priority: typeof source.priority === 'number' ? source.priority : 0,
          createdAt: (source as { createdAt?: Date | null }).createdAt ?? null,
        },
      ]),
    );
  }

  private canPlayEpisode(
    episode: EpisodeLikeMedia,
    sources: Map<string, SourcePriorityLike>,
  ): boolean {
    return (
      pickPlayableOffer(
        (episode.offers ?? []) as Array<{ sourceId: Types.ObjectId | string; healthy?: boolean | null }>,
        sources,
      ) !== null
    );
  }

  private async buildFacets(): Promise<VodListDto['facets']> {
    const base = { available: true, isVisible: true };
    const [genres, years, languages] = await Promise.all([
      this.mediaModel.distinct('genres', base).exec(),
      this.mediaModel.distinct('year', base).exec(),
      this.mediaModel.distinct('languages', base).exec(),
    ]);
    const cleanStrings = (values: unknown[]): string[] =>
      [...new Set(values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0))]
        .sort((a, b) => a.localeCompare(b, 'es'));
    const cleanYears = [...new Set(years.filter((value): value is number => typeof value === 'number' && value > 0))]
      .sort((a, b) => b - a);
    return {
      genres: cleanStrings(genres),
      years: cleanYears,
      languages: cleanStrings(languages),
    };
  }

  async list(user: AuthUser, query: VodListQueryDto): Promise<VodListDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter: Record<string, unknown> = { available: true, isVisible: true };
    const search = query.search?.trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ title: regex }, { originalTitle: regex }];
    }
    if (query.kind) filter.kind = query.kind;
    if (query.genre?.trim()) filter.genres = query.genre.trim();
    if (query.language?.trim()) filter.languages = query.language.trim();
    if (query.year !== undefined) filter.year = query.year;

    const [docs, total, facets] = await Promise.all([
      this.mediaModel
        .find(filter)
        .sort(resolveSort(query.sort))
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec() as unknown as Promise<MediaLike[]>,
      this.mediaModel.countDocuments(filter).exec(),
      this.buildFacets(),
    ]);
    const ids = docs.map((media) => String(media._id));
    const [favorites, progressMap] = await Promise.all([
      this.favoritesService.getFavoriteIds(user.id, 'media'),
      this.playbackSessions.progressMapForMediaIds(user.id, ids),
    ]);
    const items = docs.map((media) =>
      toVodCard(media, {
        isFavorite: favorites.has(String(media._id)),
        progress: progressMap.get(String(media._id)) ?? null,
      }),
    );
    return {
      items,
      total,
      page,
      limit,
      hasMore: page * limit < total,
      facets,
    };
  }

  async detail(user: AuthUser, id: string): Promise<VodDetailDto> {
    if (!isValidObjectId(id)) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const media = (await this.mediaModel
      .findOne({ _id: new Types.ObjectId(id), available: true, isVisible: true })
      .lean()
      .exec()) as unknown as MediaLike | null;
    if (!media) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');

    const [favorites, progress, episodeProgress, sources, parentalLocked] = await Promise.all([
      this.favoritesService.getFavoriteIds(user.id, 'media'),
      this.playbackSessions.latestProgressForMedia(user.id, id),
      this.playbackSessions.episodeProgressMap(user.id, id),
      this.sourceInfoMap(),
      this.parental.isLocked(user.id, toVodCard(media, { isFavorite: false }).effectiveAgeRating),
    ]);

    const seasons: VodSeasonDto[] = [...(media.seasons ?? [])]
      .sort((a, b) => a.seasonNumber - b.seasonNumber)
      .map((season) => {
        const episodes: VodEpisodeDto[] = [...season.episodes]
          .sort((a, b) => a.episodeNumber - b.episodeNumber)
          .map((episode) => {
            const key = episodeKey(season.seasonNumber, episode.episodeNumber);
            return {
              id: key,
              episodeNumber: episode.episodeNumber,
              title: episode.title,
              overview: episode.overview ?? '',
              still: episode.still ?? null,
              runtimeMinutes: episode.runtimeMinutes ?? null,
              airDate: isoOrNull(episode.airDate),
              available: this.canPlayEpisode(episode, sources),
              progress: episodeProgress.get(key) ?? null,
            };
          });
        return { seasonNumber: season.seasonNumber, episodes };
      });

    const base = toVodCard(media, {
      isFavorite: favorites.has(String(media._id)),
      progress,
    });
    return {
      ...base,
      countries: media.countries ?? [],
      cast: media.cast ?? [],
      director: media.director ?? [],
      tmdbId: media.tmdbId ?? null,
      trailerUrl: media.trailerUrl ?? null,
      parentalLocked,
      seasons,
    };
  }

  async setFavorite(user: AuthUser, id: string, favorite: boolean): Promise<{ favorite: boolean }> {
    if (!isValidObjectId(id)) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const exists = await this.mediaModel
      .findOne({ _id: new Types.ObjectId(id), available: true, isVisible: true })
      .select('_id')
      .lean()
      .exec();
    if (!exists) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const result = await this.favoritesService.setFavorite(user.id, 'media', id, favorite);
    return { favorite: result };
  }

  async myList(user: AuthUser): Promise<MyListDto> {
    const [channelFavoriteIds, mediaFavoriteIds] = await Promise.all([
      this.favoritesService.getFavoriteIds(user.id, 'channel'),
      this.favoritesService.getFavoriteIds(user.id, 'media'),
    ]);
    const channelOids = [...channelFavoriteIds].filter((id) => isValidObjectId(id)).map((id) => new Types.ObjectId(id));
    let channels = channelOids.length
      ? ((await this.channelModel
          .find({ _id: { $in: channelOids }, ownerId: null, available: true, isVisible: true })
          .select('_id number name logo')
          .lean()
          .exec()) as unknown as Array<Record<string, any>>)
      : [];
    if (channelOids.length > 0) {
      const personal = await this.personalData.getPersonal(user.id);
      const wanted = new Set(channelOids.map((id) => String(id)));
      const embedded = personal.channels
        .filter(
          (channel) =>
            wanted.has(String(channel._id)) &&
            Boolean(channel.available) &&
            Boolean(channel.isVisible),
        )
        .map((channel) => ({
          _id: channel._id,
          number: channel.number,
          name: channel.name,
          logo: channel.logo ?? null,
        }));
      channels = [...channels, ...embedded];
    }
    channels.sort(
      (first, second) =>
        (Number(first.number) || 0) - (Number(second.number) || 0) ||
        String(first._id).localeCompare(String(second._id)),
    );
    const mediaOids = [...mediaFavoriteIds].filter((id) => isValidObjectId(id)).map((id) => new Types.ObjectId(id));
    const mediaDocs = mediaOids.length
      ? ((await this.mediaModel
          .find({ _id: { $in: mediaOids }, available: true, isVisible: true })
          .sort({ addedAt: -1, _id: -1 })
          .lean()
          .exec()) as unknown as MediaLike[])
      : [];
    const progressMap = await this.playbackSessions.progressMapForMediaIds(
      user.id,
      mediaDocs.map((media) => String(media._id)),
    );
    const [continueWatching, history, addons] = await Promise.all([
      this.playbackSessions.getContinueWatching(user.id, 12),
      this.playbackSessions.getHistory(user.id, 20),
      this.favoritesService.getFavoriteAddons(user.id),
    ]);
    const media: VodCardDto[] = mediaDocs.map((item) =>
      toVodCard(item, {
        isFavorite: true,
        progress: progressMap.get(String(item._id)) ?? null,
      }),
    );
    return {
      channels: channels.map((channel) => ({
        id: String(channel._id),
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
      })),
      media,
      addons,
      continueWatching,
      history,
    };
  }

  async adminList(query: AdminVodListQueryDto): Promise<AdminVodListDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter: Record<string, unknown> = {};
    const search = query.search?.trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ title: regex }, { originalTitle: regex }];
    }
    if (query.available) filter.available = query.available === 'true';
    if (query.visible) filter.isVisible = query.visible === 'true';
    const [docs, total] = await Promise.all([
      this.mediaModel
        .find(filter)
        .sort({ addedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec() as unknown as Promise<MediaLike[]>,
      this.mediaModel.countDocuments(filter).exec(),
    ]);
    const items: AdminVodItemDto[] = docs.map((media) => {
      const card = toVodCard(media, { isFavorite: false });
      const offersCount =
        media.kind === 'movie'
          ? (media.offers ?? []).length
          : (media.seasons ?? []).reduce(
              (sum, season) =>
                sum + season.episodes.reduce((epSum, episode) => epSum + (episode.offers ?? []).length, 0),
              0,
            );
      return {
        ...card,
        isVisible: media.isVisible !== false,
        offersCount,
        tmdbId: media.tmdbId ?? null,
        countries: media.countries ?? [],
        cast: media.cast ?? [],
        director: media.director ?? [],
        trailerUrl: media.trailerUrl ?? null,
        popularity: media.popularity ?? 0,
      };
    });
    return { items, total, page, limit };
  }

  private toAdminItem(media: MediaLike): AdminVodItemDto {
    const card = toVodCard(media, { isFavorite: false });
    const offersCount =
      media.kind === 'movie'
        ? (media.offers ?? []).length
        : (media.seasons ?? []).reduce(
            (sum, season) =>
              sum + season.episodes.reduce((epSum, episode) => epSum + (episode.offers ?? []).length, 0),
            0,
          );
    return {
      ...card,
      isVisible: media.isVisible !== false,
      offersCount,
      tmdbId: media.tmdbId ?? null,
      countries: media.countries ?? [],
      cast: media.cast ?? [],
      director: media.director ?? [],
      trailerUrl: media.trailerUrl ?? null,
      popularity: media.popularity ?? 0,
    };
  }

  async adminDetail(id: string): Promise<AdminVodItemDto> {
    if (!isValidObjectId(id)) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const media = (await this.mediaModel.findById(id).lean().exec()) as unknown as MediaLike | null;
    if (!media) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    return this.toAdminItem(media);
  }

  async adminUpdate(id: string, dto: UpdateAdminVodDto): Promise<AdminVodItemDto> {
    if (!isValidObjectId(id)) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const media = await this.mediaModel.findById(id).exec();
    if (!media) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const set: Record<string, unknown> = {};
    if (dto.title !== undefined) {
      const title = dto.title.trim();
      set.title = title;
      set.slug = slugify(title);
    }
    if (dto.originalTitle !== undefined) set.originalTitle = dto.originalTitle.trim();
    if (dto.overview !== undefined) set.overview = dto.overview;
    if (dto.poster !== undefined) set.poster = dto.poster?.trim() || null;
    if (dto.backdrop !== undefined) set.backdrop = dto.backdrop?.trim() || null;
    if (dto.year !== undefined) set.year = dto.year;
    if (dto.runtimeMinutes !== undefined) set.runtimeMinutes = dto.runtimeMinutes;
    if (dto.genres !== undefined) set.genres = [...new Set(dto.genres.map((v) => v.trim()).filter(Boolean))];
    if (dto.languages !== undefined) set.languages = [...new Set(dto.languages.map((v) => v.trim()).filter(Boolean))];
    if (dto.countries !== undefined) set.countries = [...new Set(dto.countries.map((v) => v.trim()).filter(Boolean))];
    if (dto.cast !== undefined) set.cast = dto.cast.map((v) => v.trim()).filter(Boolean);
    if (dto.director !== undefined) set.director = dto.director.map((v) => v.trim()).filter(Boolean);
    if (dto.ageRating !== undefined) set.ageRating = dto.ageRating;
    if (dto.trailerUrl !== undefined) {
      const url = dto.trailerUrl?.trim() || null;
      if (url && !/^https?:\/\/[^\s]+$/i.test(url)) {
        throw new AppException('VALIDATION_ERROR', 400, 'trailerUrl debe ser una URL http(s)');
      }
      set.trailerUrl = url;
    }
    if (dto.popularity !== undefined) set.popularity = dto.popularity;
    if (dto.isVisible !== undefined) set.isVisible = dto.isVisible;
    if (Object.keys(set).length > 0) {
      await this.mediaModel.updateOne({ _id: media._id }, { $set: set }).exec();
    }
    const updated = (await this.mediaModel.findById(id).lean().exec()) as unknown as MediaLike;
    return this.toAdminItem(updated);
  }
}
