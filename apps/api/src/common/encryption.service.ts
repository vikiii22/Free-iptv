import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const AAD = Buffer.from('josetev:enc:v1', 'utf8');

function parseKey(raw: string): Buffer {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error('ENCRYPTION_KEY vacía');
  }
  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    key = Buffer.from(raw, 'base64');
  }
  if (key.length !== 32) {
    throw new Error('ENCRYPTION_KEY debe representar exactamente 32 bytes');
  }
  return key;
}

export class EncryptionService {
  private readonly key: Buffer;

  constructor(key: string) {
    this.key = parseKey(key);
  }

  encrypt(plain: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    cipher.setAAD(AAD);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  decrypt(payload: string): string {
    if (typeof payload !== 'string' || !payload.startsWith(PREFIX)) {
      throw new Error('Formato de valor cifrado desconocido');
    }
    const parts = payload.slice(PREFIX.length).split(':');
    if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
      throw new Error('Formato de valor cifrado inválido');
    }
    const [ivPart, tagPart, dataPart] = parts as [string, string, string];
    try {
      const iv = Buffer.from(ivPart, 'base64url');
      const tag = Buffer.from(tagPart, 'base64url');
      const data = Buffer.from(dataPart, 'base64url');
      if (iv.length !== IV_BYTES || tag.length !== 16) {
        throw new Error('Parámetros de cifrado inválidos');
      }
      const decipher = createDecipheriv(ALGORITHM, this.key, iv);
      decipher.setAAD(AAD);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      throw new Error('No se pudo descifrar el valor');
    }
  }
}
