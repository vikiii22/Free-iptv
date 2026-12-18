import { describe, expect, it, vi } from 'vitest';
import { AppException } from '../common/app-exception.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

describe('PasswordService y TokenService', () => {
  it('genera un hash Argon2id y verifica correctamente', async () => {
    const passwords = new PasswordService();
    const hash = await passwords.hash('Password1');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(passwords.verify(hash, 'Password1')).resolves.toBe(true);
    await expect(passwords.verify(hash, 'Password2')).resolves.toBe(false);
    await expect(passwords.verify('no-es-un-hash', 'Password1')).resolves.toBe(false);
  });

  it('genera tokens aleatorios y hashes SHA-256 deterministas', () => {
    const tokens = new TokenService();
    const first = tokens.randomToken();
    const second = tokens.randomToken();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(60);
    expect(tokens.sha256(first)).toHaveLength(64);
    expect(tokens.sha256(first)).toBe(tokens.sha256(first));
    expect(tokens.sha256(first)).not.toBe(tokens.sha256(second));
  });

  it('construye y parsea refresh tokens con id de sesión', () => {
    const tokens = new TokenService();
    const sessionId = '64b7f0c2a1b2c3d4e5f60718';
    const secret = tokens.randomToken();
    const raw = tokens.buildRefreshToken(sessionId, secret);
    expect(raw).toBe(`${sessionId}.${secret}`);
    expect(tokens.parseRefreshToken(raw)).toEqual({ sessionId, secret });
    expect(tokens.parseRefreshToken('sin-punto')).toBeNull();
    expect(tokens.parseRefreshToken('no-es-objectid.secreto')).toBeNull();
    expect(tokens.parseRefreshToken(`${sessionId}.`)).toBeNull();
  });

  it('resendVerification comprueba que el correo se puede entregar antes de consultar usuarios', async () => {
    const mail = {
      assertDeliverable: vi
        .fn()
        .mockRejectedValue(new AppException('MAIL_NOT_CONFIGURED', 503, 'Sin SMTP')),
      send: vi.fn(),
    };
    const service = new AuthService(
      null as never,
      null as never,
      null as never,
      {} as never,
      null as never,
      new TokenService(),
      null as never,
      null as never,
      null as never,
      mail as never,
      null as never,
      null as never,
    );
    await expect(service.resendVerification('cualquiera@example.com')).rejects.toMatchObject({
      code: 'MAIL_NOT_CONFIGURED',
    });
    expect(mail.assertDeliverable).toHaveBeenCalledTimes(1);
    expect(mail.send).not.toHaveBeenCalled();
  });
});
