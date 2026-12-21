import { readFile } from 'node:fs/promises';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { CategoriesService } from '../categories/categories.service.js';
import { EpgSyncService } from '../epg/epg-sync.service.js';
import { EMPTY_CHANNEL_HEALTH, Channel, type ChannelOffer } from '../channels/schemas/channel.schema.js';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { BodyTooLargeError, readResponseBuffer, readResponseText } from '../common/http-body.js';
import { safeFetch } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import { channelDedupeKey, slugify, vodDedupeKey } from './m3u/m3u.classifier.js';
import { parseM3u } from './m3u/m3u.parser.js';
import type { M3uEntry } from './m3u/m3u.types.js';
import { Source, emptySyncStats, type SourceSyncStats } from './schemas/source.schema.js';
import { SourceOperationLock } from './source-operation-lock.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { computeNextSyncAt } from './source-cron.js';
import { normalizeXtreamM3uUrl } from './xtream-url.js';
import { PersonalDataService, type PersonalData, type PersonalDoc } from '../users/personal-data.service.js';

const GLOBAL_OWNER_FILTER = { $or: [{ ownerId: null }, { ownerId: { $exists: false } }] };

const MAX_CONTENT_BYTES = 10 * 1024 * 1024;

function offerIsEnabled(offer: { sourceId: Types.ObjectId | string }, enabledIds: Set<string>): boolean {
  return enabledIds.has(String(offer.sourceId));
}

function offersAvailable(offers: Array<{ sourceId: Types.ObjectId | string }> | undefined, enabledIds: Set<string>): boolean {
  return (offers ?? []).some((offer) => offerIsEnabled(offer, enabledIds));
}

function seasonsAvailable(seasons: SeasonLike[], enabledIds: Set<string>): boolean {
  return seasons.some((season) =>
    season.episodes.some((episode) => offersAvailable(episode.offers, enabledIds)),
  );
}

interface OfferLikePlain {
  sourceId: Types.ObjectId | string;
  streamUrlEncrypted: string;
  headersEncrypted: string | null;
  lastSeenAt: Date | string;
  rawName: string;
}

interface EpisodeLike {
  episodeNumber: number;
  title: string;
  overview: string;
  still: string | null;
  runtimeMinutes: number | null;
  airDate: Date | string | null;
  tmdbId?: string | null;
  subtitles?: Array<{ lang: string; label: string; url: string }>;
  audioTracks?: string[];
  offers: OfferLikePlain[];
}

interface SeasonLike {
  seasonNumber: number;
  episodes: EpisodeLike[];
}

@Injectable()
export class SourcesSyncService {
  private readonly logger = new Logger(SourcesSyncService.name);

  constructor(
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    private readonly categories: CategoriesService,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly sourceLock: SourceOperationLock,
    private readonly settingsService: SettingsService,
    private readonly epgSyncService: EpgSyncService,
    private readonly personalData: PersonalDataService,
  ) {}

  private async readText(text: string, origin: string): Promise<string> {
    if (Buffer.byteLength(text, 'utf8') > MAX_CONTENT_BYTES) {
      throw new Error(`La fuente ${origin} supera los 10 MB permitidos`);
    }
    return text;
  }

  private async fetchListUrl(url: string): Promise<string> {
    let response: Response;
    try {
      response = await safeFetch(
        url,
        {
          method: 'GET',
          signal: AbortSignal.timeout(20_000),
          headers: { 'user-agent': 'JoseteV/0.1 (+M3U sync)' },
        },
        { allowPrivate: this.env.allowPrivateUpstreams },
      );
    } catch {
      throw new Error('No se pudo descargar la lista M3U (tiempo de espera o error de red)');
    }
    if (!response.ok) throw new Error(`El servidor de la lista respondió HTTP ${response.status}`);
    try {
      return await readResponseText(response, MAX_CONTENT_BYTES);
    } catch (error) {
      if (error instanceof BodyTooLargeError) throw new Error('La lista M3U supera los 10 MB permitidos');
      throw error;
    }
  }

