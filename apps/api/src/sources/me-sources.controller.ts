import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app-exception.js';
import { CurrentUser } from '../common/decorators.js';
import {
  CreateUrlSourceDto,
  SourceDto,
  SourceListDto,
  SyncNowResponseDto,
  UpdateMySourceDto,
} from './dto/source.dto.js';
import { SourcesService } from './sources.service.js';
import { SourcesSyncService } from './sources.sync.service.js';

const MAX_PERSONAL_SOURCES = 10;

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

@ApiTags('sources')
@ApiBearerAuth()
@Controller('me/sources')
export class MeSourcesController {
  constructor(
    private readonly sourcesService: SourcesService,
    private readonly syncService: SourcesSyncService,
    private readonly auditService: AuditService,
  ) {}

  private async assertOwned(id: string, userId: string): Promise<void> {
    const doc = await this.sourcesService.getDocument(id).catch(() => null);
    if (!doc || !doc.ownerId || String(doc.ownerId) !== userId) {
      throw new AppException('SOURCE_NOT_FOUND', 404, 'Fuente no encontrada');
    }
  }

  private async assertQuota(userId: string): Promise<void> {
    const count = await this.sourcesService.countForOwner(userId);
    if (count >= MAX_PERSONAL_SOURCES) {
      throw new AppException(
        'SOURCE_LIMIT_REACHED',
        409,
        `Has alcanzado el límite de ${MAX_PERSONAL_SOURCES} listas M3U personales`,
      );
    }
  }

  private async trySync(id: string): Promise<void> {
    try {
      await this.syncService.syncSource(id);
    } catch {
      // El error queda registrado en la fuente (lastSyncStatus/lastSyncError).
    }
  }

  private async syncResponse(id: string): Promise<SyncNowResponseDto> {
    const stats = await this.syncService.syncSource(id);
    const source = await this.sourcesService.getDto(id);
    return { source, stats };
  }

  @Get()
  @ApiOkResponse({ type: SourceListDto })
  async list(@CurrentUser() user: AuthUser): Promise<SourceListDto> {
    return { items: await this.sourcesService.listForOwner(user.id) };
  }

  @Post()
  @ApiCreatedResponse({ type: SourceDto })
  async createUrl(
    @Body() dto: CreateUrlSourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<SourceDto> {
    await this.assertQuota(user.id);
    const created = await this.sourcesService.createUrl(dto, user.id, user.id, 1);
    await this.trySync(created.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_source.create',
      entityType: 'source',
      entityId: created.id,
      changes: { name: created.name, type: 'url' },
    });
    return this.sourcesService.getDto(created.id);
  }

  @Post('upload')
  @ApiCreatedResponse({ type: SourceDto })
  async upload(@Req() req: MultipartRequest, @CurrentUser() user: AuthUser): Promise<SourceDto> {
    await this.assertQuota(user.id);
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
    if (file.file?.truncated) {
      throw new AppException('FILE_TOO_LARGE', 413, 'El fichero M3U supera los 10 MB permitidos');
    }
    const name = fieldValue(file.fields, 'name')?.trim() || file.filename?.trim() || 'Mi lista M3U';
    const syncCron = fieldValue(file.fields, 'syncCron')?.trim() || undefined;
    const created = await this.sourcesService.createUpload(
      { name, syncCron, content, filename: file.filename },
      user.id,
      user.id,
      1,
    );
    await this.trySync(created.id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_source.upload',
      entityType: 'source',
      entityId: created.id,
      changes: { name: created.name, type: 'upload' },
    });
    return this.sourcesService.getDto(created.id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: SourceDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateMySourceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<SourceDto> {
    await this.assertOwned(id, user.id);
    const updated = await this.sourcesService.update(id, dto);
    if (dto.url !== undefined || dto.enabled === true) await this.trySync(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_source.update',
      entityType: 'source',
      entityId: id,
      changes: { ...dto, ...(dto.url ? { url: '[actualizada]' } : {}) },
    });
    return this.sourcesService.getDto(id);
  }

  @Put(':id/file')
  @ApiOkResponse({ type: SourceDto })
  async replaceFile(@Param('id') id: string, @Req() req: MultipartRequest, @CurrentUser() user: AuthUser): Promise<SourceDto> {
    await this.assertOwned(id, user.id);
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
    await this.sourcesService.replaceFile(id, content);
    await this.trySync(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_source.replace_file',
      entityType: 'source',
      entityId: id,
    });
    return this.sourcesService.getDto(id);
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Lista personal eliminada' })
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: FastifyRequest): Promise<{ ok: boolean }> {
    await this.assertOwned(id, user.id);
    await this.sourcesService.remove(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_source.delete',
      entityType: 'source',
      entityId: id,
    });
    return { ok: true };
  }

  @Post(':id/sync')
  @HttpCode(200)
  @ApiOkResponse({ type: SyncNowResponseDto })
  async sync(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: FastifyRequest): Promise<SyncNowResponseDto> {
    await this.assertOwned(id, user.id);
    const result = await this.syncResponse(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'user_source.sync',
      entityType: 'source',
      entityId: id,
      changes: { channels: result.stats.channels },
    });
    return result;
  }
}
