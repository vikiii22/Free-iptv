import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import request from 'supertest';
import { EmailOutbox } from '../src/mail/email-outbox.schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import {
  API,
  closeTestApp,
  createActiveUser,
  createTestApp,
  loginAgent,
  type TestContext,
} from './app-helper.js';

describe('Registration modes & password recovery (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp('josetev_modes_test');
    await createActiveUser(ctx, { email: 'admin@test.local', username: 'admin', role: 'admin', maxDevices: 20 });
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  async function setRegistrationMode(mode: 'open' | 'invite' | 'approval'): Promise<void> {
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    await admin.agent
      .patch(`${API}/admin/settings`)
      .set('Authorization', `Bearer ${admin.body.accessToken as string}`)
      .send({ registrationMode: mode })
      .expect(200);
  }

  it('modo invitación: obligatorio, de un solo uso, caducado y sin consumo en registro fallido', async () => {
    await setRegistrationMode('invite');
    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const client = request(ctx.app.getHttpServer());

    const missing = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite1@test.local', username: 'invite1', password: 'Password1' })
      .expect(400);
    expect(missing.body.code).toBe('INVITE_REQUIRED');

    const unknown = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite1@test.local', username: 'invite1', password: 'Password1', inviteCode: 'NOEXISTE' })
      .expect(400);
    expect(unknown.body.code).toBe('INVITE_INVALID');

    const created = await admin.agent
      .post(`${API}/admin/invites`)
      .set('Authorization', `Bearer ${admin.body.accessToken as string}`)
      .send({ code: 'UNAVEZ', maxUses: 1, note: 'Un solo uso' })
      .expect(201);
    expect(created.body).toMatchObject({ code: 'UNAVEZ', maxUses: 1, usedCount: 0, active: true });

    const first = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite1@test.local', username: 'invite1', password: 'Password1', inviteCode: 'unavez' })
      .expect(201);
    expect(first.body.user.status).toBe('pending_verification');
    const token = new URL(first.body.devVerificationUrl as string).searchParams.get('token');
    await client.post(`${API}/auth/verify-email`).send({ token }).expect(200);

    const second = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite2@test.local', username: 'invite2', password: 'Password1', inviteCode: 'UNAVEZ' })
      .expect(400);
    expect(second.body.code).toBe('INVITE_INVALID');

    const expired = await admin.agent
      .post(`${API}/admin/invites`)
      .set('Authorization', `Bearer ${admin.body.accessToken as string}`)
      .send({ code: 'CADUCADO', maxUses: 5, expiresAt: '2020-01-01T00:00:00.000Z' })
      .expect(201);
    expect(expired.body.active).toBe(true);
    const useExpired = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite3@test.local', username: 'invite3', password: 'Password1', inviteCode: 'CADUCADO' })
      .expect(400);
    expect(useExpired.body.code).toBe('INVITE_INVALID');

    // Un registro que falla por email duplicado no consume el uso.
    const twoUses = await admin.agent
      .post(`${API}/admin/invites`)
      .set('Authorization', `Bearer ${admin.body.accessToken as string}`)
      .send({ code: 'DOSUSOS', maxUses: 2 })
      .expect(201);
    const failed = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite1@test.local', username: 'otro', password: 'Password1', inviteCode: 'DOSUSOS' })
      .expect(409);
    expect(failed.body.code).toBe('EMAIL_TAKEN');
    const stillAvailable = await ctx.models.InviteCode.findById(twoUses.body.id).lean();
    expect(stillAvailable?.usedCount).toBe(0);
    const retry = await client
      .post(`${API}/auth/register`)
      .send({ email: 'invite4@test.local', username: 'invite4', password: 'Password1', inviteCode: 'DOSUSOS' })
      .expect(201);
    expect(retry.body.user.inviteCodeId).toBeUndefined();
    const afterRetry = await ctx.models.InviteCode.findById(twoUses.body.id).lean();
    expect(afterRetry?.usedCount).toBe(1);
  });

  it('modo aprobación: el usuario verificado queda pendiente hasta que un admin lo apruebe', async () => {
    await setRegistrationMode('approval');
    const client = request(ctx.app.getHttpServer());
    const reg = await client
      .post(`${API}/auth/register`)
      .send({ email: 'approval@test.local', username: 'approval', password: 'Password1' })
      .expect(201);
    expect(reg.body.user.status).toBe('pending_verification');
    const token = new URL(reg.body.devVerificationUrl as string).searchParams.get('token');
    const verified = await client.post(`${API}/auth/verify-email`).send({ token }).expect(200);
    expect(verified.body).toEqual({ verified: true, status: 'pending_approval' });
    const login = await client
      .post(`${API}/auth/login`)
      .send({ identifier: 'approval@test.local', password: 'Password1' })
      .expect(403);
    expect(login.body.code).toBe('ACCOUNT_PENDING_APPROVAL');

    const admin = await loginAgent(ctx.app, 'admin@test.local');
    const auth = { Authorization: `Bearer ${admin.body.accessToken as string}` };
    const approved = await admin.agent
      .post(`${API}/admin/users/${reg.body.user.id as string}/approve`)
      .set(auth)
      .expect(200);
    expect(approved.body).toMatchObject({ status: 'active', emailVerified: true });
    const again = await admin.agent
      .post(`${API}/admin/users/${reg.body.user.id as string}/approve`)
      .set(auth)
      .expect(409);
    expect(again.body.code).toBe('USER_NOT_PENDING');
    await client
      .post(`${API}/auth/login`)
      .send({ identifier: 'approval@test.local', password: 'Password1' })
      .expect(200);
  });

  it('olvidé mi contraseña: respuesta genérica, enlace dev de un solo uso y revocación de sesiones', async () => {
    await setRegistrationMode('open');
    const bootstrap = request(ctx.app.getHttpServer());
    const reg = await bootstrap
      .post(`${API}/auth/register`)
      .send({ email: 'recover@test.local', username: 'recover', password: 'Password1' })
      .expect(201);
    const verifyToken = new URL(reg.body.devVerificationUrl as string).searchParams.get('token');
    await bootstrap.post(`${API}/auth/verify-email`).send({ token: verifyToken }).expect(200);

    const { body: oldLogin } = await loginAgent(ctx.app, 'recover@test.local');
    expect(oldLogin.accessToken).toBeTruthy();

    const missing = await bootstrap
      .post(`${API}/auth/forgot-password`)
      .send({ email: 'nadie@test.local' })
      .expect(200);
    expect(missing.body).toEqual({ ok: true });

    const forgot = await bootstrap
      .post(`${API}/auth/forgot-password`)
      .send({ email: 'RECOVER@test.local' })
      .expect(200);
    expect(forgot.body.ok).toBe(true);
    const resetToken = new URL(forgot.body.devResetUrl as string).searchParams.get('token');
    expect(resetToken).toBeTruthy();
    const outboxModel = ctx.app.get<Model<EmailOutbox>>(getModelToken(EmailOutbox.name));
    const outbox = await outboxModel
      .findOne({ template: 'reset-password', to: 'recover@test.local' })
      .lean();
    expect(outbox?.template).toBe('reset-password');

    const unknownToken = await bootstrap
      .post(`${API}/auth/reset-password`)
      .send({ token: 'x'.repeat(32), password: 'NewPassword2' })
      .expect(400);
    expect(unknownToken.body.code).toBe('RESET_TOKEN_INVALID');

    await bootstrap
      .post(`${API}/auth/reset-password`)
      .send({ token: resetToken, password: 'NewPassword2' })
      .expect(200);

    const reuse = await bootstrap
      .post(`${API}/auth/reset-password`)
      .send({ token: resetToken, password: 'AnotherPassword3' })
      .expect(400);
    expect(reuse.body.code).toBe('RESET_TOKEN_INVALID');

    const meWithOldToken = await bootstrap
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${oldLogin.accessToken as string}`)
      .expect(401);
    expect(meWithOldToken.body.code).toBe('SESSION_REVOKED');

    const oldPassword = await bootstrap
      .post(`${API}/auth/login`)
      .send({ identifier: 'recover@test.local', password: 'Password1' })
      .expect(401);
    expect(oldPassword.body.code).toBe('INVALID_CREDENTIALS');
    await bootstrap
      .post(`${API}/auth/login`)
      .send({ identifier: 'recover@test.local', password: 'NewPassword2' })
      .expect(200);
  });

  it('reenviar verificación no revela cuentas y conserva el enlace previo si el correo falla', async () => {
    await setRegistrationMode('open');
    const client = request(ctx.app.getHttpServer());

    const unknown = await client
      .post(`${API}/auth/resend-verification`)
      .send({ identifier: 'no-existe@test.local' })
      .expect(200);
    expect(unknown.body).toEqual({ ok: true });

    const reg = await client
      .post(`${API}/auth/register`)
      .send({ email: 'resend@test.local', username: 'resend', password: 'Password1' })
      .expect(201);
    const originalToken = new URL(reg.body.devVerificationUrl as string).searchParams.get('token');
    expect(originalToken).toBeTruthy();

    const settings = ctx.app.get(SettingsService);
    await settings.updateGlobal({
      smtp: { host: '127.0.0.1', port: 1, secure: false, from: 'JoseteV <test@local>' },
    });
    const failedSend = await client
      .post(`${API}/auth/resend-verification`)
      .send({ identifier: 'resend@test.local' })
      .expect(502);
    expect(failedSend.body.code).toBe('MAIL_SEND_FAILED');

    await settings.updateGlobal({ smtp: { host: '', port: 587 } });
    const stillValid = await client
      .post(`${API}/auth/verify-email`)
      .send({ token: originalToken })
      .expect(200);
    expect(stillValid.body).toEqual({ verified: true, status: 'active' });
  });
});
