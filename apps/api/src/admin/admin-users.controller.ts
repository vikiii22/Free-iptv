import { Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { isValidObjectId, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { toPublicUser } from '../auth/auth.mapper.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PublicUserDto } from '../auth/dto/auth-responses.dto.js';
import { User } from '../auth/schemas/user.schema.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { AppException } from '../common/app-exception.js';
import { auditContext } from './audit-context.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin', 'support')
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly auditService: AuditService,
  ) {}

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOkResponse({ type: PublicUserDto, description: 'Usuario aprobado y activado' })
  async approve(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
  ): Promise<PublicUserDto> {
    if (!isValidObjectId(id)) {
      throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    }
    const user = await this.userModel.findById(id).exec();
    if (!user) throw new AppException('USER_NOT_FOUND', 404, 'Usuario no encontrado');
    if (user.status !== 'pending_approval' && user.status !== 'pending_verification') {
      throw new AppException('USER_NOT_PENDING', 409, 'El usuario no está pendiente de aprobación');
    }
    user.status = 'active';
    if (!user.emailVerifiedAt) user.emailVerifiedAt = new Date();
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpiresAt = null;
    await user.save();
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.approve',
      entityType: 'user',
      entityId: user._id.toString(),
      changes: { status: 'active' },
    });
    return toPublicUser(user);
  }
}
