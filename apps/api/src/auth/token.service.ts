import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

@Injectable()
export class TokenService {
  randomToken(bytes = 48): string {
    return randomBytes(bytes).toString('base64url');
  }

  sha256(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  buildRefreshToken(sessionId: string, secret: string): string {
    return `${sessionId}.${secret}`;
  }

  parseRefreshToken(raw: string | undefined | null): { sessionId: string; secret: string } | null {
    if (typeof raw !== 'string') return null;
    const separator = raw.indexOf('.');
    if (separator <= 0 || separator === raw.length - 1) return null;
    const sessionId = raw.slice(0, separator);
    const secret = raw.slice(separator + 1);
    if (!isValidObjectId(sessionId) || secret.length < 16) return null;
    return { sessionId, secret };
  }

  safeEqual(first: string, second: string): boolean {
    const a = Buffer.from(first, 'utf8');
    const b = Buffer.from(second, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
