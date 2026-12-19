import { Injectable } from '@nestjs/common';
import { AppException } from '../common/app-exception.js';
import type { Addon, AddonContext, AddonStream } from './addon.types.js';
import { LibraryAddon } from './library.addon.js';

export interface ResolvedAddonStream {
  addonId: string;
  addonName: string;
  stream: AddonStream;
}

export function addonSupports(addon: Addon, resource: string, type: string, id: string): boolean {
  const entries = addon.manifest.resources.filter((entry) =>
    typeof entry === 'string' ? entry === resource : entry.name === resource,
  );
  if (entries.length === 0) return false;
  return entries.some((entry) => {
    if (typeof entry === 'string') {
      const types = addon.manifest.types;
      const prefixes = addon.manifest.idPrefixes;
      return types.includes(type) && (!prefixes || prefixes.some((prefix) => id.startsWith(prefix)));
    }
    const types = entry.types ?? addon.manifest.types;
    const prefixes = entry.idPrefixes ?? addon.manifest.idPrefixes;
    return types.includes(type) && (!prefixes || prefixes.some((prefix) => id.startsWith(prefix)));
  });
}

@Injectable()
export class AddonRegistry {
  private readonly addons = new Map<string, Addon>();

  constructor(libraryAddon: LibraryAddon) {
    this.register(libraryAddon);
  }

  register(addon: Addon): void {
    this.addons.set(addon.manifest.id, addon);
  }

  unregister(addonId: string): void {
    this.addons.delete(addonId);
  }

  get(addonId: string): Addon | undefined {
    return this.addons.get(addonId);
  }

  list(): Addon[] {
    return [...this.addons.values()];
  }

  async stream(type: string, id: string, context?: AddonContext): Promise<ResolvedAddonStream[]> {
    const results: ResolvedAddonStream[] = [];
    for (const addon of this.addons.values()) {
      if (addon.ownerId && addon.ownerId !== context?.userId) continue;
      if (!addon.stream || !addonSupports(addon, 'stream', type, id)) continue;
      try {
        const response = await addon.stream(type, id, context);
        for (const stream of response.streams ?? []) {
          results.push({ addonId: addon.manifest.id, addonName: addon.manifest.name, stream });
        }
      } catch {
        // Un addon que falla no debe impedir que respondan los demás.
      }
    }
    return results;
  }

  async meta(type: string, id: string, context?: AddonContext): Promise<{ addonId: string; meta: unknown }> {
    for (const addon of this.addons.values()) {
      if (addon.ownerId && addon.ownerId !== context?.userId) continue;
      if (!addon.meta || !addonSupports(addon, 'meta', type, id)) continue;
      try {
        const response = await addon.meta(type, id, context);
        return { addonId: addon.manifest.id, meta: response.meta };
      } catch (error) {
        if (error instanceof AppException && error.code !== 'ADDON_META_NOT_FOUND') throw error;
      }
    }
    throw new AppException('ADDON_META_NOT_FOUND', 404, 'No se encontró la ficha solicitada');
  }
}
