import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import { PasswordService } from '../auth/password.service.js';
import { InviteCode } from '../auth/schemas/invite-code.schema.js';
import { User } from '../auth/schemas/user.schema.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { EpgProgram } from '../epg/schemas/epg-program.schema.js';
import { EpgSource } from '../epg/schemas/epg-source.schema.js';
import { Source } from '../sources/schemas/source.schema.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import { setTestEnv } from '../../test/test-env.js';
import { AppModule } from '../app.module.js';
import { SeedService } from './seed.service.js';

describe('SeedService', () => {
  let mongo: MongoMemoryServer;
  let app: INestApplication;
  let seedService: SeedService;
  let userModel: Model<User>;
  let inviteModel: Model<InviteCode>;
  let channelModel: Model<Channel>;
  let mediaModel: Model<MediaItem>;
  let sourceModel: Model<Source>;
  let epgSourceModel: Model<EpgSource>;
  let epgProgramModel: Model<EpgProgram>;
  let passwords: PasswordService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    setTestEnv(mongo.getUri('josetev_seed_test'));
    process.env.SEED_ON_START = 'false';
    process.env.SEED_ADMIN_EMAIL = 'admin@seed.local';
    process.env.SEED_DEMO_EMAIL = 'demo@seed.local';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    seedService = app.get(SeedService);
    userModel = app.get<Model<User>>(getModelToken(User.name));
    inviteModel = app.get<Model<InviteCode>>(getModelToken(InviteCode.name));
    channelModel = app.get<Model<Channel>>(getModelToken(Channel.name));
    mediaModel = app.get<Model<MediaItem>>(getModelToken(MediaItem.name));
    sourceModel = app.get<Model<Source>>(getModelToken(Source.name));
    epgSourceModel = app.get<Model<EpgSource>>(getModelToken(EpgSource.name));
    epgProgramModel = app.get<Model<EpgProgram>>(getModelToken(EpgProgram.name));
    passwords = app.get(PasswordService);
    await Promise.all([
      userModel.init(),
      inviteModel.init(),
      channelModel.init(),
      mediaModel.init(),
      sourceModel.init(),
      epgSourceModel.init(),
      epgProgramModel.init(),
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('es idempotente y crea admin, demo, invitación y fuente demo una sola vez', async () => {
    const first = await seedService.run();
    expect(first).toEqual({
      adminEmail: 'admin@seed.local',
      demoEmail: 'demo@seed.local',
      createdAdmin: true,
      createdDemo: true,
      demoInviteCode: 'JOSETE-DEMO',
      demoSourceName: 'Demo JoseteV',
      demoChannels: 6,
      demoMovies: 6,
      demoSeries: 2,
      demoEpgProgrammes: 144,
    });
    expect(await channelModel.countDocuments({})).toBe(6);
    expect(await mediaModel.countDocuments({ kind: 'movie' })).toBe(6);
    expect(await mediaModel.countDocuments({ kind: 'series' })).toBe(2);
    expect(await epgProgramModel.countDocuments({})).toBe(144);
    expect(await epgSourceModel.countDocuments({ name: 'Demo JoseteV EPG' })).toBe(1);
    const mux = await channelModel.findOne({ 'tvgId': 'demo.mux' }).lean();
    expect(mux?.offers[0]?.catchup).toMatchObject({ supported: true, type: 'default', days: 3 });
    const movie = await mediaModel.findOne({ kind: 'movie', title: 'Sintel' }).lean();
    expect(movie?.overview).toBeTruthy();
    expect(movie?.poster).toContain('picsum.photos');
    expect(movie?.ageRating).toBe(12);
    expect(movie?.genres).toEqual(expect.arrayContaining(['Animación', 'Fantasía']));
    const series = await mediaModel.findOne({ kind: 'series', title: 'Cortos Blender' }).lean();
    expect(series?.seasons[0]?.episodes[0]?.overview).toBeTruthy();
    expect(series?.seasons[0]?.episodes[0]?.still).toContain('picsum.photos');

    const second = await seedService.run();
    expect(second).toEqual({
      adminEmail: 'admin@seed.local',
      demoEmail: 'demo@seed.local',
      createdAdmin: false,
      createdDemo: false,
      demoInviteCode: 'JOSETE-DEMO',
      demoSourceName: 'Demo JoseteV',
      demoChannels: 6,
      demoMovies: 6,
      demoSeries: 2,
      demoEpgProgrammes: 144,
    });
    expect(await channelModel.countDocuments({})).toBe(6);
    expect(await sourceModel.countDocuments({ name: 'Demo JoseteV' })).toBe(1);
    expect(await epgProgramModel.countDocuments({})).toBe(144);

    expect(await userModel.countDocuments({ email: 'admin@seed.local' })).toBe(1);
    expect(await userModel.countDocuments({ email: 'demo@seed.local' })).toBe(1);
    expect(await inviteModel.countDocuments({ code: 'JOSETE-DEMO' })).toBe(1);

    const admin = await userModel.findOne({ email: 'admin@seed.local' }).exec();
    expect(admin).toBeTruthy();
    expect(admin).toMatchObject({ role: 'admin', status: 'active', maxDevices: 5 });
    expect(admin?.emailVerifiedAt).toBeInstanceOf(Date);
    await expect(passwords.verify(admin?.passwordHash ?? '', 'Admin1234!')).resolves.toBe(true);

    const demo = await userModel.findOne({ email: 'demo@seed.local' }).exec();
    expect(demo).toMatchObject({ role: 'user', status: 'active', maxDevices: 3 });

    const invite = await inviteModel.findOne({ code: 'JOSETE-DEMO' }).lean();
    expect(invite).toMatchObject({ maxUses: 100, usedCount: 0, active: true, note: 'Invitación de demo' });
  });

  it('resincroniza la fuente demo si el asset M3U es más reciente que el último sync', async () => {
    await seedService.run();
    await sourceModel.updateOne({ name: 'Demo JoseteV' }, { $set: { lastSyncAt: new Date(0) } }).exec();
    await seedService.run();
    const source = await sourceModel.findOne({ name: 'Demo JoseteV' }).lean();
    expect(source?.lastSyncAt).toBeTruthy();
    expect(new Date(source?.lastSyncAt as Date).getTime()).toBeGreaterThan(Date.now() - 120_000);
    expect(await mediaModel.countDocuments({ kind: 'movie' })).toBe(6);
    expect(await channelModel.countDocuments({})).toBe(6);
  });
});
