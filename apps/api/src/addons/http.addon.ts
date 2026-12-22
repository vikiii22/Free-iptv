import { readResponseBuffer } from '../common/http-body.js';
import { AppException } from '../common/app-exception.js';
import { safeFetch } from '../common/url-safety.js';
import type {
  Addon,
  AddonCatalogDescriptor,
  AddonManifest,
  AddonMeta,
  AddonMetaPreview,
  AddonResourceDescriptor,
  AddonStream,
} from './addon.types.js';

const MAX_ADDON_RESPONSE_BYTES = 16 * 1024 * 1024;
const ADDON_TIMEOUT_MS = 20_000;

function normalizeBase(manifestUrl: string): string {
  const url = new URL(manifestUrl);
  let pathname = url.pathname;
  if (pathname.endsWith('/manifest.json')) {
    pathname = pathname.slice(0, -'manifest.json'.length);
  } else if (pathname.endsWith('manifest.json')) {
    pathname = pathname.slice(0, -'manifest.json'.length);
  } else if (!pathname.endsWith('/')) {
    pathname = `${pathname}/`;
  }
  if (!pathname.endsWith('/')) pathname = `${pathname}/`;
  return `${url.origin}${pathname}`;
}

function sanitizeString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed || null;
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeAddonMeta(item: Record<string, unknown>, type: string, fallbackId: string): AddonMeta {
  const meta: AddonMeta = {
    id: sanitizeString(item.id, 200) ?? fallbackId,
    type: sanitizeString(item.type, 40) ?? type,
    name: sanitizeString(item.name, 200) ?? fallbackId,
  };
  const imdbId = sanitizeString(item.imdb_id, 40) ?? sanitizeString(item.imdbId, 40);
  if (imdbId) meta.imdbId = imdbId;
  const poster = safeHttpUrl(item.poster);
  if (poster) meta.poster = poster;
  const background = safeHttpUrl(item.background);
  if (background) meta.background = background;
  const logo = safeHttpUrl(item.logo);
  if (logo) meta.logo = logo;
  const description = sanitizeString(item.description, 4000);
  if (description) meta.description = description;
  const releaseInfo = sanitizeString(item.releaseInfo, 80) ?? sanitizeString(item.year, 80);
  if (releaseInfo) meta.releaseInfo = releaseInfo;
  const runtime = sanitizeString(item.runtime, 40);
  if (runtime) meta.runtime = runtime;
  const rawAge = item.ageRating ?? item.certification ?? item.contentRating ?? item.pegi ?? item.maturityRating;
  if (typeof rawAge === 'string' || typeof rawAge === 'number') {
    const ageRating = sanitizeString(String(rawAge), 20);
    if (ageRating) meta.ageRating = ageRating;
  }
  const rating = sanitizeString(item.imdbRating, 10);
  if (rating) meta.imdbRating = rating;
  if (Array.isArray(item.cast)) meta.cast = item.cast.filter((x): x is string => typeof x === 'string').slice(0, 20);
  if (Array.isArray(item.director)) meta.director = item.director.filter((x): x is string => typeof x === 'string').slice(0, 10);
  const rawGenres = Array.isArray(item.genres) ? item.genres : Array.isArray(item.genre) ? item.genre : null;
  if (rawGenres) meta.genres = rawGenres.filter((x): x is string => typeof x === 'string').slice(0, 10);
  if (Array.isArray(item.videos)) {
    meta.videos = item.videos
      .filter((video): video is Record<string, unknown> => Boolean(video && typeof video === 'object' && !Array.isArray(video)))
      .slice(0, 500)
      .map((video) => {
        const season = typeof video.season === 'number' ? video.season : undefined;
        const episode =
          typeof video.episode === 'number'
            ? video.episode
            : typeof video.number === 'number'
              ? video.number
              : undefined;
        const title = sanitizeString(video.title, 200) ?? sanitizeString(video.name, 200) ?? '';
        const overview = sanitizeString(video.overview, 2000) ?? sanitizeString(video.description, 2000);
        const thumbnail = safeHttpUrl(video.thumbnail);
        return {
          id: sanitizeString(video.id, 200) ?? '',
          title,
          ...(season !== undefined ? { season } : {}),
          ...(episode !== undefined ? { episode } : {}),
          ...(overview ? { overview } : {}),
          ...(thumbnail ? { thumbnail } : {}),
        };
      })
      .filter((video) => video.id);
  }
  return meta;
}

