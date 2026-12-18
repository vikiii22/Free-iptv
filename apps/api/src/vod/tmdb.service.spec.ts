import { afterEach, describe, expect, it, vi } from 'vitest';
import { EncryptionService } from '../common/encryption.service.js';
import type { EnvConfig } from '../config/env.js';
import type { SettingsService } from '../settings/settings.service.js';
import { TmdbService } from './tmdb.service.js';

const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const encryption = new EncryptionService(KEY);

function buildService(options: { storedKey?: string | null; envKey?: string } = {}): {
  service: TmdbService;
  settings: SettingsService;
} {
  const settings = {
    getGlobal: vi.fn().mockResolvedValue({
      tmdb: { apiKeyEncrypted: options.storedKey ? encryption.encrypt(options.storedKey) : null },
    }),
  } as unknown as SettingsService;
  const env = { tmdbApiKey: options.envKey ?? '' } as EnvConfig;
  return { service: new TmdbService(settings, encryption, env), settings };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('TmdbService', () => {
  it('sin clave no consulta TMDB y devuelve null', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { service } = buildService();
    expect(await service.isConfigured()).toBe(false);
    expect(await service.enrichMedia({ kind: 'movie', title: 'Sintel', year: 2010 })).toBeNull();
    expect(await service.testConnection()).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enriquece película con clave cifrada de Settings, mapea edad ES y cachea', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).not.toContain('api_key=undefined');
      if (url.includes('/search/movie')) {
        return jsonResponse({ results: [{ id: 42, title: 'Sintel', release_date: '2010-09-27' }] });
      }
      if (url.includes('/movie/42')) {
        return jsonResponse({
          id: 42,
          imdb_id: 'tt1727587',
          title: 'Sintel',
          original_title: 'Sintel',
          overview: 'Un corto de animación.',
          poster_path: '/poster.jpg',
          backdrop_path: '/back.jpg',
          release_date: '2010-09-27',
          runtime: 15,
          genres: [{ name: 'Animación' }],
          spoken_languages: [{ english_name: 'Español' }],
          production_countries: [{ name: 'Países Bajos' }],
          popularity: 12.5,
          credits: {
            cast: [{ name: 'Halina Reijn' }],
            crew: [{ name: 'Colin Levy', job: 'Director' }],
          },
          videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'abc123' }] },
          release_dates: {
            results: [
              { iso_3166_1: 'ES', release_dates: [{ certification: '12' }] },
              { iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] },
            ],
          },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    const { service } = buildService({ storedKey: 'secret-key' });
    expect(await service.isConfigured()).toBe(true);

    const enriched = await service.enrichMedia({ kind: 'movie', title: 'Sintel', year: 2010 });
    expect(enriched).toMatchObject({
      tmdbId: '42',
      imdbId: 'tt1727587',
      overview: 'Un corto de animación.',
      poster: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      backdrop: 'https://image.tmdb.org/t/p/w1280/back.jpg',
      year: 2010,
      runtimeMinutes: 15,
      genres: ['Animación'],
      cast: ['Halina Reijn'],
      director: ['Colin Levy'],
      ageRating: 12,
      trailerUrl: 'https://www.youtube.com/watch?v=abc123',
      popularity: 12.5,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(firstUrl).toContain('api_key=secret-key');
    expect(firstUrl).toContain('language=es-ES');

    // Segunda llamada idéntica: todo sale de caché.
    await service.enrichMedia({ kind: 'movie', title: 'Sintel', year: 2010 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('enriquece series con temporadas y usa certificación US si no hay ES', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/search/tv')) {
        return jsonResponse({ results: [{ id: 7, name: 'Cortos Blender', first_air_date: '2020-01-01' }] });
      }
      if (url.includes('/tv/7/season/1')) {
        return jsonResponse({
          episodes: [
            { episode_number: 1, name: 'Big Buck Bunny', overview: 'Un conejo.', still_path: '/e1.jpg', runtime: 10, air_date: '2020-01-01' },
          ],
        });
      }
      if (url.includes('/tv/7')) {
        return jsonResponse({
          id: 7,
          name: 'Cortos Blender',
          original_name: 'Blender Shorts',
          overview: 'Serie de cortos.',
          first_air_date: '2020-01-01',
          episode_run_time: [10],
          genres: [{ name: 'Animación' }],
          credits: { cast: [], crew: [{ name: 'Creador', job: 'Creator' }] },
          videos: { results: [] },
          content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-14' }] },
          external_ids: { imdb_id: 'tt999' },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    const { service } = buildService({ envKey: 'env-key' });
    const enriched = await service.enrichMedia({
      kind: 'series',
      title: 'Cortos Blender',
      year: 2020,
      seasons: [{ seasonNumber: 1 }],
    });
    expect(enriched).toMatchObject({
      tmdbId: '7',
      originalTitle: 'Blender Shorts',
      ageRating: 14,
      seasons: [
        expect.objectContaining({
          seasonNumber: 1,
          episodes: [
            expect.objectContaining({
              episodeNumber: 1,
              title: 'Big Buck Bunny',
              still: 'https://image.tmdb.org/t/p/w300/e1.jpg',
              runtimeMinutes: 10,
            }),
          ],
        }),
      ],
    });
    expect(enriched?.seasons?.[0]?.episodes[0]?.airDate).toBeInstanceOf(Date);
  });

  it('devuelve null si TMDB falla y explica el resultado del test de conexión', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('nope', { status: 500 }))
      .mockResolvedValueOnce(new Response('no', { status: 401 }))
      .mockRejectedValueOnce(new Error('network'));
    vi.stubGlobal('fetch', fetchMock);
    const { service } = buildService({ storedKey: 'bad-key' });
    expect(await service.enrichMedia({ kind: 'movie', title: 'X' })).toBeNull();
    const unauthorized = await service.testConnection();
    expect(unauthorized.ok).toBe(false);
    expect(unauthorized.message).toMatch(/no es válida/i);
    const network = await service.testConnection('otra');
    expect(network.ok).toBe(false);
    expect(network.message).toMatch(/No se pudo conectar/i);
  });
});
