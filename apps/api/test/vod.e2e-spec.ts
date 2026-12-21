import { createServer, type Server } from 'node:http';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Channel } from '../src/channels/schemas/channel.schema.js';
import { MediaItem } from '../src/vod/schemas/media-item.schema.js';
import { PlaybackSession } from '../src/vod/schemas/playback-session.schema.js';
import {
  API,
  closeTestApp,
  createActiveUser,
  createTestApp,
  loginAgent,
  type TestContext,
} from './app-helper.js';

const MP4_BODY = Buffer.from('MP4DATA-0123456789', 'utf8');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('VOD, reproducción, progreso, home y control parental (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let upstreamPort: number;
  let mediaModel: Model<MediaItem>;
  let channelModel: Model<Channel>;
  let sessionModel: Model<PlaybackSession>;
  let adminAuth: Record<string, string>;
  let userAuth: Record<string, string>;
  let lockAuth: Record<string, string>;
  let raceAuth: Record<string, string>;
  let sourceId: string;
  let channelId: string;
  let peliLocalId: string;
  let peliKidsId: string;
  let peliHlsId: string;
  let serieId: string;
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const url = req.url ?? '/';
      const base = `http://127.0.0.1:${upstreamPort}`;
      if (url === '/list.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(
          `#EXTM3U\n` +
            `#EXTINF:-1 tvg-id="local.uno" group-title="General",Canal Local\n${base}/hls/master.m3u8\n` +
            `#EXTINF:-1 tvg-language="es" tvg-rating="+12" group-title="Películas",Peli Local (2020)\n${base}/movie.mp4\n` +
            `#EXTINF:-1 tvg-language="es" tvg-rating="TP" group-title="Películas",Peli Kids (2021)\n${base}/movie-kids.mp4\n` +
            `#EXTINF:-1 tvg-language="es" tvg-rating="18" group-title="Cine",Peli HLS (2019)\n${base}/movie-18.mp4\n` +
            `#EXTINF:-1 tvg-language="es" tvg-rating="+12" group-title="Series",Serie Local S01E01 - Piloto\n${base}/hls/master.m3u8\n` +
            `#EXTINF:-1 tvg-language="es" tvg-rating="+12" group-title="Series",Serie Local S01E02 - Segundo\n${base}/hls/master.m3u8\n`,
        );
        return;
      }
      if (url === '/movie.mp4' || url === '/movie-kids.mp4' || url === '/movie-18.mp4') {
        const range = req.headers.range;
        if (range) {
          const match = /bytes=(\d+)-(\d+)/.exec(String(range));
          const start = match ? Number(match[1]) : 0;
          const end = match ? Math.min(Number(match[2]), MP4_BODY.length - 1) : MP4_BODY.length - 1;
          const chunk = MP4_BODY.subarray(start, end + 1);
          res.writeHead(206, {
            'content-type': 'video/mp4',
            'content-length': String(chunk.length),
            'content-range': `bytes ${start}-${end}/${MP4_BODY.length}`,
            'accept-ranges': 'bytes',
          });
          res.end(chunk);
          return;
        }
        res.writeHead(200, {
          'content-type': 'video/mp4',
          'content-length': String(MP4_BODY.length),
          'accept-ranges': 'bytes',
        });
        res.end(MP4_BODY);
        return;
      }
      if (url === '/hls/master.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow.m3u8\n');
        return;
      }
      if (url === '/hls/low.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg.ts\n#EXT-X-ENDLIST\n');
        return;
      }
      if (url === '/hls/seg.ts') {
        const data = Buffer.from('SEGDATA', 'utf8');
        res.writeHead(200, { 'content-type': 'video/mp2t', 'content-length': String(data.length) });
        res.end(data);
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    upstreamPort = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${upstreamPort}`;

    ctx = await createTestApp('josetev_vod_test');
    mediaModel = ctx.app.get<Model<MediaItem>>(getModelToken(MediaItem.name));
    channelModel = ctx.app.get<Model<Channel>>(getModelToken(Channel.name));
    sessionModel = ctx.app.get<Model<PlaybackSession>>(getModelToken(PlaybackSession.name));
    await Promise.all([mediaModel.init(), channelModel.init(), sessionModel.init()]);
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'normal@test.local', username: 'normal', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'lock@test.local', username: 'lock', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'race@test.local', username: 'race', maxDevices: 30 });
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    adminAuth = { Authorization: `Bearer ${admin.body.accessToken as string}` };
    const viewer = await loginAgent(ctx.app, 'normal@test.local');
    userAuth = { Authorization: `Bearer ${viewer.body.accessToken as string}` };
    const lockUser = await loginAgent(ctx.app, 'lock@test.local');
    lockAuth = { Authorization: `Bearer ${lockUser.body.accessToken as string}` };
    const raceUser = await loginAgent(ctx.app, 'race@test.local');
    raceAuth = { Authorization: `Bearer ${raceUser.body.accessToken as string}` };

    const source = await admin.agent
      .post(`${API}/admin/sources`)
      .set(adminAuth)
      .send({ name: 'VOD Local', url: `${base}/list.m3u8`, syncCron: '*/30 * * * *' })
      .expect(201);
    sourceId = source.body.id as string;
    await admin.agent.post(`${API}/admin/sources/${sourceId}/sync`).set(adminAuth).expect(200);

    const catalog = await request(ctx.app.getHttpServer()).get(`${API}/vod?limit=50`).set(userAuth).expect(200);
    const find = (title: string) => catalog.body.items.find((item: { title: string }) => item.title === title);
    peliLocalId = find('Peli Local').id;
    peliKidsId = find('Peli Kids').id;
    peliHlsId = find('Peli HLS').id;
    serieId = find('Serie Local').id;
    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    channelId = channels.body.items.find((item: { name: string }) => item.name === 'Canal Local').id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('catálogo con búsqueda, filtros, orden, paginación y facetas sin filtrar URLs', async () => {
    const all = await request(ctx.app.getHttpServer()).get(`${API}/vod`).set(userAuth).expect(200);
    expect(all.body).toMatchObject({ total: 4, page: 1, limit: 20, hasMore: false });
    expect(all.body.items).toHaveLength(4);
    expect(all.body.facets.genres).toEqual(expect.arrayContaining(['Cine', 'Películas', 'Series']));
    expect(all.body.facets.years).toEqual(expect.arrayContaining([2019, 2020, 2021]));
    expect(all.body.facets.languages).toEqual(['es']);
    expect(JSON.stringify(all.body)).not.toContain('127.0.0.1');
    expect(JSON.stringify(all.body)).not.toContain('movie.mp4');
    expect(JSON.stringify(all.body)).not.toContain('streamUrlEncrypted');
    expect(JSON.stringify(all.body)).not.toContain('headersEncrypted');

    const search = await request(ctx.app.getHttpServer()).get(`${API}/vod?search=HLS`).set(userAuth).expect(200);
    expect(search.body.items.map((item: { title: string }) => item.title)).toEqual(['Peli HLS']);

    const movies = await request(ctx.app.getHttpServer()).get(`${API}/vod?kind=movie`).set(userAuth).expect(200);
    expect(movies.body.items).toHaveLength(3);
    const genre = await request(ctx.app.getHttpServer()).get(`${API}/vod?genre=Pel%C3%ADculas`).set(userAuth).expect(200);
    expect(genre.body.items).toHaveLength(2);
    const year = await request(ctx.app.getHttpServer()).get(`${API}/vod?year=2021`).set(userAuth).expect(200);
    expect(year.body.items.map((item: { title: string }) => item.title)).toEqual(['Peli Kids']);
    const lang = await request(ctx.app.getHttpServer()).get(`${API}/vod?language=es&kind=movie&sort=title`).set(userAuth).expect(200);
    expect(lang.body.items.map((item: { title: string }) => item.title)).toEqual(['Peli HLS', 'Peli Kids', 'Peli Local']);

    const page1 = await request(ctx.app.getHttpServer()).get(`${API}/vod?limit=2&page=1`).set(userAuth).expect(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.hasMore).toBe(true);
    const page2 = await request(ctx.app.getHttpServer()).get(`${API}/vod?limit=2&page=2`).set(userAuth).expect(200);
    expect(page2.body.items).toHaveLength(2);
    expect(page2.body.hasMore).toBe(false);
    await request(ctx.app.getHttpServer()).get(`${API}/vod?page=0`).set(userAuth).expect(400);
  });

  it('ficha de película y serie, favoritos y Mi lista', async () => {
    const detail = await request(ctx.app.getHttpServer()).get(`${API}/vod/${peliLocalId}`).set(userAuth).expect(200);
    expect(detail.body).toMatchObject({
      id: peliLocalId,
      kind: 'movie',
      title: 'Peli Local',
      year: 2020,
      ageRating: 12,
      effectiveAgeRating: 12,
      isFavorite: false,
      parentalLocked: false,
      seasons: [],
      progress: null,
    });
    expect(JSON.stringify(detail.body)).not.toContain('127.0.0.1');
    expect(JSON.stringify(detail.body)).not.toContain('movie.mp4');

    const series = await request(ctx.app.getHttpServer()).get(`${API}/vod/${serieId}`).set(userAuth).expect(200);
    expect(series.body.kind).toBe('series');
    expect(series.body.seasons).toHaveLength(1);
    expect(series.body.seasons[0].episodes.map((episode: { id: string; title: string; available: boolean }) => ({
      id: episode.id,
      title: episode.title,
      available: episode.available,
    }))).toEqual([
      { id: 's1e1', title: 'Piloto', available: true },
      { id: 's1e2', title: 'Segundo', available: true },
    ]);
    await request(ctx.app.getHttpServer()).get(`${API}/vod/not-an-id`).set(userAuth).expect(404);

    const fav = await request(ctx.app.getHttpServer())
      .put(`${API}/vod/${peliLocalId}/favorite`)
      .set(userAuth)
      .send({ favorite: true })
      .expect(200);
    expect(fav.body).toEqual({ favorite: true });
    const afterFav = await request(ctx.app.getHttpServer()).get(`${API}/vod/${peliLocalId}`).set(userAuth).expect(200);
    expect(afterFav.body.isFavorite).toBe(true);
    await request(ctx.app.getHttpServer())
      .put(`${API}/channels/${channelId}/favorite`)
      .set(userAuth)
      .send({ favorite: true })
      .expect(200);
    const addonFavorite = {
      addonId: 'org.example.addon',
      addonName: 'Addon de prueba',
      type: 'movie',
      id: 'addon:movie:alpha',
      name: 'Alpha desde addon',
      poster: 'https://img.example/alpha.jpg',
      description: 'Sinopsis de Alpha',
      releaseInfo: '2024',
      genres: ['Acción'],
    };
    const addAddonFav = await request(ctx.app.getHttpServer())
      .put(`${API}/addons/favorite`)
      .set(userAuth)
      .send({ ...addonFavorite, favorite: true })
      .expect(200);
    expect(addAddonFav.body).toEqual({ favorite: true });
    await request(ctx.app.getHttpServer())
      .put(`${API}/addons/favorite`)
      .set(userAuth)
      .send({ ...addonFavorite, favorite: true })
      .expect(200);
    const addonFavorites = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/favorites`)
      .set(userAuth)
      .expect(200);
    expect(addonFavorites.body.items).toHaveLength(1);
    expect(addonFavorites.body.items[0]).toMatchObject({
      id: 'addon:movie:alpha',
      addonId: 'org.example.addon',
      addonName: 'Addon de prueba',
      type: 'movie',
      name: 'Alpha desde addon',
      poster: 'https://img.example/alpha.jpg',
      genres: ['Acción'],
    });
    const myList = await request(ctx.app.getHttpServer()).get(`${API}/my-list`).set(userAuth).expect(200);
    expect(myList.body.channels.map((channel: { id: string }) => channel.id)).toContain(channelId);
    expect(myList.body.media.map((item: { id: string }) => item.id)).toContain(peliLocalId);
    expect(myList.body.addons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'addon:movie:alpha',
          addonId: 'org.example.addon',
          name: 'Alpha desde addon',
        }),
      ]),
    );
    expect(JSON.stringify(myList.body)).not.toContain('127.0.0.1');

    await request(ctx.app.getHttpServer())
      .put(`${API}/vod/${peliLocalId}/favorite`)
      .set(userAuth)
      .send({ favorite: false })
      .expect(200);
    await request(ctx.app.getHttpServer())
      .put(`${API}/channels/${channelId}/favorite`)
      .set(userAuth)
      .send({ favorite: false })
      .expect(200);
    await request(ctx.app.getHttpServer())
      .put(`${API}/addons/favorite`)
      .set(userAuth)
      .send({ ...addonFavorite, favorite: false })
      .expect(200);
    const cleaned = await request(ctx.app.getHttpServer()).get(`${API}/my-list`).set(userAuth).expect(200);
    expect(cleaned.body.media).toEqual([]);
    expect(cleaned.body.channels).toEqual([]);
    expect(cleaned.body.addons).toEqual([]);
  });

  it('reproduce MP4 (Range) y HLS por el proxy, episodios y revoca tokens al ocultar o caer ofertas', async () => {
    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);
    expect(ticket.body).toMatchObject({
      mode: 'vod',
      mediaId: peliLocalId,
      episodeId: null,
      title: 'Peli Local',
      format: 'file',
      positionSeconds: 0,
    });
    expect(ticket.body.proxyUrl).toMatch(/^http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/);
    expect(JSON.stringify(ticket.body)).not.toContain('127.0.0.1');
    expect(JSON.stringify(ticket.body)).not.toContain('movie.mp4');
    const proxyUrl = new URL(ticket.body.proxyUrl as string);
    const partial = await request(ctx.app.getHttpServer())
      .get(`${proxyUrl.pathname}${proxyUrl.search}`)
      .set('Range', 'bytes=0-6')
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(206);
    expect((partial.body as Buffer).toString('utf8')).toBe('MP4DATA');
    expect(partial.headers['content-range']).toBe(`bytes 0-6/${MP4_BODY.length}`);
    const full = await request(ctx.app.getHttpServer())
      .get(`${proxyUrl.pathname}${proxyUrl.search}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((full.body as Buffer).toString('utf8')).toBe(MP4_BODY.toString('utf8'));

    const hlsTicket = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${serieId}/playback`)
      .set(userAuth)
      .send({ episodeId: 's1e2' })
      .expect(200);
    expect(hlsTicket.body).toMatchObject({ format: 'hls', episodeId: 's1e2', mediaId: serieId });
    expect(hlsTicket.body.title).toContain('Segundo');
    const hlsUrl = new URL(hlsTicket.body.proxyUrl as string);
    const manifest = await request(ctx.app.getHttpServer())
      .get(`${hlsUrl.pathname}${hlsUrl.search}`)
      .expect(200);
    expect(manifest.text).not.toContain('127.0.0.1');
    expect(manifest.text).not.toContain('low.m3u8');
    const lowLine = manifest.text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('http://localhost:3000/api/v1/proxy/stream?t='));
    expect(lowLine).toBeTruthy();
    const lowUrl = new URL(lowLine as string);
    const low = await request(ctx.app.getHttpServer()).get(`${lowUrl.pathname}${lowUrl.search}`).expect(200);
    expect(low.text).not.toContain('seg.ts');
    const segLine = low.text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('http://localhost:3000/api/v1/proxy/stream?t='));
    expect(segLine).toBeTruthy();
    const segUrl = new URL(segLine as string);
    const segment = await request(ctx.app.getHttpServer())
      .get(`${segUrl.pathname}${segUrl.search}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((segment.body as Buffer).toString('utf8')).toBe('SEGDATA');

    await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${serieId}/playback`)
      .set(userAuth)
      .send({ episodeId: 's9e9' })
      .expect(404)
      .expect((res) => expect(res.body.code).toBe('EPISODE_NOT_FOUND'));
    const epAuto = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${serieId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);
    expect(epAuto.body.episodeId).toBe('s1e1');

    // Ocultar el contenido revoca inmediatamente el token existente.
    await mediaModel.updateOne({ _id: peliLocalId }, { $set: { isVisible: false } }).exec();
    const revoked = await request(ctx.app.getHttpServer())
      .get(`${proxyUrl.pathname}${proxyUrl.search}`)
      .expect(403);
    expect(revoked.body.code).toBe('STREAM_TOKEN_INVALID');
    const unavailable = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({})
      .expect(404);
    expect(unavailable.body.code).toBe('MEDIA_UNAVAILABLE');
    await mediaModel.updateOne({ _id: peliLocalId }, { $set: { isVisible: true } }).exec();

    // Todas las ofertas caídas: no se emite ticket.
    await mediaModel.updateOne({ _id: peliLocalId }, { $set: { 'offers.$[].healthy': false } }).exec();
    const down = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({})
      .expect(409);
    expect(down.body.code).toBe('MEDIA_UNAVAILABLE');
    await mediaModel.updateOne({ _id: peliLocalId }, { $set: { 'offers.$[].healthy': null } }).exec();
  });

  it('control parental: PIN, bloqueo temporal, token ligado a contenido y desbloqueo', async () => {
    const initial = await request(ctx.app.getHttpServer()).get(`${API}/me/parental`).set(userAuth).expect(200);
    expect(initial.body).toEqual({ enabled: false, maxRating: 12, hasPin: false, lockedUntil: null });

    const enabled = await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ enabled: true, maxRating: 12, pin: '1234' })
      .expect(200);
    expect(enabled.body).toMatchObject({ enabled: true, maxRating: 12, hasPin: true });

    await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliKidsId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);
    await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);
    const locked = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliHlsId}/playback`)
      .set(userAuth)
      .send({})
      .expect(403);
    expect(locked.body.code).toBe('PARENTAL_PIN_REQUIRED');
    expect(locked.body.details).toMatchObject({ minAge: 18, mediaId: peliHlsId });

    const wrong = await request(ctx.app.getHttpServer())
      .post(`${API}/me/parental/unlock`)
      .set(userAuth)
      .send({ pin: '0000', mediaId: peliHlsId })
      .expect(401);
    expect(wrong.body.code).toBe('PARENTAL_PIN_INVALID');
    expect(wrong.body.details).toMatchObject({ remainingAttempts: 4 });

    const unlock = await request(ctx.app.getHttpServer())
      .post(`${API}/me/parental/unlock`)
      .set(userAuth)
      .send({ pin: '1234', mediaId: peliHlsId })
      .expect(200);
    expect(unlock.body.unlockToken).toBeTruthy();
    const unlockedPlayback = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliHlsId}/playback`)
      .set(userAuth)
      .send({ parentalUnlockToken: unlock.body.unlockToken })
      .expect(200);
    const unlockedProxy = new URL(unlockedPlayback.body.proxyUrl as string);
    const tampered = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliHlsId}/playback`)
      .set(userAuth)
      .send({ parentalUnlockToken: `${unlock.body.unlockToken}x` })
      .expect(403);
    expect(tampered.body.code).toBe('PARENTAL_UNLOCK_INVALID');

    // Cambiar el límite exige el PIN actual.
    const noCurrent = await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ maxRating: 7 })
      .expect(400);
    expect(noCurrent.body.code).toBe('PARENTAL_PIN_REQUIRED');
    await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ maxRating: 7, currentPin: '9999' })
      .expect(401);
    const lowered = await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ maxRating: 7, currentPin: '1234' })
      .expect(200);
    expect(lowered.body).toMatchObject({ enabled: true, maxRating: 7 });

    // Un ticket emitido antes de bajar el límite deja de servir en el proxy.
    const revokedByPolicy = await request(ctx.app.getHttpServer())
      .get(`${unlockedProxy.pathname}${unlockedProxy.search}`)
      .expect(403);
    expect(revokedByPolicy.body.code).toBe('STREAM_TOKEN_INVALID');

    // Token emitido para otro contenido no sirve (ligado a usuario+sesión+media y versión parental).
    const mismatch = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({ parentalUnlockToken: unlock.body.unlockToken })
      .expect(403);
    expect(mismatch.body.code).toBe('PARENTAL_UNLOCK_INVALID');
    const localUnlock = await request(ctx.app.getHttpServer())
      .post(`${API}/me/parental/unlock`)
      .set(userAuth)
      .send({ pin: '1234', mediaId: peliLocalId })
      .expect(200);
    await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({ parentalUnlockToken: localUnlock.body.unlockToken })
      .expect(200);

    // Desactivar exige PIN actual.
    await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ enabled: false })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ enabled: false, currentPin: '1111' })
      .expect(401);
    const disabled = await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(userAuth)
      .send({ enabled: false, currentPin: '1234' })
      .expect(200);
    expect(disabled.body.enabled).toBe(false);
    await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliHlsId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);

    // Bloqueo temporal tras 5 fallos en otro usuario.
    await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(lockAuth)
      .send({ enabled: true, maxRating: 0, pin: '4321' })
      .expect(200);
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const bad = await request(ctx.app.getHttpServer())
        .post(`${API}/me/parental/unlock`)
        .set(lockAuth)
        .send({ pin: '0000', mediaId: peliKidsId })
        .expect(401);
      expect(bad.body.details).toMatchObject({ remainingAttempts: 5 - attempt });
    }
    const fifth = await request(ctx.app.getHttpServer())
      .post(`${API}/me/parental/unlock`)
      .set(lockAuth)
      .send({ pin: '0000', mediaId: peliKidsId })
      .expect(423);
    expect(fifth.body.code).toBe('PARENTAL_LOCKED');
    const whileLocked = await request(ctx.app.getHttpServer())
      .post(`${API}/me/parental/unlock`)
      .set(lockAuth)
      .send({ pin: '4321', mediaId: peliKidsId })
      .expect(423);
    expect(whileLocked.body.code).toBe('PARENTAL_LOCKED');
    const lockState = await request(ctx.app.getHttpServer()).get(`${API}/me/parental`).set(lockAuth).expect(200);
    expect(lockState.body.lockedUntil).toBeTruthy();

    // Intentos concurrentes: el contador atómico evita eludir el bloqueo.
    await request(ctx.app.getHttpServer())
      .put(`${API}/me/parental`)
      .set(raceAuth)
      .send({ enabled: true, maxRating: 0, pin: '4321' })
      .expect(200);
    const attempts = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(ctx.app.getHttpServer())
          .post(`${API}/me/parental/unlock`)
          .set(raceAuth)
          .send({ pin: '0000', mediaId: peliKidsId }),
      ),
    );
    expect(attempts.some((response) => response.status === 423)).toBe(true);
    expect(attempts.every((response) => response.status === 401 || response.status === 423)).toBe(true);
    const raceState = await request(ctx.app.getHttpServer()).get(`${API}/me/parental`).set(raceAuth).expect(200);
    expect(raceState.body.lockedUntil).toBeTruthy();
  });

  it('progreso, historial, home automática, filas configurables y admin VOD/TMDB', async () => {
    const started = await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions`)
      .set(userAuth)
      .send({ mediaId: peliLocalId, positionSeconds: 30, durationSeconds: 100 })
      .expect(201);
    expect(started.body).toMatchObject({ positionSeconds: 30, percentage: 30, state: 'playing', completed: false });
    const sessionId = started.body.id as string;

    // Otro usuario no puede tocar la sesión.
    await request(ctx.app.getHttpServer())
      .patch(`${API}/playback/sessions/${sessionId}`)
      .set(adminAuth)
      .send({ positionSeconds: 50 })
      .expect(404);
    const patched = await request(ctx.app.getHttpServer())
      .patch(`${API}/playback/sessions/${sessionId}`)
      .set(userAuth)
      .send({ positionSeconds: 60 })
      .expect(200);
    expect(patched.body).toMatchObject({ positionSeconds: 60, percentage: 60 });
    const clamped = await request(ctx.app.getHttpServer())
      .patch(`${API}/playback/sessions/${sessionId}`)
      .set(userAuth)
      .send({ positionSeconds: 500, durationSeconds: 100 })
      .expect(200);
    expect(clamped.body.positionSeconds).toBe(100);
    const ended = await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions/${sessionId}/end`)
      .set(userAuth)
      .send({ positionSeconds: 95 })
      .expect(200);
    expect(ended.body).toMatchObject({ completed: true, percentage: 95 });
    // Un end posterior con posición baja no revierte el estado completado.
    const endedAgain = await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions/${sessionId}/end`)
      .set(userAuth)
      .send({ positionSeconds: 1 })
      .expect(200);
    expect(endedAgain.body.completed).toBe(true);

    // Terminar un vídeo corto con duración real distinta a la de metadatos lo marca completado.
    const shortSession = await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions`)
      .set(userAuth)
      .send({ mediaId: peliKidsId, positionSeconds: 1, durationSeconds: 600 })
      .expect(201);
    const shortEnded = await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions/${shortSession.body.id as string}/end`)
      .set(userAuth)
      .send({ positionSeconds: 10, durationSeconds: 10 })
      .expect(200);
    expect(shortEnded.body).toMatchObject({ completed: true, durationSeconds: 10, percentage: 100 });

    await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions`)
      .set(userAuth)
      .send({ mediaId: peliKidsId, positionSeconds: 20, durationSeconds: 100 })
      .expect(201);
    await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions`)
      .set(userAuth)
      .send({ mediaId: serieId, episodeId: 's1e1', positionSeconds: 25, durationSeconds: 100 })
      .expect(201);
    await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions`)
      .set(userAuth)
      .send({ mediaId: serieId, episodeId: 's1e2', positionSeconds: 40, durationSeconds: 100 })
      .expect(201);
    await request(ctx.app.getHttpServer())
      .post(`${API}/playback/sessions`)
      .set(userAuth)
      .send({ mediaId: peliKidsId, episodeId: 's1e1' })
      .expect(404);

    const resume = await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliKidsId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);
    expect(resume.body.positionSeconds).toBe(20);

    const continueList = await request(ctx.app.getHttpServer()).get(`${API}/playback/continue`).set(userAuth).expect(200);
    const continued = continueList.body.items as Array<{ media: { id: string }; episodeId: string | null; percentage: number }>;
    expect(continued.some((item) => item.media.id === peliLocalId)).toBe(false);
    expect(continued.find((item) => item.media.id === peliKidsId)?.percentage).toBe(20);
    const seriesItems = continued.filter((item) => item.media.id === serieId);
    expect(seriesItems.map((item) => item.episodeId).sort()).toEqual(['s1e1', 's1e2']);

    const history = await request(ctx.app.getHttpServer()).get(`${API}/playback/history`).set(userAuth).expect(200);
    expect(history.body.items.some((item: { media: { id: string }; completed: boolean }) =>
      item.media?.id === peliLocalId && item.completed,
    )).toBe(true);

    const myList = await request(ctx.app.getHttpServer()).get(`${API}/my-list`).set(userAuth).expect(200);
    expect(myList.body.continueWatching.length).toBeGreaterThanOrEqual(3);
    expect(myList.body.history.length).toBeGreaterThanOrEqual(1);

    const home = await request(ctx.app.getHttpServer()).get(`${API}/home`).set(userAuth).expect(200);
    expect(home.body.hero.length).toBeGreaterThan(0);
    expect(home.body.rows.map((row: { id: string }) => row.id)).toEqual(
      expect.arrayContaining(['auto:continue', 'auto:trending', 'auto:recent']),
    );
    const trending = home.body.rows.find((row: { type: string }) => row.type === 'trending');
    expect(trending.items[0].rank).toBe(1);
    const continueRow = home.body.rows.find((row: { type: string }) => row.type === 'continue');
    expect(continueRow.items.some((item: { progress: unknown }) => item.progress !== null)).toBe(true);
    expect(home.body.rows.length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(home.body)).not.toContain('127.0.0.1');

    await request(ctx.app.getHttpServer())
      .post(`${API}/playback/live-heartbeat`)
      .set(userAuth)
      .send({ channelId })
      .expect(200);
    const homeWithRecent = await request(ctx.app.getHttpServer()).get(`${API}/home`).set(userAuth).expect(200);
    expect(homeWithRecent.body.recentChannels).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: channelId, name: 'Canal Local' })]),
    );

    // Admin de home: RBAC, CRUD y composición.
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/home/hero`)
      .set(userAuth)
      .send({ title: 'No permitido' })
      .expect(403);
    const hero = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/home/hero`)
      .set(adminAuth)
      .send({ title: 'Destacado', subtitle: 'Lo mejor', mediaId: peliLocalId, imageUrl: 'https://img.example/hero.jpg' })
      .expect(201);
    const customHome = await request(ctx.app.getHttpServer()).get(`${API}/home`).set(userAuth).expect(200);
    expect(customHome.body.hero[0]).toMatchObject({
      title: 'Destacado',
      subtitle: 'Lo mejor',
      imageUrl: 'https://img.example/hero.jpg',
      media: { id: peliLocalId },
    });
    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/home/hero/${hero.body.id as string}`)
      .set(adminAuth)
      .send({ active: false })
      .expect(200);
    const autoHero = await request(ctx.app.getHttpServer()).get(`${API}/home`).set(userAuth).expect(200);
    expect(autoHero.body.hero[0].title).not.toBe('Destacado');
    await request(ctx.app.getHttpServer())
      .delete(`${API}/admin/home/hero/${hero.body.id as string}`)
      .set(adminAuth)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .delete(`${API}/admin/home/hero/${hero.body.id as string}`)
      .set(adminAuth)
      .expect(404);

    const row = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/home/rows`)
      .set(adminAuth)
      .send({ title: 'Fila Cine', type: 'genre', genre: 'Cine', order: 0, limit: 5 })
      .expect(201);
    const withRow = await request(ctx.app.getHttpServer()).get(`${API}/home`).set(userAuth).expect(200);
    const configured = withRow.body.rows.find((item: { id: string }) => item.id === row.body.id);
    expect(configured).toMatchObject({ title: 'Fila Cine', type: 'genre' });
    expect(configured.items.map((item: { title: string }) => item.title)).toContain('Peli HLS');
    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/home/rows/${row.body.id as string}`)
      .set(adminAuth)
      .send({ title: 'Cine destacado' })
      .expect(200);
    await request(ctx.app.getHttpServer())
      .delete(`${API}/admin/home/rows/${row.body.id as string}`)
      .set(adminAuth)
      .expect(200);

    // Admin VOD listado y enriquecimiento TMDB.
    const adminList = await request(ctx.app.getHttpServer()).get(`${API}/admin/vod`).set(adminAuth).expect(200);
    expect(adminList.body.total).toBe(4);
    expect(adminList.body.items.every((item: { offersCount: number; isVisible: boolean }) => item.isVisible && item.offersCount >= 1)).toBe(true);
    await request(ctx.app.getHttpServer()).get(`${API}/admin/vod`).set(userAuth).expect(403);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/vod/${peliLocalId}/enrich`)
      .set(adminAuth)
      .expect(400)
      .expect((res) => expect(res.body.code).toBe('TMDB_NOT_CONFIGURED'));

    const savedKey = await request(ctx.app.getHttpServer())
      .put(`${API}/admin/settings/tmdb`)
      .set(adminAuth)
      .send({ apiKey: 'fake-tmdb-key' })
      .expect(200);
    expect(savedKey.body.settings.tmdb.hasTmdbKey).toBe(true);
    expect(JSON.stringify(savedKey.body)).not.toContain('fake-tmdb-key');
    await request(ctx.app.getHttpServer())
      .put(`${API}/admin/settings/tmdb`)
      .set(userAuth)
      .send({ apiKey: 'x' })
      .expect(403);

    const fetchMock = vi.fn(async (input: string | URL) => {
      const u = new URL(String(input));
      expect(u.searchParams.get('api_key')).toBe('fake-tmdb-key');
      if (u.pathname === '/3/search/movie') {
        const query = u.searchParams.get('query') ?? 'Peli Local';
        return jsonResponse({ results: [{ id: 555, title: query, release_date: '2020-01-01' }] });
      }
      if (u.pathname === '/3/movie/555') {
        return jsonResponse({
          id: 555,
          title: 'Peli Local',
          original_title: 'Local Movie',
          overview: 'Sinopsis desde TMDB',
          poster_path: '/p.jpg',
          backdrop_path: '/b.jpg',
          release_date: '2020-01-01',
          runtime: 99,
          genres: [{ name: 'Acción' }],
          credits: { cast: [{ name: 'Actor Uno' }], crew: [{ name: 'Directora', job: 'Director' }] },
          videos: { results: [] },
          release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] }] },
          popularity: 50,
        });
      }
      if (u.pathname === '/3/search/tv') {
        const query = u.searchParams.get('query') ?? 'Serie Local';
        return jsonResponse({ results: [{ id: 666, name: query, first_air_date: '2020-01-01' }] });
      }
      if (u.pathname === '/3/tv/666/season/1') {
        return jsonResponse({
          episodes: [
            { episode_number: 1, name: 'Piloto TMDB', overview: 'Uno', runtime: 30, air_date: '2020-01-01' },
            { episode_number: 2, name: 'Segundo TMDB', overview: 'Dos', runtime: 31, air_date: '2020-01-08' },
          ],
        });
      }
      if (u.pathname === '/3/tv/666') {
        return jsonResponse({
          id: 666,
          name: 'Serie Local',
          original_name: 'Local Series',
          overview: 'Serie desde TMDB',
          first_air_date: '2020-01-01',
          genres: [{ name: 'Drama' }],
          credits: { cast: [], crew: [] },
          videos: { results: [] },
          content_ratings: { results: [] },
          external_ids: { imdb_id: 'tt666' },
          popularity: 70,
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const enrichedOne = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/vod/${peliLocalId}/enrich`)
      .set(adminAuth)
      .expect(200);
    expect(enrichedOne.body).toEqual({ enriched: true });
    const batch = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/vod/enrich`)
      .set(adminAuth)
      .send({ limit: 10 })
      .expect(200);
    expect(batch.body).toEqual({ enriched: 3, skipped: 0, failed: 0 });
    vi.unstubAllGlobals();
    globalThis.fetch = originalFetch;

    const enrichedDetail = await request(ctx.app.getHttpServer()).get(`${API}/vod/${peliLocalId}`).set(userAuth).expect(200);
    expect(enrichedDetail.body).toMatchObject({
      tmdbId: '555',
      originalTitle: 'Local Movie',
      overview: 'Sinopsis desde TMDB',
      ageRating: 12,
      runtimeMinutes: 99,
      cast: ['Actor Uno'],
      director: ['Directora'],
    });
    expect(enrichedDetail.body.poster).toContain('image.tmdb.org');
    // El stream original sigue intacto tras enriquecer.
    await request(ctx.app.getHttpServer())
      .post(`${API}/vod/${peliLocalId}/playback`)
      .set(userAuth)
      .send({})
      .expect(200);
    const enrichedSeries = await request(ctx.app.getHttpServer()).get(`${API}/vod/${serieId}`).set(userAuth).expect(200);
    expect(enrichedSeries.body.tmdbId).toBe('666');
    expect(enrichedSeries.body.seasons[0].episodes[0]).toMatchObject({ id: 's1e1', title: 'Piloto TMDB' });
    expect(enrichedSeries.body.seasons[0].episodes[0].available).toBe(true);

    expect(await ctx.models.AuditLog.countDocuments({ action: 'vod.enrich' })).toBeGreaterThanOrEqual(2);
    expect(await ctx.models.AuditLog.countDocuments({ action: 'home.hero.create' })).toBe(1);

    // Un resync posterior preserva el título de episodio enriquecido con TMDB.
    await request(ctx.app.getHttpServer()).post(`${API}/admin/sources/${sourceId}/sync`).set(adminAuth).expect(200);
    const afterSync = await request(ctx.app.getHttpServer()).get(`${API}/vod/${serieId}`).set(userAuth).expect(200);
    expect(afterSync.body.seasons[0].episodes[0].title).toBe('Piloto TMDB');

    // El historial no expone metadatos de contenido oculto.
    await mediaModel.updateOne({ _id: peliLocalId }, { $set: { isVisible: false } }).exec();
    const hiddenHistory = await request(ctx.app.getHttpServer()).get(`${API}/my-list`).set(userAuth).expect(200);
    const hiddenItem = hiddenHistory.body.history.find(
      (item: { media: { id: string } | null }) => item.media === null || item.media.id !== peliLocalId,
    );
    expect(hiddenItem).toBeTruthy();
    expect(
      hiddenHistory.body.history.some(
        (item: { media: { id: string; title: string } | null }) => item.media?.id === peliLocalId,
      ),
    ).toBe(false);
    await mediaModel.updateOne({ _id: peliLocalId }, { $set: { isVisible: true } }).exec();
  });
});