  private async readContent(source: Source & { _id: unknown }): Promise<string> {
    if (source.type === 'url') {
      if (!source.urlEncrypted) throw new Error('La fuente no tiene URL configurada');
      const url = this.encryption.decrypt(source.urlEncrypted);
      // Xtream: m3u_plus/m3u8 aporta group-title (categorías) y streams HLS reproducibles en web.
      const xtreamUrl = normalizeXtreamM3uUrl(url);
      if (xtreamUrl) {
        try {
          const text = await this.fetchListUrl(xtreamUrl);
          if (/^\s*#EXTM3U/i.test(text.replace(/^\uFEFF/, ''))) {
            return this.readText(text, 'remota');
          }
        } catch {
          // Si la variante Xtream falla o no devuelve M3U, se intenta la URL original.
        }
      }
      return this.readText(await this.fetchListUrl(url), 'remota');
    }
    if (!source.filePath) throw new Error('La fuente no tiene fichero asociado');
    const buffer = await readFile(source.filePath);
    if (buffer.length > MAX_CONTENT_BYTES) throw new Error('El fichero M3U supera los 10 MB permitidos');
    return buffer.toString('utf8');
  }

  private buildOffer(sourceId: Types.ObjectId, entry: M3uEntry, now: Date): ChannelOffer {
    const headers = entry.headers ?? {};
    return {
      sourceId,
      streamUrlEncrypted: this.encryption.encrypt(entry.url),
      headersEncrypted:
        Object.keys(headers).length > 0 ? this.encryption.encrypt(JSON.stringify(headers)) : null,
      catchup: entry.catchup,
      lastSeenAt: now,
      healthy: null,
      rawName: entry.name,
    };
  }

  private ensureEmbeddedCategory(
    personal: PersonalData,
    type: 'live' | 'vod' | 'genre',
    rawName: string,
  ): string {
    const fallback = type === 'live' ? 'Sin categoría' : 'General';
    const name = rawName.trim() || fallback;
    const slug = slugify(name) || 'sin-categoria';
    const existing = personal.categories.find(
      (category) => category.type === type && category.slug === slug,
    );
    if (existing) return String(existing._id);
    const now = new Date();
    const id = new Types.ObjectId();
    personal.categories.push({
      _id: id,
      type,
      name,
      slug,
      sort: 0,
      visible: true,
      createdAt: now,
      updatedAt: now,
    });
    return String(id);
  }

