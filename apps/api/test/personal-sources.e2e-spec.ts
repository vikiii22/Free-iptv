import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { API, closeTestApp, createActiveUser, createTestApp, loginAgent, type TestContext } from './app-helper.js';

function m3u(base: string, entries: Array<{ id: string; name: string; path?: string }>): string {
  return (
    '#EXTM3U\n' +
    entries
      .map(
        (entry) =>
          `#EXTINF:-1 tvg-id="${entry.id}" group-title="Personal",${entry.name}\n${entry.path ?? `${base}/hls/${entry.id}/master.m3u8`}`,
      )
      .join('\n') +
    '\n'
  );
}

describe('Listas M3U personales y gestión admin (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let base = '';
  let adminAuth: Record<string, string>;
  let aliceAuth: Record<string, string>;
  let bobAuth: Record<string, string>;
  let aliceSourceId = '';
  let bobSourceId = '';
  let uploadSourceId = '';
  let aliceChannelId = '';
  const lists = new Map<string, string>();

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const url = req.url ?? '/';
      if (lists.has(url)) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(lists.get(url));
        return;
      }
      if (url.endsWith('/master.m3u8')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg.ts\n#EXT-X-ENDLIST\n');
        return;
      }
      if (url.endsWith('/seg.ts')) {
        const data = Buffer.from('PERSONALSEG', 'utf8');
        res.writeHead(200, { 'content-type': 'video/mp2t', 'content-length': String(data.length) });
        res.end(data);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;

    ctx = await createTestApp('josetev_personal_sources_test');
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 50 });
    await createActiveUser(ctx, { email: 'alice@test.local', username: 'alice', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'bob@test.local', username: 'bob', maxDevices: 30 });
    adminAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'admin@test.local')).body.accessToken as string}` };
    aliceAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'alice@test.local')).body.accessToken as string}` };
    bobAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'bob@test.local')).body.accessToken as string}` };

    lists.set(
      '/a1.m3u',
      m3u(base, [
        { id: 'a1', name: 'Canal Alice' },
        { id: 'shared', name: 'Canal Compartido' },
      ]) + `#EXTINF:-1 group-title="Películas",Peli Ignorada (2020)\n${base}/movie.mp4\n`,
    );
    lists.set('/a2.m3u', m3u(base, [{ id: 'a2', name: 'Canal Alice 2' }]));
    lists.set('/b1.m3u', m3u(base, [{ id: 'b1', name: 'Canal Bob' }]));
    lists.set('/global.m3u', m3u(base, [{ id: 'global', name: 'Canal Global' }]));
    lists.set('/upload.m3u', m3u(base, [{ id: 'uploaded', name: 'Canal Subido' }]));
    lists.set('/admin-upload.m3u', m3u(base, [{ id: 'adminfile', name: 'Canal Admin Editado' }]));

    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const globalSource = await admin.agent
      .post(`${API}/admin/sources`)
      .set(adminAuth)
      .send({ name: 'Global', url: `${base}/global.m3u` })
      .expect(201);
    await admin.agent.post(`${API}/admin/sources/${globalSource.body.id as string}/sync`).set(adminAuth).expect(200);
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('Alice añade una lista y ve sus canales solo ella; Bob no los ve ni los reproduce', async () => {
    const created = await request(ctx.app.getHttpServer())
      .post(`${API}/me/sources`)
      .set(aliceAuth)
      .send({ name: 'Mi lista', url: `${base}/a1.m3u` })
      .expect(201);
    aliceSourceId = created.body.id as string;
    expect(created.body).toMatchObject({ name: 'Mi lista', type: 'url', isPersonal: true, lastSyncStatus: 'ok' });
    expect(created.body.stats).toMatchObject({ channels: 2 });
    expect(JSON.stringify(created.body)).not.toContain('127.0.0.1');

    const aliceChannels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    const aliceNames = aliceChannels.body.items.map((c: { name: string }) => c.name);
    expect(aliceNames).toEqual(expect.arrayContaining(['Canal Global', 'Canal Alice', 'Canal Compartido']));
    expect(aliceNames).not.toContain('Peli Ignorada');
    aliceChannelId = aliceChannels.body.items.find((c: { name: string }) => c.name === 'Canal Alice').id;

    const bobChannels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(bobAuth).expect(200);
    const bobNames = bobChannels.body.items.map((c: { name: string }) => c.name);
    expect(bobNames).toEqual(['Canal Global']);

    const bobPlayback = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${aliceChannelId}/playback`)
      .set(bobAuth)
      .send({})
      .expect(404);
    expect(bobPlayback.body.code).toBe('CHANNEL_UNAVAILABLE');
    await request(ctx.app.getHttpServer()).put(`${API}/channels/${aliceChannelId}/favorite`).set(bobAuth).send({ favorite: true }).expect(404);

    const aliceTicket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${aliceChannelId}/playback`)
      .set(aliceAuth)
      .send({})
      .expect(200);
    const proxyUrl = new URL(aliceTicket.body.proxyUrl as string);
    const manifest = await request(ctx.app.getHttpServer()).get(`${proxyUrl.pathname}${proxyUrl.search}`).expect(200);
    expect(manifest.text).not.toContain('127.0.0.1');

    const epgBob = await request(ctx.app.getHttpServer()).get(`${API}/epg?tzOffset=0`).set(bobAuth).expect(200);
    expect(epgBob.body.channels.map((c: { name: string }) => c.name)).toEqual(['Canal Global']);

    const addonsAlice = await request(ctx.app.getHttpServer()).get(`${API}/addons/catalog?type=channel&id=live`).set(aliceAuth).expect(200);
    expect(addonsAlice.body.items.map((m: { name: string }) => m.name)).toEqual(expect.arrayContaining(['Canal Alice', 'Canal Global']));
    const addonsBob = await request(ctx.app.getHttpServer()).get(`${API}/addons/catalog?type=channel&id=live`).set(bobAuth).expect(200);
    expect(addonsBob.body.items.map((m: { name: string }) => m.name)).toEqual(['Canal Global']);
    const bobAddonStreams = await request(ctx.app.getHttpServer()).get(`${API}/addons/streams/channel/${encodeURIComponent(`josetev:channel:${aliceChannelId}`)}`).set(bobAuth).expect(200);
    expect(bobAddonStreams.body.items).toEqual([]);
  });

  it('permite mismos nombres entre usuarios y protege las fuentes ajenas', async () => {
    const bob = await request(ctx.app.getHttpServer())
      .post(`${API}/me/sources`)
      .set(bobAuth)
      .send({ name: 'Mi lista', url: `${base}/b1.m3u` })
      .expect(201);
    bobSourceId = bob.body.id as string;
    const aliceList = await request(ctx.app.getHttpServer()).get(`${API}/me/sources`).set(aliceAuth).expect(200);
    expect(aliceList.body.items.map((s: { id: string }) => s.id)).toEqual([aliceSourceId]);
    const bobList = await request(ctx.app.getHttpServer()).get(`${API}/me/sources`).set(bobAuth).expect(200);
    expect(bobList.body.items.map((s: { name: string }) => s.name)).toEqual(['Mi lista']);

    await request(ctx.app.getHttpServer()).patch(`${API}/me/sources/${bobSourceId}`).set(aliceAuth).send({ name: 'Hack' }).expect(404);
    await request(ctx.app.getHttpServer()).delete(`${API}/me/sources/${bobSourceId}`).set(aliceAuth).expect(404);
    await request(ctx.app.getHttpServer()).post(`${API}/me/sources/${bobSourceId}/sync`).set(aliceAuth).expect(404);
    await request(ctx.app.getHttpServer()).delete(`${API}/me/sources/${bobSourceId}`).set(bobAuth).expect(200);

    const duplicateSameOwner = await request(ctx.app.getHttpServer())
      .post(`${API}/me/sources`)
      .set(aliceAuth)
      .send({ name: 'Mi lista', url: `${base}/a2.m3u` })
      .expect(409);
    expect(duplicateSameOwner.body.code).toBe('SOURCE_NAME_TAKEN');
  });

  it('admin ve propietario, actualiza URL, reemplaza archivo, deshabilita y elimina', async () => {
    const adminList = await request(ctx.app.getHttpServer()).get(`${API}/admin/sources`).set(adminAuth).expect(200);
    const owned = adminList.body.items.find((s: { id: string }) => s.id === aliceSourceId);
    expect(owned).toMatchObject({ name: 'Mi lista', ownerEmail: 'alice@test.local', ownerUsername: 'alice', isPersonal: true });

    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/sources/${aliceSourceId}`)
      .set(adminAuth)
      .send({ url: `${base}/a2.m3u` })
      .expect(200);
    await request(ctx.app.getHttpServer()).post(`${API}/admin/sources/${aliceSourceId}/sync`).set(adminAuth).expect(200);
    const aliceChannels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    const names = aliceChannels.body.items.map((c: { name: string }) => c.name);
    expect(names).toContain('Canal Alice 2');
    expect(names).not.toContain('Canal Alice');

    const uploaded = await request(ctx.app.getHttpServer())
      .post(`${API}/me/sources/upload`)
      .set(aliceAuth)
      .field('name', 'Subida')
      .attach('file', Buffer.from(lists.get('/upload.m3u') as string, 'utf8'), { filename: 'upload.m3u', contentType: 'application/vnd.apple.mpegurl' })
      .expect(201);
    uploadSourceId = uploaded.body.id as string;
    expect(uploaded.body).toMatchObject({ type: 'upload', lastSyncStatus: 'ok', stats: { channels: 1 } });
    const afterUpload = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    expect(afterUpload.body.items.map((c: { name: string }) => c.name)).toContain('Canal Subido');

    await request(ctx.app.getHttpServer())
      .put(`${API}/admin/sources/${uploadSourceId}/file`)
      .set(adminAuth)
      .attach('file', Buffer.from(lists.get('/admin-upload.m3u') as string, 'utf8'), { filename: 'admin.m3u', contentType: 'application/vnd.apple.mpegurl' })
      .expect(200);
    await request(ctx.app.getHttpServer()).post(`${API}/admin/sources/${uploadSourceId}/sync`).set(adminAuth).expect(200);
    const afterReplace = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    const replacedNames = afterReplace.body.items.map((c: { name: string }) => c.name);
    expect(replacedNames).toContain('Canal Admin Editado');
    expect(replacedNames).not.toContain('Canal Subido');

    await request(ctx.app.getHttpServer()).patch(`${API}/admin/sources/${aliceSourceId}`).set(adminAuth).send({ enabled: false }).expect(200);
    const afterDisable = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    expect(afterDisable.body.items.map((c: { name: string }) => c.name)).not.toContain('Canal Alice 2');
    await request(ctx.app.getHttpServer()).delete(`${API}/admin/sources/${aliceSourceId}`).set(adminAuth).expect(200);
    const afterDelete = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    expect(afterDelete.body.items.map((c: { name: string }) => c.name)).toContain('Canal Admin Editado');
    const bobChannels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(bobAuth).expect(200);
    expect(bobChannels.body.items.map((c: { name: string }) => c.name)).toEqual(['Canal Global']);
  });

  it('aplica el límite de listas personales y audita las acciones de usuario', async () => {
    const existing = await request(ctx.app.getHttpServer()).get(`${API}/me/sources`).set(aliceAuth).expect(200);
    const missing = 10 - (existing.body.items as unknown[]).length;
    for (let index = 0; index < missing; index += 1) {
      await request(ctx.app.getHttpServer())
        .post(`${API}/me/sources`)
        .set(aliceAuth)
        .send({ name: `Lista extra ${index}`, url: `${base}/a2.m3u` })
        .expect(201);
    }
    const over = await request(ctx.app.getHttpServer())
      .post(`${API}/me/sources`)
      .set(aliceAuth)
      .send({ name: 'Lista extra 10', url: `${base}/a2.m3u` })
      .expect(409);
    expect(over.body.code).toBe('SOURCE_LIMIT_REACHED');
    const audit = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=user_source.create`).set(adminAuth).expect(200);
    expect(audit.body.total).toBeGreaterThanOrEqual(1);
    expect(uploadSourceId).toBeTruthy();
  });
});
