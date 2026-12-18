import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ThemeOverrideRecord, ThemeOverrideSchema } from './theme.schema.js';
import { ThemeService } from './theme.service.js';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: ThemeOverrideRecord.name, schema: ThemeOverrideSchema }]),
  ],
  providers: [ThemeService],
  exports: [ThemeService],
})
export class ThemeModule {}
