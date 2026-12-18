import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Body, Controller, Delete, Get, Inject, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { ThemeService } from '../theme/theme.service.js';
import { auditContext } from './audit-context.js';
import {
  AdminAppearanceResponseDto,
  AppearanceResponseDto,
  UpdateAppearanceDto,
} from './dto/admin.dto.js';
import { AppearanceAssetDto } from './dto/admin-panel.dto.js';

interface IncomingAsset {
  filename?: string;
  mimetype?: string;
  fields?: Record<string, unknown>;
  file?: { truncated?: boolean };
  toBuffer: () => Promise<Buffer>;
}

type AssetRequest = FastifyRequest & { file?: () => Promise<IncomingAsset | undefined> };

const ASSET_EXTENSIONS: Record<string, string> = {
  png: 'png',
  jpg: 'jpg',
  jpeg: 'jpg',
  webp: 'webp',
  svg: 'svg',
  ico: 'ico',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
};

function assetField(fields: IncomingAsset['fields'], key: string): string | undefined {
  const raw = fields?.[key];
  if (raw === undefined || raw === null) return undefined;
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (first && typeof first === 'object' && 'value' in first) {
    const value = (first as { value?: unknown }).value;
    return typeof value === 'string' ? value : undefined;
  }
  return typeof first === 'string' ? first : undefined;
}

function looksDangerousSvg(content: string): boolean {
  const lower = content.toLowerCase();
  return (
    lower.includes('<script') ||
    lower.includes('javascript:') ||
    lower.includes('<foreignobject') ||
    /\son[a-z]+\s*=/.test(lower) ||
    lower.includes('<!entity')
  );
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/appearance')
export class AdminAppearanceController {
  constructor(
    private readonly themeService: ThemeService,
    private readonly auditService: AuditService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminAppearanceResponseDto })
  async getAppearance(): Promise<AdminAppearanceResponseDto> {
    const [theme, override, defaults] = await Promise.all([
      this.themeService.getEffectiveTheme(),
      this.themeService.getOverride(),
      Promise.resolve(this.themeService.getDefaultTheme()),
    ]);
    return { theme, override: (override as Record<string, unknown> | null) ?? null, defaults };
  }

  @Put()
  @Roles('admin')
  @ApiOkResponse({ type: AppearanceResponseDto })
  async updateAppearance(
    @Body() dto: UpdateAppearanceDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AppearanceResponseDto> {
    const theme = await this.themeService.setOverride(dto.override);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'appearance.update',
      entityType: 'theme',
      entityId: 'default',
      changes: { override: dto.override },
    });
    return { theme };
  }

  @Delete()
  @Roles('admin')
  @ApiOkResponse({ type: AppearanceResponseDto })
  async resetAppearance(
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AppearanceResponseDto> {
    const theme = await this.themeService.resetOverride();
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'appearance.reset',
      entityType: 'theme',
      entityId: 'default',
      changes: { reset: true },
    });
    return { theme };
  }

  @Post('assets')
  @ApiOkResponse({ type: AppearanceAssetDto })
  async uploadAsset(
    @Req() req: AssetRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<AppearanceAssetDto> {
    const file = typeof req.file === 'function' ? await req.file() : undefined;
    if (!file) throw new AppException('FILE_REQUIRED', 400, 'Adjunta una imagen en el campo "file"');
    const kind = (assetField(file.fields, 'kind') ?? '').trim().toLowerCase();
    if (!['logo', 'favicon', 'background'].includes(kind)) {
      throw new AppException('VALIDATION_ERROR', 400, 'kind debe ser logo, favicon o background');
    }
    const rawName = file.filename ?? '';
    const extRaw = rawName.includes('.') ? rawName.slice(rawName.lastIndexOf('.') + 1).toLowerCase() : '';
    const ext = ASSET_EXTENSIONS[extRaw] ?? ASSET_EXTENSIONS[(file.mimetype ?? '').toLowerCase()];
    if (!ext) {
      throw new AppException('INVALID_FILE_TYPE', 400, 'Formato no permitido: usa png, jpg, webp, svg o ico');
    }
    let buffer: Buffer;
    try {
      buffer = await file.toBuffer();
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'FST_REQ_FILE_TOO_LARGE' || code === 'FST_FILES_LIMIT') {
        throw new AppException('FILE_TOO_LARGE', 413, 'La imagen supera los 2 MB permitidos');
      }
      throw error;
    }
    if (file.file?.truncated || buffer.length > 2 * 1024 * 1024) {
      throw new AppException('FILE_TOO_LARGE', 413, 'La imagen supera los 2 MB permitidos');
    }
    if (buffer.length === 0) throw new AppException('INVALID_FILE', 400, 'El fichero está vacío');
    if (ext === 'svg' && looksDangerousSvg(buffer.toString('utf8'))) {
      throw new AppException('INVALID_FILE', 400, 'El SVG contiene contenido no permitido');
    }
    const brandDir = resolve(this.env.uploadDir, 'brand');
    await mkdir(brandDir, { recursive: true });
    const filename = `${kind}-${Date.now()}.${ext}`;
    await writeFile(resolve(brandDir, filename), buffer);
    const url = `/uploads/brand/${filename}`;
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'appearance.asset',
      entityType: 'theme',
      entityId: 'asset',
      changes: { kind, url, bytes: buffer.length },
    });
    return { url, kind, filename };
  }
}
