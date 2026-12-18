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
}

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(InviteCode.name) private readonly inviteModel: Model<InviteCode>,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly passwords: PasswordService,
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
    return {
      adminEmail: this.env.seedAdminEmail,
      demoEmail: this.env.seedDemoEmail,
      createdAdmin: admin.created,
      createdDemo: demo.created,
      demoInviteCode: SEED_INVITE_CODE,
    };
  }
}
