import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ThemeService } from '../theme/theme.service.js';
import { normalizeLiveBuffer, normalizePlayerEngine, toPublicUser } from './auth.mapper.js';
import type { ClientMode, RequestMeta, UserRole } from './auth.types.js';
import { generateCsrfToken } from './csrf.js';
import { ChangePasswordDto, LoginDto, RegisterDto, UpdateMeDto } from './dto/auth.dto.js';
import type {
  ForgotPasswordResponseDto,
  LogoutAllResponseDto,
  PublicUserDto,
  RegisterResponseDto,
  SessionDto,
  VerifyEmailResponseDto,
} from './dto/auth-responses.dto.js';
import { InviteCodesService } from './invite-codes.service.js';
import { JwtService } from './jwt.service.js';
import { PasswordService } from './password.service.js';
import { LoginAttempt } from './schemas/login-attempt.schema.js';
import { Session } from './schemas/session.schema.js';
import { User } from './schemas/user.schema.js';
import { TokenService } from './token.service.js';
import { PlansService } from '../plans/plans.service.js';

export interface AuthResult {
  user: PublicUserDto;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  csrfToken: string;
  impersonatedBy?: string | null;
}

interface CreateSessionInput {
  refreshTokenHash: string;
  familyId: string;
  deviceId: string | null;
  deviceName: string;
  deviceType: Session['deviceType'];
  userAgent: string;
  ip: string;
  rememberMe: boolean;
  expiresAt: Date;
  impersonatedBy?: Types.ObjectId | null;
  adminSessionId?: Types.ObjectId | null;
}

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

