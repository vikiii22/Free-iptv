import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import type { FastifyRequest } from 'fastify';
import { isValidObjectId } from 'mongoose';
import type { Model } from 'mongoose';
import { IS_PUBLIC_KEY } from '../../common/decorators.js';
import { AppException } from '../../common/app-exception.js';
import type { AuthUser } from '../auth.types.js';
import { JwtService } from '../jwt.service.js';
import { Session } from '../schemas/session.schema.js';
import { User } from '../schemas/user.schema.js';

type AuthedRequest = FastifyRequest & { user?: AuthUser };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppException('TOKEN_MISSING', 401, 'Token de acceso requerido');
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) throw new AppException('TOKEN_MISSING', 401, 'Token de acceso requerido');

    const payload = await this.jwtService.verifyAccess(token);
    if (!isValidObjectId(payload.sub) || !isValidObjectId(payload.sid)) {
      throw new AppException('TOKEN_INVALID', 401, 'Token de acceso inválido');
    }

    const session = await this.sessionModel.findById(payload.sid).exec();
    if (
      !session ||
      session.userId.toString() !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppException('SESSION_REVOKED', 401, 'La sesión ya no es válida');
    }

    const user = await this.userModel.findById(payload.sub).exec();
    if (!user) throw new AppException('SESSION_REVOKED', 401, 'La sesión ya no es válida');
    if (user.status === 'suspended' || user.status === 'banned') {
      throw new AppException('ACCOUNT_DISABLED', 403, 'La cuenta está suspendida o bloqueada');
    }
    if (user.status !== 'active') {
      throw new AppException('ACCOUNT_DISABLED', 403, 'La cuenta no está activa');
    }
    if (user.expiresAt && user.expiresAt.getTime() <= Date.now()) {
      throw new AppException('ACCOUNT_EXPIRED', 403, 'La cuenta ha caducado');
    }

    request.user = {
      id: user._id.toString(),
      email: user.email,
      username: user.username,
      role: user.role,
      sessionId: session._id.toString(),
      impersonatedBy: session.impersonatedBy ? session.impersonatedBy.toString() : null,
      flagFfmpeg: Boolean(user.flagFfmpeg),
    };

    void this.sessionModel
      .updateOne(
        { _id: session._id, lastActiveAt: { $lt: new Date(Date.now() - 30_000) } },
        { $set: { lastActiveAt: new Date() } },
      )
      .exec()
      .catch(() => undefined);

    void this.userModel
      .updateOne(
        {
          _id: user._id,
          $or: [
            { lastActiveAt: null },
            { lastActiveAt: { $lt: new Date(Date.now() - 60_000) } },
          ],
        },
        { $set: { lastActiveAt: new Date() } },
      )
      .exec()
      .catch(() => undefined);

    return true;
  }
}
