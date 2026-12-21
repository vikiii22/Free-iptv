import { Injectable } from '@nestjs/common';
import { isValidObjectId, Types } from 'mongoose';
import type { FavoriteTargetType } from './schemas/favorite.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';

@Injectable()
export class FavoritesService {
  constructor(private readonly personalData: PersonalDataService) {}

  async getFavoriteIds(userId: string, targetType: FavoriteTargetType): Promise<Set<string>> {
    if (!isValidObjectId(userId)) return new Set();
    const personal = await this.personalData.getPersonal(userId);
    return new Set(
      personal.favorites
        .filter((favorite) => favorite.targetType === targetType && favorite.targetId)
        .map((favorite) => String(favorite.targetId)),
    );
  }

  async setFavorite(
    userId: string,
    targetType: FavoriteTargetType,
    targetId: string,
    favorite: boolean,
  ): Promise<boolean> {
    if (!isValidObjectId(userId) || !isValidObjectId(targetId)) return false;
    const targetObjectId = new Types.ObjectId(targetId);
    return this.personalData.mutatePersonal(userId, (personal) => {
      if (favorite) {
        const exists = personal.favorites.some(
          (item) =>
            item.targetType === targetType && String(item.targetId) === String(targetObjectId),
        );
        if (!exists) {
          personal.favorites.push({
            _id: new Types.ObjectId(),
            targetType,
            targetId: targetObjectId,
            createdAt: new Date(),
          });
        }
        return true;
      }
      personal.favorites = personal.favorites.filter(
        (item) =>
          !(item.targetType === targetType && String(item.targetId) === String(targetObjectId)),
      );
      return false;
    });
  }
}
