import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app-exception.js';
import { EncryptionService } from '../common/encryption.service.js';
import { readResponseBuffer, BodyTooLargeError } from '../common/http-body.js';
import { assertPublicUrl, safeFetch } from '../common/url-safety.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { ProxyTokenService } from '../proxy/proxy-token.service.js';
import type { Addon, AddonManifest, AddonMeta } from './addon.types.js';
import { AddonRegistry } from './addon.registry.js';
import { TorrentStreamService } from './torrent-stream.service.js';
import type {
  AddonCatalogItemDto,
  AddonManifestPublicDto,
  AddonPlaybackDto,
  AddonPlaybackMetadataDto,
  AddonPlaybackMetadataQueryDto,
  AddonPlaybackTicketDto,
  AddonStreamDescriptorDto,
  AddonSubtitleCuesDto,
  AddonSubtitleQueryDto,
  AdminAddonDto,
} from './dto/addon.dto.js';
import { HttpAddon, normalizeAddonMeta, normalizeBase, validateManifest } from './http.addon.js';
import { AddonRecord } from './schemas/addon.schema.js';
import { PersonalDataService, type PersonalDoc } from '../users/personal-data.service.js';

interface AddonRecordLean {
  _id: unknown;
  ownerId?: unknown | null;
  manifestId: string;
  manifestUrlEncrypted: string;
  baseUrlEncrypted: string;
  manifest: Record<string, unknown>;
  name: string;
  version: string;
  description?: string;
  logo?: string | null;
  enabled: boolean;
  lastError?: string | null;
  lastFetchedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

function formatOf(url: string): 'hls' | 'file' {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith('.m3u8') || pathname.endsWith('.m3u') ? 'hls' : 'file';
  } catch {
    return 'file';
  }
}

function buildMagnetUri(
  infoHash: string | undefined,
  title: string | undefined,
  name: string | undefined,
  filenameHint: unknown,
): string | null {
  if (!infoHash) return null;
  const filename =
    typeof filenameHint === 'string' && filenameHint.trim()
      ? filenameHint.trim()
      : (title ?? name ?? '').split(/\r?\n/)[0]?.trim() ?? '';
  const dn = filename ? `&dn=${encodeURIComponent(filename.slice(0, 200))}` : '';
  return `magnet:?xt=urn:btih:${infoHash.toLowerCase()}${dn}`;
}

function recordOwnerId(record: { ownerId?: unknown | null }): string | null {
  return record.ownerId ? String(record.ownerId) : null;
}