function iso(value: Date | string | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(LoginAttempt.name) private readonly attemptModel: Model<LoginAttempt>,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly jwtService: JwtService,
    private readonly settingsService: SettingsService,
    private readonly themeService: ThemeService,
    private readonly mailService: MailService,
    private readonly inviteCodesService: InviteCodesService,
    private readonly plansService: PlansService,
  ) {}

  private get exposeDevTokens(): boolean {
    return this.env.devExposeAuthTokens && !this.env.isProduction;
  }

  private devUrl(path: string, token: string): string | undefined {
    if (!this.exposeDevTokens) return undefined;
    return `${this.env.webPublicUrl}${path}?token=${encodeURIComponent(token)}`;
  }

  private normalizeIdentifier(value: string): string {
    return value.trim().toLowerCase();
  }

  private async appName(): Promise<string> {
    const theme = await this.themeService.getEffectiveTheme();
    return theme.brand.name;
  }

  async register(dto: RegisterDto, _meta: RequestMeta): Promise<RegisterResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase();
    const existing = await this.userModel
      .findOne({ $or: [{ email }, { username }] })
      .select('email username')
      .lean()
      .exec();
    if (existing) {
      if (existing.email === email) {
        throw new AppException('EMAIL_TAKEN', 409, 'Ya existe una cuenta con ese email');
      }
      throw new AppException('USERNAME_TAKEN', 409, 'Ese nombre de usuario ya está en uso');
    }

    const settings = await this.settingsService.getGlobal();
    const mode = settings.registrationMode;
    let inviteCodeId: Types.ObjectId | null = null;
    if (mode === 'invite') {
      if (!dto.inviteCode?.trim()) {
        throw new AppException('INVITE_REQUIRED', 400, 'Se requiere un código de invitación para registrarse');
      }
      const invite = await this.inviteCodesService.consume(dto.inviteCode);
      inviteCodeId = invite._id as Types.ObjectId;
    }
    const approvalRequired = mode === 'approval';
    const passwordHash = await this.passwords.hash(dto.password);
    const requiresEmailVerification = settings.requireEmailVerification;
    const verificationToken = requiresEmailVerification ? this.tokens.randomToken(32) : null;
    const now = new Date();

    let user;
    try {
      user = await this.userModel.create({
        email,
        username,
        passwordHash,
        role: 'user',
        status: requiresEmailVerification
          ? 'pending_verification'
          : approvalRequired
            ? 'pending_approval'
            : 'active',
        emailVerifiedAt: requiresEmailVerification ? null : now,
        emailVerificationTokenHash: verificationToken ? this.tokens.sha256(verificationToken) : null,
        emailVerificationExpiresAt: verificationToken
          ? new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS)
          : null,
        approvalRequired,
        inviteCodeId,
        locale: dto.locale ?? 'es',
        parentalControl: { enabled: false, pinHash: null, maxRating: 12 },
      });
    } catch (error) {
      if (inviteCodeId) await this.inviteCodesService.release(inviteCodeId);
      if (isDuplicateKeyError(error)) {
        const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
        if ('email' in keyPattern) {
          throw new AppException('EMAIL_TAKEN', 409, 'Ya existe una cuenta con ese email');
        }
        throw new AppException('USERNAME_TAKEN', 409, 'Ese nombre de usuario ya está en uso');
      }
      throw error;
    }

    let devVerificationUrl: string | undefined;
    if (verificationToken) {
      const url = `${this.env.webPublicUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;
      try {
        await this.mailService.send({
          to: email,
          template: 'verify-email',
          locale: user.locale,
          data: { appName: await this.appName(), name: user.username, url },
        });
      } catch (error) {
        // Compensación: si no se pudo enviar el correo, no dejamos una cuenta huérfana.
        await this.userModel.deleteOne({ _id: user._id }).exec();
        if (inviteCodeId) await this.inviteCodesService.release(inviteCodeId);
        throw error;
      }
      devVerificationUrl = this.devUrl('/verify-email', verificationToken);
    }

    return {
      user: toPublicUser(user),
      requiresEmailVerification,
      ...(devVerificationUrl ? { devVerificationUrl } : {}),
    };
  }

  async verifyEmail(token: string): Promise<VerifyEmailResponseDto> {
    const hash = this.tokens.sha256(token);
    const user = await this.userModel
      .findOne({
        emailVerificationTokenHash: hash,
        emailVerificationExpiresAt: { $gt: new Date() },
      })
      .exec();
    if (!user) {
      throw new AppException('VERIFY_TOKEN_INVALID', 400, 'El enlace de verificación no es válido o ha caducado');
    }
    user.emailVerifiedAt = new Date();
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpiresAt = null;
    if (user.status === 'pending_verification') {
      user.status = user.approvalRequired ? 'pending_approval' : 'active';
    } else if (user.status !== 'active' && user.status !== 'pending_approval') {
      throw new AppException('ACCOUNT_DISABLED', 403, 'La cuenta no está activa');
    }
    await user.save();
    return {
      verified: true,
      status: user.status === 'pending_approval' ? 'pending_approval' : 'active',
    };
  }

  async resendVerification(identifier: string): Promise<{ ok: boolean; devVerificationUrl?: string }> {
    // Se comprueba antes de buscar al usuario para no revelar cuentas por la diferencia de error.
    await this.mailService.assertDeliverable();
    const normalized = this.normalizeIdentifier(identifier);
    const user = await this.userModel
      .findOne({ $or: [{ email: normalized }, { username: normalized }] })
      .exec();
    if (!user || user.status !== 'pending_verification') {
      return { ok: true };
    }
    const token = this.tokens.randomToken(32);
    const url = `${this.env.webPublicUrl}/verify-email?token=${encodeURIComponent(token)}`;
    // Primero se envía el correo: si falla, el enlace anterior sigue siendo válido.
    await this.mailService.send({
      to: user.email,
      template: 'verify-email',
      locale: user.locale,
      data: { appName: await this.appName(), name: user.username, url },
    });
    await this.userModel
      .updateOne(
        { _id: user._id, status: 'pending_verification' },
        {
          $set: {
            emailVerificationTokenHash: this.tokens.sha256(token),
            emailVerificationExpiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
          },
        },
      )
      .exec();
    const devVerificationUrl = this.devUrl('/verify-email', token);
    return { ok: true, ...(devVerificationUrl ? { devVerificationUrl } : {}) };
  }

  private async recordFailedLogin(key: string, maxAttempts: number, lockoutMinutes: number): Promise<void> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS);
    const attempt = await this.attemptModel.findOne({ key }).exec();
    if (!attempt) {
      await this.attemptModel.create({ key, count: 1, lockUntil: null, expiresAt });
      return;
    }
    if (attempt.lockUntil && attempt.lockUntil.getTime() > now.getTime()) {
      return;
    }
    attempt.count += 1;
    if (attempt.count >= maxAttempts) {
      attempt.count = 0;
      attempt.lockUntil = new Date(now.getTime() + lockoutMinutes * 60_000);
    }
    attempt.expiresAt = expiresAt;
    await attempt.save();
  }

  private async createSessionWithSlot(
    userId: Types.ObjectId,
    maxDevices: number,
    input: CreateSessionInput,
  ): Promise<Session & { _id: Types.ObjectId }> {
    const now = new Date();
    await this.sessionModel
      .updateMany(
        { userId, revokedAt: null, expiresAt: { $lte: now } },
        { $set: { revokedAt: now, revokedReason: 'expired' } },
      )
      .exec();

    const limit = Math.max(1, maxDevices);
    for (let attempt = 0; attempt <= limit + 2; attempt += 1) {
      const active = await this.sessionModel
        .find({ userId, revokedAt: null })
        .select('slot')
        .lean()
        .exec();
      const used = new Set(active.map((item) => item.slot));
      let slot: number | undefined;
      for (let candidate = 0; candidate < limit; candidate += 1) {
        if (!used.has(candidate)) {
          slot = candidate;
          break;
        }
      }
      if (slot === undefined) {
        throw new AppException(
          'DEVICE_LIMIT_REACHED',
          403,
          `Has alcanzado el límite de ${limit} dispositivos simultáneos. Cierra alguna sesión para continuar.`,
          { maxDevices: limit, activeSessions: active.length },
        );
      }
      try {
        const created = await this.sessionModel.create({
          userId,
          slot,
          ...input,
          lastActiveAt: now,
          revokedAt: null,
          revokedReason: null,
        });
        return created.toObject() as Session & { _id: Types.ObjectId };
      } catch (error) {
        if (isDuplicateKeyError(error)) continue;
        throw error;
      }
    }
    throw new AppException(
      'DEVICE_LIMIT_REACHED',
      403,
      'No se pudo abrir una sesión nueva; inténtalo de nuevo',
      { maxDevices: limit },
    );
  }

  async login(dto: LoginDto, meta: RequestMeta, mode: ClientMode): Promise<AuthResult> {
    const identifier = this.normalizeIdentifier(dto.identifier);
    const settings = await this.settingsService.getGlobal();
    const attemptKey = this.tokens.sha256(`${identifier}|${meta.ip}`);
    const attempt = await this.attemptModel.findOne({ key: attemptKey }).lean().exec();
    const now = new Date();
    if (attempt?.lockUntil && attempt.lockUntil.getTime() > now.getTime()) {
      throw new AppException(
        'ACCOUNT_LOCKED',
        429,
        'Demasiados intentos fallidos. Espera antes de volver a intentarlo.',
        { retryAfterSeconds: Math.ceil((attempt.lockUntil.getTime() - now.getTime()) / 1000) },
      );
    }

    const user = await this.userModel
      .findOne({ $or: [{ email: identifier }, { username: identifier }] })
      .exec();
    const passwordOk = user ? await this.passwords.verify(user.passwordHash, dto.password) : false;
    if (!user || !passwordOk) {
      await this.recordFailedLogin(attemptKey, settings.maxLoginAttempts, settings.lockoutMinutes);
      throw new AppException('INVALID_CREDENTIALS', 401, 'Usuario o contraseña incorrectos');
    }

    if (user.status === 'pending_verification') {
      throw new AppException('EMAIL_NOT_VERIFIED', 403, 'Debes verificar tu correo antes de iniciar sesión');
    }
    if (user.status === 'pending_approval') {
      throw new AppException('ACCOUNT_PENDING_APPROVAL', 403, 'Tu cuenta está pendiente de aprobación por un administrador');
    }
    if (user.status === 'suspended') {
      throw new AppException('ACCOUNT_SUSPENDED', 403, 'Tu cuenta está suspendida');
    }
    if (user.status === 'banned') {
      throw new AppException('ACCOUNT_BANNED', 403, 'Tu cuenta está bloqueada');
    }
    if (user.expiresAt && user.expiresAt.getTime() <= now.getTime()) {
      throw new AppException('ACCOUNT_EXPIRED', 403, 'Tu cuenta ha caducado');
    }

    await this.attemptModel.deleteOne({ key: attemptKey }).exec();

    const rememberMe = Boolean(dto.rememberMe);
    const ttlMs = rememberMe
      ? settings.refreshTtlDays * 24 * 60 * 60 * 1000
      : settings.refreshTtlHoursShort * 60 * 60 * 1000;
    const expiresAt = new Date(now.getTime() + ttlMs);
    const secret = this.tokens.randomToken();
    const device = dto.device ?? {};
    const deviceType = device.type ?? (mode === 'web' ? 'web' : 'android');
    const deviceName =
      device.name?.trim() ||
      (mode === 'web' ? 'Navegador web' : 'Dispositivo móvil');
    const plan = await this.plansService.resolveForUser(user._id.toString());
    const maxDevices = user.maxDevices ?? plan?.maxDevices ?? settings.defaultMaxDevices;

    const session = await this.createSessionWithSlot(user._id as Types.ObjectId, maxDevices, {
      refreshTokenHash: this.tokens.sha256(secret),
      familyId: randomUUID(),
      deviceId: device.id?.trim() || null,
      deviceName,
      deviceType,
      userAgent: meta.userAgent.slice(0, 300),
      ip: meta.ip.slice(0, 64),
      rememberMe,
      expiresAt,
    });

    const refreshToken = this.tokens.buildRefreshToken(session._id.toString(), secret);
    const { token: accessToken, expiresIn } = await this.jwtService.signAccess({
      sub: user._id.toString(),
      sid: session._id.toString(),
      role: user.role,
    });

    return {
      user: toPublicUser(user),
      accessToken,
      expiresIn,
      refreshToken,
      refreshExpiresAt: session.expiresAt,
      csrfToken: generateCsrfToken(),
      impersonatedBy: null,
    };
  }

  async refresh(input: { refreshToken?: string | null; meta: RequestMeta }): Promise<AuthResult> {
    const parsed = this.tokens.parseRefreshToken(input.refreshToken);
    if (!parsed) throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');

    const session = await this.sessionModel.findById(parsed.sessionId).exec();
    const now = new Date();
    if (!session || session.revokedAt !== null || session.expiresAt.getTime() <= now.getTime()) {
      throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    }

    const currentHash = this.tokens.sha256(parsed.secret);
    if (currentHash !== session.refreshTokenHash) {
      if (session.usedRefreshTokenHashes.includes(currentHash)) {
        await this.sessionModel
          .updateOne(
            { _id: session._id, revokedAt: null },
            { $set: { revokedAt: now, revokedReason: 'refresh_reuse' } },
          )
          .exec();
        throw new AppException('REFRESH_REUSE', 401, 'Se ha detectado reutilización de un token; sesión revocada');
      }
      throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    }

    const newSecret = this.tokens.randomToken();
    const newHash = this.tokens.sha256(newSecret);
    const updated = await this.sessionModel
      .findOneAndUpdate(
        {
          _id: session._id,
          revokedAt: null,
          refreshTokenHash: currentHash,
          expiresAt: { $gt: now },
        },
        {
          $set: {
            refreshTokenHash: newHash,
            lastActiveAt: now,
            ip: input.meta.ip.slice(0, 64),
            userAgent: input.meta.userAgent.slice(0, 300),
          },
          $push: { usedRefreshTokenHashes: { $each: [currentHash], $slice: -64 } },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    }

    const user = await this.userModel.findById(updated.userId).exec();
    if (!user) throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    if (user.status === 'suspended' || user.status === 'banned') {
      throw new AppException('ACCOUNT_DISABLED', 403, 'La cuenta está suspendida o bloqueada');
    }
    if (user.status !== 'active') {
      throw new AppException('ACCOUNT_DISABLED', 403, 'La cuenta no está activa');
    }
    if (user.expiresAt && user.expiresAt.getTime() <= now.getTime()) {
      throw new AppException('ACCOUNT_EXPIRED', 403, 'La cuenta ha caducado');
    }

    const refreshToken = this.tokens.buildRefreshToken(updated._id.toString(), newSecret);
    const impersonatedBy = updated.impersonatedBy ? updated.impersonatedBy.toString() : null;
    const { token: accessToken, expiresIn } = await this.jwtService.signAccess({
      sub: user._id.toString(),
      sid: updated._id.toString(),
      role: user.role,
      ...(impersonatedBy ? { imp: impersonatedBy } : {}),
    });

    return {
      user: toPublicUser(user),
      accessToken,
      expiresIn,
      refreshToken,
      refreshExpiresAt: updated.expiresAt,
      csrfToken: generateCsrfToken(),
      impersonatedBy,
    };
  }

  async impersonate(
    admin: { id: string; sessionId: string; role: string },
    targetUserId: string,
    meta: RequestMeta,
    mode: ClientMode,
  ): Promise<AuthResult> {
    if (admin.role !== 'admin') {
      throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede impersonar');
    }
    if (!isValidObjectId(targetUserId)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    if (targetUserId === admin.id) {
      throw new AppException('CANNOT_IMPERSONATE_SELF', 400, 'No puedes impersonarte a ti mismo');
    }
    const target = await this.userModel.findById(targetUserId).exec();
    if (!target) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    if (target.role === 'admin') {
      throw new AppException('CANNOT_IMPERSONATE_ADMIN', 403, 'No se puede impersonar a otro administrador');
    }
    const now = new Date();
    if (target.status !== 'active') {
      throw new AppException('ACCOUNT_DISABLED', 403, 'La cuenta no está activa');
    }
    if (target.expiresAt && target.expiresAt.getTime() <= now.getTime()) {
      throw new AppException('ACCOUNT_EXPIRED', 403, 'La cuenta ha caducado');
    }
    const settings = await this.settingsService.getGlobal();
    const plan = await this.plansService.resolveForUser(target._id.toString());
    const baseLimit = target.maxDevices ?? plan?.maxDevices ?? settings.defaultMaxDevices;
    const activeTargetSessions = await this.sessionModel
      .countDocuments({ userId: target._id, revokedAt: null, expiresAt: { $gt: now } })
      .exec();
    const maxDevices = Math.max(baseLimit, activeTargetSessions + 1);
    const expiresAt = new Date(now.getTime() + settings.refreshTtlDays * 24 * 60 * 60 * 1000);
    const secret = this.tokens.randomToken();
    const adminObjectId = new Types.ObjectId(admin.id);
    const session = await this.createSessionWithSlot(target._id as Types.ObjectId, maxDevices, {
      refreshTokenHash: this.tokens.sha256(secret),
      familyId: randomUUID(),
      deviceId: null,
      deviceName: 'Impersonación de admin',
      deviceType: mode === 'web' ? 'web' : 'android',
      userAgent: meta.userAgent.slice(0, 300),
      ip: meta.ip.slice(0, 64),
      rememberMe: true,
      expiresAt,
      impersonatedBy: adminObjectId,
      adminSessionId: new Types.ObjectId(admin.sessionId),
    });
    const refreshToken = this.tokens.buildRefreshToken(session._id.toString(), secret);
    const { token: accessToken, expiresIn } = await this.jwtService.signAccess({
      sub: target._id.toString(),
      sid: session._id.toString(),
      role: target.role,
      imp: admin.id,
    });
    return {
      user: toPublicUser(target),
      accessToken,
      expiresIn,
      refreshToken,
      refreshExpiresAt: session.expiresAt,
      csrfToken: generateCsrfToken(),
      impersonatedBy: admin.id,
    };
  }

  async stopImpersonation(input: {
    currentRefreshToken?: string | null;
    adminRefreshToken?: string | null;
    meta: RequestMeta;
  }): Promise<AuthResult & { stoppedUserId: string }> {
    const currentParsed = this.tokens.parseRefreshToken(input.currentRefreshToken);
    const adminParsed = this.tokens.parseRefreshToken(input.adminRefreshToken);
    if (!currentParsed || !adminParsed) {
      throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    }
    const [impersonatedSession, adminSession] = await Promise.all([
      this.sessionModel.findById(currentParsed.sessionId).exec(),
      this.sessionModel.findById(adminParsed.sessionId).exec(),
    ]);
    const now = new Date();
    if (
      !impersonatedSession ||
      !adminSession ||
      impersonatedSession.revokedAt !== null ||
      adminSession.revokedAt !== null ||
      adminSession.expiresAt.getTime() <= now.getTime() ||
      !impersonatedSession.impersonatedBy ||
      String(impersonatedSession.adminSessionId ?? '') !== adminSession._id.toString() ||
      this.tokens.sha256(currentParsed.secret) !== impersonatedSession.refreshTokenHash ||
      this.tokens.sha256(adminParsed.secret) !== adminSession.refreshTokenHash
    ) {
      throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    }
    await this.sessionModel
      .updateOne(
        { _id: impersonatedSession._id, revokedAt: null },
        { $set: { revokedAt: now, revokedReason: 'stop_impersonation' } },
      )
      .exec();
    const adminResult = await this.refresh({ refreshToken: input.adminRefreshToken, meta: input.meta });
    return { ...adminResult, impersonatedBy: null, stoppedUserId: impersonatedSession.userId.toString() };
  }

  async forgotPassword(email: string): Promise<ForgotPasswordResponseDto> {
    await this.mailService.assertDeliverable();
    const normalized = email.trim().toLowerCase();
    const user = await this.userModel.findOne({ email: normalized }).exec();
    if (!user || user.status !== 'active') {
      return { ok: true };
    }
    const token = this.tokens.randomToken(32);
    user.passwordResetTokenHash = this.tokens.sha256(token);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const url = `${this.env.webPublicUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await this.mailService.send({
      to: user.email,
      template: 'reset-password',
      locale: user.locale,
      data: {
        appName: await this.appName(),
        name: user.username,
        url,
        expiresMinutes: '30',
      },
    });
    const devResetUrl = this.devUrl('/reset-password', token);
    return { ok: true, ...(devResetUrl ? { devResetUrl } : {}) };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ ok: boolean }> {
    const hash = this.tokens.sha256(token);
    const user = await this.userModel
      .findOne({
        passwordResetTokenHash: hash,
        passwordResetExpiresAt: { $gt: new Date() },
      })
      .exec();
    if (!user) {
      throw new AppException('RESET_TOKEN_INVALID', 400, 'El enlace para restablecer la contraseña no es válido o ha caducado');
    }
    user.passwordHash = await this.passwords.hash(newPassword);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.mustChangePassword = false;
    await user.save();
    await this.sessionModel
      .updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'password_reset' } },
      )
      .exec();
    try {
      await this.mailService.send({
        to: user.email,
        template: 'password-changed',
        locale: user.locale,
        data: { appName: await this.appName(), name: user.username },
      });
    } catch {
      // Aviso best-effort.
    }
    return { ok: true };
  }

  async logout(refreshToken: string | null | undefined): Promise<void> {
    const parsed = this.tokens.parseRefreshToken(refreshToken);
    if (!parsed) return;
    await this.sessionModel
      .updateOne(
        { _id: parsed.sessionId, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'logout' } },
      )
      .exec();
  }

  async logoutAll(userId: string): Promise<LogoutAllResponseDto> {
    const result = await this.sessionModel
      .updateMany(
        { userId: new Types.ObjectId(userId), revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'logout_all' } },
      )
      .exec();
    return { ok: true, revoked: result.modifiedCount };
  }

  async getMe(userId: string): Promise<PublicUserDto> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    return toPublicUser(user);
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<PublicUserDto> {
    const update: Partial<User> = {};
    if (dto.username !== undefined) {
      const username = dto.username.trim().toLowerCase();
      const existing = await this.userModel
        .findOne({ username, _id: { $ne: new Types.ObjectId(userId) } })
        .select('_id')
        .lean()
        .exec();
      if (existing) throw new AppException('USERNAME_TAKEN', 409, 'Ese nombre de usuario ya está en uso');
      update.username = username;
    }
    if (dto.locale !== undefined) update.locale = dto.locale;
    if (dto.playerSettings !== undefined) {
      const current = await this.userModel
        .findById(userId)
        .select('playerSettings')
        .lean()
        .exec();
      if (!current) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
      update.playerSettings = {
        liveBufferSeconds:
          dto.playerSettings.liveBufferSeconds ??
          normalizeLiveBuffer(current.playerSettings?.liveBufferSeconds),
        playerEngine:
          dto.playerSettings.playerEngine ??
          normalizePlayerEngine(current.playerSettings?.playerEngine),
      };
    }
    const user = await this.userModel
      .findByIdAndUpdate(userId, { $set: update }, { returnDocument: 'after' })
      .exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    return toPublicUser(user);
  }

  async changePassword(
    userId: string,
    currentSessionId: string,
    dto: ChangePasswordDto,
  ): Promise<{ ok: boolean }> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const ok = await this.passwords.verify(user.passwordHash, dto.currentPassword);
    if (!ok) throw new AppException('INVALID_CURRENT_PASSWORD', 401, 'La contraseña actual no es correcta');

    user.passwordHash = await this.passwords.hash(dto.newPassword);
    user.mustChangePassword = false;
    await user.save();

    await this.sessionModel
      .updateMany(
        {
          userId: user._id,
          revokedAt: null,
          _id: { $ne: new Types.ObjectId(currentSessionId) },
        },
        { $set: { revokedAt: new Date(), revokedReason: 'password_changed' } },
      )
      .exec();

    try {
      await this.mailService.send({
        to: user.email,
        template: 'password-changed',
        locale: user.locale,
        data: { appName: await this.appName(), name: user.username },
      });
    } catch {
      // El aviso por correo es best-effort; el cambio ya está aplicado.
    }
    return { ok: true };
  }

  async listSessions(userId: string, currentSessionId: string): Promise<SessionDto[]> {
    const objectId = new Types.ObjectId(userId);
    const now = new Date();
    await this.sessionModel
      .updateMany(
        { userId: objectId, revokedAt: null, expiresAt: { $lte: now } },
        { $set: { revokedAt: now, revokedReason: 'expired' } },
      )
      .exec();
    const sessions = await this.sessionModel
      .find({ userId: objectId, revokedAt: null, expiresAt: { $gt: now } })
      .sort({ lastActiveAt: -1 })
      .lean()
      .exec();
    return sessions.map((session) => ({
      id: String(session._id),
      deviceName: session.deviceName,
      deviceType: session.deviceType,
      ip: session.ip,
      userAgent: session.userAgent,
      current: String(session._id) === currentSessionId,
      createdAt: iso(session.createdAt),
      lastActiveAt: iso(session.lastActiveAt),
      expiresAt: iso(session.expiresAt),
    }));
  }

  async revokeSession(
    userId: string,
    sessionId: string,
    currentSessionId: string,
  ): Promise<{ ok: boolean }> {
    if (sessionId === currentSessionId) {
      throw new AppException('CANNOT_REVOKE_CURRENT', 400, 'No puedes revocar la sesión actual desde aquí');
    }
    if (!isValidObjectId(sessionId)) {
      throw new AppException('SESSION_NOT_FOUND', 404, 'Sesión no encontrada');
    }
    const result = await this.sessionModel
      .updateOne(
        { _id: new Types.ObjectId(sessionId), userId: new Types.ObjectId(userId), revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'revoked_by_user' } },
      )
      .exec();
    if (result.matchedCount === 0) {
      throw new AppException('SESSION_NOT_FOUND', 404, 'Sesión no encontrada');
    }
    return { ok: true };
  }
}
