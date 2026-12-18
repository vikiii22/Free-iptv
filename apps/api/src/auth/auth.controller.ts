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
import { CurrentUser, Public } from '../common/decorators.js';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { AuthService, type AuthResult } from './auth.service.js';
import {
  CSRF_COOKIE,
  CSRF_COOKIE_PATH,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
} from './auth.types.js';
import type { ClientMode, RequestMeta } from './auth.types.js';
import { isValidCsrf } from './csrf.js';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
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

import { readCookie, serializeCookie, setResponseCookies } from './cookies.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private setAuthCookies(reply: FastifyReply, result: AuthResult): void {
    const maxAge = Math.max(1, Math.floor((result.refreshExpiresAt.getTime() - Date.now()) / 1000));
    const base = { sameSite: 'Lax' as const, secure: this.env.isProduction };
    setResponseCookies(reply, [
      serializeCookie(REFRESH_COOKIE, result.refreshToken, {
        ...base,
        httpOnly: true,
        path: REFRESH_COOKIE_PATH,
        maxAgeSeconds: maxAge,
      }),
      serializeCookie(CSRF_COOKIE, result.csrfToken, {
        ...base,
        httpOnly: false,
        path: CSRF_COOKIE_PATH,
        maxAgeSeconds: maxAge,
      }),
    ]);
  }

  private clearAuthCookies(reply: FastifyReply): void {
    const base = { sameSite: 'Lax' as const, secure: this.env.isProduction };
    setResponseCookies(reply, [
      serializeCookie(REFRESH_COOKIE, '', {
        ...base,
        httpOnly: true,
        path: REFRESH_COOKIE_PATH,
        maxAgeSeconds: 0,
      }),
      serializeCookie(CSRF_COOKIE, '', {
        ...base,
        httpOnly: false,
        path: CSRF_COOKIE_PATH,
        maxAgeSeconds: 0,
      }),
    ]);
  }

  private webResponse(result: AuthResult): LoginResponseDto {
    return {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      csrfToken: result.csrfToken,
    };
  }

  private nativeResponse(result: AuthResult): LoginResponseDto {
    return {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      refreshToken: result.refreshToken,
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
  me(@CurrentUser('id') userId: string): Promise<PublicUserDto> {
    return this.authService.getMe(userId);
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
