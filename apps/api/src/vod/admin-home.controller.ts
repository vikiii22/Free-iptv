import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { auditContext } from '../admin/audit-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import {
  CreateHeroSlideDto,
  CreateHomeRowDto,
  HeroSlideAdminDto,
  HeroSlideListDto,
  HomeRowAdminDto,
  HomeRowListDto,
  UpdateHeroSlideDto,
  UpdateHomeRowDto,
} from './dto/home.dto.js';
import { HomeService } from './home.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/home')
export class AdminHomeController {
  constructor(
    private readonly homeService: HomeService,
    private readonly auditService: AuditService,
  ) {}

  @Get('hero')
  @ApiOkResponse({ type: HeroSlideListDto })
  listHero(): Promise<HeroSlideListDto> {
    return this.homeService.listHero();
  }

  @Post('hero')
  @ApiCreatedResponse({ type: HeroSlideAdminDto })
  async createHero(
    @Body() dto: CreateHeroSlideDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<HeroSlideAdminDto> {
    const created = await this.homeService.createHero(dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'home.hero.create',
      entityType: 'home_hero',
      entityId: created.id,
      changes: { title: created.title, mediaId: created.mediaId },
    });
    return created;
  }

  @Patch('hero/:id')
  @ApiOkResponse({ type: HeroSlideAdminDto })
  async updateHero(
    @Param('id') id: string,
    @Body() dto: UpdateHeroSlideDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<HeroSlideAdminDto> {
    const updated = await this.homeService.updateHero(id, dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'home.hero.update',
      entityType: 'home_hero',
      entityId: id,
      changes: { ...dto },
    });
    return updated;
  }

  @Delete('hero/:id')
  @ApiOkResponse({ description: 'Slide eliminado' })
  async deleteHero(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.homeService.deleteHero(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'home.hero.delete',
      entityType: 'home_hero',
      entityId: id,
    });
    return { ok: true };
  }

  @Get('rows')
  @ApiOkResponse({ type: HomeRowListDto })
  listRows(): Promise<HomeRowListDto> {
    return this.homeService.listRows();
  }

  @Post('rows')
  @ApiCreatedResponse({ type: HomeRowAdminDto })
  async createRow(
    @Body() dto: CreateHomeRowDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<HomeRowAdminDto> {
    const created = await this.homeService.createRow(dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'home.row.create',
      entityType: 'home_row',
      entityId: created.id,
      changes: { title: created.title, type: created.type },
    });
    return created;
  }

  @Patch('rows/:id')
  @ApiOkResponse({ type: HomeRowAdminDto })
  async updateRow(
    @Param('id') id: string,
    @Body() dto: UpdateHomeRowDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<HomeRowAdminDto> {
    const updated = await this.homeService.updateRow(id, dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'home.row.update',
      entityType: 'home_row',
      entityId: id,
      changes: { ...dto },
    });
    return updated;
  }

  @Delete('rows/:id')
  @ApiOkResponse({ description: 'Fila eliminada' })
  async deleteRow(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean }> {
    await this.homeService.deleteRow(id);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'home.row.delete',
      entityType: 'home_row',
      entityId: id,
    });
    return { ok: true };
  }
}
