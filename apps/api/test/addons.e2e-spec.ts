import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { API, closeTestApp, createActiveUser, createTestApp, loginAgent, type TestContext } from './app-helper.js';

const MANIFEST = {
  id: 'org.example.testaddon',
  version: '1.0.0',
  name: 'Addon de prueba',
  description: 'Addon HTTP local para e2e',
  resources: ['catalog', { name: 'meta', types: ['movie'] }, { name: 'stream', types: ['movie'] }],
  types: ['movie'],
  catalogs: [{ type: 'movie', id: 'test', name: 'Catálogo de prueba', pageSize: 20, extra: [{ name: 'genre', options: ['Acción'] }, { name: 'skip' }] }],
};

describe('Addons HTTP externos: instalar, agregar catálogo/meta/streams, reproducir por proxy y administrar (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let addonServer: Server;
  let addonBase = '';
  let adminAuth: Record<string, string>;
  let adminAgent: ReturnType<typeof request.agent>;
  let userAuth: Record<string, string>;
  let ffmpegAuth: Record<string, string>;
  let recordId = '';

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const url = req.url ?? '/';
      if (url === '/hls/master.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg.ts\n#EXT-X-ENDLIST\n');
        return;
      }
      if (url === '/hls/seg.ts') {
        const data = Buffer.from('ADDONSEG', 'utf8');
        res.writeHead(200, { 'content-type': 'video/mp2t', 'content-length': String(data.length) });
        res.end(data);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const streamBase = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;

    addonServer = createServer((req, res) => {
      const url = new URL(req.url ?? '/', addonBase || 'http://127.0.0.1');
      const path = url.pathname;
      const json = (status: number, body: unknown): void => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (path === '/manifest.json') return json(200, MANIFEST);
      const catalogPath = /^\/catalog\/movie\/test(?:\/(.*))?\.json$/.exec(decodeURIComponent(path));
      if (catalogPath) {
        const extras = new URLSearchParams(catalogPath[1] ?? '');
        const search = (extras.get('search') ?? '').toLowerCase();
        const genre = extras.get('genre') ?? '';
        const skip = Number(extras.get('skip') ?? 0) || 0;
        const metas = [
          {
            id: 'test:alpha',
            imdb_id: 'tt1234567',
            type: 'movie',
            name: 'Alpha',
            description: 'Película alpha',
            poster: 'https://img.example/a.jpg',
            genre: ['Acción'],
            year: '2024',
            imdbRating: '8.1',
          },
          { id: 'test:beta', type: 'movie', name: 'Beta', description: 'Película beta' },
        ]
          .filter((meta) => !search || meta.name.toLowerCase().includes(search))
          .filter((meta) => !genre || (genre === 'Acción' && meta.id === 'test:alpha'));
        return json(200, { metas: metas.slice(skip, skip + 50) });
      }
      if (path === '/meta/movie/test%3Aalpha.json' || path === '/meta/movie/test:alpha.json') {
        return json(200, {
          meta: {
            id: 'test:alpha',
            type: 'movie',
            name: 'Alpha',
            description: 'Sinopsis alpha',
            cast: ['Actor A'],
            videos: [{ id: 'test:alpha', title: 'Alpha', season: 1, episode: 1 }],
            url: 'http://127.0.0.1/secret-should-be-ignored',
          },
        });
      }
      if (path === '/stream/movie/test%3Aalpha.json' || path === '/stream/movie/test:alpha.json') {
        return json(200, {
          streams: [
            { name: 'HLS local', title: 'Alpha HLS', url: `${streamBase}/hls/master.m3u8`, behaviorHints: { proxyHeaders: { request: { Referer: 'https://addon.example/' } } } },
            { name: 'No válido', url: 'ftp://bad.example/video.mp4' },
            { name: 'MP4 directo', title: 'Alpha MP4', url: `${streamBase}/hls/seg.ts` },
            {
              name: 'Torrentio\n1080p',
              title: 'Alpha Torrent 1080p\n👤 42 💾 2.1 GB',
              infoHash: '0123456789abcdef0123456789abcdef01234567',
              fileIdx: 3,
              behaviorHints: { filename: 'Alpha.1080p.mkv' },
            },
          ],
        });
      }
      json(404, {});
    });
    await new Promise<void>((resolve) => addonServer.listen(0, '127.0.0.1', resolve));
    addonBase = `http://127.0.0.1:${(addonServer.address() as { port: number }).port}`;

    ctx = await createTestApp('josetev_addons_test');
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'normal@test.local', username: 'normal', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'ffmpeg@test.local', username: 'ffmpeg', maxDevices: 30, flagFfmpeg: true });
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    adminAgent = admin.agent;
    adminAuth = { Authorization: `Bearer ${admin.body.accessToken as string}` };
    const viewer = await loginAgent(ctx.app, 'normal@test.local');
    userAuth = { Authorization: `Bearer ${viewer.body.accessToken as string}` };
    const ffmpegViewer = await loginAgent(ctx.app, 'ffmpeg@test.local');
    ffmpegAuth = { Authorization: `Bearer ${ffmpegViewer.body.accessToken as string}` };
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    await new Promise<void>((resolve) => addonServer.close(() => resolve()));
  });

  it('lista el addon interno y protege la administración de addons', async () => {
    const list = await request(ctx.app.getHttpServer()).get(`${API}/addons`).set(userAuth).expect(200);
    expect(list.body.items.some((item: { id: string; internal: boolean }) => item.id === 'org.josetev.library' && item.internal)).toBe(true);
    await request(ctx.app.getHttpServer()).get(`${API}/admin/addons`).set(userAuth).expect(403);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/addons`)
      .set(userAuth)
      .send({ manifestUrl: `${addonBase}/manifest.json` })
      .expect(403);
  });

  it('instala un addon HTTP validando manifest, duplicados y SSRF/protocolo', async () => {
    const invalidUrl = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/addons`)
      .set(adminAuth)
      .send({ manifestUrl: 'ftp://example.com/manifest.json' })
      .expect(400);
    expect(invalidUrl.body.code).toBe('INVALID_URL');
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/addons`)
      .set(adminAuth)
      .send({ manifestUrl: `${addonBase}/missing.json` })
      .expect(502);

    const installed = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/addons`)
      .set(adminAuth)
      .send({ manifestUrl: `${addonBase}/manifest.json` })
      .expect(201);
    expect(installed.body).toMatchObject({
      id: 'org.example.testaddon',
      name: 'Addon de prueba',
      version: '1.0.0',
      internal: false,
      enabled: true,
    });
    recordId = installed.body.recordId as string;
    expect(JSON.stringify(installed.body)).not.toContain('127.0.0.1');
    const duplicate = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/addons`)
      .set(adminAuth)
      .send({ manifestUrl: `${addonBase}/manifest.json` })
      .expect(409);
    expect(duplicate.body.code).toBe('ADDON_ALREADY_INSTALLED');

    const adminList = await request(ctx.app.getHttpServer()).get(`${API}/admin/addons`).set(adminAuth).expect(200);
    expect(adminList.body.items).toHaveLength(1);
    const publicList = await request(ctx.app.getHttpServer()).get(`${API}/addons`).set(userAuth).expect(200);
    expect(publicList.body.items.some((item: { id: string; internal: boolean }) => item.id === 'org.example.testaddon' && !item.internal)).toBe(true);
    const audit = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=addon.install`).set(adminAuth).expect(200);
    expect(audit.body.total).toBe(1);
  });

  it('agrega catálogos, ficha y streams sin exponer URLs', async () => {
    const catalog = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test`)
      .set(userAuth)
      .expect(200);
    expect(catalog.body.items).toHaveLength(2);
    expect(catalog.body.items[0]).toMatchObject({
      addonId: 'org.example.testaddon',
      addonName: 'Addon de prueba',
      id: 'test:alpha',
      imdbId: 'tt1234567',
      name: 'Alpha',
      releaseInfo: '2024',
      genres: ['Acción'],
      rating: '8.1',
    });
    const filtered = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test&search=bet`)
      .set(userAuth)
      .expect(200);
    expect(filtered.body.items.map((item: { name: string }) => item.name)).toEqual(['Beta']);
    const byGenre = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test&genre=${encodeURIComponent('Acción')}`)
      .set(userAuth)
      .expect(200);
    expect(byGenre.body.items.map((item: { name: string }) => item.name)).toEqual(['Alpha']);
    const bySkip = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test&skip=1`)
      .set(userAuth)
      .expect(200);
    expect(bySkip.body.items.map((item: { name: string }) => item.name)).toEqual(['Beta']);

    const meta = await request(ctx.app.getHttpServer()).get(`${API}/addons/meta/movie/${encodeURIComponent('test:alpha')}`).set(userAuth).expect(200);
    expect(meta.body).toMatchObject({ addonId: 'org.example.testaddon', meta: { name: 'Alpha', description: 'Sinopsis alpha' } });
    expect(JSON.stringify(meta.body)).not.toContain('secret-should-be-ignored');

    const streams = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/streams/movie/${encodeURIComponent('test:alpha')}`)
      .set(userAuth)
      .expect(200);
    expect(streams.body.items).toHaveLength(3);
    expect(streams.body.items[0]).toMatchObject({ addonId: 'org.example.testaddon', name: 'HLS local', title: 'Alpha HLS', format: 'hls', playable: true });
    expect(streams.body.items[1]).toMatchObject({ format: 'file', playable: true });
    expect(streams.body.items[2]).toMatchObject({
      format: 'torrent',
      playable: true,
      name: 'Torrentio\n1080p',
    });
    expect(streams.body.items[2].magnetUri).toContain('magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567');
    expect(streams.body.items[2].magnetUri).toContain('Alpha.1080p.mkv');
    expect(JSON.stringify(streams.body)).not.toContain('infoHash');
    expect(JSON.stringify(streams.body)).not.toContain('127.0.0.1');
    expect(JSON.stringify(streams.body)).not.toContain('http');
    const forbiddenMetadata = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/playback/metadata?type=movie&id=test%3Aalpha&index=0`)
      .set(userAuth)
      .expect(403);
    expect(forbiddenMetadata.body.code).toBe('FFMPEG_FORBIDDEN');
    const forbiddenSubtitles = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/playback/subtitles?type=movie&id=test%3Aalpha&index=0&track=0&start=0&duration=10`)
      .set(userAuth)
      .expect(403);
    expect(forbiddenSubtitles.body.code).toBe('FFMPEG_FORBIDDEN');
    const metadata = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/playback/metadata?type=movie&id=test%3Aalpha&index=0`)
      .set(ffmpegAuth)
      .expect(200);
    expect(metadata.body).toEqual({ durationSeconds: null, audioTracks: [], subtitles: [], pending: false });
    const subtitleCues = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/playback/subtitles?type=movie&id=test%3Aalpha&index=0&track=0&start=0&duration=10`)
      .set(ffmpegAuth)
      .expect(200);
    expect(subtitleCues.body).toEqual({ cues: [] });
  });

  it('reproduce el stream del addon solo a través del proxy firmado y revalida la sesión', async () => {
    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/addons/playback`)
      .set(userAuth)
      .send({ type: 'movie', id: 'test:alpha', addonId: 'org.example.testaddon', index: 0 })
      .expect(200);
    expect(ticket.body).toMatchObject({ mode: 'addon', format: 'hls', addonId: 'org.example.testaddon', title: 'Alpha HLS' });
    expect(ticket.body.proxyUrl).toMatch(/^http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/);
    expect(JSON.stringify(ticket.body)).not.toContain('127.0.0.1');
    const proxyUrl = new URL(ticket.body.proxyUrl as string);
    const manifest = await request(ctx.app.getHttpServer()).get(`${proxyUrl.pathname}${proxyUrl.search}`).expect(200);
    expect(manifest.text).not.toContain('127.0.0.1');
    expect(manifest.text).not.toContain('seg.ts');
    const childLine = manifest.text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('http://localhost:3000/api/v1/proxy/stream?t='));
    expect(childLine).toBeTruthy();
    const childUrl = new URL(childLine as string);
    const segment = await request(ctx.app.getHttpServer())
      .get(`${childUrl.pathname}${childUrl.search}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((segment.body as Buffer).toString('utf8')).toBe('ADDONSEG');

    await request(ctx.app.getHttpServer())
      .post(`${API}/addons/playback`)
      .set(userAuth)
      .send({ type: 'movie', id: 'test:alpha', addonId: 'org.example.testaddon', index: 9 })
      .expect(404);

    const logout = await request(ctx.app.getHttpServer()).post(`${API}/auth/logout`).set('X-Client-Platform', 'native').send({ refreshToken: 'invalid' }).expect(200);
    expect(logout.body.ok).toBe(true);
  });

  it('deshabilita, refresca y elimina el addon con auditoría', async () => {
    const disabled = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/addons/${recordId}`)
      .set(adminAuth)
      .send({ enabled: false })
      .expect(200);
    expect(disabled.body.enabled).toBe(false);
    const listAfterDisable = await request(ctx.app.getHttpServer()).get(`${API}/addons`).set(userAuth).expect(200);
    expect(listAfterDisable.body.items.some((item: { id: string }) => item.id === 'org.example.testaddon')).toBe(false);
    const catalogAfterDisable = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test`)
      .set(userAuth)
      .expect(200);
    expect(catalogAfterDisable.body.items).toEqual([]);
    await request(ctx.app.getHttpServer())
      .post(`${API}/addons/playback`)
      .set(userAuth)
      .send({ type: 'movie', id: 'test:alpha', addonId: 'org.example.testaddon', index: 0 })
      .expect(404);

    const enabled = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/addons/${recordId}`)
      .set(adminAuth)
      .send({ enabled: true })
      .expect(200);
    expect(enabled.body.enabled).toBe(true);
    const refreshed = await request(ctx.app.getHttpServer()).post(`${API}/admin/addons/${recordId}/refresh`).set(adminAuth).expect(200);
    expect(refreshed.body.version).toBe('1.0.0');

    await request(ctx.app.getHttpServer()).delete(`${API}/admin/addons/${recordId}`).set(adminAuth).expect(200);
    const adminList = await request(ctx.app.getHttpServer()).get(`${API}/admin/addons`).set(adminAuth).expect(200);
    expect(adminList.body.items).toHaveLength(0);
    await request(ctx.app.getHttpServer()).delete(`${API}/admin/addons/${recordId}`).set(adminAuth).expect(404);
    const auditUpdate = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=addon.update`).set(adminAuth).expect(200);
    expect(auditUpdate.body.total).toBe(2);
    const auditDelete = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=addon.delete`).set(adminAuth).expect(200);
    expect(auditDelete.body.total).toBe(1);
    expect(adminAgent).toBeTruthy();
  });

  it('permite a cada usuario instalar y gestionar sus propios addons sin afectar al resto', async () => {
    const installed = await request(ctx.app.getHttpServer())
      .post(`${API}/me/addons`)
      .set(userAuth)
      .send({ manifestUrl: `${addonBase}/manifest.json` })
      .expect(201);
    expect(installed.body).toMatchObject({ id: 'org.example.testaddon', name: 'Addon de prueba', enabled: true });
    const personalRecordId = installed.body.recordId as string;
    expect(personalRecordId).toBeTruthy();

    const myList = await request(ctx.app.getHttpServer()).get(`${API}/me/addons`).set(userAuth).expect(200);
    expect(myList.body.items).toHaveLength(1);
    const userPublic = await request(ctx.app.getHttpServer()).get(`${API}/addons`).set(userAuth).expect(200);
    const personalPublic = userPublic.body.items.find((item: { id: string }) => item.id.startsWith('org.example.testaddon~'));
    expect(personalPublic).toBeTruthy();
    const personalPublicId = personalPublic.id as string;

    const adminPublic = await request(ctx.app.getHttpServer()).get(`${API}/addons`).set(adminAuth).expect(200);
    expect(adminPublic.body.items.some((item: { id: string }) => item.id.startsWith('org.example.testaddon'))).toBe(false);

    const userCatalog = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test&addonId=${encodeURIComponent(personalPublicId)}`)
      .set(userAuth)
      .expect(200);
    expect(userCatalog.body.items).toHaveLength(2);
    expect(userCatalog.body.items[0].addonId).toBe(personalPublicId);
    const adminCatalog = await request(ctx.app.getHttpServer())
      .get(`${API}/addons/catalog?type=movie&id=test&addonId=${encodeURIComponent(personalPublicId)}`)
      .set(adminAuth)
      .expect(200);
    expect(adminCatalog.body.items).toEqual([]);

    await request(ctx.app.getHttpServer()).delete(`${API}/admin/addons/${personalRecordId}`).set(adminAuth).expect(404);
    const disabled = await request(ctx.app.getHttpServer())
      .patch(`${API}/me/addons/${personalRecordId}`)
      .set(userAuth)
      .send({ enabled: false })
      .expect(200);
    expect(disabled.body.enabled).toBe(false);
    const afterDisable = await request(ctx.app.getHttpServer()).get(`${API}/addons`).set(userAuth).expect(200);
    expect(afterDisable.body.items.some((item: { id: string }) => item.id === personalPublicId)).toBe(false);
    await request(ctx.app.getHttpServer())
      .patch(`${API}/me/addons/${personalRecordId}`)
      .set(userAuth)
      .send({ enabled: true })
      .expect(200);
    const refreshed = await request(ctx.app.getHttpServer()).post(`${API}/me/addons/${personalRecordId}/refresh`).set(userAuth).expect(200);
    expect(refreshed.body.version).toBe('1.0.0');

    const audit = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=user_addon.install`).set(adminAuth).expect(200);
    expect(audit.body.total).toBe(1);
    await request(ctx.app.getHttpServer()).delete(`${API}/me/addons/${personalRecordId}`).set(userAuth).expect(200);
    const myListAfterDelete = await request(ctx.app.getHttpServer()).get(`${API}/me/addons`).set(userAuth).expect(200);
    expect(myListAfterDelete.body.items).toEqual([]);
  });
});
