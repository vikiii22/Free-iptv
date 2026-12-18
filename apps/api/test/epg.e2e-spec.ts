import { createServer, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import { Channel } from '../src/channels/schemas/channel.schema.js';
import { EpgProgram } from '../src/epg/schemas/epg-program.schema.js';
import {
  API,
  closeTestApp,
  createActiveUser,
  createTestApp,
  loginAgent,
  type TestContext,
} from './app-helper.js';

const pad = (value: number): string => String(value).padStart(2, '0');
function compact(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

function buildXmltv(nowMs: number): string {
  const todayStart = Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), new Date(nowMs).getUTCDate());
  const boundaryStart = todayStart + 23.5 * 3_600_000;
  const program = (channel: string, start: number, stop: number, title: string, category = 'General', rating?: string) =>
    `<programme start="${compact(start)} +0000" stop="${compact(stop)} +0000" channel="${channel}"><title lang="es">${title}</title><desc lang="es">Descripción de ${title}</desc><category lang="es">${category}</category>${rating ? `<rating system="ES"><value>${rating}</value></rating>` : ''}</programme>`;
  return `<?xml version="1.0" encoding="UTF-8"?><tv>
<channel id="xml.uno"><display-name lang="es">Canal Uno</display-name></channel>
<channel id="xml.dos"><display-name lang="es">Nombre Distinto</display-name></channel>
<channel id="xml.tres"><display-name lang="es">Canal Tres</display-name></channel>
<channel id="xml.cuatro"><display-name lang="es">Canal Default Sin Plantilla</display-name></channel>
${program('xml.uno', nowMs - 30 * 60_000, nowMs + 30 * 60_000, 'Programa Actual Uno', 'Noticias', '+12')}
${program('xml.uno', nowMs - 120 * 60_000, nowMs - 60 * 60_000, 'Programa Pasado Uno', 'Cine')}
${program('xml.uno', nowMs + 60 * 60_000, nowMs + 120 * 60_000, 'Programa Futuro Uno', 'Cultura')}
${program('xml.uno', boundaryStart, boundaryStart + 60 * 60_000, 'Programa Medianoche', 'Cine')}
${program('xml.dos', nowMs - 15 * 60_000, nowMs + 45 * 60_000, 'Programa Dos Actual', 'Debate')}
${program('xml.dos', nowMs - 180 * 60_000, nowMs - 120 * 60_000, 'Programa Dos Pasado', 'Cine')}
${program('xml.tres', nowMs - 10 * 60_000, nowMs + 50 * 60_000, 'Programa Tres Actual', 'Ciencia')}
${program('xml.cuatro', nowMs - 90 * 60_000, nowMs - 30 * 60_000, 'Programa Cuatro Pasado', 'Cine')}
</tv>`;
}

