import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { effectiveAgeRating } from '../common/age-rating.js';
import { AppException } from '../common/app-exception.js';
import { EncryptionService } from '../common/encryption.service.js';
import { pickPlayableOffer, type SourcePriorityLike } from '../channels/channel-offers.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { FavoritesService } from '../favorites/favorites.service.js';
import { ProxyTokenService } from '../proxy/proxy-token.service.js';
import { Source } from '../sources/schemas/source.schema.js';
import type { EnrichVodResultDto, VodPlaybackRequestDto, VodPlaybackTicketDto } from './dto/vod.dto.js';
import { ParentalService } from './parental.service.js';
import { PlaybackSessionsService } from './playback-sessions.service.js';
import { MediaItem } from './schemas/media-item.schema.js';
import { TmdbService } from './tmdb.service.js';
import {
  episodeKey,
  findEpisode,
  type EpisodeLikeMedia,
  type MediaLike,
  type SeasonLikeMedia,
} from './vod.mapper.js';

interface MediaOfferLean {
  sourceId: Types.ObjectId | string;
  streamUrlEncrypted: string;
  headersEncrypted?: string | null;
  healthy?: boolean | null;
}

function isHlsUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith('.m3u8') || pathname.endsWith('.m3u');
  } catch {
    return false;
  }
}

@Injectable()
export class VodPlaybackService {
  constructor(
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    private readonly encryption: EncryptionService,
    private readonly proxyTokens: ProxyTokenService,
    private readonly parental: ParentalService,
    private readonly sessions: PlaybackSessionsService,
    @Inject(ENV) private readonly env: EnvConfig,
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

  private decryptOffer(offer: MediaOfferLean): { url: string; headers: Record<string, string> } | null {
    try {
      const url = this.encryption.decrypt(offer.streamUrlEncrypted).trim();
      if (!url) return null;
      let headers: Record<string, string> = {};
      if (offer.headersEncrypted) {
        const parsed = JSON.parse(this.encryption.decrypt(offer.headersEncrypted)) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          headers = Object.fromEntries(
            Object.entries(parsed as Record<string, unknown>).map(([key, value]) => [key, String(value)]),
          );
        }
      }
      return { url, headers };
    } catch {
      return null;
    }
  }

  private pickOffer(
    offers: MediaOfferLean[],
    sources: Map<string, SourcePriorityLike>,
  ): { url: string; headers: Record<string, string> } | null {
    const ordered = pickPlayableOffer(offers ?? [], sources);
    if (!ordered) return null;
    return this.decryptOffer(ordered);
  }

  async createTicket(
    user: AuthUser,
    mediaId: string,
    dto: VodPlaybackRequestDto,
  ): Promise<VodPlaybackTicketDto> {
    if (!isValidObjectId(mediaId)) throw new AppException('MEDIA_UNAVAILABLE', 404, 'El contenido no está disponible');
    const media = (await this.mediaModel
      .findOne({ _id: new Types.ObjectId(mediaId), available: true, isVisible: true })
      .lean()
      .exec()) as unknown as MediaLike | null;
    if (!media) throw new AppException('MEDIA_UNAVAILABLE', 404, 'El contenido no está disponible');

    const sources = await this.sourceInfoMap();
    let episode: EpisodeLikeMedia | null = null;
    let resolvedEpisodeId: string | null = null;

    if (media.kind === 'series') {
      if (dto.episodeId) {
        const found = findEpisode(media, dto.episodeId);
        if (!found) throw new AppException('EPISODE_NOT_FOUND', 404, 'El episodio no existe');
        episode = found.episode;
        resolvedEpisodeId = episodeKey(found.seasonNumber, found.episode.episodeNumber);
      } else {
        const seasons = [...(media.seasons ?? [])].sort((a, b) => a.seasonNumber - b.seasonNumber);
        outer: for (const season of seasons) {
          for (const candidate of [...season.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)) {
            const offers = (candidate.offers ?? []) as unknown as MediaOfferLean[];
            if (pickPlayableOffer(offers, sources)) {
              episode = candidate;
              resolvedEpisodeId = episodeKey(season.seasonNumber, candidate.episodeNumber);
              break outer;
            }
          }
        }
        if (!episode) {
          throw new AppException('MEDIA_UNAVAILABLE', 409, 'No hay ningún episodio disponible');
        }
      }
    } else if (dto.episodeId) {
      throw new AppException('EPISODE_NOT_FOUND', 404, 'El episodio no existe');
    }

    const effectiveRating = effectiveAgeRating(media.ageRating);
    await this.parental.assertUnlocked(user, String(media._id), media.ageRating, dto.parentalUnlockToken);

    const offers =
      media.kind === 'movie'
        ? ((media.offers ?? []) as unknown as MediaOfferLean[])
        : ((episode?.offers ?? []) as unknown as MediaOfferLean[]);
    const playable = this.pickOffer(offers, sources);
    if (!playable) {
      throw new AppException('MEDIA_UNAVAILABLE', 409, 'No hay ningún stream disponible para este contenido');
    }

    const ttlSeconds = Math.max(60, Math.min(this.env.streamChildTokenTtlSeconds, 4 * 60 * 60));
    const { token, expiresAt } = this.proxyTokens.createToken({
      url: playable.url,
      headers: playable.headers,
      userId: user.id,
      sessionId: user.sessionId,
      mediaId: String(media._id),
      episodeId: resolvedEpisodeId,
      ttlSeconds,
    });
    const positionSeconds = await this.sessions.getResumePosition(
      user.id,
      String(media._id),
      resolvedEpisodeId,
    );
    void effectiveRating;
    return {
      proxyUrl: `${this.env.publicApiUrl}/proxy/stream?t=${encodeURIComponent(token)}`,
      expiresAt: expiresAt.toISOString(),
      mode: 'vod',
      mediaId: String(media._id),
      episodeId: resolvedEpisodeId,
      title: episode ? `${media.title} · ${episode.title}` : media.title,
      format: isHlsUrl(playable.url) ? 'hls' : 'file',
      subtitles: (episode?.subtitles ?? []).map((subtitle) => ({
        lang: subtitle.lang,
        label: subtitle.label,
      })),
      audioTracks: episode?.audioTracks ?? [],
      positionSeconds,
    };
  }
}

