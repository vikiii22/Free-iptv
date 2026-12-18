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

  @Public()
  @SkipThrottle()
  @Get('transcode')
  @ApiOkResponse({ description: 'Stream MPEG-TS H.264/AAC transcodificado para fallback del reproductor web' })
  async transcode(@Query('t') token: string | undefined, @Res() reply: FastifyReply): Promise<void> {
    const result = await this.proxyService.startTranscode(typeof token === 'string' ? token : '');
    reply.status(200);
    reply.header('content-type', 'video/mp2t');
    reply.header('cache-control', 'no-store');
    const kill = (): void => result.kill();
    reply.raw.once('close', kill);
    result.stream.once('error', () => {
      if (!reply.raw.headersSent) reply.status(502);
      reply.raw.destroy();
    });
    reply.send(result.stream);
  }
}
