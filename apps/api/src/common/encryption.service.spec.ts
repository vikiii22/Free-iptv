import { describe, expect, it } from 'vitest';
import { EncryptionService } from './encryption.service.js';

const HEX_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('EncryptionService', () => {
  it('cifra y descifra texto UTF-8 correctamente', () => {
    const service = new EncryptionService(HEX_KEY);
    const encrypted = service.encrypt('hola ñ — https://example.com/stream?token=abc');
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain('example.com');
    expect(service.decrypt(encrypted)).toBe('hola ñ — https://example.com/stream?token=abc');
  });

  it('usa IV aleatorio: dos cifrados del mismo texto difieren', () => {
    const service = new EncryptionService(HEX_KEY);
    expect(service.encrypt('secreto')).not.toBe(service.encrypt('secreto'));
  });

  it('rechaza un ciphertext manipulado', () => {
    const service = new EncryptionService(HEX_KEY);
    const encrypted = service.encrypt('secreto');
    const tampered = `${encrypted.slice(0, -2)}${encrypted.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(() => service.decrypt(tampered)).toThrow();
  });

  it('rechaza un formato desconocido', () => {
    const service = new EncryptionService(HEX_KEY);
    expect(() => service.decrypt('texto-plano')).toThrow();
  });

  it('rechaza una clave inválida en el constructor', () => {
    expect(() => new EncryptionService('corta')).toThrow();
  });

  it('acepta una clave base64 de 32 bytes', () => {
    const base64 = Buffer.alloc(32, 7).toString('base64');
    const service = new EncryptionService(base64);
    expect(service.decrypt(service.encrypt('ok'))).toBe('ok');
  });
});
