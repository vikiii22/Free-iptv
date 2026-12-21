import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { hash, argon2id } from 'argon2';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuditLog } from '../src/audit/audit.schema.js';
import { InviteCode } from '../src/auth/schemas/invite-code.schema.js';
import { LoginAttempt } from '../src/auth/schemas/login-attempt.schema.js';
import { Session } from '../src/auth/schemas/session.schema.js';
import { User } from '../src/auth/schemas/user.schema.js';
import { Setting } from '../src/settings/settings.schema.js';
import { ThemeOverrideRecord } from '../src/theme/theme.schema.js';
import { setTestEnv } from './test-env.js';

export const API = '/api/v1';

export interface TestContext {
  app: INestApplication;
  mongo: MongoMemoryServer;
  models: {
    User: Model<User>;
    Session: Model<Session>;
    LoginAttempt: Model<LoginAttempt>;
    InviteCode: Model<InviteCode>;
    Setting: Model<Setting>;
    ThemeOverrideRecord: Model<ThemeOverrideRecord>;
    AuditLog: Model<AuditLog>;
  };
}

export async function createTestApp(dbName: string): Promise<TestContext> {
  const mongo = await MongoMemoryServer.create();
  setTestEnv(mongo.getUri(dbName));
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  await configureApp(app as NestFastifyApplication);
  await app.init();
  const models = {
    User: app.get<Model<User>>(getModelToken(User.name)),
    Session: app.get<Model<Session>>(getModelToken(Session.name)),
    LoginAttempt: app.get<Model<LoginAttempt>>(getModelToken(LoginAttempt.name)),
    InviteCode: app.get<Model<InviteCode>>(getModelToken(InviteCode.name)),
    Setting: app.get<Model<Setting>>(getModelToken(Setting.name)),
    ThemeOverrideRecord: app.get<Model<ThemeOverrideRecord>>(getModelToken(ThemeOverrideRecord.name)),
    AuditLog: app.get<Model<AuditLog>>(getModelToken(AuditLog.name)),
  };
  await Promise.all(Object.values(models).map((model) => model.init()));
  return { app, mongo, models };
}

export async function closeTestApp(context: TestContext): Promise<void> {
  await context.app?.close();
  await context.mongo?.stop();
}

export async function createActiveUser(
  context: TestContext,
  input: {
    email: string;
    username: string;
    password?: string;
    role?: 'user' | 'support' | 'admin';
    maxDevices?: number;
    flagFfmpeg?: boolean;
  },
): Promise<User & { _id: unknown }> {
  const passwordHash = await hash(input.password ?? 'Password1', {
    type: argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const user = await context.models.User.create({
    email: input.email.toLowerCase(),
    username: input.username.toLowerCase(),
    passwordHash,
    role: input.role ?? 'user',
    status: 'active',
    emailVerifiedAt: new Date(),
    locale: 'es',
    flagFfmpeg: input.flagFfmpeg ?? false,
    maxDevices: input.maxDevices ?? null,
    parentalControl: { enabled: false, pinHash: null, maxRating: 12 },
  });
  return user.toObject() as User & { _id: unknown };
}

export async function loginAgent(
  app: INestApplication,
  identifier: string,
  password = 'Password1',
): Promise<{ agent: ReturnType<typeof request.agent>; body: Record<string, any> }> {
  const agent = request.agent(app.getHttpServer());
  const res = await agent
    .post(`${API}/auth/login`)
    .send({ identifier, password, rememberMe: true })
    .expect(200);
  return { agent, body: res.body as Record<string, any> };
}
