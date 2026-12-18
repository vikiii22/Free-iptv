import { Inject, Injectable } from '@nestjs/common';
import { errors, jwtVerify, SignJWT } from 'jose';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AccessPayload, UserRole } from './auth.types.js';

@Injectable()
export class JwtService {
  private readonly key: Uint8Array;

  constructor(
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly settingsService: SettingsService,
  ) {
    this.key = new TextEncoder().encode(env.jwtAccessSecret);
  }

  async signAccess(payload: AccessPayload): Promise<{ token: string; expiresIn: number }> {
    const settings = await this.settingsService.getGlobal();
    const expiresIn = settings.accessTokenTtlSeconds;
    const claims: Record<string, unknown> = { sid: payload.sid, role: payload.role };
    if (payload.imp) claims.imp = payload.imp;
    const token = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(payload.sub)
      .setIssuedAt()
      .setExpirationTime(`${expiresIn}s`)
      .sign(this.key);
    return { token, expiresIn };
  }

  async verifyAccess(token: string): Promise<AccessPayload> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
        throw new AppException('TOKEN_INVALID', 401, 'Token de acceso inválido');
      }
      const role = payload.role as UserRole;
      return {
        sub: payload.sub,
        sid: payload.sid,
        role,
        ...(typeof payload.imp === 'string' ? { imp: payload.imp } : {}),
      };
    } catch (error) {
      if (error instanceof AppException) throw error;
      if (error instanceof errors.JWTExpired) {
        throw new AppException('TOKEN_EXPIRED', 401, 'Token de acceso caducado');
      }
      throw new AppException('TOKEN_INVALID', 401, 'Token de acceso inválido');
    }
  }
}
