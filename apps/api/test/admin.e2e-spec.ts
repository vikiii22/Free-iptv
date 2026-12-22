import { createServer, type Server } from 'node:http';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Channel } from '../src/channels/schemas/channel.schema.js';
import { API, closeTestApp, createActiveUser, createTestApp, loginAgent, type TestContext } from './app-helper.js';

describe('Panel admin: RBAC, usuarios, planes, mantenimiento, dashboard, apariencia, auditoría e impersonación (e2e)', () => {
  let ctx: TestContext;
  let upstream: Server;
  let adminAgent: ReturnType<typeof request.agent>;
  let adminAuth: Record<string, string>;
  let supportAuth: Record<string, string>;
  let normalAuth: Record<string, string>;
  let planAuth: Record<string, string>;
  let adminId: string;
  let supportId: string;
  let normalId: string;
  let planUserId: string;
  let channel1Id: string;
  let channel2Id: string;
  let movieId: string;
  let planId: string;

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const base = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;
      if (req.url === '/list.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end(
          `#EXTM3U\n` +
            `#EXTINF:-1 tvg-id="c1" group-title="General",Canal Uno\n${base}/c1.m3u8\n` +
            `#EXTINF:-1 tvg-id="c2" group-title="General",Canal Dos\n${base}/c2.m3u8\n` +
            `#EXTINF:-1 tvg-rating="+12" group-title="Películas",Peli Admin (2020)\n${base}/movie.mp4\n`,
        );
        return;
      }
      if (req.url === '/c1.m3u8' || req.url === '/c2.m3u8') {
        res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
        res.end('#EXTM3U\n#EXT-X-ENDLIST\n');
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const port = (upstream.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    ctx = await createTestApp('josetev_admin_test');
    const channelModel = ctx.app.get<Model<Channel>>(getModelToken(Channel.name));
    await channelModel.init();
    const admin = await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 50 });
    const support = await createActiveUser(ctx, { email: 'support@test.local', username: 'support', role: 'support', maxDevices: 50 });
    const normal = await createActiveUser(ctx, { email: 'normal@test.local', username: 'normal' });
    const planUser = await createActiveUser(ctx, { email: 'plan@test.local', username: 'planuser' });
    adminId = String(admin._id);
    supportId = String(support._id);
    normalId = String(normal._id);
    planUserId = String(planUser._id);

    const adminLogin = await loginAgent(ctx.app, 'admin@test.local');
    adminAgent = adminLogin.agent;
    adminAuth = { Authorization: `Bearer ${adminLogin.body.accessToken as string}` };
    supportAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'support@test.local')).body.accessToken as string}` };
    normalAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'normal@test.local')).body.accessToken as string}` };
    planAuth = { Authorization: `Bearer ${(await loginAgent(ctx.app, 'plan@test.local')).body.accessToken as string}` };

    const source = await adminAgent
      .post(`${API}/admin/sources`)
      .set(adminAuth)
      .send({ name: 'Admin Source', url: `${base}/list.m3u8` })
      .expect(201);
    await adminAgent.post(`${API}/admin/sources/${source.body.id as string}/sync`).set(adminAuth).expect(200);
    const channels = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(normalAuth).expect(200);
    channel1Id = channels.body.items.find((c: { tvgId: string }) => c.tvgId === 'c1').id;
    channel2Id = channels.body.items.find((c: { tvgId: string }) => c.tvgId === 'c2').id;
    const vod = await request(ctx.app.getHttpServer()).get(`${API}/vod`).set(normalAuth).expect(200);
    movieId = vod.body.items.find((m: { title: string }) => m.title === 'Peli Admin').id;
  });

  afterAll(async () => {
    await closeTestApp(ctx);
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('gestiona usuarios con RBAC, protección del último admin, reset, verificación, revocación y borrado', async () => {
    await request(ctx.app.getHttpServer()).get(`${API}/admin/users`).set(normalAuth).expect(403);
    const denied = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users`)
      .set(supportAuth)
      .send({ email: 'x@test.local', username: 'xuser', password: 'Password1', role: 'admin' })
      .expect(403);
    expect(denied.body.code).toBe('FORBIDDEN');

    const created = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users`)
      .set(supportAuth)
      .send({ email: 'editor@test.local', username: 'editor', password: 'Password1', maxDevices: 2, mustChangePassword: true })
      .expect(201);
    expect(created.body).toMatchObject({ email: 'editor@test.local', role: 'user', status: 'active', maxDevices: 2, flagFfmpeg: false });
    expect(JSON.stringify(created.body)).not.toContain('passwordHash');
    const editorId = created.body.id as string;
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users`)
      .set(supportAuth)
      .send({ email: 'ffmpeg@test.local', username: 'ffmpeg', password: 'Password1', flagFfmpeg: true })
      .expect(403);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users`)
      .set(adminAuth)
      .send({ email: 'editor@test.local', username: 'otro', password: 'Password1' })
      .expect(409);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users`)
      .set(adminAuth)
      .send({ email: 'otro@test.local', username: 'otro', password: 'short' })
      .expect(400);

    const list = await request(ctx.app.getHttpServer())
      .get(`${API}/admin/users?search=editor&role=user&page=1&limit=10`)
      .set(supportAuth)
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({ id: editorId, email: 'editor@test.local', activeSessionsCount: 0 });

    const detail = await request(ctx.app.getHttpServer()).get(`${API}/admin/users/${normalId}`).set(supportAuth).expect(200);
    expect(detail.body).toMatchObject({ id: normalId });
    expect(detail.body.sessions.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(detail.body.history)).toBe(true);
    expect(detail.body.favorites).toEqual({ channels: [], media: [] });

    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${adminId}`)
      .set(supportAuth)
      .send({ maxDevices: 2 })
      .expect(403);

    const updated = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${editorId}`)
      .set(adminAuth)
      .send({ status: 'suspended', maxDevices: 5 })
      .expect(200);
    expect(updated.body).toMatchObject({ status: 'suspended', maxDevices: 5, flagFfmpeg: false });
    const supportFfmpeg = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${editorId}`)
      .set(supportAuth)
      .send({ flagFfmpeg: true })
      .expect(403);
    expect(supportFfmpeg.body.code).toBe('FORBIDDEN');
    const ffmpegUpdated = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${editorId}`)
      .set(adminAuth)
      .send({ flagFfmpeg: true })
      .expect(200);
    expect(ffmpegUpdated.body.flagFfmpeg).toBe(true);

    await request(ctx.app.getHttpServer()).post(`${API}/admin/users/${editorId}/verify-email`).set(supportAuth).expect(200);
    const forced = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users/${editorId}/force-password-change`)
      .set(supportAuth)
      .expect(200);
    expect(forced.body.mustChangePassword).toBe(true);

    const reset = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users/${editorId}/reset-password`)
      .set(supportAuth)
      .expect(200);
    expect(reset.body.ok).toBe(true);
    expect(reset.body.devResetUrl).toContain('/reset-password?token=');

    // Revocar sesiones del usuario normal invalida su access token en la siguiente petición.
    const extraLogin = await createActiveUser(ctx, { email: 'temp@test.local', username: 'temp' });
    await loginAgent(ctx.app, 'temp@test.local');
    const revoked = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/users/${String(extraLogin._id)}/revoke-sessions`)
      .set(supportAuth)
      .expect(200);
    expect(revoked.body.revoked).toBe(1);
    await request(ctx.app.getHttpServer()).delete(`${API}/admin/users/${editorId}`).set(supportAuth).expect(200);
    await request(ctx.app.getHttpServer()).get(`${API}/admin/users/${editorId}`).set(supportAuth).expect(404);

    // El último admin activo no puede degradarse ni eliminarse a sí mismo.
    const lastAdminDemote = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${adminId}`)
      .set(adminAuth)
      .send({ role: 'user' })
      .expect(409);
    expect(lastAdminDemote.body.code).toBe('LAST_ADMIN');
    const lastAdminDelete = await request(ctx.app.getHttpServer())
      .delete(`${API}/admin/users/${adminId}`)
      .set(adminAuth)
      .expect(409);
    expect(lastAdminDelete.body.code).toBe('LAST_ADMIN');
    const supportEscalate = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${String(extraLogin._id)}`)
      .set(supportAuth)
      .send({ role: 'admin' })
      .expect(403);
    expect(supportEscalate.body.code).toBe('FORBIDDEN');
  });

  it('aplica planes: acceso a canales y límite de dispositivos; CRUD solo admin', async () => {
    // Categorías admin
    const category = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/categories`)
      .set(supportAuth)
      .send({ type: 'live', name: 'Categoría Admin' })
      .expect(201);
    expect(category.body).toMatchObject({ type: 'live', slug: 'categoria-admin' });
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/categories`)
      .set(adminAuth)
      .send({ type: 'live', name: 'Categoría Admin' })
      .expect(409);
    const renamed = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/categories/${category.body.id as string}`)
      .set(adminAuth)
      .send({ name: 'Categoría Renombrada', sort: 3 })
      .expect(200);
    expect(renamed.body).toMatchObject({ name: 'Categoría Renombrada', slug: 'categoria-renombrada', sort: 3 });
    await request(ctx.app.getHttpServer()).delete(`${API}/admin/categories/${category.body.id as string}`).set(adminAuth).expect(200);

    // Planes
    await request(ctx.app.getHttpServer()).get(`${API}/admin/plans`).set(normalAuth).expect(403);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/plans`)
      .set(supportAuth)
      .send({ name: 'Soporte no puede', channelIds: [channel1Id] })
      .expect(403);
    const plan = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/plans`)
      .set(adminAuth)
      .send({ name: 'Básico', maxDevices: 1, allowCatchup: false, channelIds: [channel1Id] })
      .expect(201);
    planId = plan.body.id as string;
    expect(plan.body).toMatchObject({ name: 'Básico', maxDevices: 1, allowCatchup: false, channelIds: [channel1Id] });
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/plans`)
      .set(adminAuth)
      .send({ name: 'Plan malo', channelIds: ['no-existe'] })
      .expect(400);

    const assigned = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${planUserId}`)
      .set(adminAuth)
      .send({ planId })
      .expect(200);
    expect(assigned.body.planId).toBe(planId);

    const allowed = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(planAuth).expect(200);
    expect(allowed.body.items.map((c: { id: string }) => c.id)).toEqual([channel1Id]);
    const blocked = await request(ctx.app.getHttpServer())
      .post(`${API}/channels/${channel2Id}/playback`)
      .set(planAuth)
      .send({})
      .expect(404);
    expect(blocked.body.code).toBe('CHANNEL_UNAVAILABLE');
    await request(ctx.app.getHttpServer()).get(`${API}/channels/${channel2Id}/favorite`).set(planAuth).expect(404);
    const secondLogin = await request(ctx.app.getHttpServer())
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'plan@test.local', password: 'Password1' })
      .expect(200);
    expect(secondLogin.body.accessToken).toBeTruthy();
    const replacedPlanSession = await request(ctx.app.getHttpServer())
      .get(`${API}/channels`)
      .set(planAuth)
      .expect(401);
    expect(replacedPlanSession.body.code).toBe('SESSION_REVOKED');
    planAuth = { Authorization: `Bearer ${secondLogin.body.accessToken as string}` };

    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/users/${planUserId}`)
      .set(adminAuth)
      .send({ planId: null })
      .expect(200);
    const restored = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(planAuth).expect(200);
    expect(restored.body.items).toHaveLength(2);
    const updatedPlan = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/plans/${planId}`)
      .set(adminAuth)
      .send({ name: 'Básico Plus', maxDevices: 2 })
      .expect(200);
    expect(updatedPlan.body).toMatchObject({ name: 'Básico Plus', maxDevices: 2 });
    await request(ctx.app.getHttpServer()).delete(`${API}/admin/plans/${planId}`).set(adminAuth).expect(200);
    await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(planAuth).expect(200);
  });

  it('edita VOD desde admin y expone auditoría y outbox', async () => {
    const detail = await request(ctx.app.getHttpServer()).get(`${API}/admin/vod/${movieId}`).set(supportAuth).expect(200);
    expect(detail.body).toMatchObject({ id: movieId, title: 'Peli Admin', isVisible: true });
    const patched = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/vod/${movieId}`)
      .set(supportAuth)
      .send({ title: 'Peli Admin Editada', overview: 'Nueva sinopsis', isVisible: false, genres: ['Drama'], cast: ['Actor A'] })
      .expect(200);
    expect(patched.body).toMatchObject({ title: 'Peli Admin Editada', overview: 'Nueva sinopsis', isVisible: false, genres: ['Drama'] });
    await request(ctx.app.getHttpServer()).get(`${API}/vod/${movieId}`).set(normalAuth).expect(404);
    const hidden = await request(ctx.app.getHttpServer()).get(`${API}/admin/vod?visible=false`).set(adminAuth).expect(200);
    expect(hidden.body.items.some((item: { id: string }) => item.id === movieId)).toBe(true);
    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/vod/${movieId}`)
      .set(adminAuth)
      .send({ title: 'Peli Admin', isVisible: true, genres: ['Películas'], cast: [] })
      .expect(200);
    await request(ctx.app.getHttpServer()).get(`${API}/vod/${movieId}`).set(normalAuth).expect(200);

    const audit = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=user.create&limit=10`).set(supportAuth).expect(200);
    expect(audit.body.items.some((item: { action: string }) => item.action === 'user.create')).toBe(true);
    expect(audit.body.items[0]).not.toHaveProperty('passwordHash');
    await request(ctx.app.getHttpServer()).get(`${API}/admin/audit`).set(normalAuth).expect(403);
    const auditVod = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=vod.update`).set(adminAuth).expect(200);
    expect(auditVod.body.total).toBeGreaterThanOrEqual(1);

    const outbox = await request(ctx.app.getHttpServer()).get(`${API}/admin/outbox?limit=10`).set(supportAuth).expect(200);
    expect(outbox.body.items.some((item: { template: string }) => item.template === 'reset-password')).toBe(true);
    await request(ctx.app.getHttpServer()).get(`${API}/admin/outbox`).set(normalAuth).expect(403);
  });

  it('configura SMTP/classification, sube assets de apariencia y sirve /uploads', async () => {
    const smtpDenied = await request(ctx.app.getHttpServer())
      .put(`${API}/admin/settings/smtp`)
      .set(supportAuth)
      .send({ host: '', port: 587, secure: false, user: '', from: 'JoseteV <no-reply@test.local>' })
      .expect(403);
    expect(smtpDenied.body.code).toBe('FORBIDDEN');
    const smtp = await request(ctx.app.getHttpServer())
      .put(`${API}/admin/settings/smtp`)
      .set(adminAuth)
      .send({ host: '', port: 587, secure: false, user: '', from: 'JoseteV <no-reply@test.local>' })
      .expect(200);
    expect(smtp.body.settings.smtp).toMatchObject({ host: '', port: 587, secure: false, from: 'JoseteV <no-reply@test.local>' });
    expect(JSON.stringify(smtp.body)).not.toContain('passwordEncrypted');
    const mailTest = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/settings/smtp/test`)
      .set(adminAuth)
      .send({ to: 'test@example.com' })
      .expect(200);
    expect(mailTest.body).toMatchObject({ ok: true, status: 'logged' });
    const outbox = await request(ctx.app.getHttpServer()).get(`${API}/admin/outbox`).set(adminAuth).expect(200);
    expect(outbox.body.items.some((item: { template: string }) => item.template === 'test-email')).toBe(true);

    const settings = await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/settings`)
      .set(adminAuth)
      .send({ classification: { vodGroups: ['peliculas', 'customvod'] } })
      .expect(200);
    expect(settings.body.settings.classification.vodGroups).toEqual(['peliculas', 'customvod']);
    expect(settings.body.settings.classification.seriesGroups.length).toBeGreaterThan(0);
    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/settings`)
      .set(supportAuth)
      .send({ classification: { vodGroups: ['x'] } })
      .expect(403);

    const asset = await request(ctx.app.getHttpServer())
      .post(`${API}/admin/appearance/assets`)
      .set(supportAuth)
      .field('kind', 'logo')
      .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>', 'utf8'), {
        filename: 'logo.svg',
        contentType: 'image/svg+xml',
      })
      .expect(201);
    expect(asset.body.url).toMatch(/^\/uploads\/brand\/logo-\d+\.svg$/);
    const served = await request(ctx.app.getHttpServer())
      .get(asset.body.url as string)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((served.body as Buffer).toString('utf8')).toContain('<svg');
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/appearance/assets`)
      .set(adminAuth)
      .field('kind', 'logo')
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>', 'utf8'), { filename: 'bad.svg', contentType: 'image/svg+xml' })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/appearance/assets`)
      .set(adminAuth)
      .field('kind', 'logo')
      .attach('file', Buffer.from('hello', 'utf8'), { filename: 'note.txt', contentType: 'text/plain' })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .post(`${API}/admin/appearance/assets`)
      .set(adminAuth)
      .field('kind', 'otro')
      .attach('file', Buffer.from('<svg/>', 'utf8'), { filename: 'logo.svg', contentType: 'image/svg+xml' })
      .expect(400);
  });

  it('dashboard con heartbeat de directo y mantenimiento efectivo', async () => {
    const badge = await request(ctx.app.getHttpServer())
      .post(`${API}/playback/live-heartbeat`)
      .set(normalAuth)
      .send({ channelId: channel1Id })
      .expect(200);
    expect(badge.body.ok).toBe(true);
    const dashboard = await request(ctx.app.getHttpServer()).get(`${API}/admin/dashboard`).set(supportAuth).expect(200);
    expect(dashboard.body.totals).toMatchObject({ users: expect.any(Number), channels: 2, media: expect.any(Number), sources: 1 });
    expect(dashboard.body.activeUsersNow).toBeGreaterThanOrEqual(1);
    expect(dashboard.body.activeLiveStreams).toBeGreaterThanOrEqual(1);
    expect(dashboard.body.topChannels7d[0]).toMatchObject({ id: channel1Id, name: 'Canal Uno', views: expect.any(Number) });
    expect(Array.isArray(dashboard.body.recentErrors)).toBe(true);
    await request(ctx.app.getHttpServer()).get(`${API}/admin/dashboard`).set(normalAuth).expect(403);
    await request(ctx.app.getHttpServer())
      .post(`${API}/playback/live-heartbeat`)
      .set(normalAuth)
      .send({ channelId: 'no-existe' })
      .expect(404);

    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/settings`)
      .set(adminAuth)
      .send({ maintenance: { enabled: true, message: 'Volvemos en 5 minutos' } })
      .expect(200);
    const blocked = await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(normalAuth).expect(503);
    expect(blocked.body.code).toBe('MAINTENANCE');
    expect(blocked.body.message).toBe('Volvemos en 5 minutos');
    await request(ctx.app.getHttpServer()).post(`${API}/vod/${movieId}/playback`).set(normalAuth).send({}).expect(503);
    const bootstrap = await request(ctx.app.getHttpServer()).get(`${API}/public/bootstrap`).expect(200);
    expect(bootstrap.body.maintenance).toMatchObject({ enabled: true, message: 'Volvemos en 5 minutos' });
    await request(ctx.app.getHttpServer()).get(`${API}/admin/dashboard`).set(adminAuth).expect(200);
    await request(ctx.app.getHttpServer()).get(`${API}/admin/dashboard`).set(supportAuth).expect(503);

    await request(ctx.app.getHttpServer())
      .patch(`${API}/admin/settings`)
      .set(adminAuth)
      .send({ maintenance: { enabled: false, message: '' } })
      .expect(200);
    await request(ctx.app.getHttpServer()).get(`${API}/channels`).set(normalAuth).expect(200);
  });

  it('impersonación con banner/stop restaura la sesión admin y deja auditoría', async () => {
    await request(ctx.app.getHttpServer())
      .post(`${API}/auth/impersonate`)
      .set(supportAuth)
      .send({ userId: normalId })
      .expect(403);
    const self = await adminAgent
      .post(`${API}/auth/impersonate`)
      .set(adminAuth)
      .send({ userId: adminId });
    expect(self.status).toBe(400);
    expect(self.body.code).toBe('CANNOT_IMPERSONATE_SELF');

    const impersonated = await adminAgent.post(`${API}/auth/impersonate`).set(adminAuth).send({ userId: normalId }).expect(200);
    expect(impersonated.body.user).toMatchObject({ id: normalId, email: 'normal@test.local' });
    expect(impersonated.body.impersonatedBy).toBe(adminId);
    expect(impersonated.body.refreshToken).toBeUndefined();
    const spoofToken = impersonated.body.accessToken as string;
    const csrf = impersonated.body.csrfToken as string;
    const me = await request(ctx.app.getHttpServer())
      .get(`${API}/auth/me`)
      .set({ Authorization: `Bearer ${spoofToken}` })
      .expect(200);
    expect(me.body).toMatchObject({ id: normalId, impersonatedBy: adminId });
    const spoofChannels = await request(ctx.app.getHttpServer())
      .get(`${API}/channels`)
      .set({ Authorization: `Bearer ${spoofToken}` })
      .expect(200);
    expect(spoofChannels.body.items).toHaveLength(2);
    await request(ctx.app.getHttpServer())
      .get(`${API}/admin/dashboard`)
      .set({ Authorization: `Bearer ${spoofToken}` })
      .expect(403);

    const stopped = await adminAgent
      .post(`${API}/auth/stop-impersonation`)
      .set('X-CSRF-Token', csrf)
      .send({})
      .expect(200);
    expect(stopped.body.user).toMatchObject({ id: adminId, email: 'admin@test.local' });
    expect(stopped.body.impersonatedBy).toBeNull();
    const adminToken = stopped.body.accessToken as string;
    await request(ctx.app.getHttpServer()).get(`${API}/admin/dashboard`).set({ Authorization: `Bearer ${adminToken}` }).expect(200);
    await request(ctx.app.getHttpServer()).get(`${API}/auth/me`).set({ Authorization: `Bearer ${spoofToken}` }).expect(401);

    const audit = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=user.impersonate`).set(adminAuth).expect(200);
    expect(audit.body.total).toBeGreaterThanOrEqual(1);
    const stopAudit = await request(ctx.app.getHttpServer()).get(`${API}/admin/audit?action=user.stop_impersonate`).set(adminAuth).expect(200);
    expect(stopAudit.body.total).toBeGreaterThanOrEqual(1);
  });
});
