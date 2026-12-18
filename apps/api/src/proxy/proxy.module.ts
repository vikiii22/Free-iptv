import { Module } from '@nestjs/common';
import { ProxyController } from './proxy.controller.js';
import { ProxyTokenService } from './proxy-token.service.js';
import { ProxyService } from './proxy.service.js';

@Module({
  controllers: [ProxyController],
  providers: [ProxyTokenService, ProxyService],
  exports: [ProxyTokenService, ProxyService],
})
export class ProxyModule {}
