import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, Roles } from '../common/decorators.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { AuthService, type AuthResult } from './auth.service.js';
import {
  CSRF_COOKIE,
  IMPERSONATION_COOKIE,
  REFRESH_COOKIE,
} from './auth.types.js';
import type { AuthUser, ClientMode, RequestMeta } from './auth.types.js';
import { isValidCsrf } from './csrf.js';
import { AuditService } from '../audit/audit.service.js';
import { auditContext } from '../admin/audit-context.js';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  ImpersonateUserDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  StopImpersonationDto,
  UpdateMeDto,
  VerifyEmailDto,
} from './dto/auth.dto.js';
import {
  ChangePasswordResponseDto,
  ForgotPasswordResponseDto,
  LoginResponseDto,
  LogoutAllResponseDto,
  LogoutResponseDto,
  PublicUserDto,
  RegisterResponseDto,
  ResendVerificationResponseDto,
  SessionListDto,
  VerifyEmailResponseDto,
} from './dto/auth-responses.dto.js';

function header(req: FastifyRequest, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function isNative(req: FastifyRequest): boolean {
  return header(req, 'x-client-platform') === 'native';
}

function clientMode(req: FastifyRequest): ClientMode {
  return isNative(req) ? 'native' : 'web';
}

function requestMeta(req: FastifyRequest): RequestMeta {
  return { ip: req.ip ?? '', userAgent: header(req, 'user-agent') ?? '' };
}

import {
  buildAuthCookieHeaders,
  expiredAuthCookies,
  expiredImpersonationCookie,
  impersonationCookie,
  readCookie,
  setResponseCookies,
} from './cookies.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(ENV) private readonly env: EnvConfig,
    private readonly auditService: AuditService,
  ) {}

  private setAuthCookies(reply: FastifyReply, result: AuthResult, extra: string[] = []): void {
    setResponseCookies(reply, buildAuthCookieHeaders(this.env.isProduction, result, extra));
  }

  private clearAuthCookies(reply: FastifyReply): void {
    setResponseCookies(reply, expiredAuthCookies(this.env.isProduction, [expiredImpersonationCookie(this.env.isProduction)]));
  }

  private webResponse(result: AuthResult): LoginResponseDto {
    return {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      csrfToken: result.csrfToken,
      impersonatedBy: result.impersonatedBy ?? null,
    };
  }

  private nativeResponse(result: AuthResult): LoginResponseDto {
    return {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      refreshToken: result.refreshToken,
      impersonatedBy: result.impersonatedBy ?? null,
    };
  }

  private assertWebCsrf(req: FastifyRequest): void {
    if (!isValidCsrf(readCookie(req, CSRF_COOKIE), header(req, 'x-csrf-token'))) {
      throw new AppException('CSRF_INVALID', 403, 'Token CSRF inválido o ausente');
    }
  }

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  register(@Body() dto: RegisterDto, @Req() req: FastifyRequest): Promise<RegisterResponseDto> {
    return this.authService.register(dto, requestMeta(req));
  }

  @Public()
  @Post('verify-email')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({ type: VerifyEmailResponseDto })
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<VerifyEmailResponseDto> {
    return this.authService.verifyEmail(dto.token);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOkResponse({ type: ResendVerificationResponseDto })
  resendVerification(@Body() dto: ResendVerificationDto): Promise<ResendVerificationResponseDto> {
    return this.authService.resendVerification(dto.identifier);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({ type: LoginResponseDto })
  async login(
    @Body() dto: LoginDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponseDto> {
    const mode = clientMode(req);
    const result = await this.authService.login(dto, requestMeta(req), mode);
    if (mode === 'native') return this.nativeResponse(result);
    this.setAuthCookies(reply, result);
    return this.webResponse(result);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOkResponse({ type: LoginResponseDto })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponseDto> {
    const mode = clientMode(req);
    let refreshToken: string | null | undefined;
    if (mode === 'native') {
      refreshToken = dto.refreshToken;
    } else {
      this.assertWebCsrf(req);
      refreshToken = readCookie(req, REFRESH_COOKIE);
      if (!refreshToken) throw new AppException('INVALID_REFRESH', 401, 'Sesión no válida; inicia sesión de nuevo');
    }
    const result = await this.authService.refresh({ refreshToken, meta: requestMeta(req) });
    if (mode === 'native') return this.nativeResponse(result);
    this.setAuthCookies(reply, result);
    return this.webResponse(result);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  @ApiOkResponse({ type: LogoutResponseDto })
  async logout(
    @Body() dto: LogoutDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LogoutResponseDto> {
    if (isNative(req)) {
      await this.authService.logout(dto.refreshToken);
      return { ok: true };
    }
    this.assertWebCsrf(req);
    await this.authService.logout(readCookie(req, REFRESH_COOKIE));
    this.clearAuthCookies(reply);
    return { ok: true };
  }

  @Post('logout-all')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOkResponse({ type: LogoutAllResponseDto })
  async logoutAll(
    @CurrentUser('id') userId: string,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LogoutAllResponseDto> {
    const result = await this.authService.logoutAll(userId);
    if (!isNative(req)) this.clearAuthCookies(reply);
    return result;
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ type: PublicUserDto })
  async me(@CurrentUser() user: AuthUser): Promise<PublicUserDto> {
    const dto = await this.authService.getMe(user.id);
    return { ...dto, impersonatedBy: user.impersonatedBy };
  }

  @Post('impersonate')
  @Roles('admin')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOkResponse({ type: LoginResponseDto, description: 'Sesión del usuario impersonado' })
  async impersonate(
    @Body() dto: ImpersonateUserDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponseDto> {
    const mode = clientMode(req);
    const originalRefreshToken = mode === 'web' ? readCookie(req, REFRESH_COOKIE) : undefined;
    if (actor.role !== 'admin') throw new AppException('FORBIDDEN', 403, 'Solo un administrador puede impersonar');
    if (dto.userId === actor.id) {
      throw new AppException('CANNOT_IMPERSONATE_SELF', 400, 'No puedes impersonarte a ti mismo');
    }
    const result = await this.authService.impersonate(actor, dto.userId, requestMeta(req), mode);
    await this.auditService.log({
      ...auditContext(req, actor),
      action: 'user.impersonate',
      entityType: 'user',
      entityId: dto.userId,
      changes: { targetUserId: dto.userId },
    });
    if (mode === 'native') return this.nativeResponse(result);
    setResponseCookies(
      reply,
      buildAuthCookieHeaders(this.env.isProduction, result, [
        impersonationCookie(this.env.isProduction, originalRefreshToken ?? ''),
      ]),
    );
    return this.webResponse(result);
  }

  @Public()
  @Post('stop-impersonation')
  @HttpCode(200)
  @ApiOkResponse({ type: LoginResponseDto, description: 'Restaura la sesión del administrador original' })
  async stopImpersonation(
    @Body() dto: StopImpersonationDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponseDto> {
    const mode = clientMode(req);
    let currentRefreshToken: string | null | undefined;
    let adminRefreshToken: string | null | undefined;
    if (mode === 'native') {
      currentRefreshToken = dto.refreshToken;
      adminRefreshToken = dto.adminRefreshToken;
    } else {
      this.assertWebCsrf(req);
      currentRefreshToken = readCookie(req, REFRESH_COOKIE);
      adminRefreshToken = readCookie(req, IMPERSONATION_COOKIE);
    }
    const result = await this.authService.stopImpersonation({
      currentRefreshToken,
      adminRefreshToken,
      meta: requestMeta(req),
    });
    await this.auditService.log({
      ...auditContext(req, {
        id: result.user.id,
        email: result.user.email,
        username: result.user.username,
        role: result.user.role,
        sessionId: '',
        impersonatedBy: null,
        flagFfmpeg: false,
      }),
      action: 'user.stop_impersonate',
      entityType: 'user',
      entityId: result.stoppedUserId,
      changes: { impersonatedUserId: result.stoppedUserId },
    });
    if (mode === 'native') return this.nativeResponse(result);
    this.setAuthCookies(reply, result, [expiredImpersonationCookie(this.env.isProduction)]);
    return this.webResponse(result);
  }

  @Patch('me')
  @ApiBearerAuth()
  @ApiOkResponse({ type: PublicUserDto })
  updateMe(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateMeDto,
  ): Promise<PublicUserDto> {
    return this.authService.updateMe(userId, dto);
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOkResponse({ type: ChangePasswordResponseDto })
  changePassword(
    @CurrentUser('id') userId: string,
    @CurrentUser('sessionId') sessionId: string,
    @Body() dto: ChangePasswordDto,
  ): Promise<ChangePasswordResponseDto> {
    return this.authService.changePassword(userId, sessionId, dto);
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOkResponse({ type: SessionListDto })
  async sessions(
    @CurrentUser('id') userId: string,
    @CurrentUser('sessionId') sessionId: string,
  ): Promise<SessionListDto> {
    return { items: await this.authService.listSessions(userId, sessionId) };
  }

  @Delete('sessions/:id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: LogoutResponseDto })
  revokeSession(
    @CurrentUser('id') userId: string,
    @CurrentUser('sessionId') sessionId: string,
    @Param('id') idToRevoke: string,
  ): Promise<LogoutResponseDto> {
    return this.authService.revokeSession(userId, idToRevoke, sessionId);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOkResponse({ type: ForgotPasswordResponseDto })
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<ForgotPasswordResponseDto> {
    return this.authService.forgotPassword(dto.email);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOkResponse({ type: LogoutResponseDto })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<{ ok: boolean }> {
    return this.authService.resetPassword(dto.token, dto.password);
  }
}
