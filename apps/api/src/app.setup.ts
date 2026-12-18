import { ValidationPipe, ValidationError } from '@nestjs/common';
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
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
