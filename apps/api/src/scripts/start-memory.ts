import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * Arranque de desarrollo/demo sin Docker: MongoDB efímero en memoria + seed.
 * No usar en producción (los datos se pierden al cerrar el proceso).
 * No lee .env: fuerza un entorno local aislado para no tocar bases de datos reales.
 */
async function main(): Promise<void> {
  const mongo = await MongoMemoryServer.create({ instance: { dbName: 'josetev' } });

  const memoryPort = process.env.MEMORY_PORT ?? '3000';
  const memoryHost = process.env.MEMORY_HOST?.trim() || '127.0.0.1';
  const publicApiUrl =
    process.env.MEMORY_PUBLIC_API_URL?.trim() || `http://localhost:${memoryPort}/api/v1`;
  const webPublicUrl =
    process.env.MEMORY_WEB_PUBLIC_URL?.trim() || 'http://localhost:8081';
  const corsOrigins =
    process.env.MEMORY_CORS_ORIGINS?.trim() || 'http://localhost:8081,http://localhost:8080';

  process.env.NODE_ENV = 'development';
  process.env.PORT = memoryPort;
  process.env.HOST = memoryHost;
  process.env.MONGODB_URI = mongo.getUri();
  delete process.env.REDIS_URL;
  process.env.JWT_ACCESS_SECRET = 'josetev-memory-dev-access-secret-0123456789-abcdef';
  process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.DEV_EXPOSE_AUTH_TOKENS = 'true';
  process.env.ALLOW_PRIVATE_UPSTREAMS = 'true';
  process.env.SEED_ON_START = 'true';
  process.env.CORS_ORIGINS = corsOrigins;
  process.env.WEB_PUBLIC_URL = webPublicUrl;
  process.env.PUBLIC_API_URL = publicApiUrl;
  process.env.HEALTH_CHECK_CRON = '*/5 * * * *';
  process.env.ALLOW_PRIVATE_UPSTREAMS = 'true';
  process.env.THEME_FILE = fileURLToPath(new URL('../../../../theme.json', import.meta.url));
  process.env.FEATURE_LIVE = 'true';
  process.env.FEATURE_EPG = 'true';
  process.env.FEATURE_VOD = 'true';
  process.env.FEATURE_TMDB = 'true';
  process.env.FEATURE_ADDONS = 'true';

  const { NestFactory } = await import('@nestjs/core');
  const { FastifyAdapter } = await import('@nestjs/platform-fastify');
  const { AppModule } = await import('../app.module.js');
  const { configureApp, setupSwagger } = await import('../app.setup.js');

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  await configureApp(app);
  setupSwagger(app);
  const port = Number(process.env.PORT);
  await app.listen(port, process.env.HOST);

  console.log(`[memory] API lista en ${publicApiUrl} (escuchando en ${memoryHost}:${memoryPort})`);
  console.log(`[memory] Swagger en http://localhost:${port}/api/docs`);

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) return;
    closing = true;
    await app.close().catch(() => undefined);
    await mongo.stop().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main().catch((error) => {
  console.error('[memory] No se pudo arrancar la API:', error);
  process.exit(1);
});
