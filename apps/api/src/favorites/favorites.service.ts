import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { Favorite, type FavoriteTargetType } from './schemas/favorite.schema.js';

@Injectable()
export class FavoritesService {
  constructor(@InjectModel(Favorite.name) private readonly favoriteModel: Model<Favorite>) {}

  async getFavoriteIds(userId: string, targetType: FavoriteTargetType): Promise<Set<string>> {
    if (!isValidObjectId(userId)) return new Set();
    const docs = await this.favoriteModel
      .find({ userId: new Types.ObjectId(userId), targetType })
      .select('targetId')
      .lean()
      .exec();
    return new Set(docs.map((doc) => String(doc.targetId)));
  }

  async setFavorite(
    userId: string,
    targetType: FavoriteTargetType,
    targetId: string,
    favorite: boolean,
  ): Promise<boolean> {
    const userObjectId = new Types.ObjectId(userId);
    const targetObjectId = new Types.ObjectId(targetId);
    if (favorite) {
      await this.favoriteModel
        .updateOne(
          { userId: userObjectId, targetType, targetId: targetObjectId },
          { $setOnInsert: { userId: userObjectId, targetType, targetId: targetObjectId } },
          { upsert: true },
        )
        .exec();
      return true;
    }
    await this.favoriteModel
      .deleteOne({ userId: userObjectId, targetType, targetId: targetObjectId })
      .exec();
    return false;
  }
}
