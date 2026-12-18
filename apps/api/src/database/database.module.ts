import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ENV } from '../config/config.module.js';
import { EnvConfig } from '../config/env.js';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: EnvConfig) => ({
        uri: env.mongoUri,
        autoIndex: true,
      }),
    }),
  ],
})
export class DatabaseModule {}
