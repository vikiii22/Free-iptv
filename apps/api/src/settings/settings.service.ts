import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { deepMerge, DeepPartial } from '../common/deep-merge.js';
import { DEFAULT_GLOBAL_SETTINGS, GlobalSettings } from './settings.defaults.js';
import { Setting } from './settings.schema.js';

const GLOBAL_KEY = 'global';
const MEMORY_TTL_MS = 5000;

@Injectable()
export class SettingsService {
  private cache: { value: GlobalSettings; expiresAt: number } | null = null;

  constructor(@InjectModel(Setting.name) private readonly settingModel: Model<Setting>) {}

  async getGlobal(): Promise<GlobalSettings> {
    if (this.cache && this.cache.expiresAt > Date.now()) {
      return deepMerge(this.cache.value, undefined);
    }
    const doc = await this.settingModel.findOne({ key: GLOBAL_KEY }).lean().exec();
    const value = deepMerge(DEFAULT_GLOBAL_SETTINGS, doc?.value ?? {});
    this.cache = { value, expiresAt: Date.now() + MEMORY_TTL_MS };
    return deepMerge(value, undefined);
  }

  async getGlobalFresh(): Promise<GlobalSettings> {
    this.invalidate();
    return this.getGlobal();
  }

  async updateGlobal(patch: DeepPartial<GlobalSettings>): Promise<GlobalSettings> {
    const current = await this.getGlobalFresh();
    const next = deepMerge(current, patch);
    await this.settingModel
      .findOneAndUpdate(
        { key: GLOBAL_KEY },
        { $set: { value: next as unknown as Record<string, unknown> } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
    this.cache = { value: next, expiresAt: Date.now() + MEMORY_TTL_MS };
    return deepMerge(next, undefined);
  }

  invalidate(): void {
    this.cache = null;
  }
}
