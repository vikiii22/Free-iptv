import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { AppException } from '../common/app-exception.js';
import { Category } from '../categories/schemas/category.schema.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { User } from '../auth/schemas/user.schema.js';
import type { CreatePlanDto, PlanDto, UpdatePlanDto } from './dto/plan.dto.js';
import { Plan } from './schemas/plan.schema.js';

interface PlanLike {
  _id: unknown;
  name: string;
  description?: string;
  maxDevices?: number | null;
  allowCatchup?: boolean;
  categoryIds?: Array<Types.ObjectId | string>;
  channelIds?: Array<Types.ObjectId | string>;
  active?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

function iso(value: Date | string | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toPlanDto(plan: PlanLike): PlanDto {
  return {
    id: String(plan._id),
    name: plan.name,
    description: plan.description ?? '',
    maxDevices: plan.maxDevices ?? null,
    allowCatchup: plan.allowCatchup !== false,
    categoryIds: (plan.categoryIds ?? []).map((id) => String(id)),
    channelIds: (plan.channelIds ?? []).map((id) => String(id)),
    active: plan.active !== false,
    createdAt: iso(plan.createdAt),
    updatedAt: iso(plan.updatedAt),
  };
}

@Injectable()
export class PlansService {
  constructor(
    @InjectModel(Plan.name) private readonly planModel: Model<Plan>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Category.name) private readonly categoryModel: Model<Category>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
  ) {}

  async list(): Promise<PlanDto[]> {
    const plans = await this.planModel.find({}).sort({ name: 1, _id: 1 }).lean().exec();
    return plans.map((plan) => toPlanDto(plan as unknown as PlanLike));
  }

  private toObjectId(id: string, code: string, message: string): Types.ObjectId {
    if (!isValidObjectId(id)) throw new AppException(code, 404, message);
    return new Types.ObjectId(id);
  }

  private async validateRefs(categoryIds?: string[], channelIds?: string[]): Promise<void> {
    if (categoryIds !== undefined) {
      const unique = [...new Set(categoryIds)];
      const invalid = unique.filter((id) => !isValidObjectId(id));
      if (invalid.length > 0) throw new AppException('CATEGORY_NOT_FOUND', 400, 'Alguna categoría no existe');
      if (unique.length > 0) {
        const count = await this.categoryModel.countDocuments({ _id: { $in: unique.map((id) => new Types.ObjectId(id)) } }).exec();
        if (count !== unique.length) throw new AppException('CATEGORY_NOT_FOUND', 400, 'Alguna categoría no existe');
      }
    }
    if (channelIds !== undefined) {
      const unique = [...new Set(channelIds)];
      const invalid = unique.filter((id) => !isValidObjectId(id));
      if (invalid.length > 0) throw new AppException('CHANNEL_NOT_FOUND', 400, 'Algún canal no existe');
      if (unique.length > 0) {
        const count = await this.channelModel.countDocuments({ _id: { $in: unique.map((id) => new Types.ObjectId(id)) } }).exec();
        if (count !== unique.length) throw new AppException('CHANNEL_NOT_FOUND', 400, 'Algún canal no existe');
      }
    }
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const filter: Record<string, unknown> = { name };
    if (exceptId && isValidObjectId(exceptId)) filter._id = { $ne: new Types.ObjectId(exceptId) };
    const existing = await this.planModel.findOne(filter).select('_id').lean().exec();
    if (existing) throw new AppException('PLAN_NAME_TAKEN', 409, 'Ya existe un plan con ese nombre');
  }

  async create(dto: CreatePlanDto): Promise<PlanDto> {
    const name = dto.name.trim();
    await this.assertNameFree(name);
    await this.validateRefs(dto.categoryIds, dto.channelIds);
    const plan = await this.planModel.create({
      name,
      description: dto.description?.trim() ?? '',
      maxDevices: dto.maxDevices ?? null,
      allowCatchup: dto.allowCatchup ?? true,
      categoryIds: [...new Set(dto.categoryIds ?? [])].map((id) => new Types.ObjectId(id)),
      channelIds: [...new Set(dto.channelIds ?? [])].map((id) => new Types.ObjectId(id)),
      active: dto.active ?? true,
    });
    return toPlanDto(plan.toObject() as unknown as PlanLike);
  }

  async update(id: string, dto: UpdatePlanDto): Promise<PlanDto> {
    const oid = this.toObjectId(id, 'PLAN_NOT_FOUND', 'Plan no encontrado');
    const plan = await this.planModel.findById(oid).exec();
    if (!plan) throw new AppException('PLAN_NOT_FOUND', 404, 'Plan no encontrado');
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      await this.assertNameFree(name, id);
      plan.name = name;
    }
    if (dto.description !== undefined) plan.description = dto.description.trim();
    if (dto.maxDevices !== undefined) plan.maxDevices = dto.maxDevices;
    if (dto.allowCatchup !== undefined) plan.allowCatchup = dto.allowCatchup;
    if (dto.active !== undefined) plan.active = dto.active;
    if (dto.categoryIds !== undefined || dto.channelIds !== undefined) {
      await this.validateRefs(dto.categoryIds, dto.channelIds);
    }
    if (dto.categoryIds !== undefined) {
      plan.categoryIds = [...new Set(dto.categoryIds)].map((value) => new Types.ObjectId(value));
    }
    if (dto.channelIds !== undefined) {
      plan.channelIds = [...new Set(dto.channelIds)].map((value) => new Types.ObjectId(value));
    }
    await plan.save();
    return toPlanDto(plan.toObject() as unknown as PlanLike);
  }

