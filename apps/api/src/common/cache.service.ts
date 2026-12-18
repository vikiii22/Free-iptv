import { Inject, Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly memory = new Map<string, MemoryEntry>();
  private redis: Redis | null = null;

  constructor(@Optional() @Inject(ENV) env?: EnvConfig) {
    if (env?.redisUrl) {
      const client = new Redis(env.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 1500,
        retryStrategy: () => null,
      });
      client.on('error', () => {
        // Redis es opcional: si falla, se usa la caché en memoria.
      });
      this.redis = client;
      void client
        .connect()
        .then(() => {
          if (this.redis !== client) client.disconnect();
        })
        .catch(() => {
          if (this.redis === client) this.redis = null;
          client.disconnect();
        });
    }
  }

  private get redisReady(): boolean {
    return this.redis !== null && this.redis.status === 'ready';
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.redisReady) {
      try {
        const raw = await this.redis!.get(key);
        return raw === null ? null : (JSON.parse(raw) as T);
      } catch {
        // fallback a memoria
      }
    }
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.redisReady) {
      try {
        await this.redis!.set(key, serialized, 'EX', Math.max(1, Math.floor(ttlSeconds)));
        return;
      } catch {
        // fallback a memoria
      }
    }
    this.memory.set(key, {
      value: serialized,
      expiresAt: Date.now() + Math.max(1, Math.floor(ttlSeconds)) * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.memory.delete(key);
    if (this.redisReady) {
      try {
        await this.redis!.del(key);
      } catch {
        // ignorar
      }
    }
  }

  onModuleDestroy(): void {
    const client = this.redis;
    this.redis = null;
    if (client) {
      try {
        client.disconnect();
      } catch {
        // ignorar
      }
    }
  }
}
