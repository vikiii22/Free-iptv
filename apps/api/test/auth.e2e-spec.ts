import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Session } from '../src/auth/schemas/session.schema.js';
import { User } from '../src/auth/schemas/user.schema.js';
import { setTestEnv } from './test-env.js';

const API = '/api/v1';

describe('Auth core (e2e)', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let userModel: Model<User>;
  let sessionModel: Model<Session>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    setTestEnv(mongo.getUri('josetev_auth_test'));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await configureApp(app as NestFastifyApplication);
    await app.init();
    userModel = app.get<Model<User>>(getModelToken(User.name));
    sessionModel = app.get<Model<Session>>(getModelToken(Session.name));
    await Promise.all([userModel.init(), sessionModel.init()]);
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  async function registerVerifiedUser(
    agent: ReturnType<typeof request.agent>,
    email: string,
    username: string,
    password = 'Password1',
  ): Promise<void> {
    const reg = await agent
      .post(`${API}/auth/register`)
      .send({ email, username, password })
      .expect(201);
    const token = new URL(reg.body.devVerificationUrl as string).searchParams.get('token');
    await agent.post(`${API}/auth/verify-email`).send({ token }).expect(200);
  }

  function native(): ReturnType<typeof request> {
    return request(app.getHttpServer());
  }

  it('registro abierto → verificación → login → me', async () => {
    const agent = request.agent(app.getHttpServer());
    const reg = await agent
      .post(`${API}/auth/register`)
      .send({ email: 'Ana@Example.com', username: 'ana', password: 'Password1' })
      .expect(201);
    expect(reg.body.user).toMatchObject({
      email: 'ana@example.com',
      username: 'ana',
      role: 'user',
      status: 'pending_verification',
    });
    expect(reg.body.requiresEmailVerification).toBe(true);
    expect(reg.body.user).not.toHaveProperty('passwordHash');
    expect(reg.body.user).not.toHaveProperty('emailVerificationTokenHash');
    const token = new URL(reg.body.devVerificationUrl as string).searchParams.get('token');
    expect(token).toBeTruthy();

    const verify = await agent.post(`${API}/auth/verify-email`).send({ token }).expect(200);
    expect(verify.body).toEqual({ verified: true, status: 'active' });

    const login = await agent
      .post(`${API}/auth/login`)
      .send({ identifier: 'ANA@example.com', password: 'Password1', rememberMe: true })
      .expect(200);
    expect(login.body.accessToken).toBeTruthy();
    expect(login.body.expiresIn).toBe(900);
    expect(login.body.refreshToken).toBeUndefined();
    expect(login.body.csrfToken).toBeTruthy();
    const rawCookies = login.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies)
      ? rawCookies.join(';')
      : typeof rawCookies === 'string'
        ? rawCookies
        : '';
    expect(cookies).toContain('jv_rt=');
    expect(cookies).toContain('HttpOnly');
    expect(cookies).toContain('jv_csrf=');

    const me = await agent
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ email: 'ana@example.com', username: 'ana', role: 'user', status: 'active' });
    expect(me.body).not.toHaveProperty('passwordHash');

    const duplicateEmail = await agent
      .post(`${API}/auth/register`)
      .send({ email: 'ana@example.com', username: 'otra', password: 'Password1' })
      .expect(409);
    expect(duplicateEmail.body.code).toBe('EMAIL_TAKEN');

    const stored = await sessionModel.findOne({}).lean();
    expect(stored?.refreshTokenHash).toHaveLength(64);
    expect(JSON.stringify(stored)).not.toContain('jv_rt');
  });

  it('login inválido, no verificado y bloqueo por fuerza bruta', async () => {
    const agent = request.agent(app.getHttpServer());
    const unverified = await agent
      .post(`${API}/auth/register`)
      .send({ email: 'unverified@example.com', username: 'unverified', password: 'Password1' })
      .expect(201);
    expect(unverified.body.devVerificationUrl).toBeTruthy();

    const notVerified = await agent
      .post(`${API}/auth/login`)
      .send({ identifier: 'unverified@example.com', password: 'Password1' })
      .expect(403);
    expect(notVerified.body.code).toBe('EMAIL_NOT_VERIFIED');

    await registerVerifiedUser(agent, 'brute@example.com', 'brute');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await agent
        .post(`${API}/auth/login`)
        .send({ identifier: 'brute@example.com', password: 'WrongPassword1' })
        .expect(401);
      expect(failed.body.code).toBe('INVALID_CREDENTIALS');
    }
    const locked = await agent
      .post(`${API}/auth/login`)
      .send({ identifier: 'brute@example.com', password: 'Password1' })
      .expect(429);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    expect(locked.body.details.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('refresh web exige CSRF y rota cookies', async () => {
    const agent = request.agent(app.getHttpServer());
    await registerVerifiedUser(agent, 'web@example.com', 'webuser');
    const login = await agent
      .post(`${API}/auth/login`)
      .send({ identifier: 'web@example.com', password: 'Password1', rememberMe: true })
      .expect(200);

    const withoutCsrf = await agent.post(`${API}/auth/refresh`).expect(403);
    expect(withoutCsrf.body.code).toBe('CSRF_INVALID');

    const refreshed = await agent
      .post(`${API}/auth/refresh`)
      .set('X-CSRF-Token', login.body.csrfToken as string)
      .expect(200);
    expect(refreshed.body.accessToken).toBeTruthy();
    expect(refreshed.body.refreshToken).toBeUndefined();
    expect(refreshed.body.csrfToken).not.toBe(login.body.csrfToken);

    const me = await agent
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${refreshed.body.accessToken as string}`)
      .expect(200);
    expect(me.body.email).toBe('web@example.com');

    const logout = await agent
      .post(`${API}/auth/logout`)
      .set('X-CSRF-Token', refreshed.body.csrfToken as string)
      .expect(200);
    expect(logout.body).toEqual({ ok: true });
    const afterLogout = await agent
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${refreshed.body.accessToken as string}`)
      .expect(401);
    expect(afterLogout.body.code).toBe('SESSION_REVOKED');
  });

  it('modo nativo: refresh rotativo, reutilización revoca la sesión', async () => {
    await registerVerifiedUser(request.agent(app.getHttpServer()), 'native@example.com', 'nativeuser');
    const client = native();
    const login = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({
        identifier: 'native@example.com',
        password: 'Password1',
        rememberMe: true,
        device: { id: 'device-1', name: 'Salón TV', type: 'tv' },
      })
      .expect(200);
    expect(login.body.refreshToken).toBeTruthy();
    expect(login.body.csrfToken).toBeUndefined();
    expect(login.headers['set-cookie']).toBeUndefined();

    const firstRefresh = await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: login.body.refreshToken })
      .expect(200);
    expect(firstRefresh.body.refreshToken).not.toBe(login.body.refreshToken);

    const reuse = await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: login.body.refreshToken })
      .expect(401);
    expect(reuse.body.code).toBe('REFRESH_REUSE');

    const afterReuse = await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: firstRefresh.body.refreshToken })
      .expect(401);
    expect(afterReuse.body.code).toBe('INVALID_REFRESH');

    const me = await client
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${login.body.accessToken as string}`)
      .expect(401);
    expect(me.body.code).toBe('SESSION_REVOKED');
  });

  it('dos refresh concurrentes con el mismo token: solo uno emite un par nuevo', async () => {
    const agent = request.agent(app.getHttpServer());
    await registerVerifiedUser(agent, 'race@example.com', 'raceuser');
    const client = native();
    const login = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'race@example.com', password: 'Password1', rememberMe: true })
      .expect(200);
    const original = login.body.refreshToken as string;

    const [first, second] = await Promise.all([
      client
        .post(`${API}/auth/refresh`)
        .set('X-Client-Platform', 'native')
        .send({ refreshToken: original }),
      client
        .post(`${API}/auth/refresh`)
        .set('X-Client-Platform', 'native')
        .send({ refreshToken: original }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 401]);
    const winner = first.status === 200 ? first : second;
    expect(winner.body.refreshToken).toBeTruthy();

    const winnerRefresh = await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: winner.body.refreshToken })
      .expect(200);

    const reuse = await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: original })
      .expect(401);
    expect(reuse.body.code).toBe('REFRESH_REUSE');

    const afterReuse = await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: winnerRefresh.body.refreshToken })
      .expect(401);
    expect(afterReuse.body.code).toBe('INVALID_REFRESH');
  });

  it('límite de dispositivos, liberación de slot caducado y logout', async () => {
    const agent = request.agent(app.getHttpServer());
    await registerVerifiedUser(agent, 'limit@example.com', 'limituser');
    const user = await userModel.findOneAndUpdate(
      { email: 'limit@example.com' },
      { $set: { maxDevices: 2 } },
      { new: true },
    );
    expect(user?.maxDevices).toBe(2);

    const client = native();
    const loginOne = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'limituser', password: 'Password1', rememberMe: true, device: { name: 'Uno', type: 'web' } })
      .expect(200);
    const loginTwo = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'limituser', password: 'Password1', rememberMe: true, device: { name: 'Dos', type: 'web' } })
      .expect(200);
    const third = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'limituser', password: 'Password1', rememberMe: true, device: { name: 'Tres', type: 'tv' } })
      .expect(403);
    expect(third.body.code).toBe('DEVICE_LIMIT_REACHED');
    expect(third.body.details).toMatchObject({ maxDevices: 2, activeSessions: 2 });

    const logout = await client
      .post(`${API}/auth/logout`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: loginOne.body.refreshToken })
      .expect(200);
    expect(logout.body).toEqual({ ok: true });

    const loginAgain = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'limituser', password: 'Password1', rememberMe: true, device: { name: 'Cuatro', type: 'tv' } })
      .expect(200);

    const sessionIds = [loginTwo.body.refreshToken, loginAgain.body.refreshToken].map(
      (token: string) => token.split('.')[0],
    );
    await sessionModel.updateMany({ _id: { $in: sessionIds } }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'limituser', password: 'Password1', rememberMe: true, device: { name: 'Cinco', type: 'tv' } })
      .expect(200);
  });

  it('sesiones por usuario: listar, revocar remotamente, aislamiento y logout-all', async () => {
    const agentA = request.agent(app.getHttpServer());
    await registerVerifiedUser(agentA, 'sessions-a@example.com', 'sessionsa');
    const agentB = request.agent(app.getHttpServer());
    await registerVerifiedUser(agentB, 'sessions-b@example.com', 'sessionsb');

    const loginA1 = await agentA
      .post(`${API}/auth/login`)
      .send({ identifier: 'sessions-a@example.com', password: 'Password1', rememberMe: true })
      .expect(200);
    const loginA2 = await agentA
      .post(`${API}/auth/login`)
      .send({ identifier: 'sessions-a@example.com', password: 'Password1', rememberMe: true, device: { name: 'Móvil', type: 'ios' } })
      .expect(200);
    const loginB = await agentB
      .post(`${API}/auth/login`)
      .send({ identifier: 'sessions-b@example.com', password: 'Password1', rememberMe: true })
      .expect(200);

    const list = await agentA
      .get(`${API}/auth/sessions`)
      .set('Authorization', `Bearer ${loginA2.body.accessToken as string}`)
      .expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((item: { current: boolean }) => item.current)).toHaveLength(1);
    const other = list.body.items.find((item: { current: boolean }) => !item.current);

    const forbidden = await agentB
      .delete(`${API}/auth/sessions/${other.id as string}`)
      .set('Authorization', `Bearer ${loginB.body.accessToken as string}`)
      .expect(404);
    expect(forbidden.body.code).toBe('SESSION_NOT_FOUND');

    const current = list.body.items.find((item: { current: boolean }) => item.current);
    const revokeCurrent = await agentA
      .delete(`${API}/auth/sessions/${current.id as string}`)
      .set('Authorization', `Bearer ${loginA2.body.accessToken as string}`)
      .expect(400);
    expect(revokeCurrent.body.code).toBe('CANNOT_REVOKE_CURRENT');

    await agentA
      .delete(`${API}/auth/sessions/${other.id as string}`)
      .set('Authorization', `Bearer ${loginA2.body.accessToken as string}`)
      .expect(200);
    await agentA
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${loginA1.body.accessToken as string}`)
      .expect(401);

    const logoutAll = await agentA
      .post(`${API}/auth/logout-all`)
      .set('Authorization', `Bearer ${loginA2.body.accessToken as string}`)
      .expect(200);
    expect(logoutAll.body.ok).toBe(true);
    expect(logoutAll.body.revoked).toBeGreaterThanOrEqual(1);
    await agentA
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${loginA2.body.accessToken as string}`)
      .expect(401);
  });

  it('cambio de contraseña revoca otras sesiones y perfil editable', async () => {
    const agent = request.agent(app.getHttpServer());
    await registerVerifiedUser(agent, 'profile@example.com', 'profileuser');
    const client = native();
    const loginOne = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'profile@example.com', password: 'Password1', rememberMe: true })
      .expect(200);
    const loginTwo = await client
      .post(`${API}/auth/login`)
      .set('X-Client-Platform', 'native')
      .send({ identifier: 'profile@example.com', password: 'Password1', rememberMe: true })
      .expect(200);

    const wrong = await client
      .post(`${API}/auth/change-password`)
      .set('Authorization', `Bearer ${loginOne.body.accessToken as string}`)
      .send({ currentPassword: 'Incorrect1', newPassword: 'NewPassword2' })
      .expect(401);
    expect(wrong.body.code).toBe('INVALID_CURRENT_PASSWORD');

    await client
      .post(`${API}/auth/change-password`)
      .set('Authorization', `Bearer ${loginOne.body.accessToken as string}`)
      .send({ currentPassword: 'Password1', newPassword: 'NewPassword2' })
      .expect(200);

    await client
      .post(`${API}/auth/refresh`)
      .set('X-Client-Platform', 'native')
      .send({ refreshToken: loginTwo.body.refreshToken })
      .expect(401);
    await client
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${loginOne.body.accessToken as string}`)
      .expect(200);

    const oldLogin = await client
      .post(`${API}/auth/login`)
      .send({ identifier: 'profile@example.com', password: 'Password1' })
      .expect(401);
    expect(oldLogin.body.code).toBe('INVALID_CREDENTIALS');
    const newLogin = await client
      .post(`${API}/auth/login`)
      .send({ identifier: 'profile@example.com', password: 'NewPassword2' })
      .expect(200);

    const updated = await client
      .patch(`${API}/auth/me`)
      .set('Authorization', `Bearer ${newLogin.body.accessToken as string}`)
      .send({
        locale: 'en',
        username: 'profile_renamed',
        playerSettings: { liveBufferSeconds: 45 },
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      locale: 'en',
      username: 'profile_renamed',
      playerSettings: { liveBufferSeconds: 45 },
    });
    const meWithSettings = await client
      .get(`${API}/auth/me`)
      .set('Authorization', `Bearer ${newLogin.body.accessToken as string}`)
      .expect(200);
    expect(meWithSettings.body.playerSettings).toEqual({
      liveBufferSeconds: 45,
      playerEngine: 'auto',
    });
    const invalidBuffer = await client
      .patch(`${API}/auth/me`)
      .set('Authorization', `Bearer ${newLogin.body.accessToken as string}`)
      .send({ playerSettings: { liveBufferSeconds: 2 } })
      .expect(400);
    expect(invalidBuffer.body.code).toBe('VALIDATION_ERROR');

    const weak = await client
      .post(`${API}/auth/reset-password`)
      .send({ token: 'inventado', password: 'debil' })
      .expect(400);
    expect(weak.body.code).toBe('VALIDATION_ERROR');
  });

  it('persiste playerEngine por defecto y permite parches parciales de ajustes', async () => {
    const agent = request.agent(app.getHttpServer());
    await registerVerifiedUser(agent, 'player-settings@example.com', 'playersettings');
    const login = await agent
      .post(`${API}/auth/login`)
      .send({ identifier: 'player-settings@example.com', password: 'Password1' })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.accessToken as string}` };

    const initial = await agent.get(`${API}/auth/me`).set(auth).expect(200);
    expect(initial.body.playerSettings).toEqual({
      liveBufferSeconds: 30,
      playerEngine: 'auto',
    });

    const engineOnly = await agent
      .patch(`${API}/auth/me`)
      .set(auth)
      .send({ playerSettings: { playerEngine: 'vlc' } })
      .expect(200);
    expect(engineOnly.body.playerSettings).toEqual({
      liveBufferSeconds: 30,
      playerEngine: 'vlc',
    });

    const bufferOnly = await agent
      .patch(`${API}/auth/me`)
      .set(auth)
      .send({ playerSettings: { liveBufferSeconds: 45 } })
      .expect(200);
    expect(bufferOnly.body.playerSettings).toEqual({
      liveBufferSeconds: 45,
      playerEngine: 'vlc',
    });

    const invalid = await agent
      .patch(`${API}/auth/me`)
      .set(auth)
      .send({ playerSettings: { playerEngine: 'invalid' } })
      .expect(400);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
  });

  it('protege endpoints sin token', async () => {
    const res = await native().get(`${API}/auth/me`).expect(401);
    expect(res.body.statusCode).toBe(401);
  });
});
