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
import type { Addon, AddonManifest } from './addon.types.js';
import { AddonRegistry } from './addon.registry.js';
import type {
  AddonCatalogItemDto,
  AddonManifestPublicDto,
  AddonPlaybackDto,
  AddonPlaybackTicketDto,
  AddonStreamDescriptorDto,
  AdminAddonDto,
} from './dto/addon.dto.js';
import { HttpAddon, normalizeBase, validateManifest } from './http.addon.js';
import { AddonRecord } from './schemas/addon.schema.js';

interface AddonRecordLean {
  _id: unknown;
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
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const records = (await this.addonModel.find({ enabled: true }).lean().exec()) as unknown as AddonRecordLean[];
      for (const record of records) {
        try {
          const baseUrl = this.encryption.decrypt(record.baseUrlEncrypted);
          const manifest = validateManifest(record.manifest);
          this.registry.register(new HttpAddon(manifest, baseUrl, this.env.allowPrivateUpstreams));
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

  async install(manifestUrl: string, actorId: string | null): Promise<AdminAddonDto> {
    const { manifest, baseUrl, manifestUrl: url } = await this.fetchManifest(manifestUrl, actorId ?? undefined);
    const existing = await this.addonModel.findOne({ manifestId: manifest.id }).exec();
    if (existing) throw new AppException('ADDON_ALREADY_INSTALLED', 409, 'Ya hay un addon instalado con ese ID');
    const record = await this.addonModel.create({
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
    this.registry.register(new HttpAddon(manifest, baseUrl, this.env.allowPrivateUpstreams));
    return this.toAdminDto(record.toObject() as unknown as AddonRecordLean);
  }

  async listAdmin(): Promise<AdminAddonDto[]> {
    const records = (await this.addonModel.find({}).sort({ createdAt: 1 }).lean().exec()) as unknown as AddonRecordLean[];
    return records.map((record) => this.toAdminDto(record));
  }

  async listPublic(): Promise<AddonManifestPublicDto[]> {
    const internalId = 'org.josetev.library';
    const records = (await this.addonModel.find({ enabled: true }).lean().exec()) as unknown as AddonRecordLean[];
    const byManifestId = new Map(records.map((record) => [record.manifestId, record]));
    return this.registry
      .list()
      .filter((addon) => addon.manifest.id === internalId || byManifestId.has(addon.manifest.id))
      .map((addon) => this.toPublicDto(addon, addon.manifest.id === internalId));
  }

  private async loadRecord(id: string): Promise<AddonRecordLean> {
    if (!isValidObjectId(id)) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
    const record = (await this.addonModel.findById(id).lean().exec()) as unknown as AddonRecordLean | null;
    if (!record) throw new AppException('ADDON_NOT_FOUND', 404, 'Addon no encontrado');
    return record;
  }

  async update(id: string, input: { enabled?: boolean }): Promise<AdminAddonDto> {
    const record = await this.loadRecord(id);
    const nextEnabled = input.enabled ?? record.enabled;
    if (!nextEnabled) {
      this.registry.unregister(record.manifestId);
    } else {
      const baseUrl = this.encryption.decrypt(record.baseUrlEncrypted);
      const manifest = validateManifest(record.manifest);
      this.registry.register(new HttpAddon(manifest, baseUrl, this.env.allowPrivateUpstreams));
    }
    const updated = (await this.addonModel
      .findOneAndUpdate({ _id: record._id }, { $set: { enabled: nextEnabled, lastError: null } }, { returnDocument: 'after' })
      .lean()
      .exec()) as unknown as AddonRecordLean;
    return this.toAdminDto(updated);
  }

  async remove(id: string): Promise<void> {
    const record = await this.loadRecord(id);
    this.registry.unregister(record.manifestId);
    await this.addonModel.deleteOne({ _id: record._id }).exec();
  }

  async refresh(id: string): Promise<AdminAddonDto> {
    const record = await this.loadRecord(id);
    let manifestUrl: string;
    try {
      manifestUrl = this.encryption.decrypt(record.manifestUrlEncrypted);
    } catch {
      throw new AppException('ADDON_FETCH_FAILED', 502, 'La URL del addon no se pudo descifrar');
    }
    try {
      const { manifest, baseUrl } = await this.fetchManifest(manifestUrl);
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
      if (updated.enabled) this.registry.register(new HttpAddon(manifest, baseUrl, this.env.allowPrivateUpstreams));
      return this.toAdminDto(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : 'Error desconocido';
      await this.addonModel.updateOne({ _id: record._id }, { $set: { lastError: message, lastFetchedAt: new Date() } }).exec();
      throw error;
    }
  }

  async catalog(type: string, id: string, extra: { search?: string; skip?: number }, addonId?: string, userId?: string): Promise<AddonCatalogItemDto[]> {
    const addons = addonId ? [this.registry.get(addonId)].filter((item): item is Addon => Boolean(item)) : this.registry.list();
    const items: AddonCatalogItemDto[] = [];
    for (const addon of addons) {
      if (!addon.catalog) continue;
      if (!addon.manifest.catalogs.some((catalog) => catalog.type === type && catalog.id === id)) continue;
      try {
        const result = await addon.catalog(
          type,
          id,
          {
            ...(extra.search?.trim() ? { search: extra.search.trim() } : {}),
            ...(extra.skip !== undefined ? { skip: String(extra.skip) } : {}),
          },
          { userId },
        );
        for (const meta of result.metas ?? []) {
          if (items.length >= 100) break;
          items.push({
            addonId: addon.manifest.id,
            addonName: addon.manifest.name,
            id: meta.id,
            type: meta.type,
            name: meta.name,
            poster: meta.poster ?? null,
            description: meta.description ?? null,
            releaseInfo: meta.releaseInfo ?? null,
            ...(meta.genres ? { genres: meta.genres } : {}),
          });
        }
      } catch {
        // Un addon caído no bloquea al resto.
      }
    }
    return items;
  }

  async meta(type: string, id: string, addonId?: string, userId?: string): Promise<{ addonId: string; meta: Record<string, unknown> }> {
    let addon: Addon | undefined;
    if (addonId) {
      addon = this.registry.get(addonId);
      if (!addon?.meta) throw new AppException('ADDON_META_NOT_FOUND', 404, 'No se encontró la ficha solicitada');
      const response = await addon.meta(type, id, { userId });
      return { addonId: addon.manifest.id, meta: response.meta as unknown as Record<string, unknown> };
    }
    return this.registry.meta(type, id, { userId }) as Promise<{ addonId: string; meta: Record<string, unknown> }>;
  }

  async streams(type: string, id: string, userId?: string): Promise<AddonStreamDescriptorDto[]> {
    const resolved = await this.registry.stream(type, id, { userId });
    return resolved.map((item, index) => ({
      index,
      addonId: item.addonId,
      addonName: item.addonName,
      name: item.stream.name ?? null,
      title: item.stream.title ?? null,
      description: item.stream.description ?? null,
      format: item.stream.url ? formatOf(item.stream.url) : 'file',
    }));
  }

  async playback(user: AuthUser, dto: AddonPlaybackDto): Promise<AddonPlaybackTicketDto> {
    const resolved = (await this.registry.stream(dto.type, dto.id, { userId: user.id })).filter((item) =>
      dto.addonId ? item.addonId === dto.addonId : true,
    );
    const candidate = resolved[dto.index];
    if (!candidate?.stream.url) throw new AppException('ADDON_STREAM_NOT_FOUND', 404, 'El stream seleccionado no está disponible');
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
      title: candidate.stream.title ?? candidate.stream.name ?? candidate.addonName,
      format,
      addonId: candidate.addonId,
    };
  }
}
