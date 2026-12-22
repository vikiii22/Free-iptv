import { createServer, type Server } from 'node:http';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import { Channel } from '../src/channels/schemas/channel.schema.js';
import { ProxyTokenService } from '../src/proxy/proxy-token.service.js';
import {
  API,
  closeTestApp,
  createActiveUser,
  createTestApp,
  loginAgent,
  type TestContext,
} from './app-helper.js';

describe('Proxy HLS, playback y addon interno (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let upstreamPort: number;
  let channelModel: Model<Channel>;
  let sourceId: string;
  let channelOneId: string;
  let channelTwoId: string;
  let userAuth: Record<string, string>;

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const url = req.url ?? '/';
      const base = `http://127.0.0.1:${upstreamPort}`;
      if (url === '/list.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(
          `#EXTM3U\n#EXTINF:-1 tvg-id="local.one" group-title="Local",Canal Local\n#EXTVLCOPT:http-user-agent=CustomAgent\n#EXTVLCOPT:http-referrer=https://ref.example/\n${base}/header-check.m3u8\n#EXTINF:-1 tvg-id="local.two" group-title="Local",Canal Caído\n${base}/missing.m3u8\n`,
        );
        return;
      }
      if (url === '/header-check.m3u8') {
        if (req.headers['user-agent'] !== 'CustomAgent' || req.headers['referer'] !== 'https://ref.example/') {
          res.writeHead(403, { 'content-type': 'text/plain' });
          res.end('missing headers');
          return;
        }
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(
          `#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",URI="audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nmedia.m3u8\n`,
        );
        return;
      }
      if (url === '/media.m3u8' || url === '/audio.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(`#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:4.0,\nseg1.ts\n#EXT-X-ENDLIST\n`);
        return;
      }
      if (url === '/seg1.ts') {
        const data = Buffer.from('SEGMENT-ONE-DATA', 'utf8');
        const range = req.headers.range;
        if (range === 'bytes=0-3') {
          res.writeHead(206, {
            'content-type': 'video/mp2t',
            'accept-ranges': 'bytes',
            'content-range': `bytes 0-3/${data.length}`,
            'content-length': '4',
          });
          res.end(data.subarray(0, 4));
          return;
        }
        res.writeHead(200, {
          'content-type': 'video/mp2t',
          'accept-ranges': 'bytes',
          'content-length': String(data.length),
        });
        res.end(data);
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    upstreamPort = typeof address === 'object' && address ? address.port : 0;

    ctx = await createTestApp('josetev_proxy_test');
    channelModel = ctx.app.get<Model<Channel>>(getModelToken(Channel.name));
    await channelModel.init();
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 20 });
    await createActiveUser(ctx, { email: 'user@test.local', username: 'viewer', maxDevices: 20 });

    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const adminAuth = { Authorization: `Bearer ${admin.body.accessToken as string}` };
    const created = await admin.agent
      .post(`${API}/admin/sources`)
      .set(adminAuth)
      .send({ name: 'Upstream Local', url: `http://127.0.0.1:${upstreamPort}/list.m3u8`, syncCron: '*/30 * * * *' })
      .expect(201);
    sourceId = created.body.id as string;
    expect(created.body).toMatchObject({ type: 'url', hasUrl: true, hasFile: false });
    expect(JSON.stringify(created.body)).not.toContain('127.0.0.1');
    await admin.agent.post(`${API}/admin/sources/${sourceId}/sync`).set(adminAuth).expect(200);

    const viewer = await loginAgent(ctx.app, 'user@test.local');
    userAuth = { Authorization: `Bearer ${viewer.body.accessToken as string}` };
    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(userAuth).expect(200);
    expect(channels.body.items).toHaveLength(2);
    channelOneId = channels.body.items.find((item: { tvgId: string }) => item.tvgId === 'local.one').id;
    channelTwoId = channels.body.items.find((item: { tvgId: string }) => item.tvgId === 'local.two').id;
    expect(JSON.stringify(channels.body)).not.toContain('127.0.0.1');
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('emite ticket de playback sin exponer la URL original y exige autenticación', async () => {
    await request(ctx.app.getHttpServer()).post(`${API}/channels/${channelOneId}/playback`).expect(401);

    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelOneId}/playback`)
      .set(userAuth)
      .expect(200);
    expect(ticket.body).toMatchObject({ mode: 'live', channel: { name: 'Canal Local' } });
    expect(ticket.body.proxyUrl).toMatch(/^http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/);
    expect(ticket.body.proxyUrl).not.toContain('127.0.0.1');
    expect(ticket.body.proxyUrl).not.toContain('header-check');
    expect(JSON.stringify(ticket.body)).not.toContain('CustomAgent');
    // Un usuario sin flagFfmpeg no recibe URL de transcodificación ni puede invocar el endpoint.
    expect(ticket.body.transcodeProxyUrl).toBeUndefined();
    const proxyToken = new URL(ticket.body.proxyUrl as string).searchParams.get('t') ?? '';
    const forbidden = await request(ctx.app.getHttpServer())
      .get(`${API}/proxy/transcode?t=${encodeURIComponent(proxyToken)}`)
      .expect(403);
    expect(forbidden.body.code).toBe('FFMPEG_FORBIDDEN');
  });

  it('reescribe master y media playlist, aplica cabeceras del canal y sirve el segmento con Range', async () => {
    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelOneId}/playback`)
      .set(userAuth)
      .expect(200);
    const ticketUrl = new URL(ticket.body.proxyUrl as string);
    const master = await request(ctx.app.getHttpServer())
      .get(`${ticketUrl.pathname}${ticketUrl.search}`)
      .expect(200);
    const masterText = master.text;
    expect(masterText).toContain('#EXTM3U');
    expect(masterText).not.toContain('127.0.0.1');
    expect(masterText).not.toContain('header-check');
    expect(masterText).not.toContain('audio.m3u8');
    expect(masterText).not.toContain('media.m3u8');
    expect(masterText).toMatch(/URI="http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/);

    const mediaProxyUrl = masterText
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('http://localhost:3000/api/v1/proxy/stream?t='));
    expect(mediaProxyUrl).toBeTruthy();
    const mediaUrl = new URL(mediaProxyUrl as string);
    const media = await request(ctx.app.getHttpServer()).get(`${mediaUrl.pathname}${mediaUrl.search}`).expect(200);
    const mediaText = media.text;
    expect(mediaText).not.toContain('127.0.0.1');
    expect(mediaText).not.toContain('seg1.ts');
    expect(mediaText).not.toContain('key.bin');
    expect(mediaText.match(/URI="http:\/\/localhost:3000\/api\/v1\/proxy\/stream\?t=/g)).toHaveLength(1);

    const segmentProxyUrl = mediaText
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('http://localhost:3000/api/v1/proxy/stream?t='));
    expect(segmentProxyUrl).toBeTruthy();
    const segmentUrl = new URL(segmentProxyUrl as string);

    const parseBinary = (
      res: { on: (event: string, listener: (chunk: Buffer) => void) => void },
      callback: (error: Error | null, body?: Buffer) => void,
    ): void => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    };
    const segment = await request(ctx.app.getHttpServer())
      .get(`${segmentUrl.pathname}${segmentUrl.search}`)
      .buffer(true)
      .parse(parseBinary as never)
      .expect(200);
    expect(segment.headers['content-type']).toContain('video/mp2t');
    expect((segment.body as Buffer).toString('utf8')).toBe('SEGMENT-ONE-DATA');

    const ranged = await request(ctx.app.getHttpServer())
      .get(`${segmentUrl.pathname}${segmentUrl.search}`)
      .set('Range', 'bytes=0-3')
      .buffer(true)
      .parse(parseBinary as never)
      .expect(206);
    expect(ranged.headers['content-range']).toBe('bytes 0-3/16');
    expect((ranged.body as Buffer).toString('utf8')).toBe('SEGM');
  });

  it('rechaza tokens inválidos con 403 y devuelve 502 UPSTREAM_ERROR si el origen falla', async () => {
    const invalid = await request(ctx.app.getHttpServer()).get(`${API}/proxy/stream?t=basura`).expect(403);
    expect(invalid.body.code).toBe('STREAM_TOKEN_INVALID');

    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelTwoId}/playback`)
      .set(userAuth)
      .expect(200);
    const url = new URL(ticket.body.proxyUrl as string);
    const upstreamError = await request(ctx.app.getHttpServer()).get(`${url.pathname}${url.search}`).expect(502);
    expect(upstreamError.body.code).toBe('UPSTREAM_ERROR');
    expect(JSON.stringify(upstreamError.body)).not.toContain('127.0.0.1');
  });

  it('revalida la sesión en cada petición del proxy: tras logout el token deja de servir', async () => {
    const viewer = await loginAgent(ctx.app, 'user@test.local');
    const auth = { Authorization: `Bearer ${viewer.body.accessToken as string}` };
    const ticket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelOneId}/playback`)
      .set(auth)
      .expect(200);
    const proxyUrl = new URL(ticket.body.proxyUrl as string);
    await request(ctx.app.getHttpServer()).get(`${proxyUrl.pathname}${proxyUrl.search}`).expect(200);

    await viewer.agent
      .post(`${API}/auth/logout`)
      .set('X-CSRF-Token', viewer.body.csrfToken as string)
      .expect(200);

    const afterLogout = await request(ctx.app.getHttpServer())
      .get(`${proxyUrl.pathname}${proxyUrl.search}`)
      .expect(403);
    expect(afterLogout.body.code).toBe('STREAM_TOKEN_INVALID');

    // La sesión única se cerró; dejamos una sesión nueva para el resto de pruebas.
    const relogin = await loginAgent(ctx.app, 'user@test.local');
    userAuth = { Authorization: `Bearer ${relogin.body.accessToken as string}` };
  });

  it('un canal sin ofertas activas devuelve CHANNEL_UNAVAILABLE y el ticket caducado se rechaza', async () => {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const adminAuth = { Authorization: `Bearer ${admin.body.accessToken as string}` };

    // Si todas las ofertas habilitadas están marcadas como caídas, no se emite ticket.
    await channelModel.updateMany(
      { _id: channelOneId, 'offers.sourceId': { $exists: true } },
      { $set: { 'offers.$.healthy': false } },
    );
    const allDown = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelOneId}/playback`)
      .set(userAuth)
      .expect(409);
    expect(allDown.body.code).toBe('CHANNEL_UNAVAILABLE');
    await channelModel.updateMany(
      { _id: channelOneId, 'offers.sourceId': { $exists: true } },
      { $set: { 'offers.$.healthy': null } },
    );

    const liveTicket = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelOneId}/playback`)
      .set(userAuth)
      .expect(200);
    const liveProxy = new URL(liveTicket.body.proxyUrl as string);
    await request(ctx.app.getHttpServer()).get(`${liveProxy.pathname}${liveProxy.search}`).expect(200);

    await admin.agent.patch(`${API}/admin/sources/${sourceId}`).set(adminAuth).send({ enabled: false }).expect(200);
    const unavailable = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channelOneId}/playback`)
      .set(userAuth)
      .expect(404);
    expect(unavailable.body.code).toBe('CHANNEL_UNAVAILABLE');

    const afterDisable = await request(ctx.app.getHttpServer())
      .get(`${liveProxy.pathname}${liveProxy.search}`)
      .expect(403);
    expect(afterDisable.body.code).toBe('STREAM_TOKEN_INVALID');

    const expired = ctx.app.get(ProxyTokenService).createToken({
      url: `http://127.0.0.1:${upstreamPort}/header-check.m3u8`,
      headers: { 'user-agent': 'CustomAgent', referer: 'https://ref.example/' },
      userId: 'u',
      sessionId: 's',
      ttlSeconds: -10,
    });
    const rejected = await request(ctx.app.getHttpServer())
      .get(`${API}/proxy/stream?t=${encodeURIComponent(expired.token)}`)
      .expect(403);
    expect(rejected.body.code).toBe('STREAM_TOKEN_INVALID');
  });
});
