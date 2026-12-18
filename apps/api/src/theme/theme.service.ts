import { readFileSync } from 'node:fs';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ThemeDefinition } from '@josetev/contracts';
import type { Model } from 'mongoose';
import { CacheService } from '../common/cache.service.js';
import { deepMerge, DeepPartial } from '../common/deep-merge.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { ThemeOverrideRecord } from './theme.schema.js';
import { validateTheme } from './theme.validation.js';

const KEY = 'default';
const CACHE_KEY = 'theme:default:effective';

@Injectable()
export class ThemeService {
  private readonly defaultTheme: ThemeDefinition;

  constructor(
    @InjectModel(ThemeOverrideRecord.name) private readonly themeModel: Model<ThemeOverrideRecord>,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly cache: CacheService,
  ) {
    const parsed: unknown = JSON.parse(readFileSync(env.themeFile, 'utf8'));
    validateTheme(parsed);
    this.defaultTheme = parsed;
  }

  getDefaultTheme(): ThemeDefinition {
    return JSON.parse(JSON.stringify(this.defaultTheme)) as ThemeDefinition;
  }

  async getOverride(): Promise<DeepPartial<ThemeDefinition> | null> {
    const doc = await this.themeModel.findOne({ key: KEY }).lean().exec();
    if (!doc?.override) return null;
    return doc.override as DeepPartial<ThemeDefinition>;
  }

  async getEffectiveTheme(): Promise<ThemeDefinition> {
    const cached = await this.cache.get<ThemeDefinition>(CACHE_KEY);
    if (cached) {
      validateTheme(cached);
      return cached;
    }
    const override = await this.getOverride();
    const effective = deepMerge(this.defaultTheme, override ?? {});
    validateTheme(effective);
    await this.cache.set(CACHE_KEY, effective, 60);
    return effective;
  }

  async setOverride(override: unknown): Promise<ThemeDefinition> {
    if (typeof override !== 'object' || override === null || Array.isArray(override)) {
      throw new AppException('INVALID_THEME', 400, 'Tema inválido', ['override debe ser un objeto']);
    }
    const effective = deepMerge(this.defaultTheme, override);
    validateTheme(effective);
    await this.themeModel
      .findOneAndUpdate(
        { key: KEY },
        { $set: { override: override as Record<string, unknown> } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
    await this.cache.del(CACHE_KEY);
    return effective;
  }

  async resetOverride(): Promise<ThemeDefinition> {
    await this.themeModel.deleteOne({ key: KEY }).exec();
    await this.cache.del(CACHE_KEY);
    return this.getDefaultTheme();
  }
}
