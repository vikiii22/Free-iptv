import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { slugify } from '../sources/m3u/m3u.classifier.js';
import { Category, type CategoryType } from './schemas/category.schema.js';

export interface CategoryRef {
  id: string;
  name: string;
  slug: string;
}

@Injectable()
export class CategoriesService {
  constructor(@InjectModel(Category.name) private readonly categoryModel: Model<Category>) {}

  async ensureCategory(
    type: CategoryType,
    rawName: string,
    ownerId: Types.ObjectId | string | null = null,
  ): Promise<CategoryRef> {
    const fallback = type === 'live' ? 'Sin categoría' : 'General';
    const name = rawName.trim() || fallback;
    const slug = slugify(name) || 'sin-categoria';
    const ownerOid =
      ownerId && isValidObjectId(String(ownerId)) ? new Types.ObjectId(String(ownerId)) : null;
    const doc = await this.categoryModel
      .findOneAndUpdate(
        { type, slug, ownerId: ownerOid },
        { $setOnInsert: { ownerId: ownerOid, type, name, slug, sort: 0, visible: true } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
    return { id: String(doc?._id), name: doc?.name ?? name, slug: doc?.slug ?? slug };
  }

  async listByType(
    type: CategoryType,
    ownerId: Types.ObjectId | string | null = null,
  ): Promise<Array<{ id: string; name: string; slug: string; sort: number }>> {
    const ownerOid =
      ownerId && isValidObjectId(String(ownerId)) ? new Types.ObjectId(String(ownerId)) : null;
    const docs = await this.categoryModel
      .find({ type, visible: true, ownerId: ownerOid })
      .sort({ sort: 1, name: 1 })
      .lean()
      .exec();
    return docs.map((doc) => ({ id: String(doc._id), name: doc.name, slug: doc.slug, sort: doc.sort }));
  }
}
