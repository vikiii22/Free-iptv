import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import { PasswordService } from '../auth/password.service.js';
import { User, type ParentalControl, type UserDocument } from '../auth/schemas/user.schema.js';
import { effectiveAgeRating } from '../common/age-rating.js';
import { AppException } from '../common/app-exception.js';
import { EncryptionService } from '../common/encryption.service.js';
import type {
  ParentalStateDto,
  ParentalUnlockDto,
  SetParentalPinDto,
  UpdateParentalDto,
} from './dto/parental.dto.js';

const PIN_PATTERN = /^\d{4,8}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const UNLOCK_TTL_MS = 10 * 60 * 1000;

interface NormalizedParental {
  enabled: boolean;
  pinHash: string | null;
  maxRating: number;
  failedAttempts: number;
  lockedUntil: Date | null;
  pinVersion: number;
}

interface UnlockTokenPayload {
  typ: 'parental';
  v: 1;
  uid: string;
  sid: string;
  mid: string;
  exp: number;
  ver: number;
}

function normalizeParental(pc: ParentalControl | null | undefined): NormalizedParental {
  return {
    enabled: Boolean(pc?.enabled),
    pinHash: pc?.pinHash ?? null,
    maxRating:
      typeof pc?.maxRating === 'number' && Number.isFinite(pc.maxRating)
        ? Math.min(18, Math.max(0, Math.round(pc.maxRating)))
        : 12,
    failedAttempts: typeof pc?.failedAttempts === 'number' ? pc.failedAttempts : 0,
    lockedUntil: pc?.lockedUntil ? new Date(pc.lockedUntil) : null,
    pinVersion: typeof pc?.pinVersion === 'number' ? pc.pinVersion : 0,
  };
}

