import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { PasswordService } from '../auth/password.service.js';
import { TokenService } from '../auth/token.service.js';
import type { AuthUser, Locale, UserRole, UserStatus } from '../auth/auth.types.js';
import { Session } from '../auth/schemas/session.schema.js';
import { User, type ParentalControl } from '../auth/schemas/user.schema.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PlansService } from '../plans/plans.service.js';
import { ThemeService } from '../theme/theme.service.js';
import { PlaybackSession } from '../vod/schemas/playback-session.schema.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import type {
  AdminSessionDto,
  AdminUserDetailDto,
  AdminUserDto,
  AdminUserListDto,
  AdminUsersQueryDto,
  CreateAdminUserDto,
  ResetAdminPasswordResponseDto,
  RevokeSessionsResponseDto,
  UpdateAdminUserDto,
} from './dto/admin-panel.dto.js';

interface UserLean {
  _id: unknown;
  email: string;
  username: string;
  passwordHash?: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt?: Date | null;
  emailVerificationTokenHash?: string | null;
  emailVerificationExpiresAt?: Date | null;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: Date | null;
  mustChangePassword?: boolean;
  approvalRequired?: boolean;
  flagFfmpeg?: boolean;
  expiresAt?: Date | null;
  maxDevices?: number | null;
  locale?: Locale;
  parentalControl?: ParentalControl | null;
  planId?: Types.ObjectId | string | null;
  lastActiveAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

interface SessionLean {
  _id: unknown;
  userId: unknown;
  deviceName?: string;
  deviceType?: string;
  ip?: string;
  userAgent?: string;
  createdAt?: Date;
  lastActiveAt?: Date;
  expiresAt?: Date;
  impersonatedBy?: Types.ObjectId | null;
}

interface FavoriteLean {
  targetType: 'channel' | 'media';
  targetId: Types.ObjectId;
}

interface PlaybackLean {
  _id: unknown;
  mediaId?: Types.ObjectId | null;
  episodeId?: string | null;
  positionSeconds?: number;
  durationSeconds?: number;
  state?: string;
  completed?: boolean;
  updatedAt?: Date;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

@Injectable()
export class AdminUsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    @InjectModel(PlaybackSession.name) private readonly playbackModel: Model<PlaybackSession>,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly mailService: MailService,
    private readonly themeService: ThemeService,
    private readonly plansService: PlansService,
    private readonly personalData: PersonalDataService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private get exposeDevTokens(): boolean {
    return this.env.devExposeAuthTokens && !this.env.isProduction;
  }

  private toUserDto(user: UserLean, activeSessionsCount: number): AdminUserDto {
    return {
      id: String(user._id),
      email: user.email,
      username: user.username,
      role: user.role,
      status: user.status,
      emailVerifiedAt: iso(user.emailVerifiedAt),
      mustChangePassword: Boolean(user.mustChangePassword),
      flagFfmpeg: Boolean(user.flagFfmpeg),
      maxDevices: user.maxDevices ?? null,
      planId: user.planId ? String(user.planId) : null,
      expiresAt: iso(user.expiresAt),
      locale: user.locale ?? 'es',
      parentalEnabled: Boolean(user.parentalControl?.enabled),
      createdAt: iso(user.createdAt) ?? new Date().toISOString(),
      lastActiveAt: iso(user.lastActiveAt),
      activeSessionsCount,
    };
  }

  private async loadUser(id: string): Promise<UserLean> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = (await this.userModel.findById(id).lean().exec()) as unknown as UserLean | null;
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    return user;
  }

  private assertCanManage(actor: AuthUser, target: UserLean): void {
    if (actor.role !== 'admin' && target.role === 'admin') {
      throw new AppException('FORBIDDEN', 403, 'Soporte no puede gestionar cuentas de administrador');
    }
    if (actor.role !== 'admin' && (target.role === 'support' || target.role === 'admin')) {
      throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede gestionar cuentas de soporte');
    }
  }

  private async assertNotLastAdmin(target: UserLean, remainsActiveAdmin: boolean): Promise<void> {
    if (target.role !== 'admin' || target.status !== 'active' || remainsActiveAdmin) return;
    const otherActiveAdmins = await this.userModel
      .countDocuments({ _id: { $ne: target._id }, role: 'admin', status: 'active' })
      .exec();
    if (otherActiveAdmins === 0) {
      throw new AppException('LAST_ADMIN', 409, 'No puedes eliminar o degradar al último administrador activo');
    }
  }

