import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { setTestEnv } from './test-env.js';

describe('Public bootstrap (e2e)', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    setTestEnv(mongo.getUri('josetev_test'));
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await configureApp(app as NestFastifyApplication);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('devuelve tema por defecto, versión y modo de registro', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/public/bootstrap').expect(200);
    expect(res.body.app.name).toBe('JoseteV');
    expect(res.body.app.version).toBe('0.1.0');
    expect(res.body.theme.colorSchemes.dark.primary).toBe('#6C4DFF');
    expect(res.body.registration).toEqual({
      mode: 'open',
      requiresEmailVerification: true,
      requiresInvite: false,
      requiresApproval: false,
    });
    expect(res.body.features).toEqual({
      tmdb: false,
      addons: false,
      live: false,
      epg: false,
      vod: false,
    });
    expect(res.body.locales).toEqual(['es', 'en']);
    expect(res.body.maintenance).toEqual({ enabled: false, message: '' });
  });
});
