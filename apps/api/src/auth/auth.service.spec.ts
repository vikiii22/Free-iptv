import { describe, expect, it } from 'vitest';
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
});
