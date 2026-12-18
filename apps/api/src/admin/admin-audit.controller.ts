import { Controller, Get, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { AuditLog } from '../audit/audit.schema.js';
import { Roles } from '../common/decorators.js';
import { AdminAuditListDto, AdminAuditQueryDto } from './dto/admin-panel.dto.js';

interface AuditLean {
  _id: unknown;
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Record<string, unknown> | null;
  ip?: string | null;
  createdAt?: Date;
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/audit')
export class AdminAuditController {
  constructor(@InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLog>) {}

  @Get()
  @ApiOkResponse({ type: AdminAuditListDto })
  async list(@Query() query: AdminAuditQueryDto): Promise<AdminAuditListDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const filter: Record<string, unknown> = {};
    if (query.actorId) {
      if (isValidObjectId(query.actorId)) filter.actorId = new Types.ObjectId(query.actorId).toString();
      else filter.actorId = query.actorId;
    }
    if (query.action?.trim()) filter.action = { $regex: query.action.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (query.entityType?.trim()) filter.entityType = query.entityType.trim();
    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) range.$gte = new Date(query.from);
      if (query.to) range.$lte = new Date(query.to);
      filter.createdAt = range;
    }
    const [docs, total] = await Promise.all([
      this.auditModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec() as unknown as Promise<AuditLean[]>,
      this.auditModel.countDocuments(filter).exec(),
    ]);
    return {
      items: docs.map((doc) => ({
        id: String(doc._id),
        actorId: doc.actorId ? String(doc.actorId) : null,
        actorRole: doc.actorRole ?? null,
        action: doc.action,
        entityType: doc.entityType,
        entityId: doc.entityId ? String(doc.entityId) : null,
        changes: doc.changes ?? null,
        ip: doc.ip ?? null,
        createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
      })),
      total,
      page,
      limit,
    };
  }
}
