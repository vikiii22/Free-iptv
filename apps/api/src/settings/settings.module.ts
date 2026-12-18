import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Setting, SettingSchema } from './settings.schema.js';
import { SettingsService } from './settings.service.js';

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: Setting.name, schema: SettingSchema }])],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
