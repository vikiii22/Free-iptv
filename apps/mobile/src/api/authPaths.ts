const AUTH_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/resend-verification',
]);

/**
 * Endpoints que nunca deben intentar refrescar la sesión tras un 401.
 * Debe compararse la ruta exacta: `/auth/logout-all` sí es un endpoint protegido normal.
 */
export function isAuthEndpoint(path: string): boolean {
  const clean = (path.split('?')[0] ?? path).replace(/\/+$/, '') || '/';
  return AUTH_ENDPOINTS.has(clean);
}
