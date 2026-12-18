import { fileURLToPath } from 'node:url';
import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { PasswordService } from '../auth/password.service.js';
import { InviteCode } from '../auth/schemas/invite-code.schema.js';
import { User } from '../auth/schemas/user.schema.js';
import type { UserRole } from '../auth/auth.types.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { EpgSyncService } from '../epg/epg-sync.service.js';
import { EpgSource, emptyEpgStats } from '../epg/schemas/epg-source.schema.js';
import { Source, emptySyncStats } from '../sources/schemas/source.schema.js';
import { computeNextSyncAt } from '../sources/source-cron.js';
import { SourcesSyncService } from '../sources/sources.sync.service.js';
import {
  SEED_ADMIN_MAX_DEVICES,
  SEED_ADMIN_USERNAME,
  SEED_DEMO_MAX_DEVICES,
  SEED_DEMO_USERNAME,
  SEED_INVITE_CODE,
  SEED_INVITE_MAX_USES,
  SEED_INVITE_NOTE,
} from './seed.data.js';

export interface SeedResult {
  adminEmail: string;
  demoEmail: string;
  createdAdmin: boolean;
  createdDemo: boolean;
  demoInviteCode: string;
  demoSourceName: string;
  demoChannels: number;
  demoMovies: number;
  demoSeries: number;
  demoEpgProgrammes: number;
}

const DEMO_SOURCE_NAME = 'Demo JoseteV';
const DEMO_EPG_SOURCE_NAME = 'Demo JoseteV EPG';
const DEMO_SOURCE_CRON = '0 4 * * *';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(InviteCode.name) private readonly inviteModel: Model<InviteCode>,
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(EpgSource.name) private readonly epgSourceModel: Model<EpgSource>,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly passwords: PasswordService,
    private readonly sourcesSyncService: SourcesSyncService,
    private readonly epgSyncService: EpgSyncService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.seedOnStart) return;
    try {
      const result = await this.run();
      if (result.createdAdmin || result.createdDemo) {
        this.logger.log(`Seed aplicado: admin=${result.adminEmail} demo=${result.demoEmail}`);
      }
    } catch (error) {
      this.logger.error(`No se pudo aplicar el seed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async ensureUser(input: {
    email: string;
    username: string;
    password: string;
    role: UserRole;
    maxDevices: number;
  }): Promise<{ id: string; created: boolean }> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.userModel.findOne({ email }).select('_id').lean().exec();
    if (existing) {
      return { id: String(existing._id), created: false };
    }
    const username = input.username.trim().toLowerCase();
    const usernameTaken = await this.userModel.findOne({ username }).select('_id').lean().exec();
    if (usernameTaken) {
      throw new Error(`El nombre de usuario "${username}" ya existe y no corresponde al email ${email}`);
    }
    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.userModel.create({
      email,
      username,
      passwordHash,
      role: input.role,
      status: 'active',
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
      locale: 'es',
      maxDevices: input.maxDevices,
      parentalControl: { enabled: false, pinHash: null, maxRating: 12 },
    });
    return { id: user._id.toString(), created: true };
  }

  private async ensureInvite(createdBy: string): Promise<void> {
    await this.inviteModel
      .updateOne(
        { code: SEED_INVITE_CODE },
        {
          $setOnInsert: {
            code: SEED_INVITE_CODE,
            maxUses: SEED_INVITE_MAX_USES,
            usedCount: 0,
            expiresAt: null,
            active: true,
            note: SEED_INVITE_NOTE,
            createdBy: new Types.ObjectId(createdBy),
          },
        },
        { upsert: true },
      )
      .exec();
  }

  private async ensureDemoSource(adminId: string): Promise<{ channels: number; movies: number; series: number }> {
    const filePath = fileURLToPath(new URL('../../assets/demo/demo.m3u', import.meta.url));
    let source = await this.sourceModel.findOne({ name: DEMO_SOURCE_NAME }).exec();
    if (
      source &&
      source.lastSyncStatus === 'ok' &&
      (source.lastSyncStats?.channels ?? 0) > 0
    ) {
      const stats = { ...emptySyncStats(), ...(source.lastSyncStats ?? {}) };
      return { channels: stats.channels, movies: stats.movies, series: stats.series };
    }
    if (!source) {
      source = await this.sourceModel.create({
        name: DEMO_SOURCE_NAME,
        type: 'upload',
        urlEncrypted: null,
        filePath,
        enabled: true,
        priority: 10,
        syncCron: DEMO_SOURCE_CRON,
        nextSyncAt: computeNextSyncAt(DEMO_SOURCE_CRON),
        lastSyncStatus: 'never',
        lastSyncError: null,
        lastSyncStats: emptySyncStats(),
        createdBy: new Types.ObjectId(adminId),
      });
    }
    const stats = await this.sourcesSyncService.syncSource(source._id.toString());
    return { channels: stats.channels, movies: stats.movies, series: stats.series };
  }

  private async ensureDemoEpg(adminId: string): Promise<number> {
    let source = await this.epgSourceModel.findOne({ name: DEMO_EPG_SOURCE_NAME }).exec();
    if (source && source.lastSyncStatus === 'ok' && (source.lastSyncStats?.programmes ?? 0) > 0) {
      return source.lastSyncStats?.programmes ?? 0;
    }
    if (!source) {
      source = await this.epgSourceModel.create({
        name: DEMO_EPG_SOURCE_NAME,
        type: 'demo',
        urlEncrypted: null,
        enabled: true,
        syncCron: '0 5 * * *',
        nextSyncAt: computeNextSyncAt('0 5 * * *'),
        lastSyncStatus: 'never',
        lastSyncError: null,
        lastSyncStats: emptyEpgStats(),
        createdBy: new Types.ObjectId(adminId),
      });
    }
    const stats = await this.epgSyncService.syncSource(source._id.toString());
    return stats.programmes;
  }

  async run(): Promise<SeedResult> {
    const admin = await this.ensureUser({
      email: this.env.seedAdminEmail,
      username: SEED_ADMIN_USERNAME,
      password: this.env.seedAdminPassword,
      role: 'admin',
      maxDevices: SEED_ADMIN_MAX_DEVICES,
    });
    const demo = await this.ensureUser({
      email: this.env.seedDemoEmail,
      username: SEED_DEMO_USERNAME,
      password: this.env.seedDemoPassword,
      role: 'user',
      maxDevices: SEED_DEMO_MAX_DEVICES,
    });
    await this.ensureInvite(admin.id);
    const demoStats = await this.ensureDemoSource(admin.id);
    const demoEpgProgrammes = await this.ensureDemoEpg(admin.id);
    return {
      adminEmail: this.env.seedAdminEmail,
      demoEmail: this.env.seedDemoEmail,
      createdAdmin: admin.created,
      createdDemo: demo.created,
      demoInviteCode: SEED_INVITE_CODE,
      demoSourceName: DEMO_SOURCE_NAME,
      demoChannels: demoStats.channels,
      demoMovies: demoStats.movies,
      demoSeries: demoStats.series,
      demoEpgProgrammes,
    };
  }
}
