import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from './app-exception.js';
import { SettingsService } from '../settings/settings.service.js';

type AuthedRequest = FastifyRequest & { user?: AuthUser };

const ALLOWED_PREFIXES = [
  '/api/v1/auth/',
  '/api/v1/public/',
  '/api/v1/health',
  '/api/v1/ready',
  '/api/docs',
  '/health',
  '/ready',
];

/**
 * Bloquea el tráfico de usuarios durante el mantenimiento (503 MAINTENANCE).
 * Permite auth, bootstrap público, health/docs y cualquier petición de un admin autenticado.
 */
@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(private readonly settingsService: SettingsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const path = (request.url ?? '').split('?')[0] ?? '';
    if (ALLOWED_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix))) return true;

    const settings = await this.settingsService.getGlobal();
    if (!settings.maintenance.enabled) return true;
    if (request.user?.role === 'admin') return true;

    throw new AppException(
      'MAINTENANCE',
      503,
      settings.maintenance.message.trim() || 'El servicio está en mantenimiento. Vuelve a intentarlo más tarde.',
    );
  }
}