  async remove(id: string): Promise<void> {
    const oid = this.toObjectId(id, 'PLAN_NOT_FOUND', 'Plan no encontrado');
    const plan = await this.planModel.findById(oid).select('_id').lean().exec();
    if (!plan) throw new AppException('PLAN_NOT_FOUND', 404, 'Plan no encontrado');
    await this.planModel.deleteOne({ _id: oid }).exec();
    await this.userModel.updateMany({ planId: oid }, { $set: { planId: null } }).exec();
  }

  async getActivePlan(planId: string | null | undefined): Promise<PlanDto | null> {
    if (!planId || !isValidObjectId(planId)) return null;
    const plan = await this.planModel.findOne({ _id: new Types.ObjectId(planId), active: true }).lean().exec();
    return plan ? toPlanDto(plan as unknown as PlanLike) : null;
  }

  async resolveForUser(userId: string): Promise<PlanDto | null> {
    if (!isValidObjectId(userId)) return null;
    const user = await this.userModel.findById(userId).select('planId').lean().exec();
    if (!user?.planId) return null;
    return this.getActivePlan(String(user.planId));
  }

  channelFilter(plan: PlanDto | null): Record<string, unknown> {
    if (!plan) return {};
    const categoryIds = plan.categoryIds.filter((id) => isValidObjectId(id));
    const channelIds = plan.channelIds.filter((id) => isValidObjectId(id));
    if (categoryIds.length === 0 && channelIds.length === 0) return {};
    const or: Record<string, unknown>[] = [];
    if (categoryIds.length > 0) {
      or.push({ categoryId: { $in: categoryIds.map((id) => new Types.ObjectId(id)) } });
    }
    if (channelIds.length > 0) {
      or.push({ _id: { $in: channelIds.map((id) => new Types.ObjectId(id)) } });
    }
    return { $or: or };
  }

  canAccessChannel(plan: PlanDto | null, channel: { id: string; categoryId?: string | null }): boolean {
    if (!plan) return true;
    const categoryIds = plan.categoryIds;
    const channelIds = plan.channelIds;
    if (categoryIds.length === 0 && channelIds.length === 0) return true;
    if (channelIds.includes(channel.id)) return true;
    return Boolean(channel.categoryId && categoryIds.includes(channel.categoryId));
  }

  allowCatchup(plan: PlanDto | null): boolean {
    return plan ? plan.allowCatchup !== false : true;
  }
}
