import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FavoritesService } from './favorites.service.js';
import { Favorite, FavoriteSchema } from './schemas/favorite.schema.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Favorite.name, schema: FavoriteSchema }])],
  providers: [FavoritesService],
  exports: [FavoritesService, MongooseModule],
})
export class FavoritesModule {}