  private async syncPersonalSource(sourceId: string): Promise<SourceSyncStats> {
    const owner = await this.personalData.findUserBySourceId(sourceId);
    const sourceDoc = owner?.sources.find((item) => String(item._id) === sourceId);
    if (!owner || !sourceDoc) {
      throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
    }
    const ownerOid = new Types.ObjectId(owner.userId);
    const sourceOid = new Types.ObjectId(sourceId);
    const sourceForRead = {
      ...sourceDoc,
      ownerId: ownerOid,
    } as unknown as Source & { _id: unknown };
    const now = new Date();
    try {
      const content = await this.readContent(sourceForRead);
      const settings = await this.settingsService.getGlobal();
      const parsed = parseM3u(content, { patterns: settings.classification });
      if (parsed.entries.length === 0 && parsed.errors.length > 0) {
        throw new Error(`La lista no contiene entradas válidas: ${parsed.errors[0]}`);
      }
      const enabledGlobalDocs = await this.sourceModel
        .find({ enabled: true, ...GLOBAL_OWNER_FILTER })
        .select('_id')
        .lean()
        .exec();
      const enabledGlobal = new Set(enabledGlobalDocs.map((item) => String(item._id)));
      const stats = emptySyncStats();
      stats.errors = parsed.errors.length;
      const globalChannelNumbers = await this.channelModel
        .find(GLOBAL_OWNER_FILTER)
        .select('number')
        .lean()
        .exec();
      await this.personalData.mutatePersonal(owner.userId, (personal) => {
        const source = personal.sources.find((item) => String(item._id) === sourceId);
        if (!source) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
        const enabledIds = new Set(enabledGlobal);
        for (const item of personal.sources) {
          if (item.enabled !== false) enabledIds.add(String(item._id));
        }
        const usedNumbers = new Set<number>();
        for (const channel of globalChannelNumbers) usedNumbers.add(Number(channel.number) || 0);
        for (const channel of personal.channels) usedNumbers.add(Number(channel.number) || 0);
        let nextNumber = usedNumbers.size
          ? Math.max(100, ...usedNumbers) + 1
          : 100;

        const categoryCache = new Map<string, string>();
        const getLiveCategoryId = (group: string): string => {
          const key = group.trim().toLowerCase() || '__none__';
          const cached = categoryCache.get(key);
          if (cached) return cached;
          const id = this.ensureEmbeddedCategory(personal, 'live', group);
          categoryCache.set(key, id);
          return id;
        };

        const byKey = new Map<string, PersonalDoc>();
        for (const channel of personal.channels) {
          if (channel.dedupeKey) byKey.set(String(channel.dedupeKey), channel);
        }
        const seenChannelIds = new Set<string>();
        const seenKeys = new Set<string>();

        for (const entry of parsed.entries) {
          if (entry.kind !== 'live') {
            stats.skipped += 1;
            continue;
          }
          const dedupeKey = channelDedupeKey(entry);
          const offer = this.buildOffer(sourceOid, entry, now);
          const existing = byKey.get(dedupeKey);
          if (existing) {
            const otherEnabledOffer = (existing.offers ?? []).some(
              (item: PersonalDoc) =>
                String(item.sourceId) !== String(sourceOid) &&
                enabledIds.has(String(item.sourceId)),
            );
            if (!existing.logo && entry.tvgLogo) existing.logo = entry.tvgLogo;
            if (!existing.epgId && entry.tvgId) existing.epgId = entry.tvgId;
            if (!existing.tvgId && entry.tvgId) existing.tvgId = entry.tvgId;
            if (!existing.language && entry.language) existing.language = entry.language;
            if (!existing.groupTitle && entry.rawGroup) {
              existing.groupTitle = entry.rawGroup;
              existing.categoryId = new Types.ObjectId(getLiveCategoryId(entry.rawGroup));
            }
            existing.offers = [
              ...(existing.offers ?? []).filter(
                (item: PersonalDoc) => String(item.sourceId) !== String(sourceOid),
              ),
              offer,
            ];
            existing.available = source.enabled !== false || otherEnabledOffer;
            existing.updatedAt = now;
            seenChannelIds.add(String(existing._id));
            seenKeys.add(dedupeKey);
            stats.channelsUpdated += 1;
          } else {
            let number =
              entry.tvgChno && entry.tvgChno > 0 && !usedNumbers.has(entry.tvgChno)
                ? entry.tvgChno
                : nextNumber;
            while (usedNumbers.has(number)) number = nextNumber++;
            usedNumbers.add(number);
            const categoryId = getLiveCategoryId(entry.rawGroup);
            const created: PersonalDoc = {
              _id: new Types.ObjectId(),
              dedupeKey,
              name: entry.name,
              number,
              logo: entry.tvgLogo,
              categoryId: new Types.ObjectId(categoryId),
              tvgId: entry.tvgId,
              epgId: entry.tvgId,
              language: entry.language,
              groupTitle: entry.rawGroup,
              isVisible: true,
              available: source.enabled !== false,
              offers: [offer],
              health: { ...EMPTY_CHANNEL_HEALTH },
              createdAt: now,
              updatedAt: now,
            };
            personal.channels.push(created);
            byKey.set(dedupeKey, created);
            seenChannelIds.add(String(created._id));
            seenKeys.add(dedupeKey);
            stats.channelsNew += 1;
          }
          stats.channels += 1;
        }

        let staleCount = 0;
        const keptChannels: PersonalDoc[] = [];
        for (const channel of personal.channels) {
          const offers: PersonalDoc[] = channel.offers ?? [];
          if (!offers.some((offer) => String(offer.sourceId) === String(sourceOid))) {
            keptChannels.push(channel);
            continue;
          }
          if (seenKeys.has(String(channel.dedupeKey)) && seenChannelIds.has(String(channel._id))) {
            keptChannels.push(channel);
            continue;
          }
          staleCount += 1;
          const remaining = offers.filter((offer) => String(offer.sourceId) !== String(sourceOid));
          if (remaining.length === 0) continue;
          channel.offers = remaining;
          channel.available = remaining.some((offer) => enabledIds.has(String(offer.sourceId)));
          channel.updatedAt = now;
          keptChannels.push(channel);
        }
        personal.channels = keptChannels;
        stats.channelsRemoved = staleCount;

        source.lastSyncStatus = 'ok';
        source.lastSyncError = null;
        source.lastSyncAt = now;
        source.nextSyncAt = computeNextSyncAt(String(source.syncCron ?? '0 4 * * *'), now);
        source.lastSyncStats = { ...stats };
        source.updatedAt = now;
      });

      try {
        const updatedOwner = await this.personalData.findUserBySourceId(sourceId);
        const updatedSource = updatedOwner?.sources.find((item) => String(item._id) === sourceId);
        if (updatedOwner && updatedSource) {
          await this.epgSyncService.syncPersonalSource({
            _id: sourceOid,
            name: String(updatedSource.name ?? ''),
            ownerId: ownerOid,
            type: String(updatedSource.type ?? 'url'),
            urlEncrypted: (updatedSource.urlEncrypted as string | null) ?? null,
            enabled: updatedSource.enabled !== false,
            syncCron: String(updatedSource.syncCron ?? '0 4 * * *'),
          });
        }
      } catch (error) {
        this.logger.warn(
          `EPG personal no sincronizada para ${String(sourceDoc.name ?? sourceId)}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      return stats;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconocido';
      this.logger.warn(`Sync fallido para ${String(sourceDoc.name ?? sourceId)}: ${message}`);
      await this.personalData
        .mutatePersonal(owner.userId, (personal) => {
          const source = personal.sources.find((item) => String(item._id) === sourceId);
          if (!source) return;
          source.lastSyncStatus = 'error';
          source.lastSyncError = message.slice(0, 300);
          source.lastSyncAt = now;
          source.updatedAt = now;
          try {
            source.nextSyncAt = computeNextSyncAt(String(source.syncCron ?? '0 4 * * *'), now);
          } catch {
            source.nextSyncAt = null;
          }
        })
        .catch(() => undefined);
      throw new AppException('SOURCE_SYNC_FAILED', 502, 'No se pudo sincronizar la fuente', {
        reason: message.slice(0, 300),
      });
    }
  }

  async syncSource(sourceId: string): Promise<SourceSyncStats> {
    if (!isValidObjectId(sourceId)) throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
    if (this.sourceLock.isSyncRunning(sourceId)) {
      throw new AppException('SOURCE_SYNC_IN_PROGRESS', 409, 'La fuente ya se está sincronizando');
    }
    this.sourceLock.beginSync(sourceId);

    try {
      return await this.sourceLock.runExclusive(sourceId, async () => {
      const source = await this.sourceModel.findOne({
        _id: new Types.ObjectId(sourceId),
        ...GLOBAL_OWNER_FILTER,
      }).exec();
      if (!source) {
        return this.syncPersonalSource(sourceId);
      }
      const sourceOid = source._id as Types.ObjectId;
      const ownerOid = source.ownerId ? new Types.ObjectId(String(source.ownerId)) : null;
      const stats = emptySyncStats();
      const now = new Date();

      try {
        const content = await this.readContent(source.toObject() as Source & { _id: unknown });
        const settings = await this.settingsService.getGlobal();
        const parsed = parseM3u(content, { patterns: settings.classification });
        stats.errors = parsed.errors.length;
        if (parsed.entries.length === 0 && parsed.errors.length > 0) {
          throw new Error(`La lista no contiene entradas válidas: ${parsed.errors[0]}`);
        }

        const enabledSources = await this.sourceModel
          .find({ enabled: true, ...GLOBAL_OWNER_FILTER })
          .select('_id')
          .lean()
          .exec();
        const enabledIds = new Set(enabledSources.map((item) => String(item._id)));

        const numberFilter = ownerOid
          ? { $or: [{ ownerId: null }, { ownerId: ownerOid }] }
          : { ownerId: null };
        const existingChannels = await this.channelModel.find(numberFilter).select('number').lean().exec();
        const usedNumbers = new Set(existingChannels.map((channel) => channel.number));
        let nextNumber = existingChannels.length
          ? Math.max(100, ...existingChannels.map((channel) => channel.number)) + 1
          : 100;

        const categoryCache = new Map<string, string>();
        const getLiveCategoryId = async (group: string): Promise<string> => {
          const key = group.trim().toLowerCase() || '__none__';
          const cached = categoryCache.get(key);
          if (cached) return cached;
          const category = await this.categories.ensureCategory('live', group, ownerOid);
          categoryCache.set(key, category.id);
          return category.id;
        };

        const seenChannelIds: Types.ObjectId[] = [];
        const seenMovieKeys = new Set<string>();
        const seenEpisodeKeys = new Set<string>();

        for (const entry of parsed.entries) {
          if (source.ownerId && entry.kind !== 'live') {
            // Las listas personales solo importan canales en directo.
            stats.skipped += 1;
            continue;
          }
          if (entry.kind === 'live') {
            const dedupeKey = channelDedupeKey(entry);
            const offer = this.buildOffer(sourceOid, entry, now);
            const existing = await this.channelModel
              .findOne({ ownerId: ownerOid, dedupeKey })
              .select('_id logo epgId tvgId language offers groupTitle categoryId')
              .lean()
              .exec();

            if (existing) {
              const otherEnabledOffer = (existing.offers ?? []).some(
                (item) => String(item.sourceId) !== String(sourceOid) && enabledIds.has(String(item.sourceId)),
              );
              const fill: Record<string, unknown> = {};
              if (!existing.logo && entry.tvgLogo) fill.logo = entry.tvgLogo;
              if (!existing.epgId && entry.tvgId) fill.epgId = entry.tvgId;
              if (!existing.tvgId && entry.tvgId) fill.tvgId = entry.tvgId;
              if (!existing.language && entry.language) fill.language = entry.language;
              if (!existing.groupTitle && entry.rawGroup) {
                fill.groupTitle = entry.rawGroup;
                fill.categoryId = new Types.ObjectId(await getLiveCategoryId(entry.rawGroup));
              }
              await this.channelModel
                .updateOne({ _id: existing._id }, { $pull: { offers: { sourceId: sourceOid } } })
                .exec();
              await this.channelModel
                .updateOne(
                  { _id: existing._id },
                  {
                    $push: { offers: offer },
                    $set: { available: source.enabled || otherEnabledOffer, ...fill },
                  },
                )
                .exec();
              seenChannelIds.push(existing._id as Types.ObjectId);
              stats.channelsUpdated += 1;
            } else {
              let number =
                entry.tvgChno && entry.tvgChno > 0 && !usedNumbers.has(entry.tvgChno)
                  ? entry.tvgChno
                  : nextNumber;
              while (usedNumbers.has(number)) number = nextNumber++;
              usedNumbers.add(number);
              const categoryId = await getLiveCategoryId(entry.rawGroup);
              const created = await this.channelModel.create({
                ownerId: ownerOid,
                dedupeKey,
                name: entry.name,
                number,
                logo: entry.tvgLogo,
                categoryId: new Types.ObjectId(categoryId),
                tvgId: entry.tvgId,
                epgId: entry.tvgId,
                language: entry.language,
                groupTitle: entry.rawGroup,
                isVisible: true,
                available: source.enabled,
                offers: [offer],
                health: { ...EMPTY_CHANNEL_HEALTH },
              });
              seenChannelIds.push(created._id as Types.ObjectId);
              stats.channelsNew += 1;
            }
            stats.channels += 1;
            continue;
          }

          if (entry.kind === 'movie' && entry.vod) {
            const key = vodDedupeKey('movie', entry.vod.title, entry.vod.year);
            const offer = this.buildOffer(sourceOid, entry, now);
            const existing = await this.mediaModel.findOne({ dedupeKey: key }).select('_id offers ageRating').lean().exec();
            if (existing) {
              const offers = [
                ...((existing.offers ?? []) as unknown as OfferLikePlain[]).filter(
                  (item) => String(item.sourceId) !== String(sourceOid),
                ),
                offer,
              ];
              const set: Record<string, unknown> = {
                offers,
                available: offersAvailable(offers, enabledIds),
              };
              if (entry.rating !== null && existing.ageRating == null) set.ageRating = entry.rating;
              await this.mediaModel
                .updateOne({ _id: existing._id }, { $set: set })
                .exec();
            } else {
              await this.mediaModel.create({
                kind: 'movie',
                title: entry.vod.title,
                slug: slugify(entry.vod.title),
                dedupeKey: key,
                year: entry.vod.year,
                ageRating: entry.rating,
                genres: entry.rawGroup.trim() ? [entry.rawGroup.trim()] : [],
                languages: entry.language ? [entry.language] : [],
                offers: [offer],
                seasons: [],
                available: offerIsEnabled(offer, enabledIds),
                isVisible: true,
              });
              stats.movies += 1;
            }
            seenMovieKeys.add(key);
            continue;
          }

          if (entry.kind === 'series' && entry.vod) {
            const key = vodDedupeKey('series', entry.vod.title, entry.vod.year);
            const seasonNumber = entry.vod.season ?? 1;
            const offer = this.buildOffer(sourceOid, entry, now);
            const existing = await this.mediaModel.findOne({ dedupeKey: key }).select('_id seasons offers ageRating').lean().exec();
            const seasons: SeasonLike[] = existing?.seasons
              ? (JSON.parse(JSON.stringify(existing.seasons)) as SeasonLike[])
              : [];
            let season = seasons.find((item) => item.seasonNumber === seasonNumber);
            if (!season) {
              season = { seasonNumber, episodes: [] };
              seasons.push(season);
              seasons.sort((first, second) => first.seasonNumber - second.seasonNumber);
            }
            const episodeNumber =
              entry.vod.episode ??
              season.episodes.reduce((max, item) => Math.max(max, item.episodeNumber), 0) + 1;
            let episode = season.episodes.find((item) => item.episodeNumber === episodeNumber);
            if (!episode) {
              episode = {
                episodeNumber,
                title: entry.vod.episodeTitle ?? entry.vod.title,
                overview: '',
                still: null,
                runtimeMinutes: null,
                airDate: null,
                tmdbId: null,
                subtitles: [],
                audioTracks: [],
                offers: [],
              };
              season.episodes.push(episode);
              season.episodes.sort((first, second) => first.episodeNumber - second.episodeNumber);
            }
            episode.offers = [
              ...(episode.offers ?? []).filter((item) => String(item.sourceId) !== String(sourceOid)),
              offer,
            ];
            if (existing) {
              const set: Record<string, unknown> = {
                seasons,
                available: seasonsAvailable(seasons, enabledIds),
              };
              if (entry.rating !== null && existing.ageRating == null) set.ageRating = entry.rating;
              await this.mediaModel
                .updateOne({ _id: existing._id }, { $set: set })
                .exec();
            } else {
              await this.mediaModel.create({
                kind: 'series',
                title: entry.vod.title,
                slug: slugify(entry.vod.title),
                dedupeKey: key,
                year: entry.vod.year,
                ageRating: entry.rating,
                genres: entry.rawGroup.trim() ? [entry.rawGroup.trim()] : [],
                languages: entry.language ? [entry.language] : [],
                offers: [],
                seasons,
                available: offerIsEnabled(offer, enabledIds),
                isVisible: true,
              });
              stats.series += 1;
            }
            seenEpisodeKeys.add(`${key}:s${seasonNumber}:e${episodeNumber}`);
            stats.episodes += 1;
          }
        }

        // Canales que ya no aparecen en esta fuente: se quita su oferta y se conserva el documento.
        const staleChannels = await this.channelModel
          .find({ ownerId: ownerOid, 'offers.sourceId': sourceOid, _id: { $nin: seenChannelIds } })
          .select('_id offers')
          .lean()
          .exec();
        if (staleChannels.length > 0) {
          const staleIds = staleChannels.map((channel) => channel._id);
          await this.channelModel
            .updateMany({ _id: { $in: staleIds } }, { $pull: { offers: { sourceId: sourceOid } } })
            .exec();
          await this.channelModel.bulkWrite(
            staleChannels.map((channel) => {
              const remaining = (channel.offers ?? []).filter(
                (offer) => String(offer.sourceId) !== String(sourceOid),
              );
              return {
                updateOne: {
                  filter: { _id: channel._id },
                  update: {
                    $set: {
                      available: remaining.some((offer) => enabledIds.has(String(offer.sourceId))),
                    },
                  },
                },
              };
            }),
          );
          if (ownerOid) {
            await this.channelModel
              .deleteMany({ ownerId: ownerOid, _id: { $in: staleIds }, offers: { $size: 0 } })
              .exec();
          }
          stats.channelsRemoved = staleChannels.length;
        }

        // Ofertas VOD que ya no aparecen en esta fuente.
        const staleMovies = await this.mediaModel
          .find({ kind: 'movie', 'offers.sourceId': sourceOid })
          .select('_id dedupeKey offers')
          .lean()
          .exec();
        for (const movie of staleMovies) {
          if (seenMovieKeys.has(movie.dedupeKey)) continue;
          const offers = ((movie.offers ?? []) as unknown as OfferLikePlain[]).filter(
            (offer) => String(offer.sourceId) !== String(sourceOid),
          );
          await this.mediaModel
            .updateOne(
              { _id: movie._id },
              { $set: { offers, available: offersAvailable(offers, enabledIds) } },
            )
            .exec();
        }

        const seriesDocs = await this.mediaModel
          .find({ kind: 'series', 'seasons.episodes.offers.sourceId': sourceOid })
          .lean()
          .exec();
        for (const series of seriesDocs) {
          const seasons = JSON.parse(JSON.stringify(series.seasons ?? [])) as SeasonLike[];
          for (const season of seasons) {
            for (const episode of season.episodes) {
              const key = `${series.dedupeKey}:s${season.seasonNumber}:e${episode.episodeNumber}`;
              if (!seenEpisodeKeys.has(key)) {
                episode.offers = (episode.offers ?? []).filter(
                  (offer) => String(offer.sourceId) !== String(sourceOid),
                );
              }
            }
          }
          const available = seasonsAvailable(seasons, enabledIds);
          await this.mediaModel
            .updateOne({ _id: series._id }, { $set: { seasons, available } })
            .exec();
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
        if (source.ownerId) {
          try {
            await this.epgSyncService.syncPersonalSource({
              _id: sourceOid,
              name: source.name,
              ownerId: source.ownerId,
              type: source.type,
              urlEncrypted: source.urlEncrypted,
              enabled: source.enabled,
              syncCron: source.syncCron,
            });
          } catch (error) {
            this.logger.warn(
              `EPG personal no sincronizada para ${source.name}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
        return stats;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error desconocido';
        this.logger.warn(`Sync fallido para ${source.name}: ${message}`);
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
        throw new AppException('SOURCE_SYNC_FAILED', 502, 'No se pudo sincronizar la fuente', {
          reason: message.slice(0, 300),
        });
      }
      });
    } finally {
      this.sourceLock.endSync(sourceId);
    }
  }
}