export function validateManifest(raw: unknown): AddonManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppException('INVALID_ADDON_MANIFEST', 400, 'El manifest del addon no es un objeto válido');
  }
  const source = raw as Record<string, unknown>;
  const id = sanitizeString(source.id, 120);
  const version = sanitizeString(source.version, 40);
  const name = sanitizeString(source.name, 120);
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id) || id.length < 3) {
    throw new AppException('INVALID_ADDON_MANIFEST', 400, 'manifest.id no es válido');
  }
  if (id === 'org.josetev.library') {
    throw new AppException('RESERVED_ADDON_ID', 409, 'Ese ID de addon está reservado para el addon interno');
  }
  if (!version || !name) throw new AppException('INVALID_ADDON_MANIFEST', 400, 'manifest requiere name y version');
  if (!Array.isArray(source.resources) || !Array.isArray(source.types) || !Array.isArray(source.catalogs)) {
    throw new AppException('INVALID_ADDON_MANIFEST', 400, 'manifest requiere resources, types y catalogs');
  }
  const types = source.types.filter((item): item is string => typeof item === 'string').slice(0, 30);
  if (types.length === 0) throw new AppException('INVALID_ADDON_MANIFEST', 400, 'manifest.types está vacío');
  const resources: Array<string | AddonResourceDescriptor> = [];
  for (const entry of source.resources.slice(0, 30)) {
    if (typeof entry === 'string' && entry.trim()) {
      resources.push(entry.trim().slice(0, 40));
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const resource = entry as Record<string, unknown>;
      if (typeof resource.name !== 'string' || !resource.name.trim()) continue;
      const descriptor: AddonResourceDescriptor = { name: resource.name.trim().slice(0, 40) };
      if (Array.isArray(resource.types)) {
        descriptor.types = resource.types.filter((item): item is string => typeof item === 'string').slice(0, 30);
      }
      if (Array.isArray(resource.idPrefixes)) {
        descriptor.idPrefixes = resource.idPrefixes
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 30)
          .map((item) => item.slice(0, 80));
      }
      resources.push(descriptor);
    }
  }
  const catalogs: AddonCatalogDescriptor[] = [];
  for (const entry of source.catalogs.slice(0, 50)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const catalog = entry as Record<string, unknown>;
    const type = sanitizeString(catalog.type, 40);
    const catalogId = sanitizeString(catalog.id, 80);
    if (!type || !catalogId) continue;
    const descriptor: AddonCatalogDescriptor = { type, id: catalogId };
    const catalogName = sanitizeString(catalog.name, 120);
    if (catalogName) descriptor.name = catalogName;
    if (typeof catalog.pageSize === 'number' && Number.isFinite(catalog.pageSize) && catalog.pageSize > 0) {
      descriptor.pageSize = Math.min(100, Math.floor(catalog.pageSize));
    }
    if (Array.isArray(catalog.extra)) {
      descriptor.extra = catalog.extra
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
        .slice(0, 10)
        .map((item) => ({
          name: sanitizeString(item.name, 40) ?? 'extra',
          ...(typeof item.isRequired === 'boolean' ? { isRequired: item.isRequired } : {}),
          ...(Array.isArray(item.options)
            ? { options: item.options.filter((option): option is string => typeof option === 'string').slice(0, 30) }
            : {}),
        }));
    }
    catalogs.push(descriptor);
  }
  const manifest: AddonManifest = {
    id,
    version,
    name,
    description: sanitizeString(source.description, 500) ?? '',
    resources,
    types,
    catalogs,
  };
  const logo = safeHttpUrl(source.logo);
  const background = safeHttpUrl(source.background);
  if (logo) manifest.logo = logo;
  if (background) manifest.background = background;
  if (Array.isArray(source.idPrefixes)) {
    manifest.idPrefixes = source.idPrefixes
      .filter((item): item is string => typeof item === 'string')
      .slice(0, 30)
      .map((item) => item.slice(0, 80));
  }
  return manifest;
}

