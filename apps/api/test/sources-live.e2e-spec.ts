import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import { Channel } from '../src/channels/schemas/channel.schema.js';
import { MediaItem } from '../src/vod/schemas/media-item.schema.js';
import { Source } from '../src/sources/schemas/source.schema.js';
import {
  API,
  closeTestApp,
  createActiveUser,
  createTestApp,
  loginAgent,
  type TestContext,
} from './app-helper.js';

const M3U = `#EXTM3U
#EXTINF:-1 tvg-id="c1" group-title="Noticias",Canal Uno
https://upstream.example/uno.m3u8
#EXTINF:-1 tvg-id="c2" tvg-chno="5" group-title="Deportes",Canal Dos
https://upstream.example/dos.m3u8
#EXTINF:-1 tvg-id="c1" group-title="Noticias",Canal Uno Duplicado
https://upstream.example/uno-2.m3u8
#EXTINF:-1 group-title="Películas",Big Buck Bunny (2008)
https://cdn.example/bbb.mp4
`;

describe('M3U sources, sync and channels (e2e)', () => {
  let ctx: TestContext;
  let channelModel: Model<Channel>;
  let mediaModel: Model<MediaItem>;
  let sourceModel: Model<Source>;
  let sourceId: string;

  beforeAll(async () => {
    ctx = await createTestApp('josetev_sources_test');
    channelModel = ctx.app.get<Model<Channel>>(getModelToken(Channel.name));
    mediaModel = ctx.app.get<Model<MediaItem>>(getModelToken(MediaItem.name));
    sourceModel = ctx.app.get<Model<Source>>(getModelToken(Source.name));
    await Promise.all([channelModel.init(), mediaModel.init(), sourceModel.init()]);
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 20 });
    await createActiveUser(ctx, { email: 'normal@test.local', username: 'normal', maxDevices: 20 });
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  it('sube una fuente M3U, sincroniza canales/VOD y nunca expone URLs ni cifrados', async () => {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const auth = { Authorization: `Bearer ${admin.body.accessToken as string}` };

    const upload = await admin.agent
      .post(`${API}/admin/sources/upload`)
      .set(auth)
      .field('name', 'Lista Test')
      .field('priority', '10')
      .field('syncCron', '*/15 * * * *')
      .attach('file', Buffer.from(M3U, 'utf8'), { filename: 'test.m3u', contentType: 'application/vnd.apple.mpegurl' })
      .expect(201);
    sourceId = upload.body.id as string;
    expect(upload.body).toMatchObject({ name: 'Lista Test', type: 'upload', enabled: true, priority: 10, hasFile: true, hasUrl: false });
    expect(JSON.stringify(upload.body)).not.toContain('upstream.example');
    expect(JSON.stringify(upload.body)).not.toContain('enc:v1');

    const notAdmin = await request(ctx.app.getHttpServer())
      .get(`${API}/admin/sources`)
      .set('Authorization', `Bearer ${(await loginAgent(ctx.app, 'normal@test.local')).body.accessToken as string}`)
      .expect(403);
    expect(notAdmin.body.code).toBe('FORBIDDEN');

    const list = await admin.agent.get(`${API}/admin/sources`).set(auth).expect(200);
    expect(JSON.stringify(list.body)).not.toContain('upstream.example');
    expect(list.body.items).toHaveLength(1);

    const invalidUpload = await admin.agent
      .post(`${API}/admin/sources/upload`)
      .set(auth)
      .field('name', 'No M3U')
      .attach('file', Buffer.from('esto no es una lista'), { filename: 'no.txt', contentType: 'text/plain' })
      .expect(400);
    expect(invalidUpload.body.code).toBe('INVALID_M3U');

    const sync = await admin.agent.post(`${API}/admin/sources/${sourceId}/sync`).set(auth).expect(200);
    expect(sync.body.stats).toMatchObject({ channels: 3, channelsNew: 3, channelsUpdated: 0, movies: 1, errors: 0 });
    expect(sync.body.source.lastSyncStatus).toBe('ok');
    expect(sync.body.source.nextSyncAt).toBeTruthy();

    expect(await channelModel.countDocuments({})).toBe(3);
    expect(await mediaModel.countDocuments({ kind: 'movie' })).toBe(1);
    const storedChannel = await channelModel.findOne({ name: 'Canal Uno' }).lean();
    // Dos canales distintos pueden compartir tvg-id en proveedores reales: no se colapsan.
    expect(storedChannel?.offers).toHaveLength(1);
    expect(JSON.stringify(storedChannel)).not.toContain('upstream.example');

    const normal = await loginAgent(ctx.app, 'normal@test.local');
    const userAuth = { Authorization: `Bearer ${normal.body.accessToken as string}` };
    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    expect(channels.body.items.map((item: { name: string }) => item.name)).toEqual([
      'Canal Dos',
      'Canal Uno',
      'Canal Uno Duplicado',
    ]);
    expect(channels.body.items[0]).toMatchObject({ number: 5, isFavorite: false, currentProgram: null });
    expect(channels.body.items[1]).toMatchObject({ number: 100, categoryName: 'Noticias' });
    const serializedChannels = JSON.stringify(channels.body);
    expect(serializedChannels).not.toContain('upstream.example');
    expect(serializedChannels).not.toContain('enc:v1');
    expect(serializedChannels).not.toContain('streamUrl');

    const categories = await request(ctx.app.getHttpServer()).get(`${API}/channels/categories`).set(userAuth).expect(200);
    expect(categories.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Noticias', count: 2 }),
        expect.objectContaining({ name: 'Deportes', count: 1 }),
      ]),
    );
  });

  it('gestiona favoritos por usuario y búsqueda/filtros', async () => {
    const normal = await loginAgent(ctx.app, 'normal@test.local');
    const auth = { Authorization: `Bearer ${normal.body.accessToken as string}` };
    const list = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(auth).expect(200);
    const canalDos = list.body.items.find((item: { name: string }) => item.name === 'Canal Dos');

    await normal.agent.put(`${API}/channels/${canalDos.id as string}/favorite`).set(auth).send({ favorite: true }).expect(200);
    const favs = await request(ctx.app.getHttpServer()).get(`${API}/channels?favoritesOnly=true`).set(auth).expect(200);
    expect(favs.body.items).toHaveLength(1);
    expect(favs.body.items[0]).toMatchObject({ name: 'Canal Dos', isFavorite: true });

    const search = await request(ctx.app.getHttpServer()).get(`${API}/channels?search=duplicado`).set(auth).expect(200);
    expect(search.body.items).toHaveLength(1);
    expect(search.body.items[0].name).toBe('Canal Uno Duplicado');

    const invalidCategory = await request(ctx.app.getHttpServer()).get(`${API}/channels?categoryId=nope`).set(auth).expect(400);
    expect(invalidCategory.body.code).toBe('VALIDATION_ERROR');

    await normal.agent.put(`${API}/channels/${canalDos.id as string}/favorite`).set(auth).send({ favorite: false }).expect(200);
    const emptyFavs = await request(ctx.app.getHttpServer()).get(`${API}/channels?favoritesOnly=true`).set(auth).expect(200);
    expect(emptyFavs.body.items).toEqual([]);
  });

  it('edita un canal manualmente, conserva overrides al resincronizar y respeta enabled', async () => {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const auth = { Authorization: `Bearer ${admin.body.accessToken as string}` };
    const all = await admin.agent.get(`${API}/admin/channels`).set(auth).expect(200);
    const canalUno = all.body.items.find((item: { tvgId: string }) => item.tvgId === 'c1');
    expect(canalUno.offers).toHaveLength(1);
    expect(canalUno.offers[0]).toMatchObject({ sourceName: 'Lista Test', priority: 10, catchupSupported: false });

    const patched = await admin.agent
      .patch(`${API}/admin/channels/${canalUno.id as string}`)
      .set(auth)
      .send({ name: 'Canal Uno Editado', number: 7, epgId: 'epg.custom.uno', logo: 'https://img.example/logo.png' })
      .expect(200);
    expect(patched.body).toMatchObject({ name: 'Canal Uno Editado', number: 7, epgId: 'epg.custom.uno' });

    const badLogo = await admin.agent
      .patch(`${API}/admin/channels/${canalUno.id as string}`)
      .set(auth)
      .send({ logo: 'javascript:alert(1)' })
      .expect(400);
    expect(badLogo.body.code).toBe('INVALID_LOGO_URL');

    const numberTaken = await admin.agent
      .patch(`${API}/admin/channels/${canalUno.id as string}`)
      .set(auth)
      .send({ number: 5 })
      .expect(409);
    expect(numberTaken.body.code).toBe('CHANNEL_NUMBER_TAKEN');

    await admin.agent.post(`${API}/admin/sources/${sourceId}/sync`).set(auth).expect(200);
    const afterSync = await channelModel.findById(canalUno.id).lean();
    expect(afterSync).toMatchObject({ name: 'Canal Uno Editado', number: 7, epgId: 'epg.custom.uno', logo: 'https://img.example/logo.png' });
    expect(afterSync?.offers).toHaveLength(1);

    await admin.agent.patch(`${API}/admin/sources/${sourceId}`).set(auth).send({ enabled: false }).expect(200);
    const normal = await loginAgent(ctx.app, 'normal@test.local');
    const userAuth = { Authorization: `Bearer ${normal.body.accessToken as string}` };
    const hidden = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    expect(hidden.body.items).toEqual([]);
    const unavailable = await admin.agent.get(`${API}/admin/channels?available=false`).set(auth).expect(200);
    expect(unavailable.body.items).toHaveLength(3);
    // El VOD de una fuente deshabilitada tampoco debe seguir disponible.
    expect((await mediaModel.findOne({ kind: 'movie' }).lean())?.available).toBe(false);

    await admin.agent.patch(`${API}/admin/sources/${sourceId}`).set(auth).send({ enabled: true }).expect(200);
    const restored = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    expect(restored.body.items).toHaveLength(3);
    expect((await mediaModel.findOne({ kind: 'movie' }).lean())?.available).toBe(true);

    await admin.agent.delete(`${API}/admin/sources/${sourceId}`).set(auth).expect(200);
    const removed = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    expect(removed.body.items).toEqual([]);
    expect(await channelModel.countDocuments({})).toBe(3);
    const movie = await mediaModel.findOne({ kind: 'movie' }).lean();
    expect(movie?.available).toBe(false);
    expect(movie?.offers).toEqual([]);
  });
});
