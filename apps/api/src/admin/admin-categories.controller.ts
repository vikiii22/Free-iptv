import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { AppException } from '../common/app-exception.js';
import { Category, type CategoryType } from '../categories/schemas/category.schema.js';
import { slugify } from '../sources/m3u/m3u.classifier.js';
import { auditContext } from './audit-context.js';
import {
  AdminCategoryDto,
  AdminCategoryListDto,
  CreateAdminCategoryDto,
  UpdateAdminCategoryDto,
} from './dto/admin-panel.dto.js';

interface CategoryLean {
  _id: unknown;
  type: CategoryType;
  name: string;
  slug: string;
  sort?: number;
  visible?: boolean;
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(
    @InjectModel(Category.name) private readonly categoryModel: Model<Category>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    private readonly auditService: AuditService,
  ) {}

  private toDto(category: CategoryLean, channelsCount = 0): AdminCategoryDto {
    return {
      id: String(category._id),
      type: category.type,
      name: category.name,
      slug: category.slug,
      sort: category.sort ?? 0,
      visible: category.visible !== false,
      channelsCount,
    };
  }

  @Get()
  @ApiOkResponse({ type: AdminCategoryListDto })
  async list(@Query('type') type?: string): Promise<AdminCategoryListDto> {
    const filter: Record<string, unknown> = { ownerId: null };
    if (type && ['live', 'vod', 'genre'].includes(type)) filter.type = type;
    const [docs, counts] = await Promise.all([
      this.categoryModel.find(filter).sort({ type: 1, sort: 1, name: 1 }).lean().exec(),
      this.channelModel
        .aggregate<{ _id: unknown; count: number }>([
          { $match: { ownerId: null, categoryId: { $ne: null } } },
          { $group: { _id: '$categoryId', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);
    const countMap = new Map(counts.map((entry) => [String(entry._id), entry.count]));
    return {
      items: (docs as unknown as CategoryLean[]).map((doc) =>
        this.toDto(doc, countMap.get(String(doc._id)) ?? 0),
      ),
    };
  }

  @Post()
  @ApiCreatedResponse({ type: AdminCategoryDto })
  async create(
    @Body() dto: CreateAdminCategoryDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminCategoryDto> {
    const name = dto.name.trim();
    const slug = slugify(name) || 'sin-categoria';
    const existing = await this.categoryModel.findOne({ ownerId: null, type: dto.type, slug }).lean().exec();
    if (existing) throw new AppException('CATEGORY_EXISTS', 409, 'Ya existe una categoría con ese nombre y tipo');
    const created = await this.categoryModel.create({
      ownerId: null,
      type: dto.type,
      name,
      slug,
      sort: dto.sort ?? 0,
      visible: dto.visible ?? true,
    });
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'category.create',
      entityType: 'category',
      entityId: created._id.toString(),
      changes: { type: created.type, name: created.name },
    });
    return this.toDto(created.toObject() as unknown as CategoryLean, 0);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminCategoryDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminCategoryDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminCategoryDto> {
    if (!isValidObjectId(id)) throw new AppException('CATEGORY_NOT_FOUND', 404, 'Categoría no encontrada');
    const category = await this.categoryModel.findOne({ _id: id, ownerId: null }).exec();
    if (!category) throw new AppException('CATEGORY_NOT_FOUND', 404, 'Categoría no encontrada');
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      const slug = slugify(name) || 'sin-categoria';
      const conflict = await this.categoryModel
        .findOne({ ownerId: null, type: category.type, slug, _id: { $ne: new Types.ObjectId(id) } })
        .select('_id')
        .lean()
        .exec();
      if (conflict) throw new AppException('CATEGORY_EXISTS', 409, 'Ya existe una categoría con ese nombre y tipo');
      category.name = name;
      category.slug = slug;
    }
    if (dto.sort !== undefined) category.sort = dto.sort;
    if (dto.visible !== undefined) category.visible = dto.visible;
    await category.save();
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'category.update',
      entityType: 'category',
      entityId: id,
      changes: { ...dto },
    });
    const count = await this.channelModel.countDocuments({ categoryId: new Types.ObjectId(id) }).exec();
    return this.toDto(category.toObject() as unknown as CategoryLean, count);
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Categoría eliminada' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    if (!isValidObjectId(id)) throw new AppException('CATEGORY_NOT_FOUND', 404, 'Categoría no encontrada');
    const category = await this.categoryModel.findOne({ _id: id, ownerId: null }).select('_id').lean().exec();
    if (!category) throw new AppException('CATEGORY_NOT_FOUND', 404, 'Categoría no encontrada');
    const inUse = await this.channelModel.countDocuments({ categoryId: new Types.ObjectId(id) }).exec();
    if (inUse > 0) throw new AppException('CATEGORY_IN_USE', 409, 'La categoría tiene canales asignados');
    await this.categoryModel.deleteOne({ _id: id }).exec();
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'category.delete',
      entityType: 'category',
      entityId: id,
    });
    return { ok: true };
  }
}
