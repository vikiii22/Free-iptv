import { Injectable } from '@nestjs/common';
import { isValidObjectId, Types } from 'mongoose';
import type { FavoriteTargetType } from './schemas/favorite.schema.js';
import { PersonalDataService } from '../users/personal-data.service.js';

export interface AddonFavoriteInput {
  addonId: string;
  addonName: string;
  type: string;
  id: string;
  name: string;
  poster?: string | null;
  description?: string | null;
  releaseInfo?: string | null;
  genres?: string[];
}

export interface AddonFavoriteRecord {
  id: string;
  addonId: string;
  addonName: string;
  type: string;
  name: string;
  poster: string | null;
  description: string | null;
  releaseInfo: string | null;
  genres: string[];
  createdAt: string;
}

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

  async getFavoriteAddons(userId: string): Promise<AddonFavoriteRecord[]> {
    if (!isValidObjectId(userId)) return [];
    const personal = await this.personalData.getPersonal(userId);
    return personal.favorites
      .filter((favorite) => favorite.targetType === 'addon')
      .map((favorite) => ({
        id: String(favorite.targetId),
        addonId: String(favorite.addonId ?? ''),
        addonName: String(favorite.addonName ?? ''),
        type: String(favorite.mediaType ?? 'movie'),
        name: String(favorite.name ?? ''),
        poster: (favorite.poster as string | null) ?? null,
        description: (favorite.description as string | null) ?? null,
        releaseInfo: (favorite.releaseInfo as string | null) ?? null,
        genres: Array.isArray(favorite.genres) ? favorite.genres.map(String) : [],
        createdAt:
          favorite.createdAt instanceof Date
            ? favorite.createdAt.toISOString()
            : new Date(favorite.createdAt ?? Date.now()).toISOString(),
      }))
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  }

  async setAddonFavorite(
    userId: string,
    input: AddonFavoriteInput,
    favorite: boolean,
  ): Promise<boolean> {
    if (!isValidObjectId(userId)) return false;
    return this.personalData.mutatePersonal(userId, (personal) => {
      const existsIndex = personal.favorites.findIndex(
        (item) =>
          item.targetType === 'addon' &&
          String(item.addonId ?? '') === input.addonId &&
          String(item.mediaType ?? '') === input.type &&
          String(item.targetId ?? '') === input.id,
      );
      if (favorite) {
        if (existsIndex < 0) {
          personal.favorites.push({
            _id: new Types.ObjectId(),
            targetType: 'addon',
            targetId: input.id,
            addonId: input.addonId,
            addonName: input.addonName,
            mediaType: input.type,
            name: input.name,
            poster: input.poster ?? null,
            description: input.description ?? null,
            releaseInfo: input.releaseInfo ?? null,
            genres: input.genres ?? [],
            createdAt: new Date(),
          });
        }
        return true;
      }
      if (existsIndex >= 0) {
        personal.favorites.splice(existsIndex, 1);
      }
      return false;
    });
  }
}