function registrationId(record: { _id: unknown; manifestId: string; ownerId?: unknown | null }): string {
  const ownerId = recordOwnerId(record);
  return ownerId ? `${record.manifestId}~${String(record._id)}` : record.manifestId;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

@Injectable()
export class ExternalAddonsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ExternalAddonsService.name);

  constructor(
    @InjectModel(AddonRecord.name) private readonly addonModel: Model<AddonRecord>,
    private readonly encryption: EncryptionService,
    private readonly registry: AddonRegistry,
    private readonly proxyTokens: ProxyTokenService,
    private readonly torrentStreams: TorrentStreamService,
    private readonly personalData: PersonalDataService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private registerRecord(record: AddonRecordLean): void {
    const baseManifest = validateManifest(record.manifest);
    const publicId = registrationId(record);
    const manifest = publicId === baseManifest.id ? baseManifest : { ...baseManifest, id: publicId };
    const baseUrl = this.encryption.decrypt(record.baseUrlEncrypted);
    this.registry.register(
      new HttpAddon(manifest, baseUrl, this.env.allowPrivateUpstreams, recordOwnerId(record)),
    );
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.addonModel.collection.dropIndex('manifestId_1').catch(() => undefined);
      await this.addonModel.syncIndexes().catch(() => undefined);
    } catch {
      // Si falla la migración de índices no se impide el arranque.
    }
    try {
      const records = (await this.addonModel
        .find({ enabled: true, ownerId: null })
        .lean()
        .exec()) as unknown as AddonRecordLean[];
      const users = await this.personalData.listUsersWithPersonal();
      const personalRecords: AddonRecordLean[] = [];
      for (const user of users) {
        for (const addon of user.addons) {
          if (addon.enabled === false) continue;
          personalRecords.push({ ...addon, ownerId: user.userId } as unknown as AddonRecordLean);
        }
      }
      for (const record of [...records, ...personalRecords]) {
        try {
          this.registerRecord(record);
        } catch (error) {
          this.logger.warn(`No se pudo registrar el addon ${record.manifestId}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      this.logger.warn(`No se pudieron cargar los addons: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private toAdminDto(record: AddonRecordLean): AdminAddonDto {
    const manifest = (record.manifest ?? {}) as unknown as AddonManifest;
    return {
      id: manifest.id ?? record.manifestId,
      recordId: String(record._id),
      version: manifest.version ?? record.version,
      name: manifest.name ?? record.name,
      description: manifest.description ?? record.description ?? '',
      logo: manifest.logo ?? record.logo ?? null,
      background: manifest.background ?? null,
      types: manifest.types ?? [],
      catalogs: manifest.catalogs ?? [],
      resources: (manifest.resources ?? []) as unknown as Array<string | Record<string, unknown>>,
      internal: false,
      enabled: record.enabled !== false,
      hasUrl: true,
      lastError: record.lastError ?? null,
      lastFetchedAt: iso(record.lastFetchedAt),
      createdAt: iso(record.createdAt) ?? new Date().toISOString(),
    };
  }

  private toPublicDto(addon: Addon, internal: boolean): AddonManifestPublicDto {
    return {
      id: addon.manifest.id,
      version: addon.manifest.version,
      name: addon.manifest.name,
      description: addon.manifest.description,
      logo: addon.manifest.logo ?? null,
      background: addon.manifest.background ?? null,
      types: addon.manifest.types,
      catalogs: addon.manifest.catalogs,
      resources: addon.manifest.resources as unknown as Array<string | Record<string, unknown>>,
      internal,
    };
  }

  private async fetchManifest(manifestUrl: string, actorId?: string): Promise<{ manifest: AddonManifest; baseUrl: string; manifestUrl: string }> {
    const url = manifestUrl.trim();
    await assertPublicUrl(url, this.env.allowPrivateUpstreams);
    let response: Response;
    try {
      response = await safeFetch(
        url,
        { method: 'GET', headers: { accept: 'application/json', 'user-agent': 'JoseteV/0.1 (+addons)' }, signal: AbortSignal.timeout(8000) },
        { allowPrivate: this.env.allowPrivateUpstreams },
      );
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw new AppException('ADDON_FETCH_FAILED', 502, 'No se pudo descargar el manifest del addon');
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new AppException('ADDON_FETCH_FAILED', 502, `El addon respondió HTTP ${response.status}`);
    }
    let raw: unknown;
    try {
      const buffer = await readResponseBuffer(response, 2 * 1024 * 1024);
      raw = JSON.parse(buffer.toString('utf8')) as unknown;
    } catch (error) {
      if (error instanceof BodyTooLargeError) throw new AppException('ADDON_FETCH_FAILED', 502, 'El manifest del addon supera el tamaño máximo');
      throw new AppException('INVALID_ADDON_MANIFEST', 400, 'El manifest del addon no es JSON válido');
    }
    const manifest = validateManifest(raw);
    void actorId;
    return { manifest, baseUrl: normalizeBase(url), manifestUrl: url };
  }

  async install(manifestUrl: string, actorId: string | null, ownerId: string | null = null): Promise<AdminAddonDto> {
    const { manifest, baseUrl, manifestUrl: url } = await this.fetchManifest(manifestUrl, actorId ?? undefined);
    const ownerOid = ownerId && isValidObjectId(ownerId) ? new Types.ObjectId(ownerId) : null;
    if (ownerOid) {
      const now = new Date();
      const embedded: PersonalDoc = {
        _id: new Types.ObjectId(),
        manifestId: manifest.id,
        manifestUrlEncrypted: this.encryption.encrypt(url),
        baseUrlEncrypted: this.encryption.encrypt(baseUrl),
        manifest: manifest as unknown as Record<string, unknown>,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        logo: manifest.logo ?? null,
        enabled: true,
        lastError: null,
        lastFetchedAt: now,
        createdBy: actorId && isValidObjectId(actorId) ? new Types.ObjectId(actorId) : null,
        createdAt: now,
        updatedAt: now,
      };
      const saved = await this.personalData.mutatePersonal(String(ownerOid), (personal) => {
        if (personal.addons.some((addon) => String(addon.manifestId) === manifest.id)) {
          throw new AppException('ADDON_ALREADY_INSTALLED', 409, 'Ya hay un addon instalado con ese ID');
        }
        personal.addons.push(embedded);
        return embedded;
      });
      const lean = { ...saved, ownerId: String(ownerOid) } as unknown as AddonRecordLean;
      this.registerRecord(lean);
      return this.toAdminDto(lean);
    }
    const existing = await this.addonModel.findOne({ manifestId: manifest.id, ownerId: null }).exec();
    if (existing) throw new AppException('ADDON_ALREADY_INSTALLED', 409, 'Ya hay un addon instalado con ese ID');
    const record = await this.addonModel.create({
      ownerId: null,
      manifestId: manifest.id,
      manifestUrlEncrypted: this.encryption.encrypt(url),
      baseUrlEncrypted: this.encryption.encrypt(baseUrl),
      manifest: manifest as unknown as Record<string, unknown>,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      logo: manifest.logo ?? null,
      enabled: true,
      lastError: null,
      lastFetchedAt: new Date(),
      createdBy: actorId && isValidObjectId(actorId) ? new Types.ObjectId(actorId) : null,
    });
    const lean = record.toObject() as unknown as AddonRecordLean;
    this.registerRecord(lean);
    return this.toAdminDto(lean);
  }

  async listAdmin(): Promise<AdminAddonDto[]> {
    const records = (await this.addonModel.find({ ownerId: null }).sort({ createdAt: 1 }).lean().exec()) as unknown as AddonRecordLean[];
    return records.map((record) => this.toAdminDto(record));
  }

  async listForOwner(userId: string): Promise<AdminAddonDto[]> {
    if (!isValidObjectId(userId)) return [];
    const personal = await this.personalData.getPersonal(userId);
    return personal.addons
      .map((addon) => ({ ...addon, ownerId: userId } as unknown as AddonRecordLean))
      .sort(
        (first, second) =>
          new Date(first.createdAt ?? 0).getTime() - new Date(second.createdAt ?? 0).getTime(),
      )
      .map((record) => this.toAdminDto(record));
  }

  async listPublic(userId?: string): Promise<AddonManifestPublicDto[]> {
    const internalId = 'org.josetev.library';
    const ownerOid = userId && isValidObjectId(userId) ? new Types.ObjectId(userId) : null;
    const [globalRecords, personal] = await Promise.all([
      this.addonModel.find({ enabled: true, ownerId: null }).lean().exec() as unknown as Promise<AddonRecordLean[]>,
      ownerOid ? this.personalData.getPersonal(String(ownerOid)) : Promise.resolve(null),
    ]);
    const personalRecords: AddonRecordLean[] = (personal?.addons ?? [])
      .filter((addon) => addon.enabled !== false)
      .map((addon) => ({ ...addon, ownerId: String(ownerOid) } as unknown as AddonRecordLean));
    const visibleIds = new Set(
      [...globalRecords, ...personalRecords].map((record) => registrationId(record)),
    );
    return this.registry
      .list()
      .filter((addon) => addon.manifest.id === internalId || visibleIds.has(addon.manifest.id))
      .map((addon) => this.toPublicDto(addon, addon.manifest.id === internalId));
  }

  private async loadRecord(id: string, ownerId: string | null = null): Promise<AddonRecordLean> {
    if (!isValidObjectId(id)) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
    if (ownerId && isValidObjectId(ownerId)) {
      const owner = await this.personalData.findUserByAddonId(id);
      const addon = owner?.addons.find((item) => String(item._id) === id);
      if (!owner || !addon) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
      return { ...addon, ownerId: owner.userId } as unknown as AddonRecordLean;
    }
    const record = (await this.addonModel
      .findOne({ _id: new Types.ObjectId(id), ownerId: null })
      .lean()
      .exec()) as unknown as AddonRecordLean | null;
    if (!record) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
    return record;
  }

  async update(id: string, input: { enabled?: boolean }, ownerId: string | null = null): Promise<AdminAddonDto> {
    const record = await this.loadRecord(id, ownerId);
    const nextEnabled = input.enabled ?? record.enabled;
    if (ownerId && isValidObjectId(ownerId)) {
      const updated = await this.personalData.mutatePersonal(ownerId, (personal) => {
        const addon = personal.addons.find((item) => String(item._id) === id);
        if (!addon) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
        addon.enabled = nextEnabled;
        addon.lastError = null;
        addon.updatedAt = new Date();
        return { ...addon, ownerId };
      });
      const lean = updated as unknown as AddonRecordLean;
      if (!nextEnabled) this.registry.unregister(registrationId(lean));
      else this.registerRecord(lean);
      return this.toAdminDto(lean);
    }
    if (!nextEnabled) {
      this.registry.unregister(registrationId(record));
    } else {
      this.registerRecord(record);
    }
    const updated = (await this.addonModel
      .findOneAndUpdate({ _id: record._id }, { $set: { enabled: nextEnabled, lastError: null } }, { returnDocument: 'after' })
      .lean()
      .exec()) as unknown as AddonRecordLean;
    return this.toAdminDto(updated);
  }

  async remove(id: string, ownerId: string | null = null): Promise<void> {
    const record = await this.loadRecord(id, ownerId);
    this.registry.unregister(registrationId(record));
    if (ownerId && isValidObjectId(ownerId)) {
      await this.personalData.mutatePersonal(ownerId, (personal) => {
        personal.addons = personal.addons.filter((item) => String(item._id) !== id);
      });
      return;
    }
    await this.addonModel.deleteOne({ _id: record._id }).exec();
  }

  async refresh(id: string, ownerId: string | null = null): Promise<AdminAddonDto> {
    const record = await this.loadRecord(id, ownerId);
    let manifestUrl: string;
    try {
      manifestUrl = this.encryption.decrypt(record.manifestUrlEncrypted);
    } catch {
      throw new AppException('ADDON_FETCH_FAILED', 502, 'La URL del addon no se pudo descifrar');
    }
    try {
      const { manifest, baseUrl } = await this.fetchManifest(manifestUrl);
      if (ownerId && isValidObjectId(ownerId)) {
        const updated = (await this.personalData.mutatePersonal(ownerId, (personal) => {
          const addon = personal.addons.find((item) => String(item._id) === id);
          if (!addon) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
          addon.manifest = manifest as unknown as Record<string, unknown>;
          addon.baseUrlEncrypted = this.encryption.encrypt(baseUrl);
          addon.name = manifest.name;
          addon.version = manifest.version;
          addon.description = manifest.description;
          addon.logo = manifest.logo ?? null;
          addon.lastError = null;
          addon.lastFetchedAt = new Date();
          addon.updatedAt = new Date();
          return { ...addon, ownerId };
        })) as unknown as AddonRecordLean;
        if (updated.enabled !== false) this.registerRecord(updated);
        else this.registry.unregister(registrationId(updated));
        return this.toAdminDto(updated);
      }
      const updated = (await this.addonModel
        .findOneAndUpdate(
          { _id: record._id },
          {
            $set: {
              manifest: manifest as unknown as Record<string, unknown>,
              baseUrlEncrypted: this.encryption.encrypt(baseUrl),
              name: manifest.name,
              version: manifest.version,
              description: manifest.description,
              logo: manifest.logo ?? null,
              lastError: null,
              lastFetchedAt: new Date(),
            },
          },
          { returnDocument: 'after' },
        )
        .lean()
        .exec()) as unknown as AddonRecordLean;
      if (updated.enabled) this.registerRecord(updated);
      else this.registry.unregister(registrationId(record));
      return this.toAdminDto(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Error desconocido';
      if (ownerId && isValidObjectId(ownerId)) {
        await this.personalData
          .mutatePersonal(ownerId, (personal) => {
            const addon = personal.addons.find((item) => String(item._id) === id);
            if (!addon) return;
            addon.lastError = message;
            addon.lastFetchedAt = new Date();
            addon.updatedAt = new Date();
          })
          .catch(() => undefined);
      } else {
        await this.addonModel.updateOne({ _id: record._id }, { $set: { lastError: message, lastFetchedAt: new Date() } }).exec();
      }
      throw error;
    }
  }

  async catalog(
    type: string,
    id: string,
    extra: { search?: string; skip?: number; genre?: string; year?: number; language?: string },
    addonId?: string,
    userId?: string,
  ): Promise<{ items: AddonCatalogItemDto[]; errors: Array<{ addonId: string; addonName: string; message: string }> }> {
    const visible = (addon: Addon): boolean => !addon.ownerId || addon.ownerId === userId;
    const addons = (addonId ? [this.registry.get(addonId)].filter((item): item is Addon => Boolean(item)) : this.registry.list()).filter(visible);
    const items: AddonCatalogItemDto[] = [];
    const errors: Array<{ addonId: string; addonName: string; message: string }> = [];
    for (const addon of addons) {
      if (!addon.catalog) continue;
      const descriptor = addon.manifest.catalogs.find((catalog) => catalog.type === type && catalog.id === id);
      if (!descriptor) continue;
      try {
        const extraParams: Record<string, string> = {};
        const defs = descriptor.extra ?? [];
        const findExtra = (name: string) => defs.find((entry) => entry.name.toLowerCase() === name);
        const matches = (def: { options?: string[] } | undefined, value: string): boolean =>
          Boolean(def) && (!def?.options || def.options.length === 0 || def.options.some((option) => option.toLowerCase() === value.toLowerCase()));
        if (extra.skip !== undefined && extra.skip > 0 && findExtra('skip')) {
          extraParams.skip = String(extra.skip);
        }
        if (extra.search?.trim()) extraParams[findExtra('search')?.name ?? 'search'] = extra.search.trim();
        if (extra.genre?.trim()) {
          const genreDef = findExtra('genre');
          if (matches(genreDef, extra.genre.trim())) extraParams[genreDef!.name] = extra.genre.trim();
        }
        if (extra.year !== undefined) {
          const yearDef = findExtra('year');
          if (matches(yearDef, String(extra.year))) {
            extraParams[yearDef!.name] = String(extra.year);
          } else {
            const genreDef = findExtra('genre');
            if (genreDef?.options?.some((option) => option === String(extra.year))) {
              extraParams[genreDef.name] = String(extra.year);
            }
          }
        }
        if (extra.language?.trim()) {
          const languageDef = findExtra('language');
          if (matches(languageDef, extra.language.trim())) extraParams[languageDef!.name] = extra.language.trim();
        }
        const result = await addon.catalog(type, id, extraParams, { userId });
        for (const meta of result.metas ?? []) {
          if (items.length >= 500) break;
          items.push({
            addonId: addon.manifest.id,
            addonName: addon.manifest.name,
            id: meta.id,
            imdbId: meta.imdbId ?? null,
            type: meta.type,
            name: meta.name,
            poster: meta.poster ?? null,
            description: meta.description ?? null,
            releaseInfo: meta.releaseInfo ?? null,
            ...(meta.genres ? { genres: meta.genres } : {}),
            ...(meta.imdbRating ? { rating: meta.imdbRating } : {}),
          });
        }
      } catch (error) {
        errors.push({
          addonId: addon.manifest.id,
          addonName: addon.manifest.name,
          message:
            error instanceof AppException
              ? error.message
              : 'No se pudo cargar el catálogo del addon',
        });
      }
    }
    return { items, errors };
  }

  private async fetchFallbackMeta(type: string, id: string): Promise<AddonMeta | null> {
    if ((type !== 'movie' && type !== 'series') || !/^tt\d{5,}$/.test(id)) return null;
    const url = `https://v3-cinemeta.strem.io/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
    try {
      const response = await safeFetch(
        url,
        { method: 'GET', headers: { accept: 'application/json', 'user-agent': 'JoseteV/0.1 (+addons)' }, signal: AbortSignal.timeout(8000) },
        { allowPrivate: false },
      );
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        return null;
      }
      const buffer = await readResponseBuffer(response, 2 * 1024 * 1024);
      const raw = JSON.parse(buffer.toString('utf8')) as { meta?: unknown };
      if (!raw.meta || typeof raw.meta !== 'object' || Array.isArray(raw.meta)) return null;
      return normalizeAddonMeta(raw.meta as Record<string, unknown>, type, id);
    } catch {
      return null;
    }
  }

  async meta(type: string, id: string, addonId?: string, userId?: string): Promise<{ addonId: string; meta: Record<string, unknown> }> {
    if (addonId) {
      const addon = this.registry.get(addonId);
      if (!addon || (addon.ownerId && addon.ownerId !== userId)) {
        throw new AppException('ADDON_META_NOT_FOUND', 404, 'No se encontró la ficha solicitada');
      }
      if (addon.meta) {
        try {
          const response = await addon.meta(type, id, { userId });
          return { addonId: addon.manifest.id, meta: response.meta as unknown as Record<string, unknown> };
        } catch (error) {
          const recoverable =
            error instanceof AppException &&
            ['ADDON_META_NOT_FOUND', 'ADDON_FETCH_FAILED', 'ADDON_INVALID_RESPONSE'].includes(error.code);
          if (!recoverable) throw error;
        }
      }
      const fallback = await this.fetchFallbackMeta(type, id);
      if (fallback) return { addonId: addon.manifest.id, meta: fallback as unknown as Record<string, unknown> };
      throw new AppException('ADDON_META_NOT_FOUND', 404, 'No se encontró la ficha solicitada');
    }
    try {
      return (await this.registry.meta(type, id, { userId })) as { addonId: string; meta: Record<string, unknown> };
    } catch (error) {
      const recoverable = error instanceof AppException && error.code === 'ADDON_META_NOT_FOUND';
      if (!recoverable) throw error;
      const fallback = await this.fetchFallbackMeta(type, id);
      if (fallback) return { addonId: 'com.linvo.cinemeta', meta: fallback as unknown as Record<string, unknown> };
      throw error;
    }
  }

  async streams(type: string, id: string, userId?: string): Promise<AddonStreamDescriptorDto[]> {
    const resolved = await this.registry.stream(type, id, { userId });
    return resolved.map((item, index) => {
      const infoHash = item.stream.infoHash?.trim().toLowerCase();
      const isTorrent = Boolean(infoHash && /^[a-f0-9]{40}$/.test(infoHash));
      const isPlayable = Boolean(item.stream.url || isTorrent);
      return {
        index,
        addonId: item.addonId,
        addonName: item.addonName,
        name: item.stream.name ?? null,
        title: item.stream.title ?? null,
        description: item.stream.description ?? null,
        format: isTorrent ? 'torrent' : item.stream.url ? formatOf(item.stream.url) : 'file',
        playable: isPlayable,
        ...(isPlayable ? {} : { reason: 'UNSUPPORTED_STREAM' }),
        ...(isTorrent
          ? {
              magnetUri: buildMagnetUri(
                infoHash,
                item.stream.title,
                item.stream.name,
                item.stream.behaviorHints?.filename,
              ),
            }
          : {}),
      } satisfies AddonStreamDescriptorDto;
    });
  }

  async playbackMetadata(user: AuthUser, dto: AddonPlaybackMetadataQueryDto): Promise<AddonPlaybackMetadataDto> {
    if (!user.flagFfmpeg) {
      throw new AppException('FFMPEG_FORBIDDEN', 403, 'La transcodificación no está habilitada para este usuario');
    }
    const resolved = await this.registry.stream(dto.type, dto.id, { userId: user.id });
    const candidate = resolved[dto.index];
    if (!candidate) throw new AppException('ADDON_STREAM_NOT_FOUND', 404, 'El stream seleccionado no está disponible');
    const infoHash = candidate.stream.infoHash?.trim().toLowerCase();
    if (!candidate.stream.url && infoHash && /^[a-f0-9]{40}$/.test(infoHash)) {
      const info = await this.torrentStreams.getStreamInfo({
        infoHash,
        fileIdx: candidate.stream.fileIdx,
        trackers: candidate.stream.trackers,
      });
      if (info) {
        return {
          durationSeconds: info.durationSeconds,
          audioTracks: info.audioTracks,
          subtitles: info.subtitleTracks,
          pending: info.metadataPending,
        };
      }
    }
    return { durationSeconds: null, audioTracks: [], subtitles: [], pending: false };
  }

  async playbackSubtitles(user: AuthUser, dto: AddonSubtitleQueryDto): Promise<AddonSubtitleCuesDto> {
    if (!user.flagFfmpeg) {
      throw new AppException('FFMPEG_FORBIDDEN', 403, 'La transcodificación no está habilitada para este usuario');
    }
    const resolved = await this.registry.stream(dto.type, dto.id, { userId: user.id });
    const candidate = resolved[dto.index];
    if (!candidate) throw new AppException('ADDON_STREAM_NOT_FOUND', 404, 'El stream seleccionado no está disponible');
    const infoHash = candidate.stream.infoHash?.trim().toLowerCase();
    if (!candidate.stream.url && infoHash && /^[a-f0-9]{40}$/.test(infoHash)) {
      const cues = await this.torrentStreams.extractSubtitleCues({
        infoHash,
        fileIdx: candidate.stream.fileIdx,
        trackers: candidate.stream.trackers,
        track: dto.track,
        start: dto.start,
        duration: dto.duration ?? 30,
      });
      if (cues) return { cues };
    }
    return { cues: [] };
  }

  async playback(user: AuthUser, dto: AddonPlaybackDto): Promise<AddonPlaybackTicketDto> {
    const resolved = (await this.registry.stream(dto.type, dto.id, { userId: user.id })).filter((item) =>
      dto.addonId ? item.addonId === dto.addonId : true,
    );
    const candidate = resolved[dto.index];
    if (!candidate) throw new AppException('ADDON_STREAM_NOT_FOUND', 404, 'El stream seleccionado no está disponible');
    const title = candidate.stream.title ?? candidate.stream.name ?? candidate.addonName;
    if (!candidate.stream.url) {
      const infoHash = candidate.stream.infoHash;
      if (!infoHash || !/^[a-fA-F0-9]{40}$/.test(infoHash)) {
        throw new AppException('UNSUPPORTED_STREAM', 409, 'El stream seleccionado no es reproducible');
      }
      const torrent = await this.torrentStreams.createStream({
        infoHash,
        fileIdx: candidate.stream.fileIdx,
        trackers: candidate.stream.trackers,
      });
      const audioTrack =
        dto.audioTrack !== undefined && dto.audioTrack < torrent.audioTracks.length ? dto.audioTrack : undefined;
      const startSeconds =
        dto.startSeconds !== undefined && Number.isFinite(dto.startSeconds) && dto.startSeconds > 0
          ? dto.startSeconds
          : undefined;
      const ttlSeconds = Math.max(60, Math.min(this.env.streamChildTokenTtlSeconds, 4 * 60 * 60));
      const { token, expiresAt } = this.proxyTokens.createToken({
        url: torrent.url,
        headers: {},
        userId: user.id,
        sessionId: user.sessionId,
        ttlSeconds,
        startSeconds,
        audioTrack,
        localStream: true,
      });
      const encodedToken = encodeURIComponent(token);
      const directProxyUrl = `${this.env.publicApiUrl}/proxy/stream?t=${encodedToken}`;
      if (!user.flagFfmpeg) {
        // Usuarios sin FFmpeg solo reciben el archivo directo (pensado para reproducción nativa).
        return {
          proxyUrl: directProxyUrl,
          expiresAt: expiresAt.toISOString(),
          mode: 'addon',
          title,
          format: 'file',
          addonId: candidate.addonId,
        };
      }
      return {
        proxyUrl: `${this.env.publicApiUrl}/proxy/transcode?t=${encodedToken}`,
        directProxyUrl,
        expiresAt: expiresAt.toISOString(),
        mode: 'addon',
        title,
        format: 'transcode',
        addonId: candidate.addonId,
        durationSeconds: torrent.durationSeconds,
        audioTracks: torrent.audioTracks,
        subtitles: torrent.subtitleTracks,
        metadataPending: torrent.metadataPending,
      };
    }
    let url: string;
    try {
      const parsed = new URL(candidate.stream.url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocolo');
      url = parsed.toString();
    } catch {
      throw new AppException('ADDON_STREAM_NOT_FOUND', 404, 'El stream seleccionado no es válido');
    }
    const format = formatOf(url);
    const headers = candidate.stream.behaviorHints?.proxyHeaders?.request ?? {};
    const ttlSeconds =
      format === 'hls'
        ? this.env.streamEntryTokenTtlSeconds
        : Math.max(60, Math.min(this.env.streamChildTokenTtlSeconds, 4 * 60 * 60));
    const { token, expiresAt } = this.proxyTokens.createToken({
      url,
      headers,
      userId: user.id,
      sessionId: user.sessionId,
      ttlSeconds,
    });
    return {
      proxyUrl: `${this.env.publicApiUrl}/proxy/stream?t=${encodeURIComponent(token)}`,
      expiresAt: expiresAt.toISOString(),
      mode: 'addon',
      title,
      format,
      addonId: candidate.addonId,
    };
  }
}
