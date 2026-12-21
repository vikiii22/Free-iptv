import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import ffmpegStatic from 'ffmpeg-static';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API, closeTestApp, createActiveUser, createTestApp, loginAgent, type TestContext } from './app-helper.js';

function xmltvTime(date: Date): string {
  return date.toISOString().replace(/[-:T]/g, '').replace(/\.\d{3}Z$/, ' +0000');
}

function buildXmltv(now: Date): string {
  const start = xmltvTime(new Date(now.getTime() - 3_600_000));
  const stop = xmltvTime(new Date(now.getTime() + 3_600_000));
  return `<?xml version="1.0" encoding="utf-8"?>
<tv>
  <channel id="xtream.uno"><display-name>Canal Xtream Uno</display-name></channel>
  <programme start="${start}" stop="${stop}" channel="xtream.uno">
    <title>Programa Xtream</title>
    <desc>Descripción de prueba</desc>
  </programme>
</tv>`;
}

describe('Listas Xtream personales: m3u_plus/m3u8 + EPG XMLTV (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let base = '';
  let aliceAuth: Record<string, string>;
  let bobAuth: Record<string, string>;
  let sourceId = '';
  let channelId = '';
  let programId = '';
  let segmentRequests = 0;
  let mpeg2Ts: Buffer | null = null;

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const raw = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (raw.pathname === '/get.php') {
        const plus = raw.searchParams.get('type') === 'm3u_plus' && raw.searchParams.get('output') === 'm3u8';
        if (!plus) {
          // Variante antigua: sin group-title y con streams TS sin extensión.
          res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
          res.end(
            `#EXTM3U\n` +
              `#EXTINF:-1,Canal Xtream Uno\n${base}/user/pass/uno\n` +
              `#EXTINF:-1,Canal Xtream Dos\n${base}/user/pass/dos\n`,
          );
          return;
        }
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(
          `#EXTM3U\n` +
            `#EXTINF:-1 tvg-id="xtream.uno" tvg-name="Canal Xtream Uno" group-title="Deportes",Canal Xtream Uno\n${base}/live/user/pass/uno.m3u8\n` +
            `#EXTINF:-1 tvg-id="xtream.dos" tvg-name="Canal Xtream Dos" group-title="Noticias",Canal Xtream Dos\n${base}/live/user/pass/dos.m3u8\n` +
            `#EXTINF:-1 tvg-id="xtream.shared" tvg-name="Canal Compartido A" group-title="Deportes",Canal Compartido A\n${base}/live/user/pass/compartido-a.m3u8\n` +
            `#EXTINF:-1 tvg-id="xtream.shared" tvg-name="Canal Compartido B" group-title="Noticias",Canal Compartido B\n${base}/live/user/pass/compartido-b.m3u8\n` +
            `#EXTINF:-1 group-title="Películas",Peli ignorada (2020)\n${base}/movie.mp4\n`,
        );
        return;
      }
      if (raw.pathname === '/user/pass/uno' && mpeg2Ts) {
        res.writeHead(200, { 'content-type': 'video/mp2t' });
        res.end(mpeg2Ts);
        return;
      }
      if (raw.pathname === '/xmltv.php') {
        res.writeHead(200, { 'content-type': 'application/xml' });
        res.end(buildXmltv(new Date()));
        return;
      }
      if (raw.pathname.endsWith('/uno.m3u8')) {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nseg.ts\n#EXT-X-ENDLIST\n');
        return;
      }
      if (raw.pathname.endsWith('/seg.ts')) {
        segmentRequests += 1;
        const data = Buffer.from('XTREAMSEG', 'utf8');
        res.writeHead(200, { 'content-type': 'video/mp2t', 'content-length': String(data.length) });
        res.end(data);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;

    const ffmpegBinary = typeof ffmpegStatic === 'string' ? ffmpegStatic : 'ffmpeg';
    const generated = spawnSync(
      ffmpegBinary,
      [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
        '-t', '0.8',
        '-c:v', 'mpeg2video', '-c:a', 'mp2',
        '-f', 'mpegts', 'pipe:1',
      ],
      { maxBuffer: 8 * 1024 * 1024 },
    );
    if (generated.status !== 0 || !generated.stdout?.length) {
      throw new Error(`No se pudo generar el TS MPEG-2 de prueba: ${String(generated.stderr ?? '')}`);
    }
    mpeg2Ts = Buffer.from(generated.stdout);

    ctx = await createTestApp('josetev_xtream_sources_test');
    await createActiveUser(ctx, { email: 'alice@test.local', username: 'alice', maxDevices: 30, flagFfmpeg: true });
    await createActiveUser(ctx, { email: 'bob@test.local', username: 'bob', maxDevices: 30 });
    aliceAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'alice@test.local')).body.accessToken as string}` };
    bobAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'bob@test.local')).body.accessToken as string}` };
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('normaliza la URL Xtream, importa categorías y reproduce HLS', async () => {
    const created = await request(ctx.app.getHttpServer())
      .post(`${API}/me/sources`)
      .set(aliceAuth)
      .send({
        name: 'Lista Xtream',
        url: `${base}/get.php?username=user&password=pass&type=m3u&output=ts`,
      })
      .expect(201);
    sourceId = created.body.id as string;
    expect(created.body).toMatchObject({ name: 'Lista Xtream', lastSyncStatus: 'ok' });
    expect(created.body.stats).toMatchObject({ channels: 4, channelsNew: 4, skipped: 1 });

    const categories = await request(ctx.app.getHttpServer()).get(`${API}/channels/categories`).set(aliceAuth).expect(200);
    const byName = Object.fromEntries(
      (categories.body.items as Array<{ name: string; count: number }>).map((item) => [item.name, item.count]),
    );
    expect(byName.Deportes).toBeGreaterThanOrEqual(2);
    expect(byName.Noticias).toBeGreaterThanOrEqual(2);
    expect(byName['Sin categoría']).toBeUndefined();

    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(aliceAuth).expect(200);
    const names = channels.body.items.map((channel: { name: string }) => channel.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Canal Xtream Uno',
        'Canal Xtream Dos',
        'Canal Compartido A',
        'Canal Compartido B',
      ]),
    );
    expect(names).not.toContain('Peli ignorada');
    channelId = channels.body.items.find((channel: { name: string }) => channel.name === 'Canal Xtream Uno').id;

    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelId}/playback`)
      .set(aliceAuth)
      .send({})
      .expect(200);
    const proxyUrl = new URL(ticket.body.proxyUrl as string);
    const manifest = await request(ctx.app.getHttpServer()).get(`${proxyUrl.pathname}${proxyUrl.search}`).expect(200);
    expect(manifest.text).toContain('#EXTM3U');
    expect(manifest.text).not.toContain('127.0.0.1');
    const childLine = manifest.text.split(/\r?\n/).find((line: string) => line && !line.startsWith('#'));
    expect(childLine).toBeTruthy();
    const childUrl = new URL(childLine as string);
    const firstSegment = await request(ctx.app.getHttpServer()).get(`${childUrl.pathname}${childUrl.search}`).expect(200);
    expect(firstSegment.body.toString('utf8')).toBe('XTREAMSEG');
    // hls.js puede reintentar el mismo segmento: el proxy lo sirve desde caché sin volver al proveedor.
    const secondSegment = await request(ctx.app.getHttpServer()).get(`${childUrl.pathname}${childUrl.search}`).expect(200);
    expect(secondSegment.body.toString('utf8')).toBe('XTREAMSEG');
    expect(segmentRequests).toBe(1);

    // Los canales Xtream exponen además el TS continuo directo para reproducción nativa sin FFmpeg.
    expect(ticket.body.directProxyUrl).toMatch(/^http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/);
    expect(ticket.body.directProxyUrl).not.toContain('127.0.0.1');
    const directUrl = new URL(ticket.body.directProxyUrl as string);
    const directRaw = await request(ctx.app.getHttpServer())
      .get(`${directUrl.pathname}${directUrl.search}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(directRaw.headers['content-type']).toContain('video/mp2t');
    expect((directRaw.body as Buffer)[0]).toBe(0x47);

    const transcodeUrl = new URL(ticket.body.transcodeProxyUrl as string);
    const transcoded = await request(ctx.app.getHttpServer())
      .get(`${transcodeUrl.pathname}${transcodeUrl.search}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const transcodedBuffer = transcoded.body as Buffer;
    expect(transcodedBuffer.length).toBeGreaterThan(1000);
    expect(transcodedBuffer[0]).toBe(0x47);
    expect(transcodedBuffer.includes(Buffer.from([0x1b, 0xe1, 0x00]))).toBe(true);

    const searchTokens = await request(ctx.app.getHttpServer())
      .get(`${API}/channels?search=canal%20xtream`)
      .set(aliceAuth)
      .expect(200);
    expect(searchTokens.body.items.map((channel: { name: string }) => channel.name)).toEqual([
      'Canal Xtream Uno',
      'Canal Xtream Dos',
    ]);
    const searchCategory = await request(ctx.app.getHttpServer())
      .get(`${API}/channels?search=deportes`)
      .set(aliceAuth)
      .expect(200);
    expect(searchCategory.body.items.map((channel: { name: string }) => channel.name)).toEqual(
      expect.arrayContaining(['Canal Xtream Uno', 'Canal Compartido A']),
    );
  });

  it('importa la EPG XMLTV derivada y la aísla por usuario', async () => {
    const grid = await request(ctx.app.getHttpServer()).get(`${API}/epg?tzOffset=0`).set(aliceAuth).expect(200);
    const channel = grid.body.channels.find((item: { id: string }) => item.id === channelId);
    expect(channel).toBeTruthy();
    expect(channel.programs.map((item: { title: string }) => item.title)).toContain('Programa Xtream');
    programId = channel.programs[0].id as string;

    const channelPrograms = await request(ctx.app.getHttpServer())
      .get(`${API}/channels/${channelId}/programs?tzOffset=0`)
      .set(aliceAuth)
      .expect(200);
    expect(channelPrograms.body.items.map((item: { title: string }) => item.title)).toContain('Programa Xtream');

    const search = await request(ctx.app.getHttpServer()).get(`${API}/epg/search?q=Programa%20Xtream&tzOffset=0`).set(aliceAuth).expect(200);
    expect(search.body.items.length).toBeGreaterThanOrEqual(1);
    expect(search.body.items[0].program.title).toBe('Programa Xtream');

    await request(ctx.app.getHttpServer()).get(`${API}/epg/programs/${programId}`).set(aliceAuth).expect(200);

    const bobGrid = await request(ctx.app.getHttpServer()).get(`${API}/epg?tzOffset=0`).set(bobAuth).expect(200);
    expect(bobGrid.body.channels).toEqual([]);
    const bobSearch = await request(ctx.app.getHttpServer()).get(`${API}/epg/search?q=Programa%20Xtream&tzOffset=0`).set(bobAuth).expect(200);
    expect(bobSearch.body.items).toEqual([]);
    await request(ctx.app.getHttpServer()).get(`${API}/epg/programs/${programId}`).set(bobAuth).expect(404);

    // Deshabilitar la lista oculta canales y EPG para su dueño.
    await request(ctx.app.getHttpServer())
      .patch(`${API}/me/sources/${sourceId}`)
      .set(aliceAuth)
      .send({ enabled: false })
      .expect(200);
    const disabledGrid = await request(ctx.app.getHttpServer()).get(`${API}/epg?tzOffset=0`).set(aliceAuth).expect(200);
    expect(disabledGrid.body.channels).toEqual([]);
    const disabledSearch = await request(ctx.app.getHttpServer()).get(`${API}/epg/search?q=Programa%20Xtream&tzOffset=0`).set(aliceAuth).expect(200);
    expect(disabledSearch.body.items).toEqual([]);
  });
});
