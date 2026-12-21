import { Inject, Injectable } from '@nestjs/common';
import { EncryptionService } from '../common/encryption.service.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';

export interface CreateProxyTokenInput {
  url: string;
  headers?: Record<string, string>;
  userId: string;
  sessionId: string;
  channelId?: string | null;
  mediaId?: string | null;
  episodeId?: string | null;
  parentalVersion?: number;
  ttlSeconds?: number;
  /** Segundo de inicio para transcode con seek. */
  startSeconds?: number;
  /** Índice de pista de audio a mapear en transcode. */
  audioTrack?: number;
  /** Permite servir un recurso local del propio servidor (p. ej. archivo torrent). */
  localStream?: boolean;
}

export interface ProxyTokenPayload {
  v: 1;
  u: string;
  uid: string;
  sid: string;
  ch?: string;
  mid?: string;
  eid?: string | null;
  pv?: number;
  ss?: number;
  a?: number;
  l?: true;
  h?: Record<string, string>;
  exp: number;
}

@Injectable()
export class ProxyTokenService {
  constructor(
    private readonly encryption: EncryptionService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  createToken(input: CreateProxyTokenInput): { token: string; expiresAt: Date } {
    const ttl = input.ttlSeconds ?? this.env.streamEntryTokenTtlSeconds;
    const exp = Date.now() + ttl * 1000;
    const headers =
      input.headers && Object.keys(input.headers).length > 0
        ? Object.fromEntries(
            Object.entries(input.headers).map(([key, value]) => [key.toLowerCase(), String(value)]),
          )
        : undefined;
    const payload: ProxyTokenPayload = {
      v: 1,
      u: input.url,
      uid: input.userId,
      sid: input.sessionId,
      ...(input.channelId ? { ch: input.channelId } : {}),
      ...(input.mediaId
        ? {
            mid: input.mediaId,
            eid: input.episodeId ?? null,
            ...(input.parentalVersion !== undefined ? { pv: input.parentalVersion } : {}),
          }
        : {}),
      ...(headers ? { h: headers } : {}),
      ...(input.startSeconds !== undefined && input.startSeconds > 0
        ? { ss: Math.round(input.startSeconds * 1000) / 1000 }
        : {}),
      ...(input.audioTrack !== undefined && input.audioTrack >= 0 ? { a: input.audioTrack } : {}),
      ...(input.localStream ? { l: true as const } : {}),
      exp,
    };
    return { token: this.encryption.encrypt(JSON.stringify(payload)), expiresAt: new Date(exp) };
  }

  verifyToken(token: string): ProxyTokenPayload {
    try {
      if (!token) throw new Error('vacío');
      const payload = JSON.parse(this.encryption.decrypt(token)) as ProxyTokenPayload;
      if (
        !payload ||
        payload.v !== 1 ||
        typeof payload.u !== 'string' ||
        typeof payload.uid !== 'string' ||
        typeof payload.sid !== 'string' ||
        typeof payload.exp !== 'number'
      ) {
        throw new Error('payload inválido');
      }
      if (payload.exp <= Date.now()) throw new Error('expirado');
      if (payload.mid !== undefined && typeof payload.mid !== 'string') throw new Error('media inválido');
      if (payload.eid !== undefined && payload.eid !== null && typeof payload.eid !== 'string') {
        throw new Error('episodio inválido');
      }
      if (payload.pv !== undefined && typeof payload.pv !== 'number') throw new Error('versión parental inválida');
      if (payload.ss !== undefined && (typeof payload.ss !== 'number' || !Number.isFinite(payload.ss) || payload.ss < 0)) {
        throw new Error('inicio inválido');
      }
      if (payload.a !== undefined && (typeof payload.a !== 'number' || !Number.isInteger(payload.a) || payload.a < 0)) {
        throw new Error('pista de audio inválida');
      }
      if (payload.l !== undefined && payload.l !== true) throw new Error('stream local inválido');
      const parsed = new URL(payload.u);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocolo');
      return payload;
    } catch {
      throw new AppException('STREAM_TOKEN_INVALID', 403, 'Token de stream inválido o caducado');
    }
  }
}
