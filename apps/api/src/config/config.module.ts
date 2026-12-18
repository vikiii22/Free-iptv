import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EnvConfig, loadEnv } from './env.js';

export const ENV = Symbol('ENV_CONFIG');

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
  ],
  providers: [
    {
      provide: ENV,
      useFactory: (): EnvConfig => loadEnv(process.env),
    },
  ],
  exports: [ENV],
})
export class AppConfigModule {}