export class HttpAddon implements Addon {
  constructor(
    readonly manifest: AddonManifest,
    private readonly baseUrl: string,
    private readonly allowPrivate: boolean,
    readonly ownerId: string | null = null,
  ) {}

  private async fetchJson(path: string, timeoutMs = ADDON_TIMEOUT_MS): Promise<unknown> {
    const url = `${this.baseUrl}${path.replace(/^\/+/, '')}`;
    let response: Response;
    try {
      response = await safeFetch(
        url,
        { method: 'GET', headers: { accept: 'application/json', 'user-agent': 'JoseteV/0.1 (+addons)' }, signal: AbortSignal.timeout(timeoutMs) },
        { allowPrivate: this.allowPrivate },
      );
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw new AppException('ADDON_FETCH_FAILED', 502, 'No se pudo contactar con el addon');
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new AppException('ADDON_FETCH_FAILED', 502, `El addon respondió HTTP ${response.status}`);
    }
    const buffer = await readResponseBuffer(response, MAX_ADDON_RESPONSE_BYTES);
    try {
      return JSON.parse(buffer.toString('utf8')) as unknown;
    } catch {
      throw new AppException('ADDON_INVALID_RESPONSE', 502, 'El addon devolvió una respuesta JSON inválida');
    }
  }

  private hasResource(name: string): boolean {
    return this.manifest.resources.some((resource) =>
      typeof resource === 'string' ? resource === name : resource.name === name,
    );
  }

  private async fetchJsonSafe(path: string, timeoutMs = ADDON_TIMEOUT_MS): Promise<unknown> {
    try {
      return await this.fetchJson(path, timeoutMs);
    } catch (error) {
      if (error instanceof AppException && error.code === 'ADDON_FETCH_FAILED' && /HTTP 404/.test(error.message)) {
        return null;
      }
      throw error;
    }
  }

  async catalog(type: string, id: string, extra: Record<string, string> = {}): Promise<{ metas: AddonMetaPreview[] }> {
    const supported = this.manifest.catalogs.some((catalog) => catalog.type === type && catalog.id === id);
    if (!supported) return { metas: [] };
    const extraParts: string[] = [];
    for (const [key, value] of Object.entries(extra)) {
      if (!/^[A-Za-z0-9_-]+$/.test(key)) continue;
      const trimmed = value?.trim();
      if (trimmed) extraParts.push(`${key}=${encodeURIComponent(trimmed.slice(0, 200))}`);
    }
    const extraPath = extraParts.length > 0 ? `/${extraParts.join('&')}` : '';
    const path = `catalog/${encodeURIComponent(type)}/${encodeURIComponent(id)}${extraPath}.json`;
    const raw = (await this.fetchJsonSafe(path, 35_000)) as { metas?: unknown } | null;
    const metasRaw = Array.isArray(raw?.metas) ? raw.metas : [];
    const metas: AddonMetaPreview[] = [];
    for (const entry of metasRaw.slice(0, 500)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const metaId = sanitizeString(item.id, 200) ?? sanitizeString(item.imdb_id, 200);
      const metaType = sanitizeString(item.type, 40) ?? type;
      const name = sanitizeString(item.name, 200);
      if (!metaId || !name) continue;
      const meta: AddonMetaPreview = { id: metaId, type: metaType, name };
      const imdbId = sanitizeString(item.imdb_id, 40) ?? sanitizeString(item.imdbId, 40);
      if (imdbId) meta.imdbId = imdbId;
      const poster = safeHttpUrl(item.poster);
      if (poster) meta.poster = poster;
      if (item.posterShape === 'square' || item.posterShape === 'poster' || item.posterShape === 'landscape') {
        meta.posterShape = item.posterShape;
      }
      const description = sanitizeString(item.description, 500);
      if (description) meta.description = description;
      const releaseInfo = sanitizeString(item.releaseInfo, 80) ?? sanitizeString(item.year, 80);
      if (releaseInfo) meta.releaseInfo = releaseInfo;
      const rawGenres = Array.isArray(item.genres) ? item.genres : Array.isArray(item.genre) ? item.genre : null;
      if (rawGenres) {
        meta.genres = rawGenres.filter((genre): genre is string => typeof genre === 'string').slice(0, 10);
      }
      const rating = sanitizeString(item.imdbRating, 10);
      if (rating) meta.imdbRating = rating;
      metas.push(meta);
    }
    return { metas };
  }

