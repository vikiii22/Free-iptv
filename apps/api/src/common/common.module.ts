import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { CacheService } from './cache.service.js';
import { EncryptionService } from './encryption.service.js';

@Global()
@Module({
  providers: [
    {
      provide: EncryptionService,
      inject: [ENV],
      useFactory: (env: EnvConfig) => new EncryptionService(env.encryptionKey),
    },
    CacheService,
  ],
  exports: [EncryptionService, CacheService],
})
export class CommonModule {}
