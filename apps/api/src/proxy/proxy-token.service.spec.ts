import { describe, expect, it } from 'vitest';
import { AppException } from '../common/app-exception.js';
import { EncryptionService } from '../common/encryption.service.js';
import type { EnvConfig } from '../config/env.js';
import { ProxyTokenService } from './proxy-token.service.js';

const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const ENV = { streamEntryTokenTtlSeconds: 120, streamChildTokenTtlSeconds: 14400 } as EnvConfig;

function service(): ProxyTokenService {
  return new ProxyTokenService(new EncryptionService(KEY), ENV);
}

describe('ProxyTokenService', () => {
  it('firma el desplazamiento y la pista de audio para transcode', () => {
    const tokens = service();
    const { token } = tokens.createToken({
      url: 'http://127.0.0.1:1234/torrent/abc',
      headers: {},
      userId: 'user-1',
      sessionId: 'session-1',
      ttlSeconds: 60,
      startSeconds: 120.5,
      audioTrack: 2,
    });
    const payload = tokens.verifyToken(token);
    expect(payload.ss).toBe(120.5);
    expect(payload.a).toBe(2);
  });

  it('marca los tokens de stream local para permitir el archivo torrent interno', () => {
    const tokens = service();
    const { token } = tokens.createToken({
      url: 'http://127.0.0.1:4321/torrent/abc',
      headers: {},
      userId: 'user-1',
      sessionId: 'session-1',
      ttlSeconds: 60,
      localStream: true,
    });
    expect(tokens.verifyToken(token).l).toBe(true);
  });

  it('cifra la URL y las cabeceras, y las recupera al verificar', () => {
    const tokens = service();
    const { token, expiresAt } = tokens.createToken({
      url: 'https://upstream.example/live/master.m3u8?token=secreto',
      headers: { referer: 'https://ref.example/', 'user-agent': 'TestAgent' },
      userId: 'user-1',
      sessionId: 'session-1',
      channelId: 'channel-1',
      ttlSeconds: 120,
    });
    expect(token).not.toContain('upstream.example');
    expect(token).not.toContain('secreto');
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    const payload = tokens.verifyToken(token);
    expect(payload).toMatchObject({
      u: 'https://upstream.example/live/master.m3u8?token=secreto',
      uid: 'user-1',
      sid: 'session-1',
      ch: 'channel-1',
      h: { referer: 'https://ref.example/', 'user-agent': 'TestAgent' },
    });
  });

  it('rechaza un token manipulado con STREAM_TOKEN_INVALID 403', () => {
    const tokens = service();
    const { token } = tokens.createToken({
      url: 'https://upstream.example/a.m3u8',
      userId: 'u',
      sessionId: 's',
      ttlSeconds: 60,
    });
    const tampered = `${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}`;
    try {
      tokens.verifyToken(tampered);
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe('STREAM_TOKEN_INVALID');
      expect((error as AppException).getStatus()).toBe(403);
    }
  });

  it('rechaza un token caducado', () => {
    const tokens = service();
    const { token } = tokens.createToken({
      url: 'https://upstream.example/a.m3u8',
      userId: 'u',
      sessionId: 's',
      ttlSeconds: -5,
    });
    expect(() => tokens.verifyToken(token)).toThrowError(/inválido o caducado/);
  });

  it('rechaza tokens vacíos o basura', () => {
    const tokens = service();
    expect(() => tokens.verifyToken('')).toThrow();
    expect(() => tokens.verifyToken('no-es-un-token')).toThrow();
  });
});
