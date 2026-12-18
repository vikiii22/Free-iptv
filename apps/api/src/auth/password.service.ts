import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify, type HashOptions } from 'argon2';

const HASH_OPTIONS: HashOptions = {
  type: argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

@Injectable()
export class PasswordService {
  async hash(plain: string): Promise<string> {
    return hash(plain, HASH_OPTIONS);
  }

  async verify(digest: string, plain: string): Promise<boolean> {
    if (!digest || !plain) return false;
    try {
      return await verify(digest, plain);
    } catch {
      return false;
    }
  }
}
