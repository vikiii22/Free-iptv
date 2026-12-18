import { Controller, Get, Inject, Res } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { Connection } from 'mongoose';
import { Public } from '../common/decorators.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';

@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  @Get()
  @ApiOkResponse({ description: 'Servicio y base de datos operativos' })
  @ApiServiceUnavailableResponse({ description: 'Base de datos no disponible' })
  health(@Res({ passthrough: true }) reply: FastifyReply): {
    status: 'ok' | 'error';
    db: 'up' | 'down';
    version: string;
    time: string;
  } {
    const up = this.connection.readyState === 1;
    reply.status(up ? 200 : 503);
    return {
      status: up ? 'ok' : 'error',
      db: up ? 'up' : 'down',
      version: this.env.appVersion,
      time: new Date().toISOString(),
    };
  }
}