describe('EPG XMLTV, guía, búsqueda y catch-up (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let upstreamPort: number;
  let channelModel: Model<Channel>;
  let epgProgramModel: Model<EpgProgram>;
  let adminAuth: Record<string, string>;
  let userAuth: Record<string, string>;
  let epgSourceId: string;
  let canalUnoId: string;
  let canalDosId: string;
  let pastProgramId: string;
  let currentProgramId: string;
  let dosPastProgramId: string;
  let cuatroPastProgramId: string;
  const requestedUrls: string[] = [];

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const url = req.url ?? '/';
      requestedUrls.push(url);
      const base = `http://127.0.0.1:${upstreamPort}`;
      if (url === '/list.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(
          `#EXTM3U\n#EXTINF:-1 tvg-id="xml.uno" group-title="General" catchup="default" catchup-days="7" catchup-source="${base}/archive.m3u8?utc={utc}&lutc={timestamp}",Canal Uno\n${base}/live/c1.m3u8\n#EXTINF:-1 group-title="General",Canal Dos\n${base}/live/c2.m3u8\n#EXTINF:-1 group-title="General",Canal Tres\n${base}/live/c3.m3u8\n#EXTINF:-1 tvg-id="xml.cuatro" group-title="General" catchup="default",Canal Default Sin Plantilla\n${base}/live/c4.m3u8\n`,
        );
        return;
      }
      if (url === '/xmltv.xml.gz') {
        const body = gzipSync(Buffer.from(buildXmltv(Date.now()), 'utf8'));
        res.writeHead(200, { 'content-type': 'application/gzip', 'content-length': String(body.length) });
        res.end(body);
        return;
      }
      if (url.startsWith('/archive.m3u8') || url.startsWith('/live/')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(`#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\narch-seg.ts\n#EXT-X-ENDLIST\n`);
        return;
      }
      if (url === '/arch-seg.ts') {
        const data = Buffer.from('ARCHIVE-SEGMENT', 'utf8');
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

    ctx = await createTestApp('josetev_epg_test');
    channelModel = ctx.app.get<Model<Channel>>(getModelToken(Channel.name));
    epgProgramModel = ctx.app.get<Model<EpgProgram>>(getModelToken(EpgProgram.name));
    await Promise.all([channelModel.init(), epgProgramModel.init()]);
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 30 });
    await createActiveUser(ctx, { email: 'normal@test.local', username: 'normal', maxDevices: 30 });
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    adminAuth = { Authorization: `Bearer ${admin.body.accessToken as string}` };

    const m3uSource = await admin.agent
      .post(`${API}/admin/sources`)
      .set(adminAuth)
      .send({ name: 'M3U EPG test', url: `${base}/list.m3u8`, syncCron: '*/30 * * * *' })
      .expect(201);
    await admin.agent.post(`${API}/admin/sources/${m3uSource.body.id as string}/sync`).set(adminAuth).expect(200);

    const epgSource = await admin.agent
      .post(`${API}/admin/epg/sources`)
      .set(adminAuth)
      .send({ name: 'EPG Local', url: `${base}/xmltv.xml.gz`, syncCron: '*/20 * * * *' })
      .expect(201);
    epgSourceId = epgSource.body.id as string;
    expect(epgSource.body).toMatchObject({ type: 'url', hasUrl: true, enabled: true, lastSyncStatus: 'never' });
    expect(JSON.stringify(epgSource.body)).not.toContain('127.0.0.1');

    const viewer = await loginAgent(ctx.app, 'normal@test.local');
    userAuth = { Authorization: `Bearer ${viewer.body.accessToken as string}` };
    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    expect(channels.body.items).toHaveLength(4);
    canalUnoId = channels.body.items.find((item: { name: string }) => item.name === 'Canal Uno').id;
    canalDosId = channels.body.items.find((item: { name: string }) => item.name === 'Canal Dos').id;
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('sincroniza XMLTV gzip, vincula por tvg-id y nunca expone la URL de la fuente', async () => {
    const denied = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/epg/sources/${epgSourceId}/sync`)
      .set(userAuth)
      .expect(403);
    expect(denied.body.code).toBe('FORBIDDEN');

    const list = await request(ctx.app.getHttpServer()).get(`${API}/admin/epg/sources`).set(adminAuth).expect(200);
    expect(JSON.stringify(list.body)).not.toContain('127.0.0.1');
    expect(JSON.stringify(list.body)).not.toContain('xmltv.xml');

    const sync = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/epg/sources/${epgSourceId}/sync`)
      .set(adminAuth)
      .expect(200);
    expect(sync.body.stats).toMatchObject({ channels: 4, programmes: 8, linked: 3, errors: 0 });
    expect(sync.body.source).toMatchObject({ lastSyncStatus: 'ok' });
    expect(sync.body.source.nextSyncAt).toBeTruthy();
    expect(JSON.stringify(sync.body)).not.toContain('127.0.0.1');
    // Vinculación por nombre normalizado único: Canal Tres (sin tvg-id) recibe xml.tres.
    const tres = await channelModel.findOne({ name: 'Canal Tres' }).lean();
    expect(tres?.epgId).toBe('xml.tres');
  });

  it('devuelve la guía por día, rellena currentProgram, busca y respeta el día local (tzOffset)', async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString().slice(0, 10);

    const grid = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${today}&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    expect(grid.body).toMatchObject({ date: today, timezoneOffsetMinutes: 0, truncated: false, totalChannels: 4 });
    expect(grid.body.channels).toHaveLength(4);
    const uno = grid.body.channels.find((channel: { name: string }) => channel.name === 'Canal Uno');
    const dos = grid.body.channels.find((channel: { name: string }) => channel.name === 'Canal Dos');
    const tresGrid = grid.body.channels.find((channel: { name: string }) => channel.name === 'Canal Tres');
    const cuatro = grid.body.channels.find((channel: { name: string }) => channel.name === 'Canal Default Sin Plantilla');
    expect(uno.hasCatchup).toBe(true);
    expect(dos.hasCatchup).toBe(false);
    expect(dos.programs).toEqual([]);
    expect(tresGrid.programs.map((program: { title: string }) => program.title)).toContain('Programa Tres Actual');
    expect(cuatro.hasCatchup).toBe(false);
    expect(cuatro.programs.find((program: { title: string }) => program.title === 'Programa Cuatro Pasado').catchupAvailable).toBe(false);
    cuatroPastProgramId = cuatro.programs.find((program: { title: string }) => program.title === 'Programa Cuatro Pasado').id;
    const titles = uno.programs.map((program: { title: string }) => program.title);
    expect(titles).toEqual(
      expect.arrayContaining(['Programa Actual Uno', 'Programa Pasado Uno', 'Programa Futuro Uno', 'Programa Medianoche']),
    );
    const actual = uno.programs.find((program: { title: string }) => program.title === 'Programa Actual Uno');
    const pasado = uno.programs.find((program: { title: string }) => program.title === 'Programa Pasado Uno');
    const futuro = uno.programs.find((program: { title: string }) => program.title === 'Programa Futuro Uno');
    expect(actual).toMatchObject({ isLive: true, catchupAvailable: false, category: 'Noticias', rating: '+12' });
    expect(pasado).toMatchObject({ isLive: false, catchupAvailable: true });
    expect(futuro).toMatchObject({ isLive: false, catchupAvailable: false });
    currentProgramId = actual.id;
    pastProgramId = pasado.id;

    // Día local con tzOffset=-120 (UTC+2): el programa de 23:30 UTC pertenece al día siguiente local.
    const shiftedToday = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${today}&tzOffset=-120`)
      .set(userAuth)
      .expect(200);
    const shiftedUnoToday = shiftedToday.body.channels.find((channel: { name: string }) => channel.name === 'Canal Uno');
    expect(shiftedUnoToday.programs.some((program: { title: string }) => program.title === 'Programa Medianoche')).toBe(false);
    const shiftedTomorrow = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${tomorrow}&tzOffset=-120`)
      .set(userAuth)
      .expect(200);
    const shiftedUnoTomorrow = shiftedTomorrow.body.channels.find((channel: { name: string }) => channel.name === 'Canal Uno');
    expect(shiftedUnoTomorrow.programs.some((program: { title: string }) => program.title === 'Programa Medianoche')).toBe(true);

    const invalidDate = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=2026-02-31&tzOffset=0`)
      .set(userAuth)
      .expect(400);
    expect(invalidDate.body.code).toBe('VALIDATION_ERROR');

    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    const listUno = channels.body.items.find((item: { name: string }) => item.name === 'Canal Uno');
    const listDos = channels.body.items.find((item: { name: string }) => item.name === 'Canal Dos');
    expect(listUno.currentProgram).toMatchObject({ title: 'Programa Actual Uno', isLive: true, catchupAvailable: false });
    expect(listDos.currentProgram).toBeNull();

    const channelPrograms = await request(ctx.app.getHttpServer())
      .get(`${API}/channels/${canalUnoId}/programs?tzOffset=0`)
      .set(userAuth)
      .expect(200);
    expect(channelPrograms.body.items.length).toBeGreaterThanOrEqual(3);
    expect(channelPrograms.body.items[0]).toHaveProperty('startAt');

    const searchBefore = await request(ctx.app.getHttpServer())
      .get(`${API}/epg/search?q=actual&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    expect(searchBefore.body.items).toHaveLength(2);
    expect(searchBefore.body.items[0]).toMatchObject({
      program: { title: 'Programa Actual Uno' },
      channel: { name: 'Canal Uno' },
    });

    // La búsqueda también encuentra por categoría (no solo por título).
    const byCategory = await request(ctx.app.getHttpServer())
      .get(`${API}/epg/search?q=Noticias&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    expect(byCategory.body.items.map((item: { program: { title: string } }) => item.program.title)).toContain(
      'Programa Actual Uno',
    );

    const shortQuery = await request(ctx.app.getHttpServer())
      .get(`${API}/epg/search?q=a&tzOffset=0`)
      .set(userAuth)
      .expect(400);
    expect(shortQuery.body.code).toBe('VALIDATION_ERROR');

    const limited = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${today}&tzOffset=0&limit=2`)
      .set(userAuth)
      .expect(200);
    expect(limited.body.channels).toHaveLength(2);
    expect(limited.body).toMatchObject({ truncated: true, totalChannels: 4 });
  });

  it('el mapeo manual de epgId vincula un canal sin tvg-id y se refleja sin resincronizar', async () => {
    const patched = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/channels/${canalDosId}`)
      .set(adminAuth)
      .send({ epgId: 'xml.dos' })
      .expect(200);
    expect(patched.body.epgId).toBe('xml.dos');

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const grid = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${today}&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    const dos = grid.body.channels.find((channel: { name: string }) => channel.name === 'Canal Dos');
    expect(dos.programs.map((program: { title: string }) => program.title)).toEqual(
      expect.arrayContaining(['Programa Dos Actual', 'Programa Dos Pasado']),
    );
    dosPastProgramId = dos.programs.find((program: { title: string }) => program.title === 'Programa Dos Pasado').id;

    const search = await request(ctx.app.getHttpServer())
      .get(`${API}/epg/search?q=actual&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    expect(search.body.items).toHaveLength(3);

    // Un resync EPG no pisa el epgId manual y purga programas huérfanos/fuera de ventana.
    const ghostStart = new Date(Date.now() + 2 * 3_600_000);
    await epgProgramModel.create([
      {
        sourceId: epgSourceId,
        channelTvgId: 'canal.fantasma',
        title: 'Programa Fantasma',
        description: '',
        category: '',
        icon: null,
        rating: null,
        startAt: ghostStart,
        endAt: new Date(ghostStart.getTime() + 3_600_000),
      },
      {
        sourceId: epgSourceId,
        channelTvgId: 'xml.uno',
        title: 'Programa Muy Antiguo',
        description: '',
        category: '',
        icon: null,
        rating: null,
        startAt: new Date(Date.now() - 45 * 86_400_000),
        endAt: new Date(Date.now() - 45 * 86_400_000 + 3_600_000),
      },
    ]);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/epg/sources/${epgSourceId}/sync`)
      .set(adminAuth)
      .expect(200);
    const channel = await channelModel.findById(canalDosId).lean();
    expect(channel?.epgId).toBe('xml.dos');
    expect(await epgProgramModel.countDocuments({ sourceId: epgSourceId, channelTvgId: 'canal.fantasma' })).toBe(0);
    expect(await epgProgramModel.countDocuments({ sourceId: epgSourceId, title: 'Programa Muy Antiguo' })).toBe(0);

    // El resync reemplaza los programas: se refrescan los ids para las pruebas siguientes.
    const refreshed = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${today}&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    const refreshedUno = refreshed.body.channels.find((item: { name: string }) => item.name === 'Canal Uno');
    pastProgramId = refreshedUno.programs.find((program: { title: string }) => program.title === 'Programa Pasado Uno').id;
    currentProgramId = refreshedUno.programs.find((program: { title: string }) => program.title === 'Programa Actual Uno').id;
    const refreshedDos = refreshed.body.channels.find((item: { name: string }) => item.name === 'Canal Dos');
    dosPastProgramId = refreshedDos.programs.find((program: { title: string }) => program.title === 'Programa Dos Pasado').id;
    const refreshedCuatro = refreshed.body.channels.find(
      (item: { name: string }) => item.name === 'Canal Default Sin Plantilla',
    );
    cuatroPastProgramId = refreshedCuatro.programs.find(
      (program: { title: string }) => program.title === 'Programa Cuatro Pasado',
    ).id;
  });

  it('ficha de programa y catch-up: solo pasado, dentro de ventana y con plantilla; se reproduce por el proxy', async () => {
    const detail = await request(ctx.app.getHttpServer())
      .get(`${API}/epg/programs/${pastProgramId}`)
      .set(userAuth)
      .expect(200);
    expect(detail.body).toMatchObject({
      program: { title: 'Programa Pasado Uno', catchupAvailable: true },
      channel: { name: 'Canal Uno' },
      catchupAvailable: true,
    });

    const futureDetail = await request(ctx.app.getHttpServer())
      .get(`${API}/epg/programs/${currentProgramId}`)
      .set(userAuth)
      .expect(200);
    expect(futureDetail.body.catchupAvailable).toBe(false);

    const currentCatchup = await request(ctx.app.getHttpServer())
      .post(`${API}/epg/programs/${currentProgramId}/catchup`)
      .set(userAuth)
      .expect(409);
    expect(currentCatchup.body.code).toBe('CATCHUP_NOT_AVAILABLE');

    const noCatchupChannel = await request(ctx.app.getHttpServer())
      .post(`${API}/epg/programs/${dosPastProgramId}/catchup`)
      .set(userAuth)
      .expect(409);
    expect(noCatchupChannel.body.code).toBe('CATCHUP_NOT_AVAILABLE');

    // catchup="default" sin catchup-source no se anuncia ni permite catch-up.
    const noTemplateChannel = await request(ctx.app.getHttpServer())
      .post(`${API}/epg/programs/${cuatroPastProgramId}/catchup`)
      .set(userAuth)
      .expect(409);
    expect(noTemplateChannel.body.code).toBe('CATCHUP_NOT_AVAILABLE');

    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/epg/programs/${pastProgramId}/catchup`)
      .set(userAuth)
      .expect(200);
    expect(ticket.body).toMatchObject({ mode: 'catchup', programId: pastProgramId });
    expect(ticket.body.proxyUrl).toMatch(/^http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/);
    expect(JSON.stringify(ticket.body)).not.toContain('127.0.0.1');
    expect(JSON.stringify(ticket.body)).not.toContain('archive.m3u8');

    const proxyUrl = new URL(ticket.body.proxyUrl as string);
    const manifest = await request(ctx.app.getHttpServer())
      .get(`${proxyUrl.pathname}${proxyUrl.search}`)
      .expect(200);
    expect(manifest.text).not.toContain('127.0.0.1');
    expect(manifest.text).not.toContain('arch-seg.ts');
    const segmentLine = manifest.text
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('http://localhost:3000/api/v1/proxy/stream?t='));
    expect(segmentLine).toBeTruthy();
    const segmentUrl = new URL(segmentLine as string);
    const segment = await request(ctx.app.getHttpServer())
      .get(`${segmentUrl.pathname}${segmentUrl.search}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((segment.body as Buffer).toString('utf8')).toBe('ARCHIVE-SEGMENT');

    // La plantilla catch-up recibió utc y lutc como segundos Unix.
    const archiveRequests = requestedUrls.filter((url) => url.startsWith('/archive.m3u8?'));
    expect(archiveRequests.length).toBeGreaterThan(0);
    expect(archiveRequests[archiveRequests.length - 1]).toMatch(/\/archive\.m3u8\?utc=\d{10}&lutc=\d{10}$/);
  });

  it('elimina la fuente EPG junto con sus programas', async () => {
    await request(ctx.app.getHttpServer()).delete(`${API}/admin/epg/sources/${epgSourceId}`).set(adminAuth).expect(200);
    const grid = await request(ctx.app.getHttpServer())
      .get(`${API}/epg?date=${new Date().toISOString().slice(0, 10)}&tzOffset=0`)
      .set(userAuth)
      .expect(200);
    for (const channel of grid.body.channels) {
      expect(channel.programs).toEqual([]);
    }
  });
});
