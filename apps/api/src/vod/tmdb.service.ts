import { Inject, Injectable, Logger } from '@nestjs/common';
import { EncryptionService } from '../common/encryption.service.js';
import { effectiveAgeRating, parseAgeRating } from '../common/age-rating.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { SettingsService } from '../settings/settings.service.js';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';
const REQUEST_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const MAX_SEASONS_TO_FETCH = 6;

export interface TmdbTestResult {
  ok: boolean;
  message: string;
}

export interface TmdbSeasonEnrichment {
  seasonNumber: number;
  episodes: Array<{
    episodeNumber: number;
    title: string;
    overview: string;
    still: string | null;
    runtimeMinutes: number | null;
    airDate: Date | null;
  }>;
}

export interface TmdbEnrichment {
  tmdbId: string;
  imdbId: string | null;
  originalTitle: string;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  year: number | null;
  runtimeMinutes: number | null;
  genres: string[];
  languages: string[];
  countries: string[];
  cast: string[];
  director: string[];
  ageRating: number | null;
  trailerUrl: string | null;
  popularity: number;
  seasons?: TmdbSeasonEnrichment[];
}

export interface TmdbEnrichTarget {
  kind: 'movie' | 'series';
  title: string;
  year?: number | null;
  seasons?: Array<{ seasonNumber: number }>;
}

interface TmdbSearchResult {
  id?: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
}

interface TmdbSearchResponse {
  results?: TmdbSearchResult[];
}

interface TmdbCredits {
  cast?: Array<{ name?: string }>;
  crew?: Array<{ name?: string; job?: string }>;
}

interface TmdbVideos {
  results?: Array<{ site?: string; type?: string; key?: string }>;
}

interface TmdbMovieDetails {
  id?: number;
  imdb_id?: string | null;
  title?: string;
  original_title?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  runtime?: number | null;
  genres?: Array<{ name?: string }>;
  spoken_languages?: Array<{ english_name?: string; name?: string }>;
  production_countries?: Array<{ name?: string }>;
  popularity?: number;
  credits?: TmdbCredits;
  videos?: TmdbVideos;
  release_dates?: {
    results?: Array<{
      iso_3166_1?: string;
      release_dates?: Array<{ certification?: string }>;
    }>;
  };
}

interface TmdbSeriesDetails {
  id?: number;
  external_ids?: { imdb_id?: string | null };
  name?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  first_air_date?: string;
  episode_run_time?: number[];
  genres?: Array<{ name?: string }>;
  spoken_languages?: Array<{ english_name?: string; name?: string }>;
  production_countries?: Array<{ name?: string }>;
  popularity?: number;
  credits?: TmdbCredits;
  videos?: TmdbVideos;
  content_ratings?: {
    results?: Array<{ iso_3166_1?: string; rating?: string }>;
  };
}

interface TmdbSeasonDetails {
  episodes?: Array<{
    episode_number?: number;
    name?: string;
    overview?: string;
    still_path?: string | null;
    runtime?: number | null;
    air_date?: string | null;
  }>;
}

function normalizeTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function imageUrl(path: unknown, size: string): string | null {
  if (typeof path !== 'string' || !path.trim()) return null;
  const cleaned = path.startsWith('/') ? path : `/${path}`;
  return `${TMDB_IMAGE_BASE}/${size}${cleaned}`;
}

