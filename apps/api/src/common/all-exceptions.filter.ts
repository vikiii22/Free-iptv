import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AppException, errorBody } from './app-exception.js';

interface MongoLikeError {
  code?: number;
  name?: string;
  message?: string;
}

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
  502: 'UPSTREAM_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();

    if (exception instanceof AppException) {
      void reply
        .status(exception.getStatus())
        .send(errorBody(exception.getStatus(), exception.code, exception.message, exception.details));
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      let message = exception.message;
      let details: unknown;
      if (typeof response === 'object' && response !== null) {
        const body = response as { message?: string | string[]; error?: string };
        if (Array.isArray(body.message)) {
          message = 'Datos inválidos';
          details = body.message;
        } else if (typeof body.message === 'string') {
          message = body.message;
        }
      }
      void reply
        .status(status)
        .send(errorBody(status, STATUS_CODES[status] ?? `HTTP_${status}`, message, details));
      return;
    }

    const mongoError = exception as MongoLikeError | null;
    if (mongoError && (mongoError.code === 11000 || mongoError.name === 'MongoServerError')) {
      if (mongoError.code === 11000) {
        void reply.status(409).send(errorBody(409, 'CONFLICT', 'El recurso ya existe'));
        return;
      }
    }

    this.logger.error(
      exception instanceof Error ? exception.stack ?? exception.message : String(exception),
    );
    void reply
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .send(errorBody(500, 'INTERNAL_ERROR', 'Error interno del servidor'));
  }
}
