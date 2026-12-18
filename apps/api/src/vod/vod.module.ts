import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaItem, MediaItemSchema } from './schemas/media-item.schema.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: MediaItem.name, schema: MediaItemSchema }])],
  exports: [MongooseModule],
})
export class VodModule {}