function yearOf(date: unknown): number | null {
  if (typeof date !== 'string' || date.length < 4) return null;
  const year = Number(date.slice(0, 4));
  return Number.isInteger(year) && year > 1800 ? year : null;
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pickTrailer(videos: TmdbVideos | undefined): string | null {
  const list = videos?.results ?? [];
  const candidates = list.filter((item) => item.site === 'YouTube' && typeof item.key === 'string' && item.key);
  const trailer = candidates.find((item) => item.type === 'Trailer') ?? candidates.find((item) => item.type === 'Teaser') ?? candidates[0];
  return trailer?.key ? `https://www.youtube.com/watch?v=${trailer.key}` : null;
}

function pickCertification(
  entries: Array<{ country?: string; rating?: string }> | undefined,
): number | null {
  if (!entries || entries.length === 0) return null;
  for (const country of ['ES', 'US']) {
    const found = entries.find((entry) => entry.country === country && entry.rating?.trim());
    if (found) {
      const parsed = parseAgeRating(found.rating);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

@Injectable()
export class TmdbService {
  private readonly logger = new Logger(TmdbService.name);
  private readonly cache = new Map<string, { value: unknown; expiresAt: number }>();

  constructor(
    private readonly settings: SettingsService,
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private async resolveKey(override?: string): Promise<string | null> {
    const explicit = override?.trim();
    if (explicit) return explicit;
    const global = await this.settings.getGlobal();
    if (global.tmdb.apiKeyEncrypted) {
      try {
        const decrypted = this.encryption.decrypt(global.tmdb.apiKeyEncrypted).trim();
        if (decrypted) return decrypted;
      } catch {
        this.logger.warn('La clave TMDB guardada no se pudo descifrar');
      }
    }
    return this.env.tmdbApiKey.trim() || null;
  }

  async isConfigured(): Promise<boolean> {
    return (await this.resolveKey()) !== null;
  }

  private buildUrl(path: string, key: string, params: Record<string, string> = {}): string {
    const url = new URL(`${TMDB_BASE_URL}${path}`);
    url.searchParams.set('api_key', key);
    url.searchParams.set('language', 'es-ES');
    for (const [name, value] of Object.entries(params)) {
      if (value) url.searchParams.set(name, value);
    }
    return url.toString();
  }

  private async fetchJson<T>(url: string): Promise<T | null> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      return null;
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      return null;
    }
    try {
      return (await response.json()) as T;
    } catch {
      return null;
    }
  }

  private async cached<T>(cacheKey: string, load: () => Promise<T | null>): Promise<T | null> {
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.value as T;
    const value = await load();
    if (value !== null) {
      if (this.cache.size >= CACHE_MAX_ENTRIES) this.cache.clear();
      this.cache.set(cacheKey, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return value;
  }

  async testConnection(apiKeyOverride?: string): Promise<TmdbTestResult> {
    const key = await this.resolveKey(apiKeyOverride);
    if (!key) return { ok: false, message: 'No hay una clave TMDB configurada' };
    try {
      const response = await fetch(this.buildUrl('/configuration', key), {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) {
        void response.body?.cancel().catch(() => undefined);
        return { ok: true, message: 'Conexión con TMDB correcta' };
      }
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 401) return { ok: false, message: 'La clave TMDB no es válida' };
      return { ok: false, message: `TMDB respondió HTTP ${response.status}` };
    } catch {
      return { ok: false, message: 'No se pudo conectar con TMDB' };
    }
  }

  private async search(path: '/search/movie' | '/search/tv', title: string, year: number | null | undefined, key: string): Promise<TmdbSearchResult | null> {
    const cacheKey = `search:${path}:${normalizeTitle(title)}:${year ?? ''}`;
    const response = await this.cached(cacheKey, () =>
      this.fetchJson<TmdbSearchResponse>(
        this.buildUrl(path, key, {
          query: title,
          ...(year ? (path === '/search/movie' ? { year: String(year) } : { first_air_date_year: String(year) }) : {}),
          include_adult: 'false',
        }),
      ),
    );
    const results = response?.results ?? [];
    if (results.length === 0) return null;
    const wanted = normalizeTitle(title);
    const nameOf = (entry: TmdbSearchResult): string =>
      normalizeTitle(entry.title ?? entry.name ?? '');
    const yearOfEntry = (entry: TmdbSearchResult): number | null =>
      yearOf(path === '/search/movie' ? entry.release_date : entry.first_air_date);
    return (
      results.find((entry) => nameOf(entry) === wanted && (!year || yearOfEntry(entry) === year)) ??
      results.find((entry) => nameOf(entry) === wanted) ??
      results.find((entry) => !year || yearOfEntry(entry) === year) ??
      results[0] ??
      null
    );
  }

  private async enrichMovie(target: TmdbEnrichTarget, key: string): Promise<TmdbEnrichment | null> {
    const found = await this.search('/search/movie', target.title, target.year, key);
    if (!found?.id) return null;
    const id = String(found.id);
    const details = await this.cached(`movie:${id}`, () =>
      this.fetchJson<TmdbMovieDetails>(
        this.buildUrl(`/movie/${id}`, key, { append_to_response: 'credits,videos,release_dates' }),
      ),
    );
    if (!details) return null;
    const certifications =
      details.release_dates?.results?.flatMap((entry) =>
        (entry.release_dates ?? []).map((release) => ({
          country: entry.iso_3166_1,
          rating: release.certification,
        })),
      ) ?? [];
    return {
      tmdbId: id,
      imdbId: details.imdb_id ?? null,
      originalTitle: details.original_title ?? details.title ?? target.title,
      overview: details.overview ?? '',
      poster: imageUrl(details.poster_path, 'w500'),
      backdrop: imageUrl(details.backdrop_path, 'w1280'),
      year: yearOf(details.release_date) ?? target.year ?? null,
      runtimeMinutes: typeof details.runtime === 'number' && details.runtime > 0 ? details.runtime : null,
      genres: (details.genres ?? []).map((genre) => genre.name).filter((name): name is string => Boolean(name)),
      languages: (details.spoken_languages ?? [])
        .map((lang) => lang.english_name ?? lang.name)
        .filter((name): name is string => Boolean(name)),
      countries: (details.production_countries ?? [])
        .map((country) => country.name)
        .filter((name): name is string => Boolean(name)),
      cast: (details.credits?.cast ?? [])
        .map((person) => person.name)
        .filter((name): name is string => Boolean(name))
        .slice(0, 10),
      director: (details.credits?.crew ?? [])
        .filter((person) => person.job === 'Director' && person.name)
        .map((person) => person.name as string)
        .slice(0, 3),
      ageRating: pickCertification(certifications),
      trailerUrl: pickTrailer(details.videos),
      popularity: typeof details.popularity === 'number' ? details.popularity : 0,
    };
  }

  private async enrichSeries(target: TmdbEnrichTarget, key: string): Promise<TmdbEnrichment | null> {
    const found = await this.search('/search/tv', target.title, target.year, key);
    if (!found?.id) return null;
    const id = String(found.id);
    const details = await this.cached(`tv:${id}`, () =>
      this.fetchJson<TmdbSeriesDetails>(
        this.buildUrl(`/tv/${id}`, key, { append_to_response: 'credits,videos,content_ratings,external_ids' }),
      ),
    );
    if (!details) return null;
    const ratings = (details.content_ratings?.results ?? []).map((entry) => ({
      country: entry.iso_3166_1,
      rating: entry.rating,
    }));
    const requested = (target.seasons ?? [])
      .map((season) => season.seasonNumber)
      .filter((value) => Number.isInteger(value) && value >= 0)
      .slice(0, MAX_SEASONS_TO_FETCH);
    const seasons: TmdbSeasonEnrichment[] = [];
    for (const seasonNumber of requested) {
      const season = await this.cached(`tv:${id}:season:${seasonNumber}`, () =>
        this.fetchJson<TmdbSeasonDetails>(this.buildUrl(`/tv/${id}/season/${seasonNumber}`, key)),
      );
      if (!season?.episodes) continue;
      seasons.push({
        seasonNumber,
        episodes: season.episodes
          .filter((episode) => typeof episode.episode_number === 'number')
          .map((episode) => ({
            episodeNumber: episode.episode_number as number,
            title: episode.name ?? `Episodio ${episode.episode_number}`,
            overview: episode.overview ?? '',
            still: imageUrl(episode.still_path, 'w300'),
            runtimeMinutes:
              typeof episode.runtime === 'number' && episode.runtime > 0 ? episode.runtime : null,
            airDate: parseDate(episode.air_date),
          })),
      });
    }
    return {
      tmdbId: id,
      imdbId: details.external_ids?.imdb_id ?? null,
      originalTitle: details.original_name ?? details.name ?? target.title,
      overview: details.overview ?? '',
      poster: imageUrl(details.poster_path, 'w500'),
      backdrop: imageUrl(details.backdrop_path, 'w1280'),
      year: yearOf(details.first_air_date) ?? target.year ?? null,
      runtimeMinutes:
        typeof details.episode_run_time?.[0] === 'number' && details.episode_run_time[0] > 0
          ? details.episode_run_time[0]
          : null,
      genres: (details.genres ?? []).map((genre) => genre.name).filter((name): name is string => Boolean(name)),
      languages: (details.spoken_languages ?? [])
        .map((lang) => lang.english_name ?? lang.name)
        .filter((name): name is string => Boolean(name)),
      countries: (details.production_countries ?? [])
        .map((country) => country.name)
        .filter((name): name is string => Boolean(name)),
      cast: (details.credits?.cast ?? [])
        .map((person) => person.name)
        .filter((name): name is string => Boolean(name))
        .slice(0, 10),
      director: (details.credits?.crew ?? [])
        .filter((person) => (person.job === 'Director' || person.job === 'Creator') && person.name)
        .map((person) => person.name as string)
        .slice(0, 3),
      ageRating: pickCertification(ratings),
      trailerUrl: pickTrailer(details.videos),
      popularity: typeof details.popularity === 'number' ? details.popularity : 0,
      seasons,
    };
  }

  async enrichMedia(target: TmdbEnrichTarget): Promise<TmdbEnrichment | null> {
    const key = await this.resolveKey();
    if (!key) return null;
    try {
      return target.kind === 'movie' ? await this.enrichMovie(target, key) : await this.enrichSeries(target, key);
    } catch (error) {
      this.logger.warn(`Enriquecimiento TMDB fallido para "${target.title}": ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  /** Aplica el enriquecimiento a un documento MediaItem sin tocar ofertas ni streams. */
  mapEffectiveRating(value: number | null | undefined): number {
    return effectiveAgeRating(value);
  }
}
