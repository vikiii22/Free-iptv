import { Module } from '@nestjs/common';
import { FavoritesService } from './favorites.service.js';

@Module({
  providers: [FavoritesService],
  exports: [FavoritesService],
})
export class FavoritesModule {}
