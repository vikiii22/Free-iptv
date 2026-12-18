import { Controller, Get, Headers, Query, Res } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators.js';
import { ProxyService } from './proxy.service.js';

@ApiTags('proxy')
@Controller('proxy')
export class ProxyController {
  constructor(private readonly proxyService: ProxyService) {}

  @Public()
  @SkipThrottle()
  @Get('stream')
  @ApiOkResponse({ description: 'Manifiesto HLS reescrito o contenido del stream (requiere token cifrado)' })
  async stream(
    @Query('t') token: string | undefined,
    @Headers('range') range: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const result = await this.proxyService.handle(
      typeof token === 'string' ? token : '',
      typeof range === 'string' ? range : undefined,
    );
    reply.status(result.status);
    for (const [key, value] of Object.entries(result.headers)) {
      reply.header(key, value);
    }
    if (result.type === 'manifest') {
      reply.header('content-type', result.contentType);
      reply.send(result.body);
      return;
    }
    reply.send(result.stream);
  }
}
