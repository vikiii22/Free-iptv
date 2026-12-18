import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { auditContext } from '../admin/audit-context.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import {
  AdminChannelDto,
  AdminChannelListDto,
  AdminListChannelsQueryDto,
  UpdateAdminChannelDto,
} from '../sources/dto/source.dto.js';
import { ChannelsService } from './channels.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/channels')
export class AdminChannelsController {
  constructor(
    private readonly channelsService: ChannelsService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminChannelListDto })
  async list(@Query() query: AdminListChannelsQueryDto): Promise<AdminChannelListDto> {
    return { items: await this.channelsService.adminList(query) };
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminChannelDto })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminChannelDto,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<AdminChannelDto> {
    const channel = await this.channelsService.adminUpdate(id, dto);
    await this.auditService.log({
      ...auditContext(req, user),
      action: 'channel.update',
      entityType: 'channel',
      entityId: channel.id,
      changes: { ...dto },
    });
    return channel;
  }
}
