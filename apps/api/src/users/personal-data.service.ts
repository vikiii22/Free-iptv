import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { AddonRecord } from '../addons/schemas/addon.schema.js';
import { User } from '../auth/schemas/user.schema.js';
import { Category } from '../categories/schemas/category.schema.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { Favorite } from '../favorites/schemas/favorite.schema.js';
import { Source } from '../sources/schemas/source.schema.js';

export type PersonalDoc = Record<string, any>;

export interface PersonalData {
  sources: PersonalDoc[];
  categories: PersonalDoc[];
  channels: PersonalDoc[];
  addons: PersonalDoc[];
  favorites: PersonalDoc[];
}

export interface PersonalUserRecord {
  userId: string;
  email: string | null;
  username: string | null;
  sources: PersonalDoc[];
  categories: PersonalDoc[];
  channels: PersonalDoc[];
  addons: PersonalDoc[];
  favorites: PersonalDoc[];
}

function emptyPersonal(): PersonalData {
  return { sources: [], categories: [], channels: [], addons: [], favorites: [] };
}

function cleanArray(value: unknown): PersonalDoc[] {
  if (!Array.isArray(value)) return [];
  const result: PersonalDoc[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as PersonalDoc;
    if (!raw._id) continue;
    const clone: PersonalDoc = { ...raw };
    delete clone.ownerId;
    result.push(clone);
  }
  return result;
}

function storageDoc(doc: PersonalDoc): PersonalDoc {
  const clone: PersonalDoc = { ...doc };
  delete clone.ownerId;
  return clone;
}

/**
 * Almacén de los datos propios de cada usuario (fuentes M3U, categorías y canales)
 * dentro de su documento en `users`. Las colecciones globales solo conservan
 * documentos con ownerId = null.
 */