@Injectable()
export class ParentalService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly passwords: PasswordService,
    private readonly encryption: EncryptionService,
  ) {}

  private toState(pc: NormalizedParental, now = Date.now()): ParentalStateDto {
    return {
      enabled: pc.enabled,
      maxRating: pc.maxRating,
      hasPin: Boolean(pc.pinHash),
      lockedUntil: pc.lockedUntil && pc.lockedUntil.getTime() > now ? pc.lockedUntil.toISOString() : null,
    };
  }

  private async loadUser(userId: string): Promise<UserDocument> {
    if (!isValidObjectId(userId)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.userModel.findById(userId).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    return user;
  }

  private assertPinFormat(pin: string): void {
    if (!PIN_PATTERN.test(pin)) {
      throw new AppException('VALIDATION_ERROR', 400, 'El PIN debe tener entre 4 y 8 dígitos');
    }
  }

  private assertNotLocked(pc: NormalizedParental, now = Date.now()): void {
    if (pc.lockedUntil && pc.lockedUntil.getTime() > now) {
      throw new AppException('PARENTAL_LOCKED', 423, 'Control parental bloqueado temporalmente', {
        retryAt: pc.lockedUntil.toISOString(),
      });
    }
  }

  private async persistControl(userId: string, pc: NormalizedParental, resetFailures = false): Promise<void> {
    const set: Record<string, unknown> = {
      'parentalControl.enabled': pc.enabled,
      'parentalControl.pinHash': pc.pinHash,
      'parentalControl.maxRating': pc.maxRating,
      'parentalControl.pinVersion': pc.pinVersion,
    };
    if (resetFailures) {
      set['parentalControl.failedAttempts'] = 0;
      set['parentalControl.lockedUntil'] = null;
    }
    await this.userModel.updateOne({ _id: new Types.ObjectId(userId) }, { $set: set }).exec();
  }

  /**
   * Verifica el PIN de forma atómica: los intentos fallidos se incrementan con $inc en Mongo
   * para que peticiones concurrentes no puedan eludir el bloqueo tras 5 fallos.
   */
  private async verifyPinOrThrow(userId: string, pc: NormalizedParental, pin: string): Promise<void> {
    this.assertPinFormat(pin);
    this.assertNotLocked(pc);
    if (!pc.pinHash) throw new AppException('PARENTAL_PIN_REQUIRED', 400, 'No hay un PIN configurado');
    const ok = await this.passwords.verify(pc.pinHash, pin);
    if (ok) {
      await this.userModel
        .updateOne(
          { _id: new Types.ObjectId(userId) },
          { $set: { 'parentalControl.failedAttempts': 0, 'parentalControl.lockedUntil': null } },
        )
        .exec();
      pc.failedAttempts = 0;
      pc.lockedUntil = null;
      return;
    }
    const now = new Date();
    const incremented = await this.userModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(userId),
          $or: [{ 'parentalControl.lockedUntil': null }, { 'parentalControl.lockedUntil': { $lte: now } }],
        },
        { $inc: { 'parentalControl.failedAttempts': 1 } },
        { returnDocument: 'after' },
      )
      .select('parentalControl')
      .lean()
      .exec();
    if (!incremented) {
      const current = await this.userModel.findById(userId).select('parentalControl').lean().exec();
      const lockedUntil = normalizeParental(current?.parentalControl as ParentalControl | undefined).lockedUntil;
      throw new AppException('PARENTAL_LOCKED', 423, 'Control parental bloqueado temporalmente', {
        retryAt: lockedUntil?.toISOString(),
      });
    }
    const attempts = normalizeParental(incremented.parentalControl as ParentalControl | undefined).failedAttempts;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60_000);
      await this.userModel
        .updateOne(
          { _id: new Types.ObjectId(userId) },
          { $set: { 'parentalControl.failedAttempts': 0, 'parentalControl.lockedUntil': lockedUntil } },
        )
        .exec();
      throw new AppException('PARENTAL_LOCKED', 423, 'Demasiados intentos fallidos: control parental bloqueado temporalmente', {
        retryAt: lockedUntil.toISOString(),
      });
    }
    throw new AppException('PARENTAL_PIN_INVALID', 401, 'PIN incorrecto', {
      remainingAttempts: MAX_FAILED_ATTEMPTS - attempts,
    });
  }

  async getState(userId: string): Promise<ParentalStateDto> {
    if (!isValidObjectId(userId)) return this.toState(normalizeParental(null));
    const user = await this.userModel.findById(userId).select('parentalControl').lean().exec();
    return this.toState(normalizeParental(user?.parentalControl as ParentalControl | undefined));
  }

  async isLocked(userId: string, effectiveRating: number): Promise<boolean> {
    if (!isValidObjectId(userId)) return false;
    const user = await this.userModel.findById(userId).select('parentalControl').lean().exec();
    const pc = normalizeParental(user?.parentalControl as ParentalControl | undefined);
    return pc.enabled && effectiveRating > pc.maxRating;
  }

  async getPinVersion(userId: string): Promise<number> {
    if (!isValidObjectId(userId)) return 0;
    const user = await this.userModel.findById(userId).select('parentalControl').lean().exec();
    return normalizeParental(user?.parentalControl as ParentalControl | undefined).pinVersion;
  }

  async updateSettings(userId: string, dto: UpdateParentalDto): Promise<ParentalStateDto> {
    if (!isValidObjectId(userId)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.loadUser(userId);
    const pc = normalizeParental(user.parentalControl);
    const currentlyEnabled = pc.enabled;
    const wantsEnable = dto.enabled === true && !currentlyEnabled;
    const wantsDisable = dto.enabled === false && currentlyEnabled;
    const needsCurrentPin =
      (currentlyEnabled && (wantsDisable || dto.pin !== undefined || dto.maxRating !== undefined)) ||
      (!currentlyEnabled && pc.pinHash !== null && (wantsEnable || dto.pin !== undefined));

    if (dto.pin !== undefined) this.assertPinFormat(dto.pin);
    if (wantsEnable && !pc.pinHash && dto.pin === undefined) {
      throw new AppException('PARENTAL_PIN_REQUIRED', 400, 'Define un PIN para activar el control parental');
    }
    if (needsCurrentPin) {
      if (!dto.currentPin) throw new AppException('PARENTAL_PIN_REQUIRED', 400, 'Introduce el PIN actual');
      await this.verifyPinOrThrow(userId, pc, dto.currentPin);
    }
    if (dto.pin !== undefined) pc.pinHash = await this.passwords.hash(dto.pin);
    if (dto.maxRating !== undefined) pc.maxRating = dto.maxRating;
    if (dto.enabled !== undefined) pc.enabled = dto.enabled;
    if (pc.enabled && !pc.pinHash) {
      throw new AppException('PARENTAL_PIN_REQUIRED', 400, 'Define un PIN para activar el control parental');
    }
    pc.pinVersion += 1;
    await this.persistControl(userId, pc, true);
    return this.toState(pc);
  }

  async setPin(userId: string, dto: SetParentalPinDto): Promise<ParentalStateDto> {
    if (!isValidObjectId(userId)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const user = await this.loadUser(userId);
    const pc = normalizeParental(user.parentalControl);
    this.assertPinFormat(dto.pin);
    if (pc.pinHash) {
      if (!dto.currentPin) throw new AppException('PARENTAL_PIN_REQUIRED', 400, 'Introduce el PIN actual');
      await this.verifyPinOrThrow(userId, pc, dto.currentPin);
    }
    pc.pinHash = await this.passwords.hash(dto.pin);
    pc.failedAttempts = 0;
    pc.lockedUntil = null;
    pc.pinVersion += 1;
    await this.persistControl(userId, pc, true);
    return this.toState(pc);
  }

  async unlock(user: AuthUser, pin: string, mediaId: string): Promise<ParentalUnlockDto> {
    this.assertPinFormat(pin);
    if (!isValidObjectId(user.id)) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    const userDoc = await this.loadUser(user.id);
    const pc = normalizeParental(userDoc.parentalControl);
    if (!pc.enabled || !pc.pinHash) {
      throw new AppException('PARENTAL_NOT_ENABLED', 400, 'El control parental no está activo');
    }
    await this.verifyPinOrThrow(user.id, pc, pin);
    const expiresAt = Date.now() + UNLOCK_TTL_MS;
    const payload: UnlockTokenPayload = {
      typ: 'parental',
      v: 1,
      uid: user.id,
      sid: user.sessionId,
      mid: mediaId,
      exp: expiresAt,
      ver: pc.pinVersion,
    };
    return {
      unlockToken: this.encryption.encrypt(JSON.stringify(payload)),
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  async assertUnlocked(
    user: AuthUser,
    mediaId: string,
    ageRating: number | null | undefined,
    token: string | undefined,
  ): Promise<void> {
    const userDoc = await this.userModel.findById(user.id).select('parentalControl').lean().exec();
    const pc = normalizeParental(userDoc?.parentalControl as ParentalControl | undefined);
    const effective = effectiveAgeRating(ageRating);
    if (!pc.enabled || effective <= pc.maxRating) return;
    if (!token) {
      throw new AppException('PARENTAL_PIN_REQUIRED', 403, 'Se requiere el PIN de control parental para reproducir este contenido', {
        mediaId,
        minAge: effective,
      });
    }
    try {
      const payload = JSON.parse(this.encryption.decrypt(token)) as UnlockTokenPayload;
      if (
        !payload ||
        payload.typ !== 'parental' ||
        payload.v !== 1 ||
        payload.uid !== user.id ||
        payload.sid !== user.sessionId ||
        payload.mid !== mediaId ||
        typeof payload.exp !== 'number' ||
        payload.exp <= Date.now() ||
        payload.ver !== pc.pinVersion
      ) {
        throw new Error('token parental inválido');
      }
    } catch {
      throw new AppException('PARENTAL_UNLOCK_INVALID', 403, 'El desbloqueo parental no es válido o ha caducado');
    }
  }
}