  private async validatePlanId(value: string | null | undefined): Promise<Types.ObjectId | null | undefined> {
    if (value === undefined) return undefined;
    if (value === null || value.trim() === '') return null;
    if (!isValidObjectId(value)) throw new AppException('PLAN_NOT_FOUND', 400, 'El plan indicado no existe');
    const plans = await this.plansService.list();
    if (!plans.some((plan) => plan.id === value)) {
      throw new AppException('PLAN_NOT_FOUND', 400, 'El plan indicado no existe');
    }
    return new Types.ObjectId(value);
  }

  private parseExpiresAt(value: string | null | undefined): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new AppException('VALIDATION_ERROR', 400, 'expiresAt no es una fecha válida');
    return date;
  }

  async list(query: AdminUsersQueryDto): Promise<AdminUserListDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter: Record<string, unknown> = {};
    if (query.search?.trim()) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [{ email: regex }, { username: regex }];
    }
    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;
    if (query.planId) {
      if (query.planId === 'none') filter.planId = null;
      else if (isValidObjectId(query.planId)) filter.planId = new Types.ObjectId(query.planId);
      else return { items: [], total: 0, page, limit };
    }
    const [docs, total] = await Promise.all([
      this.userModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec() as unknown as Promise<UserLean[]>,
      this.userModel.countDocuments(filter).exec(),
    ]);
    const ids = docs.map((user) => new Types.ObjectId(String(user._id)));
    const counts = ids.length
      ? await this.sessionModel
          .aggregate<{ _id: unknown; count: number }>([
            { $match: { userId: { $in: ids }, revokedAt: null, expiresAt: { $gt: new Date() } } },
            { $group: { _id: '$userId', count: { $sum: 1 } } },
          ])
          .exec()
      : [];
    const countMap = new Map(counts.map((entry) => [String(entry._id), entry.count]));
    return {
      items: docs.map((user) => this.toUserDto(user, countMap.get(String(user._id)) ?? 0)),
      total,
      page,
      limit,
    };
  }

  private toSessionDto(session: SessionLean): AdminSessionDto {
    return {
      id: String(session._id),
      deviceName: session.deviceName ?? 'Dispositivo',
      deviceType: (session.deviceType ?? 'web') as AdminSessionDto['deviceType'],
      ip: session.ip ?? '',
      userAgent: session.userAgent ?? '',
      createdAt: iso(session.createdAt) ?? new Date().toISOString(),
      lastActiveAt: iso(session.lastActiveAt) ?? new Date().toISOString(),
      expiresAt: iso(session.expiresAt) ?? new Date().toISOString(),
      impersonatedBy: session.impersonatedBy ? String(session.impersonatedBy) : null,
    };
  }

  async detail(id: string): Promise<AdminUserDetailDto> {
    const user = await this.loadUser(id);
    const userOid = new Types.ObjectId(String(user._id));
    const [sessions, sessionsCount, history, plans, personal] = await Promise.all([
      this.sessionModel
        .find({ userId: userOid, revokedAt: null, expiresAt: { $gt: new Date() } })
        .sort({ lastActiveAt: -1 })
        .lean()
        .exec() as unknown as Promise<SessionLean[]>,
      this.sessionModel.countDocuments({ userId: userOid, revokedAt: null, expiresAt: { $gt: new Date() } }).exec(),
      this.playbackModel
        .find({ userId: userOid, kind: 'vod' })
        .sort({ updatedAt: -1 })
        .limit(30)
        .lean()
        .exec() as unknown as Promise<PlaybackLean[]>,
      user.planId ? this.plansService.list() : Promise.resolve([]),
      this.personalData.getPersonal(id),
    ]);
    const favorites = personal.favorites as unknown as FavoriteLean[];
    const channelIds = favorites.filter((f) => f.targetType === 'channel').map((f) => f.targetId);
    const mediaIds = favorites.filter((f) => f.targetType === 'media').map((f) => f.targetId);
    const historyMediaIds = [
      ...new Set(history.map((item) => (item.mediaId ? String(item.mediaId) : '')).filter((value) => isValidObjectId(value))),
    ];
    const [globalChannels, media, historyMedia] = await Promise.all([
      channelIds.length
        ? this.channelModel
            .find({ _id: { $in: channelIds }, ownerId: null })
            .select('_id number name logo')
            .lean()
            .exec()
        : Promise.resolve([]),
      mediaIds.length
        ? this.mediaModel.find({ _id: { $in: mediaIds } }).select('_id title kind poster').lean().exec()
        : Promise.resolve([]),
      historyMediaIds.length
        ? this.mediaModel.find({ _id: { $in: historyMediaIds.map((id) => new Types.ObjectId(id)) } }).select('_id title').lean().exec()
        : Promise.resolve([]),
    ]);
    const wantedChannelIds = new Set(channelIds.map((channelId) => String(channelId)));
    const personalChannels = personal.channels
      .filter((channel) => wantedChannelIds.has(String(channel._id)))
      .map((channel) => ({
        _id: channel._id,
        number: channel.number,
        name: channel.name,
        logo: channel.logo ?? null,
      }));
    const channels = [...globalChannels, ...personalChannels].sort(
      (first, second) => (Number(first.number) || 0) - (Number(second.number) || 0),
    );
    const mediaTitleMap = new Map(historyMedia.map((item) => [String(item._id), item.title as string]));
    const plan = user.planId ? plans.find((item) => item.id === String(user.planId)) ?? null : null;
    return {
      ...this.toUserDto(user, sessionsCount),
      sessions: sessions.map((session) => this.toSessionDto(session)),
      favorites: {
        channels: channels.map((channel) => ({
          id: String(channel._id),
          number: channel.number,
          name: channel.name,
          logo: channel.logo ?? null,
        })),
        media: media.map((item) => ({
          id: String(item._id),
          title: item.title,
          kind: item.kind,
          poster: item.poster ?? null,
        })),
      },
      history: history.map((item) => ({
        id: String(item._id),
        mediaTitle: item.mediaId ? mediaTitleMap.get(String(item.mediaId)) ?? null : null,
        episodeId: item.episodeId ?? null,
        positionSeconds: item.positionSeconds ?? 0,
        durationSeconds: item.durationSeconds ?? 0,
        state: item.state ?? 'playing',
        completed: Boolean(item.completed),
        updatedAt: iso(item.updatedAt) ?? new Date().toISOString(),
      })),
      planName: plan?.name ?? null,
    };
  }

  private async assertUnique(email?: string, username?: string, exceptId?: string): Promise<void> {
    if (email !== undefined) {
      const existing = await this.userModel.findOne({ email }).select('_id').lean().exec();
      if (existing && String(existing._id) !== exceptId) {
        throw new AppException('EMAIL_TAKEN', 409, 'Ya existe una cuenta con ese email');
      }
    }
    if (username !== undefined) {
      const existing = await this.userModel.findOne({ username }).select('_id').lean().exec();
      if (existing && String(existing._id) !== exceptId) {
        throw new AppException('USERNAME_TAKEN', 409, 'Ese nombre de usuario ya está en uso');
      }
    }
  }

  async create(actor: AuthUser, dto: CreateAdminUserDto): Promise<AdminUserDto> {
    const role = dto.role ?? 'user';
    if (role !== 'user' && actor.role !== 'admin') {
      throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede crear cuentas con privilegios');
    }
    if (dto.flagFfmpeg === true && actor.role !== 'admin') {
      throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede activar FFmpeg');
    }
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase();
    await this.assertUnique(email, username);
    const planId = await this.validatePlanId(dto.planId);
    const expiresAt = this.parseExpiresAt(dto.expiresAt) ?? null;
    const status = dto.status ?? 'active';
    const passwordHash = await this.passwords.hash(dto.password);
    try {
      const created = await this.userModel.create({
        email,
        username,
        passwordHash,
        role,
        status,
        emailVerifiedAt: status === 'active' || status === 'suspended' || status === 'banned' ? new Date() : null,
        mustChangePassword: dto.mustChangePassword ?? false,
        flagFfmpeg: dto.flagFfmpeg ?? false,
        maxDevices: dto.maxDevices ?? null,
        planId: planId ?? null,
        expiresAt,
        locale: dto.locale ?? 'es',
        parentalControl: { enabled: false, pinHash: null, maxRating: 12, failedAttempts: 0, lockedUntil: null },
        createdBy: isValidObjectId(actor.id) ? new Types.ObjectId(actor.id) : null,
      });
      return this.toUserDto(created.toObject() as unknown as UserLean, 0);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
        if ('email' in keyPattern) throw new AppException('EMAIL_TAKEN', 409, 'Ya existe una cuenta con ese email');
        throw new AppException('USERNAME_TAKEN', 409, 'Ese nombre de usuario ya está en uso');
      }
      throw error;
    }
  }

  async update(actor: AuthUser, id: string, dto: UpdateAdminUserDto): Promise<AdminUserDto> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const target = user.toObject() as unknown as UserLean;
    this.assertCanManage(actor, target);
    if (actor.role !== 'admin' && dto.role !== undefined && dto.role !== 'user') {
      throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede cambiar roles privilegiados');
    }
    if (
      actor.role !== 'admin' &&
      dto.flagFfmpeg !== undefined &&
      dto.flagFfmpeg !== Boolean(target.flagFfmpeg)
    ) {
      throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede cambiar el permiso de FFmpeg');
    }
    const nextRole = dto.role ?? target.role;
    const nextStatus = dto.status ?? target.status;
    const remainsActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
    await this.assertNotLastAdmin(target, remainsActiveAdmin);

    const email = dto.email !== undefined ? dto.email.trim().toLowerCase() : undefined;
    const username = dto.username !== undefined ? dto.username.trim().toLowerCase() : undefined;
    if (email !== undefined || username !== undefined) await this.assertUnique(email, username, id);
    if (email !== undefined) {
      if (email !== target.email) user.emailVerifiedAt = null;
      user.email = email;
    }
    if (username !== undefined) user.username = username;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.status !== undefined) user.status = dto.status;
    if (dto.mustChangePassword !== undefined) user.mustChangePassword = dto.mustChangePassword;
    if (dto.flagFfmpeg !== undefined) user.flagFfmpeg = dto.flagFfmpeg;
    if (dto.maxDevices !== undefined) user.maxDevices = dto.maxDevices;
    if (dto.planId !== undefined) {
      const planId = await this.validatePlanId(dto.planId);
      user.planId = planId ?? null;
    }
    if (dto.expiresAt !== undefined) {
      user.expiresAt = this.parseExpiresAt(dto.expiresAt) ?? null;
    }
    if (dto.locale !== undefined) user.locale = dto.locale;
    if (dto.password !== undefined) {
      user.passwordHash = await this.passwords.hash(dto.password);
    }
    await user.save();
    if (dto.password !== undefined || nextStatus === 'suspended' || nextStatus === 'banned') {
      await this.sessionModel
        .updateMany(
          { userId: user._id, revokedAt: null },
          { $set: { revokedAt: new Date(), revokedReason: dto.password !== undefined ? 'admin_password' : 'admin_status' } },
        )
        .exec();
    }
    const activeCount = await this.sessionModel
      .countDocuments({ userId: user._id, revokedAt: null, expiresAt: { $gt: new Date() } })
      .exec();
    return this.toUserDto(user.toObject() as unknown as UserLean, activeCount);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const target = user.toObject() as unknown as UserLean;
    this.assertCanManage(actor, target);
    await this.assertNotLastAdmin(target, false);
    await Promise.all([
      this.userModel.deleteOne({ _id: user._id }).exec(),
      this.sessionModel.deleteMany({ userId: user._id }).exec(),
      this.playbackModel.deleteMany({ userId: user._id }).exec(),
    ]);
  }

  async resetPassword(actor: AuthUser, id: string): Promise<ResetAdminPasswordResponseDto> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    this.assertCanManage(actor, user.toObject() as unknown as UserLean);
    const token = this.tokens.randomToken(32);
    user.passwordResetTokenHash = this.tokens.sha256(token);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const url = `${this.env.webPublicUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const theme = await this.themeService.getEffectiveTheme();
    await this.mailService.send({
      to: user.email,
      template: 'reset-password',
      locale: user.locale ?? 'es',
      data: { appName: theme.brand.name, name: user.username, url, expiresMinutes: '30' },
    });
    const devResetUrl = this.exposeDevTokens ? url : undefined;
    return { ok: true, ...(devResetUrl ? { devResetUrl } : {}) };
  }

  async verifyEmail(actor: AuthUser, id: string): Promise<AdminUserDto> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    this.assertCanManage(actor, user.toObject() as unknown as UserLean);
    user.emailVerifiedAt = user.emailVerifiedAt ?? new Date();
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpiresAt = null;
    if (user.status === 'pending_verification') {
      user.status = user.approvalRequired ? 'pending_approval' : 'active';
    }
    await user.save();
    const activeCount = await this.sessionModel
      .countDocuments({ userId: user._id, revokedAt: null, expiresAt: { $gt: new Date() } })
      .exec();
    return this.toUserDto(user.toObject() as unknown as UserLean, activeCount);
  }

  async forcePasswordChange(actor: AuthUser, id: string): Promise<AdminUserDto> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    this.assertCanManage(actor, user.toObject() as unknown as UserLean);
    user.mustChangePassword = true;
    await user.save();
    const activeCount = await this.sessionModel
      .countDocuments({ userId: user._id, revokedAt: null, expiresAt: { $gt: new Date() } })
      .exec();
    return this.toUserDto(user.toObject() as unknown as UserLean, activeCount);
  }

  async revokeSessions(actor: AuthUser, id: string): Promise<RevokeSessionsResponseDto> {
    if (!isValidObjectId(id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(id).select('_id email username role status').lean().exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    this.assertCanManage(actor, user as unknown as UserLean);
    const result = await this.sessionModel
      .updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'admin_revoke' } },
      )
      .exec();
    return { revoked: result.modifiedCount };
  }
}
