import type { FastifyRequest } from 'fastify';
import type { AuthUser } from '../auth/auth.types.js';

export interface AuditActorContext {
  actorId: string;
  actorRole: string;
  ip: string;
  userAgent: string;
}

export function auditContext(req: FastifyRequest, user: AuthUser): AuditActorContext {
  const rawAgent = req.headers['user-agent'];
  const userAgent = Array.isArray(rawAgent) ? rawAgent[0] ?? '' : rawAgent ?? '';
  return {
    actorId: user.id,
    actorRole: user.role,
    ip: String(req.ip ?? '').slice(0, 64),
    userAgent: userAgent.slice(0, 300),
  };
}