  async meta(type: string, id: string): Promise<{ meta: AddonMeta }> {
    if (!this.hasResource('meta')) {
      throw new AppException('ADDON_META_NOT_FOUND', 404, 'Este addon no ofrece fichas de contenido');
    }
    const raw = (await this.fetchJsonSafe(`meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`)) as {
      meta?: unknown;
    } | null;
    if (!raw?.meta || typeof raw.meta !== 'object' || Array.isArray(raw.meta)) {
      throw new AppException('ADDON_META_NOT_FOUND', 404, 'Elemento no encontrado en el addon');
    }
    const item = raw.meta as Record<string, unknown>;
    const meta = normalizeAddonMeta(item, type, id);
    return { meta };
  }

  async stream(type: string, id: string): Promise<{ streams: AddonStream[] }> {
    if (!this.hasResource('stream')) return { streams: [] };
    const raw = (await this.fetchJsonSafe(`stream/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`)) as {
      streams?: unknown;
    } | null;
    const streamsRaw = Array.isArray(raw?.streams) ? raw.streams : [];
    const streams: AddonStream[] = [];
    for (const entry of streamsRaw.slice(0, 50)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const item = entry as Record<string, unknown>;
      const url = safeHttpUrl(item.url);
      const rawHash = typeof item.infoHash === 'string' ? item.infoHash.trim() : '';
      const infoHash = /^[a-fA-F0-9]{40}$/.test(rawHash) ? rawHash.toLowerCase() : null;
      if (!url && !infoHash) continue;
      const stream: AddonStream = url ? { url } : { infoHash: infoHash as string };
      if (!url && infoHash && typeof item.fileIdx === 'number' && Number.isInteger(item.fileIdx) && item.fileIdx >= 0) {
        stream.fileIdx = item.fileIdx;
      }
      if (Array.isArray(item.sources)) {
        const trackers: string[] = [];
        for (const rawSource of item.sources.slice(0, 30)) {
          if (typeof rawSource !== 'string') continue;
          const candidate = rawSource.startsWith('tracker:')
            ? rawSource.slice('tracker:'.length)
            : rawSource;
          if (!/^(udp|https?|wss?):\/\//i.test(candidate)) continue;
          trackers.push(candidate.slice(0, 500));
          if (trackers.length >= 20) break;
        }
        if (trackers.length > 0) stream.trackers = trackers;
      }
      const name = sanitizeString(item.name, 160);
      const title = sanitizeString(item.title, 500);
      const description = sanitizeString(item.description, 500);
      if (name) stream.name = name;
      if (title) stream.title = title;
      if (description) stream.description = description;
      const hints = item.behaviorHints;
      if (hints && typeof hints === 'object' && !Array.isArray(hints)) {
        const hintsRecord = hints as Record<string, unknown>;
        const filename = sanitizeString(hintsRecord.filename, 300);
        const requestHeaders = hintsRecord.proxyHeaders;
        const behaviorHints: NonNullable<AddonStream['behaviorHints']> = {};
        if (filename) behaviorHints.filename = filename;
        if (requestHeaders && typeof requestHeaders === 'object' && !Array.isArray(requestHeaders)) {
          const request = (requestHeaders as Record<string, unknown>).request;
          if (request && typeof request === 'object' && !Array.isArray(request)) {
            const headers: Record<string, string> = {};
            for (const [key, value] of Object.entries(request as Record<string, unknown>).slice(0, 20)) {
              if (typeof value === 'string' && /^[a-z0-9-]{1,60}$/i.test(key)) {
                headers[key.toLowerCase()] = value.slice(0, 500);
              }
            }
            if (Object.keys(headers).length > 0) behaviorHints.proxyHeaders = { request: headers };
          }
        }
        if (Object.keys(behaviorHints).length > 0) stream.behaviorHints = behaviorHints;
      }
      streams.push(stream);
    }
    return { streams };
  }
}

export { normalizeBase };
