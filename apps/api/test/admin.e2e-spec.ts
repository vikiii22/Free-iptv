import request from 'supertest';
import {
  API,
  closeTestApp,
  createActiveUser,
  createTestApp,
  loginAgent,
  type TestContext,
} from './app-helper.js';

describe('Admin settings, appearance, invites & RBAC (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp('josetev_admin_test');
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin' });
    await createActiveUser(ctx, { email: 'support@test.local', username: 'support', role: 'support' });
    await createActiveUser(ctx, { email: 'normal@test.local', username: 'normal', role: 'user' });
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  it('RBAC: usuario normal 403; soporte solo lectura; admin escribe', async () => {
    const normal = await loginAgent(ctx.app, 'normal@test.local');
    const support = await loginAgent(ctx.app, 'support@test.local');
    const admin = await loginAgent(ctx.app, 'admin@test.local');

    const normalGet = await request(ctx.app.getHttpServer())
      .get(`${API}/admin/settings`)
      .set('Authorization', `Bearer ${normal.body.accessToken as string}`)
      .expect(403);
    expect(normalGet.body.code).toBe('FORBIDDEN');

    await support.agent
      .get(`${API}/admin/settings`)
      .set('Authorization', `Bearer ${support.body.accessToken as string}`)
      .expect(200);

    const supportWrites = [
      support.agent
        .patch(`${API}/admin/settings`)
        .set('Authorization', `Bearer ${support.body.accessToken as string}`)
        .send({ registrationMode: 'invite' }),
      support.agent
        .put(`${API}/admin/appearance`)
        .set('Authorization', `Bearer ${support.body.accessToken as string}`)
        .send({ override: { brand: { name: 'Hack' } } }),
      support.agent
        .post(`${API}/admin/invites`)
        .set('Authorization', `Bearer ${support.body.accessToken as string}`)
        .send({ maxUses: 1 }),
    ];
    const results = await Promise.all(supportWrites);
    for (const result of results) {
      expect(result.status).toBe(403);
      expect(result.body.code).toBe('FORBIDDEN');
    }

    const adminGet = await admin.agent
      .get(`${API}/admin/settings`)
      .set('Authorization', `Bearer ${admin.body.accessToken as string}`)
      .expect(200);
    expect(adminGet.body.settings.registrationMode).toBe('open');
  });

  it('ajustes globales: PATCH aplica en bootstrap y no filtra secretos', async () => {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const auth = { Authorization: `Bearer ${admin.body.accessToken as string}` };

    const before = await admin.agent.get(`${API}/admin/settings`).set(auth).expect(200);
    const serialized = JSON.stringify(before.body);
    expect(serialized).not.toContain('apiKeyEncrypted');
    expect(serialized).not.toContain('passwordEncrypted');
    expect(before.body.settings.tmdb.hasTmdbKey).toBe(false);
    expect(before.body.settings.smtp.hasPassword).toBe(false);

    const patched = await admin.agent
      .patch(`${API}/admin/settings`)
      .set(auth)
      .send({ registrationMode: 'approval', defaultMaxDevices: 4 })
      .expect(200);
    expect(patched.body.settings).toMatchObject({ registrationMode: 'approval', defaultMaxDevices: 4 });

    const bootstrap = await request(ctx.app.getHttpServer()).get(`${API}/public/bootstrap`).expect(200);
    expect(bootstrap.body.registration).toEqual({
      mode: 'approval',
      requiresEmailVerification: true,
      requiresInvite: false,
      requiresApproval: true,
    });

    const invalid = await admin.agent
      .patch(`${API}/admin/settings`)
      .set(auth)
      .send({ defaultMaxDevices: 0 })
      .expect(400);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');

    const unknownField = await admin.agent
      .patch(`${API}/admin/settings`)
      .set(auth)
      .send({ notAllowed: true })
      .expect(400);
    expect(unknownField.body.code).toBe('VALIDATION_ERROR');
  });

  it('apariencia: override parcial válido, bootstrap, reset y rechazo de temas inválidos', async () => {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const auth = { Authorization: `Bearer ${admin.body.accessToken as string}` };

    const updated = await admin.agent
      .put(`${API}/admin/appearance`)
      .set(auth)
      .send({
        override: {
          brand: { name: 'JoseteV Test' },
          colorSchemes: { dark: { primary: '#5A3FF0' } },
        },
      })
      .expect(200);
    expect(updated.body.theme.brand.name).toBe('JoseteV Test');
    expect(updated.body.theme.colorSchemes.dark.primary).toBe('#5A3FF0');
    expect(updated.body.theme.colorSchemes.light.primary).toBe('#5A3FF0');

    const bootstrap = await request(ctx.app.getHttpServer()).get(`${API}/public/bootstrap`).expect(200);
    expect(bootstrap.body.app.name).toBe('JoseteV Test');
    expect(bootstrap.body.theme.colorSchemes.dark.primary).toBe('#5A3FF0');

    const appearance = await admin.agent.get(`${API}/admin/appearance`).set(auth).expect(200);
    expect(appearance.body.override).toMatchObject({ brand: { name: 'JoseteV Test' } });
    expect(appearance.body.defaults.brand.name).toBe('JoseteV');

    const invalid = await admin.agent
      .put(`${API}/admin/appearance`)
      .set(auth)
      .send({ override: { colorSchemes: { dark: { primary: '#FFFFFF' } } } })
      .expect(400);
    expect(invalid.body.code).toBe('INVALID_THEME');

    const invalidFont = await admin.agent
      .put(`${API}/admin/appearance`)
      .set(auth)
      .send({ override: { fonts: { heading: 'Comic Sans MS' } } })
      .expect(400);
    expect(invalidFont.body.code).toBe('INVALID_THEME');

    const reset = await admin.agent.delete(`${API}/admin/appearance`).set(auth).expect(200);
    expect(reset.body.theme.brand.name).toBe('JoseteV');
    expect(reset.body.theme.colorSchemes.dark.primary).toBe('#6C4DFF');

    const bootstrapAfter = await request(ctx.app.getHttpServer()).get(`${API}/public/bootstrap`).expect(200);
    expect(bootstrapAfter.body.app.name).toBe('JoseteV');
    expect(bootstrapAfter.body.theme.colorSchemes.dark.primary).toBe('#6C4DFF');
  });

  it('invitaciones: crear, listar, revocar y auditoría de mutaciones', async () => {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const auth = { Authorization: `Bearer ${admin.body.accessToken as string}` };

    const created = await admin.agent
      .post(`${API}/admin/invites`)
      .set(auth)
      .send({ maxUses: 2, note: 'Prueba' })
      .expect(201);
    expect(created.body.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(created.body).toMatchObject({ maxUses: 2, usedCount: 0, active: true, note: 'Prueba' });

    const list = await admin.agent.get(`${API}/admin/invites`).set(auth).expect(200);
    expect(list.body.items.some((item: { code: string }) => item.code === created.body.code)).toBe(true);

    const support = await loginAgent(ctx.app, 'support@test.local');
    await support.agent
      .get(`${API}/admin/invites`)
      .set('Authorization', `Bearer ${support.body.accessToken as string}`)
      .expect(200);

    await admin.agent.delete(`${API}/admin/invites/${created.body.id as string}`).set(auth).expect(200);
    const duplicateCode = await admin.agent
      .post(`${API}/admin/invites`)
      .set(auth)
      .send({ code: 'FIJO1234', maxUses: 1 })
      .expect(201);
    expect(duplicateCode.body.code).toBe('FIJO1234');
    await admin.agent
      .post(`${API}/admin/invites`)
      .set(auth)
      .send({ code: 'FIJO1234', maxUses: 1 })
      .expect(409);

    const adminUser = await ctx.models.User.findOne({ email: 'admin@test.local' }).lean();
    const adminId = String(adminUser?._id);
    const logs = await ctx.models.AuditLog.find({ actorId: adminId }).lean();
    const actions = logs.map((log) => log.action);
    expect(actions).toContain('settings.update');
    expect(actions).toContain('appearance.update');
    expect(actions).toContain('appearance.reset');
    expect(actions).toContain('invite.create');
    expect(actions).toContain('invite.revoke');
    const settingsLog = logs.find((log) => log.action === 'settings.update');
    expect(settingsLog?.changes).toMatchObject({ registrationMode: 'approval', defaultMaxDevices: 4 });
    expect(JSON.stringify(logs)).not.toContain('passwordHash');
  });
});
