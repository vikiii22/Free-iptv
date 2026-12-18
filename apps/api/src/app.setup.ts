import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ValidationPipe, ValidationError } from '@nestjs/common';
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { AppException } from './common/app-exception.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';

export function parseCorsOrigins(raw: string | undefined): string[] {
  return (raw ?? 'http://localhost:8081,http://localhost:8080')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function flattenValidationErrors(errors: ValidationError[]): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  const walk = (items: ValidationError[], parentPath = ''): void => {
    for (const item of items) {
      const path = parentPath ? `${parentPath}.${item.property}` : item.property;
      if (item.constraints) {
        result.push({ field: path, constraints: Object.values(item.constraints) });
      }
      if (item.children?.length) walk(item.children, path);
    }
  };
  walk(errors);
  return result;
}

export async function configureApp(app: NestFastifyApplication): Promise<void> {
  app.setGlobalPrefix('api/v1');
  await app.register(cookie);
  await app.register(multipart, {
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 },
  });
  const uploadRoot = resolve(process.cwd(), process.env.UPLOAD_DIR?.trim() || './uploads');
  mkdirSync(uploadRoot, { recursive: true });
  await app.register(fastifyStatic, {
    root: uploadRoot,
    prefix: '/uploads/',
    decorateReply: false,
    cacheControl: true,
    maxAge: '1h',
  });
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'X-Client-Platform',
      'Range',
    ],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new AppException('VALIDATION_ERROR', 400, 'Datos inválidos', flattenValidationErrors(errors)),
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
}

export function buildOpenApiDocument(app: NestFastifyApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('JoseteV API')
    .setDescription(
      'API REST de JoseteV: autenticación por sesiones, theming runtime, TV en directo, EPG, VOD, administración y addons.',
    )
    .setVersion(process.env.APP_VERSION ?? '0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'bearer')
    .build();
  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: NestFastifyApplication): OpenAPIObject {
  const document = buildOpenApiDocument(app);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
    swaggerOptions: { persistAuthorization: true },
  });
  return document;
}