export interface AdminEnrichContext {
  auditDetails?: Record<string, unknown>;
}

@Injectable()
export class VodEnrichService {
  constructor(
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    private readonly tmdb: TmdbService,
  ) {}

  async enrichItem(media: MediaLike): Promise<boolean> {
    const enrichment = await this.tmdb.enrichMedia({
      kind: media.kind,
      title: media.title,
      year: media.year ?? null,
      seasons: (media.seasons ?? []).map((season) => ({ seasonNumber: season.seasonNumber })),
    });
    if (!enrichment) return false;
    const set: Record<string, unknown> = {
      tmdbId: enrichment.tmdbId,
      imdbId: enrichment.imdbId,
      originalTitle: enrichment.originalTitle || media.originalTitle || media.title,
      overview: enrichment.overview || media.overview || '',
      poster: enrichment.poster ?? media.poster ?? null,
      backdrop: enrichment.backdrop ?? media.backdrop ?? null,
      year: enrichment.year ?? media.year ?? null,
      runtimeMinutes: enrichment.runtimeMinutes ?? media.runtimeMinutes ?? null,
      genres: enrichment.genres.length > 0 ? enrichment.genres : media.genres ?? [],
      languages: enrichment.languages.length > 0 ? enrichment.languages : media.languages ?? [],
      countries: enrichment.countries.length > 0 ? enrichment.countries : media.countries ?? [],
      cast: enrichment.cast.length > 0 ? enrichment.cast : media.cast ?? [],
      director: enrichment.director.length > 0 ? enrichment.director : media.director ?? [],
      ageRating: enrichment.ageRating ?? media.ageRating ?? null,
      trailerUrl: enrichment.trailerUrl ?? media.trailerUrl ?? null,
      popularity: enrichment.popularity > 0 ? enrichment.popularity : media.popularity ?? 0,
    };
    if (media.kind === 'series' && enrichment.seasons && enrichment.seasons.length > 0) {
      const seasons: SeasonLikeMedia[] = JSON.parse(JSON.stringify(media.seasons ?? [])) as SeasonLikeMedia[];
      for (const tmdbSeason of enrichment.seasons) {
        const season = seasons.find((item) => item.seasonNumber === tmdbSeason.seasonNumber);
        if (!season) continue;
        for (const tmdbEpisode of tmdbSeason.episodes) {
          const episode = season.episodes.find((item) => item.episodeNumber === tmdbEpisode.episodeNumber);
          if (!episode) continue;
          if (tmdbEpisode.title) episode.title = tmdbEpisode.title;
          if (tmdbEpisode.overview) episode.overview = tmdbEpisode.overview;
          if (tmdbEpisode.still) episode.still = tmdbEpisode.still;
          if (tmdbEpisode.runtimeMinutes) episode.runtimeMinutes = tmdbEpisode.runtimeMinutes;
          if (tmdbEpisode.airDate) episode.airDate = tmdbEpisode.airDate;
        }
      }
      set.seasons = seasons;
    }
    await this.mediaModel.updateOne({ _id: media._id }, { $set: set }).exec();
    return true;
  }

  async enrichById(mediaId: string): Promise<boolean> {
    if (!isValidObjectId(mediaId)) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    const media = (await this.mediaModel.findById(mediaId).lean().exec()) as unknown as MediaLike | null;
    if (!media) throw new AppException('MEDIA_NOT_FOUND', 404, 'Contenido no encontrado');
    if (!(await this.tmdb.isConfigured())) {
      throw new AppException('TMDB_NOT_CONFIGURED', 400, 'Configura una clave TMDB antes de enriquecer');
    }
    const ok = await this.enrichItem(media);
    if (!ok) throw new AppException('TMDB_ENRICH_FAILED', 502, 'No se pudo enriquecer el contenido con TMDB');
    return ok;
  }

  async enrichPending(limit: number): Promise<EnrichVodResultDto> {
    if (!(await this.tmdb.isConfigured())) {
      throw new AppException('TMDB_NOT_CONFIGURED', 400, 'Configura una clave TMDB antes de enriquecer');
    }
    const pending = (await this.mediaModel
      .find({ tmdbId: null })
      .sort({ available: -1, addedAt: -1, _id: 1 })
      .limit(Math.min(50, Math.max(1, limit)))
      .lean()
      .exec()) as unknown as MediaLike[];
    let enriched = 0;
    let failed = 0;
    for (const media of pending) {
      const ok = await this.enrichItem(media);
      if (ok) enriched += 1;
      else failed += 1;
    }
    return { enriched, skipped: 0, failed };
  }
}