@Injectable()
export class PersonalDataService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PersonalDataService.name);
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Source.name) private readonly sourceModel: Model<Source>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(Category.name) private readonly categoryModel: Model<Category>,
    @InjectModel(AddonRecord.name) private readonly addonModel: Model<AddonRecord>,
    @InjectModel(Favorite.name) private readonly favoriteModel: Model<Favorite>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const migrated = await this.migrateLegacyPersonalData();
      if (migrated.users > 0) {
        this.logger.log(
          `Datos personales migrados a users: ${migrated.sources} fuentes, ${migrated.categories} categorías, ${migrated.channels} canales, ${migrated.addons} addons, ${migrated.favorites} favoritos (${migrated.users} usuarios)`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `No se pudieron migrar los datos personales a users: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async runExclusive<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(operation);
    const marker = result.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(key, marker);
    try {
      return await result;
    } finally {
      if (this.queues.get(key) === marker) this.queues.delete(key);
    }
  }

  async getPersonal(userId: string): Promise<PersonalData> {
    if (!isValidObjectId(userId)) return emptyPersonal();
    const doc = await this.userModel.collection.findOne(
      { _id: new Types.ObjectId(userId) },
      { projection: { sources: 1, categories: 1, channels: 1, addons: 1, favorites: 1 } },
    );
    if (!doc) return emptyPersonal();
    return {
      sources: cleanArray((doc as PersonalDoc).sources),
      categories: cleanArray((doc as PersonalDoc).categories),
      channels: cleanArray((doc as PersonalDoc).channels),
      addons: cleanArray((doc as PersonalDoc).addons),
      favorites: cleanArray((doc as PersonalDoc).favorites),
    };
  }

  /** Ejecuta una mutación serializada por usuario y persiste fuentes/categorías/canales. */
  async mutatePersonal<T>(userId: string, fn: (personal: PersonalData) => T | Promise<T>): Promise<T> {
    if (!isValidObjectId(userId)) throw new Error('Usuario no válido');
    const userOid = new Types.ObjectId(userId);
    return this.runExclusive(`user:${userId}`, async () => {
      const exists = await this.userModel.collection.findOne({ _id: userOid }, { projection: { _id: 1 } });
      if (!exists) throw new Error('Usuario no encontrado');
      const personal = await this.getPersonal(userId);
      const result = await fn(personal);
      await this.userModel.collection.updateOne(
        { _id: userOid },
        {
          $set: {
            sources: personal.sources.map(storageDoc),
            categories: personal.categories.map(storageDoc),
            channels: personal.channels.map(storageDoc),
            addons: personal.addons.map(storageDoc),
            favorites: personal.favorites.map(storageDoc),
            updatedAt: new Date(),
          },
        },
      );
      return result;
    });
  }

  async findUserBySourceId(sourceId: string): Promise<PersonalUserRecord | null> {
    if (!isValidObjectId(sourceId)) return null;
    return this.findUserByArrayElement('sources._id', new Types.ObjectId(sourceId));
  }

  async findUserByChannelId(channelId: string): Promise<PersonalUserRecord | null> {
    if (!isValidObjectId(channelId)) return null;
    return this.findUserByArrayElement('channels._id', new Types.ObjectId(channelId));
  }

  private async findUserByArrayElement(field: string, value: Types.ObjectId): Promise<PersonalUserRecord | null> {
    const doc = (await this.userModel.collection.findOne(
      { [field]: value },
      { projection: { email: 1, username: 1, sources: 1, categories: 1, channels: 1, addons: 1, favorites: 1 } },
    )) as PersonalDoc | null;
    if (!doc) return null;
    return {
      userId: String(doc._id),
      email: doc.email ? String(doc.email) : null,
      username: doc.username ? String(doc.username) : null,
      sources: cleanArray(doc.sources),
      categories: cleanArray(doc.categories),
      channels: cleanArray(doc.channels),
      addons: cleanArray(doc.addons),
      favorites: cleanArray(doc.favorites),
    };
  }

  async findUserByAddonId(addonId: string): Promise<PersonalUserRecord | null> {
    if (!isValidObjectId(addonId)) return null;
    return this.findUserByArrayElement('addons._id', new Types.ObjectId(addonId));
  }

  async listUsersWithPersonal(): Promise<PersonalUserRecord[]> {
    const docs = (await this.userModel.collection
      .find(
        {},
        { projection: { email: 1, username: 1, sources: 1, categories: 1, channels: 1, addons: 1, favorites: 1 } },
      )
      .toArray()) as PersonalDoc[];
    return docs
      .map((doc) => ({
        userId: String(doc._id),
        email: doc.email ? String(doc.email) : null,
        username: doc.username ? String(doc.username) : null,
        sources: cleanArray(doc.sources),
        categories: cleanArray(doc.categories),
        channels: cleanArray(doc.channels),
        addons: cleanArray(doc.addons),
        favorites: cleanArray(doc.favorites),
      }))
      .filter(
        (user) =>
          user.sources.length > 0 ||
          user.categories.length > 0 ||
          user.channels.length > 0 ||
          user.addons.length > 0 ||
          user.favorites.length > 0,
      );
  }

  /**
   * Migra documentos personales de las colecciones antiguas (ownerId != null) al
   * documento del usuario. También limpia entradas inválidas manuales.
   */
  async migrateLegacyPersonalData(): Promise<{
    users: number;
    sources: number;
    categories: number;
    channels: number;
    addons: number;
    favorites: number;
  }> {
    const [legacySources, legacyChannels, legacyCategories, legacyAddons, legacyFavorites] = await Promise.all([
      this.sourceModel.collection.find({ ownerId: { $ne: null } }).toArray(),
      this.channelModel.collection.find({ ownerId: { $ne: null } }).toArray(),
      this.categoryModel.collection.find({ ownerId: { $ne: null } }).toArray(),
      this.addonModel.collection.find({ ownerId: { $ne: null } }).toArray(),
      this.favoriteModel.collection.find({}).toArray(),
    ]);
    const groups = new Map<
      string,
      {
        sources: PersonalDoc[];
        channels: PersonalDoc[];
        categories: PersonalDoc[];
        addons: PersonalDoc[];
        favorites: PersonalDoc[];
      }
    >();
    const groupFor = (ownerId: unknown) => {
      const key = String(ownerId);
      let group = groups.get(key);
      if (!group) {
        group = { sources: [], channels: [], categories: [], addons: [], favorites: [] };
        groups.set(key, group);
      }
      return group;
    };
    const strip = (doc: PersonalDoc, field: 'ownerId' | 'userId' = 'ownerId'): PersonalDoc => {
      const clone: PersonalDoc = { ...doc };
      delete clone[field];
      return clone;
    };
    for (const source of legacySources as PersonalDoc[]) groupFor(source.ownerId).sources.push(strip(source));
    for (const channel of legacyChannels as PersonalDoc[]) groupFor(channel.ownerId).channels.push(strip(channel));
    for (const category of legacyCategories as PersonalDoc[]) groupFor(category.ownerId).categories.push(strip(category));
    for (const addon of legacyAddons as PersonalDoc[]) groupFor(addon.ownerId).addons.push(strip(addon));
    for (const favorite of legacyFavorites as PersonalDoc[]) {
      groupFor(favorite.userId).favorites.push(strip(favorite, 'userId'));
    }

    let users = 0;
    for (const [userId, legacy] of groups) {
      if (!isValidObjectId(userId)) continue;
      const userOid = new Types.ObjectId(userId);
      const existing = (await this.userModel.collection.findOne(
        { _id: userOid },
        { projection: { sources: 1, categories: 1, channels: 1, addons: 1, favorites: 1 } },
      )) as PersonalDoc | null;
      if (!existing) continue;
      const merge = (current: unknown, incoming: PersonalDoc[]): PersonalDoc[] => {
        const map = new Map<string, PersonalDoc>();
        for (const doc of cleanArray(current)) map.set(String(doc._id), doc);
        for (const doc of incoming) map.set(String(doc._id), doc);
        return [...map.values()];
      };
      const sources = merge(existing.sources, legacy.sources);
      const categories = merge(existing.categories, legacy.categories);
      const channels = merge(existing.channels, legacy.channels);
      const addons = merge(existing.addons, legacy.addons);
      const favorites = merge(existing.favorites, legacy.favorites);
      await this.userModel.collection.updateOne(
        { _id: userOid },
        { $set: { sources, categories, channels, addons, favorites, updatedAt: new Date() } },
      );
      users += 1;
    }

    if (legacySources.length > 0) {
      await this.sourceModel.collection.deleteMany({
        _id: { $in: (legacySources as PersonalDoc[]).map((doc) => doc._id) },
      });
    }
    if (legacyChannels.length > 0) {
      await this.channelModel.collection.deleteMany({
        _id: { $in: (legacyChannels as PersonalDoc[]).map((doc) => doc._id) },
      });
    }
    if (legacyCategories.length > 0) {
      await this.categoryModel.collection.deleteMany({
        _id: { $in: (legacyCategories as PersonalDoc[]).map((doc) => doc._id) },
      });
    }
    if (legacyAddons.length > 0) {
      await this.addonModel.collection.deleteMany({
        _id: { $in: (legacyAddons as PersonalDoc[]).map((doc) => doc._id) },
      });
    }
    if (legacyFavorites.length > 0) {
      await this.favoriteModel.collection.deleteMany({
        _id: { $in: (legacyFavorites as PersonalDoc[]).map((doc) => doc._id) },
      });
    }

    for (const field of ['sources', 'categories', 'channels', 'addons', 'favorites'] as const) {
      await this.userModel.collection.updateMany(
        { [field]: { $exists: false } },
        { $set: { [field]: [] } },
      );
    }
    await this.userModel.collection.updateMany(
      { playerSettings: { $exists: false } },
      { $set: { playerSettings: { liveBufferSeconds: 30 } } },
    );

    return {
      users,
      sources: legacySources.length,
      categories: legacyCategories.length,
      channels: legacyChannels.length,
      addons: legacyAddons.length,
      favorites: legacyFavorites.length,
    };
  }
}
