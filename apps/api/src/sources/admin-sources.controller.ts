import {
  Body,
  Controller,
  Delete,
  Get,
  Put,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { AppException } from '../common/app-exception.js';
import {
  CreateUrlSourceDto,
  SourceDto,
  SourceListDto,
  SyncNowResponseDto,
  UpdateSourceDto,
} from './dto/source.dto.js';
import { SourcesService } from './sources.service.js';
import { SourcesSyncService } from './sources.sync.service.js';

interface IncomingFile {
  filename?: string;
  fields?: Record<string, unknown>;
  file?: { truncated?: boolean };
  toBuffer: () => Promise<Buffer>;
}

type MultipartRequest = FastifyRequest & { file?: () => Promise<IncomingFile | undefined> };

function fieldValue(fields: IncomingFile['fields'], key: string): string | undefined {
  const raw = fields?.[key];
  if (raw === undefined || raw === null) return undefined;
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first && typeof first === 'object' && 'value' in first) {
    const value = (first as { value?: unknown }).value;
    return typeof value === 'string' ? value : undefined;
  }
  return typeof first === 'string' ? first : undefined;
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/sources')
export class AdminSourcesController {
  constructor(
    private readonly sourcesService: SourcesService,
    private readonly syncService: SourcesSyncService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: SourceListDto })
  async list(): Promise<SourceListDto> {
    return { items: await this.sourcesService.list() };
  }

  @Post()
  @ApiCreatedResponse({ type: SourceDto })
  async createUrl(
    @Body() dto: CreateUrlSourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<SourceDto> {
    const created = await this.sourcesService.createUrl(dto, user.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'source.create',
      entityType: 'source',
      entityId: created.id,
      changes: { name: created.name, type: created.type, priority: created.priority, syncCron: created.syncCron },
    });
    return created;
  }

  @Post('upload')
  @ApiCreatedResponse({ type: SourceDto })
  async upload(
    @Req() req: MultipartRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<SourceDto> {
    const file = typeof req.file === 'function' ? await req.file() : undefined;
    if (!file) {
      throw new AppException('FILE_REQUIRED', 400, 'Adjunta un fichero M3U en el campo "file"');
    }
    let content: Buffer;
    try {
      content = await file.toBuffer();
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'FST_REQ_FILE_TOO_LARGE' || code === 'FST_FILES_LIMIT') {
        throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
      }
      throw error;
    }
    if (file.file?.truncated) {
      throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
    }
    const fields = file.fields;
    const name = fieldValue(fields, 'name')?.trim() ?? '';
    if (!name) throw new AppException('VALIDATION_ERROR', 400, 'El campo name es obligatorio');
    const syncCron = fieldValue(fields, 'syncCron')?.trim() || undefined;
    const priorityRaw = fieldValue(fields, 'priority')?.trim();
    let priority: number | undefined;
    if (priorityRaw !== undefined && priorityRaw !== '') {
      if (!/^\d+$/.test(priorityRaw) || Number(priorityRaw) > 10000) {
        throw new AppException('VALIDATION_ERROR', 400, 'priority debe ser un entero entre 0 y 10000');
      }
      priority = Number(priorityRaw);
    }
    const enabledRaw = fieldValue(fields, 'enabled')?.trim().toLowerCase();
    let enabled: boolean | undefined;
    if (enabledRaw !== undefined && enabledRaw !== '') {
      if (['true', '1'].includes(enabledRaw)) enabled = true;
      else if (['false', '0'].includes(enabledRaw)) enabled = false;
      else throw new AppException('VALIDATION_ERROR', 400, 'enabled debe ser true o false');
    }

    const created = await this.sourcesService.createUpload(
      { name, syncCron, priority, enabled, content, filename: file.filename },
      user.id,
    );
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'source.create',
      entityType: 'source',
      entityId: created.id,
      changes: { name: created.name, type: created.type, priority: created.priority, syncCron: created.syncCron },
    });
    return created;
  }

  @Patch(':id')
  @ApiOkResponse({ type: SourceDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<SourceDto> {
    const updated = await this.sourcesService.update(id, dto);
    const changes: Record<string, unknown> = { ...dto };
    if (dto.url !== undefined) changes.url = '[actualizada]';
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'source.update',
      entityType: 'source',
      entityId: id,
      changes,
    });
    return updated;
  }

  @Put(':id/file')
  @ApiOkResponse({ type: SourceDto })
  async replaceFile(
    @Param('id') id: string,
    @Req() req: MultipartRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<SourceDto> {
    const file = typeof req.file === 'function' ? await req.file() : undefined;
    if (!file) throw new AppException('FILE_REQUIRED', 400, 'Adjunta un fichero M3U en el campo "file"');
    let content: Buffer;
    try {
      content = await file.toBuffer();
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'FST_REQ_FILE_TOO_LARGE' || code === 'FST_FILES_LIMIT') {
        throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
      }
      throw error;
    }
    if (file.file?.truncated) throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
    const updated = await this.sourcesService.replaceFile(id, content);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'source.replace_file',
      entityType: 'source',
      entityId: id,
    });
    return updated;
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Fuente eliminada; sus ofertas dejan de estar disponibles' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.sourcesService.remove(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'source.delete',
      entityType: 'source',
      entityId: id,
    });
    return { ok: true };
  }

  @Post(':id/sync')
  @HttpCode(200)
  @ApiOkResponse({ type: SyncNowResponseDto })
  async syncNow(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<SyncNowResponseDto> {
    const stats = await this.syncService.syncSource(id);
    const source = await this.sourcesService.getDto(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'source.sync',
      entityType: 'source',
      entityId: id,
      changes: { channels: stats.channels, movies: stats.movies, series: stats.series },
    });
    return { source, stats };
  }
}
