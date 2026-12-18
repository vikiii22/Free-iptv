import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp, setupSwagger } from './app.setup.js';
import { loadEnv } from './config/env.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv(process.env);
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    logger: ['error', 'warn', 'log'],
  });
  await configureApp(app);
  setupSwagger(app);
  await app.listen(env.port, env.host);
  Logger.log(`JoseteV API escuchando en http://${env.host}:${env.port}/api/v1`, 'Bootstrap');
}

void bootstrap();
