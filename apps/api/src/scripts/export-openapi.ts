import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { AppModule } from '../app.module.js';
import { buildOpenApiDocument, configureApp } from '../app.setup.js';

const themeFile = fileURLToPath(new URL('../../../../theme.json', import.meta.url));
const outputFile = fileURLToPath(new URL('../../../../docs/openapi.json', import.meta.url));

async function main(): Promise<void> {
  const mongo = await MongoMemoryServer.create();
  process.env.NODE_ENV ??= 'development';
  process.env.MONGODB_URI = mongo.getUri('josetev_openapi');
  process.env.JWT_ACCESS_SECRET ??= 'openapi-export-dev-secret-0123456789-abcdef';
  process.env.ENCRYPTION_KEY ??=
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.THEME_FILE = themeFile;
  process.env.APP_VERSION ??= '0.1.0';
  process.env.SEED_ON_START = 'false';

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    logger: false,
  });
  try {
    await configureApp(app);
    await app.init();
    const document = buildOpenApiDocument(app);
    mkdirSync(dirname(outputFile), { recursive: true });
    writeFileSync(outputFile, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    console.log(`OpenAPI exportado en ${outputFile}`);
  } finally {
    await app.close();
    await mongo.stop();
  }
}

void main();
